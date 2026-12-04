# 价格定期刷新方案

## 目标与现状

本文定义价格候选的定期发现、官网确认、批次审核、发布及恢复机制。它是待评审方案，不实现接口、调度器或抓取器。

当前目录有 19 个官方站点和 64 条价格，来源是一次性 `admin_import` observation batch，经过审核后进入公开投影。价格事实可沿用现有的 observation contract、candidate/evidence、review 和 published projection 路径。生产没有创建管理员导入批次的管理 API。现有 `/api/observations` 是受 feature flag 控制的扩展观测入口，只接收允许的扩展来源，不能代替管理员导入入口。管理员 observation API 提供队列读取和批次决策。

该边界与当前观察契约和发布工作流一致：数据源只提供候选与线索，官网价格页是最终价格口径，未经人工确认的变化不能自动公开。公共页面始终读取审核发布后的投影。[观察契约设计](2026-05-26-all-api-hub-observation-contract-design.md) [发布工作流设计](2026-05-24-ai-api-directory-publishing-workflow-design.md) [导入 API](../../../src/app/api/observations/route.ts) [管理队列 API](../../../src/app/api/admin/observations/route.ts)

## 决策摘要

- 对已收录的 64 条价格建立稳定复合键，并把供应商、模型/路由、地区、计价单位、层级及有效时间纳入可比较维度。只有同一计价口径的数字才能做差异检测。
- 候选目录用于发现疑似增删改和触发核验。只有直接官网定价页支持的值可进入 `admin_import` 批次的待审价格事实。
- 第一阶段用每日低频轮询形成可审阅的差异清单，人工官网核验和现有审核发布流程继续作为闸门。
- OpenRouter 暂不作为生产抓取源。其服务条款明确限制使用脚本或其他自动化手段抓取、复制服务信息，需先确认 API 使用和数据再发布的许可边界。
- 批次创建 API、自动调度和发布自动化按阶段实现。引入创建入口前不安排定时任务写生产数据库。

## 数据源评估

下表评估的是候选数据形状、许可和更新证据，不代表逐条价格已与当前 64 条基线完成匹配。不同目录使用不同 provider/model ID 和计价口径，第一阶段须产出 19 个站点与 64 条价格的逐项覆盖矩阵，标记源 ID、匹配方式、官网链接和未覆盖原因。无候选记录不代表价格已删除。

