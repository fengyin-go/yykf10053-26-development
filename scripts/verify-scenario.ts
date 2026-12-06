/**
 * 剧本级逻辑验收：按用户场景的完整时序驱动 kit-handover 领域引擎。
 * 运行：node --experimental-strip-types /workspace/scripts/verify-scenario.ts
 */
import {
  assessCheckReuse,
  createInitialState,
  decideReuse,
  endorseVehicle,
  hydrate,
  moveKit,
  pickupKit,
  submitVerification,
  correctReplenish,
  addUnnumberedKit,
  confirmKitAssociation,
  kitTrail,
  sameNameAggregation,
  evaluateCount,
  basisOf,
  type HandoverState,
} from '../frontend/src/domain/kit-handover.ts'

let passed = 0
let failed = 0
function check(name: string, cond: boolean, extra = ''): void {
  if (cond) {
    passed++
    console.log(`  ✓ ${name}`)
  } else {
    failed++
    console.error(`  ✗ ${name} ${extra}`)
  }
}
function eq(name: string, actual: unknown, expected: unknown): void {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  check(name, ok, `expected=${JSON.stringify(expected)} actual=${JSON.stringify(actual)}`)
}

let seq = 0
const ids = (prefix: string) => `${prefix}-T${(seq++).toString(36)}`
const t = (minute: number) => `2026-12-06T08:${String(minute).padStart(2, '0')}:00+08:00`

