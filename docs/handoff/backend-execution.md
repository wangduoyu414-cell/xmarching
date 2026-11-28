# 后端接续与管理后台接入说明

更新：2026-11-28。09 与 10 §1 已由负责人确认。GPT 接手后端及管理后台，按 [next-steps-2026-12.md](next-steps-2026-12.md) §4 连续完成，不再按日历阶段等待确认。

## 1. 从哪里接续

- 当前执行状态见 [backend-checkpoint.md](backend-checkpoint.md)，模块状态见 [build-tracker.md](build-tracker.md)。11 月与阶段 0 的历史实测保留在原报告，不替代当前候选验收。
- GPT 写 `server/`、`contracts/`、`deploy/`、`apps/admin`、`packages/api-types` 及 `docs/handoff/` 的后端文档。Claude 写 `apps/web`、`apps/learn` 和官网、学堂使用的包。保留对方在途改动；新增依赖仅提交自己的 package.json 与对应 pnpm-lock.yaml 变动。
- 负责人授权逐模块本地提交；只提交明确路径，不 `git add .`、不提交 `.env`、不 push。北京验收站按前后端已打通的提交快照更新，每次先备份数据库；正式上线另行决定。
- 先一次性发布附录 B 的 DTO、路由和 OpenAPI 草案，未实现接口返回 501；再逐模块实现数据迁移、业务、接口、后台页面、演示数据和测试。新功能开关默认关闭；外部服务默认模拟，真实平台验收单列。
- 未定数值按 09 与附录 C 的默认值落为后台配置，假设记入 [backend-questions.md](backend-questions.md)，不中断已授权实施。

## 2. 生效依据与不可扩大范围的决定

读者先读本节，再定位模块，不必反复通读所有历史交接。

1. 负责人已确认的选择优先；业务规则以 `docs/03-后端执行计划/04-关键流程与业务规则.md` 为底稿，结合 [backend-questions.md](backend-questions.md)、`contracts/CHANGELOG.md` 中已落实的修订。
2. 请求/响应的精确字段、枚举、必填、nullable、状态码，以现有 DTO 及 `contracts/openapi.json` 核对；发现与业务规则冲突先定位并记录，不擅改接口来适配页面。前端执行 `pnpm api:types` 生成类型，不手写一套响应类型，不恢复 FR-3/FR-5 的临时修补。
3. **注册账号与联盟会员不同。** 注册不自动成为会员；个人/组织会员仍走登记、审核、有效期。默认普通会员报名费 8.5 折、12 个月、不收会费，实际值读配置/等级接口。联盟个人会员仍不收费、不做积分。新增机构会员（入驻年费，优惠期可设置），与联盟会员分开建模。
4. **文章模型保留，新增独立学堂课程体系。** NEWS、ANNOUNCEMENT、TRAINING、STUDY_TOUR 继续使用原内容模型；已上线的培训研学在线报名 `enrollments` 继续使用。新增课程、课时、时间轴、打卡、作业、直播与开通能力，按 10 号计划实施。
5. 商城默认线上下单、后台确认、线下收款；CONTACT_ONLY 只显示联系入口。在线支付的本地模拟链路另行接入，不把两种收款动作混用。
6. 留言仍是用户给联盟的私信。新增社区（帖子、回答、评论、反应、审核）和学堂聊天（接第三方即时通讯），都受开关中心和审核约束。用户内容及会员、报名、订单等资料仍不做机器翻译。
7. 赛事阶段、报名窗口、有效会员、折扣、币种金额、库存、票数、排行由后端判断。页面展示返回结果，不再维护另一套业务算法。
8. 已确认增量：文章可选 seasonId；translation_tasks.entityId 为 64 位；无组别成绩数据库用空串、API 用 null；外币退款默认按原收款人民币金额等比例；flaggedCount 是当前待复核数量；免费汇率自动日更。不要按旧文档恢复相反语义。
9. 三方/支付/验证码等本地模拟必须明确。真实服务配置不是阻止编写页面和本地验收的理由；本说明也不要求绕过生产禁止 MOCK 的规则。
10. 复用现有 NestJS/Prisma、React/Ant Design、Next、TanStack Query、DTO 和通用组件。没有本需求中的触发场景，不新增微服务、工作流引擎、通用表单平台、第二套状态机、重复缓存或整库重构。需求单品类模板只支持有限字段类型；学堂是独立前端应用，后端仍为同一个 NestJS 服务。

