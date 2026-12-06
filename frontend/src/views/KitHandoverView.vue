<template>
  <div class="kh-page" data-testid="kit-handover-page">
    <header class="kh-topbar">
      <div class="kh-topbar-text">
        <p class="kh-eyebrow">手机端入口 · 出车交接</p>
        <h1>急救包包内实物对数</h1>
        <p class="kh-sub">以已确认的补料量核对必带物品 · {{ state.scenarioDate }} {{ state.currentShift }} · 车检员 {{ state.inspector }}</p>
      </div>
      <div class="kh-top-actions">
        <RouterLink class="kh-btn" to="/medkit" data-testid="link-medkit">急救包清单</RouterLink>
        <RouterLink class="kh-btn" to="/gear" data-testid="link-gear">车辆检查</RouterLink>
        <button class="kh-btn kh-btn-ghost" type="button" data-testid="reset-scenario" @click="resetAll">重置剧本</button>
      </div>
    </header>

    <div class="kh-background" :class="waitingCount > 0 ? 'is-waiting' : 'is-idle'" data-testid="background-status">
      <span class="kh-pulse" aria-hidden="true"></span>
      <span>{{ backgroundText }}</span>
    </div>

    <div v-if="message" class="kh-message" :class="message.type" role="status" data-testid="action-message">
      {{ message.text }}
    </div>

    <nav class="kh-vehicle-tabs" aria-label="车辆选择">
      <button
        v-for="vehicle in state.vehicles"
        :key="vehicle.code"
        type="button"
        class="kh-vehicle-tab"
        :class="{ active: selectedVehicle === vehicle.code }"
        :data-testid="`vehicle-tab-${vehicle.code}`"
        @click="chooseVehicle(vehicle.code)"
      >
        <strong>{{ vehicle.code }}</strong>
        <span class="kh-tab-desc">{{ vehicle.label }}</span>
        <span class="kh-tab-badges">
          <em v-if="tabMeta(vehicle.code).pendingCount > 0" class="kh-badge-warn" :data-testid="`tab-pending-${vehicle.code}`">
            待核 {{ tabMeta(vehicle.code).pendingCount }}
          </em>
          <em v-if="tabMeta(vehicle.code).endorsed" class="kh-badge-ok">已签注</em>
          <em v-else class="kh-badge-muted">检查中</em>
        </span>
      </button>
    </nav>

    <!-- 车辆核对主面板：范围 = 当前实际随车包体 -->
    <section class="kh-card" data-testid="vehicle-panel">
      <header class="kh-card-head">
        <div>
          <h2>{{ selectedVehicle }} 车检阶段</h2>
          <p class="kh-muted">
            {{ stage ? `${stage.date} ${stage.shift} · ${stage.inspector}` : '暂无阶段' }}
            ｜核对规则限定在实际随车包体范围
          </p>
        </div>
        <button
          v-if="stage && stage.status === '进行中'"
          type="button"
          class="kh-btn kh-btn-primary"
          :data-testid="`endorse-${selectedVehicle}`"
          @click="onEndorse"
        >
          车检缺件签注
        </button>
        <span v-else class="kh-tag kh-tag-ok" :data-testid="`stage-done-${selectedVehicle}`">
          已签注 {{ stage?.endorsementId }}
        </span>
      </header>

      <p class="kh-scope" data-testid="scope-note">
        本次实际随车包体：<b data-testid="scope-kits">{{ currentKits.map((kit) => kit.code).join('、') || '无' }}</b>
        <span class="kh-muted">（移走的包体在下方「本阶段历史包体」保留事实）</span>
      </p>

      <div class="kh-agg" data-testid="same-name-aggregation">
        <h3>同名物品汇总（同名只按实际随车包体计算）</h3>
        <div v-for="group in sameGroups" :key="group.itemName" class="kh-agg-row">
          <span class="kh-agg-name">{{ group.itemName }}</span>
          <span class="kh-agg-bodies">
            ×{{ group.bodyCount }} 个随车包体：
            <em v-for="body in group.bodies" :key="body.kitCode" :data-testid="`agg-${group.itemName}-${body.kitCode}`">
              {{ body.kitCode }}（基准 {{ body.basisTotal === null ? '未知' : body.basisTotal }}）
            </em>
          </span>
        </div>
        <p v-if="!sameGroups.length" class="kh-muted">当前车辆暂无随车物品</p>
      </div>

      <!-- 当前随车包体卡片 -->
      <article
        v-for="kit in currentKits"
        :key="kit.code"
        class="kh-kit"
        :data-testid="`kit-card-${kit.code}`"
        :data-code-missing="kit.codeMissing"
      >
        <header class="kh-kit-head">
          <div>
            <h3>
              包体 {{ kit.codeMissing ? '编号缺失' : kit.code }}
              <span class="kh-tag" :class="kit.codeMissing ? 'kh-tag-warn' : 'kh-tag-info'">
                {{ kit.codeMissing ? `编号缺失·临时号 ${kit.code}` : '实际随车' }}
              </span>
            </h3>
            <p class="kh-muted">
              当前所属车辆 {{ kit.currentVehicle }}
              <template v-if="kit.association">｜车辆与实物清单关联已校验（{{ kit.association.vehicleCode }}）</template>
            </p>
          </div>
          <div class="kh-kit-head-actions">
            <button
              v-if="isStageActive && !stagePickup(kit)"
              type="button"
              class="kh-btn"
              :data-testid="`pickup-${kit.code}`"
              @click="onPickup(kit)"
            >
              领取包体
            </button>
            <span v-else-if="stagePickup(kit)" class="kh-tag kh-tag-ok" :data-testid="`picked-${kit.code}`">
              已领取 {{ fmtTime(stagePickup(kit)?.at ?? '') }}
            </span>
            <button
              v-if="kit.codeMissing && !kit.association"
              type="button"
              class="kh-btn kh-btn-warn"
              :data-testid="`associate-${kit.code}`"
              @click="onAssociate(kit)"
            >
              校验车辆↔清单关联
            </button>
          </div>
        </header>

        <p
          v-if="stagePickup(kit) && !kitStageChecks(kit).length"
          class="kh-waiting"
          data-testid="waiting-indicator"
        >
          <span class="kh-pulse kh-pulse-sm" aria-hidden="true"></span>
          已领取 {{ kit.code }}，手机后台等待复核结果…
        </p>

        <!-- 物品行：实物对数 + 补料量来源 -->
        <div v-for="line in linesOfKit(kit.code)" :key="line.key" class="kh-line" :data-testid="`line-${line.key}`">
          <div class="kh-line-title">
            <strong>{{ line.itemName }}</strong>
            <span class="kh-muted">
              清单在册 {{ line.listOnHand === null ? '未知' : line.listOnHand }}{{ line.unit }}
              ｜已确认补料量（增补）
              <b :data-testid="`replenish-current-${line.key}`">{{ line.replenishQty === null ? '未知' : line.replenishQty }}</b>{{ line.unit }}
            </span>
          </div>
          <div class="kh-basis" :data-testid="`basis-${line.key}`">核对基准：{{ basisLabel(line) }}</div>

          <div class="kh-count-row">
            <label class="kh-unknown-label">
              <input
                type="checkbox"
                :data-testid="`unknown-toggle-${line.key}`"
                :checked="isUnknownMode(line)"
                @change="toggleUnknown(line, ($event.target as HTMLInputElement).checked)"
              />
              数量未知（写入待复核清单：不当 0、不算齐备）
            </label>
            <div v-if="!isUnknownMode(line)" class="kh-input-group">
              <input
                v-model="countInputs[line.key]"
                type="number"
                min="0"
                step="1"
                inputmode="numeric"
                class="kh-input"
                :data-testid="`count-input-${line.key}`"
                :placeholder="`填写 ${line.itemName} 现场实物数`"
              />
              <button
                v-if="lastCheck(line)"
                type="button"
                class="kh-link"
                :data-testid="`prefill-${line.key}`"
                @click="prefillLine(line)"
              >
                沿用上次点数 {{ lastCheck(line)?.actualQty }}
              </button>
            </div>
          </div>

          <div
            v-if="latestStageCheck(line)"
            class="kh-result"
            :class="resultClass(latestStageCheck(line)?.outcome)"
            :data-testid="`check-result-${line.key}`"
          >
            <span>
              本次核对：实物 <b>{{ latestStageCheck(line)?.actualQty === null ? '未知' : latestStageCheck(line)?.actualQty }}</b>
              ｜采用基准 <b>{{ latestStageCheck(line)?.basis.total === null ? '未知' : latestStageCheck(line)?.basis.total }}</b>
              ｜结论 <b>{{ latestStageCheck(line)?.outcome }}</b>
              <template v-if="latestStageCheck(line)?.shortage">（缺 {{ latestStageCheck(line)?.shortage }}）</template>
            </span>
            <span class="kh-tag" :class="latestStageCheck(line)?.adoptedByEndorsement ? 'kh-tag-ok' : 'kh-tag-warn'">
              {{ latestStageCheck(line)?.adoptedByEndorsement
                ? `已随签注 ${latestStageCheck(line)?.adoptedByEndorsement}`
                : '已现场完成·未签注' }}
            </span>
          </div>

          <div class="kh-correct-row kh-correct-inline" :data-testid="`correct-row-${line.key}`">
            <span class="kh-correct-label">更正已确认补料量（增补）</span>
            <input
              v-model="correctionInputs[line.key]"
              type="number"
              min="0"
              class="kh-input kh-correct-qty"
              :data-testid="`correction-input-${line.key}`"
              placeholder="更正后的增补量"
            />
            <input
              v-model="correctionReasons[line.key]"
              type="text"
              class="kh-input kh-input-grow"
              :data-testid="`correction-reason-${line.key}`"
              placeholder="更正原因（可选）"
            />
            <button
              type="button"
              class="kh-btn kh-btn-primary"
              :data-testid="`correct-replenish-${line.key}`"
              @click="onCorrect(line)"
            >
              更正补料量
            </button>
          </div>

          <details class="kh-source" :data-testid="`source-replenish-${line.key}`">
            <summary>补料量来源与更正留痕（两个来源分别可追）</summary>
            <div class="kh-source-body">
              <p class="kh-source-line">
                <span class="kh-source-chip kh-source-physical">来源 A · 现场实物核对</span>
                见本包「现场实物核对来源」与核对记录（实物数、核对当时基准快照独立保存，更正补料量不会改写它）。
              </p>
              <p class="kh-source-line">
                <span class="kh-source-chip kh-source-replenish">来源 B · 已确认补料量</span>
                当前确认值：<b data-testid="`replenish-source-value-${line.key}`">{{ line.replenishQty === null ? '未知' : line.replenishQty }}</b>
                {{ line.unit }}；变更链（更正前后分别留痕）：
              </p>
              <ul class="kh-corr-list">
                <li v-for="correction in line.corrections" :key="correction.id" :data-testid="`correction-${correction.id}`">
                  {{ fmtDateTime(correction.at) }}：{{ correction.from === null ? '初始确认' : correction.from }}
                  → <b>{{ correction.to }}</b>（{{ correction.by }}｜{{ correction.reason }}）
                </li>
                <li v-if="!line.corrections.length" class="kh-muted">暂无更正记录</li>
              </ul>
            </div>
          </details>
        </div>

        <div class="kh-kit-foot">
          <button
            type="button"
            class="kh-btn kh-btn-primary kh-btn-block"
            :data-testid="`submit-verify-${kit.code}`"
            :disabled="!isStageActive"
            @click="onSubmit(kit)"
          >
            提交 {{ kit.code }} 包内实物核对
          </button>
        </div>

        <div class="kh-move-row" :data-testid="`move-row-${kit.code}`">
          <span class="kh-move-label">移车交接：</span>
          <select v-model="moveTargets[kit.code]" class="kh-input kh-select" :data-testid="`move-target-${kit.code}`">
            <option v-for="other in moveTargetVehicles(kit)" :key="other.code" :value="other.code">{{ other.code }}</option>
          </select>
          <input
            v-model="moveReasons[kit.code]"
            type="text"
            class="kh-input kh-input-grow"
            :data-testid="`move-reason-${kit.code}`"
            placeholder="移车原因（可选）"
          />
          <button type="button" class="kh-btn" :data-testid="`move-kit-${kit.code}`" @click="onMove(kit)">
            移包到 {{ moveTargetLabel(kit) }}
          </button>
        </div>

        <div class="kh-physical-source" :data-testid="`source-physical-${kit.code}`">
          <h4>现场实物核对来源（独立留痕）</h4>
          <ul class="kh-check-list">
            <li v-for="check in kitChecks(kit)" :key="check.id" :data-testid="`physical-check-${check.id}`">
              {{ fmtDateTime(check.at) }}｜{{ check.vehicleCode }} 阶段｜{{ check.itemName }}
              实物 <b>{{ check.actualQty === null ? '未知' : check.actualQty }}</b>
              （核对当时基准 {{ check.basis.total === null ? '未知' : check.basis.total }}）→ {{ check.outcome }}
              <span v-if="check.recheckOf" class="kh-tag kh-tag-info">补核验·关联 {{ check.recheckOf }}</span>
            </li>
            <li v-if="!kitChecks(kit).length" class="kh-muted">尚无现场核对记录</li>
          </ul>
        </div>
      </article>

      <!-- 本阶段已办但已移走的包（如 V42 阶段的 K42 移到 V43） -->
      <article
        v-for="kit in historyKits"
        :key="`history-${kit.code}`"
        class="kh-kit kh-kit-history"
        :data-testid="`history-kit-${kit.code}`"
      >
        <header class="kh-kit-head">
          <div>
            <h3>
              包体 {{ kit.code }}
              <span class="kh-tag kh-tag-info">本阶段已办 · 现属 {{ kit.currentVehicle }}</span>
            </h3>
            <p class="kh-muted">该包在 {{ selectedVehicle }} 阶段的领取与核对事实保留；原车签注按阶段快照核对。</p>
          </div>
        </header>

        <div
          v-for="check in stageKitChecks(kit)"
          :key="check.id"
          class="kh-result"
          :class="resultClass(check.outcome)"
          :data-testid="`check-result-${check.itemKey}`"
        >
          <span>
            {{ check.itemName }}：实物 <b>{{ check.actualQty === null ? '未知' : check.actualQty }}</b>
            ｜核对当时采用基准 <b>{{ check.basis.total === null ? '未知' : check.basis.total }}</b>
            （{{ check.basis.label }}）｜{{ check.outcome }}
            <template v-if="check.shortage">（缺 {{ check.shortage }}）</template>
          </span>
          <span class="kh-tag" :class="check.adoptedByEndorsement ? 'kh-tag-ok' : 'kh-tag-warn'">
            {{ check.adoptedByEndorsement ? `已随签注 ${check.adoptedByEndorsement}` : '已现场完成·未签注' }}
          </span>
        </div>

        <div v-for="check in undecidedChangedChecks(kit)" :key="`reuse-${check.id}`" class="kh-reuse" :data-testid="`reuse-panel-${check.id}`">
          <p class="kh-reuse-reasons">
            <b>车辆与实物清单关联校验：</b>{{ assess(check).reasons.join('；') || '关联一致' }}
          </p>
          <div class="kh-reuse-actions">
            <button
              type="button"
              class="kh-btn kh-btn-primary"
              :data-testid="`reuse-old-${kit.code}`"
              @click="onDecide(check, 'old-number')"
            >
              用旧号 {{ kit.code }} 交回 · 沿用当次核对签注 {{ selectedVehicle }}
            </button>
            <button
              type="button"
              class="kh-btn kh-btn-warn"
              :data-testid="`recheck-flag-${kit.code}`"
              @click="onDecide(check, 'current-recheck')"
            >
              标记：需在当前车 {{ kit.currentVehicle }} 补一次核验
            </button>
          </div>
        </div>

        <div v-for="check in decidedChecks(kit)" :key="`decided-${check.id}`" class="kh-reuse-done" :data-testid="`reuse-done-${check.id}`">
          关联处置：
          <b v-if="check.reuseDecision === 'old-number'">
            已用旧号 {{ kit.code }} 交回，当次核对用于 {{ check.vehicleCode }} 历史缺件签注
          </b>
          <b v-else>已标记在当前车 {{ kit.currentVehicle }} 补一次核验</b>
          <span v-if="check.adoptedByEndorsement">｜已采纳进签注 {{ check.adoptedByEndorsement }}（冻结）</span>
        </div>

        <div class="kh-trail" :data-testid="`kit-trail-${kit.code}`">
          <h4>包体轨迹：两个不同车检阶段的领取与移车事实可查</h4>
          <ol class="kh-trail-list">
            <li v-for="(fact, index) in trail(kit.code)" :key="`${fact.at}-${index}`" :data-testid="`trail-${kit.code}-${index}`">
              <time>{{ fmtDateTime(fact.at) }}</time>
              <span class="kh-source-tag" :data-source="fact.source">{{ sourceLabel(fact.source) }}</span>
              <span>{{ fact.message }}</span>
            </li>
          </ol>
        </div>
      </article>

      <div class="kh-add-unnumbered">
        <button type="button" class="kh-btn kh-btn-ghost" data-testid="add-unnumbered" @click="onAddUnnumbered">
          登记包体编号缺失的包（触发关联校验规则）
        </button>
      </div>
    </section>

    <!-- 当前车辆的签注结果卡片（冻结快照） -->
    <section
      v-for="endorsement in endorsementsOfVehicle"
      :key="endorsement.id"
      class="kh-card kh-endorsement-card"
      :data-testid="`endorsement-card-${endorsement.vehicleCode}`"
    >
      <header class="kh-card-head">
        <div>
          <h2>车检缺件签注 · {{ endorsement.vehicleCode }}</h2>
          <p class="kh-muted">{{ endorsement.id }} ｜ {{ fmtDateTime(endorsement.at) }} ｜ 签注人 {{ endorsement.signedBy }}</p>
        </div>
        <span class="kh-tag kh-tag-ok">快照已冻结</span>
      </header>
      <p class="kh-note" data-testid="endorsement-note">{{ endorsement.note }}</p>
      <div class="kh-table-scroll">
        <table class="kh-snap-table">
          <thead>
            <tr><th>包体</th><th>物品</th><th>现场实物数</th><th>签注所采用的数量（核实当时快照）</th><th>结论</th></tr>
          </thead>
          <tbody>
            <tr v-for="row in snapshotRows(endorsement)" :key="`${row.scope.kitCode}-${row.line.checkId}`" :data-testid="`endorse-row-${row.scope.kitCode}-${row.line.itemKey}`">
              <td>
                {{ row.scope.kitCode }}
                <span v-if="row.scope.reuseMode === 'old-number'" class="kh-tag kh-tag-info">旧号沿用</span>
              </td>
              <td>{{ row.line.itemName }}</td>
              <td>{{ row.line.actualQty === null ? '未知' : row.line.actualQty }}</td>
              <td>
                <b>{{ row.line.basis.total === null ? '未知' : row.line.basis.total }}</b>
                <span class="kh-muted">（{{ row.line.basis.label }}）</span>
              </td>
              <td>
                <span class="kh-tag" :class="resultClass(row.line.outcome)">{{ row.line.outcome }}</span>
                <span v-if="row.line.shortage">缺 {{ row.line.shortage }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-if="endorsement.missing.length" class="kh-missing-line" data-testid="endorsement-missing">
        缺件结果：
        <span v-for="item in endorsement.missing" :key="`${item.kitCode}-${item.itemName}`">
          {{ item.kitCode }}「{{ item.itemName }}」缺 {{ item.shortage }}；
        </span>
      </div>
      <div v-if="endorsement.todoIds.length" class="kh-todo-writeback" data-testid="endorsement-todos">
        已回写{{ endorsement.shift === state.currentShift ? state.nextShift : '下一班' }}补料待办：
        <span v-for="todoId in endorsement.todoIds" :key="todoId" class="kh-todo-id">{{ todoId }}</span>
      </div>
    </section>

    <div class="kh-grid">
      <!-- 待复核清单 -->
      <section class="kh-card" data-testid="pending-list">
        <header class="kh-card-head">
          <h2>待复核清单</h2>
          <span class="kh-tag kh-tag-warn" data-testid="pending-count">{{ openPendingItems.length }} 项待核</span>
        </header>
        <p class="kh-muted">未知清单数量写入这里：既不能当零，也不能算齐备；关掉页面重开仍在。</p>
        <ul class="kh-pending-list">
          <li
            v-for="item in state.pending"
            :key="item.id"
            class="kh-pending-item"
            :data-testid="`pending-item-${item.kitCode}`"
            :data-status="item.status"
          >
            <div class="kh-pending-head">
              <span class="kh-tag" :class="item.status === '待核' ? 'kh-tag-warn' : 'kh-tag-ok'">{{ item.status }}</span>
              <b>{{ item.kitCode }}</b>
              <span>{{ item.itemName || '包体' }}</span>
              <span class="kh-tag kh-tag-info">{{ item.kind }}</span>
              <span class="kh-muted">{{ item.vehicleCode }} / {{ item.stageId.replace('ST-', '') }}</span>
            </div>
            <p>{{ item.detail }}</p>
            <div v-if="item.status === '待核'" class="kh-resolve-row">
              <input
                v-model="resolveText[item.id]"
                type="text"
                class="kh-input kh-input-grow"
                :data-testid="`resolve-text-${item.id}`"
                placeholder="复核结论（可选）"
              />
              <input
                v-model.number="resolveQty[item.id]"
                type="number"
                min="0"
                class="kh-input kh-input-qty"
                :data-testid="`resolve-qty-${item.id}`"
                placeholder="确认数量"
              />
              <button type="button" class="kh-btn" :data-testid="`resolve-${item.id}`" @click="onResolve(item)">复核消解</button>
            </div>
            <p v-else class="kh-muted" data-testid="`resolved-${item.id}`">已复核：{{ item.resolution }}（{{ fmtDateTime(item.resolvedAt ?? '') }}）</p>
          </li>
          <li v-if="!state.pending.length" class="kh-muted kh-empty">暂无待核项</li>
        </ul>
      </section>

      <!-- 下一班补料待办 -->
      <section class="kh-card" data-testid="todo-list">
        <header class="kh-card-head">
          <h2>下一班补料待办 · {{ state.nextShift }}</h2>
          <span class="kh-tag kh-tag-info" data-testid="todo-count">{{ openTodoItems.length }} 项未闭环</span>
        </header>
        <p class="kh-muted">车检缺件签注的缺件 / 未知结果自动回写，可在「急救包清单」模块看到镜像记录。</p>
        <ul class="kh-todo-list">
          <li v-for="todo in state.todos" :key="todo.id" class="kh-todo-item" :data-testid="`todo-item-${todo.id}`" :data-status="todo.status">
            <div class="kh-pending-head">
              <span class="kh-tag" :class="todo.status === '待补料' ? 'kh-tag-warn' : 'kh-tag-ok'">{{ todo.status }}</span>
              <b>{{ todo.vehicleCode }} / {{ todo.kitCode }} / {{ todo.itemName }}</b>
              <span>建议补料：<b>{{ todo.gapQty === null ? '数量待确认' : todo.gapQty }}</b></span>
            </div>
            <p>{{ todo.reason }}</p>
            <p class="kh-muted">来源签注：{{ todo.sourceEndorsementId ?? '—' }} ｜ 生成于 {{ fmtDateTime(todo.createdAt) }}</p>
            <button
              v-if="todo.status === '待补料'"
              type="button"
              class="kh-btn"
              :data-testid="`todo-done-${todo.id}`"
              @click="onTodoDone(todo)"
            >
              标记已补料
            </button>
          </li>
          <li v-if="!state.todos.length" class="kh-muted kh-empty">暂无补料待办；车检缺件签注后自动回写</li>
        </ul>
      </section>
    </div>

    <!-- 历史签注档案 -->
    <section class="kh-card" data-testid="endorsement-history">
      <header class="kh-card-head">
        <h2>已签车检档案（历史数据兼容）</h2>
        <span class="kh-muted">能按核实当时的包体与数量重新核对</span>
      </header>
      <div v-for="endorsement in state.endorsements" :key="`hist-${endorsement.id}`" class="kh-endorse-archive" :data-testid="`archive-${endorsement.id}`">
        <div class="kh-archive-head">
          <b>{{ endorsement.id }}</b>
          <span>{{ endorsement.vehicleCode }} · {{ endorsement.date }} {{ endorsement.shift }} · {{ endorsement.signedBy }}</span>
          <span class="kh-tag kh-tag-ok">immutable 快照</span>
        </div>
        <table class="kh-snap-table">
          <thead>
            <tr><th>包体</th><th>物品</th><th>当时实物</th><th>当时采用数量</th><th>当时结论</th></tr>
          </thead>
          <tbody>
            <tr v-for="row in snapshotRows(endorsement)" :key="`arch-${row.line.checkId}`">
              <td>{{ row.scope.kitCode }}</td>
              <td>{{ row.line.itemName }}</td>
              <td>{{ row.line.actualQty === null ? '未知' : row.line.actualQty }}</td>
              <td>{{ row.line.basis.total === null ? '未知' : row.line.basis.total }}（{{ row.line.basis.label }}）</td>
              <td><span class="kh-tag" :class="resultClass(row.line.outcome)">{{ row.line.outcome }}</span></td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- 全过程审计时间线 -->
    <section class="kh-card" data-testid="event-timeline">
      <header class="kh-card-head">
        <h2>全过程留痕时间线</h2>
        <span class="kh-muted">领取 · 核对 · 更正 · 移车 · 交回 · 签注 · 回写</span>
      </header>
      <ol class="kh-timeline">
        <li v-for="event in sortedEvents" :key="event.id" :data-testid="`event-${event.id}`">
          <time>{{ fmtDateTime(event.at) }}</time>
          <span class="kh-source-tag" :data-source="event.source">{{ sourceLabel(event.source) }}</span>
          <span class="kh-timeline-message">{{ event.message }}</span>
        </li>
      </ol>
    </section>

    <footer class="kh-foot">
      数据持久化在本机浏览器 localStorage（{{ storageKey }}）：关闭页面重新打开后，仍可对照签注所采用的数量，并看到下一轮待核。
      <RouterLink to="/">返回运营概览</RouterLink>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'

import {
  addUnnumberedKit as serviceAddUnnumbered,
  confirmAssociation as serviceConfirmAssociation,
  correctReplenish as serviceCorrectReplenish,
  decideReuse as serviceDecideReuse,
  endorse as serviceEndorse,
  getHandoverState,
  moveKit as serviceMoveKit,
  pickup as servicePickup,
  resolvePendingItem as serviceResolvePending,
  resetHandoverScenario,
  selectVehicleCode,
  submitKitVerification,
  updateTodoStatus,
  handoverStorageKey,
  type ServiceResult,
} from '@/api/kit-handover-service'
import {
  activeStage,
  assessCheckReuse,
  basisOf,
  currentKitsOnVehicle,
  kitTrail,
  openPending,
  openTodos,
  sameNameAggregation,
  stageHistoricalKits,
  type AuditEvent,
  type CheckRecord,
  type Endorsement,
  type HandoverState,
  type Kit,
  type KitLine,
  type PendingItem,
  type ReplenishTodo,
  type ReuseMode,
  type EventSource as SourceEventSource,
} from '@/domain/kit-handover'

const storageKey = handoverStorageKey()
const state = ref<HandoverState>(getHandoverState())
const selectedVehicle = ref<string>(state.value.selectedVehicle || 'V42')
const message = ref<{ type: 'ok' | 'err'; text: string } | null>(null)

const countInputs = reactive<Record<string, string>>({})
const unknownOverride = reactive<Record<string, boolean>>({})
const correctionInputs = reactive<Record<string, string>>({})
const correctionReasons = reactive<Record<string, string>>({})
const moveTargets = reactive<Record<string, string>>({})
const moveReasons = reactive<Record<string, string>>({})
const resolveText = reactive<Record<string, string>>({})
const resolveQty = reactive<Record<string, number | string>>({})

const stage = computed(() => activeStage(state.value, selectedVehicle.value))
const isStageActive = computed(() => stage.value?.status === '进行中')
const currentKits = computed(() => currentKitsOnVehicle(state.value, selectedVehicle.value))
const historyKits = computed(() => (stage.value ? stageHistoricalKits(state.value, stage.value) : []))
const sameGroups = computed(() => sameNameAggregation(state.value, selectedVehicle.value))
const openPendingItems = computed(() => openPending(state.value))
const openTodoItems = computed(() => openTodos(state.value))
const endorsementsOfVehicle = computed(() =>
  state.value.endorsements
    .filter((item) => item.vehicleCode === selectedVehicle.value)
    .sort((a, b) => (a.at < b.at ? 1 : -1)),
)
const sortedEvents = computed<AuditEvent[]>(() => [...state.value.events].sort((a, b) => (a.at < b.at ? 1 : -1)))

const waitingCount = computed(() => {
  if (!stage.value) return 0
  return currentKits.value.filter((kit) => {
    const picked = kit.pickups.some((p) => p.stageId === stage.value!.id)
    const checked = state.value.checks.some((c) => c.stageId === stage.value!.id && c.kitCode === kit.code)
    return picked && !checked
  }).length
})

const backgroundText = computed(() =>
  waitingCount.value > 0
    ? `车检员已领取 ${waitingCount.value} 只包体，手机在后台等待复核结果回传…`
    : '当前车辆没有等待中的领取核对；核对结果与签注状态实时保存在本机。',
)

function flash(type: 'ok' | 'err', text: string): void {
  message.value = { type, text }
}

function refresh(): void {
  state.value = getHandoverState()
}

function run(action: () => ServiceResult): void {
  const result = action()
  if (result.ok) {
    flash('ok', result.message)
    refresh()
  } else {
    flash('err', result.message)
  }
}

function resetAll(): void {
  state.value = resetHandoverScenario()
  selectedVehicle.value = 'V42'
  for (const key of Object.keys(countInputs)) delete countInputs[key]
  for (const key of Object.keys(unknownOverride)) delete unknownOverride[key]
  for (const key of Object.keys(correctionInputs)) delete correctionInputs[key]
  for (const key of Object.keys(correctionReasons)) delete correctionReasons[key]
  for (const key of Object.keys(moveTargets)) delete moveTargets[key]
  for (const key of Object.keys(moveReasons)) delete moveReasons[key]
  flash('ok', '剧本已重置为出车前状态：V42 随车 K42/K43 待领取核对，K42 敷料增补量为 1，K43 清单数量未知。')
}

function chooseVehicle(code: string): void {
  selectedVehicle.value = code
  selectVehicleCode(code)
  refresh()
}

function tabMeta(code: string): { pendingCount: number; endorsed: boolean } {
  const current = activeStage(state.value, code)
  return {
    pendingCount: state.value.pending.filter((p) => p.vehicleCode === code && p.status === '待核').length,
    endorsed: current?.status === '已签注',
  }
}

function linesOfKit(kitCode: string): KitLine[] {
  return state.value.lines.filter((line) => line.kitCode === kitCode)
}

function basisLabel(line: KitLine): string {
  return basisOf(line).label
}

function isUnknownMode(line: KitLine): boolean {
  return unknownOverride[line.key] ?? line.listOnHand === null
}

function toggleUnknown(line: KitLine, checked: boolean): void {
  unknownOverride[line.key] = checked
}

function stagePickup(kit: Kit) {
  if (!stage.value) return undefined
  return kit.pickups.find((pickup) => pickup.stageId === stage.value?.id)
}

function kitStageChecks(kit: Kit): CheckRecord[] {
  if (!stage.value) return []
  return state.value.checks
    .filter((check) => check.stageId === stage.value?.id && check.kitCode === kit.code)
    .sort((a, b) => (a.at < b.at ? -1 : 1))
}

function latestStageCheck(line: KitLine): CheckRecord | undefined {
  return state.value.checks
    .filter((check) => check.stageId === stage.value?.id && check.itemKey === line.key)
    .sort((a, b) => (a.at < b.at ? 1 : -1))[0]
}

function lastCheck(line: KitLine): CheckRecord | undefined {
  return state.value.checks.filter((check) => check.itemKey === line.key).sort((a, b) => (a.at < b.at ? 1 : -1))[0]
}

function prefillLine(line: KitLine): void {
  const check = lastCheck(line)
  if (check && check.actualQty !== null) {
    countInputs[line.key] = String(check.actualQty)
    unknownOverride[line.key] = false
  }
}

function kitChecks(kit: Kit): CheckRecord[] {
  return state.value.checks.filter((check) => check.kitCode === kit.code).sort((a, b) => (a.at < b.at ? 1 : -1))
}

function stageKitChecks(kit: Kit): CheckRecord[] {
  return kitStageChecks(kit)
}

function assess(check: CheckRecord) {
  return assessCheckReuse(state.value, check)
}

function undecidedChangedChecks(kit: Kit): CheckRecord[] {
  return kitStageChecks(kit).filter((check) => assessCheckReuse(state.value, check).decisionRequired)
}

function decidedChecks(kit: Kit): CheckRecord[] {
  return kitStageChecks(kit).filter((check) => Boolean(check.reuseDecision))
}

function trail(kitCode: string) {
  return kitTrail(state.value, kitCode)
}

interface SnapshotRow {
  scope: Endorsement['scope'][number]
  line: Endorsement['scope'][number]['lines'][number]
}

function snapshotRows(endorsement: Endorsement): SnapshotRow[] {
  const rows: SnapshotRow[] = []
  for (const scope of endorsement.scope) {
    for (const line of scope.lines) rows.push({ scope, line })
  }
  return rows
}

function moveTargetVehicles(kit: Kit) {
  return state.value.vehicles.filter((vehicle) => vehicle.code !== kit.currentVehicle)
}

function moveTargetLabel(kit: Kit): string {
  return moveTargets[kit.code] ?? moveTargetVehicles(kit)[0]?.code ?? ''
}

function resultClass(outcome: CheckRecord['outcome'] | undefined): string {
  if (outcome === '相符') return 'kh-result-ok'
  if (outcome === '缺件') return 'kh-result-bad'
  if (outcome === '待复核') return 'kh-result-warn'
  return ''
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

function fmtTime(iso: string): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso.slice(11, 16)
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function fmtDateTime(iso: string): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso.slice(0, 16).replace('T', ' ')
  return `${date.getMonth() + 1}/${date.getDate()} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function sourceLabel(source: SourceEventSource): string {
  const labels: Record<SourceEventSource, string> = {
    system: '系统',
    pickup: '领取',
    physical: '实物核对',
    replenish: '补料量',
    association: '关联/移车',
    endorsement: '签注',
  }
  return labels[source]
}

/* ---------------- 动作处理 ---------------- */

function onPickup(kit: Kit): void {
  run(() => servicePickup(selectedVehicle.value, kit.code))
}

function onAssociate(kit: Kit): void {
  run(() => serviceConfirmAssociation(kit.code, selectedVehicle.value))
}

function onAddUnnumbered(): void {
  run(() => serviceAddUnnumbered(selectedVehicle.value))
}

function onSubmit(kit: Kit): void {
  const entries = linesOfKit(kit.code).map((line) => {
    if (isUnknownMode(line)) return { itemKey: line.key, actualQty: null, unknown: true as const }
    // type="number" 的 v-model 会被 Vue 自动转成 number，这里统一按字符串解析。
    const raw = String(countInputs[line.key] ?? '').trim()
    if (raw === '') throw new Error(`请填写「${line.itemName}」现场实物数，或勾选数量未知`)
    const qty = Number(raw)
    if (!Number.isInteger(qty) || qty < 0) throw new Error(`「${line.itemName}」实物数量必须是非负整数`)
    return { itemKey: line.key, actualQty: qty }
  })
  try {
    const prior = kitChecks(kit)
      .filter((check) => check.stageId !== stage.value?.id)
      .sort((a, b) => (a.at < b.at ? 1 : -1))[0]
    run(() => submitKitVerification(selectedVehicle.value, kit.code, entries, prior?.id))
  } catch (error) {
    flash('err', error instanceof Error ? error.message : '核对提交失败')
  }
}

function onCorrect(line: KitLine): void {
  const raw = String(correctionInputs[line.key] ?? '').trim()
  const value = Number(raw)
  if (raw === '' || !Number.isInteger(value) || value < 0) {
    flash('err', '请输入非负整数的更正后增补量')
    return
  }
  const reason = correctionReasons[line.key] ?? ''
  run(() => serviceCorrectReplenish(line.key, value, reason))
  correctionInputs[line.key] = ''
}

function onMove(kit: Kit): void {
  const target = moveTargets[kit.code] ?? moveTargetVehicles(kit)[0]?.code
  if (!target) {
    flash('err', '没有可移入的车辆')
    return
  }
  run(() => serviceMoveKit(kit.code, target, moveReasons[kit.code] ?? ''))
}

function onDecide(check: CheckRecord, mode: ReuseMode): void {
  run(() => serviceDecideReuse(check.id, mode))
}

function onEndorse(): void {
  run(() => serviceEndorse(selectedVehicle.value))
}

function onResolve(item: PendingItem): void {
  const rawQty = resolveQty[item.id]
  const qty = rawQty === '' || rawQty === undefined ? null : Number(rawQty)
  if (qty !== null && (!Number.isInteger(qty) || qty < 0)) {
    flash('err', '确认数量必须是非负整数')
    return
  }
  run(() => serviceResolvePending(item.id, resolveText[item.id] ?? '', qty))
}

function onTodoDone(todo: ReplenishTodo): void {
  run(() => updateTodoStatus(todo.id, '已补料'))
}
</script>

<style scoped>
.kh-page {
  max-width: 680px;
  margin: 0 auto;
  padding-bottom: 40px;
}
.kh-topbar {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  flex-wrap: wrap;
  margin: 8px 0 14px;
}
.kh-eyebrow {
  margin: 0 0 4px;
  font-size: 12px;
  letter-spacing: 0.12em;
  color: #8a5a1e;
  font-weight: 700;
}
.kh-topbar h1 {
  font-size: 24px;
  margin: 0 0 6px;
  letter-spacing: -0.02em;
}
.kh-sub {
  margin: 0;
  font-size: 12.5px;
  color: var(--muted, #50665e);
  line-height: 1.6;
}
.kh-top-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.kh-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 40px;
  padding: 8px 14px;
  border-radius: 10px;
  border: 1px solid #9eafa4;
  background: #fff;
  color: #193a2e;
  font-size: 13.5px;
  font-weight: 600;
  cursor: pointer;
  text-decoration: none;
  font-family: inherit;
}
.kh-btn:hover {
  border-color: #175849;
  background: #f1f6f2;
}
.kh-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.kh-btn-primary {
  background: #175849;
  border-color: #175849;
  color: #fff;
}
.kh-btn-primary:hover {
  background: #10402f;
}
.kh-btn-warn {
  border-color: #b42318;
  color: #b42318;
  background: #fff;
}
.kh-btn-warn:hover {
  background: #fef3f2;
}
.kh-btn-ghost {
  background: transparent;
}
.kh-btn-block {
  width: 100%;
}
.kh-link {
  border: none;
  background: none;
  color: #175849;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
  padding: 0;
  text-decoration: underline;
  font-family: inherit;
}
.kh-background {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border-radius: 12px;
  font-size: 13px;
  margin-bottom: 12px;
  border: 1px solid;
}
.kh-background.is-waiting {
  background: #fff7e8;
  border-color: #e4b866;
  color: #7a4d0c;
}
.kh-background.is-idle {
  background: #eef4f0;
  border-color: #c4d6cb;
  color: #345040;
}
.kh-pulse {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #d97706;
  box-shadow: 0 0 0 0 rgba(217, 119, 6, 0.5);
  animation: kh-pulse 1.6s infinite;
  flex: none;
}
.kh-pulse-sm {
  width: 8px;
  height: 8px;
}
.kh-background.is-idle .kh-pulse {
  background: #175849;
  animation: none;
}
@keyframes kh-pulse {
  0% { box-shadow: 0 0 0 0 rgba(217, 119, 6, 0.45); }
  70% { box-shadow: 0 0 0 8px rgba(217, 119, 6, 0); }
  100% { box-shadow: 0 0 0 0 rgba(217, 119, 6, 0); }
}
.kh-message {
  padding: 10px 14px;
  border-radius: 10px;
  font-size: 13px;
  margin-bottom: 12px;
  border: 1px solid;
  line-height: 1.5;
}
.kh-message.ok {
  background: #ecfdf3;
  border-color: #86efac;
  color: #166534;
}
.kh-message.err {
  background: #fef3f2;
  border-color: #fca5a5;
  color: #b42318;
}
.kh-vehicle-tabs {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  margin-bottom: 14px;
}
.kh-vehicle-tab {
  text-align: left;
  border: 1px solid #cfdbd5;
  background: #fff;
  border-radius: 14px;
  padding: 12px;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-family: inherit;
  color: #192e27;
  min-height: 96px;
}
.kh-vehicle-tab.active {
  border-color: #175849;
  box-shadow: 0 0 0 2px rgba(23, 88, 73, 0.18);
  background: #f4f9f5;
}
.kh-vehicle-tab strong {
  font-size: 20px;
  font-family: 'IBM Plex Mono', monospace;
}
.kh-tab-desc {
  font-size: 12px;
  color: #50665e;
}
.kh-tab-badges {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin-top: auto;
}
.kh-badge-ok,
.kh-badge-warn,
.kh-badge-muted {
  font-style: normal;
  font-size: 11px;
  border-radius: 999px;
  padding: 2px 8px;
  font-weight: 700;
}
.kh-badge-ok { background: #dcfce7; color: #166534; }
.kh-badge-warn { background: #fef3c7; color: #92400e; }
.kh-badge-muted { background: #eef2f7; color: #475569; }
.kh-card {
  background: #fff;
  border: 1px solid #cfdbd5;
  border-radius: 16px;
  padding: 16px;
  margin-bottom: 14px;
  box-shadow: 0 1px 2px rgba(25, 46, 39, 0.04);
}
.kh-card-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}
.kh-card-head h2 {
  font-size: 18px;
  margin: 0;
  letter-spacing: -0.01em;
}
.kh-card-head h3 {
  font-size: 15px;
  margin: 0;
}
.kh-muted {
  color: #50665e;
  font-size: 12.5px;
  line-height: 1.6;
  margin: 4px 0;
}
.kh-scope {
  background: #f1f6f2;
  border: 1px dashed #9eafa4;
  border-radius: 10px;
  padding: 9px 12px;
  font-size: 13px;
  margin: 0 0 12px;
}
.kh-agg {
  border: 1px solid #e2eae5;
  border-radius: 12px;
  padding: 10px 12px;
  margin-bottom: 14px;
  background: #fbfdfb;
}
.kh-agg h3 {
  margin: 0 0 8px;
  font-size: 13px;
  color: #345040;
}
.kh-agg-row {
  display: flex;
  gap: 8px;
  align-items: baseline;
  font-size: 12.5px;
  padding: 4px 0;
  flex-wrap: wrap;
}
.kh-agg-name {
  font-weight: 800;
  min-width: 48px;
}
.kh-agg-bodies em {
  font-style: normal;
  background: #e6ede7;
  border-radius: 6px;
  padding: 1px 7px;
  margin-right: 6px;
  font-size: 12px;
  white-space: nowrap;
}
.kh-kit {
  border: 1px solid #d8e2dc;
  border-radius: 14px;
  padding: 14px;
  margin-bottom: 14px;
  background: #fff;
}
.kh-kit-history {
  background: #faf8f2;
  border-style: dashed;
  border-color: #d8c9a8;
}
.kh-kit-head {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  align-items: flex-start;
  flex-wrap: wrap;
  margin-bottom: 10px;
}
.kh-kit-head h3 {
  font-size: 16px;
  margin: 0 0 2px;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.kh-kit-head-actions {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
}
.kh-tag {
  display: inline-block;
  border-radius: 999px;
  padding: 2px 9px;
  font-size: 11.5px;
  font-weight: 700;
  white-space: nowrap;
}
.kh-tag-ok { background: #dcfce7; color: #166534; }
.kh-tag-warn { background: #fef3c7; color: #92400e; }
.kh-tag-info { background: #e0ecff; color: #1d4ed8; }
.kh-waiting {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
  color: #92400e;
  background: #fff7e8;
  border-radius: 8px;
  padding: 7px 10px;
  margin: 0 0 10px;
}
.kh-line {
  border-top: 1px solid #eef2ef;
  padding: 12px 0;
}
.kh-line-title {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 14px;
}
.kh-basis {
  font-size: 12.5px;
  color: #345040;
  background: #f4f9f5;
  border-radius: 8px;
  padding: 6px 10px;
  margin: 6px 0 8px;
}
.kh-count-row {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 8px;
}
.kh-unknown-label {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  font-size: 12.5px;
  color: #50665e;
  cursor: pointer;
}
.kh-unknown-label input {
  margin-top: 2px;
}
.kh-input-group {
  display: flex;
  gap: 10px;
  align-items: center;
  flex-wrap: wrap;
}
.kh-input {
  font: inherit;
  font-size: 14px;
  border: 1px solid #9eafa4;
  border-radius: 8px;
  padding: 9px 10px;
  min-height: 40px;
  background: #fff;
  color: #192e27;
  font-family: inherit;
}
.kh-input:focus {
  outline: 3px solid rgba(171, 110, 41, 0.25);
  border-color: #ab6e29;
}
.kh-input-group .kh-input {
  width: 170px;
}
.kh-input-grow {
  flex: 1 1 140px;
  min-width: 120px;
}
.kh-input-qty {
  width: 110px;
}
.kh-select {
  width: 96px;
}
.kh-result {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  border-radius: 10px;
  padding: 9px 12px;
  font-size: 13px;
  margin: 8px 0;
  border: 1px solid;
}
.kh-result-ok { background: #ecfdf3; border-color: #86efac; color: #166534; }
.kh-result-bad { background: #fef3f2; border-color: #fca5a5; color: #b42318; }
.kh-result-warn { background: #fff7e8; border-color: #e4b866; color: #7a4d0c; }
.kh-source {
  border: 1px solid #e2eae5;
  border-radius: 10px;
  padding: 8px 12px;
  background: #fcfdfc;
}
.kh-source summary {
  cursor: pointer;
  font-size: 12.5px;
  font-weight: 700;
  color: #345040;
  padding: 4px 0;
}
.kh-source-body {
  padding-top: 6px;
}
.kh-source-line {
  font-size: 12.5px;
  margin: 6px 0;
  line-height: 1.6;
}
.kh-source-chip {
  display: inline-block;
  border-radius: 6px;
  padding: 1px 8px;
  font-size: 11.5px;
  font-weight: 800;
  margin-right: 6px;
}
.kh-source-physical { background: #e0ecff; color: #1d4ed8; }
.kh-source-replenish { background: #fef3c7; color: #92400e; }
.kh-corr-list {
  margin: 6px 0;
  padding-left: 18px;
  font-size: 12.5px;
  line-height: 1.8;
}
.kh-correct-row {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  align-items: center;
  margin-top: 8px;
}
.kh-correct-inline {
  background: #fffaf0;
  border: 1px solid #e4b866;
  border-radius: 10px;
  padding: 10px;
  margin: 8px 0;
}
.kh-correct-label {
  flex: 1 1 100%;
  font-size: 12.5px;
  font-weight: 800;
  color: #7a4d0c;
}
.kh-correct-qty {
  width: 120px;
}
.kh-correct-row .kh-input:first-child {
  width: 130px;
}
.kh-kit-foot {
  margin-top: 10px;
}
.kh-move-row {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px dashed #d8e2dc;
}
.kh-move-label {
  font-size: 12.5px;
  font-weight: 700;
  color: #345040;
}
.kh-physical-source {
  margin-top: 12px;
  background: #f8faf8;
  border-radius: 10px;
  padding: 10px 12px;
}
.kh-physical-source h4,
.kh-trail h4 {
  margin: 0 0 6px;
  font-size: 12.5px;
  color: #345040;
}
.kh-check-list,
.kh-trail-list {
  margin: 0;
  padding-left: 0;
  list-style: none;
  font-size: 12.5px;
  line-height: 1.7;
}
.kh-check-list li {
  padding: 3px 0;
  border-bottom: 1px dotted #e2eae5;
}
.kh-reuse {
  border: 1px solid #e4b866;
  background: #fffaf0;
  border-radius: 12px;
  padding: 12px;
  margin: 10px 0;
}
.kh-reuse-reasons {
  margin: 0 0 10px;
  font-size: 13px;
  line-height: 1.7;
  color: #7a4d0c;
}
.kh-reuse-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.kh-reuse-done {
  font-size: 12.5px;
  background: #eef4f0;
  border-radius: 8px;
  padding: 8px 10px;
  margin: 8px 0;
  line-height: 1.6;
}
.kh-trail {
  margin-top: 10px;
  border-top: 1px solid #e2eae5;
  padding-top: 10px;
}
.kh-trail-list li {
  display: grid;
  grid-template-columns: 78px 86px 1fr;
  gap: 8px;
  padding: 4px 0;
  border-bottom: 1px dotted #e2eae5;
  align-items: baseline;
}
.kh-trail-list time {
  font-family: 'IBM Plex Mono', monospace;
  font-size: 11.5px;
  color: #50665e;
}
.kh-add-unnumbered {
  margin-top: 4px;
  text-align: center;
}
.kh-endorsement-card {
  border-color: #9fc3b2;
  border-width: 1.5px;
}
.kh-note {
  font-size: 12.5px;
  color: #345040;
  background: #f4f9f5;
  border-radius: 8px;
  padding: 8px 10px;
  line-height: 1.7;
}
.kh-table-scroll {
  overflow-x: auto;
}
.kh-snap-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12.5px;
  margin-top: 6px;
}
.kh-snap-table th,
.kh-snap-table td {
  border: 1px solid #d8e2dc;
  padding: 7px 9px;
  text-align: left;
  vertical-align: top;
}
.kh-snap-table th {
  background: #e6ede7;
  color: #344e40;
  white-space: nowrap;
}
.kh-missing-line {
  margin-top: 10px;
  font-size: 13px;
  color: #b42318;
  font-weight: 700;
  line-height: 1.8;
}
.kh-todo-writeback {
  margin-top: 8px;
  font-size: 12.5px;
  color: #175849;
  line-height: 1.8;
}
.kh-todo-id {
  font-family: 'IBM Plex Mono', monospace;
  background: #e6ede7;
  border-radius: 6px;
  padding: 1px 7px;
  margin-right: 6px;
}
.kh-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}
.kh-pending-list,
.kh-todo-list {
  list-style: none;
  margin: 0;
  padding: 0;
}
.kh-pending-item,
.kh-todo-item {
  border: 1px solid #e2eae5;
  border-radius: 12px;
  padding: 10px 12px;
  margin-bottom: 10px;
  background: #fcfdfc;
}
.kh-pending-item[data-status='已复核'],
.kh-todo-item[data-status='已补料'] {
  background: #f6f9f7;
  opacity: 0.92;
}
.kh-pending-head {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
  font-size: 13px;
}
.kh-pending-item p,
.kh-todo-item p {
  margin: 6px 0;
  font-size: 12.5px;
  line-height: 1.7;
  color: #345040;
}
.kh-resolve-row {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 6px;
}
.kh-empty {
  padding: 14px;
  text-align: center;
}
.kh-endorse-archive {
  border: 1px solid #e2eae5;
  border-radius: 12px;
  padding: 10px 12px;
  margin-bottom: 10px;
}
.kh-archive-head {
  display: flex;
  gap: 10px;
  align-items: center;
  flex-wrap: wrap;
  font-size: 12.5px;
  margin-bottom: 6px;
}
.kh-timeline {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: 420px;
  overflow-y: auto;
}
.kh-timeline li {
  display: grid;
  grid-template-columns: 92px 96px 1fr;
  gap: 8px;
  padding: 7px 0;
  border-bottom: 1px dotted #e2eae5;
  font-size: 12.5px;
  line-height: 1.6;
  align-items: baseline;
}
.kh-timeline time {
  font-family: 'IBM Plex Mono', monospace;
  color: #50665e;
  font-size: 11.5px;
}
.kh-source-tag {
  display: inline-block;
  border-radius: 6px;
  padding: 1px 7px;
  font-size: 11px;
  font-weight: 800;
  text-align: center;
  white-space: nowrap;
}
.kh-source-tag[data-source='system'] { background: #eef2f7; color: #475569; }
.kh-source-tag[data-source='pickup'] { background: #e0ecff; color: #1d4ed8; }
.kh-source-tag[data-source='physical'] { background: #dcfce7; color: #166534; }
.kh-source-tag[data-source='replenish'] { background: #fef3c7; color: #92400e; }
.kh-source-tag[data-source='association'] { background: #ffe4e0; color: #b42318; }
.kh-source-tag[data-source='endorsement'] { background: #dce9cc; color: #163e32; }
.kh-timeline-message {
  color: #192e27;
}
.kh-foot {
  text-align: center;
  font-size: 12px;
  color: #50665e;
  line-height: 1.8;
  margin-top: 8px;
}
.kh-foot a {
  color: #175849;
  font-weight: 700;
  margin-left: 8px;
}
@media (max-width: 860px) {
  .kh-grid {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 560px) {
  .kh-vehicle-tabs {
    grid-template-columns: 1fr;
  }
  .kh-vehicle-tab {
    min-height: 0;
    flex-direction: row;
    align-items: center;
    gap: 10px;
  }
  .kh-tab-badges {
    margin-top: 0;
    margin-left: auto;
  }
  .kh-trail-list li,
  .kh-timeline li {
    grid-template-columns: 1fr;
    gap: 2px;
  }
  .kh-topbar h1 {
    font-size: 21px;
  }
}
</style>