function runHappyPath(): HandoverState {
  console.log('\n[1] 起始种子：V42 两只包 K42/K43；K42 敷料补料量 1；K43 未知')
  let s = createInitialState()
  eq('V42 当前随车包体', s.kits.filter((k) => k.currentVehicle === 'V42').map((k) => k.code), ['K42', 'K43'])
  const k42Line = s.lines.find((l) => l.key === 'K42::敷料')!
  eq('K42 敷料 在册/补料', [k42Line.listOnHand, k42Line.replenishQty], [2, 1])
  eq('K42 初始基准', basisOf(k42Line).total, 3)
  const k43Line = s.lines.find((l) => l.key === 'K43::碘伏')!
  eq('K43 清单数量未知', k43Line.listOnHand, null)
  eq('K43 基准 total 为 null（不当 0）', basisOf(k43Line).total, null)
  eq('未知基准下即便点数 0 也判待复核', evaluateCount(0, basisOf(k43Line)).outcome, '待复核')

  console.log('\n[2] 车检员领取 V42 上两只包，手机后台等待')
  let r = pickupKit(s, 'V42', 'K42', t(10), ids, '车检员·林检')
  check('领取 K42 成功', r.ok, r.message)
  s = r.state!
  r = pickupKit(s, 'V42', 'K43', t(11), ids)
  check('领取 K43 成功', r.ok, r.message)
  s = r.state!
  r = pickupKit(s, 'V42', 'K42', t(12), ids)
  check('同阶段重复领取被拒', !r.ok)

  console.log('\n[3] V42 核实：K42 敷料实物 3；K43 未知；只把 K43 放待核')
  r = submitVerification(s, 'V42', 'K42', [{ itemKey: 'K42::敷料', actualQty: 3 }], t(20), ids)
  check('K42 核对提交成功', r.ok, r.message)
  s = r.state!
  const k42Check = s.checks.find((c) => c.itemKey === 'K42::敷料' && c.stageId === 'ST-V42-20261206-白班')!
  eq('K42 结论相符（3 vs 快照基准 3）', k42Check.outcome, '相符')
  eq('K42 核对快照采用补料量 1', k42Check.basis.replenish, 1)
  eq('K42 核对快照基准 3', k42Check.basis.total, 3)

  r = submitVerification(s, 'V42', 'K43', [{ itemKey: 'K43::碘伏', actualQty: null, unknown: true }], t(21), ids)
  check('K43 未知提交成功', r.ok, r.message)
  s = r.state!
  const open = s.pending.filter((p) => p.status === '待核')
  eq('待复核清单只有 K43 一项', open.map((p) => `${p.kitCode}:${p.kind}`), ['K43:清单数量未知'])

  console.log('\n[4] K42 增补量 1 → 2；重开页面（hydrate 持久化往返）后两个来源分别可追')
  r = correctReplenish(s, 'K42::敷料', 2, t(30), ids, '复核员', '现场确认增补量更正')
  check('补料量更正成功', r.ok, r.message)
  s = r.state!
  const correctedLine = s.lines.find((l) => l.key === 'K42::敷料')!
  eq('当前补料量为 2', correctedLine.replenishQty, 2)
  const lastCorr = correctedLine.corrections[correctedLine.corrections.length - 1]
  eq('更正链记录 1 → 2', [lastCorr.from, lastCorr.to], [1, 2])
  eq('原现场核对快照不被改写（仍为 1 / 3）', [k42Check.basis.replenish, k42Check.basis.total], [1, 3])
  const reopened = hydrate(JSON.parse(JSON.stringify(s)))
  const reopenedCheck = reopened.checks.find((c) => c.id === k42Check.id)!
  const reopenedLine = reopened.lines.find((l) => l.key === 'K42::敷料')!
  eq('重开后现场来源仍为实物 3 / 快照基准 3', [reopenedCheck.actualQty, reopenedCheck.basis.total], [3, 3])
  eq('重开后补料来源仍为当前 2 且保留 1→2 链', [reopenedLine.replenishQty, reopenedLine.corrections.at(-1)?.from, reopenedLine.corrections.at(-1)?.to], [2, 1, 2])
  s = reopened

  console.log('\n[5] 把已核过的 K42 从 V42 换到 V43；旧车 V42 尚未签')
  r = moveKit(s, 'K42', 'V43', t(40), ids, '交接调度调整')
  check('移车成功', r.ok, r.message)
  s = r.state!
  eq('K42 当前车辆 = V43', s.kits.find((k) => k.code === 'K42')!.currentVehicle, 'V43')
  const v42Stage = s.stages.find((x) => x.id === 'ST-V42-20261206-白班')!
  const historyKits = s.kits.filter(
    (k) => k.pickups.some((p) => p.stageId === v42Stage.id) && k.currentVehicle !== 'V42',
  ).map((k) => k.code)
  eq('V42 阶段历史包体保留 K42', historyKits, ['K42'])

  console.log('\n[6] V42 签注前关联校验：未做处置决定时拒绝签注')
  r = endorseVehicle(s, 'V42', t(50), ids)
  check('未选择旧号/补核验时签注被拦截', !r.ok && /关联待校验|旧号交回|当前车补核验/.test(r.message), r.message)
  const assessment = assessCheckReuse(s, k42Check)
  check('评估：关联已变更（移车+更正）', assessment.vehicleChanged && assessment.basisChanged)
  check('评估：领取事实证明旧号可沿用', assessment.reusableWithOldNumber)
  check('评估：需要处置决定', assessment.decisionRequired)

  console.log('\n[7] 选择「旧号交回」后签注 V42：按当时快照办结，K43 未知回写待办')
  r = decideReuse(s, k42Check.id, 'old-number', t(52), ids)
  check('旧号交回决定成功', r.ok, r.message)
  s = r.state!
  const v42Pickup = s.kits.find((k) => k.code === 'K42')!.pickups.find((p) => p.stageId === 'ST-V42-20261206-白班')!
  eq('V42 领取记录标记旧号交回', [v42Pickup.status, v42Pickup.returnMode], ['已交回', 'old-number'])
  r = endorseVehicle(s, 'V42', t(55), ids)
  check('V42 签注成功', r.ok, r.message)
  s = r.state!
  const endV42 = s.endorsements.find((e) => e.vehicleCode === 'V42')!
  check('V42 签注为不可变快照', endV42.immutable === true)
  eq('V42 签注范围包体', endV42.scope.map((sc) => sc.kitCode).sort(), ['K42', 'K43'])
  const endK42Line = endV42.scope.find((sc) => sc.kitCode === 'K42')!.lines[0]
  eq('V42 签注采用 K42 核实当时数量 3（未被更正后基准覆盖）', [endK42Line.actualQty, endK42Line.basis.total, endK42Line.outcome], [3, 3, '相符'])
  const endK43Line = endV42.scope.find((sc) => sc.kitCode === 'K43')!.lines[0]
  eq('V42 签注中 K43 结论待复核', endK43Line.outcome, '待复核')
  eq('V42 回写补料待办数量', endV42.todoIds.length, 1)
  const k43Todo = s.todos.find((td) => td.id === endV42.todoIds[0])!
  eq('回写待办属于下一班夜班且针对 K43', [k43Todo.shift, k43Todo.kitCode, k43Todo.gapQty], ['夜班', 'K43', null])
  eq('V42 阶段状态已签注', s.stages.find((x) => x.id === 'ST-V42-20261206-白班')!.status, '已签注')
  r = endorseVehicle(s, 'V42', t(56), ids)
  check('V42 重复签注被拒（不被新结果覆盖）', !r.ok)
  const endV42Snapshot = JSON.stringify(endV42)

  console.log('\n[8] 再办 V43：K42 在当前车重新领取并补核验（基准已更正为 4，实物 3 → 缺 1）')
  r = pickupKit(s, 'V43', 'K42', t(60), ids)
  check('K42 在 V43 重新领取成功', r.ok, r.message)
  s = r.state!
  const k42Pickups = s.kits.find((k) => k.code === 'K42')!.pickups
  eq('K42 存在两个不同车检阶段的领取事实', k42Pickups.map((p) => `${p.vehicleCode}@${p.stageId}`), [
    'V42@ST-V42-20261206-白班',
    'V43@ST-V43-20261206-白班',
  ])
  r = submitVerification(s, 'V43', 'K42', [{ itemKey: 'K42::敷料', actualQty: 3 }], t(65), ids, { recheckOf: k42Check.id })
  check('V43 补核验提交成功', r.ok, r.message)
  s = r.state!
  const v43Check = s.checks.find((c) => c.stageId === 'ST-V43-20261206-白班' && c.itemKey === 'K42::敷料')!
  eq('V43 新基准 = 在册2 + 更正后补料2 = 4', v43Check.basis.total, 4)
  eq('V43 补核验结论缺件 1', [v43Check.outcome, v43Check.shortage], ['缺件', 1])
  eq('补核验关联原 V42 核对', v43Check.recheckOf, k42Check.id)

  console.log('\n[9] V43 签注只覆盖实际办结范围（仅 K42；K44 未核对不计入），缺件回写待办')
  r = endorseVehicle(s, 'V43', t(70), ids)
  check('V43 签注成功', r.ok, r.message)
  s = r.state!
  const endV43 = s.endorsements.find((e) => e.vehicleCode === 'V43')!
  eq('V43 签注范围只有已办结的 K42', endV43.scope.map((sc) => sc.kitCode), ['K42'])
  eq('V43 缺件结果', endV43.missing.map((m) => `${m.kitCode}:${m.itemName}:缺${m.shortage}`), ['K42:敷料:缺1'])
  const v43Todo = s.todos.find((td) => td.sourceEndorsementId === endV43.id)!
  eq('V43 缺件回写下一班补料 1', [v43Todo.shift, v43Todo.gapQty, v43Todo.status], ['夜班', 1, '待补料'])

  console.log('\n[10] V42 已办签注不被 V43 新结果覆盖；K42 跨阶段事实链可查')
  eq('V42 签注对象内容保持不变', JSON.stringify(s.endorsements.find((e) => e.id === endV42.id)), endV42Snapshot)
  const trail = kitTrail(s, 'K42').map((f) => f.message)
  check('轨迹含 V42 领取', trail.some((m) => m.includes('V42') && m.includes('领取')))
  check('轨迹含 V43 领取', trail.some((m) => m.includes('V43') && m.includes('领取')))
  check('轨迹含移车事实', trail.some((m) => m.includes('由 V42 移至 V43')))
  check('轨迹含 V42 签注冻结', trail.some((m) => m.includes(endV42.id)))
  check('轨迹含 V43 签注', trail.some((m) => m.includes(endV43.id)))
  check('轨迹含旧号交回', trail.some((m) => m.includes('旧号交回')))

  console.log('\n[11] 同名物品只按实际随车包体计算')
  const v42Groups = sameNameAggregation(s, 'V42')
  const v42Fuliao = v42Groups.find((g) => g.itemName === '敷料')
  eq('V42 敷料只计 K42 一个包体（K42 已移走后为 0 个当前包）', v42Fuliao ? v42Fuliao.bodyCount : 0, 0)
  const v43Groups = sameNameAggregation(s, 'V43')
  const v43Fuliao = v43Groups.find((g) => g.itemName === '敷料')
  eq('V43 敷料按 K42+K44 两个实际随车包体', v43Fuliao!.bodies.map((b) => b.kitCode).sort(), ['K42', 'K44'])

  console.log('\n[12] 历史已签 V41 兼容：可按当时包体与数量快照核对')
  const hist = s.endorsements.find((e) => e.id === 'END-V41-20261205')!
  const histLine = hist.scope[0].lines[0]
  eq('V41 历史快照可重新核对（4 vs 4 相符）', [histLine.actualQty, histLine.basis.total, histLine.outcome], [4, 4, '相符'])

  return s
}

