# 应急救援记录仪

救援队员离线记录出警任务、人员状态和装备消耗，回站后核对本机留存日志并上传指挥中心。

界面使用 Vue 3 + Vite + TypeScript。业务数据由
`frontend/src/data/` 下的本地数据层提供：首次打开用示例数据播种，之后的登记、筛选与状态流转
结果都持久化在浏览器 `localStorage` 里，刷新或重开浏览器都还在。dev server 已关掉自动打开页面，
启动后按终端打印的地址手工打开。

## 目录结构

```text
.
├── frontend/                 Vue 3 + Vite + TypeScript 前端（唯一运行单元）
│   ├── src/views/WorkbenchView.vue|tsx  全部模块共享工作台
│   ├── src/views/KitHandoverView.vue   出车交接包内实物对数（手机端）
│   ├── src/domain/           每个模块独立数据计算与状态逻辑（含 kit-handover.ts 对数引擎）
│   ├── src/api/local-service.ts   本地数据服务：列表、筛选、动作流转、导出
│   ├── src/api/kit-handover-service.ts  交接对数聚合持久化 + gear/medkit 镜像同步
│   ├── src/data/             模块元数据 / 示例数据 / localStorage 持久化
│   └── vite.config.ts        dev server 配置（open: false，无 /api 代理）
├── .gitignore
└── docker-compose.yml
```

## 启动

```bash
cd frontend
npm ci
npm run dev
```

前端默认监听 `http://127.0.0.1:5173/`，dev server 不会自动打开浏览器，需要自己访问。

生产构建：

```bash
cd frontend
npm run build
```

## 业务模块

| 模块 | 目录 | 业务对象 | 主要字段 |
| --- | --- | --- | --- |
| 任务登记 | `mission` | 任务 | 任务编号、报警时间、事故类型 |
| 出动班组 | `team` | 班组 | 班组编号、值班日期、出勤人员 |
| 伤员登记 | `casualty` | 伤员 | 伤员编号、伤情等级、初步处置 |
| 装备消耗 | `supply` | 装备消耗 | 消耗编号、装备名称、消耗数量 |
| 检伤分类 | `triage` | 检伤 | 检伤编号、分类颜色、处置优先 |
| 区域管控 | `area` | 区域 | 区域编号、管控级别、警戒范围 |
| 生命体征 | `vital` | 体征 | 体征编号、心率读数、血氧浓度 |
| 转运记录 | `transport` | 转运 | 转运编号、伤员编号、目的地院 |
| 危险辨识 | `hazard` | 危险 | 危险编号、危险类型、危险等级 |
| 收队总结 | `debrief` | 总结 | 总结编号、任务编号、经验记录 |
| 通讯记录 | `comm` | 通讯 | 通讯编号、通讯时间、通话对象 |
| 现场气象 | `weather` | 气象 | 记录时间、风向角度、风速读数 |
| 演练记录 | `drill` | 演练 | 演练编号、演练主题、演练日期 |
| 车辆检查 | `gear` | 车辆 | 车辆编号、检查日期、燃油余量 |
| 急救包清单 | `medkit` | 急救包 | 包体编号、物品名称、现有数量 |
| 氧气余量 | `oxygen` | 氧气 | 瓶体编号、当前压力、预估时长 |
| 队员定位 | `position` | 定位 | 定位编号、队员编号、经度坐标 |
| 水源定位 | `hydrant` | 水源 | 水源编号、水源类型、水源压力 |
| 障碍物标记 | `barrier` | 障碍 | 障碍编号、障碍类型、障碍位置 |
| 出警简报 | `report` | 简报 | 简报编号、任务摘要、处置时长 |

## 出车交接 · 包内实物对数（手机端）

急救包清单在出车交接时缺少「包内实物对数」环节，因此新增独立手机核对入口：

- 入口：侧边导航「出车交接·实物对数(手机)」，或 `急救包清单` / `车辆检查` 页顶部的手机横幅；
  路由 `/kit-handover`（别名 `/m/kit`、`/mobile/kit-handover`、`/kit-count`、`/medkit/handover`）。
- 领域规则集中在 `frontend/src/domain/kit-handover.ts`（纯函数、可脱离浏览器单测），
  持久化与跨模块镜像在 `frontend/src/api/kit-handover-service.ts`，页面为
  `frontend/src/views/KitHandoverView.vue`（手机宽度优先，桌面端同样可用）。
- 剧本聚合状态保存在 `localStorage` 的 `rescue-logger:kit-handover:v1`，关掉页面重开仍在；
  车辆 / 包体 / 补料量 / 补料待办会以 `__kitHandover` 标签镜像写入共享的
  `rescue-logger:entries`（gear、medkit 模块），启动时（`main.ts`）即同步，直接打开
  `/gear`、`/medkit` 也能看到 V42/V43、K42/K43。页面右上角「重置剧本」可回到出车前初始态。

关键规则与剧本（2026-12-06 白班）：

1. 车辆核对范围只认各车检阶段「实际随车包体」；K42 从 V42 移到 V43 后，V42 阶段的领取 / 核对事实仍保留在 V42。
2. 核对基准 = 清单在册数量 + 已确认补料量；提交核对时对基准做快照。剧本中 K42「敷料」在册 2、增补量初始 1
   （基准 3），V42 现场实物 3 → 相符；随后增补量更正为 2（更正链 1→2 留痕），现场来源（实物 3 / 快照基准 3）
   与补料来源（当前 2 + 更正记录）分别可追。
3. K43「碘伏」清单数量未知：只能进入待复核清单，既不当 0 也不算齐备（剧本中 V42 轮次只有 K43 入待核）。
4. 包体编号缺失，或核对后同时发生数量更正 / 移车，签注前强制校验车辆与实物清单关联，由操作者选择
   「用旧号交回，沿用当次核对签注原车」或「标记需在当前车补一次核验」；未处置时「车检缺件签注」会被拦截。
5. 车检缺件签注只冻结本次实际办结范围（包体 + 物品 + 当时数量快照）：V42 凭旧号沿用 K42 的 V42 快照
   （3 vs 基准 3，相符）与 K43 未知结论完成签注，并把 K43 回写到夜班补料待办；之后在 V43 对 K42 重新领取、
   按更正后基准 4 补核验（实物 3 → 缺 1），V43 签注只含已办结的 K42（K44 未核对不入范围）并回写补料 1。
   V42 签注永不被 V43 新结果覆盖；K42 在两个车检阶段的领取、移车、交回、补核验、签注事实在「包体轨迹」与
   全过程时间线可查；V41 历史签注按当时快照兼容展示与重新核对。
6. 同名物品汇总只按当前车辆实际随车包体分别计算（V43 的「敷料」= K42、K44 两个包体，不跨车合并）。

纯逻辑剧本验收（Node 22，70 条断言覆盖上述主路径与编号缺失 / 当前车补核验分支）：

```bash
node --experimental-strip-types /workspace/scripts/verify-scenario.ts
```

## 约定

- 所有模块共享 `frontend/src/views/WorkbenchView.vue|tsx`，读写统一走
  `frontend/src/api/local-service.ts`。
- 字段、状态、动作与流转目标集中在 `frontend/src/data/modules.ts`；示例数据在
  `frontend/src/data/seed.ts`。
- 状态流转由 `local-service.ts` 统一落盘，模块级字段校验和动作规则在
  `frontend/src/domain/<模块>.ts`，共享页面不写业务判断。
- 想回到初始数据：清掉浏览器里 `rescue-logger:entries` 这一项，或调用 `resetModule(模块)`。