## 3. 每个模块都按同一顺序执行

1. `git status --short`，确认写入边界，保留他人在途改动；读对应控制器、DTO、领域服务和现有测试。
2. 先完成“列表 → 详情 → 当前状态允许的动作 → 返回列表/刷新数据”，再补该模块已有的筛选、导出、预览。不能只做空菜单或静态卡片。
3. 用当前接口类型做表单。只暴露有权限且当前状态允许的动作；服务端仍最终鉴权。不要给所有 PATCH 强行添加 version，只有 DTO 要求的资源才带版本。
4. 写操作完成后使用返回对象更新详情，并失效对应列表/工作台缓存；后端已有搜索与官网刷新任务。不要新增一个前端轮询整个网站的服务。
5. 验收一个成功完整流程和本模块重要失败边界。金额、名额、库存、权限、证件、投票有风险的检查复用既有后端用例；简单表单/文案不额外堆单元测试。
6. 后端行为有改动才跑对应测试、类型检查和定向 lint；响应有变化导出 OpenAPI 并更新变更记录。前端跑相应应用的类型/lint，浏览器走一个实际流程。仅文档变动不重跑业务测试。
7. 在各自进度文件写明接口、关键结果和剩余项，再按路径提交。明确“代码完成”“本地流程完成”“外部平台实测”各自证据；不把 API 用例当页面验收。

## 4. 通用接法：所有页面必须遵守

| 边界 | 具体处理 |
|---|---|
| API | 后台前缀 `/api/admin/v1`，官网 `/api/v1`；请求经各自同源代理并携带 Cookie。写请求沿用 `X-Requested-With`，不要把管理员凭据带给官网 |
| 成功/错误 | 正常读 `data`；204 不解析 JSON。错误按 `error.code` 分支，保留 requestId 便于定位。导出是 XLSX 二进制，不按 JSON 解包 |
| 权限 | 使用现有 RequirePermission/can；以控制器 `RequirePermissions` 为精确依据。只读账号隐藏写按钮，导出和完整证件查看各有独立权限 |
| 幂等 | 需要的提交生成 UUID v4；同一次业务提交的超时重试复用 key，用户改了请求体再发起新提交才换 key。按钮 loading 不能代替后端幂等 |
| 冲突 | VERSION_CONFLICT 显示冲突并取最新数据；PRICE_CHANGED 展示新报价等待用户再次确认；INVALID_STATE_TRANSITION 刷新详情，不自动代用户重试另一动作 |
| 语言 | API 用 zh-CN/zh-TW，官网 URL 用 `/zh-cn`、`/zh-tw`；调用已有 webUrl/getPathname。后台 LText 分语言保存，默认语言必填；不把回落文字保存成目标语言人工译文 |
| 金额 | API 金额为该币种最小单位整数，按 exponent 展示；CNY 分不可当元提交。折扣 0.85 表示 8.5 折。取整和汇率快照由后端完成 |
| 时间 | UTC ISO 传输；赛事按自己的 timezone 展示，营收日期按业务时区。不要直接用浏览器本地日期替代赛事或报表日期 |
| 文件 | policy → 向返回 uploadUrl/fields 直传 → complete → 将 READY fileId 写入业务。不能跳过 complete，也不能把永久 URL 当 fileId |
| 私有信息 | 证件默认脱敏；完整证件按专用接口即时读取、关闭即清除，不缓存、不写埋点。附件临时链接过期重新申请 |
| 列表 | 使用接口定义的分页/排序/筛选；空数据、加载、失败均可区分。50,000 行导出上限由后端执行，超限提示缩小筛选 |
| 删除/恢复 | 仅支持软删除的资源显示回收站。角色、分类、关联记录等按实际接口约束处理，不能统一物理删除或统一加恢复按钮 |
| 预览 | 后台申请 preview token，按 previewPath 打开带语言的官网地址；30 分钟有效，不是前端永久地址。预览不缓存、不收录、不计阅读/播放量 |

