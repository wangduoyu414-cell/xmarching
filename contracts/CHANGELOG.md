# XMarching 接口契约与兼容规则

[项目说明](../docs/README.md) · [服务端](../server/README.md) · [发布检查](../docs/release.md)

交付方维护接口、类型与测试。后台内容人员可在既有字段和权限内自助编发，新增资源、字段和审批规则由交付方配套实现。

## 从哪里查起

| 需要核对 | 依据 |
|---|---|
| 路径、方法、权限声明、请求与响应 | [OpenAPI](openapi.json) 由[控制器](../server/src/api)、[业务 DTO](../server/src/domain)和[通用描述](../server/src/common/openapi.ts)导出。实际授权由服务端逐次检查 |
| 功能、策略和通知 | [业务目录](ecosystem-catalog.json)由[策略目录](../server/src/domain/ecosystem/policy.catalog.ts)和[活动目录](../server/src/domain/ecosystem/activity.catalog.ts)导出。当前环境还须查询有效开关与外部通道 |
| 受覆盖的路由集合 | [路由清单](plan-10-routes.json)独立维护。调整清单内的接口时同步方法、路径、调用角色、实现标识和 `operationId`，由[契约测试](../server/test/plan-contract.spec.ts)核对 |
| 前端调用 | [共享客户端](../packages/api-types/src/index.ts)提供 `createApiClient`、`ResponseData`、`unwrap` 和 `ApiError`。[类型](../packages/api-types/src/schema.d.ts)及[业务常量](../packages/api-types/src/ecosystem.ts)由脚本生成 |

[资源与策略基线](coverage.json)固定后台资源、策略键和事件集合。[初始列基线](schema-columns.json)记录首批 61 张表的字段，由[结构测试](../server/test/schema.spec.ts)连同迁移和当前 Prisma 模型核对。两份基线手工维护。全库逐表核对迁移和当前模型的表名，字段检查限于初始列清单。不能用被测实现反向覆盖预期。

## 变更与验证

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
| 作业与排练 | 申请 `HOMEWORK_MEDIA` 必须携带 `homeworkId`，其他用途禁止携带。完成上传和提交时再核同一作业的资格。未绑定的旧暂存保持私有，不能用于新提交，历史收件不变。打卡独立于录制开关。首交退回后最多重交一次，过期清理不恢复次数。排练变更校验 `version`，回复与点名还校验 `seatVersion`，位置、意向和实际出席分别记录 |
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