function runAlternativeBranch(): void {
  console.log('\n[13] 分支：编号缺失包必须先校验关联；current-recheck 分支下 V42 不采纳 K42')
  let s = createInitialState()
  let r = addUnnumberedKit(s, 'V42', t(1), ids)
  check('登记编号缺失包成功', r.ok, r.message)
  s = r.state!
  const noCode = r.value!.kitCode
  r = pickupKit(s, 'V42', noCode, t(2), ids)
  check('未确认关联前领取被拒', !r.ok && /关联/.test(r.message), r.message)
  r = confirmKitAssociation(s, noCode, 'V42', t(3), ids)
  check('确认关联成功', r.ok, r.message)
  s = r.state!
  r = pickupKit(s, 'V42', noCode, t(4), ids)
  check('确认关联后可领取', r.ok, r.message)
  s = r.state!

  // 标准 K42 路径走到移车 + 标记当前车补核验
  r = pickupKit(s, 'V42', 'K42', t(10), ids); s = r.state!
  r = submitVerification(s, 'V42', 'K42', [{ itemKey: 'K42::敷料', actualQty: 3 }], t(20), ids); s = r.state!
  const k42V42Check = s.checks.find((c) => c.itemKey === 'K42::敷料' && c.stageId === 'ST-V42-20261206-白班')!
  r = correctReplenish(s, 'K42::敷料', 2, t(30), ids); s = r.state!
  r = moveKit(s, 'K42', 'V43', t(40), ids); s = r.state!
  r = decideReuse(s, k42V42Check.id, 'current-recheck', t(42), ids)
  check('标记当前车补核验成功', r.ok, r.message)
  s = r.state!
  const recheckPending = s.pending.find((p) => p.kind === '当前车补核验' && p.kitCode === 'K42')!
  eq('补核验待办挂在当前车 V43 阶段', [recheckPending.vehicleCode, recheckPending.stageId], ['V43', 'ST-V43-20261206-白班'])

  r = endorseVehicle(s, 'V42', t(50), ids)
  // 此分支没有提交 K43，V42 只有 K42 且被排除 → 应失败
  check('V42 无可采纳结果时签注被拒', !r.ok, r.message)

  // 补提 K43 未知后再签 V42
  r = pickupKit(s, 'V42', 'K43', t(51), ids); s = r.state!
  r = submitVerification(s, 'V42', 'K43', [{ itemKey: 'K43::碘伏', actualQty: null, unknown: true }], t(52), ids); s = r.state!
  r = endorseVehicle(s, 'V42', t(55), ids)
  check('补 K43 后 V42 签注成功', r.ok, r.message)
  s = r.state!
  const endV42 = s.endorsements.find((e) => e.vehicleCode === 'V42')!
  eq('current-recheck 分支 V42 范围只含 K43', endV42.scope.map((sc) => sc.kitCode), ['K43'])

  // V43 补核验提交后待核消解
  r = pickupKit(s, 'V43', 'K42', t(60), ids); s = r.state!
  r = submitVerification(s, 'V43', 'K42', [{ itemKey: 'K42::敷料', actualQty: 3 }], t(65), ids, { recheckOf: k42V42Check.id })
  check('V43 补核验提交成功', r.ok, r.message)
  s = r.state!
  const resolved = s.pending.find((p) => p.id === recheckPending.id)!
  eq('当前车补核验待核自动消解', resolved.status, '已复核')
}

runHappyPath()
runAlternativeBranch()

console.log(`\n结果：${passed} 通过，${failed} 失败`)
if (failed > 0) process.exit(1)