| 候选源 | 许可与再利用 | 覆盖及字段 | 更新证据与刷新定位 |
| --- | --- | --- | --- |
| [models.dev `api.json`](https://models.dev/api.json) 与 [源仓库](https://github.com/anomalyco/models.dev) | 源仓库标记 MIT。将其作为结构化对照数据时保留源仓库、提交 SHA 和检查时间。MIT 仓库许可不替代价格真实性验证，也不应把未核实的目录值直接作为官网价格。 | 覆盖多家模型提供方及托管端点，含 model/provider ID、input/output、cache 等价格和上下文信息。适合作为模型级异动提示和对照，不完整覆盖转售商、地区价、充值/套餐、折扣、长上下文分层及站点专属路由价。v1 `api.json` 默认省略 specialized model types，可用 `type=all` 请求完整模型类型。 | 仓库提交历史显示模型/provider 数据近期持续有提交，但未发现固定数据刷新 SLA。适合每日或每周作为信号检查，记录每次读取的 ETag/内容哈希和源版本。 |
| [LiteLLM `model_prices_and_context_window.json`](https://github.com/BerriAI/litellm/blob/main/model_prices_and_context_window.json) | 仓库根 `LICENSE` 说明非 enterprise 路径使用 MIT，目标 JSON 在根目录。使用时保留 MIT notice 和来源 SHA。仓库许可不代表 JSON 内每个第三方源的价格均已获得可再分发许可，限作候选和内部差异识别。 | 大型模型成本映射，包含多 provider/model ID、token 单价、输入输出、cache 和 context 元数据。覆盖广、机器可读，但同时包含特定 SDK/gateway 别名、推算或零值，不严格等于官方账单价；不保证覆盖本目录的 19 个站点专属价。每条价格需映射 unit、币种和来源类别，`0`、缺失、占位及非 token 计价应分开处理。 | GitHub 文件提交历史在 2026-12-04 当天有多次更新，说明数据频繁变动但没有承诺刷新频率。适合用于每日异动触发，不应据其变更自动发布。 |
| [OpenRouter `GET /api/v1/models`](https://openrouter.ai/docs/api/api-reference/models/get-models) | API 文档公开了模型列表接口，但没有发现覆盖此目录再发布价格数据的明确开放数据许可。现行 [服务条款](https://openrouter.ai/terms) 禁止用脚本、机器人或其他自动化方式抓取或复制其服务信息。生产自动采集前必须确认该 API 的条款适用范围并取得许可/法务确认。 | 返回 OpenRouter 平台自身可用模型目录及 prompt/completion 等价格。其值代表 OpenRouter 上的费率，可能包含其平台费、特定路由/提供方条件，也包含 router 条目、`-1` 等特殊值。只覆盖平台目录，不能证明上游官网价或完整覆盖 19 个官方站点。 | 接口实时读取，但文档未给出数据更新 SLA。许可条件未解决前只保留人工浏览或将来经授权的测试，不接入自动轮询。即使获准，也只作差异信号，不作官网确认。
| [ProdMoh/llm-prices](https://github.com/ProdMoh/llm-prices) | `data/` 与 `schema/` 使用 CC BY 4.0，可商业使用，但须标注 Ganivra、提供许可链接并说明改动。若任何数据进入内部存档或页面，设计来源/归属字段以可持续履行署名义务。仓库代码是 MIT，与数据许可不同。 | README 说明数据来自 OpenAI、Anthropic、Google、Perplexity、Together AI、Fireworks、DeepInfra、Baseten、Sarvam 等 API 定价页，含 input/cache/output、长上下文、服务层级、预告价格与停服信息。它不是 19 个站点的通用目录，地区转售商、其他区域/折扣及本地站点价覆盖不足。其 `pricing_url` 有助于定位官网核验页。 | 数据文件含生成日期；检查时 README 标示最后生成 2026-11-06，提交历史集中在 11 月初，未发现稳定自动更新承诺。可用作有明确出处的补充提醒，不能作为唯一刷新源。

源检查记录日期为 2026-12-04。更新频率为仓库提交历史的观察值，不构成上游承诺。上游 schema、许可和条款可能变化，应在接入评审和定期复核时重新检查。

### 建议的源角色

1. 官网定价页、定价文档/API 文档为可确认来源，记录页面 URL、可见条件、地区/币种、单位和核验时间。
2. models.dev 与 LiteLLM 作为每日候选信号源。按 provider/model ID 和 canonical model 关联，不以显示名称模糊匹配后直接改价。
3. llm-prices 作为附带官网 URL 的第二类线索，先确认 CC BY 署名字段和逐项覆盖矩阵。
4. OpenRouter 暂不自动读取或复制数据。只有明确得到 API 数据使用及再发布许可后，才重新评审其采集方式。

## 变化检测与官网核验

### 基线与比较键

为每条价格维护源到目录的映射记录，至少包括：

- `siteKey`、站点公开 origin、源 provider ID。
- `canonicalModelKey`、站点路由 ID、上游 model ID 及匹配证据。
- 价格字段名、币种、billing unit、地区/区域、服务层级、上下文阈值及 cache 类型。
- 最后一次源读取时间、源提交 SHA 或 ETag、规范化记录哈希、官网定价 URL、最后官网核验时间。

比较键应为 `(siteKey, routeModelId, region, billingUnit, tier, threshold, metric)` 的规范化表示。缺少任一关键维度或出现币种/unit 改变时，生成“不可直接比较”的候选，不进行数值 delta 计算。当前 `PriceObservation` 有 currency、billing unit、input/output/cache、request fee、minimum recharge、source URL 和 effective/expiry 时间，但没有 region、tier、threshold 或结构化上游 source ID。阶段 0 覆盖矩阵需标出这些差异；任何要发布的事实若依赖这些维度，应先在后续实现中扩展显式 contract/domain 字段和校验，不把值塞入 free-text notes 或未经定义的 DTO。[价格观察 schema](../../../src/contracts/import/observation.ts)

### 轮询与差异规则

- 对许可允许的 JSON 源按 24 小时轮询，优先使用 ETag/Last-Modified 条件请求；记录抓取时间、源版本、HTTP 状态和解析器版本。使用超时、有限重试和指数退避，遵守服务方速率限制。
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

### 缺失的管理入口

当前 `/api/admin/observations` 仅 `GET`，决定 API 负责审批/拒绝，生产环境无受管理员认证保护的批次创建路由。现有公开 `/api/observations` 的 POST 只接受允许的 All API Hub extension source，不开放 `admin_import`。

定时刷新投入生产前，应新增受管理员认证保护的 `POST /api/admin/observations` 或等价导入命令：严格解析 observation schema、拒绝任意字段、校验来源/站点、支持请求幂等键、重复内容返回 duplicate、同 ID 不同内容返回 conflict，并在事务内写入完整批次和 candidates/evidence。不得让 scheduler 直接写业务表或绕过 review lifecycle。更改管理 API 的权限、审计和速率限制应沿用现有管理边界。

### 审核策略

- 每批审核差异明细，不提供无条件“全部变更自动发布”。批量选择仅作用于已官网确认、字段可比较、risk 清除的 observation。
- reviewer 确认站点身份、model ID 映射、价格单位/币种、套餐与区域条件、生效时间和官网来源。
- source disappearance、疑似免费/零价、价格变化极大、币种或 unit 改变、模型重命名、地区变化、长上下文分层和未核实候选均需额外确认。
- 新增价格记录与旧值修订都产生 append-only observation。拒绝或搁置保留源版本、原因及审计信息，不改变已发布数据。
- 评审状态、已选择项和发布结果在批次 receipt 中可复查，并通过现有队列展示。

### 发布边界

审批 publish 命令生成新的价格历史事件和完整受影响投影。项目级发布工作流已要求投影以事务/版本化批次原子替换，并防止旧重建覆盖新投影。刷新流程沿用这些规则，公共读者只读取最近一次完整成功投影。

数据刷新与应用镜像发布分离。GHCR 镜像和 VPS 手动 pull 用于应用代码/配置版本更新；若现有价格投影由管理审批直接写入数据库，则纯数据发布不应要求每次重新构建镜像。新 importer/job 代码需经既有镜像发布和 VPS 手动更新流程部署，之后调度数据批次通过已部署的管理入口运行。

## 调度与发布节奏

### 建议起步节奏

- 每日一次候选源拉取与本地规范化；先在低风险、覆盖较好的 3–5 个站点试跑两周，人工对比漏报、误报和官网一致性。
- 每周一次覆盖报告，统计 19 站点与 64 价格的已映射、已核验、源不可用、源无覆盖和未匹配比例。
- 官方官网确认按候选变化触发，不做登录或绕过访问控制的抓取。若页面允许自动请求，保持低频并检查 robots/服务条款；第一阶段可由 reviewer 手工打开页面核价。
- 审核完成后由管理员在工作日批次发布。未来已公布的调价单独按 effective date 到期提醒，不能被采集时间替代。
- 生产 job 暂停开关、最长执行时间、单次批次 observation 上限和每日异常阈值应在调度上线前确定。job 不持有可直接发布的凭据。

第一阶段可在 GitHub Actions 定时执行只读采集并产出候选 artifact/差异报告，但须先解决各源许可边界。后续可以将 job 迁移到 VPS 或受控 scheduler，以短期凭据将已确认批次提交到管理员入口。无论运行位置，调度身份只能创建 pending batch，不能调用 publish 决策。观察数据源失败时保留最近一次成功快照并报警，不重新提交旧内容。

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
| 调度凭据泄露或 job 重复运行 | 最小权限、短期 secret、暂停开关和 idempotency；调度凭据只可创建 pending batch，不能审批或发布。 |

失败告警应包含 source ID、job/batch ID、错误类别和重试状态，避免输出原始响应、密钥、内部堆栈或未发布数据。保留可审计但不含凭证的源 SHA/HTTP metadata、解析器版本、批次哈希和发布事件。

## 分阶段落地建议

### 阶段 0：基线与许可核验

1. 把当前 64 条价格导出为只读 baseline，核对其 19 个站点、model/route、单位、币种、地区和官网 URL。
2. 为四个候选数据源建立逐条覆盖表，记录同一价格口径是否匹配，而不是只看 provider 数量。
3. 获取/确认各源再利用权限。OpenRouter 在书面确认条款适用范围前排除自动采集。
4. 统一官网来源引用方式和核验记录字段，标出价格适用条件和未来生效日期。

阶段 0 不改生产值、不接入自动发布，也不改变已有批次。

### 阶段 1：离线候选和人工刷新

1. 先针对能被 models.dev/LiteLLM 交叉匹配的站点做每日只读快照及差异报告，llm-prices 只补充其明确覆盖的直销 API 价格。
2. 人工逐项打开官方定价页确认，再形成版本化 `admin_import` observation batch。
3. 使用当前已验证的内部导入方式建立 pending batch，走管理队列审核、审批和发布，记录端到端人工耗时及差错。
4. 连续运行至少两个刷新周期，评估覆盖率、误报、漏报和官网核价时长，再冻结后续自动化字段集。

本阶段生产暂无管理员批次创建 API。若没有可复用的一次性内部导入工具，先实现受控的导入命令/入口作为下一阶段前置工作，不让定时任务直接写数据库。

### 阶段 2：安全批次创建 API 与调度

1. 增加仅供管理员/受控服务使用的 pending batch 创建接口或内部 job 命令，支持 schema、来源白名单、幂等、审计和事务。
2. 让每日 job 只生成/提交候选批次并将差异报告附在审核队列，人工仍确认官网值并决定发布。
3. 为各 JSON 源加入 `ETag`、SHA、成功时间、schema/coverage health 和暂停开关；OpenRouter 只有许可确认后另行接入。
4. 通过小范围逐步启用和观察期验证重复提交、job 重跑、source stale、DB 写失败、并发审批、投影失败等恢复路径。

### 阶段 3：选择性自动核验与新鲜度治理

只对结构稳定且明确允许抓取的官网 API/机器可读定价页评估自动确认；其他网页价格仍由人审。任何自动发布都需单独建立针对来源白名单、单字段阈值、身份匹配、审批抽检、回滚和事故暂停的策略，不能由本方案默认授权。

阶段验收指标至少包括：覆盖矩阵完成率、候选映射准确率、官网复核通过率、误报/漏报样本、source freshness、批次重复率、审核延迟、发布失败恢复时间和回滚演练结果。未达标时继续人工刷新，不降低现有发布门槛。

## 待 Owner 评审的决策

1. 同意 models.dev 与 LiteLLM 先作为内部候选信号，并在阶段 0 逐项核验 19×64 覆盖吗？
2. 是否允许把 CC BY 4.0 的 llm-prices 作为次级线索，并在记录中持续保留署名和许可？
3. OpenRouter 是否要求获取明确书面许可后再考虑自动查询？当前建议先不接入轮询。
4. 批次创建入口应采用受管理员保护的 HTTP API，还是仅限生产运维的导入命令？两者都应只创建待审批次。
5. 评审队列是否需要支持逐 observation 发布选择，还是本轮刷新按小批次整体审核？

## 来源与本地依据

- Models.dev API 与数据格式：[README/API](https://github.com/anomalyco/models.dev#api)，[源仓库许可](https://github.com/anomalyco/models.dev/blob/dev/LICENSE)。
- LiteLLM 目录与许可：[价格映射 JSON](https://github.com/BerriAI/litellm/blob/main/model_prices_and_context_window.json)，[仓库 LICENSE](https://github.com/BerriAI/litellm/blob/main/LICENSE)。
- OpenRouter：[模型列表 API 文档](https://openrouter.ai/docs/api/api-reference/models/get-models)，[服务条款第 2 节](https://openrouter.ai/terms)。
- llm-prices：[README](https://github.com/ProdMoh/llm-prices)，[数据 LICENSE](https://github.com/ProdMoh/llm-prices/blob/main/LICENSE)，[价格 schema](https://github.com/ProdMoh/llm-prices/blob/main/schema/prices.schema.json)。
- 仓库本地依据：[Observation intake 文档](../../observations.md)，[schema](../../../src/contracts/import/observation.ts)，[公开 observation route](../../../src/app/api/observations/route.ts)，[admin queue route](../../../src/app/api/admin/observations/route.ts)，[admin decision route](../../../src/app/api/admin/observations/%5BbatchId%5D/decision/route.ts)，[发布工作流设计](2026-05-24-ai-api-directory-publishing-workflow-design.md)。

\n