/**
 * 出车交接 · 包内实物对数 领域引擎（纯逻辑，不依赖 localStorage / Vue）。
 *
 * 核心规则：
 * 1. 车辆核对范围限定在「实际随车包体」——按车检阶段绑定的包体与领取事实计算，
 *    包体移车后，原车检阶段的历史核对事实仍保留在原车辆阶段下。
 * 2. 手机端以「已确认补料量」参与核对：应带基准 = 清单在册数量 + 已确认补料量；
 *    核对提交时对基准做快照，之后补料量更正 / 包体移车都不会改写当次核对。
 * 3. 清单数量未知（null）只能进入待复核清单：既不当 0，也不能判齐备。
 * 4. 包体编号缺失，或核对之后同时发生数量更正 / 移车，必须校验车辆与实物清单的关联，
 *    由操作者选择「旧号交回（沿用当次核对做历史签注）」或「在当前车补一次核验」。
 * 5. 车检缺件签注只冻结本次实际办结的车检范围（包体 + 物品 + 当时数量快照），
 *    缺件 / 未知结果回写下一班补料待办；已签注记录不被后续车检结果覆盖。
 * 6. 同名物品只按实际随车包体分别计算，不跨车、不跨包合并成一个数量。
 */

export type Outcome = '相符' | '缺件' | '待复核'
export type ReuseMode = 'old-number' | 'current-recheck'
export type PendingKind = '清单数量未知' | '关联待校验' | '当前车补核验'
export type TodoStatus = '待补料' | '已补料' | '已复核'
export type StageStatus = '进行中' | '已签注'
export type PickupStatus = '已领取' | '已交回'

export interface VehicleMeta {
  code: string
  label: string
  fuel: string
  mileage: string
}

export interface ReplenishCorrection {
  id: string
  at: string
  from: number | null
  to: number
  by: string
  reason: string
}

export interface KitLine {
  /** `${kitCode}::${itemName}`，编号缺失包用临时号。 */
  key: string
  kitCode: string
  itemName: string
  unit: string
  /** 清单在册 / 现有数量；null 表示清单数量未知。 */
  listOnHand: number | null
  /** 已确认补料量（增补量）；null 表示尚未确认。 */
  replenishQty: number | null
  corrections: ReplenishCorrection[]
  required: boolean
}

export interface PickupRecord {
  id: string
  at: string
  vehicleCode: string
  stageId: string
  by: string
  status: PickupStatus
  /** 交回方式：旧号交回 / 当前车补核验。 */
  returnMode?: ReuseMode
  returnedAt?: string
}

export interface KitAssociation {
  vehicleCode: string
  at: string
  by: string
}

export interface Kit {
  /** 稳定包体号；编号缺失时为系统临时号（NOCODE-n），codeMissing=true。 */
  code: string
  codeMissing: boolean
  currentVehicle: string
  association?: KitAssociation
  pickups: PickupRecord[]
}

export interface BasisSnapshot {
  listOnHand: number | null
  replenish: number | null
  /** 应带基准总数；任一分量未知则为 null（不能当 0）。 */
  total: number | null
  label: string
}

export interface CheckRecord {
  id: string
  batchId: string
  at: string
  stageId: string
  vehicleCode: string
  kitCode: string
  itemKey: string
  itemName: string
  /** 现场实物点数；null 表示现场判定未知。 */
  actualQty: number | null
  basis: BasisSnapshot
  outcome: Outcome
  shortage: number
  note?: string
  /** 跨车 / 更正后的关联处置决定。 */
  reuseDecision?: ReuseMode
  /** 被哪份签注采纳（冻结引用）。 */
  adoptedByEndorsement?: string
  /** V43 补核验时关联的 V42 原核对 id。 */
  recheckOf?: string
}

export interface InspectionStage {
  id: string
  vehicleCode: string
  date: string
  shift: string
  inspector: string
  startedAt: string
  status: StageStatus
  endorsementId?: string
}

export interface PendingItem {
  id: string
  createdAt: string
  kind: PendingKind
  vehicleCode: string
  stageId: string
  kitCode: string
  itemName?: string
  detail: string
  status: '待核' | '已复核'
  resolvedAt?: string
  resolution?: string
  sourceCheckId?: string
}

export interface ReplenishTodo {
  id: string
  createdAt: string
  shift: string
  status: TodoStatus
  vehicleCode: string
  kitCode: string
  itemName: string
  /** 建议补料数；未知清单时为 null。 */
  gapQty: number | null
  reason: string
  sourceEndorsementId?: string
}

export interface EndorsementLineSnapshot {
  checkId: string
  itemKey: string
  itemName: string
  actualQty: number | null
  basis: BasisSnapshot
  outcome: Outcome
  shortage: number
}

export interface EndorsementScopeKit {
  kitCode: string
  vehicleCodeAtStage: string
  reuseMode?: ReuseMode
  checkIds: string[]
  lines: EndorsementLineSnapshot[]
}

export interface MissingResult {
  kitCode: string
  itemName: string
  actualQty: number | null
  basisTotal: number | null
  shortage: number
  reason: '数量不足' | '清单数量未知'
}

export interface Endorsement {
  id: string
  kind: '车检缺件签注'
  at: string
  stageId: string
  vehicleCode: string
  date: string
  shift: string
  signedBy: string
  scope: EndorsementScopeKit[]
  missing: MissingResult[]
  pendingIds: string[]
  todoIds: string[]
  note: string
  immutable: true
}

export type EventSource = 'system' | 'pickup' | 'physical' | 'replenish' | 'association' | 'endorsement'

export interface AuditEvent {
  id: string
  at: string
  kind: string
  source: EventSource
  message: string
  vehicleCode?: string
  kitCode?: string
  itemName?: string
}

export interface HandoverState {
  version: 1
  scenarioDate: string
  currentShift: string
  nextShift: string
  inspector: string
  selectedVehicle: string
  vehicles: VehicleMeta[]
  kits: Kit[]
  lines: KitLine[]
  stages: InspectionStage[]
  checks: CheckRecord[]
  endorsements: Endorsement[]
  pending: PendingItem[]
  todos: ReplenishTodo[]
  events: AuditEvent[]
}

