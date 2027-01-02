# XMarching 接口契约与兼容规则

[项目说明](../docs/README.md) · [服务端](../server/README.md) · [发布检查](../docs/release.md)

交付方维护接口、类型与测试。后台内容人员可在既有字段和权限内自助编发，新增资源、字段和审批规则由交付方配套实现。

`POST /api/v1/live/{id}/join` 的学员入场结果新增可选字段 `attendanceSeconds`，单位为秒。界面按本场要求和出勤回执中的 `presentSeconds` 显示签到进度。旧服务未返回要求时，客户端仍可提交。服务端在签到时复核当前规则。正常出勤心跳沿用原有接口，断线超过 90 秒后先复核名额。

直播入场、心跳、签到、离场操作在服务繁忙且等待超时或队列达到上限时返回 HTTP 429，错误码 `RATE_LIMITED`，`details.reason` 为 `LIVE_BUSY`，`Retry-After` 为 3 秒。课堂满员仍是 HTTP 409 和 `LIVE_CAPACITY`。相关操作沿用原请求字段和幂等规则。

批量改稿的预览项增加可选字段 `fromDraft`。读取到原文时，`true` 表示以现有改稿为基准，`false` 表示以线上文章为基准。旧端可以忽略此字段。版本号在撤销改稿后也可能保留，不用于推断当前稿件来源。

直播列表和详情在排期结束且从未开播时返回 `MISSED`，按 `status=SCHEDULED` 查询只返回尚未到结束时间的排期。未开播场次仍可由有权限的主讲或后台改期、取消，版本规则保持不变。站点接口的 `publicPageKeys` 仅列出已发布的法律声明、社区公约和治理报告，发布单页会刷新站点缓存。

公开成绩的 `divisions` 只含当前有可见成绩的组别。所有队伍均撤回公开许可时返回空数组，赛季获奖名单同时排除该项赛事。客户端按空数组显示暂无公开成绩。

## 后台工作助手与个人云盘试用

新增后台 `GET /api/admin/v1/assistance` 返回当前岗位场景，`GET /api/admin/v1/assistance/{scene}` 分页返回记录。`POST /api/admin/v1/assistance/{scene}/prepare` 接收编号和版本摘要，`POST /api/admin/v1/assistance/{scene}/save` 只接受本批行号和内容，返回已保存及跳过的行号。批量建稿时，`prepare` 传一条参照记录和 `drafts`（标题、网址标识，赛事另附带时区的起止时间）。`POST /api/admin/v1/assistance/{scene}/create` 按批次、选中行号和确认的简述创建草稿，与 `save` 的批次分开。每批 1 至 20 行，30 分钟有效，同批改动已提交的请求返回 409。写入规则见[工作助手](../docs/staff-assistance.md)。

`DriveViewDto.trialFileAccess` 和 `DriveAdminDto.trial` 为可选字段。试用权限只影响个人工程文件，通用写入范围、容量包接口和新闻授权不变。旧客户端可忽略新增字段。

## 作品云盘与本机工作区

