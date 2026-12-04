# 价格定期刷新方案

## 目标与现状

本文定义价格候选的定期发现、官网确认、批次审核、发布及恢复机制。本文和阶段 0 附件是研究结果，不实现接口、调度器或抓取器。

当前线上公开目录有 19 个官方站点和 64 条带价模型。Owner 说明这些价格来自一次性 `admin_import` observation batch，经过审核后进入公开投影。本次从公开的 `GET https://apidir.qixing1217.top/api/directory` 只读导出 64 条价格，生产 DTO 不返回原始批次 ID 或 price source URL。当前本地分支的 curated snapshot 不能重现该 64 条线上基线，因此附件记录了线上 API、响应 `generatedAt` 和采集时间。价格事实可沿用现有的 observation contract、candidate/evidence、review 和 published projection 路径。阶段 0 记录时生产没有创建管理员导入批次的管理 API。现有 `/api/observations` 是受 feature flag 控制的扩展观测入口，只接收允许的扩展来源，不能代替管理员导入入口。管理员 observation API 提供队列读取和批次决策。

该边界与当前观察契约和发布工作流一致：数据源只提供候选与线索，官网价格页是最终价格口径，未经人工确认的变化不能自动公开。公共页面始终读取审核发布后的投影。[观察契约设计](2026-05-26-all-api-hub-observation-contract-design.md) [发布工作流设计](2026-05-24-ai-api-directory-publishing-workflow-design.md) [导入 API](../../../src/app/api/observations/route.ts) [管理队列 API](../../../src/app/api/admin/observations/route.ts)

## 决策摘要

- 对已收录的 64 条价格建立稳定复合键，并把供应商、模型/路由、地区、计价单位、层级及有效时间纳入可比较维度。只有同一计价口径的数字才能做差异检测。
- 候选目录用于发现疑似增删改和触发核验。只有直接官网定价页支持的值可进入 `admin_import` 批次的待审价格事实。
- 第一阶段用每日低频轮询形成可审阅的差异清单，人工官网核验和现有审核发布流程继续作为闸门。
- models.dev 与 LiteLLM 均以覆盖和检测效果优先作为候选信号源。两者不替代官网确认。
- OpenRouter 按 Owner 决策只调用公开 `GET /api/v1/models`，每日低频读取一次作为第三方平台价线索。保留其条款对自动抓取/复制的文字与风险说明，不改写、规避或声称该接口取得许可。矩阵中的 OpenRouter 数值仅用于评估覆盖，不能当成官网价格。
- 后续批次由通用定时后台 job runner 内部调用 observation store 创建，scheduler 不需要管理员批次创建 HTTP API，也没有审批或发布权限。
- 审核按站点与采集周期分成小型同质批次，由 reviewer 整批审批或拒绝。只有全部条目都已完成官网核验的价格才进入待审批次。

## 数据源评估

下表先评估候选数据形状、许可和更新证据。随后阶段 0 已从线上公开 API 采集 64 条基线，并对四源做了当前快照的逐条 ID 匹配。覆盖结果见 [基线 CSV](2026-12-04-pricing-refresh-baseline.csv) 和 [逐条覆盖矩阵](2026-12-04-pricing-refresh-coverage.csv)。不同目录使用不同 provider/model ID 和计价口径。无候选记录不代表价格已删除。