后台日期筛选：会员（含导出）、文章、赛事、审计日志与既有业务报表一致，纯日期 `from=2026-11-02&to=2026-11-02` 覆盖 Asia/Shanghai 的整个 11 月 2 日；不传某端即不限制该端。若选择具体时刻或按赛事所在地的日期过滤，则传带 Z/偏移量的 ISO 时间戳，端点包含在范围内。不要把纯日期先转换成操作者电脑时区的午夜。审计 resourceId 可传最长 64 字符的现存标识，不限制成 ULID。

## 5. 模块入口与代码定位

以下路径相对仓库根目录。控制器负责路由、权限和 DTO；业务规则在 domain，勿写进新控制器或页面。
每行列的是接续入口，完整字段继续读该模块 DTO/OpenAPI，不复制另一份会漂移的字段字典。

| 模块/后台入口 | 控制器 `server/src/api/admin/` | 服务与 DTO `server/src/domain/` | 现有测试 `server/test/` |
|---|---|---|---|
| 已完成的登录/管理员/角色/审计 | auth、management | auth/admin-auth、admin-management、sessions、permissions | e2e、auth-e2e |
| 工作台 `/` | dashboard | site/dashboard、dashboard.dto | dashboard-e2e、fx-e2e |
| 注册用户 `/members/users` | users | auth/admin-users、admin-users.dto | admin-users-e2e |
| 会员 `/members/memberships`、等级（新增菜单） | memberships、membership-levels | memberships/memberships、identity、dto、levels、levels.dto | membership-e2e |
| 文章/分类/单页（已有页面） | articles、pages | content/articles、categories、pages、各 DTO | content-e2e |
| 轮播/合作方 `/display/*` | catalog | content/catalog、catalog.dto、catalog-public | catalog-e2e |
| 联盟/基地/成员/专家 `/about/*` | catalog、specialties | content/catalog、catalog.dto、specialties、leader-titles | catalog-e2e |
| 赛季/赛事 `/events/seasons`、`/events/list` | events | events/seasons、events、event-children、各 DTO | events-e2e |
| 报名 `/events/registrations` | registrations | registrations/registrations、quotes、transitions、reports、registration.dto | registrations-e2e |
| 商品 `/shop/categories`、`/shop/products` | products、catalog | products/products、specs、skus、product.dto | products-e2e、product-specs |
| 订单 `/orders` | orders | orders/orders、quotes、transitions、reports、order.dto | orders-e2e |
| 营收 `/revenue` | revenue | orders/revenue、revenue.dto | orders-e2e |
| 队伍/作品 `/review/teams`、`/review/works` | review | review/public-review、videos、review.dto；content/catalog | review-e2e、interactions-e2e |
| 投票 `/review/votes` | voting | voting/vote-admin、vote-moderation、votes、vote.dto | voting-e2e |
| 成绩 `/review/results` | results | results/results、rankings、result.dto | results-e2e |
| 留言/订阅 `/messages`、`/newsletter` | messages | messages/messages、newsletter、各 DTO | messages-e2e |
| 设置/汇率 `/settings/*` | settings、dictionaries；另 api/fx.controller | site/settings-management、dictionaries、fx、prices、各 DTO | settings-e2e、fx-e2e |
| 翻译/术语表 `/settings/translations`、`/settings/glossary` | translations、glossary | content/translations、translation-store、translation.dto、glossary | translation-e2e |
| 素材/通知模板 | files、notification-templates | files/files、dto；notifications/templates、notifications、templates.dto | files-e2e、templates-e2e |
| 支付查询/退款/对账 | payments | payments/payments、offline、online-boundary、payment.dto | payments-e2e |

文件基名补 `.ts`；控制器补 `.controller.ts`，测试补 `.spec.ts`。上述均是现存路径，不是待新建同名模块。

## 6. 会员：沿用现有接口