export interface EngineResult<T = unknown> {
  ok: boolean
  message: string
  state?: HandoverState
  value?: T
}

export type IdFactory = (prefix: string) => string

export function defaultIdFactory(): IdFactory {
  let seq = 0
  return (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(seq++).toString(36)}`
}

/* ------------------------------------------------------------------ */
/* 剧本种子：V42 随车 K42 / K43，V43 随车 K44，V41 有历史已签注记录。   */
/* 起始为「出车前」状态：补料量 K42 敷料 = 1，K43 清单数量未知。        */
/* ------------------------------------------------------------------ */

const SEED_DATE = '2026-12-06'

export function createInitialState(): HandoverState {
  const vehicles: VehicleMeta[] = [
    { code: 'V42', label: 'V42 急救车', fuel: '76%', mileage: '12840 km' },
    { code: 'V43', label: 'V43 急救车', fuel: '64%', mileage: '15210 km' },
    { code: 'V41', label: 'V41 急救车（历史）', fuel: '88%', mileage: '11020 km' },
  ]

  const kits: Kit[] = [
    { code: 'K42', codeMissing: false, currentVehicle: 'V42', pickups: [] },
    { code: 'K43', codeMissing: false, currentVehicle: 'V42', pickups: [] },
    { code: 'K44', codeMissing: false, currentVehicle: 'V43', pickups: [] },
    { code: 'K41', codeMissing: false, currentVehicle: 'V41', pickups: [] },
  ]

  const lines: KitLine[] = [
    {
      key: 'K42::敷料',
      kitCode: 'K42',
      itemName: '敷料',
      unit: '块',
      listOnHand: 2,
      replenishQty: 1,
      required: true,
      corrections: [
        {
          id: 'CORR-K42-INIT',
          at: `${SEED_DATE}T07:50:00+08:00`,
          from: null,
          to: 1,
          by: '补料确认员',
          reason: '出车前确认 K42 敷料增补量为 1',
        },
      ],
    },
    {
      key: 'K43::碘伏',
      kitCode: 'K43',
      itemName: '碘伏',
      unit: '瓶',
      listOnHand: null,
      replenishQty: null,
      required: true,
      corrections: [],
    },
    {
      key: 'K44::绷带',
      kitCode: 'K44',
      itemName: '绷带',
      unit: '卷',
      listOnHand: 4,
      replenishQty: 2,
      required: true,
      corrections: [
        {
          id: 'CORR-K44-INIT',
          at: `${SEED_DATE}T07:52:00+08:00`,
          from: null,
          to: 2,
          by: '补料确认员',
          reason: '出车前确认 K44 绷带增补量为 2',
        },
      ],
    },
    {
      key: 'K44::敷料',
      kitCode: 'K44',
      itemName: '敷料',
      unit: '块',
      listOnHand: 2,
      replenishQty: 2,
      required: true,
      corrections: [
        {
          id: 'CORR-K44F-INIT',
          at: `${SEED_DATE}T07:52:00+08:00`,
          from: null,
          to: 2,
          by: '补料确认员',
          reason: '出车前确认 K44 敷料增补量为 2',
        },
      ],
    },
    {
      key: 'K41::敷料',
      kitCode: 'K41',
      itemName: '敷料',
      unit: '块',
      listOnHand: 2,
      replenishQty: 2,
      required: true,
      corrections: [
        {
          id: 'CORR-K41-INIT',
          at: '2026-12-05T16:40:00+08:00',
          from: null,
          to: 2,
          by: '补料确认员',
          reason: '昨日出车前确认',
        },
      ],
    },
  ]

  const stages: InspectionStage[] = [
    {
      id: 'ST-V42-20261206-白班',
      vehicleCode: 'V42',
      date: SEED_DATE,
      shift: '白班',
      inspector: '车检员·林检',
      startedAt: `${SEED_DATE}T08:05:00+08:00`,
      status: '进行中',
    },
    {
      id: 'ST-V43-20261206-白班',
      vehicleCode: 'V43',
      date: SEED_DATE,
      shift: '白班',
      inspector: '车检员·林检',
      startedAt: `${SEED_DATE}T08:05:00+08:00`,
      status: '进行中',
    },
    {
      id: 'ST-V41-20261205-白班',
      vehicleCode: 'V41',
      date: '2026-12-05',
      shift: '白班',
      inspector: '车检员·陈检',
      startedAt: '2026-12-05T16:20:00+08:00',
      status: '已签注',
      endorsementId: 'END-V41-20261205',
    },
  ]

  // 历史已签车检：按核实当时的包体 K41 与数量快照冻结，兼容历史数据核对。
  const historicalBasis: BasisSnapshot = {
    listOnHand: 2,
    replenish: 2,
    total: 4,
    label: '在册 2 + 已确认补料 2 = 应带 4',
  }
  const historicalCheck: CheckRecord = {
    id: 'CHK-V41-K41-F-01',
    batchId: 'BATCH-V41-HIST',
    at: '2026-12-05T16:35:00+08:00',
    stageId: 'ST-V41-20261205-白班',
    vehicleCode: 'V41',
    kitCode: 'K41',
    itemKey: 'K41::敷料',
    itemName: '敷料',
    actualQty: 4,
    basis: historicalBasis,
    outcome: '相符',
    shortage: 0,
    adoptedByEndorsement: 'END-V41-20261205',
  }
  const historicalEndorsement: Endorsement = {
    id: 'END-V41-20261205',
    kind: '车检缺件签注',
    at: '2026-12-05T17:02:00+08:00',
    stageId: 'ST-V41-20261205-白班',
    vehicleCode: 'V41',
    date: '2026-12-05',
    shift: '白班',
    signedBy: '车检员·陈检',
    scope: [
      {
        kitCode: 'K41',
        vehicleCodeAtStage: 'V41',
        checkIds: [historicalCheck.id],
        lines: [
          {
            checkId: historicalCheck.id,
            itemKey: 'K41::敷料',
            itemName: '敷料',
            actualQty: 4,
            basis: historicalBasis,
            outcome: '相符',
            shortage: 0,
          },
        ],
      },
    ],
    missing: [],
    pendingIds: [],
    todoIds: [],
    note: '历史签注：按 2026-12-05 核实当时的包体 K41 与数量快照核对，结果冻结。',
    immutable: true,
  }

  const events: AuditEvent[] = [
    {
      id: 'EV-SEED-MASTER',
      at: `${SEED_DATE}T07:55:00+08:00`,
      kind: '剧本初始化',
      source: 'system',
      message:
        '出车交接剧本就绪：V42 实际随车包体 K42、K43；V43 实际随车包体 K44；K42 敷料已确认增补量 1，K43 清单数量未知。',
    },
    {
      id: 'EV-V41-ENDORSE',
      at: '2026-12-05T17:02:00+08:00',
      kind: '车检缺件签注',
      source: 'endorsement',
      vehicleCode: 'V41',
      kitCode: 'K41',
      itemName: '敷料',
      message: 'V41 历史车检完成缺件签注：K41 敷料实物 4，按当时基准（在册 2 + 补料 2 = 4）核对相符，签注已冻结。',
    },
  ]

  return {
    version: 1,
    scenarioDate: SEED_DATE,
    currentShift: '白班',
    nextShift: '夜班',
    inspector: '车检员·林检',
    selectedVehicle: 'V42',
    vehicles,
    kits,
    lines,
    stages,
    checks: [historicalCheck],
    endorsements: [historicalEndorsement],
    pending: [],
    todos: [],
    events,
  }
}

/* ------------------------------------------------------------------ */
/* 选择器 / 计算                                                        */
/* ------------------------------------------------------------------ */

export function findVehicle(state: HandoverState, code: string): VehicleMeta | undefined {
  return state.vehicles.find((v) => v.code === code)
}

export function activeStage(state: HandoverState, vehicleCode: string): InspectionStage | undefined {
  return state.stages
    .filter((s) => s.vehicleCode === vehicleCode)
    .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1))[0]
}

export function stageByid(state: HandoverState, stageId: string): InspectionStage | undefined {
  return state.stages.find((s) => s.id === stageId)
}

/** 车辆当前实际随车包体（只认 Kit.currentVehicle）。 */
export function currentKitsOnVehicle(state: HandoverState, vehicleCode: string): Kit[] {
  return state.kits.filter((k) => k.currentVehicle === vehicleCode)
}

/** 某车检阶段内发生过领取 / 核对、但现在已不在该车的包体（移车事实保留）。 */
export function stageHistoricalKits(state: HandoverState, stage: InspectionStage): Kit[] {
  const codes = new Set<string>()
  for (const kit of state.kits) {
    if (kit.pickups.some((p) => p.stageId === stage.id)) codes.add(kit.code)
    if (state.checks.some((c) => c.stageId === stage.id && c.kitCode === kit.code)) codes.add(kit.code)
  }
  return state.kits.filter((k) => codes.has(k.code) && k.currentVehicle !== stage.vehicleCode)
}

export function linesOfKit(state: HandoverState, kitCode: string): KitLine[] {
  return state.lines.filter((l) => l.kitCode === kitCode)
}

export function basisOf(line: KitLine): BasisSnapshot {
  if (line.listOnHand === null || line.replenishQty === null) {
    return {
      listOnHand: line.listOnHand,
      replenish: line.replenishQty,
      total: null,
      label: '应带基准未知（清单数量或补料量未确认，不能按 0 计）',
    }
  }
  const total = line.listOnHand + line.replenishQty
  return {
    listOnHand: line.listOnHand,
    replenish: line.replenishQty,
    total,
    label: `在册 ${line.listOnHand} + 已确认补料 ${line.replenishQty} = 应带 ${total}`,
  }
}

export function evaluateCount(actualQty: number | null, basis: BasisSnapshot): { outcome: Outcome; shortage: number } {
  if (actualQty === null) return { outcome: '待复核', shortage: 0 }
  if (basis.total === null) return { outcome: '待复核', shortage: 0 }
  if (actualQty < basis.total) return { outcome: '缺件', shortage: basis.total - actualQty }
  return { outcome: '相符', shortage: 0 }
}

export interface ReuseAssessment {
  check: CheckRecord
  kit?: Kit
  line?: KitLine
  codeMissing: boolean
  /** 领取事实能证明核对当时包体确实在该车该阶段。 */
  associationProvenByPickup: boolean
  vehicleChanged: boolean
  basisChanged: boolean
  /** 关联已变更且尚未给出处置决定，签注前必须选择。 */
  decisionRequired: boolean
  /** 旧号交回可用于原车辆历史签注（快照有效）。 */
  reusableWithOldNumber: boolean
  /** 还需在当前车辆补一次核验。 */
  needsCurrentRecheck: boolean
  reasons: string[]
  recommended: ReuseMode
}

export function assessCheckReuse(state: HandoverState, check: CheckRecord): ReuseAssessment {
  const kit = state.kits.find((k) => k.code === check.kitCode)
  const line = state.lines.find((l) => l.key === check.itemKey)
  const pickupHere = kit?.pickups.some(
    (p) => p.stageId === check.stageId && p.vehicleCode === check.vehicleCode,
  ) ?? false
  const codeMissing = !check.kitCode || check.kitCode === '' || kit?.codeMissing === true
  const vehicleChanged = kit ? kit.currentVehicle !== check.vehicleCode : false
  const currentBasis = line ? basisOf(line) : null
  const basisChanged = currentBasis?.total !== undefined && currentBasis.total !== null && check.basis.total !== null
    ? currentBasis.total !== check.basis.total
    : currentBasis?.total !== check.basis.total
  const reasons: string[] = []
  if (codeMissing) reasons.push('包体编号缺失，必须先校验车辆与实物清单的关联')
  if (vehicleChanged) reasons.push(`包体已从 ${check.vehicleCode} 移至 ${kit?.currentVehicle ?? '?'}，车辆关联发生变更`)
  if (basisChanged) {
    reasons.push(
      `核对后补料量 / 基准发生更正：核对当时基准 ${check.basis.label}；当前基准 ${currentBasis?.label ?? '未知'}`,
    )
  }
  if (pickupHere) reasons.push(`存在 ${check.vehicleCode} 本阶段领取记录，可证明核对当时包体随车`)
  const associationProvenByPickup = pickupHere || kit?.association?.vehicleCode === check.vehicleCode
  const reusableWithOldNumber = !codeMissing && associationProvenByPickup
  const needsCurrentRecheck = vehicleChanged || basisChanged || codeMissing
  const decisionRequired = !check.adoptedByEndorsement && (vehicleChanged || basisChanged || codeMissing) && !check.reuseDecision
  return {
    check,
    kit,
    line,
    codeMissing,
    associationProvenByPickup,
    vehicleChanged,
    basisChanged,
    decisionRequired,
    reusableWithOldNumber,
    needsCurrentRecheck,
    reasons,
    recommended: reusableWithOldNumber ? 'old-number' : 'current-recheck',
  }
}

/** 同名物品聚合：只按指定车辆「当前实际随车包体」分别计算。 */
export interface SameNameGroup {
  itemName: string
  bodies: {
    kitCode: string
    listOnHand: number | null
    replenishQty: number | null
    basisTotal: number | null
    latestCheck?: CheckRecord
  }[]
  bodyCount: number
}

export function sameNameAggregation(state: HandoverState, vehicleCode: string): SameNameGroup[] {
  const kits = currentKitsOnVehicle(state, vehicleCode)
  const groups = new Map<string, SameNameGroup>()
  for (const kit of kits) {
    for (const line of linesOfKit(state, kit.code)) {
      const basis = basisOf(line)
      const latestCheck = [...state.checks]
        .filter((c) => c.kitCode === kit.code && c.itemKey === line.key)
        .sort((a, b) => (a.at < b.at ? 1 : -1))[0]
      const group = groups.get(line.itemName) ?? { itemName: line.itemName, bodies: [], bodyCount: 0 }
      group.bodies.push({
        kitCode: kit.code,
        listOnHand: line.listOnHand,
        replenishQty: line.replenishQty,
        basisTotal: basis.total,
        latestCheck,
      })
      groups.set(line.itemName, group)
    }
  }
  for (const group of groups.values()) group.bodyCount = group.bodies.length
  return [...groups.values()].sort((a, b) => a.itemName.localeCompare(b.itemName, 'zh-Hans-CN'))
}

export interface TrailFact {
  at: string
  kind: string
  message: string
  source: EventSource
}

/** 单个包体在两个（或多个）车检阶段的领取 / 核对 / 移车 / 签注事实链。 */
export function kitTrail(state: HandoverState, kitCode: string): TrailFact[] {
  const facts: TrailFact[] = []
  for (const pickup of state.kits.find((k) => k.code === kitCode)?.pickups ?? []) {
    facts.push({
      at: pickup.at,
      kind: '领取包体',
      source: 'pickup',
      message: `在 ${pickup.vehicleCode} 的 ${pickup.stageId.replace('ST-', '')} 阶段领取包体（${pickup.by}）${
        pickup.status === '已交回' ? `；已按${pickup.returnMode === 'old-number' ? '旧号交回' : '当前车补核验'}交回` : '；尚未交回'
      }`,
    })
  }
  for (const check of state.checks.filter((c) => c.kitCode === kitCode)) {
    facts.push({
      at: check.at,
      kind: '现场核对',
      source: 'physical',
      message: `${check.vehicleCode} 阶段核对 ${check.itemName}：实物 ${check.actualQty === null ? '未知' : check.actualQty}，${
        check.basis.label
      } → ${check.outcome}${check.shortage ? `（缺 ${check.shortage}）` : ''}${
        check.reuseDecision === 'old-number' ? '；关联处置：旧号交回' : check.reuseDecision === 'current-recheck' ? '；关联处置：当前车补核验' : ''
      }${check.adoptedByEndorsement ? `；已被签注 ${check.adoptedByEndorsement} 采纳` : '；尚未签注'
      }${check.recheckOf ? `；为补核验，关联原核对 ${check.recheckOf}` : ''}`,
    })
  }
  for (const event of state.events.filter((e) => e.kitCode === kitCode)) {
    facts.push({ at: event.at, kind: event.kind, message: event.message, source: event.source })
  }
  for (const endorsement of state.endorsements) {
    for (const scope of endorsement.scope.filter((s) => s.kitCode === kitCode)) {
      facts.push({
        at: endorsement.at,
        kind: '车检缺件签注',
        source: 'endorsement',
        message: `${endorsement.vehicleCode} 签注 ${endorsement.id} 冻结本包 ${scope.lines.length} 条核对快照（${
          scope.reuseMode === 'old-number' ? '旧号沿用' : '当次办结'
        }），后续结果不覆盖`,
      })
    }
  }
  return facts.sort((a, b) => (a.at < b.at ? -1 : 1))
}

export function openPending(state: HandoverState): PendingItem[] {
  return state.pending.filter((p) => p.status === '待核').sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
}

export function openTodos(state: HandoverState): ReplenishTodo[] {
  return state.todos.filter((t) => t.status !== '已补料').sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
}

/* ------------------------------------------------------------------ */
/* 动作 reducer（在深拷贝上执行，返回新状态）                            */
/* ------------------------------------------------------------------ */

function clone(state: HandoverState): HandoverState {
  return structuredClone(state)
}

function addEvent(next: HandoverState, event: Omit<AuditEvent, 'id'>, ids: IdFactory): void {
  next.events.push({ ...event, id: ids('EV') })
}

function fail(message: string): EngineResult<never> {
  return { ok: false, message }
}

export interface VerificationEntryInput {
  itemKey: string
  actualQty: number | null
  unknown?: boolean
}

export function pickupKit(
  state: HandoverState,
  vehicleCode: string,
  kitCode: string,
  now: string,
  ids: IdFactory = defaultIdFactory(),
  by?: string,
): EngineResult<{ pickupId: string }> {
  const stage = activeStage(state, vehicleCode)
  if (!stage || stage.status !== '进行中') return fail(`${vehicleCode} 没有进行中的车检阶段，不能领取包体`)
  const kit = state.kits.find((k) => k.code === kitCode)
  if (!kit) return fail(`没有编号为 ${kitCode} 的包体`)
  if (kit.currentVehicle !== vehicleCode) {
    return fail(`包体 ${kitCode} 当前实际随车为 ${kit.currentVehicle}，不在 ${vehicleCode} 范围，不能在该车领取`)
  }
  if (kit.codeMissing && !kit.association) {
    return fail(`包体 ${kitCode} 编号缺失，请先校验并确认车辆与实物清单的关联`)
  }
  const duplicated = kit.pickups.some((p) => p.stageId === stage.id && p.status === '已领取')
  if (duplicated) return fail(`包体 ${kitCode} 在 ${vehicleCode} 本车检阶段已领取，请勿重复登记`)
  const next = clone(state)
  const target = next.kits.find((k) => k.code === kitCode)!
  const pickupId = ids('PK')
  target.pickups.push({
    id: pickupId,
    at: now,
    vehicleCode,
    stageId: stage.id,
    by: by ?? stage.inspector,
    status: '已领取',
  })
  addEvent(
    next,
    {
      at: now,
      kind: '领取包体',
      source: 'pickup',
      vehicleCode,
      kitCode,
      message: `车检员在 ${vehicleCode}（${stage.shift}车检阶段 ${stage.id}）领取包体 ${kitCode}，手机进入后台等待复核结果。`,
    },
    ids,
  )
  return { ok: true, message: `已领取 ${kitCode}，手机后台等待核对结果`, state: next, value: { pickupId } }
}

export function confirmKitAssociation(
  state: HandoverState,
  kitCode: string,
  vehicleCode: string,
  now: string,
  ids: IdFactory = defaultIdFactory(),
  by?: string,
): EngineResult {
  const kit = state.kits.find((k) => k.code === kitCode)
  if (!kit) return fail(`没有编号为 ${kitCode} 的包体`)
  if (!state.vehicles.some((v) => v.code === vehicleCode)) return fail(`车辆 ${vehicleCode} 不存在`)
  const next = clone(state)
  const target = next.kits.find((k) => k.code === kitCode)!
  target.association = { vehicleCode, at: now, by: by ?? state.inspector }
  if (target.codeMissing) target.currentVehicle = vehicleCode
  addEvent(
    next,
    {
      at: now,
      kind: '关联校验',
      source: 'association',
      vehicleCode,
      kitCode,
      message: `包体编号缺失（临时号 ${kitCode}），已校验并确认车辆 ${vehicleCode} 与实物清单的关联。`,
    },
    ids,
  )
  return { ok: true, message: `已确认 ${kitCode} 与 ${vehicleCode} 的清单关联`, state: next }
}

export function addUnnumberedKit(
  state: HandoverState,
  vehicleCode: string,
  now: string,
  ids: IdFactory = defaultIdFactory(),
): EngineResult<{ kitCode: string }> {
  if (!state.vehicles.some((v) => v.code === vehicleCode)) return fail(`车辆 ${vehicleCode} 不存在`)
  const next = clone(state)
  const count = next.kits.filter((k) => k.codeMissing).length + 1
  const kitCode = `NOCODE-${count}`
  if (next.kits.some((k) => k.code === kitCode)) return fail('编号缺失包体临时号冲突，请重试')
  next.kits.push({ code: kitCode, codeMissing: true, currentVehicle: vehicleCode, pickups: [] })
  addEvent(
    next,
    {
      at: now,
      kind: '登记编号缺失包',
      source: 'association',
      vehicleCode,
      kitCode,
      message: `在 ${vehicleCode} 登记一只包体编号缺失的包（临时号 ${kitCode}），核对前必须校验车辆与实物清单关联。`,
    },
    ids,
  )
  return { ok: true, message: `已登记编号缺失包（临时号 ${kitCode}），请先确认关联`, state: next, value: { kitCode } }
}

export function submitVerification(
  state: HandoverState,
  vehicleCode: string,
  kitCode: string,
  entries: VerificationEntryInput[],
  now: string,
  ids: IdFactory = defaultIdFactory(),
  opts: { recheckOf?: string } = {},
): EngineResult<{ checkIds: string[]; pendingIds: string[] }> {
  const stage = activeStage(state, vehicleCode)
  if (!stage || stage.status !== '进行中') return fail(`${vehicleCode} 车检阶段已签注或不存在，不能再提交核对`)
  const kit = state.kits.find((k) => k.code === kitCode)
  if (!kit) return fail(`没有编号为 ${kitCode} 的包体`)
  if (kit.currentVehicle !== vehicleCode) {
    return fail(`包体 ${kitCode} 当前不在 ${vehicleCode} 随车范围（现属 ${kit.currentVehicle}）`)
  }
  if (kit.codeMissing && !kit.association) {
    return fail(`包体 ${kitCode} 编号缺失，必须先校验车辆和实物清单的关联`)
  }
  const picked = kit.pickups.some((p) => p.stageId === stage.id)
  if (!picked) return fail(`包体 ${kitCode} 尚未在 ${vehicleCode} 本阶段领取，请先领取再核对`)
  if (entries.length === 0) return fail('请至少填写一条物品核对结果')

  const next = clone(state)
  const checkIds: string[] = []
  const pendingIds: string[] = []
  const batchId = ids('BATCH')

  for (const input of entries) {
    const line = next.lines.find((l) => l.key === input.itemKey && l.kitCode === kitCode)
    if (!line) return fail(`实物清单中没有 ${kitCode} 的物品 ${input.itemKey}`)
    const basis = basisOf(line)
    let actual: number | null
    if (input.unknown || input.actualQty === null || basis.total === null) {
      actual = null
    } else {
      const qty = Number(input.actualQty)
      if (!Number.isInteger(qty) || qty < 0) return fail(`「${line.itemName}」实物数量必须是非负整数`)
      actual = qty
    }
    const { outcome, shortage } = evaluateCount(actual, basis)
    const checkId = ids('CHK')
    const check: CheckRecord = {
      id: checkId,
      batchId,
      at: now,
      stageId: stage.id,
      vehicleCode,
      kitCode,
      itemKey: line.key,
      itemName: line.itemName,
      actualQty: actual,
      basis,
      outcome,
      shortage,
      recheckOf: opts.recheckOf,
    }
    next.checks.push(check)
    checkIds.push(checkId)

    if (outcome === '待复核') {
      const existing = next.pending.find(
        (p) => p.status === '待核' && p.kind === '清单数量未知' && p.kitCode === kitCode && p.itemName === line.itemName,
      )
      if (!existing) {
        const pendingId = ids('PEND')
        next.pending.push({
          id: pendingId,
          createdAt: now,
          kind: '清单数量未知',
          vehicleCode,
          stageId: stage.id,
          kitCode,
          itemName: line.itemName,
          detail: `${kitCode}「${line.itemName}」清单数量未知：不得按 0 处理，也不能判定齐备，写入待复核清单。`,
          status: '待核',
          sourceCheckId: checkId,
        })
        pendingIds.push(pendingId)
      }
    }

    addEvent(
      next,
      {
        at: now,
        kind: '现场实物核对',
        source: 'physical',
        vehicleCode,
        kitCode,
        itemName: line.itemName,
        message: `${vehicleCode} 阶段核对 ${kitCode}「${line.itemName}」：实物 ${actual === null ? '未知' : actual}；${basis.label} → ${outcome}${
          shortage ? `，缺件 ${shortage}` : ''
        }${opts.recheckOf ? `（当前车补核验，关联原核对 ${opts.recheckOf}）` : ''}。`,
      },
      ids,
    )
  }

  // 当前车补核验提交后，自动消解对应「当前车补核验」待办。
  if (opts.recheckOf) {
    for (const pending of next.pending.filter((p) => p.status === '待核' && p.kind === '当前车补核验' && p.kitCode === kitCode)) {
      pending.status = '已复核'
      pending.resolvedAt = now
      pending.resolution = `已在 ${vehicleCode} 完成当前车补核验（批次 ${batchId}）`
    }
  }

  const summary = entries
    .map((e) => {
      const line = state.lines.find((l) => l.key === e.itemKey)
      return `${line?.itemName ?? e.itemKey} ${e.unknown || e.actualQty === null ? '未知' : e.actualQty}`
    })
    .join('、')
  return {
    ok: true,
    message: `${kitCode} 核对已提交（${summary}）；${pendingIds.length ? '未知项已写入待复核清单' : '结果已记录，待车检缺件签注'}`,
    state: next,
    value: { checkIds, pendingIds },
  }
}

export function correctReplenish(
  state: HandoverState,
  itemKey: string,
  to: number,
  now: string,
  ids: IdFactory = defaultIdFactory(),
  by?: string,
  reason?: string,
): EngineResult<{ correctionId: string; from: number | null }> {
  const line = state.lines.find((l) => l.key === itemKey)
  if (!line) return fail(`没有物品清单条目 ${itemKey}`)
  if (!Number.isInteger(to) || to < 0) return fail('更正后的补料量必须是非负整数')
  const from = line.replenishQty
  if (from === to) return fail(`补料量已经是 ${to}，无需更正`)
  const next = clone(state)
  const target = next.lines.find((l) => l.key === itemKey)!
  const correctionId = ids('CORR')
  target.replenishQty = to
  target.corrections.push({
    id: correctionId,
    at: now,
    from,
    to,
    by: by ?? state.inspector,
    reason: reason?.trim() || '现场数量更正',
  })
  addEvent(
    next,
    {
      at: now,
      kind: '补料量更正',
      source: 'replenish',
      kitCode: line.kitCode,
      itemName: line.itemName,
      message: `${line.kitCode}「${line.itemName}」已确认补料量（增补量）由 ${from === null ? '未确认' : from} 更正为 ${to}；更正前后两个来源分别留痕，不覆盖现场实物核对记录。`,
    },
    ids,
  )
  return { ok: true, message: `已将 ${line.kitCode}「${line.itemName}」增补量 ${from === null ? '未确认' : from} 更正为 ${to}`, state: next, value: { correctionId, from } }
}

export function moveKit(
  state: HandoverState,
  kitCode: string,
  targetVehicle: string,
  now: string,
  ids: IdFactory = defaultIdFactory(),
  reason?: string,
): EngineResult {
  const kit = state.kits.find((k) => k.code === kitCode)
  if (!kit) return fail(`没有编号为 ${kitCode} 的包体`)
  if (!state.vehicles.some((v) => v.code === targetVehicle)) return fail(`目标车辆 ${targetVehicle} 不存在`)
  if (kit.currentVehicle === targetVehicle) return fail(`包体 ${kitCode} 已在 ${targetVehicle}，无需移车`)
  const fromVehicle = kit.currentVehicle
  const next = clone(state)
  const target = next.kits.find((k) => k.code === kitCode)!
  target.currentVehicle = targetVehicle
  addEvent(
    next,
    {
      at: now,
      kind: '包体移车',
      source: 'association',
      vehicleCode: targetVehicle,
      kitCode,
      message: `包体 ${kitCode} 由 ${fromVehicle} 移至 ${targetVehicle}${reason?.trim() ? `（原因：${reason.trim()}）` : ''}；${fromVehicle} 原车检阶段的领取与核对事实保留，车辆核对范围按各阶段实际随车包体分别计算。`,
    },
    ids,
  )
  return { ok: true, message: `包体 ${kitCode} 已从 ${fromVehicle} 移到 ${targetVehicle}`, state: next }
}

export function decideReuse(
  state: HandoverState,
  checkId: string,
  mode: ReuseMode,
  now: string,
  ids: IdFactory = defaultIdFactory(),
): EngineResult {
  const check = state.checks.find((c) => c.id === checkId)
  if (!check) return fail(`没有核对记录 ${checkId}`)
  if (check.adoptedByEndorsement) return fail('该核对已被签注采纳并冻结，不能再变更关联处置')
  const next = clone(state)
  const targetCheck = next.checks.find((c) => c.id === checkId)!
  targetCheck.reuseDecision = mode

  const kit = next.kits.find((k) => k.code === check.kitCode)
  if (mode === 'old-number') {
    // 旧号交回：把原车检阶段的领取记录标记为旧号交回，当次核对可用于原车辆历史签注。
    for (const pickup of kit?.pickups ?? []) {
      if (pickup.stageId === check.stageId && pickup.status === '已领取') {
        pickup.status = '已交回'
        pickup.returnMode = 'old-number'
        pickup.returnedAt = now
      }
    }
    addEvent(
      next,
      {
        at: now,
        kind: '旧号交回',
        source: 'association',
        vehicleCode: check.vehicleCode,
        kitCode: check.kitCode,
        itemName: check.itemName,
        message: `包体 ${check.kitCode} 的 ${check.vehicleCode} 阶段核对（${check.itemName} 实物 ${check.actualQty}）按旧号交回，沿用当次快照用于 ${check.vehicleCode} 历史缺件签注；数量更正与移车事实并行可查。`,
      },
      ids,
    )
    return { ok: true, message: `已按旧号交回 ${check.kitCode}，当次核对可用于 ${check.vehicleCode} 签注`, state: next }
  }

  // 当前车补核验：在包体当前所属车辆的进行中阶段挂一条待复核。
  const currentVehicle = kit?.currentVehicle ?? check.vehicleCode
  const currentStage = activeStage(next, currentVehicle)
  const pendingId = ids('PEND')
  next.pending.push({
    id: pendingId,
    createdAt: now,
    kind: '当前车补核验',
    vehicleCode: currentVehicle,
    stageId: currentStage?.id ?? `${currentVehicle}-UNSTAGED`,
    kitCode: check.kitCode,
    itemName: check.itemName,
    detail: `包体 ${check.kitCode} 已移至 ${currentVehicle} 且核对基准发生更正，原 ${check.vehicleCode} 核对不直接沿用，需在当前车补一次核验。`,
    status: '待核',
    sourceCheckId: check.id,
  })
  addEvent(
    next,
    {
      at: now,
      kind: '标记补核验',
      source: 'association',
      vehicleCode: currentVehicle,
      kitCode: check.kitCode,
      itemName: check.itemName,
      message: `包体 ${check.kitCode} 被标记为需在当前车 ${currentVehicle} 补一次核验；原 ${check.vehicleCode} 阶段核对保留但不纳入其签注。`,
    },
    ids,
  )
  return { ok: true, message: `已标记 ${check.kitCode} 需在 ${currentVehicle} 当前车补核验`, state: next, value: { pendingId } }
}

export function resolvePending(
  state: HandoverState,
  pendingId: string,
  resolution: string,
  now: string,
  ids: IdFactory = defaultIdFactory(),
  confirmedQty?: number | null,
): EngineResult {
  const item = state.pending.find((p) => p.id === pendingId)
  if (!item) return fail(`没有待核项 ${pendingId}`)
  if (item.status === '已复核') return fail('该待核项已复核')
  const next = clone(state)
  const target = next.pending.find((p) => p.id === pendingId)!
  target.status = '已复核'
  target.resolvedAt = now
  target.resolution = resolution.trim() || '已现场复核'
  if (item.kind === '清单数量未知' && item.itemName && Number.isInteger(confirmedQty ?? NaN) && (confirmedQty as number) >= 0) {
    const line = next.lines.find((l) => l.kitCode === item.kitCode && l.itemName === item.itemName)
    if (line && line.listOnHand === null) line.listOnHand = confirmedQty as number
  }
  addEvent(
    next,
    {
      at: now,
      kind: '待核复核',
      source: 'physical',
      vehicleCode: item.vehicleCode,
      kitCode: item.kitCode,
      itemName: item.itemName,
      message: `待核项 ${item.kitCode}「${item.itemName ?? ''}」已复核：${target.resolution}`,
    },
    ids,
  )
  return { ok: true, message: '待核项已消解', state: next }
}

export function setTodoStatus(state: HandoverState, todoId: string, status: TodoStatus, now: string, ids: IdFactory = defaultIdFactory()): EngineResult {
  const todo = state.todos.find((t) => t.id === todoId)
  if (!todo) return fail(`没有补料待办 ${todoId}`)
  const next = clone(state)
  const target = next.todos.find((t) => t.id === todoId)!
  target.status = status
  addEvent(
    next,
    {
      at: now,
      kind: '补料待办流转',
      source: 'endorsement',
      vehicleCode: todo.vehicleCode,
      kitCode: todo.kitCode,
      itemName: todo.itemName,
      message: `下一班补料待办 ${todo.id}（${todo.kitCode}「${todo.itemName}」）状态更新为「${status}」。`,
    },
    ids,
  )
  return { ok: true, message: `补料待办已标记为${status}`, state: next }
}

/**
 * 车检缺件签注：只采纳本次车检阶段「实际办结」且关联处置已明确的核对，
 * 按每条核对自带的数量快照生成冻结签注，并把缺件 / 未知结果回写下一班补料待办。
 */
export function endorseVehicle(
  state: HandoverState,
  vehicleCode: string,
  now: string,
  ids: IdFactory = defaultIdFactory(),
  signedBy?: string,
  note?: string,
): EngineResult<{ endorsementId: string }> {
  const stage = activeStage(state, vehicleCode)
  if (!stage) return fail(`没有车辆 ${vehicleCode} 的车检阶段`)
  if (stage.status === '已签注' && stage.endorsementId) {
    return fail(`${vehicleCode} 已完成签注 ${stage.endorsementId}，历史签注不被新结果覆盖`)
  }
  const stageChecks = state.checks.filter((c) => c.stageId === stage.id && !c.adoptedByEndorsement)
  if (stageChecks.length === 0) return fail(`${vehicleCode} 本次车检还没有已办结的包体核对，不能签注`)

  // 关联校验：变更过关联的核对必须先给出处置决定；选择「当前车补核验」的不纳入本车历史签注。
  const eligible: CheckRecord[] = []
  for (const check of stageChecks) {
    const assessment = assessCheckReuse(state, check)
    if (assessment.decisionRequired) {
      return fail(
        `${check.kitCode}「${check.itemName}」核对后发生数量更正 / 移车，车辆与实物清单关联待校验：请先选择「旧号交回」或「当前车补核验」`,
      )
    }
    if (check.reuseDecision === 'current-recheck') continue
    eligible.push(check)
  }
  if (eligible.length === 0) {
    return fail(`${vehicleCode} 本次阶段的核对均已标记为需在当前车补核验，没有可用于本车签注的办结结果`)
  }
  // 同一物品在本阶段多次提交时，签注只冻结最后一次办结结果；更早的核对仍留在审计链可查。
  const latestByItem = new Map<string, CheckRecord>()
  for (const check of eligible) {
    const previous = latestByItem.get(check.itemKey)
    if (!previous || check.at >= previous.at) latestByItem.set(check.itemKey, check)
  }
  const adopted = [...latestByItem.values()].sort((a, b) => (a.at < b.at ? -1 : 1))

  const next = clone(state)
  const endorsementId = ids('END')
  const scopeMap = new Map<string, EndorsementScopeKit>()
  const missing: MissingResult[] = []
  const pendingIds: string[] = []
  const todoIds: string[] = []

  for (const check of adopted) {
    let scope = scopeMap.get(check.kitCode)
    if (!scope) {
      scope = {
        kitCode: check.kitCode,
        vehicleCodeAtStage: check.vehicleCode,
        reuseMode: check.reuseDecision === 'old-number' ? 'old-number' : undefined,
        checkIds: [],
        lines: [],
      }
      scopeMap.set(check.kitCode, scope)
    }
    scope.checkIds.push(check.id)
    scope.lines.push({
      checkId: check.id,
      itemKey: check.itemKey,
      itemName: check.itemName,
      actualQty: check.actualQty,
      basis: structuredClone(check.basis),
      outcome: check.outcome,
      shortage: check.shortage,
    })
    const adoptedCheck = next.checks.find((c) => c.id === check.id)!
    adoptedCheck.adoptedByEndorsement = endorsementId

    if (check.outcome === '缺件') {
      missing.push({
        kitCode: check.kitCode,
        itemName: check.itemName,
        actualQty: check.actualQty,
        basisTotal: check.basis.total,
        shortage: check.shortage,
        reason: '数量不足',
      })
      const todoId = ids('TODO')
      next.todos.push({
        id: todoId,
        createdAt: now,
        shift: state.nextShift,
        status: '待补料',
        vehicleCode,
        kitCode: check.kitCode,
        itemName: check.itemName,
        gapQty: check.shortage,
        reason: `${vehicleCode} 车检缺件签注：${check.kitCode}「${check.itemName}」实物 ${check.actualQty}，${check.basis.label}，缺 ${check.shortage}，回写${state.nextShift}补料待办。`,
        sourceEndorsementId: endorsementId,
      })
      todoIds.push(todoId)
    } else if (check.outcome === '待复核') {
      const pending = next.pending.find((p) => p.sourceCheckId === check.id && p.status === '待核')
      if (pending) pendingIds.push(pending.id)
      const todoId = ids('TODO')
      next.todos.push({
        id: todoId,
        createdAt: now,
        shift: state.nextShift,
        status: '待补料',
        vehicleCode,
        kitCode: check.kitCode,
        itemName: check.itemName,
        gapQty: null,
        reason: `${vehicleCode} 车检缺件签注：${check.kitCode}「${check.itemName}」清单数量未知，不能当 0 或齐备，回写${state.nextShift}补料 / 复核待办。`,
        sourceEndorsementId: endorsementId,
      })
      todoIds.push(todoId)
    }
  }

  const endorsement: Endorsement = {
    id: endorsementId,
    kind: '车检缺件签注',
    at: now,
    stageId: stage.id,
    vehicleCode,
    date: stage.date,
    shift: stage.shift,
    signedBy: signedBy ?? stage.inspector,
    scope: [...scopeMap.values()],
    missing,
    pendingIds,
    todoIds,
    note: note?.trim() || `按 ${vehicleCode} 本次实际办结的车检范围签注，数量采用各次核对当时的快照；签注冻结后不被后续车检结果覆盖。`,
    immutable: true,
  }
  next.endorsements.push(endorsement)
  const targetStage = next.stages.find((s) => s.id === stage.id)!
  targetStage.status = '已签注'
  targetStage.endorsementId = endorsementId

  addEvent(
    next,
    {
      at: now,
      kind: '车检缺件签注',
      source: 'endorsement',
      vehicleCode,
      message: `${vehicleCode} 完成车检缺件签注 ${endorsementId}：办结包体 ${[...scopeMap.keys()].join('、') || '无'}；缺件 ${missing.length} 条；待复核 ${pendingIds.length} 项；回写${state.nextShift}补料待办 ${todoIds.length} 条。`,
    },
    ids,
  )
  for (const todoId of todoIds) {
    const todo = next.todos.find((t) => t.id === todoId)!
    addEvent(
      next,
      {
        at: now,
        kind: '缺件回写补料待办',
        source: 'endorsement',
        vehicleCode,
        kitCode: todo.kitCode,
        itemName: todo.itemName,
        message: `缺件 / 未知结果已回写${state.nextShift}补料待办 ${todoId}。`,
      },
      ids,
    )
  }

  return { ok: true, message: `${vehicleCode} 车检缺件签注完成（${endorsementId}），补料待办已回写`, state: next, value: { endorsementId } }
}

/** 切换手机当前选中车辆（持久化，重开后回到同一车）。 */
export function selectVehicle(state: HandoverState, vehicleCode: string): HandoverState {
  const next = clone(state)
  next.selectedVehicle = vehicleCode
  return next
}

/** 数据水合：旧版本 / 缺字段时用种子兜底，保证重开页面状态完整。 */
export function hydrate(raw: unknown): HandoverState {
  const base = createInitialState()
  if (!raw || typeof raw !== 'object') return base
  const parsed = raw as Partial<HandoverState>
  return {
    ...base,
    ...parsed,
    version: 1,
    vehicles: Array.isArray(parsed.vehicles) && parsed.vehicles.length ? parsed.vehicles : base.vehicles,
    kits: Array.isArray(parsed.kits) ? parsed.kits : base.kits,
    lines: Array.isArray(parsed.lines) ? parsed.lines : base.lines,
    stages: Array.isArray(parsed.stages) ? parsed.stages : base.stages,
    checks: Array.isArray(parsed.checks) ? parsed.checks : base.checks,
    endorsements: Array.isArray(parsed.endorsements) ? parsed.endorsements : base.endorsements,
    pending: Array.isArray(parsed.pending) ? parsed.pending : base.pending,
    todos: Array.isArray(parsed.todos) ? parsed.todos : base.todos,
    events: Array.isArray(parsed.events) ? parsed.events : base.events,
  }
}
