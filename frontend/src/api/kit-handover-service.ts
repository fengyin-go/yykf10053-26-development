/**
 * 出车交接实物对数 本地数据服务：
 * - 剧本聚合状态持久化在独立 localStorage 键，关掉页面 / 重开浏览器都还在；
 * - 关键车辆 / 包体 / 补料量 / 补料待办同步为 gear、medkit 模块的 EntryRow 镜像，
 *   让「车辆检查」「急救包清单」两个既有页面能看到同一批事实。
 */
import { listRows, saveRows } from '@/data/local-store'
import type { EntryRow } from '@/data/types'
import {
  addUnnumberedKit as engineAddUnnumberedKit,
  confirmKitAssociation as engineConfirmAssociation,
  correctReplenish as engineCorrectReplenish,
  createInitialState,
  decideReuse as engineDecideReuse,
  endorseVehicle as engineEndorseVehicle,
  hydrate,
  moveKit as engineMoveKit,
  pickupKit as enginePickupKit,
  resolvePending as engineResolvePending,
  selectVehicle as engineSelectVehicle,
  setTodoStatus as engineSetTodoStatus,
  submitVerification as engineSubmitVerification,
  type EngineResult,
  type HandoverState,
  type ReuseMode,
  type TodoStatus,
  type VerificationEntryInput,
} from '@/domain/kit-handover'

const STORE_KEY = 'rescue-logger:kit-handover:v1'
const MIRROR_TAG = '__kitHandover'

export interface ServiceResult {
  ok: boolean
  message: string
}

let cache: HandoverState | null = null

function readStored(): HandoverState {
  if (typeof window === 'undefined' || !window.localStorage) return createInitialState()
  const raw = window.localStorage.getItem(STORE_KEY)
  if (!raw) {
    const seeded = createInitialState()
    writeStored(seeded)
    return seeded
  }
  try {
    return hydrate(JSON.parse(raw))
  } catch {
    const seeded = createInitialState()
    writeStored(seeded)
    return seeded
  }
}

function writeStored(state: HandoverState): void {
  cache = state
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(STORE_KEY, JSON.stringify(state))
  }
  syncModuleMirrors(state)
}

export function getHandoverState(): HandoverState {
  if (cache === null) cache = readStored()
  return cache
}

export function resetHandoverScenario(): HandoverState {
  const seeded = createInitialState()
  writeStored(seeded)
  return seeded
}

function nowIso(): string {
  return new Date().toISOString()
}

function commit(result: EngineResult<unknown>): ServiceResult {
  if (result.ok && result.state) writeStored(result.state)
  return { ok: result.ok, message: result.message }
}

/* ---------------- 既有 gear / medkit 模块镜像 ---------------- */

function replaceTaggedRows(moduleKey: 'gear' | 'medkit', tagged: EntryRow[]): void {
  const rows = listRows(moduleKey)
  const kept = rows.filter((row) => !row[MIRROR_TAG])
  saveRows(moduleKey, [...kept, ...tagged])
}