**界面**：会员列表（状态/等级/类型/身份/国家/关键字/日期）、详情、审核弹窗、撤销弹窗、等级管理；复用现有官网会员在途代码。

**数据**：登记读 `MembershipInputDto`，详情读 `AdminMembershipDto`。姓名、证件类型及号码、国家、地区、职业、会员类型/身份、协议版本按 DTO 提交；组织类型的单位信息按服务端条件校验。手机号/邮箱的自动带入及至少一项已验证要求复用账号流程，不建第二个验证码服务。

**接口顺序**（后台前缀省略）：

1. `GET /memberships` → `GET /memberships/{id}`，展示脱敏证件、会员等级、编号、有效期、审核原因、statusLogs。
2. PENDING 才允许 `POST /memberships/{id}/review`；APPROVE 可指定 levelCode，REJECT 必须给 2–200 字原因。
3. APPROVED 才允许 `POST /memberships/{id}/revoke`，必须给原因；不能用 PATCH status 代替。
4. `POST /memberships/{id}/reveal-id-number` 需 membership:reveal_id 和 5–200 字用途原因；响应只短暂展示。会员导出默认仍是脱敏证件。
5. `membership-levels` CRUD 复用 `MemberLevelInputDto/MemberLevelPatchDto`；更新必须带 version，支持折扣、有效月份、是否审核、启用、排序。菜单里尚无等级入口，需补页面入口，不新增后端资源。

| 当前状态 | 后台允许动作 | 用户允许动作 |
|---|---|---|
| PENDING | 通过、驳回 | 撤回 |
| APPROVED | 撤销 | 查看编号/有效期 |
| REJECTED / WITHDRAWN / REVOKED / EXPIRED | 查看原因和历史 | 按规则重新登记新记录 |

只有通过审核/免审流程才产生有效会员身份；编号、有效期、到期任务由后端产生。不要让页面自行生成编号或给全部注册用户打会员标签。
**验收**：个人登记→通过→用户看到编号；组织登记→驳回→重新登记；只读角色不能审核；证件查看留审计。后端名额/证件重复等已有测试，不为每个表单字段重复造测试。

## 7. 注册用户与工作台

- 用户列表/详情按 `AdminUsers` 的查询和脱敏字段；停用/启用、人工改绑、强制下线走具名接口，读 controller 确认每项权限；不能将账号停用当成账号注销或删除会员。
- 完整导出与普通查看权限分开；不把列表已加载的第一页当全量导出，调用 export 接口。
- 工作台直接消费 `GET /dashboard`，展示 users、memberships、registrations、orders、revenue、messages、votes、sms、fx、translations。筛选日期影响范围统计，待处理数量按 API 当前定义；不要对所有指标自行套日期。
- 本轮修复 fx.stale 使用真实供应商周期。工作台按钮链接到相应列表筛选，不另建待办数据库。
- **验收**：停用后旧会话受限；权限变化生效；一个新增待审会员出现在工作台，审核后数量变化；日更快照在工作台和汇率页状态一致。

## 8. 内容、轮播、联盟与专家

- 已完成文章和单页不重写。补多语言编辑中的“提交机器翻译/标记已校对”；富文本表格按现有允许标签补编辑器能力，不能借此支持任意脚本或嵌入。
- 文章的可空 seasonId 用于赛事相关新闻；不按标题猜赛季。TRAINING/STUDY_TOUR 显示活动时间、地点、费用、容量和客服。修改源文后译文状态由后端标旧。
- 单页协议用版本发布；草稿修改不直接覆盖公开版本，requireReconsent 必须由编辑显式选择。
- 轮播包含多语言标题、PC/手机图片、跳转类型/目标、排序、启用和起止时间。跳转 PAGE 用 key 转官网路径，其他类型按返回的 slug/id 走既有路由工具，不把数据库 ID 当所有内容的 slug。
- 合作方管理 Logo、名称、跳转及排序；联盟管理简介单页、统计、基地、联盟成员；专家管理照片、地区、专业、介绍和分布位置。复用对应 catalog DTO，不扩展通用 CMS 页面搭建器。
- **验收**：各选一条内容完成新增→编辑→预览→发布/启用→官网展示；停用/下架后消失；有 version 的资源用两个编辑窗口复现一次冲突即可。官网详情尚未完成时，不把后台保存成功写成全流程验收。