| 候选源 | 许可与再利用 | 覆盖及字段 | 更新证据与刷新定位 |
| --- | --- | --- | --- |
| [models.dev `api.json`](https://models.dev/api.json) 与 [源仓库](https://github.com/anomalyco/models.dev) | 源仓库标记 MIT。将其作为结构化对照数据时保留源仓库、提交 SHA 和检查时间。MIT 仓库许可不替代价格真实性验证，也不应把未核实的目录值直接作为官网价格。 | 覆盖多家模型提供方及托管端点，含 model/provider ID、input/output、cache 等价格和上下文信息。适合作为模型级异动提示和对照，不完整覆盖转售商、地区价、充值/套餐、折扣、长上下文分层及站点专属路由价。v1 `api.json` 默认省略 specialized model types，可用 `type=all` 请求完整模型类型。 | 仓库提交历史显示模型/provider 数据近期持续有提交，但未发现固定数据刷新 SLA。适合每日或每周作为信号检查，记录每次读取的 ETag/内容哈希和源版本。 |
| [LiteLLM `model_prices_and_context_window.json`](https://github.com/BerriAI/litellm/blob/main/model_prices_and_context_window.json) | 仓库根 `LICENSE` 说明非 enterprise 路径使用 MIT，目标 JSON 在根目录。使用时保留 MIT notice 和来源 SHA。仓库许可不代表 JSON 内每个第三方源的价格均已获得可再分发许可，限作候选和内部差异识别。 | 大型模型成本映射，包含多 provider/model ID、token 单价、输入输出、cache 和 context 元数据。覆盖广、机器可读，但同时包含特定 SDK/gateway 别名、推算或零值，不严格等于官方账单价；不保证覆盖本目录的 19 个站点专属价。每条价格需映射 unit、币种和来源类别，`0`、缺失、占位及非 token 计价应分开处理。 | GitHub 文件提交历史在 2026-12-04 当天有多次更新，说明数据频繁变动但没有承诺刷新频率。适合用于每日异动触发，不应据其变更自动发布。 |
| [OpenRouter `GET /api/v1/models`](https://openrouter.ai/docs/api/api-reference/models/get-models) | 按 Owner 决策直接使用公开只读 API，低频读取且不试图改变或规避条款。现行 [服务条款](https://openrouter.ai/terms) 仍包含禁止脚本/自动化抓取或复制服务信息的表述，接口调用公开不等于有明确再发布许可。保留此项风险说明并定期复核条款变化。 | 返回 OpenRouter 平台自身可用模型目录及 prompt/completion 等价格。数值代表 OpenRouter 平台费率，可能有平台/路由差异，也包含 router 条目、`-1` 等特殊值。只作模型 ID 匹配和市场价信号，不能代表被比较官方站点的价格。 | 本次公开 GET 返回 468 个 model ID，文档未给数据更新 SLA。推荐每日读取一次，缓存响应 ETag/哈希，失败不重试风暴。覆盖矩阵在 64 条当前模型中匹配 18 条，且这些价格与目标站点计价主体不同。 |
| [ProdMoh/llm-prices](https://github.com/ProdMoh/llm-prices) | `data/` 与 `schema/` 使用 CC BY 4.0，可商业使用，但须标注 Ganivra、提供许可链接并说明改动。若任何数据进入内部存档或页面，设计来源/归属字段以可持续履行署名义务。仓库代码是 MIT，与数据许可不同。 | README 说明数据来自 OpenAI、Anthropic、Google、Perplexity、Together AI、Fireworks、DeepInfra、Baseten、Sarvam 等 API 定价页，含 input/cache/output、长上下文、服务层级、预告价格与停服信息。它不是 19 个站点的通用目录，地区转售商、其他区域/折扣及本地站点价覆盖不足。其 `pricing_url` 有助于定位官网核验页。 | 数据文件含生成日期；检查时 README 标示最后生成 2026-11-06，提交历史集中在 11 月初，未发现稳定自动更新承诺。可用作有明确出处的补充提醒，不能作为唯一刷新源。

源检查记录日期为 2026-12-04。更新频率为仓库提交历史的观察值，不构成上游承诺。上游 schema、许可和条款可能变化，应在接入评审和定期复核时重新检查。矩阵只对 provider alias 限定范围内的大小写/标点归一化 model ID 做匹配，不进行显示名或语义模糊匹配；LiteLLM 有两条出现多个匹配键，保留为歧义，不擅自择一。

### 建议的源角色

1. 官网定价页、定价文档/API 文档为可确认来源，记录页面 URL、可见条件、地区/币种、单位和核验时间。
2. models.dev 与 LiteLLM 作为每日候选信号源。按 provider/model ID 和 canonical model 关联，不以显示名称模糊匹配后直接改价。
3. llm-prices 作为附带官网 URL 的第二类线索，先确认 CC BY 署名字段和逐项覆盖矩阵。
4. OpenRouter 按 Owner 决策纳入公开 GET 候选检测，每日一次，不扩展到登录接口、端点明细批量抓取或页面爬取。矩阵仅存逐项匹配 ID 和必要价格字段，不复制完整目录快照。接口公开性和低频并不消除服务条款限制或再发布许可不确定性，文档保留该风险。

## 变化检测与官网核验

### 基线与比较键

为每条价格维护源到目录的映射记录，至少包括：

- `siteKey`、站点公开 origin、源 provider ID。
- `canonicalModelKey`、站点路由 ID、上游 model ID 及匹配证据。
- 价格字段名、币种、billing unit、地区/区域、服务层级、上下文阈值及 cache 类型。
- 最后一次源读取时间、源提交 SHA 或 ETag、规范化记录哈希、官网定价 URL、最后官网核验时间。

比较键应为 `(siteKey, routeModelId, region, billingUnit, tier, threshold, metric)` 的规范化表示。缺少任一关键维度或出现币种/unit 改变时，生成“不可直接比较”的候选，不进行数值 delta 计算。当前 `PriceObservation` 有 currency、billing unit、input/output/cache、request fee、minimum recharge、source URL 和 effective/expiry 时间，但没有 region、tier、threshold 或结构化上游 source ID。阶段 0 覆盖矩阵需标出这些差异；任何要发布的事实若依赖这些维度，应先在后续实现中扩展显式 contract/domain 字段和校验，不把值塞入 free-text notes 或未经定义的 DTO。[价格观察 schema](../../../src/contracts/import/observation.ts)

### 轮询与差异规则

- 对四个 JSON 源每日低频轮询一次，优先使用 ETag/Last-Modified 条件请求；记录抓取时间、源版本、HTTP 状态和解析器版本。OpenRouter 仅调用公开 models 列表接口，不为补全覆盖改抓页面或扩展端点。使用超时、有限重试和指数退避。
- 解析结果须通过大小、根形状、必需字段、数值有限性、币种、单位和 schema 校验。对候选集合完整度设基线警报，避免因返回空数组、解析器漂移或部分响应将大批条目判为删除。
- 数值变更、币种/计量单位改变、路由重映射、来源新增或源记录消失均产生差异项。`null`、`-1`、缺字段、`0` 各自保留语义，不互相转换。
- 把小幅舍入变化与重大变化分开排序，但不静默丢弃。默认任意实际数值差异都形成审核记录，重大变化可以提前通知 reviewer。
- 新增项、消失项和路线 ID 变化先进入人工身份核对。源目录删除不能自动撤销已发布价格。
- 保存最小化的规范化字段和哈希供审计。仅当许可确认允许时保留上游原始快照，设定保留期限；不把第三方完整目录镜像进公开投影。

### 官网确认

每个拟导入价格字段必须关联可访问的官方公开页面，并由 reviewer 对照实际公布条件确认。审核项目包含旧值、新值、差额和百分比、官网 URL、源信号、计价单位/币种、地区、tier/阈值、effective date、核验人和核验时间。证据引用先使用现有 observation URL、source、时间和 review audit 能表达的字段；如需保存截图或页面副本，后续另行定义访问控制和保留期限，不放入当前 observation payload。

官网值与候选值冲突时，采用官网现行公开值并记录差异。官网价格有生效日期时保留未来 `effectiveAt`，只在该日生效后发布到“当前价”；若现有模型不能表达未来价格，不提前覆盖当前价格，将项目留在待办队列。登录后才可见、地区/IP 特定、合同折扣或计算规则不透明的价格不自动导入，需明确标记适用范围或保持待核状态。

## 批次导入、审核和发布

### 批次结构与幂等

候选到 `ObservationBatch` 使用现有版本化 schema：`schemaVersion`、`source`、`batchId`、`generatedAt`、`producer`、`consent` 和至多 500 个 observations。一个调度窗口生成一个稳定逻辑批次，重试沿用 `batchId` 和相同内容，内容变更则产生新 ID。内容哈希用于识别幂等重试和 ID 冲突。每批只纳入官网已确认的字段，尚未确认或映射冲突的候选留在独立审核报告里，不混成可发布价格。

推荐 `source=admin_import`，producer 记录刷新器版本及 contract version。对每条观测保留官网来源文本与 URL、`observedAt` 和经确认的 `effectiveAt`。候选上游源作为 evidence/source metadata 记录，但不得把候选源标成 `manually_confirmed`。官网人工复核后方可赋予人工确认的证据级别。

### 通用 job runner 写入边界

现有 `/api/admin/observations` 队列 API 提供 `GET`，决策 API 负责审批/拒绝。本次实现另增受管理员 Bearer 认证的 `POST /api/admin/observations/batches`，供人工管理员导入创建待审核批次。现有公开 `/api/observations` 的 POST 仍只接受允许的 All API Hub extension source，不开放 `admin_import`。

Compose 管理的通用后台 job runner 通过 server-only observation intake service 组装并校验 `ObservationBatch`，再调用现有 `observationStore().appendBatch()`，让同一 schema、mapper、事务、content hash 和候选/证据写入路径继续生效。内部调用只创建 pending batch，和人工管理员导入使用的 HTTP API 相互独立。任务注册层只暴露观察读取与待审批次写入能力，不提供审核或 publish 决策。

通用 runner 为每个任务提供 schedule registry、run ID、lease/互斥、幂等键、运行历史、超时/重试策略、结构化错误和暂停开关。用 Postgres advisory lock 或 durable run lease 防止多副本重复执行；运行记录至少保存 job name、计划/实际开始时间、状态、attempt、输入快照版本、batch IDs、完成时间和错误类别。worker 不直接写业务表，不绕过 `ObservationStore` 或 review lifecycle。未来增加站点检查、模型目录同步等 job 时复用 runner 的调度和观测边界。

### 审核策略

- 每批审核差异明细，不提供无条件“全部变更自动发布”。批量选择仅作用于已官网确认、字段可比较、risk 清除的 observation。
- reviewer 确认站点身份、model ID 映射、价格单位/币种、套餐与区域条件、生效时间和官网来源。
- source disappearance、疑似免费/零价、价格变化极大、币种或 unit 改变、模型重命名、地区变化、长上下文分层和未核实候选均需额外确认。
- 新增价格记录与旧值修订都产生 append-only observation。拒绝或搁置保留源版本、原因及审计信息，不改变已发布数据。
- 评审状态、已选择项和发布结果在批次 receipt 中可复查，并通过现有队列展示。

### 发布边界

审批 publish 命令生成新的价格历史事件和完整受影响投影。项目级发布工作流已要求投影以事务/版本化批次原子替换，并防止旧重建覆盖新投影。刷新流程沿用这些规则，公共读者只读取最近一次完整成功投影。

数据刷新与应用镜像发布分离。GHCR 镜像和 VPS 手动 pull 用于应用代码/配置版本更新；纯价格数据批次经审核后写投影，不要求每次重建镜像。runner 代码与 app 使用同一 GHCR commit 镜像，但 Compose 中作为独立 worker service 运行，便于 VPS 现有镜像版本/回滚流程同步应用和后台任务代码。

## 调度与发布节奏

### Scheduler 落点比较与推荐

| 落点 | 优势 | 约束 | 对本项目的适用性 |
| --- | --- | --- | --- |
| GitHub Actions `schedule` cron | 上手成本低，有日志和手动触发，直接访问公开源；可先生成 artifact 和差异报告，不需常驻进程。官方文档说明 schedule 用 UTC、只在默认分支运行，负载时可能延迟或丢弃整点任务，公开仓库不活跃 60 天后会禁用。 | 生产 Compose/Postgres 位于 VPS 内网。要让 GitHub-hosted runner 写入批次就需额外暴露受认证的管理 HTTP API、保管写凭据，或引入 self-hosted runner。无论哪种都会与 Owner 选定的内部 job-runner 边界分离。 | 适合阶段 1 只读离线实验和人工审核 artifact；不推荐作为生产批次 writer。 [GitHub schedule 文档](https://docs.github.com/en/actions/using-workflows/events-that-trigger-workflows#schedule) |
| Compose 常驻 scheduler/worker | 位于现有 VPS 与 Postgres 私有网络内，不需公网写 API；可访问同版本 app service/store、共享已有配置和运行数据；独立于 Next.js HTTP 进程，可以复用多个定时任务；worker 可单独重启与查看日志。 | 需要部署额外 worker service 和通用 scheduler/run history；确保单实例调度或有数据库 lease；VPS 维护/停机期间任务会延迟，须有补跑机制。runner 代码升级仍走 GHCR 发布及 VPS 手动 pull。 | **推荐。** 在现有 Compose 栈增加独立 `jobs` service，运行同一应用镜像的 worker 命令；任务编排由通用 job runner 管理，Postgres lease 保证唯一执行，执行记录支持故障补跑。 |
| 应用内 job runner（随 Next.js web 进程启动） | 复用同一应用代码、依赖、配置和数据库连接；少维护一个容器，单副本时能直接调用 service 层。 | web process 重启会影响定时任务；扩容多个 Next.js 副本会重复启动 scheduler，serverless/滚动发布也不保证持续运行；HTTP 流量和长任务共用资源。若另设 advisory lock、run history 和 worker 生命周期管理，最终仍形成后台 worker，只是边界更隐蔽。 | 不推荐把 scheduler 生命周期绑在 Next.js web bootstrap。任务共享应用代码，但放在独立 Compose worker 中，保留同一部署镜像并隔离运行生命周期。 |

生产 job 统一使用 Asia/Singapore 还是 UTC 应在实现时定一个显示时区，存储和锁仍用 UTC。任务至少有 daily cadence、错过后补跑、同一计划窗口只能产生一个批次、重试复用同一 batch 内容与 ID 的约束。新任务只能登记在通用 runner，不在 compose entrypoint 或 Next.js 启动时各自散落 cron。

### 建议起步节奏

- 每日一次候选源拉取与本地规范化；先在低风险、覆盖较好的 3–5 个站点试跑两周，人工对比漏报、误报和官网一致性。
- 每周一次覆盖报告，统计 19 站点与 64 价格的已映射、已核验、源不可用、源无覆盖和未匹配比例。
- 官方官网确认按候选变化触发，不做登录或绕过访问控制的抓取。若页面允许自动请求，保持低频并检查 robots/服务条款；第一阶段可由 reviewer 手工打开页面核价。
- 审核完成后由管理员在工作日批次发布。未来已公布的调价单独按 effective date 到期提醒，不能被采集时间替代。
- 生产 job 暂停开关、最长执行时间、单次批次 observation 上限和每日异常阈值应在调度上线前确定。worker 只需要内部 service access，不持有可审批或直接发布的凭据。

第一阶段可在 GitHub Actions 定时执行只读采集并产出候选 artifact/差异报告。生产阶段由 Compose worker 调用内部 observation store 创建待审核批次，管理员继续决定 publish。scheduler 不走对外写接口，也不能调用 publish 决策。观察数据源失败时保留最近一次成功快照并报警，不重新提交旧内容。

## 失败模式与处理

| 失败模式 | 检测与结果 |
| --- | --- |
| 上游超时、限流、5xx 或授权变化 | 有界重试、退避并记失败事件；该源本轮状态标为 stale/failed，不把空结果解释成删除。其他独立源可继续运行。 |
| JSON schema/字段结构漂移 | 解析器版本检查失败，整源隔离并保留上次成功版本；禁止部分导入。创建修复工单，不自动猜字段映射。 |
| 映射到错误模型或路线 | 依赖规范化 ID 和冲突队列；多对一/一对多含糊时不生成价格候选，等待人工身份确认。 |
| 价格缺失或源目录大规模缩减 | 完整度阈值告警，冻结删除候选；已发布数据保持原值并显示真实 `lastVerifiedAt`/新鲜度。 |
| 单位、币种、区域或阈值变化 | 视为非同口径变更，单独审核，不直接算涨跌或比较排名。 |
| 同一批次并发或重试 | `batchId` + content hash 保证幂等；相同 ID/内容返回 duplicate，不同内容返回 conflict。 |
| 批次写入中途失败 | 数据库事务回滚整个批次，禁止留下部分 candidates/evidence；排查后以相同内容和批次 ID 重试。 |
| 审核与发布冲突 | expected review/source version 校验，冲突返回给 reviewer 重载；旧审核不能覆盖新批次。 |
| 投影生成失败或过期重建竞争 | 原子发布边界保留旧的完整投影；失败可重试，projection version/checkpoint 阻止旧任务覆盖新版本。 |
| 发布后确认价格错误 | 用当前复核价生成更正观察；需要回到先前已发布值时，调用现有 rollback 语义，追加恢复事件并记录操作者、原因、源版本和投影版本，不编辑历史快照。 |
| 官网无法核验或页面只对部分用户可见 | 保留 pending/disputed 状态，不采纳第三方目录值；已发布项保持最后确认的历史事实并暴露核验时间。 |
| 多副本竞争或 job 重复运行 | Postgres lease/advisory lock、计划窗口唯一键与 batch content hash 保障单次执行；失去 lease 的 worker 停止写入。worker 不持有 approve/publish 权限。 |

失败告警应包含 source ID、job/batch ID、错误类别和重试状态，避免输出原始响应、密钥、内部堆栈或未发布数据。保留可审计但不含凭证的源 SHA/HTTP metadata、解析器版本、批次哈希和发布事件。

## 分阶段落地建议

### 阶段 0：基线与逐源覆盖，已完成

从线上 `GET /api/directory` 在 2026-12-04 导出 19 个站点、64 个有价模型，附件 [pricing-refresh-baseline.csv](2026-12-04-pricing-refresh-baseline.csv) 保留站点、路由/canonical model、币种/unit、input/output/cache、观察时间、证据等级和采集时线上 API 的 `generatedAt`。公开 DTO 没返回 price 的 `publicSourceUrl`，因此 64 行的 `priceSourceUrl` 留空，不从猜测补 URL。Owner 提供的 `admin_import` 来源/batch 事实未包含在公开 DTO，基线也不伪造 batch ID。

[逐条覆盖矩阵](2026-12-04-pricing-refresh-coverage.csv) 给 64 行分别记录四个候选源的 provider aliases、匹配 ID、价格/unit、来源 URL、special/tier 内容及逐行匹配/不匹配原因。匹配规则是对预先映射的 provider ID 范围内作大小写和标点归一化后的 model ID 精确匹配，不做显示名相似度猜测。

| 源 | 当前 64 行中的匹配 | 当前值核对与主要缺口 |
| --- | ---: | --- |
| models.dev `api.json?type=all` | 26/64 | 提供 USD/M token 候选价。18 条 USD 可对照的 input/output 中 16 条与 baseline 相同、2 条 DeepSeek 值不同。8 条已匹配的人民币价不能与 USD 数字直接比较。按 provider alias 另有 13 条源内有提供方但无该 route ID，25 条未找到映射后的 provider alias。 |
| LiteLLM model price map | 18/64 | 2 条 DeepSeek 记录出现多个 provider-scoped ID 候选，矩阵标记为歧义且没有价格值参与比较。另有 13 条 USD baseline 记录含可比较的源价格，input/output 数值经十进制精度归一后相同。人民币价不能直接比较，且源 JSON 行本身未声明 currency。另 15 条 provider alias 存在但没有 route ID，31 条没有映射后的 provider alias。 |
| OpenRouter `GET /api/v1/models` | 18/64 | 468 个平台 model ID 的一次性快照中有 18 个模型 ID 匹配。其 pricing 是 OpenRouter 平台价格，19 个目标站点均不是 OpenRouter，因此全部只算平台信号、不当作目标站点价格；其中 6 条目标 baseline 为人民币。16 条 provider alias 存在但没有 route ID，30 条没有映射后的 provider alias。 |
| llm-prices | 5/64 | 命中 OpenAI 1 条、Anthropic 3 条、Google Gemini 1 条；这 5 条与 baseline 的 USD input/output 数值相同。目录本次含 165 个模型记录，另外 4 条 provider alias 存在但无 route ID，55 条没有映射后的 provider alias。矩阵包含该源值，适用 CC BY 4.0 署名要求。 |

采集时间为 `2026-12-04T12:25:23Z` 左右，线上目录响应 `generatedAt=2026-12-04T12:25:23.533Z`。models.dev API 返回 329 个 provider，LiteLLM 映射有 7,335 个 model key，OpenRouter 返回 468 个 model ID，llm-prices 的 `generated` 日期为 `2026-11-06`。models.dev 响应 ETag 为 `W/"b83e26c1d0b46deb38a16cd92bd76cc8"`，LiteLLM 为 `W/"3ef6e6ccf7b0558d837d8f8826fbdd719f070eeed68d836ebf35c9a4c93b56e2"`，llm-prices 为 `W/"5169b7b1ddda896c2afdb779788372e2ee917e3ff10661f33ce0531720e93819"`；OpenRouter 响应未返回 ETag。矩阵/附件只存目标 64 行数据，没有镜像完整上游文件。矩阵中 llm-prices 的价格字段按原样摘录，署名为 [LLM API prices by Ganivra](https://ganivra.com/supported-models)，许可为 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)，并新增本次 ID 映射和口径分析列。阶段 0 只读，不改生产值、不接入自动发布，也不改变已有批次。

匹配率是本次快照中 ID 覆盖，不是官方核验率，也不能证明价格正确。基线 64 行当前均未从公开 API 获得官网价格 URL。OpenRouter 的条款风险说明仍适用，Owner 决策允许以公开只读 endpoint 低频访问并不改写条款。各源的实时许可状态和官网事实需在持续运行前再检查。

### 阶段 1：离线候选和人工刷新

1. 对 Owner 指定的四个候选源每日各执行一次只读快照及差异报告；models.dev 和 LiteLLM 优先用于 ID 覆盖和差异信号，OpenRouter 仅取公开模型列表 API，llm-prices 只补充其明确覆盖的直销 API 价格。
2. 人工逐项打开官方定价页确认，再形成版本化 `admin_import` observation batch。
3. 使用当前已验证的内部导入方式建立 pending batch，走管理队列审核、审批和发布，记录端到端人工耗时及差错。
4. 连续运行至少两个刷新周期，评估覆盖率、误报、漏报和官网核价时长，再冻结后续自动化字段集。

### 阶段 2：Compose job runner 与待审批次

1. 在 Compose 增加与 app 同镜像的独立 `jobs` worker service，建立通用 job registry/run history、Postgres lease、run idempotency、日志/告警和手动暂停/补跑操作。
2. 让每日价格任务只在官网核价和 contract validation 均通过后调用内部 `ObservationStore.appendBatch()` 创建 pending batch；没有变化时不建空批次。
3. 用站点和刷新窗口切成小批次。每批只包含同一站点、同一核验周期的已确认变更，控制 reviewer 整批 approve/reject 的影响范围。任何未经官网确认的候选不与可审批数据混批。
4. OpenRouter 保持公开 GET / 低频的 Owner 约束，仍保留条款风险；其它源各存 ETag、内容 SHA、成功时间、schema/coverage health。验证并发 worker、重复运行、source stale、DB 写失败、整批审核、投影失败及恢复。

### 阶段 3：选择性自动核验与新鲜度治理

只对结构稳定且明确允许抓取的官网 API/机器可读定价页评估自动确认；其他网页价格仍由人审。任何自动发布都需单独建立针对来源白名单、单字段阈值、身份匹配、审批抽检、回滚和事故暂停的策略，不能由本方案默认授权。

阶段验收指标至少包括：覆盖矩阵完成率、候选映射准确率、官网复核通过率、误报/漏报样本、source freshness、批次重复率、审核延迟、发布失败恢复时间和回滚演练结果。未达标时继续人工刷新，不降低现有发布门槛。

## Owner 决策落实

- models.dev 与 LiteLLM 以效果优先接入候选检测，按当前 ID 覆盖矩阵建立 provider alias 和 source mapping，官网仍是最终确认。
- OpenRouter 只调用公开 `GET /api/v1/models`，低频每日一次，不改写条款；服务条款自动化抓取/复制风险在上方源评估和阶段 0 限制中保留。
- 后台运行按通用 job runner 设计，推荐由现有 Compose 栈托管独立 worker service，未来定时任务共享 scheduler、run history、locking、retry 与 pause。
- 审核推荐按站点/周期形成小型同质批次整批审核；批内全部价格都必须先完成官网核验。

## 来源与本地依据

- Models.dev API 与数据格式：[README/API](https://github.com/anomalyco/models.dev#api)，[源仓库许可](https://github.com/anomalyco/models.dev/blob/dev/LICENSE)。
- LiteLLM 目录与许可：[价格映射 JSON](https://github.com/BerriAI/litellm/blob/main/model_prices_and_context_window.json)，[仓库 LICENSE](https://github.com/BerriAI/litellm/blob/main/LICENSE)。
- OpenRouter：[模型列表 API 文档](https://openrouter.ai/docs/api/api-reference/models/get-models)，[服务条款第 2 节](https://openrouter.ai/terms)。
- llm-prices：[README](https://github.com/ProdMoh/llm-prices)，[数据 LICENSE](https://github.com/ProdMoh/llm-prices/blob/main/LICENSE)，[价格 schema](https://github.com/ProdMoh/llm-prices/blob/main/schema/prices.schema.json)。
- 仓库本地依据：[Observation intake 文档](../../observations.md)，[schema](../../../src/contracts/import/observation.ts)，[公开 observation route](../../../src/app/api/observations/route.ts)，[admin queue route](../../../src/app/api/admin/observations/route.ts)，[admin decision route](../../../src/app/api/admin/observations/%5BbatchId%5D/decision/route.ts)，[app/Postgres Compose 栈](../../../compose.yaml)，[VPS Compose 栈](../../../deploy/compose.vps-1panel.yaml)，[发布工作流设计](2026-05-24-ai-api-directory-publishing-workflow-design.md)。