/** 把剧本中的车辆、实物清单、下一班补料待办同步成通用模块行（带标签，整体替换）。 */
export function syncModuleMirrors(state: HandoverState): void {
  try {
    const gearRows: EntryRow[] = state.vehicles.map((vehicle, index) => {
      const stage = state.stages
        .filter((s) => s.vehicleCode === vehicle.code)
        .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1))[0]
      const endorsed = stage?.status === '已签注'
      const kitCodes = state.kits.filter((k) => k.currentVehicle === vehicle.code).map((k) => k.code)
      return {
        id: 9400 + index + 1,
        [MIRROR_TAG]: 'gear',
        status: endorsed ? '已确认' : '待确认',
        pending: !endorsed,
        abnormal: false,
        车辆编号: vehicle.code,
        检查日期: stage?.date ?? state.scenarioDate,
        燃油余量: vehicle.fuel,
        里程读数: vehicle.mileage,
        负责人: stage?.inspector ?? state.inspector,
        附注: `出车交接剧本车辆；当前实际随车包体：${kitCodes.join('、') || '无'}${
          endorsed && stage?.endorsementId ? `；车检缺件签注 ${stage.endorsementId} 已冻结` : '；车检缺件签注未完成'
        }`,
      }
    })
    replaceTaggedRows('gear', gearRows)

    const medkitRows: EntryRow[] = state.lines.map((line, index) => {
      const kit = state.kits.find((k) => k.code === line.kitCode)
      const basis = line.listOnHand === null || line.replenishQty === null
        ? '基准未知'
        : `应带基准 ${line.listOnHand + line.replenishQty}（在册 ${line.listOnHand} + 补料 ${line.replenishQty}）`
      return {
        id: 9500 + index + 1,
        [MIRROR_TAG]: 'medkit',
        status: '待确认',
        pending: true,
        abnormal: line.listOnHand === null,
        包体编号: line.kitCode,
        物品名称: line.itemName,
        现有数量: line.listOnHand === null ? '未知' : line.listOnHand,
        补充数量: line.replenishQty === null ? '未知' : line.replenishQty,
        负责人: state.inspector,
        附注: `随车车辆 ${kit?.currentVehicle ?? '?'}；${basis}；更正留痕 ${line.corrections.length} 条`,
        itemKey: line.key,
      }
    })
    state.todos.forEach((todo, index) => {
      medkitRows.push({
        id: 9700 + index + 1,
        [MIRROR_TAG]: 'todo',
        status: todo.status === '已补料' ? '已确认' : '待确认',
        pending: todo.status !== '已补料',
        abnormal: true,
        包体编号: todo.kitCode,
        物品名称: `${todo.itemName}（补料待办）`,
        现有数量: todo.gapQty === null ? '未知' : `缺 ${todo.gapQty}`,
        补充数量: todo.gapQty === null ? '待确认' : todo.gapQty,
        负责人: state.inspector,
        附注: `${todo.shift}补料待办 ${todo.id}｜来源签注 ${todo.sourceEndorsementId ?? '—'}｜${todo.reason}`,
        todoId: todo.id,
      })
    })
    replaceTaggedRows('medkit', medkitRows)
  } catch {
    // 镜像同步失败不影响主流程（例如隐私模式下 localStorage 不可写）。
  }
}

/* ---------------- 动作封装 ---------------- */

export function selectVehicleCode(vehicleCode: string): ServiceResult {
  const next = engineSelectVehicle(getHandoverState(), vehicleCode)
  writeStored(next)
  return { ok: true, message: '' }
}

export function pickup(vehicleCode: string, kitCode: string): ServiceResult {
  return commit(enginePickupKit(getHandoverState(), vehicleCode, kitCode, nowIso()))
}

export function confirmAssociation(kitCode: string, vehicleCode: string): ServiceResult {
  return commit(engineConfirmAssociation(getHandoverState(), kitCode, vehicleCode, nowIso()))
}

export function addUnnumberedKit(vehicleCode: string): ServiceResult {
  return commit(engineAddUnnumberedKit(getHandoverState(), vehicleCode, nowIso()))
}

export function submitKitVerification(
  vehicleCode: string,
  kitCode: string,
  entries: VerificationEntryInput[],
  recheckOf?: string,
): ServiceResult {
  return commit(
    engineSubmitVerification(getHandoverState(), vehicleCode, kitCode, entries, nowIso(), undefined, {
      recheckOf,
    }),
  )
}

export function correctReplenish(itemKey: string, to: number, reason?: string): ServiceResult {
  return commit(engineCorrectReplenish(getHandoverState(), itemKey, to, nowIso(), undefined, undefined, reason))
}

export function moveKit(kitCode: string, targetVehicle: string, reason?: string): ServiceResult {
  return commit(engineMoveKit(getHandoverState(), kitCode, targetVehicle, nowIso(), undefined, reason))
}

export function decideReuse(checkId: string, mode: ReuseMode): ServiceResult {
  return commit(engineDecideReuse(getHandoverState(), checkId, mode, nowIso()))
}

export function resolvePendingItem(pendingId: string, resolution: string, confirmedQty?: number | null): ServiceResult {
  return commit(engineResolvePending(getHandoverState(), pendingId, resolution, nowIso(), undefined, confirmedQty))
}

export function updateTodoStatus(todoId: string, status: TodoStatus): ServiceResult {
  return commit(engineSetTodoStatus(getHandoverState(), todoId, status, nowIso()))
}

export function endorse(vehicleCode: string, note?: string): ServiceResult & { endorsementId?: string } {
  const result = engineEndorseVehicle(getHandoverState(), vehicleCode, nowIso(), undefined, undefined, note)
  if (result.ok && result.state) writeStored(result.state)
  return { ok: result.ok, message: result.message, endorsementId: result.value?.endorsementId }
}

export function handoverStorageKey(): string {
  return STORE_KEY
}