## 9. 赛季、赛事与报名

**赛事管理**：赛季/当前赛季；赛事基础信息、时区、场地、报名模式与窗口、组别/费用、日程、相册、附件、草稿预览和发布。子资源读 event-children.dto，不把所有子表塞入未定义的 PATCH 请求。前台季度、阶段、剩余名额使用返回值。

**报名处理**：`GET /registrations`、详情、stats、export；后台状态操作统一 `POST /registrations/{id}/transition`。后台用内部 id，用户侧查看/修改用报名 no，不能互换。

| 动作 | 起始状态 | 结果 | 表单关键输入 |
|---|---|---|---|
| APPROVE | SUBMITTED | AWAITING_PAYMENT；免费为 CONFIRMED | 按 DTO；服务器再次检查名额 |
| REJECT | SUBMITTED | REJECTED | reason |
| CONFIRM_PAYMENT | AWAITING_PAYMENT | CONFIRMED | payment 的金额、币种、方式、时间等 |
| CANCEL | SUBMITTED / AWAITING_PAYMENT | CANCELLED | reason |
| REFUND | CONFIRMED | REFUNDED | refund；在线付款使用专用在线退款接口 |

- 报名资料：乐团、国家/城市、负责人、联系信息、人数、组别、节目、邀请函、附件、会员号和备注按 DTO；附件为本人上传的 REGISTRATION_ATTACHMENT READY 文件。
- 先 quote 后提交，提交带幂等 key，先完成当前协议同意；不向报名 DTO 添加不存在的 consents 字段。按人/按队收费、会员自身优先于输入会员号、固定币价和取整均由后端计算。
- 用户 SUBMITTED 可修改；REJECTED 可修改重提且保持报名号；其余状态按接口允许动作。CONTACT 模式只给联系方式，不显示可提交报名表。
- **验收**：一条免费报名审核直达确认；一条付费报名完成驳回重提→通过→线下收款→退款；名额不足能正确提示；附件和导出可用。并发名额规则复用现有后端用例。

## 10. 商品、订单和营收

**商品**：分类、名称/介绍、图片、规格定义、SKU 规格组合、各币种固定价、启停、上下架、库存调整与流水。库存调整用 `POST /product-skus/{id}/stock-adjust`，不直接写 stock 覆盖流水；页面不做库存预扣。

**订单**：后台列表/详情/导出、内部备注、状态操作。用户用 orderNo，后台操作用内部 id。报价不是占库存，后台 CONFIRM 才原子扣库存。

| 动作 | 起始状态 | 结果 | 关键输入/效果 |
|---|---|---|---|
| CONFIRM | PENDING_CONFIRM | AWAITING_PAYMENT | shippingFeeBase；锁库存并计算最终金额 |
| MARK_PAID | AWAITING_PAYMENT | PAID | payment；仅线下收款路径 |
| SHIP | PAID | SHIPPED | shipping 承运商/单号/时间 |
| COMPLETE | SHIPPED | COMPLETED | 确认收货；也可由已有任务执行 |
| CANCEL | PENDING_CONFIRM / AWAITING_PAYMENT | CANCELLED | 管理员填 reason；已锁库存回补 |
| REFUND | PAID / SHIPPED / COMPLETED | REFUNDED | refund、restock；在线付款走专用接口 |

- 创建订单的 expectedSubtotalBase 与服务端新价不符时显示 PRICE_CHANGED，用户重新确认后再提交；不能偷偷接受新价格。
- 退款采用一次终结性退款，可部分或全额；部分退款也结束为 REFUNDED，不新增分期退款、分账、钱包、优惠券或自动调账。
- 外币 refund.amountBase 省略时：原 paidAmountBase × refund.amount / paidAmount，四舍五入到人民币分；全额恰好冲回原收款。手填 amountBase 优先，页面不自己按当天汇率重算默认值。
- 营收以 paidAt/refundedAt 的业务日期分别入账，净额为收款减退款。可按日/月、来源、币种筛选并导出；某天有退款而无新收款是合法结果，不把负净额裁成零。
- **验收**：两条订单覆盖确认/收款/发货/完成，以及取消/退款/库存回补；报表金额与操作记录一致。末件库存并发保护复用已有测试，不再次造订单引擎。