- `/api/v1/me/drive` 提供本人的文件、用量、容量包和订单。云盘文件独立于公共素材，取回原件需重新检查归属。后台 `/api/admin/v1/drive` 只提供配置、汇总用量、订单与售后操作，沿用设置与订单权限。参见[作品云盘](../docs/project-drive.md)。
- 支付业务新增 `DRIVE_ORDER`，在专用接口处理。原有 `closedOrderTypes` 枚举保持原六项。`ORDER_INTAKE_CLOSED` 可单独停收 `DRIVE_ORDER`，页面从本人云盘的 `saleState` 读取可售状态。`GET /api/v1/me/deletion` 返回的阻塞订单沿用 `type: ORDER`，可选的 `driveOrder: true` 标识扩容订单。
- [本机 Agent 工作区](../docs/current.md#本机-agent-与工作人员分工)使用 `xmarching.workspace.v1` 在本机传递所选内容。浏览器复核本批范围与修改，提交沿用网站权限和版本检查。工作区不接收网站登录凭据，与新闻助手的独立授权互不替代。网站设计另需服务端开关。

## 运营协作与展示

- 管理端 `GET articles/sync-issues` 返回最多 30 条暂停的同步记录，`POST articles/{id}/sync-issues/{version}` 补交后返回 204。两项均需文章读取和发布权限。补交不创建新版本。
- `GET/POST /api/admin/v1/news-agent/grants` 查询本人授权和发放一次性授权码，`POST /api/admin/v1/news-agent/grants/{id}/revoke` 撤销。另有[授权发现、令牌交换和 MCP 协议入口](../server/src/api/news-mcp.ts)，采用独立响应格式。桌面工具 `news_list`、`news_preview`、`news_save`、`news_receipts` 限本次选定文章，复用新闻服务。30 分钟授权绑定登录会话族，预览与回执按授权隔离。
- 作业课时选项和新建请求增加可选 `lessonRevision`。新客户端提交课程、课时和时间轴对应的版本标识，变更后需重新确认。旧客户端保留原有校验。
- `GET/PATCH /api/admin/v1/events/{id}/checklist-policy` 分别核对赛事读取和写入权限。初始关闭且版本为 0。`GET/POST /api/admin/v1/registrations/{id}/checklist` 返回状态和能否补办，提交另需报名处理权限。审批事务保留队伍与模板版本，清单单独生成，失败状态为 `FAILED`。
- `GET /api/admin/v1/stats/revenue/movements` 及其 `/export` 补充发生日视图，沿用原读取和导出权限。`direction` 可取 `PAID` 或 `REFUND`，`currency` 为三位大写原币种。`amount` 与 `amountBase` 为有符号最小单位，分别按 `exponent` 和人民币分换算。时间按北京时间归期。旧报表与下载字段不变。
- 另应用[助手授权](../server/prisma/migrations/20261230124000_news_grants/migration.sql)、[清单任务](../server/prisma/migrations/20261230124500_registration_checklists/migration.sql)、[逐场设置](../server/prisma/migrations/20261230125000_event_checklist_policy/migration.sql)三项增量迁移。既有账号、角色、订单、报名和内容表均保留。

- `/api/admin/v1/articles/revisions` 下的 `POST preview` 返回批次和差异，`POST {batchId}/save` 仅接收预览内可保存的文章编号，`GET receipts` 按当前经办人查询。单篇改稿路径和正式发布权限保持不变。已落库的回执与改稿同事务提交。
- `GET /api/v1/articles?placement=learn.camps.examples` 读取学习营示例，兼容原新闻标签、每页三条的学堂请求。后台 `GET/PUT /api/admin/v1/articles/placements/camp-examples` 仅供新闻发布岗，初始版本 0，提交当前版本和有序条目，空数组表示明确隐藏，冲突返回 409。
- 按顺序应用[回执](../server/prisma/migrations/20261230123000_news_revision_receipts/migration.sql)和[展示与发布](../server/prisma/migrations/20261230123500_content_placements/migration.sql)增量迁移。发布变更随文章事务记录待分发项，由原发布调度补交缓存及搜索更新。回退前检查未分发记录与独立展示位置，旧程序仅认识原标签。

## 从哪里查起

| 需要核对 | 依据 |
|---|---|
| 路径、方法、权限声明、请求与响应 | [OpenAPI](openapi.json) 由[控制器](../server/src/api)、[业务 DTO](../server/src/domain)和[通用描述](../server/src/common/openapi.ts)导出。实际授权由服务端逐次检查 |
| 功能、策略和通知 | [业务目录](ecosystem-catalog.json)由[策略目录](../server/src/domain/ecosystem/policy.catalog.ts)和[活动目录](../server/src/domain/ecosystem/activity.catalog.ts)导出。当前环境还须查询有效开关与外部通道 |
| 受覆盖的路由集合 | [路由清单](plan-10-routes.json)独立维护。调整清单内的接口时同步方法、路径、调用角色、实现标识和 `operationId`，由[契约测试](../server/test/plan-contract.spec.ts)核对 |
| 前端调用 | [共享客户端](../packages/api-types/src/index.ts)提供 `createApiClient`、`ResponseData`、`unwrap` 和 `ApiError`。[类型](../packages/api-types/src/schema.d.ts)及[业务常量](../packages/api-types/src/ecosystem.ts)由脚本生成 |

[资源与策略基线](coverage.json)固定后台资源、策略键和事件集合。[初始列基线](schema-columns.json)记录首批 61 张表的字段，由[结构测试](../server/test/schema.spec.ts)连同迁移和当前 Prisma 模型核对。两份基线手工维护。全库逐表核对迁移和当前模型的表名，字段检查限于初始列清单。不能用被测实现反向覆盖预期。

## 变更与验证

### 赛事场次并发编辑

后台修改场次的 `SchedulePatchDto` 新增可选 `expectedUpdatedAt`。网站回传打开编辑时的 `updatedAt`，服务端锁定所属赛事后校验场次更新时间。记录已变更时返回 HTTP 409 和 `VERSION_CONFLICT`，保留原数据与确认记录。已部署的旧客户端仍可省略该字段。日程排序会同步推进时间标记。离线时网站保留本页输入，联网后由操作者再次提交。赛事资料的文档类型沿用 PDF。

### 名单、批量待办与成绩

- 学堂提交详情新增 `canReview`。可查看的本人提交和仅能阅读的团员返回 false。教师语音 `HOMEWORK_FEEDBACK` 随学堂客户端同步升级，签发和完成时按作业复核教学权限，保存时再次核对语音所属作业。未绑定的历史语音仍可随原点评收听。管理员后台保留独立上传接口。
- 学堂 `GET /api/v1/manage/homework-audience` 与后台 `GET /api/admin/v1/homework-audience` 分别要求任教范围与教学写权限。返回人数和名单版本，不返回学员身份。新建和修订可附 `audienceRevision`，名单不符返回 409 和 `AUDIENCE_CHANGED`。空范围、录制受限和营期不合规分别返回 `EMPTY_SCOPE`、`RECORDING_DISABLED`、`CAMP_CLOSED` 或 `CAMP_WINDOW`。
- 待办的 `canProcess` 与 `availableActions` 反映本次请求的角色、开关和实际业务权限，批次写入仍需核对每项操作及版本。原举报与待复核申诉的状态变动会使关联的旧确认失效，需重新核对。
- 成绩工作区区分本人导入与本场导入，回执带批次、时间和成绩版本。已有成绩或独立工作稿的写入要带当前版本。整场成绩 PUT 的 JSON 上限为 8 MiB，Excel 合并后也校验整稿体积，超限返回 413。其他路由沿用原请求限制。
- 作品与课时的上传授权接受非负整数 `version`。提供时先比对目标版本，取得凭证后在写入前再次比对，版本冲突返回 409。旧调用省略版本时保留申请期间的并发检查。
- 审核处置返回 `canAppeal`。网页仅为可申诉且未进入申诉流程的本人记录提供入口。申诉附件受附件业务开关限制。
- 旧赛事场馆缺失经纬度时，公开详情的 `lat` 和 `lng` 返回 `null`。旧需求的对象格式只转换已有的标题与说明文本，现行数组格式和提交校验保持原样。

从仓库根目录执行。首次安装分别运行 `pnpm install --frozen-lockfile` 和 `pnpm --dir server install --frozen-lockfile`。先改服务端定义和相应测试，再运行以下命令。导出和生成会覆盖产物，避免并行修改或手工补丁。

```sh
pnpm --dir server exec prisma generate
pnpm --dir server openapi:export
pnpm api:types
pnpm --dir server test --runTestsByPath test/plan-contract.spec.ts
pnpm --filter @xmarching/api-types test
pnpm typecheck
```

[服务端导出](../server/scripts/openapi-export.ts)写入两个 JSON 文件，[前端生成](../packages/api-types/scripts/generate.mjs)写入两个 TypeScript 文件。检查这四份产物和路由清单的差异。`pnpm gate --contract` 会再生成并检查 OpenAPI 和类型漂移，业务目录 JSON 仍需单独核对。联调时用[独立测试环境](../server/README.md#修改后的验证)运行受影响的端到端套件，覆盖成功、无权限、重复请求与版本冲突。[响应检查器](../server/test/support/openapi-contract.ts)可验证真实 HTTP 输出。

权限选项由[服务端权限表](../server/src/domain/auth/permissions.ts)生成。更新后运行 `node scripts/generate-admin-permissions.mjs`，`pnpm check:docs` 校对前后台。升级前按[发布清单](../docs/release.md)核对迁移、历史待退款和内置角色。先更新服务端，再发布后台、学堂和官网。

## 文创付款和运费

- 后台以 `setting:read` 权限调用 `GET /api/admin/v1/payments/order-options`，与买家订单共用可用通道计算，禁止缓存。管理域继续拒绝用户域的 `/api/v1/payment-options`。

- 先部署[订单迁移](../server/prisma/migrations/20261224110000_order_payment_route/migration.sql)。旧订单的 `paymentRoute` 为空，保留原有流程。旧配置沿用人工核运费。前后台升级完成后再开启对公或自动核价。
- `order.config` 增加文创微信、支付宝开关，对公开关、户名、银行和账号，以及 `shippingMode`、`fixedShippingFeeBase`。固定运费单位为人民币分。支付平台开关受全站和商户能力限制。`GET /api/v1/payment-options` 禁止缓存。
- `POST /api/v1/orders/quote` 返回 `paymentRoutes`、`onlineMethods`、`shippingFeeBase` 和 `totalBase`。人工核定时运费及总额为 null。提交订单传报价的 `expectedShippingFeeBase`（人工核价时省略）及 `paymentRoute`（多种可选时必填）。报价过期时刷新并重新确认。服务端重算、校验并在同一事务内锁库存。
- 订单详情的 `bankTransfer` 仅在启用对公转账且该订单处于有效待付款期时提供。列表和报价不返回银行账号。按确认时的账户快照收款。线下认款须用 `BANK_TRANSFER`、`CNY` 和准确的应付分数。在线收款仅走原支付通道。

## 演奏视频与作业配图

- 用户上传新增私有用途 `PRACTICE_VIDEO`、`HOMEWORK_IMAGE`。先部署 [数据库迁移](../server/prisma/migrations/20261224090000_practice_video_homework_images/migration.sql)，再更新服务端与前端。迁移只将原默认值为 200 MB 的作业文件配置调至 1 GB，保留自定义值。视频和录音分别执行 1 GB、200 MB 的上限，站点设置可以收紧。
- `POST /api/v1/check-ins` 的 `MANUAL` 可选传 `practiceVideoId`。同一文件只可关联同一条本人打卡，追加不覆盖原凭据。`GET /api/v1/me/check-ins?practiceOnly=true` 筛选含视频的记录，列表中的 `practiceVideoIds` 可由本人通过文件接口获取短期链接。打卡墙不返回文件编号。
- `POST /api/v1/homework` 可选传 `imageFileIds`。服务端在布置事务内核对任教范围、所有权、用途及未关联状态。授权后的作业详情按需返回 `imageUrls`，有效期 5 分钟。原请求与无附件的历史记录保持兼容。

## 通用约定

- 官网和学堂使用 `/api/v1`，后台使用 `/api/admin/v1`。写请求按身份带 `X-Requested-With: xmarching-web` 或 `xmarching-admin`。Cookie 写请求还需允许的 `Origin` 或 `Referer`。第三方回调按专用验签规则处理。生成器略去统一传输头，自建客户端仍须按[鉴权规则](../server/src/common/security.ts)发送。
- 常规 JSON 成功响应为 `{ data }`，204 无正文。失败读取 `error.code`、`error.details` 和 `requestId`，需要等待时遵循 `Retry-After`。文件、媒体分段、重定向与回调按各自响应处理。匿名公开 GET 支持 `lang`。
- 标注 `Idempotency-Key` 的操作使用 UUID v4。同一次提交重试保持请求内容和键不变，新操作使用新键。遇到 `VERSION_CONFLICT` 先刷新并核对差异。支付或外部投递结果不明时先查状态。
- 优先增加可选字段，区分缺失、`null` 和空数组。保留既有字段语义、状态码和授权范围。需要修改必填项、枚举、权限或响应结构时，先安排兼容期与升级顺序，验证新旧客户端和回退路径。缺少授权依据时保持只读。

## 跨端业务边界

| 场景 | 客户端与服务端共同遵守 |
|---|---|
| 角色与协议 | 角色提交权限列表时可带 `expectedPermissions` 核对旧授权。未识别的已有权限随原角色保留。单页列表返回 `hasPublishedSnapshot`，配合版本与发布时间检查注册、会员和监护所需正文 |
| 在展资料 | `catalog:content` 对轮播、合作方、联盟数字、名人堂、中国区人物和基地仅开放受限列表与带版本的 PATCH。按[字段表](../server/src/domain/content/catalog-editor.ts)核对对象状态、原关联和文件权限。新增、删除及状态变更仍用原业务权限 |
| 课程工坊与直播 | 时间轴有改稿时后台显示草稿版本及 `publishedVersion`，学员仍取已发布内容。入场模式 `COURSEWARE` 跳过媒体凭证，`RTC` 要求音视频可用。旧客户端省略时按配置处理 |
| 培训与研学 | 已认款的正价报名取消后返回 `REFUND_PENDING`。后台 `POST /api/admin/v1/enrollments/{id}/refund` 限 `registration:process`，提交已线下全额退回的 `refundAmountBase`（分）和唯一 `refundReference` 后记录 `REFUNDED`。接口不发起转账。列表及本人响应不含内部凭据，办理岗从详情查账 |
| 课时封面 | [课时编辑](../server/src/domain/courses/course.dto.ts)接收可选的 `coverFileId`，编辑时省略保留原值，传 `null` 清空。[播放接口](../server/src/domain/courses/courses.ts)在视频课授权通过后返回可用的 `cover`，无图时客户端回退到所属课程的封面。 |
| 身份与家庭 | 学生走 `POST /api/v1/auth/register-student`。不满 14 岁至少需要监护短信，站点政策可更严格。注册确认、亲子绑定、购买和作业录制分别授权。按 `policyMinor` 与业务权限展示操作，`PROFILE_INCOMPLETE` 按返回字段补齐 |
| 作业与排练 | 学堂账号申请 `HOMEWORK_MEDIA` 或 `HOMEWORK_FEEDBACK` 必须携带 `homeworkId`，其他用途禁止携带。完成上传和提交时再核同一作业的资格。未绑定的旧暂存保持私有，不能用于新提交，历史收件不变。打卡独立于录制开关。首交退回后最多重交一次，过期清理不恢复次数。排练变更校验 `version`，回复与点名还校验 `seatVersion`，位置、意向和实际出席分别记录 |
| 云合奏与市场 | `canViewMixes` 只决定能否进入列表，成片按负责人权限或本人入选分轨版本授权，取流再次检查。带 `xmarchingLicense` 的时间轴可在授权范围内制课，禁止再次作为市场作品上架。购买同意核对 `itemVersion` |
| 赛程 | 报名账号只确认本人仍有效的变更。`canAcknowledge` 缺失或为假时只读，归档保留历史。提醒还要求未通知，站内信已读与报名确认分别记录 |
| 成绩 | 后台通过 `GET /api/admin/v1/events/{id}/results/workspace` 取得工作稿、正式成绩和 `revision`。有工作稿或正式成绩时写入带 `expectedRevision`。已发布成绩的 Excel 导入先存稿，手工更正可带 `correctionReason` 直接发布。保留首次公布时间和同组同队记录编号 |
| 官方排名 | `officialSortBy` 仅在官方榜返回。`LATEST` 取 `latestScore`，`AVG_LAST_3` 取 `avgLast3`。每场取本团最高分，最近至多三场的均分四舍五入至三位小数，再判定并列。缺省时不要推断当前排序配置 |
| 官网图文 | 后台 `website-content/{locale}` 读取授权目录，`PUT .../{slot}` 带当前版本保存、放弃、恢复或发布，`.../{slot}/history` 读取同一位置的发布历史。写入时复核语言和图片。后台 `GET website-content/files/{fileId}/references` 只返回有权查看的位置、现稿、草稿引用标志和历史版本号。首页和关于页的故事节点各自按语言发布，每组 1–30 项，序列化上限 96 KiB。首页合作赛事存编号，公开时只解析仍公开的赛事。公开端只返回本语言已发布的覆盖项。发布后失效 `website:{locale}`。内置日常发布角色有 `website:publish`，自定义角色另行分配。更新默认文案或英文副标后运行 `node scripts/website-copy.mjs --write` |
| 编辑与发布 | 后台文章与赛事列表支持 `queue=REVIEW`。受限资讯按 `NEWS` 频道核权。撤回时待审改稿存入版本历史。受限文章和单页发布须带 `expectedVersion`。已发布新闻的 [editorial-draft](../server/src/domain/content/article-draft.ts) 单独保存，核对原稿与改稿版本后方可应用。文章与单页的 `editorial/review` 记录语言审核，`versions/{versionId}/restore` 恢复草稿。后台文章列表与详情提供 `hasDraft`。旧确认冲突时重新预览，禁止用刚查询的新版本自动重试 |
| 赛事图文 | 首次发布和从归档重新发布须传 `expectedVersion`。[赛事改稿](../server/src/domain/events/event-draft.ts)使用后台 `events/{id}/editorial-draft`。GET 读取，PUT 带 `baseVersion`、`draftVersion` 和图文字段保存。POST 到 `apply` 或 `discard` 时核对这两个版本。预览令牌绑定版本，过期或并发修改返回 409。先部署[增量迁移](../server/prisma/migrations/20261212100000_event_editorial_draft/migration.sql)，再更新服务端和后台 |
| 个人进度 | [共享读取逻辑](../packages/api-types/src/member-tasks.ts)分别调用本人的报名、作业、订单、通知和留言接口。缓存按账号区分，各模块自行核权。返回来源只允许约定值，不能把外部网址作为跳转目标 |
| 报名与发榜 | 赛事结束时即停止报价、新报和重报。报名照片使用私有 `REGISTRATION_ATTACHMENT`，历史公开照片仅可沿用本单原引用。排程和成绩按场次核权。仅队名时省略 `id`、`slug`、`countryCode`，`logo` 为空，`publicProfile` 为假。调用端不得补档案链接。研学用户时间线仅在驳回或取消时返回对应公开原因，认款备注留在后台 |
| 伴学转交 | 提交课时会话、`turnIds` 和 `teacherUserIds`。限定已完成的问答和接收范围。旧任务缺少明确范围时拒读，继续追问不得改变旧任务内容 |
| 受限试用与停单 | `GET /api/v1/intake` 只返回当前会话的写入、注册与第三方登录能力及停单类别。服务端在操作时重新核对。禁止缓存他人试用资格。停止新单按业务执行，存量查询、已获许可和通道回调另行验权 |