## 11. 队伍、作品、视频

- 后台队伍和作品分别管理，作品关联赛季/赛事/队伍；不得把专家资料拿来代替队伍档案。
- 先保存作品，再申请 `/works/{id}/video/upload-auth`。显示 UPLOADING/TRANSCODING/READY/FAILED；READY 才能发布。重试前先查询状态，不重复申请新资产代替凭证续期。
- 阿里云续期用 `/video/renew-upload-auth`；细节见 [backend-aliyun-services.md](backend-aliyun-services.md)。本地 MOCK 返回测试视频，不声称上传了用户选择的源片。
- 公共播放 URL 有期限、含个人状态的响应不可跨用户缓存；实际播放才 POST views，GET 详情不增加播放量。点赞/收藏走幂等 PUT/DELETE。
- **验收**：本地测试作品 READY→发布→播放→点赞/收藏→取消；替换视频状态可见；未 READY 的发布被拒绝。旧片清理沿用后端任务，不添加浏览器清理逻辑。

## 12. 投票与成绩

- 投票活动编辑起止时间、同赛季候选作品、每日/单作品额度、手机号验证、人机验证阈值、结果可见性；采用 vote.dto 的枚举，不给隐藏结果用 0 代替 null。
- 复核需 vote:moderate，动作走 `/vote-records/flag`、`invalidate`、`restore`，理由/记录集合按 DTO；不直接覆盖候选票数。
- 计数：VALID→FLAGGED 有效票减一、待审加一；FLAGGED→INVALIDATED 待审减一；FLAGGED→VALID 待审减一、有效票加一；INVALIDATED→VALID 仅有效票加一。复核不返还当天投票额度。
- 官方成绩通过 `GET /events/results/template` 下载模板，RESULT_IMPORT 私有上传后按赛事 import，显示逐行错误；有效行先为草稿，再按 results 接口整体保存发布。无组别 API 为 null，落库转换由后端处理。
- 榜单 POPULAR/LIKES/OFFICIAL 的排序和并列名次使用服务端结果，不在前端重新编号；OFFICIAL 的最近场与最近三场均分受既有配置控制。
- **验收**：活动发布→投票→异常标记→作废/恢复，票数与待审同步；HIDDEN/AFTER_END 不泄露票数；导入一份含正确/错误行的成绩并发布，榜单与成绩一致。

## 13. 客服、留言、订阅、通知

- 客服按 GENERAL/EVENT/SHOP 等既有场景维护电话、邮箱、二维码、自动回复；没有专用客服时使用后端回落，不在页面硬编码号码。
- 留言列表/详情/回复/关闭只处理本人对联盟的消息；关联订单/报名必须归该用户。关闭后不能继续回复。用户回复通知发已验证联系方式，不用留言内任意填写的邮箱替代。
- 订阅列表按状态/语言/关键字筛选、导出；官网入口之外还须写确认和退订落地页。现有后端生成 `/{locale}/newsletter/confirm?token=...` 和 unsubscribe 链接，前端按规范语言路由接收，提交对应 POST；令牌不进入埋点。
- 本地用 Mailpit 完成 PENDING→邮件确认→ACTIVE→退订；旧确认票据失效/过期显示重新订阅，重复退订保持成功。
- 站内通知读 inbox 列表、未读数和已读接口，按 link 跳对应业务页；不另建 WebSocket 服务。
- 通知模板按 key/channel/locale 编辑，测试发送走现有接口；本地 SMS 为模拟、邮件入 Mailpit。不要声称 SENT 就是手机/邮箱实际到达，也不要为不确定的外部发送盲目重发。
- **验收**：用户留言→后台回复→站内/邮件通知→用户查看；订阅确认和退订；模板修改后测试邮件可见。

## 14. 翻译、字典、设置、素材

- 翻译不是即时覆盖按钮：先保存内容→`POST /translations/run`→轮询该次 `/translations/tasks/{id}`→展示每语言 DONE/FAILED/SKIPPED 及 reason→人工检查→`POST /translations/review`。概览 `/translations/overview` 必须传目标 locale。
- 使用 TranslationInputDto 的 entityType/entityId/targetLocales/fields/overwrite；entityId 可为单页 key。默认不覆盖人工译文；不要全表自动重翻，不自动把 MACHINE 标为已审核。
- 修改默认语言会使对应译文 OUTDATED；原译文暂时展示/回落按现有公共接口，不由后台组件清空。术语表、HTML 保留和字符额度已由服务端执行。
- 站点设置按具体 setting key 的 DTO 渲染（site.basic/contact、features、auth、membership、registration、order、i18n、fx 等），复用 settings-management 的校验，不开放任意 JSON 写数据库的“万能配置”。不新增未批准的配置项。
- 语言/币种/国家字典读 enabled/sort/default 等现有字段；首批八种界面语言与十四种预置字典不同。启用字典语言不自动生成该语言的前端 UI 文案。
- 汇率展示更新时间、来源/是否手工、过期/锁定；FRANKFURTER 实际至少 1440 分钟，配置界面说明这一约束。手工输入必须覆盖启用币种，锁定后保留人工快照，旧订单不重算。
- 素材库复用上传组件，区分用途/公开私有/READY 状态；当前契约提供列表、alt 修改和临时链接，没有通用文件 DELETE，不新增无契约删除按钮。删除轮播/文章是对应业务资源动作；未完成上传清理由现有后端任务处理。私有文件即时申请短期链接。
- **验收**：一篇文章翻译→人工校对→改源文标旧；手工汇率锁定与解除；设置客服后官网反映；上传文件完成后才能引用。供应商用 MOCK 可验证工作流，无须等待正式账号。

## 15. 第三方登录、模拟支付和验证码页面接法

- 登录授权、回跳、首次绑定/补全注册、解绑按 [backend-oauth.md](backend-oauth.md) 和现有 OAuth DTO。先用本地模拟授权完成浏览器流程；不能直接拿第三方昵称创建未同意协议的完整会员。
- 在线支付按 [backend-P4.md](backend-P4.md)：AWAITING_PAYMENT 才发起；mockUrl 回跳仅导航，最终查询 payment-status；退款请求与回调完成是两步。后台 online payment/refund 不走线下 MARK_PAID/REFUND。
- 人机组件按 SiteConfig.captcha 和 [backend-production-progress.md](backend-production-progress.md) action 对应场景；可以先用官方测试配置完成组件、过期、失败、重试。本地默认 MOCK 不要求额外申请账户。
- 微信分享、阿里上传 SDK 等按已实现服务契约接入，不新建另一个后端签名服务。平台协议、本地模拟、真实账号验收分开记录。

## 16. 执行次序与结束条件

1. GPT：修复已复现的汇率缺陷；完成 [本地整站镜像](../../deploy/LOCAL-FULLSTACK.md) 和实际运行验证。
2. Claude：继续会员在途代码及后台审核/等级；随后赛事/报名、专家与联盟、商品/订单/营收、搜索；每项连对应后台一起完成。
3. Claude：回顾/队伍/作品、投票/成绩，再补设置/翻译/素材/通知、用户管理、业务工作台及第三方模拟前端；简单配置页可按当前模块需要提前完成。
4. 后端已有接口先复用。缺字段、契约错误或业务错误写入 frontend-requests，GPT 复现后按负责边界修复；页面尚未实现不是后端模块重写理由。

模块完成必须同时有：可操作页面（由 Claude 验收）、对应接口实际返回、关键状态与权限正确、必要本地证据、交接及路径限定提交。
本轮 GPT 完成条件是后端修复、本地交付和本文接法，不把尚未写的后台页面标为完成，也不把用户尚未选择的额外功能加入待办。
