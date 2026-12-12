# 接口与数据规格变更记录

## 2026-12-11 · 作业复核、排练、赛程确认与成绩修订

- 学堂作业可携带练习目标、主点评、定位信息、单次录制授权与线下核对。新增 comparison、recheck、resolve-follow-up 和线下示范相关操作。旧客户端暂存的无作业编号文件仍为私有，关联提交时重新校验。过期原始媒体清理后保留限制重交所需的最少记录。
- 学堂团队排练以 teams/{id}/rehearsals 和 manage/teams/{id}/rehearsals 分开本人和管理范围。写入携带幂等键，调整排练需 version，回复及点名同时检查 seatVersion。位置确认、预计出席和实际到场分别记录。
- 赛程变更按有效报名生成收件记录，报名账号在本人报名下确认。管理端可查看确认情况和发送站内通知。通知模板通过现有种子补齐。详情见[变更实现](../server/src/domain/events/schedule-changes.ts)。
- 已发布成绩增加 GET /api/admin/v1/events/{id}/results/workspace 获取当前草稿、官方版和 revision。**后台与 API 需配套升级**。已发布后导入、保存及重新发布传 expectedRevision，重新发布另需 correctionReason。草稿可放弃，正式版保留同组同队成绩编号和首次公布时间。公开结果增加 corrections，只返回更正说明和时间。自建客户端请先升级读写流程。
- 增量迁移自 20261211060000_result_workspace 至 20261211121000_rehearsal_privacy。升级、范围与测试见[工作流验收](../docs/handoff/workflows-2026-12-11.md)。

## 2026-12-11 · 学生入团、合奏、课程与通知

- E1 引入 POST /api/v1/auth/register-student。未满 18 岁使用独立登录名，2–50 个英文字母、数字、下划线、点或连字符，不得全为数字。按小写判重，保留历史邮箱别名冲突保护。原成人接口保留必填检查。学生可以不填真实姓名与职业，业务需要时返回 PROFILE_INCOMPLETE 并引导补齐。
- 默认未满 14 岁需家长短信，站点配置可以提高该年龄门槛。家长手机号不写入学生已验证的个人手机号。验证码场景增加 GUARDIAN_REGISTER、GUARDIAN_RESET，找回支持 username。邀请入团与注册共用事务，返回结果区分已加入与待审。注册监护同意、与账号绑定、业务授权分别判断。旧声明不回填已验证标记。
- /me 增加 policyMinor 和可选 username，站点认证配置增加 studentRegistrationEnabled。监护请求可返回 consumed，作品授权包含 itemVersion。历史通知地址有学堂内兼容跳转。FR-59 为规则拒绝提供规则键或业务原因。
- A8、B9 新增 GET /api/v1/cloud-band-access/{id}，id 为挑战 ID。返回 canManage、canViewMixes、canSubmit、团队时长与轨数限制，负责人可见已选轨数。挑战 bpm 为可选整数 40–240，缺省按 80。分轨 suggestedOffsetMs 为可选整数，范围 ±5000 毫秒，负责人用现有 PATCH 明确采用。成员列表在分页前限定本人有效分轨、版本和文件，成片必须就绪且未过期，详情和媒体独立授权。
- FR-58 增加课件 DEMO，NONE 表示关闭课件。市场拒绝已含 xmarchingLicense 的时间轴再次出售，课件继续兼容合法授权文件。脚本和网页目录按相同素材标准判断 catalogReady，缺失时官网不推荐，内部学堂访问规则不变。
- 管理后台 GET /api/admin/v1/auth/session 对访客返回 admin 为空，登录时返回本人信息，禁止缓存。续期仍经原刷新流程。活动后台响应移除额外泄出的裁判与问询字段。
- 迁移 20261211010000_cloud_band_tempo 和 20261211030000_student_registration。先迁移并部署兼容接口，再更新客户端。

## 2026-12-11 · 功能开关带上外部服务是否接通（E2-S）

- `FeatureFlagDto`（公开 `GET /api/v1/features`、后台 `GET /api/admin/v1/features` 与 `PUT /api/admin/v1/features/{key}` 共用）新增三个字段（纯加法，原 `key`/`enabled`/`description`/`version` 不变）：必填 `available: boolean`（开关已打开且硬依赖的外部服务已接通）；可选 `unavailableReason: 'FLAG_OFF' | 'PROVIDER_OFF'`（仅 `available` 为 false 时给出，开关未开优先报 `FLAG_OFF`）；可选 `missingProviders: ('IM' | 'COMPANION' | 'PAYMENT')[]`（该开关依赖但未接通的外部服务，含部分依赖，无则不给此字段；开关未开时也照样给出，供后台打开前提醒）。
- 依赖对照（服务端 `feature-availability.ts`）：`im` 硬依赖 `IM`、`companion` 硬依赖 `COMPANION`（未接通时 `available` 为 false）；`market`、`commercial` 部分依赖 `PAYMENT`（付款未接通时 `available` 不受影响，仅 `missingProviders` 列出 `PAYMENT`）；其余开关（含定位为同步课堂的 `live`）无依赖。接通判断复用现有配置对应的 Provider 只读 getter：`IM_PROVIDER` 为 `MOCK`/`TENCENT_IM`、`COMPANION_MODE` 为 `MOCK`/`DASHSCOPE`、`PAYMENT_MODE` 为 `MOCK`/`GATEWAY` 时视为接通，其余（`OFF`）为未接通。
- 开关的开关逻辑不变：后台 `PUT` 仍可在服务未接通时打开开关，返回值如实标 `available: false`、`unavailableReason: 'PROVIDER_OFF'`；是否二次确认由后台前端决定。

## 2026-12-10 · 市场作品文件支持 3D 时间轴 JSON（B7-S）

- `MARKET_ASSET` 上传新增允许 `application/json`（设置 `upload.limits.MARKET_ASSET.mime` 增加该类型；存量环境由数据迁移 `20261210020000_market_timeline_json` 幂等追加，不覆盖运营改过的其他字段，设置行不存在时不做任何事；新环境由 seed 默认值带上）。JSON 单独限 2 MiB（代码内判断，取设置总上限与 2 MiB 的较小者），上传确认时读取完整文件并按 `TIMELINE_SCHEMA`（XM_TIMELINE_V1）校验，非法 JSON、非时间轴或超限拒绝（`FILE_TYPE_NOT_ALLOWED` / `FILE_TOO_LARGE`）。PDF、GLB 行为不变。
- `TIMELINE_SCHEMA` 根对象新增可选字段 `xmarchingLicense`（子对象严格：必填 `license`、`buyer`、`team`、`season` 四个 1–200 字符字符串，不允许其他键），使购买后下载、已写入许可证的时间轴 JSON 仍能通过时间轴校验并挂到课时；其余校验不放宽。下载水印在 JSON 根对象写入该字段（与 PDF/GLB 水印同组信息），其余内容原样，包内扩展名为 `.json`。纯加法，契约仅 OpenAPI 时间轴 schema 新增该可选属性。

## 2026-12-10 · 直播列表按范围筛选（FR-62）

- `GET /api/v1/live` 改用新增的 `LiveListQueryDto`（继承 `LiveQueryDto`）：可选查询参数 `scopeType` 收窄为枚举 `PLATFORM`、`SCHOOL`、`TEAM`、`CAMP`，`scopeId` 最长 64。两个参数须同时出现，只传一个返回 400 `VALIDATION_FAILED`；同时传时在现有关键词、状态条件上追加 `scopeType`、`scopeId` 相等筛选，仍受 `liveAudienceWhere` 可见范围约束（筛选只能缩小可见范围，不能放大），`total` 跟筛选走；都不传时行为不变，排序（`startAt` 倒序、`id` 倒序）与分页上限不变。出勤列表、弹幕列表和后台列表未换 DTO，不新增这两个参数的枚举形态。学堂前端接入由总控另行进行。

## 2026-12-10 · 版主待审列表带发布人、举报数和上报时间，可按是否已上报筛选（FR-61）

- `ModerationCaseDto` 新增必填 `createdAt`（进入待审的时间）。新增子类 `ModeratorCaseDto`（分页 `ModeratorCaseDtoPageDto`，仅服务端内部组装）：必填 `author: { userId, name, isMinor } | null`（`name` 与直播共用 `school-access.ts` 的 `liveDisplayName()`，未成年人首字加 `**`、账号不存在或非 ACTIVE 显示“已停用用户”；无作者时为 null）、必填 `reportCount: number`（`community_reports` 中 `caseId` 指向本条的行数，不问是否 qualified）、`escalatedAt?: string | null`（未上报为 null）；不返回 `escalatedBy`。`ModeratorCaseDto` 只用于分区版主列表与版主 decide、以及后台的审核列表/详情/decide；作者本人的 `GET /api/v1/me/moderation-cases` 与 `GET /api/v1/me/moderation-cases/{id}` 仍返回基础 `ModerationCaseDto`，不含上述三字段。纯加法，其他字段、排序与分页不变。
- 分区版主列表 `GET /api/v1/spaces/{spaceId}/moderation-cases` 新增可选查询参数 `escalated?: boolean`：`true` 只返回 `escalatedAt` 非空的，`false` 只返回为空的，不传时行为不变；`total` 跟筛选走。后台列表不加此参数。
- 版主或运营点“上报平台”（ESCALATE）时，除原有 `reason` 外同时记录 `escalated_at` 与 `escalated_by`（再次上报更新为最新一次，APPROVE/HIDE 等决定不清除）；迁移 `20261210010000_moderation_escalation` 给 `moderation_cases` 加两列，并把存量中 `status='OPEN' AND reason IS NOT NULL` 的行回填 `escalated_at = updated_at`（回填行 `escalated_by` 为 null，历史上没有记录上报人）。学堂与后台前端由总控另行接入。

## 2026-12-10 · 直播场次带主讲、助教与在线成员显示名（FR-60）

- `LiveSessionDto` 新增必填 `host: LivePersonDto` 与 `assistants: LivePersonDto[]`（与 `assistantIds` 同序、同长度、一一对应）；`LiveAttendanceDto` 新增必填 `userName`；新增共用的 `LivePersonDto`（`userId`、`name` 必填）。纯加法，`hostUserId`、`assistantIds`、`userId` 不变。显示名统一用 `school-access.ts` 的 `memberDisplayName()`（未成年人只显示首字加 `**`），查不到用户或用户不是 ACTIVE 时显示“已停用用户”。覆盖公开端与后台端的场次列表/详情/创建/修改/开始/结束/取消/同步课件，以及出勤列表、连麦、签到、心跳、离开；列表接口一次批量查出本页涉及的用户再组装。学堂与后台前端由总控另行接入。

## 2026-12-10 · 分区返回 canModerate（B16-S）

- SpaceDto 新增必填字段 `canModerate: boolean`：当前请求用户在该分区有有效的 SPACE/MODERATOR 角色、且分区审核接口（`GET/POST /api/v1/spaces/{spaceId}/moderation-cases…`）会放行时为 true，否则 false，未登录一律 false。判定与审核接口共用 `isEffectiveSpaceModerator` / `effectiveModeratorSpaceIds`（`server/src/domain/ecosystem/community-scope.ts`）。纯加法，不改其他字段与行为。注：本次按 §4.4 重新导出契约时，`contracts/openapi.json` 一并补同步了 dev 上已存在但未导出的 username 登录字段（注册登录 type 增加 USERNAME 枚举与 username 字段，schema.d.ts 此前已有），无接口行为变化。

## 2026-11-30 · 平台收款与创作者真实交易

- 迁移 83 为支付保存不可变的收款主体/产品快照及实际渠道费用，新增原生进件关联和按原支付单结算记录。独立 `WX_PLATFORM_MODE` / `ALIPAY_PLATFORM_MODE` 默认 OFF；真实模式仅使用获批收付通/直付通，MOCK 联调保持。
- 后台新增 `GET/POST /platform-finance/accounts`、`POST /platform-finance/accounts/{id}/check`（CHECK/SUSPEND、version）、`GET /platform-finance/settlements`；复用 ecosystem_matching 权限与幂等/审计。后台登记已有原生进件号并核验，不收集完整进件材料。
- MatchingSettlementDto 新增 `feePending`、可空 `feeAmount`，状态增 UNCERTAIN；真实渠道费用未核实时不承诺净实收。支付/退款严格绑定原卖家快照，分账按原请求号查询恢复。新支付需近期 READY 收款户，已付款回调不因跨过复核期限而被误拒。
- 市场原有购买/退款/开户状态/月结接通真实通道；月结按原交易分佣和释放余款，不重复汇总转账。SUCCEEDED/PAID 不代表银行卡到账；非零代扣税与 MOCK/LIVE 混合月账单明确拒绝。实际费用缺失等待对账，未知结果不换新单重试。真实平台与银行仍待账号实测。

## 2026-11-30 · 看片会视频初评

- 现有专家 AI 草稿接口接国内百炼 Qwen-VL；独立 `CLINIC_AI_MODE=OFF/MOCK/DASHSCOPE`，生产默认 OFF。仅读取已存在、未加密、10 分钟/100MiB 内 MP4 的短期签名地址，不自动转码或重复请求付费生成。
- 返回结构化视觉时间点建议，需专家核验后发布；不宣称识别音准、音色或节奏准确性。处理中/结果未知分别为 CLINIC_AI_PROCESSING / CLINIC_AI_UNCERTAIN，权限或视频改变不落草稿；响应未知保留人工核对状态。无新增 DTO/迁移，本机继续 MOCK，真实视频质量待账号实测。

## 2026-11-30 · 微信服务号订阅通知

- `GET /me/wechat-subscriptions` 返回当前账号可订阅的通知 key、原生 templateId、是否需真实微信登录和保守的一次额度。授权只能来自原生签名事件，前台的“同意”结果不能直接加额度；`WECHAT_NOTIFY_MODE` 默认 OFF。
- 复用后台通知模板，新增 `WECHAT_SUBSCRIBE` 渠道，key 支持现有小写业务键，providerTemplateCode 填获批订阅模板 ID；body 为 2–5 个 thing/phrase/date/time 字段的 JSON，只允许静态文案及 `{{date}}`。不会将私有通知正文、人员名称或内容链接发送给微信。已有社区周报仍先写站内通知，provider 改为 INBOX，原生投递另行记录。
- `GET/POST /api/internal/wechat/callback` 支持接入验证、安全模式 AES/SHA1、一次订阅/拒收/取消关注及发送回执。按真实 AppID 绑定 OAuth 身份，重复或过期事件不增加额度；免打扰推迟，未知发送不重试。订阅只维护一个待用额度，不开放长期自动通知。
- 后台 `/wechat-notices`、`/wechat-notices/receipts` 分开显示投递和回执。ACCEPTED 仅表示 bizsend 接口受理；供应商没有返回可关联本地请求的 MsgID，不能靠时间匹配宣称已送达。记录保留 90 天；账号注销清除本地投递及已绑定订阅。迁移 82；真实账号、模板资格及真机到达尚未验，未部署北京。

## 2026-11-30 · 企业微信客服原生事件

- 迁移 81 增客服消息游标与咨询来源记录；原客服链接/scene_param 保持不变。新增原生 GET/POST `/api/internal/wecom/callback`（安全模式 SHA1/AES 验签解密）和后台 `GET /customer-service-events`，后台客服页增“咨询来源”页签。
- `WECOM_CS_MODE=OFF/LIVE` 默认 OFF，按配置的 open_kfid→现有客服记录映射读取原生事件；按后台模板解析 scene_param，再确认对象仍公开。只存场景、对象编号及加密客户 ID，普通聊天内容不存；来源保留 30 天，回调 token 到期清空。
- 获取消息按 has_more/next_cursor 推进，包括空页；消息号去重。原生 welcome_code 存在且未过期时，发送一次包含来源编号的欢迎语；无资格/已过期为 CONTEXT_ONLY，客服可查后台。响应未知为 UNCERTAIN，不重发；后续失败事件更新 FAILED。不能把有回调等同于欢迎语必达。
- 新固定依赖 fast-xml-parser 5.12.1（package/lock 同步）；原生协议与本机流程通过，真实企业账号/客户端未验，未部署北京。

## 2026-11-30 · 保密文件实际预览

- 原 `GET /im/messages/{id}/file` 在禁下载时返回 PRIVATE_PREVIEW、previewMime 和 60 秒预览地址，新增需登录的 `GET /im/messages/{id}/preview?token=...`，支持单字节范围。令牌绑定用户、消息版本和保护设置；每次读取重新检查当前成员、频道和消息权限。无原文件 URL；普通允许下载文件行为不变。
- 图片重编码加用户水印，PDF 移除页面动作/注释并加水印；音频/视频转为带水印 MP4（音频为静态画面），保留完整时长。不再返回 MOCK 预览文字。现有依赖，无新迁移；短期副本仅驻内存，总量上限约 64 MiB、单个 32 MiB，一次一个转换，不留持久备份。
- 输入沿用 IM 的 50 MiB 限制；预览 PDF 最多 100 页，音视频最多 10 分钟/3840 边长且转换 45 秒上限，超限明确拒绝，不偷偷截断。水印和接口禁下载不能保证浏览器不能截屏/录屏/另存副本；真实 iOS 微信播放与前台禁下载控件仍需联调。

## 2026-11-30 · 腾讯 IM 原生投递与回调

- 迁移 80 为消息增加不可变的 delivery_hash；ImMessageDto 新增 SENDING/UNCERTAIN，UserSig 上限调整为 1024。新增原生回调 `/api/internal/tencent-im/callback`，采用腾讯 SHA256(Token+RequestTime) 签名和原生确认格式；原 MOCK 桥接不变。
- `IM_PROVIDER=OFF/MOCK/TENCENT_IM`，生产默认 OFF。真实适配包含短期身份票据、群与成员同步、审核后投递及撤回。SDK 收到 `TIMCustomElem` 的 `xmarching.message` 后刷新原消息接口；供应商不保存正文或文件链接，未读数仍以平台接口为准。
- 超时保留 UNCERTAIN，原生发送后回调恢复，不自动重发。后台原消息表显示待核对状态，不展示这类私聊正文，也不提供强制重发。永久丢失回调需按消息号核对供应商记录。
- 本机协议/流程使用替身验证；未连接真实账号。保密文件仍待实际预览实现，不能据此将整个 WP2.13 标成完成。

## 2026-11-30 · TRTC 云录制与私有回放转存

- 迁移 79 新增直播录制任务及分段表；独立 `TRTC_RECORDING_MODE=OFF/COS` 默认 OFF。启用后仅为绑定课程的直播录制老师/助教白名单，停播/撤权时停止；不把连麦学生录入回放。
- 原签名回调接 301/310，校验房间、机器人和任务对应关系，重复事件不重复导入。COS 私有文件经短期签名转存阿里云点播，使用课程转码模板；全部分段转码就绪后按顺序创建受保护的 LIVE_REPLAY 课时，replayLessonId 指首段。没有丢弃后续分段或把 TRTC 任务号当点播 ID。
- LiveSessionDto 增仅老师/后台可见的 recording（状态、已就绪/总分段数、错误码）；后台原表显示该状态，不暴露云任务号、原文件链接或密钥。OpenAPI/api-types 同步；新增固定依赖 cos-nodejs-sdk-v5 3.0.0。
- 付费请求先持久化占位；开始录制结果不明时等原生事件认领，不重新开任务。导入响应不明时按原 URL 查询恢复，不重发；原始签名 URL 加密保存。永久丢失回调或持续查不到的请求保留待人工核对，不能算完成。真实云服务、长时间录制与媒体质量仍待账号验收，未更新北京。

## 2026-11-30 · TRTC 控场与原生事件

- LiveMicInputDto 增 REMOVE / RESTORE（仅当前主持/助教或后台）；LiveAttendanceDto 增 REMOVED。移出后不能重新 join，允许重进只解除禁入、不自动上麦。老师/助教不能被该操作移出；退团、撤权、关闭 live 或停播会重新同步媒体权限。
- TRTC 服务端接 TC3 签名的禁发音视频、移出、解散房间；失败显示 503，并排入读取最新权限的幂等补偿。新增 POST `/api/internal/trtc/callback`，校验原始请求 HMAC、SdkAppId、时效，入房/转角色/开始推流时重新检查权限。票据无法即时撤销，采用原生事件与每分钟补偿；真实时延仍待账号验证。
- 后台原出勤表补“移出直播/允许重进”。部署模板仅放行这个签名回调，不开放其他 internal 路由。无数据库迁移；OpenAPI/api-types 同步。云录制转存仍未完成，本机仍 MOCK，未启用或实测真实媒体。

## 2026-11-30 · 北京验收镜像兼容

- 云乐团编码工具在系统已安装 FFmpeg 时直接使用系统路径，兼容验收站开发模式与不含本机便携工具包的 Linux 镜像；功能开关仍默认关闭。

## 2026-11-30 · 社区知识卡摘要去重

- community/feed 的 CARD 卡片优先返回知识卡摘要，仅在摘要为空时回退来源摘录，避免摘要和正文同一句重复。接口结构、OpenAPI 与迁移不变。

## 2026-11-30 · TRTC 房间凭据

- LiveJoinDto 增可选 privateMapKey，userSig 最大长度由 200 扩至 1024。RTC_PROVIDER=TRTC 时由固定版官方 tls-sig-api-v2 1.0.2 在服务端签发 UserSig 与绑定字符串 roomId 的权限票据；观众只接收、获准连麦者可发音视频、老师/助教可共享屏幕，有效期至多 300 秒且不超过排期结束。连麦后重新调用 join 获取票据；SDK 使用字符串房间号及对应 privateMapKey，不把房间号转数字。
- 本地默认 MOCK、生产默认 OFF；真实模式要求应用 ID、签名密钥并确认腾讯控制台高级权限已开启。OFF 的 join 为 503（RTC_OFF）。本次仅完成签发与当前业务权限衔接，实时踢人/下麦、原生录制及转存到阿里云点播仍未接；真实模式不伪造回放 ID。未配置账号、调用云服务或启用真实媒体，开通前须完成这些后续项和真机验收。无迁移；OpenAPI/api-types 同步。

## 2026-11-30 · 阿里云内容安全适配

- 迁移 78 新增 content_safety_tasks，按内容摘要与请求引用保存任务编号/状态，30 天清理，不保存原文或媒体 URL。同步文本/图片、异步音视频提交与查询接入现有审核和聊天；PENDING 保持待审，只有明确无风险可进入原自动通过流程。未知结果、服务错误或超长内容转人工，不重复发起结果不明的付费请求。
- 配置 CONTENT_SAFETY_MODE=MOCK/OFF/ALIYUN；本机默认 MOCK、生产默认 OFF（全转人工），真实模式只接上海官方服务。现有 API/DTO 不变；聊天后台待审消息在检测通过后仍重查当前权限。新增固定版 @alicloud/green20220302 3.6.10；环境字段与真实验收见账号清单。没有配置密钥、调用真实供应商或更新北京。
- 修复云乐团定时任务启动时处理器注册晚于 worker 的竞态；注册移至构造阶段，执行与调度规则不变。

## 2026-11-30 · 百炼伴学与知识卡草稿适配

- 现有伴学/知识卡接口、DTO 和 SSE 协议不变，无新迁移或依赖。配置 COMPANION_MODE=MOCK/OFF/DASHSCOPE；本地默认 MOCK、生产默认 OFF，真实模式要求 API Key、北京 Base URL 和获批模型 ID。缺资料/课外问题不调用付费模型；正常回答仅允许返回检索中存在的引用，未知引用/截断/上游错误返回统一 503，不自动重试或降为假成功。完整校验后按既有 SSE 返回，非上游逐 token 转发。
- 只发送问题及授权资料 id/标题/摘录，不发送账号、联系方式、作者名或原文件；知识卡仍是人工待核对草稿。按 [百炼兼容接口](https://help.aliyun.com/zh/model-studio/qwen-api-via-openai-chat-completions/)与[结构化输出](https://help.aliyun.com/zh/model-studio/qwen-structured-output)实现。真实调用与教学准确性待企业账号；当前没有配置密钥或向供应商发送资料。

## 2026-11-30 · 云乐团分轨与私密合成

- 新增 `/api/v1/cloud-band-tracks`（GET 必传 challengeId，POST 含 challengeId/fileId/rightsConfirmed/note）、`/{id}` GET/PATCH、`/{id}/withdraw` POST 和 `/{id}/media` GET；`cloud-band-mixes` GET/POST、`/{id}` GET、`/{id}/media` GET。后台同名资源支持列表、详情、分轨选用/对齐、创建合成和媒体读取，不冒充成员投稿。共 18 个操作，写请求带 Idempotency-Key，修改/撤回带 version。
- 文件走既有 uploads，purpose=CLOUD_BAND_MEDIA，私有、单轨 30 MiB，支持 MP4/MOV/WebM/MP3/M4A/AAC/WAV；只允许当前已确认团员/营员给开放中的 TEAM/SECTION/CAMP 云乐团投稿，每人一个有效分轨，撤回后可换文件重投。分轨仅本人及当前成年负责人/教练/学校管理或后台可读；成片仅负责人/后台审看，未成年人姓名遮罩，无公开发布接口。通用文件签名入口禁止此用途。
- 负责人设 SELECTED/REJECTED、offsetMs（±5000，正延后、负剪开头）、gain（0–2）；新建合成返回 QUEUED，轮询详情至 READY/FAILED/CANCELLED。默认最多 8 轨、60 秒、保存 30 天、每挑战滚动 24 小时 6 次，后台 cloudBand.limits 可收紧，时长硬上限 120 秒。输出带声网格 MP4，音频轨用黑格，短轨补黑/静音；接口支持单段 Range 与 private,no-store。不是公开作品授权。
- 撤回、分轨调整使旧合成立即不可读；成员/管理资格在执行与取媒体时重查，注销清理、过期清理、失败中断恢复已接入，关开关仍清理过期文件。新增 cloudBand 默认关，并受 learning 开关控制。迁移 77、OpenAPI/api-types/后台挑战详情同步。真实编码由 FFmpeg 执行；便携依赖仅本机开发测试，生产镜像使用系统 FFmpeg，不带便携工具包。

## 2026-11-30 · 社区推荐、声部筛选与关注品牌

- `/community/feed` 的 recommended 改为轻量质量/新鲜度/身份声部相关性/赛季阶段评分，最多每类 40 个候选（共 280 个）；可混排时同类不连续超过两张。固定候选顺序缓存 10 分钟，仅缓存引用，每页重查可见性，隐藏/撤权/关功能立即生效。游标绑定账号、语言、type、spaceCode、sectionCode，过期/换条件返回 400（details.reason=FEED_CURSOR_EXPIRED_OR_CONTEXT_MISMATCH），前台清 cursor 和 browseId 重开。latest/following 自然内容仍按时间，不复用推荐排序。
- sectionCode 筛选问题（结构化声部或所属声部分区）、知识卡（技能所属声部）、装备（型号声部或类别兜底）、看片会（当前可见投稿的有效点评技能）；未归类内容不冒充匹配。spaceCode 指具体社区分区，限制自然内容为该分区问题；类型标签继续用 type。
- following 在成年用户明确关注机构且 commercial/organizations/赞助策略允许时显示该机构品牌卡，仍执行 FR-54 每 8 条自然内容、每天同品牌 1 次和每次最多 3 张，以及隐藏/降频。自然内容不足 8 条时不插卡；未成年人/匿名无品牌卡。无新迁移、开关或依赖，沿用现有演示内容。

## 2026-11-30 · 教师学期汇报

- 新增登录教师 `/api/v1/manage/teaching-reports` 与后台 `/api/admin/v1/teaching-reports`：GET 列表（教师必传 teamId）、POST 按 teamId/fromDate/toDate 自动生成、GET/PATCH `/{id}`、GET `/{id}/export` 下载 Excel。写请求带 Idempotency-Key，修改带 version，仅编辑 title/summary/achievements/nextSteps；统计和周期固定，需更新统计时新建一份。
- 北京日历首尾日期均计入、最长 366 天且不能选未来；统计包含打卡人数/人天、周期截止作业数、去重提交/评分及均分、已归属本团的服务端课时完成、点评涉及技能。没有历史应出勤/应交人数，不提供虚构完成率；analytics 关闭时课时完成为 null，完整口径随记录返回。
- 仅当前成年本团管理/教练或所属学校管理员可用，管理权限 ecosystem_learning；撤权及开关变化连同幂等重试即时检查。导出与详情一样受限且 no-store，不含学生名单/媒体。后台在“作业与点评 → 学期汇报”，沿用 learning 开关（北京仍关）。迁移 76、OpenAPI 与 api-types 同步；无新增依赖。

## 2026-11-30 · FR-57 社区收尾联调

- 新增 GET /posts/{id}/cards：公开问题所引用答案的当前有效知识卡，最多 6 张，撤下/到期/来源不可见即时过滤；不返回私密问题关联。新增 GET /seasons/{year}/inquiry-summary：赛季非当前、公开赛事全部结束且允许公开时，按赛事返回已批准匿名摘要，排除私密原问/答复。
- ClinicQueryDto 增 skillTag，按已发布且作者有效的点评筛选。原节目详情 results[].event.id 可接 results-discussion，复用既有五类关注/海报、装备墙、客服和行为上报，无平行接口。
- 迁移 75 仅新增 COMMUNITY_RULES / COMMUNITY_GOVERNANCE 两份未发布空稿，使用既有 pages 后台及版本化发布；开发演示另行补入，不自动公开真实治理数据。OpenAPI/api-types 同步，接口、id、模拟边界统一见 docs/handoff/backend-integration-batch5.md。

## 2026-11-30 · FR-56 第 5 批联调

- 新增 GET /live/{id}/summary，仅主讲/助教或有相应权限的后台读取；返回实际入场学员的签到率、跟练自报完成率及首次小测薄弱项，排除主讲/助教。LiveQuizInputDto/LiveQuizDto 增可选 skillCode，保存时检查技能存在。无迁移，OpenAPI/api-types 同步。
- 本机三节时间轴课、三场直播、带引用的伴学/转老师、POSE/RHYTHM 结果及自测数据，接法和模拟边界见 docs/handoff/backend-integration-batch5.md。

## 2026-11-30 · FR-55 内容赞助署名

- 课程（含课程表）、挑战、看片会、赛事的公开列表/详情及年鉴详情增 sponsor。无有效赞助为 null；有效值为 orgId/orgName/orgSlug/label，label 固定“赞助”，名称按 lang 解析。成年登录用户返回机构编号和 slug，未成年人及匿名访客这两项为 null，仅保留署名。commercial 与 organizations 开启后展示，撤下机构/清空配置即时生效，读取结果 no-store。
- 后台“社区与问答 → 赞助署名”统一设置；新增 /api/admin/v1/sponsorships 列表/创建和 /{id} 读取/修改，需 ecosystem_operations 权限、版本校验和写入幂等键，记录审计。targetType=COURSE/CHALLENGE/CLINIC/EVENT/YEARBOOK；年鉴 targetId 填年份，其他填内容 id；orgId=null 撤下。独立于内容与评分，不授予机构编辑或评选权限。迁移 74、OpenAPI/api-types 同步，无新依赖。

## 2026-11-30 · FR-54 社区商业位

- 新开关 commercial 默认关闭；仅当前成年登录用户的 recommended 流在明确 spaceCode/sectionCode 上下文投放已发布品牌帖子。自然问题剔除品牌帖子，按原顺序输出；每 8 条自然内容后最多插一条 COMMERCIAL，每次浏览最多 3 条，同品牌同用户北京自然日最多一次。pageSize 指自然内容数，卡片另含 commercial(kind/orgName/orgSlug/deliveryId)，链接使用现有机构详情。匿名和未成年人不投放。
- 首次请求不传 browseId，后续同时带响应 browseId 与 nextCursor，最长 2 小时；串号、上下文变更、倒退/重复游标拒绝，重新浏览不绕过每日上限。保守地在下发时预占额度，前台实际可见（建议至少一半、持续 1 秒）再 POST /community/commercial/{deliveryId}/feedback，action=IMPRESSION/HIDE/USEFUL；重复上报不累加，HIDE 优先，同品牌对本人静默 30 天。下发与展示分开统计，不将请求量当曝光。
- 最近 30 天至少 20 次展示、隐藏率 ≥20% 且有用率 <5% 的内容降至每四天一天可投；不改自然排名。后台指标页新增 GET /api/admin/v1/community/commercial/retention：按赛季、首访北京周与首日是否展示分组，只计完整经历第 7/30 天的样本及其当天服务端回访；观察性对比，不推断因果。迁移 73 新增浏览及投放记录，注销清除；OpenAPI/api-types 已同步。

## 2026-11-30 · FR-53 首页内容与默认入口

- GET /home 增 contentDoors：nextEvent（下一场已发布赛事及报名截止）、recommendedLesson（当前匿名可播放的免费课时，按北京日期轮换）、hotQuestions（北京本周一 00:00 至今的公开问题，按有用数取前三，附最佳回答）。无可用赛事/课时为 null，关闭 learning/community 时对应内容为空；权限、撤下及开关每次读取生效，不复用首页内容缓存。OpenAPI/api-types 同步。
- 迁移 72 仅把未被编辑的 ORG_MEMBER 原始底栏“需求”改为 /learn/org；PERFORMER 的 /learn/opportunities 原已正确，运营修改过的配置保留。新增本机脚本 dev-experience-preview.ts，补 12 组已回答问题、2 个带封面节目、3 条机会与 3 张知识卡，均标记演示；重跑不覆盖修改，不在北京执行，无新依赖。

## 2026-11-30 · FR-51 学堂搜索

- GET /search 增 scope=learn，type 支持 COURSE/LESSON/QUESTION/TEAM/PERSON/ORG/GEAR；默认 scope=web 的现有搜索不变。学堂搜索直接查当前可见内容，避免把本团问题及受限课时写入公开索引；模块关闭、人物隐私/未成年、课时未就绪和无权限均在结果与计数前过滤，响应 no-store。
- SearchItemDto 增可选 learnHref：课程、课时、问题直达学堂详情；乐团/人物/机构/装备暂无学堂公开详情，当前回落现有官网详情，前台可据此承接。关键词按空格/标点分词、按命中数排序；每类最多 300 个数据库匹配候选，超过时 truncated=true，请缩小关键词，total/facets 指当前可见候选数。无迁移或新依赖，OpenAPI/api-types 同步。

## 2026-11-30 · FR-52 我的赛事

- 新增登录态 GET /me/events（page/pageSize/lang），按当前有效队员、带团/学校管理角色取报名赛事；每个乐团/赛事使用最近一次报名状态，未结束赛事优先、历史倒序。返回赛事时间、乐团、报名 id/status、下个截止时间及清单 total/completed/skipped/nextItem，不返回联系人、报价、备注等报名私密字段。
- 受 season 开关控制；matching 关闭时 checklist=null。下一项先取依赖已完成/跳过的未完成事项；付款或清单逾期仍显示，清单 dueDate 是北京日历日期，截止按当天 23:59:59.999 北京时间计算。无迁移，OpenAPI/api-types 同步。

## 2026-11-30 · FR-49 问题列表回答摘要

- CommunityPostDto 增 topAnswer（excerpt/displayName/persona/verified/accepted/usefulCount，可空），空间列表、旧关注流 /feed、问题详情及相似问题统一返回；非问题为 null。复用 FR-48 的选择规则：当前可见且已发布的采纳回答优先，否则有用数最高，隐藏/撤回不露出，作者认证实时校验。
- 新增公开 GET /questions，沿用 CommunityQueryDto、权限与分页，只返回 QUESTION；无迁移，OpenAPI/api-types 同步。

## 2026-11-30 · FR-50 聊天预览与未读

- ImChannelDto/ImConversationDto 增 lastMessage（id/text/kind/senderName/createdAt，可空）和 unreadCount，仅统计已送达、未过期、非本人发出的消息；撤回、拦截、待审不进预览。待接受/已屏蔽会话不给预览或未读，保密频道预览文字为“保密消息”，沿用水印；后台只读元数据，不返回用户消息预览。
- 新增 GET /im/unread-count（channels/conversations/total）和 POST /im/read（channelId/conversationId 二选一及已显示的 lastMessageId）。游标按实际送达时刻推进、不会倒退，随后送达的消息仍未读；沿用当前成员权限和 no-store。迁移 71 新增 im_read_states，注销清除；无供应商已读回执/推送变化，OpenAPI/api-types 同步。

## 2026-11-30 · FR-48 社区内容流

- 新增公开 GET /community/feed，tab=recommended/latest/following、七种 type、lang、pageSize（1–50）和不透明 cursor；统一卡片含作者当前身份/认证、图片或视频封面、真实计数、最佳回答及官网/学堂链接。无浏览统计给 null；无学堂详情的类型使用现有官网详情链接。推荐当前采用已审核内容按创建时间混排，latest 同序；following 仅登录可用，复用关注的帖子、分区、乐团、人物、机构、装备及赛事。
- 按各模块开关、公开状态、现有空间权限和未成年人机会规则过滤；采纳回答优先，其次有用最多，隐藏回答不返回，认证撤销/过期即时生效。游标绑定 tab/type，按 createdAt/id/type 稳定翻页；每次最多扫描四批，隐私过滤可产生短页，继续使用 nextCursor。匿名 Cache-Control 15 秒并 Vary Cookie/Authorization/Accept-Language，登录 no-store。无迁移，OpenAPI/api-types 同步。

## 2026-11-30 · FR-47 我的机构入口

- 新增登录态 GET /me/org-memberships，返回 MyOrgMembershipDto[]：orgId、按 lang 的 name、slug、ImageDto/null 的 logo、role、status、claimStatus、实时 membershipStatus，以及 locale/isFallback。只列本人有效 OWNER/ADMIN/STAFF 成员关系和有效 ORG_ADMIN 范围角色（映射 ADMIN，OWNER 优先）；排除待邀请/已撤销成员、过期范围角色及已删除/合并机构；成员可见未发布或会籍已到期的机构。status 为有效成员状态 ACTIVE；不授予额外管理权，沿用 organizations 开关与 no-store。
- 无迁移，OpenAPI/api-types 同步；计划接口 918 项（896 实现、22 沿用）。本机定向演示脚本新增演示乐团的独立公开编配需求，重跑不覆盖报价/定标；保留前台已有只撮合成交，不在北京执行。

## 2026-11-30 · FR-46 机会投递与机构联调

- OpportunityApplicationDto 增 applicant（displayName/persona/verified），投递列表按页批量补当前昵称和主身份；未成年人沿用名册首字脱敏，认证撤销/过期不显示认证标记。详情、提交和状态变更使用同一 DTO，沿用投递双方/管理员权限及监护撤销检查。
- 新增匿名 GET /regions，返回已启用 CN 之下已启用的省级地区 code/name/parentCode，按 code 排序；排除国家根节点、区县和未启用地区。接受 lang（名称当前为后台单语值），拒绝无关参数；不自动扩大启用地区。计划接口共 917 项（895 实现、22 沿用）。有管理权限的人以未公开乐团发布/修改机会，返回 403 POLICY_DENIED、details.reason=TEAM_NOT_PUBLISHED；无权限者不获知该状态。
- 联调关键流程发现 FR-44 的 claimed 已返回在公开履历人物卡中，现补齐 PersonPublicCardDto 声明。无新迁移，OpenAPI/api-types 同步。本机定向演示脚本添加普通成年与机构 OWNER 账号、演示机构会员，并仅公开未改动的学校演示乐团；凭据写入被忽略的 600 权限本机文件，不进入版本库。

## 2026-11-29 · FR-45 家长周报

- GET /me/children/{id}/weekly 沿用北京时间上一个完整周（周一 00:00 至下周一 00:00，不含终点）；weekFrom/weekTo 是含首尾的日历日期，前台不可转成浏览器当地日期。learning 开启时 availableMetrics 增 checkIns（按打卡日期，含补打卡/不同范围）、homeworkSubmitted（按提交时间，合法重交另计）；原 completedLessons 仍由 analytics 控制。播放记录只有最后位置，studyMinutes 继续不列为有效指标。
- 新增 teacherReviewSummary：reviewedHomework 按作业去重，覆盖仍保留的公开给参与方的点评、评分与退回；latestFeedback 为最近点评的最多 120 字原文摘录，latestReviewedAt 为反馈时间。后续周重评覆盖旧评分文字时不冒充历史摘要，纯语音/画线不解析媒体；不返回私聊、作者身份或媒体链接。summary 已包含文字摘要；learning 关闭时对象为 null，保留有效监护绑定、learningReport 权限及撤销拦截。无新增表/迁移，OpenAPI/api-types 同步。

## 2026-11-29 · FR-44 公开认领状态

- TeamDetailDto 增加 claimStatus（UNCLAIMED/CLAIMED），有当前有效的 TEAM_ADMIN 角色才算已认领；撤销、过期及尚未生效的角色不计入。PersonPublicDto 增加 claimed（是否关联账号），仍执行原有公开、成年与隐私检查。
- 两个字段仅提供认领入口所需状态，不返回认领人 id 或账号信息。无迁移，OpenAPI/api-types 同步。

## 2026-11-29 · FR-43 我的署名与认领名称

- GET /me/credits 使用 MyCreditDto，每页批量读取 show 的 id、slug（沿用节目 id）、按 lang 的 title/teamName、seasonYear 与 public。本人可见草稿名称，public 仅在节目、乐团和赛季均公开时为 true；其他用户的署名不可读。关联节目已不存在时 show=null，赛季已不存在时 seasonYear=null；后台及其他署名 DTO 不变。
- GET /me/claims 补按 lang 解析的 subjectLabel，仍只列本人申请；两接口 no-store。无新增表或迁移，OpenAPI/api-types 同步。

## 2026-11-29 · FR-42 名册发起私聊

- POST /im/conversations 接受 userId 或 teamMemberId，必须二选一。名册入口要求对方成员关系当前有效，双方在指定同一乐团（含有效管理角色），仍校验双方原有私聊策略；不公开名册用户 id。OpenAPI/api-types 同步，无迁移。
- 未认证老师继续按 chat.dm.student；通过认证的教师等身份才进入师生策略。本机演示旧的学校 OFF 策略仅在原始版本未被运营改动时升级为 TEAM；生产默认值及北京配置不变。

## 2026-11-29 · FR-39～41 社区联调

- 社区文字仅 trim 后保存，中文全角标点保留；HTML/危险链接、敏感词、机器检查与赛事冷静期使用 NFKC 副本比对，审核原文保留。已有半角存量不推测回填。
- 相似问题按空格和标点切词，中文补二元词；在最近 200 条匹配、可见且已发布的问题内按标题和正文命中数排序，最多 32 个去重词，空查询返回空列表。权限沿用原读取规则，无新增索引或依赖。
- CommunityPostDto（含详情的 answers）增加必填 viewerReactions，匿名为空；列表、回答和摘要批量读取当前用户的 USEFUL/LIKE/EXPERT_ENDORSE。给自己点有用仍返回 403。916 操作、70 迁移不变；OpenAPI/api-types 同步。

## 2026-11-29 · FR-37/38 专题契约与利益关系说明

- FR-37 核验公开专题使用 `KnowledgeTopicPublicDto.items: TopicPublicItemDto[]`，必填 `title`、`slug` 已在契约和生成类型中；补公开路由到字段的契约检查，后台 `TopicItemDto` 继续仅接收引用输入。
- FR-38 公开说明的 targets 增加按 lang 解析的 name 和当前公开 slug，涵盖机构、装备、赛事、商品；任一关联对象不公开或功能关闭时隐藏整条说明，合并对象使用保留档案链接。管理输入和存储不变，无新增迁移；OpenAPI/api-types 同步。

## 2026-11-29 · FR-36 社区引用显示与链接

- 机会读取补 poster，知识卡补 authors/courses/gear/reviewer，帖子 entityTags 补 name/slug；专题公开 DTO 的 items 补 title/slug。多语言名称按 lang 和现有回退链解析，单语正文保留原文；后台原始字段继续保留。
- 引用沿用公开状态、功能开关与成年人物隐私判断；知识卡作者撤回公开授权后，原卡片与引用同步不可公开。审核人仅显示实际复核人的昵称。卡片/课程/乐团/人物/机构/赛事使用原 slug；节目、作品、机会、营地、直播、曲目用原 ID，平台联盟链接标识为 about，名称取 site.basic。无新增表、接口或功能开关，OpenAPI/api-types 同步。
- 3 条定向流程、7 项契约与类型检查通过，见 `fr36-{e2e,contract,api-types}.log`；其他 5 条流程未重跑，真实外部服务未验。

## 2026-11-29 · FR-35 装备公开视图

- 装备列表、榜单、详情和机构装备统一使用 GearModelPublicDto：名称和规格按 lang 解析，带 locale/isFallback；图片为 ImageDto，三维模型仅 URL，品牌及机构仅显示名、slug 和角色，不再返回内部文件/机构编号。未公开或关闭的机构继续隐藏。
- 品类名称改为多语言 JSON（迁移 70 保留原中文）；后台保留完整 DTO，沿用现有语言编辑控件。规格接受多语言 key/value，旧单语写入和存量 JSON 仍兼容；管理读取规范化为语言对象。OpenAPI/api-types 同步，916 操作不变。

## 2026-11-29 · FR-34 公开 GET 语言参数

- 公开列表复用已有语言查询 DTO；补齐 OAuth 授权、微信 JS-SDK 与支付选项的可选 lang，未知参数仍严格拒绝。全部匿名公开 GET 在 OpenAPI/api-types 声明 lang；916 操作、数据表与响应结构不变。
- 现有多语言字段沿用站点回退与 locale/isFallback；分区名、机会标题、看片会标题实际为单语字符串，按请求约定忽略 lang，不增加翻译或迁移。16 个所报接口的定向端到端、7 契约通过（`fr34-{e2e,contract}.log`）。

## 2026-11-29 · FR-32 团内队形名册

- `GET /teams/{id}/roster` 接受访客及登录用户：访客仅能读已发布乐团的点阵与声部，当前团员和本团老师可读未公开乐团。成年昵称遵循 roster.display；未成年人始终为点，不返回昵称或人物链接。退团、毕业、成员年份到期及老师撤权即时生效，响应不缓存。
- 916 操作、表结构与 DTO 不变；OpenAPI 与 api-types 描述同步。定向权限/隐私端到端通过，见 `fr32-e2e.log`。

## 2026-11-29 · 年鉴分享落地路径

- ANNUAL_REVIEW 核验的 sourcePath 对齐已交付的 `/community/yearbook/{year}`，公开资格与 DTO 不变；定向端到端通过，见 `yearbook-destination-e2e.log`。
- 搜索故障的 fallbackPaths 收敛为始终存在的首页 `/`，不开启或假定前台名录可用；3 项恢复规则通过，见 `search-fallback-paths.log`。

## 2026-11-29 · WP4.2 负载与降级

- 分享/履历/毕业海报复用进程内有界 FIFO：同时 2 个、最多等待 20 个，排队超过 15 秒或队满返回 503、details.reason=POSTER_BUSY、Retry-After:5；成功仍同步返回原 DTO。队列不持久化，不增加任务接口。
- 搜索故障后共享熔断 30 秒，返回 503、Retry-After:30、SEARCH_UNAVAILABLE 和 fallbackPaths；前台引导首页导航继续浏览，不把故障显示成零结果。生态事务连接获取等待增至 10 秒，保留原业务锁及 30 秒事务时限，避免集中入场过早失败。916 操作不变，OpenAPI/api-types 描述同步。

## 2026-11-29 · WP5.7 地区扩展与小程序评估

- 迁移 69 增默认停用的天津地区 CN-TJ；复用地区/学校/范围角色接口及后台，916 操作不变。演示增加待审学校与无用户的管理员占位，不覆盖配置或授予权限。小程序只评估，结论及官方依据见 backend-questions。

## 2026-11-29 · 分享类型与知识卡互动收口

- GEAR、公开 POST、已发布年鉴中的 TEAM 年度回顾接通分享卡与后台目标选择，不再返回 501；个人年度回顾仍私密。撤下、转私密、关闭来源模块后停止核验及跳转。916 操作不变，OpenAPI/api-types 同步。
- CARD 评论与反馈复用知识卡当前可见规则；编辑清除核对、核对到期、来源失效后不可继续互动。

## 2026-11-29 · WP5.6 行业报告

- 迁移 68 增年度报告快照；新增 7 操作，共 916（894 实现、22 沿用），OpenAPI/api-types 同步。后台创建/保存时从平台事实重新聚合并回到草稿，人工审定后才公开；沿用默认关闭 yearbook 开关和运营后台权限。
- 公开乐团与年度节目计数、装备使用及需求分类；分类默认至少 5 个独立乐团/买方，可逐报告配置 5–100，小样本不列出、不附合计以供倒推。没有个人明细、原始材料或主体编号，注明生成时间与统计口径；演示草稿须先生成才可发布。

## 2026-11-29 · WP5.5 二手与租赁

- 迁移 67 在既有品类/需求模板表增 USED_EQUIPMENT 与 RENTAL_EQUIPMENT，两模板默认停用，不覆盖已有配置；机会输入、输出和筛选枚举同步增两类型，909 操作不变，OpenAPI/api-types 同步。
- 沿用成年可见、人工审核、私密联系与需求单报价，不增加交易系统；装备联系不复制履历、不能生成履历，已有联系的机会不可改类型。后台复用机会/模板页，演示信息关闭；matching 开关默认仍关。

## 2026-11-29 · WP5.4 年度评选

- 迁移 66 增评选、提名与评议；新增 14 操作，共 909（887 实现、22 沿用），OpenAPI/api-types 同步。复用 yearbook 默认关闭开关与知识后台权限；新增后台评选安排、审定和评议查看。
- 成年用户免费提名，当前有效委员会/同行分别评议，提名人及已知同团/机构关系回避；默认两类评议各至少 1 份，可按届配置。资格在审定及发布时重验，不自动用票数决定获奖；结果须人工评语。公开结果过滤隐藏对象、不含私密提名和评议原文，注销清除私人材料。

## 2026-11-29 · LIVE 看片会联通

- 迁移 65 为 ClinicSession 增可选唯一 liveSessionId；原有 DTO、OpenAPI/api-types 同步，895 操作不变。复用独立 PLATFORM 直播房间，主持与助教须为受邀有效专家；LIVE 场次支持既有投稿与点评。
- 草稿/关闭、认证观众、专家撤证和 community 开关贯穿普通直播、专题与赛事播出入口；绑定后不得换房间，开播后不可改观众及专家。后台增加房间选择；演示保持未分派草稿，TRTC 仍 MOCK。

## 2026-11-29 · WP5.1 / WP3.12 知识卡与专题

- 迁移 64 增专家分派、AI 来源与专题编排；13 草案转实现、8 项新增，共 895 操作（873 实现、22 沿用），附录 B 路由草案已清零；功能子项与外部验收仍以进度表为准。OpenAPI/api-types 同步。
- 知识卡编辑、分派、专家手机核对、人工发布/撤下、到期提醒与精选回答起草已联通；编辑清除旧核对，到期、作者失去公开资格或来源转私密后停止公开引用。新增 knowledge.review.days=180 可配置及 knowledge_review 站内通知。
- Topic 支持 CARD/COURSE/SHOW/POST/WORK/OPPORTUNITY/LIVE/CAMP，PRESEASON 按关联赛事前 42 天默认排期；读接口过滤失效引用。赛季清单 cardIds 已接通，后台新增知识卡/专题页。DELETE 改为带 version 撤下，保留历史；AI 仅 MOCK，所有新增开关仍关。

## 2026-11-29 · WP3.10 创作者市场

- 迁移 63 增创作者、商品、单团单赛季授权、逐单监护确认、分成规则和月结；20 草案转实现、24 项新增，共 887 操作（852 实现、22 沿用、13 草案），OpenAPI/api-types 同步。后台可审核、设置收款与分成、处理退款和月结。
- MARKET_ASSET 私有用途支持 PDF/自包含 GLB；PDF 加可见买方授权水印，GLB 写授权元数据，ZIP 下载实时核验本人、乐团、监护同意和支付状态。商品版本、文件、价格及分成在购买时固定。
- 默认创作者 70%，按扣费和退款后的实收分成；新增 market.commerce（付款 48 小时、模拟手续费 0，可配置）及两项站内通知。支付/打款仅 MOCK，新开关仍默认关，真实商户与前台联合验收待接入。

## 2026-11-29 · WP3.8 / WP3.9 设备端测评结果

- 迁移 62 增结果与首次同意记录；1 草案转实现、6 项新增，共 863 操作（808 实现、22 沿用、33 草案），OpenAPI/api-types 同步。保存完成度/节奏/音高数值结果，复用课程权益、打卡阈值与每日去重，均标 CLIENT_REPORTED。
- 新增 ASSESSMENT_AUDIO 私有上传用途，默认只传分数；上传须策略允许、本人同意及适用的监护同意。摄像头不收文件或关键点；原始录音默认保存 30 天，可后台配置。后台不开放原始音频；手机算法、微信真机与真实媒体未验。

## 2026-11-29 · WP4.3 毕业与校友

- 迁移 61 增毕业前状态及校友订阅设置，新增 11 项接口，共 857 操作（801 实现、22 沿用、34 草案），OpenAPI/api-types 同步。老师/后台可按版本批量毕业或撤销，复用成员权限、履历隐私和纪念海报。
- “最后一场”须已确认个人署名；新毕业记录默认私密。校友可自愿订阅原团每周机会，沿用未成年人过滤与站内通知，新增 graduation_recorded 通知。原开关保持不变，未部署。

## 2026-11-29 · WP4.1 赛期值守与播出支持

- 迁移 60 增赛事播出设置，新增 4 项接口，共 846 操作（790 实现、22 沿用、34 草案），OpenAPI/api-types 同步。后台可在 OFF/全站 RTC/CDN 之间切换，公开接口按赛事公开状态、时间和开关即时返回入口；内部升级联系人不进入公开 DTO。
- 复用运营待办生成五类赛事值守事项，可分派、关闭和重开；重复准备不重复建单，内容包/参演卡/成绩问询继续复用已交付模块。直播默认 OFF，RTC 仍 MOCK，CDN 地址须线下实测后填写；本次未上线、未安排真实值守人员。

## 2026-11-29 · WP3.11 数据看板 v2

- 复用 MetricSnapshot，迁移 59 增待办关闭时间及汇总索引；新增 7 项读取接口，842 操作（786 实现、22 沿用、34 草案），OpenAPI/api-types 同步。平台快照增加乐团续季率、治理和运营时长，后台增加相应页签及范围选择。
- 老师、学校和机构通过 `/teams|schools|orgs/{id}/metrics?year=` 读取当前授权范围的赛季汇总，返回计数和金额，不返回个人行为明细。analytics 仍默认关闭；旧关闭时间用迁移时 updatedAt 近似，真实运行后的关闭时间独立保存。

## 2026-11-29 · WP3.5 平台收款与分账

- 迁移 58 增机构收款账户、分账流水与争议记录，复用现有支付/退款回调；6 项草案转实现、12 项新增，共 835 操作（779 实现、22 沿用、34 草案），OpenAPI/api-types 同步。
- 默认仍仅撮合；平台收款需当前机构账户就绪及范围策略允许。佣金和自动确认期限在成交时固定；付款后交付、买方确认或到期确认、稳定申请号分账，争议期间冻结自动结算，管理员可裁定确认或全额退款。后台增开户、分账重试、争议与退款页。
- 新增 matching.payments.paymentHours=48 可配置及 deal_payment 站内通知；当前收款/开户/分账均 MOCK，真实支付分账未验收，新开关保持关闭。

## 2026-11-28 · WP3.3 履历与证书导出

- 迁移 57 增逐条隐私、记录证明与导出记录；新增 11 项接口，共 823 操作（761 实现、22 沿用、40 草案），OpenAPI/api-types 同步。履历汇集成员、署名、成绩、课程、执教、认证、录用和参演卡；公开人物页及投递履历采用同一隐私规则。
- 本人按需导出 PDF/海报，附可撤销核验码；每次下载与核验复查现行来源，默认私密，私密二维码不公开姓名。后台可依据有效来源签发或撤销记录证明；不代表专业资格。新增 certificate_issued 站内通知，graph 开关保持原设置。

## 2026-11-28 · WP3.7 48 小时内容包

- 迁移 56 增内容包与个人参演卡；3 项草案转实现、7 项新增，合计 812 操作（750 实现、22 沿用、40 草案），OpenAPI/api-types 同步。赛事结束后生成八语待审草稿，后台勾选、排序、改稿、发布或撤下；AI 默认 MOCK，必须人工审定。
- 发布按已确认个人署名发私密参演卡及站内通知，用户可按现行隐私策略展示到履历；素材、署名或内容包撤下后停止读取。season 仍默认关，本地流程通过；真实模型、服务号及前台联合验收待接入。

## 2026-11-28 · WP3.6 成绩讨论与问询

- 迁移 55 增成绩首次公开时间、评委名单/评分说明与问询表；6 项草案转实现、8 项新增，共 805 操作（740 实现、22 沿用、43 草案），OpenAPI/api-types 同步。修改成绩不重启冷静期，帖子、回复、节目评论均校验关联赛事及评委姓名。
- 认证领队限本人当前管理且已确认参赛的乐团提交；默认 7 天提交、15 天答复，私密证据与运营待办联通。人工匿名摘要与原文分开，赛季结束后按开关展示，支持撤下；后台、演示与本地关键流程完成，season 默认关。

## 2026-11-28 · WP2.10 伴学与 WP5.2 引用问答

- 迁移 54 新增伴学会话、问答、转交记录和知识卡基础表；3 项草案转实现、11 项新增，合计 797（726 实现、22 沿用、49 草案）。补会话历史、用量、引用问答、老师回复与后台分派；知识卡完整管理仍在步骤 12。
- 伴学沿用当前课程权益与 ai.companion 策略，SSE 每条事件标 AI/provider；引用附作者、链接与版本。引用撤回或权限失效后不重放旧答复；可靠资料不足明确拒答。新增 ai.usage（每日 20 次、输入 2000 字、保存 30 天），companion_asked 只记去重行为，不记问答正文。
- 当前模型为 MOCK：词项检索和原文摘录、流式传输与转老师流程已做本地验证；真实大模型语义、原生逐字流和内容安全尚未实测。companion/knowledge 仍默认关闭。

## 2026-11-28 · WP2.13 频道与聊天

- 迁移 53 新增 IM 账号、频道、会话、消息及保密访问记录，上传增私有 IM_MEDIA。2 项草案转实现、补 22 项接口，合计 786（712 实现、22 沿用、52 草案）；OpenAPI/api-types 同步。
- 发送及投递前重新校验当前成员、双向私聊范围、免打扰、媒体与内容安全；学生建群可需老师批准。保密频道到期收回、禁下载/转发并记录访问；家长对象名单默认关且不含正文。
- 后台、演示及本地关键流程完成；im 默认关，外部服务仅 MOCK。真实 SDK、供应商回调、群成员同步与保密预览等待平台实测；证据见进度表。

## 2026-11-28 · WP2.9 直播

- 迁移 52 新增直播、出勤、弹幕及课时回放关联；9 项草案转实现，补 21 项排期状态、心跳、上麦、测验、演示状态及审核操作，合计 764（688 实现、22 沿用、54 草案）。观看范围收窄为平台/学校/乐团/学习营；入场与回放校验当前成员及课程权益。
- 新增 live.limits：上限 1000 人、出勤 60 秒，后台可配置；签到接现有每日打卡，答题只计首次答案，弹幕默认预审，上麦需本人接受邀请。结束后自动挂接受保护的 LIVE_REPLAY 课时，TRTC/录制默认 MOCK，live 开关仍关。
- 后台、演示、OpenAPI/api-types 与本地流程完成；真实音视频、CDN 降级、iOS 和负载待实测。交互接口见 [联调约定](../docs/handoff/backend-frontend-requests-report.md)，证据见进度表。

## 2026-11-28 · WP3.1 赛季清单

- 迁移 51 新增模板、清单与事项；7 项草案转实现，新增 8 项列表/后台/成员选择操作，合计 743（658 实现、22 沿用、63 草案）。报名审核生成日期快照，事项支持当前成员指派、依赖检查、同团需求关联与版本保护；新增 checklist_due 站内通知，默认提前 3 天，可在后台配置。
- 后台、演示、本地核心流程及 OpenAPI/api-types 完成；matching 默认仍关，知识卡引用随步骤 12 接入。外部平台实测不涉及，前端接法见 [联调约定](../docs/handoff/backend-frontend-requests-report.md)。

## 2026-11-28 · FR-30 公开语言参数与机构品类

- `GET /disclosures`、`GET /org-categories` 接受 `lang`；机构品类后台名称改为多语言对象，公开使用 `OrgCategoryPublicDto` 返回 name 字符串及 locale/isFallback。迁移 50 保留旧名称为 zh-CN，其他语言按站点回退链解析；OpenAPI/api-types 已同步。

## 2026-11-28 · FR-29 作业重交

- 被退回的作业再次提交同一文件或打卡，返回 409 `INVALID_STATE_TRANSITION`，`details.reason=SAME_AS_RETURNED`；修改留言仍视为同一内容。新文件可在截止前重交一次，保留旧点评。DTO 不变。

## 2026-11-28 · WP3.2 机会与投递

- 11 项草案转实现，补 14 项管理、私密附件及履历确认接口；735 项操作（643 实现、22 沿用、70 草案）。发布和编辑重新审核，商业机会强制人工审核；未成年人限本校、本团非商业机会。
- 迁移 49 新增机会、投递、家长请求目标版本和私密附件用途。家长同意绑定机会版本；录用后本人确认履历及可见范围，撤回取消该履历项；后台、演示、OpenAPI/api-types 同步。matching 默认关，外部通知仅 MOCK。

## 2026-11-28 · WP2.6 需求对接与 WP3.4 评价

- 27 项草案转实现，补 36 项列表/管理/附件操作；721 项计划操作（618 实现、22 沿用、81 草案）。公开需求模板和需求报价列表改为分页；匿名买方标识可缺省，详情含模板字段快照。成交确认/撤回改收 version，关闭/取消收 version+reason。
- 迁移 48 新增 5 表；仅撮合双确认、私密沟通/附件、比价 XLSX/PDF、审核评价与机构响应统计。上传增 MATCHING_ATTACHMENT，品类策略可解析，后台/禁用演示/类型同步；平台收款仍随步骤 10。
- 代码、本地流程完成；前台与外部平台待联调，证据和接法见 [联调记录](../docs/handoff/backend-frontend-requests-report.md)。


## 2026-11-28 · WP2.7 机构会员与产品

- 25 项机构草案转实现，补产品公开/后台、发票查询/退回、订阅取消与支付退款等 19 项操作；共 685 项（555 实现、22 沿用、108 草案）。机构付款复用 PayDto/PaymentViewDto，PaymentBusinessType 增 ORG_SUBSCRIPTION；公开机构返回实时 membershipStatus。
- 迁移 47 增套餐、优惠、订阅、发票和产品；费用/权益快照、免费防叠加、当前权限、退款撤权、30/7/1 天提醒与 30 天宽限。新增 org.subscription 配置和私密发票/产品图片上传用途。品牌帖受套餐及平台双重额度限制。
- 后台、禁用演示、OpenAPI/api-types 和本地流程完成；外部平台未实测，前台接法见 [联调记录](../docs/handoff/backend-frontend-requests-report.md)。

## 2026-11-28 · WP2.5 装备库与装备墙

- 原 13 项装备草案转实现，补分类、机构关联、装备墙维护与合并等 19 项操作；公开在用数按公开乐团去重，旧型号合并后返回 308。机构品牌利益关系说明沿用 disclosures。
- 迁移 46 新增四张装备表及管理员 GLB 上传用途（默认 20 MiB，只接受自包含 GLB 2）；公开读隐藏成交编号。型号合并要求真实 ID，并迁移装备墙、机构关联和关注。OpenAPI/api-types 同步；666 项计划操作中 511 实现、22 沿用、133 草案。
- 后台、演示和本地流程完成；gear 开关保持关闭，前台待 Claude。证据与接法见 [联调记录](../docs/handoff/backend-frontend-requests-report.md)。

## 2026-11-28 · WP2.4 异步看片会

- 场次与投稿的 8 项草案转实现；补投稿列表/详情、接收、点评完成、公开授权、私有播放和专家专用 AI 初评，共 10 项接口。评论增加 clinicSessionId/skillTag 查询，沿用锚点、身份快照和审核。
- 迁移 45 新增场次/投稿及评论索引；新增 clinic_update 站内通知。公开读取同时校验老师授权、场次、作品发布时间、节目/乐团/赛季状态；AI 内容不进入通用详情或幂等缓存。647 项计划操作中 479 实现、22 沿用、146 草案；OpenAPI/api-types 同步。
- 后台与本地流程完成，community 开关保持关。AI/VOD 仅 MOCK，LIVE 场次暂只能保存草稿；前端接法与证据见 [联调记录](../docs/handoff/backend-frontend-requests-report.md)。

## 2026-11-28 · WP2.1–2.3 社区与治理

- 分区、内容/问答/采纳、评论、反应、关注流、信任与摘要、审核/举报/处罚/申诉由草案转实现；增加分区成员、作者审核记录与范围版主操作。看片会及后续模块仍按草案返回 501。
- 迁移 44 新增社区治理表、默认分区和私有图片用途；新开关仍默认关。新增 community.contributions 配置与 moderation_result 站内通知。OpenAPI/api-types 同步；637 项计划操作中 461 实现、22 沿用、154 草案。
- 后台、假设、前端接法和本地证据见 [联调记录](../docs/handoff/backend-frontend-requests-report.md)；外部内容安全/服务号仍为 MOCK。

## 2026-11-28 · 旧课程迁移修正

- 迁移 43 将旧课程新增技能字段的 JSON null 归一为 `[]`，保留已配置数组，不修改已执行的迁移历史。原生 MySQL 验证回填边界，课程 4 项端到端通过；HTTP 契约不变。

## 2026-11-28 · FR-24 首页主图

- `GET /home` 新增 `hero: HomeHeroDto | null`；站点设置 `homeHero` 保存图片、原图像素坐标、队员声部、四个镜头与多语言说明。默认无图片，官网继续使用内置插画。
- 迁移 42 只新增默认设置；后台“设置→首页主图”支持上传、标点、拖动、镜头预览与版本校验。OpenAPI/api-types 同步，前端接法及验证见 [联调记录](../docs/handoff/backend-frontend-requests-report.md)。

## 2026-11-28 · 社区概览与公开档案演示

- 新增 `GET /community/overview`，公开赛季阶段、赛事日期、真实指标与年鉴状态；开关关闭返回 null，问答数随社区模块接入。OpenAPI/api-types 同步，复用已有数据表与后台。
- 显式本机演示命令补齐公开节目、成年人物、机构及关联资料，新增启用 organizations；北京与普通 seed 默认值不变。验证见 [联调记录](../docs/handoff/backend-frontend-requests-report.md)。

## 2026-11-28 · 学堂联调与重交

- FR-25/26：列表补显示名、声部与范围名称；印章返回 ImageDto，作业/请假/说明文字本地化，作业带课时链接；管理与打卡墙查询收窄。
- 增加教师/后台退回操作和一次重交，保留历史；迁移 40/41 添加手机格式与提交次数。出勤榜缓存 180 秒且实时过滤公开状态。OpenAPI/类型同步，接法与证据见 [联调记录](../docs/handoff/backend-frontend-requests-report.md)。

## 2026-11-28 · WP1.11 客服场景链接

- 原客服接口新增 COURSE/ORG 场景、可选 targetId；返回 contactUrl 与 softPromptAllowed。公开目标实时校验，个性化响应 no-store；商品/赛事/培训详情携带对象编号。
- 客服管理新增 serviceUrl、sceneParamTemplate；迁移 39、禁用演示与后台编辑齐备，OpenAPI/api-types 同步。代码完成、本地流程完成；企业微信实测待账号，见 [联调记录](../docs/handoff/backend-frontend-requests-report.md)。

## 2026-11-28 · WP2.12 开通与付费

- 实现原 22 项草案并增加 12 项套餐/订单/支付/导出操作；七表迁移、后台、演示齐备。LearnOrder 复用支付与对账，家长审批绑定具体报价；团体席位按当前范围分配，兑换码加密，退款撤回权益。见 [交付证据](../docs/handoff/backend-frontend-requests-report.md)。
- 增加 learning.commerce 默认配置、learning_entitlement 站内通知及 LEARN_ORDER 支付业务；iOS 微信响应省略价格。家长请求新增 PURCHASE 与明确报价，未付款的授权失效回执隔离为可退款异常。
- 617 项计划操作（399 实现、22 沿用、196 草案）；OpenAPI 818 路径、1062 操作、1469 schema，api-types 同步；功能默认开关不变。

## 2026-11-28 · 学习营与挑战

- 实现原 11 项营/挑战草案并新增 8 项详情、报名管理与候选人操作；三表迁移、CAMP 作业/打卡、后台和演示齐备，见 [交付证据](../docs/handoff/backend-frontend-requests-report.md)。退营/换人实时撤权，名单不公开。
- 营增加名额统计、负责人名称和个人报名状态；报名增加 version、营名/学员昵称、joinedAt；挑战范围收窄并增加 sectionCode。查询改用专用 DTO；FULL 为推导状态，PATCH 可原样回传。默认开关不变。
- 605 项计划操作（365 实现、22 沿用、218 草案）；OpenAPI 806 路径、1050 操作、1462 schema，api-types 同步。

## 2026-11-28 · WP2.11 作业与按拍点评

- 实现乐团/声部作业、提交、评分、私有媒体与锚点点评，补充 FR-19 我的作业列表；学习营关联随下一模块接通。上传用途新增 HOMEWORK_MEDIA / HOMEWORK_FEEDBACK，保留期默认 180 天，通知新增 homework_feedback。
- 597 项计划操作（346 实现、22 沿用、229 草案）；OpenAPI 798 路径、1042 操作、1459 schema，类型重新生成。后台、迁移与验证见 [作业交付](../docs/handoff/backend-frontend-requests-report.md)。

## 2026-11-28 · FR-21 本机联调数据

- 增加显式本机演示命令，启用六项联调开关并发布演示课、年鉴；普通 seed 与功能默认值不变，HTTP 契约无变化。接入与验证见 [联调记录](../docs/handoff/backend-frontend-requests-report.md)。

## 2026-11-28 · FR-17 / 18 / 22 页面契约

- 公开人物/节目/机构改用本地化 `*PublicDto`，去除机构内部结算与合作字段，图片直接返回 ImageDto；节目与人物详情汇总关联资料。后台契约保留，公开读取过滤草稿赛季。
- 我的乐团新增 team 名称/slug；课时新增 course、summary、tips、mistakes，课程工坊可编辑；旧数据迁移为空数组。OpenAPI 790 路径、1031 操作、1452 schema，api-types 同步。
- 接法、兼容影响与验证见 [联调记录](../docs/handoff/backend-frontend-requests-report.md)。

## 2026-11-28 · WP1.10 打卡、印章与请假

- 实现 11 项草案，新增 7 项个人记录、请假审核、周出勤及集体榜操作；586 操作（324 实现、22 沿用、240 草案）。OpenAPI 790 路径、1031 操作、1431 schema，类型同步。
- 新增四表、`learning.attendance` 配置及 `leave_result` 通知；打卡墙区分个人明细与匿名圆点，请假增加授权可见的名称。课程进度采用服务端时长；新功能默认关。
- 后台、演示和验证见 [打卡交付](../docs/handoff/backend-frontend-requests-report.md)。

## 2026-11-28 · FR-13–16 联调补充

- 报名和活动报名的 9 个请求字段、年鉴的 2 个请求字段修正为可空 string；运行时校验不变。OpenAPI/api-types 同步，新增全请求 schema 裸 object 回归。
- 补充协办角色、省份人物和在线培训演示，见 [联调记录](../docs/handoff/backend-frontend-requests-report.md)。

## 2026-11-28 · WP1.9 课程框架、时间轴与技能树

- 17 项草案实现，补充 7 项阶段/技能/课时配置/解锁操作；计划 579 操作（306 实现、22 沿用、251 草案）。OpenAPI 783 路径、1024 操作、1421 schema，api-types 同步。
- 原课程/课时响应新增可选学习配置；播放新增 TIMELINE。FREE 可匿名播放，受限课时每次鉴权；PAID/GROUP 开通接 WP2.12。五表迁移及后台工坊齐备，默认开关关闭。
- 时间轴 schema、阶段解锁和技能事实见 [课程交付](../docs/handoff/backend-frontend-requests-report.md)。

## 2026-11-28 · WP0.5 / WP5.3 年度回顾与年鉴

- 实现 7 项草案，新增 11 项编辑/生成/导出等操作；计划 572 操作（282 实现、22 沿用、268 草案）。OpenAPI 777 路径、1017 操作、1412 schema，api-types 同步。
- 新增年鉴发布版本、乐团封面寄语、公开聚合和私有回顾；PDF/PNG 为二进制响应，公开内容实时过滤，私有接口 no-store。新增 YEARBOOK_COVER 上传配置和两表迁移。
- 后台及必要验证完成，接入与限制见 [年鉴交付](../docs/handoff/backend-frontend-requests-report.md)。

## 2026-11-28 · WP1.4 认证、认领与登记

- 14 项草案操作实现；新增用户撤回、后台认领/认证撤销及登记导出。561 操作现为 264 实现、22 沿用、275 草案；OpenAPI 767 路径、1006 操作、1409 schema，api-types 已同步。
- 新增三表及私有 VERIFICATION_EVIDENCE 文件用途；审核版本/有效期、自动认领开关、原授权保护、加密轮换和注销清理齐备。通知目录增加 claim_result、verification_result；后台可直接操作。详见 [认证认领交付](../docs/handoff/backend-frontend-requests-report.md)。

## 2026-11-28 · WP1.15 档案搜索与词表

- 搜索 type 增加 TEAM/SHOW/PERSON/ORG，实时过滤可见对象及计数，响应 no-store；实现 5 项词表后台操作。557 操作现为 246 实现、22 沿用、289 草案。
- 新增 CommunityTerm 迁移、同义词/翻译词条关联与后台维护；档案、策略和开关变更接入既有索引任务。OpenAPI 与 api-types 已同步；部署后需重建索引。见 [搜索交付](../docs/handoff/backend-frontend-requests-report.md)。

## 2026-11-28 · WP1.14 利益关系与种子名单

- 实现 11 项草案操作；公开说明按目标可见性与有效期过滤，种子记录只在后台管理。新增 DisclosureTargetDto 限定对象类型，SeedEntryInputDto 增加可选 status。
- 机构后台 PATCH 改用 OrganizationAdminPatchDto，可编辑合作标识/期限/权益/义务；公开 OrganizationDto 新增权益和义务，到期标识自动失效，普通机构编辑无此权限。
- 档案合并迁移两类引用；新增迁移和默认不公开的演示数据。OpenAPI/api-types 同步；证据见 [利益关系交付](../docs/handoff/backend-frontend-requests-report.md)。

## 2026-11-28 · WP1.13 历史补录与合并

- 实现 9 项后台草案操作，新增 Excel 模板下载与公开补录提示；557 操作（230 实现、22 沿用、305 草案），OpenAPI 和 api-types 已同步。
- 新增 BackfillSetting、BackfillBatch 和 Team.mergedIntoId；五类模板先预览再提交，现有内容不覆盖，冲突整笔回滚；档案旧入口通过可见性检查后返回 308。
- 后台提供补录、合并、资料缺项；装备类型随对应模块完成。验证及交接见 [补录交付](../docs/handoff/backend-frontend-requests-report.md)。

## 2026-11-28 · WP0.3 历史实体草稿

- 新增本地历史转换脚本，复用 WP1.5 模型/迁移与后台草稿页；HTTP DTO、OpenAPI 和 api-types 均不变。
- 只创建私密/未核实人物及机构、节目草稿；保留旧内容发布状态，只补空关联，歧义供人工确认，重跑不改已存在实体。机构发布增加有效地区检查，缺失/禁用地区返回既有 INVALID_STATE_TRANSITION。
- DEV 实际转换与重复执行、真实 MySQL 流程证据见 [档案交付](../docs/handoff/backend-frontend-requests-report.md)。

## 2026-11-28 · WP1.6 关注与分享核心

- 5 项公开操作实现，新增 6 项后台操作：关注/海报/核验列表、公开目标选择、生成和撤销。计划 555 操作（219 实现、22 沿用、314 草案）；OpenAPI 761 路径、1000 操作、1406 schema，api-types 已重生成。
- EVENT 收藏迁入 Follow（即时提醒与原时间保留），Favorite 只保留 WORK，旧赛事关注接口沿用。人物/机构按实时隐私和开关过滤；后续装备/社区类型仍明确 501。
- ShareCardInput 新增 CREDIT/PARTICIPATION_CARD；template 固定 ARCHIVE/PARTICIPATION。参演卡 targetId 引用已发布 EventResult；返回 shareUrl 与五分钟私有 file 链接。VerifyResult 新增 status/source/sourcePath，不可公开时省略姓名、目标 ID 和来源。
- 生成图片经 S3/OSS 文件适配，扫码复用 MarketingSource/Visit；撤销同时禁用来源和新下载。后台权限 ecosystem_graph:read/write。交付边界与证据见 [分享交付](../docs/handoff/backend-frontend-requests-report.md)。

## 2026-11-28 · WP1.5 档案核心与机构基础

- 人物、节目、曲目、署名和师承的公开与后台操作已实现；补充本人档案/待确认列表、节目关联、后台成员与机构品类管理。计划共 549 操作：208 implemented、22 existing、319 draft；OpenAPI 756 路径、994 操作、1397 schema。
- 新增 9 张档案与关系表；Work、Registration、EventResult 增加可空 showId。报名可选有管理权限的乐团及同赛季节目，审核建立成员和节目草稿；成绩沿用对应节目，跨队伍/赛季关联拒绝。
- PersonInputDto 新增 isMinor，缺省 true 表示未成年或年龄未核实。本人编辑改用 PersonSelfPatchDto，首次创建 version=0，不能自行修改年龄标记；公开端同时检查账号年龄和实时隐私策略。姓名占位署名暂不公开。
- 邀请入团由被邀请人确认，主动申请由管理者确认；署名与师承拒绝发起人自行确认。机构基础提供档案、品类和成员，ORG 已接入范围角色及策略祖先链；年费、产品和对接仍为草案。
- 后台复用现有实体管理页，写入携带幂等键。已重新生成 api-types，验证与剩余范围见 [档案交付](../docs/handoff/backend-frontend-requests-report.md)。

## 2026-11-28 · WP1.3 学校、入团与监护

- 学校组 48 个操作和图谱成员确认/拒绝/退出 3 个操作已实现；新增后台名录导入、归属审核、乐团邀请码/成员与监护管理，公开端增加管理列表、监护邀请/同意/撤销。权限分别为学校范围角色和 `ecosystem_schools:read/write`；新功能默认关闭。
- SchoolReviewDto 支持关联已有学校；SchoolDto 增加 DEMO 来源，SchoolPatchDto 可启停。邀请码创建改用可选字段 TeamInviteCreateDto，缺省采用后台配置；上限 1–10000。
- GuardianRequestDto 增加 bindingId、responderUserId、version、ONBOARDING 和 REVOKED；GuardianChildDto 增加 bindingId/version；新增绑定列表与一次性邀请 DTO。ChildWeeklyDto 的 availableMetrics 表示已接入统计来源，其余计数暂不作为有效指标。
- 新增学校与监护 5 表和两项可配置默认值：school.inviteDefaults（168 小时、200 人），guardian.requests（15 分钟、168 小时、2 名监护人）。撤销或注销立即移除对应同意与报告权限。
- 已同步 OpenAPI 与 api-types。计划共 517 操作：118 implemented、22 existing、377 draft；730 路径、962 操作、1384 schema。代码/本地/外部范围及证据见 [学校交付](../docs/handoff/backend-frontend-requests-report.md)。

## 2026-11-28 · WP1.15 行为事件与每日指标

- 公开 POST `/activity-events` 和后台 GET `/metrics/north-star`、`/metrics/roles`、`/metrics/cohorts` 从草案转为实现；新增 POST `/metrics/recompute`，要求运营写权限、UUID v4 幂等头和已结束的北京日期。
- ActivityEventInputDto 的 targetType/targetId 改为必填的 LESSON/NOTIFICATION + ULID；context 限 surface/entry 枚举，移除不支持的 anonymousId。客户端不能写业务结果、账号或时间；通知验本人，开始课程验真实播放并与服务端发放事件去重。
- MetricReportDto 增加 available、featureEnabled、series、可选 snapshotDate；无快照时返回空 metrics/series 且省略 computedAt。查询 DTO 支持 year/from/to；优先配置赛季，已配置日历的空档返回 422，重算按修正日历重新归属同日快照。
- 新增事件 origin、事件成员归属表、真实乐团更新事实表及快照索引；每日 46 个聚合值，默认 analytics=false。注册、开始/完成课节及注销清除已接通，其他领域生产者随所属模块补齐。旧课程响应格式不变，内部播放令牌状态绑定课节，升级前播放会话需重新播放。
- 当前计划 495 操作：67 implemented、22 existing、406 draft；OpenAPI 710 路径、940 操作、1369 schema。后台页面、演示数据、验证和保留事项见 [后端报告](../docs/handoff/backend-frontend-requests-report.md)。搜索扩展仍在步骤 4，不视为本批已完成。

## 2026-11-28 · WP1.12 运营台、规则与摘要

- 原 9 个运营操作已实现；新增后台 GET `/automation-rules/catalog`、`/ops/assignees`、`/ops/summary`、`/ops/digests`，POST `/ops/tasks`（仅 SYSTEM/MANUAL）、`/ops/tasks/batch`，GET/POST/PATCH 回复模板及 GET/PUT `/ops/digest-preference`。均使用生态运营权限，个人偏好仅限本人，读权限账号可自行退订。
- 待办响应增加 canProcess、availableActions、overdue、assigneeName；处理命令增加 APPROVE/REJECT/HIDE decision，实际动作由源业务验证。assigneeAdminId 为 null 表示不指派；批量 tasks 显式携带各项版本，任何失败整批回滚。处理原业务还需其权限；SUPER_ADMIN 与既有鉴权使用同一动态权限解析。
- 自动化目录统一指向策略中心的认领、入团、举报条件；ops.sla 提供按来源的可配置时限，全部规则默认关闭。摘要增加 quietStart/quietEnd，时间固定北京时间、渠道 EMAIL/WECOM 二选一；个人订阅同样支持版本和免打扰。
- 新增回复模板、个人偏好、每日摘要投递记录迁移；默认适配仅产生 MOCK_ACCEPTED 回执。当前 494 个计划操作：62 implemented、22 existing、410 draft；具体范围和尚待接入的业务见 backend-operations-report.md。

## 2026-11-28 · WP1.2 分层策略与管理后台

- 公开策略目录、解析、范围读取/保存和后台策略目录、配置、审计共 11 个草案操作已实现。新增后台 GET `/policies/resolve` 与 `/policy-settings/{scopeType}/{scopeId}/{key}`，受 ecosystem_foundation:read 保护。总计 483 个计划操作：42 implemented、22 existing、419 draft。
- 策略目录增加对象字段规则及数值边界；单项响应包含 configured/effective。解析来源增加 default/applied 标记，锁定审计增加 beforeLocked/afterLocked/actorType。修改沿用 version 和 Idempotency-Key，拒绝覆盖陈旧版本或绕过祖先锁定。
- TIME_RANGE 的解析响应新增只读 windows（左闭右开分钟区间）；消费端应据此判断免打扰，保存输入仍为 start/end/timezone，禁止写入 windows。timezone 当前限定 Asia/Shanghai。
- 真实范围归属、有效监护关系和年龄从数据库计算；未知年龄按未成年人约束。多个独立学校/团队分支分别补默认值再从严合并，禁止通过省略上下文绕过限制。未落地的频道/机构等范围返回 422，待其所属模块接通。
- 新增策略锁定审计增量迁移、后台策略中心与幂等演示数据。代码、本地流程、外部平台状态及检查证据见 docs/handoff/backend-frontend-requests-report.md。

## 2026-11-28 · WP1.1 身份与范围角色

- 身份、主身份切换/撤销、当前范围、快照、底栏、功能标志，以及后台范围角色/地区/底栏/赛季阶段已实现，`x-implementation` 从 draft 更新为 implemented；其余操作仍为 501。
- 新增后台 GET `/scope-tree`、`/scope-assignees`，后者仅返回账号 ID/昵称。范围角色输入支持显式 null 清除负责人和任期，地区父节点也可显式 null 清除。
- 底栏输入固定五格，末三格 events/messages/me；已撤销角色不能 PATCH 恢复，重叠任期拒绝。迁移及默认值见 backend-identity-report。
- 行为事件 DTO 改名 `ActivityEventInputDto`，避免覆盖旧文章活动 `ActivityInputDto` 的 OpenAPI schema；旧文章字段保持原契约。


## 草案：2026-11-28 · 10 号计划全量接口、策略与事件

以下是首次发布基线；后续交付见上方条目与 plan-10-routes.json。

- 附录 B 展开为 479 个操作：22 个沿用已有实现，457 个新增操作处于 `x-implementation: draft`。完整清单见 `plan-10-routes.json`，精确字段见 `openapi.json`。草案接口仍执行登录、后台权限、CSRF 和 DTO 校验；合法授权请求返回 `501 NOT_IMPLEMENTED`，错误体含 `module` 和 `operationId`，不能把草案计为业务完成。
- 新写操作统一使用 `Idempotency-Key: UUID v4` 请求头，服务端校验格式；DTO 不另带同名业务字段。新增 POLICY_DENIED、MINOR_RESTRICTED、GUARDIAN_CONSENT_REQUIRED、PENDING_REVIEW 错误码。
- 身份、学校、认领、图谱、机构、社区治理、对接、学堂、直播 IM AI、创作者、赛季内容、运营及指标均已出具 DTO 和明确路由。后台按 `ecosystem_<领域>:read/write` 授权，原有权限不变。集合上的 PATCH/DELETE 使用 `/{id}`；邀请码的 GET/DELETE 共用 `/{idOrCode}`，GET 传邀请码，DELETE 传内部 ID。
- 旧课程与学习进度接口继续工作。课程响应新增可省略的 `learning` 扩展；后台新增 `/courses/{id}/learn-config` 草案，涵盖 FREE/LOGIN/MEMBER/PAID/GROUP、课程体系、价格引用、技能、示范员及阶段。旧课程写接口的 access 验证暂不扩宽，避免把尚未实现的付费权限写入现有数据库。
- `companion/messages` 成功协议为 SSE：START、DELTA、CITATIONS、HANDOFF、DONE、ERROR；载荷见 `CompanionEventDto` 和 `x-sse-payload`。尚未实现时返回标准 501 JSON。比价及其他导出返回有有效期的文件引用；文件下载继续鉴权。
- `ecosystem-catalog.json` 固定附录 C 的 53 个策略键、默认值、可设置层级与合并策略；另设 19 个模块开关且全部默认 false。模块启用后才使用业务默认值；年龄未确认按未成年人约束。未成年人商演、机构越事项联系个人为平台锁定边界。
- 同一目录固定附录 D 的全部行为事件和 15 类通知，夜间免打扰、分类退订及通知接收人范围统一适用。浏览器只可报 lesson_started、digest_opened、notification_clicked；其余业务事件由服务端在成功事务后产生，不能伪造贡献、成交或北极星指标。
- `packages/api-types` 已支持由 OpenAPI 生成接口类型及由目录生成 `@xmarching/api-types/ecosystem` 常量和键类型。全部新接口当前只发布契约，不代表数据表、业务流程、后台页面或供应商已经完成。

## 官方社媒账号展示

- `site.social` 沿用原设置、权限和版本冲突机制。最多 48 个账号；旧记录按平台识别，新记录可使用不同的稳定 ID 管理同平台的多个账号。列表顺序就是展示顺序。
- `GET /api/v1/site` 的 `social[]` 增加 `id`、`label`、`icon`、`placements`，仍只返回启用且可用的账号。未指定位置的旧配置默认展示在 QUICK（侧栏／移动页头）、FOOTER、ABOUT、DETAIL（资讯／学习／赛事详情）。
- 图标覆盖只接受已就绪的公开内容图片，二维码只接受已就绪的公开平台二维码。账号名、平台链接、二维码至少有一项才能启用。自定义平台启用时须填写平台名称。
- 新官网通过 `X-XMarching-Social-View: placements` 获取分位置列表；旧版只收到能同时在关于页和页脚展示的旧平台账号。新管理台写入 `socialFormat: 2`，旧管理台不可覆盖已含新字段的设置。设置详情与保存响应的 `imageUrls` 仅解析本设置已引用的公开 Logo 和二维码（包含隐藏草稿），不签发私有链接。

## 2026-11-08 支付宝与微信支付

- `GET /api/v1/payment-options` 按业务返回可用方法和环境。未配置时方法为空。原订单和报名的支付创建、查询接口沿用，支付视图增加了渠道环境、收银动作和异常状态。取消当前在线支付尝试使用对应的 `payment/close`。
- 官方异步回调分别位于 `payments/notify/alipay`（支付宝表单，纯文本成功回应）和 `payments/notify/wechat`（API v3 签名与加密通知，成功返回 204）。原本地模拟回调仅处理隔离环境的模拟流水。
- 管理员可查看两类业务的全部支付流水、指定流水发起退款并向渠道查单。营收权限可查按上海业务日期生成的对账差异。公开站点设置增加 `wechatShare`，只在已配置的正式公众号环境启用网页分享。


规则见协作文档 §4.3：任何字段变更先记在这里，再改 docs/03 和实现。最新的写在最上面。

## 2026-11-08 官网资料展示与榜单

- 站点设置的社交平台项支持可选的 `accountName`。公开 `GET /api/v1/site` 返回账号名称、链接和二维码。只有名称时，访客可按原名在平台内搜索。
- 投票活动中，已公开但未得票的候选项返回 `voteCount: 0`、`rank: null`。票数未公开时两者均为 `null`。人气榜和点赞榜只给有票或有赞的条目排名，正数并列的规则照常生效。
- `GET /api/v1/site` 的登记协议列表只含已发布版本。资料版初始化时协议均为草稿，正式版本发布后由既有校验流程开放相应表单。

## 2026-11-08 编辑关联、推广归因和后台业务操作

- 新增后台内容关联、推广来源与来源统计，以及公开关联、来源跳转与推荐展示/点击记录接口。可选的两个来源码分别面向关联两端。来源码只指向受控业务对象。公开内容会复查发布状态和有效期，敏感信息不进入推广报表。数据库迁移是增量式，历史订单、报名和咨询归入未知来源。
- 库存调整支持可选 UUID v4 幂等键，重复相同业务请求返回已记录的库存，键与操作内容不一致返回冲突。成绩整体替换可提交上次列表的 expectedRevision，在赛事行锁内核对版本。
- 后台素材列表和替代文字更新返回用途、访问范围、状态及已有替代文字。个人留言的 relatedId 对本人订单和报名可传业务号，服务端验证所有权后保存内部 ID。
- 公开预览和邮件链接使用同一组支持的语言路由。站点 CAPTCHA 配置是两端的人机验证来源，平台设置与上线依赖见交接。负责人当前选择线下收款。

## 2026-11-07 人物搜索与公开赛事折扣

- 公开搜索接受 `type=EXPERT`。人物结果的 `id` 和 `slug` 均为人物 ID，`title` 是姓名，`summary` 是头衔，`cover` 是肖像，`date` 为 null。官网按 ID 打开人物详情。索引和返回结果按人物发布状态及语言回落规则处理。
- 公开赛事详情在 `registrationMode=CONTACT` 时返回 `memberDiscountRate=null`。在线报名沿用赛事折扣优先、默认会员等级回落的规则。

## 2026-11-02 后台日期与审计资源筛选

- 后台会员列表及导出、文章、赛事、审计日志的 from/to 统一复用已有业务日期规则：`YYYY-MM-DD` 按 Asia/Shanghai 整日（起日含零点，止日包含当天全部时间）；ISO 时间戳必须带 Z 或时区偏移，按实际时刻精确比较且包含端点。反向范围或缺时区的时间戳返回 400 VALIDATION_FAILED。
- 修复原来同日起止只匹配 UTC 零点、遗漏当天记录的问题；审计日志不再按原始字符串比较两个时间戳。事件列表参数原有 date-time 单一格式说明改为上述两种输入说明；响应结构和路由不变。
- 审计日志 resourceId 查询上限由 26 修正为 64，与已存在的 audit_logs.resource_id 字段一致，可按较长的单页 key 等自然标识查日志。没有新迁移。
- Claude 接法：日期选择器传 `YYYY-MM-DD` 即可覆盖业务日，不要先转换成浏览器所在时区的午夜；需要精确到时间时继续传带时区 ISO 字符串。赛事按所在地日期筛选时，由页面将该时区的起止时刻转换为显式 ISO 时间戳；后台纯日期参数仍统一使用业务时区。

## 2026-11-01 FR-5 会员等级回收站查询类型

- GET /api/admin/v1/membership-levels 的 deleted 查询参数明确导出为 boolean、默认 false，移除错误的 Object schema 引用；运行时查询规则不变。
- 增加全契约禁止 #/components/schemas/Object 的回归检查。前端可移除 generate.mjs 的 QUERY_FIXES 临时修正，再运行 pnpm api:types；X-Requested-With/Origin 传输头过滤继续保留。

## 2026-11-01 P1 最终契约与增量同步

- 最终导出199路径、274操作、446 schema；P0/P1全部业务响应采用模块DTO生成。新增配置/字典20操作、后台用户7、通知模板6、home/sitemap2、dashboard1。字段细节以openapi.json为准，验收与前端注意事项见docs/handoff/backend-P1.md和backend-P1-progress.md。
- settings.value按key使用独立DTO联合类型；PUT携带完整value和version。locales/currencies/countries使用自然code，sort.items[].id填code，无version；国家没有删除接口。语言启停已接入真实搜索重建，汇率配置更新已重排调度，关闭此前记录的待接入项。
- 后台用户列表始终脱敏；详情和xlsx导出受user:view_contact控制。匿名化后的birthDate为null；人工改绑可指定markVerified，改绑/禁用/强制下线均立即撤销会话；真实50001行导出返回EXPORT_TOO_LARGE。
- 通知模板测试返回{jobId,skipped}；EMAIL/SMS保存后异步发送，P1 INBOX为null/true。邮件页脚含本地化站名，正文变量转义，SMS使用providerTemplateCode。
- home保持P3聚合为空；sitemap只列实际公开内容及真实可用语言。dashboard使用P1实际数据，P2/P3指标暂为0；日期参数按上海整日，时间戳须带时区。
- 第6个迁移新增page_versions.translation_meta nullable JSON，发布时保存翻译元数据，防止未发布草稿污染统计。历史版本API不增加此内部字段；仅能可靠还原的旧快照才回填。
- 第7个迁移将audit_logs.resource_id由CHAR(26)扩为VARCHAR(64)，保留合法40字符page key/30字符category code。已通过真实事务和审计长度回归；请Claude同步02数据模型。
- Article.seasonId关系已按负责人批准完成；此前赛事记录中的相关新闻空占位已经移除。P3 event_results.divisionCode变更仍未提前实施。

## 2026-11-01 机器翻译、术语表与翻译元数据

- 新增翻译发起/任务查询/校对/工作清单及术语表 CRUD 共 9 个操作，当前共 105 个；返回仍由 DTO 生成。
- 01 §3.6 要求可翻译内容记录持久化 translationMeta，但 02 明细与 P0 schema 的 article_categories、expert_specialties、currencies、countries 漏列此字段。P1 增量增加 nullable JSON translation_meta，用于机器/人工校对与过期状态；不加 version、不改变自然主键。表数仍为 61。
- translationMeta[locale] 保留 source/reviewed/outdated/updatedAt 四个聚合字段，并增加可选 fields 字典，按具体字段路径保存相同四项元数据。混合人工和机器内容时，补译摘要不能撤销标题的人工保护，局部刷新也不能清除其他字段的过期状态。
- 对应后台 DTO 将返回 translationMeta/translationStatus；缺少作者字段的字典表仍不新增作者字段。原始规格由 Claude 维护，本记录用于同步实现补齐。

## 2026-11-01 文章、单页与预览

- 新增 27 个操作，共 96 个。所有返回由领域 DTO 生成，包括公开内容与后台全字段、分页、版本记录和预览。
- 预览暂支持 article/page，其他资源随模块扩展；未发布草稿 publishedAt 可为 null，公开文章/PageView 的发布时间仍必填。
- 修复 page/pageSize/deleted 查询参数的空 Object 类型；前端可以移除相应临时生成补丁。币种种子补齐全部 14 种语言名称，保留人工值。
- LText 键允许已停用但存在的语言，按 01 §3.5 执行；富文本清洗和内容发布/回收站/预览按现有规格实现。

## 2026-11-01 会员模块

- 按规格增加 17 个会员/等级操作，当前共 69 个操作；新增 xlsx 二进制成功响应及 DTO。后台审核支持可选 Idempotency-Key。
- 4–5 位短证件脱敏时缩短末尾保留位数，至少隐藏一位原始字符，避免“前 2 后 3”重叠暴露全部内容。常规护照及身份证脱敏不变。
- 内部幂等 requestHash 使用带用途前缀的 HMAC-SHA256，避免含短证件的请求被离线枚举；不改变 HTTP 契约。加密密钥版本限正整数，与已有数据库字段一致。

## 2026-11-01 文件上传与素材库

- 按 03 文档增加 8 个文件操作，共 52 个操作；返回结构由 DTO 生成。
- 表单字段 key 内部使用 pending/ 暂存前缀，完成校验后发布至原定规范 objectKey。前端直接提交 uploadUrl/fields，不自行生成 key。此调整避免已用上传凭据再次改写公开文件；数据库字段与 FileView 契约不变。
- 本地存储初始化为暂存前缀增加一天生命周期，公共桶仅开放规定公开用途路径；现有其他生命周期规则保留。

## 2026-11-01 完整站点配置

- `/site` 返回完整 SiteConfig，名称类字段按 lang 本地化；生成 schema 名为 SiteConfigDto，替代 P0 的 SiteP0Dto。
- 新增 `/countries?lang=`（启用的国家/地区、已本地化名称、电话区号）。共 44 个操作，前端重新生成类型即可使用。

## 2026-11-01 P1 账号与通知可靠性

- 新增用户验证码、注册、登录、重置密码及 `/me` 资料、密码、联系方式、协议同意、注销接口，共 16 个操作。响应以 DTO 生成的 `openapi.json` 为准；原 P0 操作保持兼容。
- 实施已确认的 `translation_tasks.entityId` → VARCHAR(64) 增量迁移。
- `users.email`、`verified_email_key` 改为 `utf8mb4_bin`；应用仍统一小写。数据库默认排序规则会将不同重音邮箱判等，这一变更使身份匹配与实际接收验证码的地址一致。
- `notification_deliveries` 新增内部字段 `payloadCipher TEXT NULL`：事务内保存加密投递内容，支持注销清空个人信息前持久化通知，并恢复尚未入队的消息。发送成功或最终失败后清空；不在任何 API 响应中暴露。
- 原始规划由 Claude 维护；以上实现差异同步记录在 `docs/handoff/backend-P1-progress.md`，不改其余 docs。

## 2026-11-01 答复 P0 问题清单

来源：`docs/handoff/backend-questions.md`（GPT，P0）。负责人已同意按下列方式处理。

| # | 变更 | 原因 | 影响 |
|---|---|---|---|
| 1 | 02 文档 §1.15 `translation_tasks.entityId`：CHAR(26) → VARCHAR(64) | 字符串主键的表（pages）存的是 key，最长 40，CHAR(26) 放不下 | P1 增量迁移；接口不变 |
| 2 | 02 文档 §7.9 `event_results.divisionCode`：可空 → 不可空，默认 `''` | MySQL 唯一索引不把多个 NULL 视为重复，`(eventId, divisionCode, teamId)` 拦不住“不分组别”的重复成绩 | P3 增量迁移。接口输出时空字符串返回 `null`；写入时 `null` 或不传都存为 `''`；接口结构不变 |
| 3 | 03 文档 §3.3 `/admins`、`/roles`：写明创建、修改的字段和删除语义 | 两张表没有 `version`、`sort`，roles 没有软删除，§3.2 通用 CRUD 约定不完全适用 | 以 P0 已实现的为准，见 `contracts/openapi.json`；前端管理员、角色页面按此开发 |
| 4 | 01 文档 §10：除“发送验证码”外，限流数值先用固定默认值，不提供后台配置 | 原文写“均可配置”，但 §17 没有对应配置项 | 无接口变化 |
| 5 | README 新增 D15：生产环境的短信、机器翻译、汇率、视频点播服务商未定，先做接口和 MOCK | 负责人尚未选定服务商 | 生产环境缺少配置时启动失败，不得静默使用 MOCK |

以下事项确认维持 GPT 在 P0 的处理，规格不改：

- 文档省略类型的字段，按同名字段已定义的类型映射（IP VARCHAR(45)、UA VARCHAR(255)、邮箱 VARCHAR(254)、手机号 VARCHAR(20)、时间 DATETIME(3)、引用 CHAR(26)）。
- 01 文档 §20 的定时任务全部登记，各期只激活本期用到的任务。
- 开发环境 Cookie 不设 Secure，生产环境必须设置。
- 管理员权限每次请求都从数据库读取，角色修改立即生效。

## 2026-11-01 内容阶段 3

- 新增轮播、合作方、统计、基地、领导、专家、专业分类和客服后台，以及对应公开展示/专家地图/关于聚合，69 个操作，累计 174 个。
- 预览 type 扩展 base、expert；base 签发权限为 about:read，expert 为 expert:read。
- Banner 输入 imagePc/imageMobile 为语言到 fileId 的映射，后台输出展开 FileRef；省略语言使用默认图，空 fileId 拒绝。基地 gallery 输入 ID 数组，后台输出 FileRef 数组，公开输出 Image 数组。
- 专业分类使用自然键 code，无 version/软删除；被专家引用时不能删除或改 code，含回收站专家。专家 specialties 和筛选 specialty 使用大写规范代码。
- 写入对象各字段、可空性、返回包装由 DTO 生成；真实集成测试逐响应校验 OpenAPI。分页、布尔及版本仍沿用既有公共契约。

## 2026-11-01 赛季与赛事主流程

- 新增 32 个操作，累计 206 个；赛季/赛事后台、日程/媒体子资源及对应公开展示，预览扩展 event。
- events.priceOverrides 和 product_skus.priceOverrides 按既有 Price 规格增量改为 JSON 币种金额表；非零旧整数会阻止迁移，需要明确原币种后再处理。
- 日程/媒体后台列表为数组，子表没有 version；写入后父赛事 version 递增。媒体 fileId 输入 ID、后台展开 FileRef。事件发布要求赛季已发布。
- year/quarter 查询依据赛事当地时区；归档赛事仍有详情，不进入列表。首次赛季自动设为当前；切换当前会更新相关赛季 version。
- relatedArticles 的同赛季关联仍待负责人答复：02 的文章模型没有关联字段，当前响应为空占位，不代表该项完成。详见 docs/handoff/backend-questions.md；后续决议将补充契约和验收。

## 2026-11-01 商品与搜索、已批准的文章赛季关联

- Article 后台输入/更新增加可选可空 `seasonId`，后台输出必带 `seasonId: string | null`，后台列表可按 seasonId 筛选；负责人在本会话明确批准。增量迁移 `20261101000400_article_season` 保留原文章为 NULL，新增 `(season_id,status,published_at)` 索引。关联的赛季必须存在且未删除；有文章（含回收站）引用时不能删除赛季。请前端增加可清空的赛季选择，Claude 同步原规格。
- EventDetail.relatedArticles 改为同赛季 NEWS 频道、已发布且 publishedAt 已到、未删除文章，按 publishedAt/id 倒序取 3；没有关联新闻时才返回空数组。
- 商品分类、商品和 SKU 的输入/响应 DTO 及公开展示、库存调整/记录、product 预览已生成到 OpenAPI。商品 images 输入 fileId[]、后台输出 FileRef[]；引用规范化 ID，必须 PUBLIC READY CONTENT_IMAGE。规格维度最多 3、值最多 100，code 大小写不允许重复；已有 SKU 使用的规格和值不能移除。PATCH 的多语言字段按语言合并，specs 数组整体替换；重排按 code 保留翻译来源。
- SKU 由后台 `/products/{productId}/skus` 增删改，必须提供完整有效的规格组合，组合和 skuCode 唯一。初始 stock=0，SKU DTO 不接受 stock 写入。只有 `/product-skus/{id}/stock-adjust` 可调整库存，需 inventory:adjust、delta 和 remark，事务内防负库存并写流水和审计。有流水/订单的 SKU 不能删除，可停用；在售商品必须保留至少一个启用 SKU。父商品 version 随 SKU/库存写入递增，编辑商品前应刷新。
- ProductCard.price 为各启用 SKU 在各币种下的最低价（固定价优先），hasMultiplePrices 反映任一展示币种差异；inStock 为至少一个启用 SKU 有库存。详情含全部 SKU，available 表示 enabled 且 stock>0。商品下架/软删除后公开详情 404。category 查询为分类 slug；无 q 时 sort 支持 newest/price_asc/price_desc/sales，有 q 时按搜索相关度。
- `GET /search` 返回 SearchResult，支持 type 与逗号分隔的文章 category 代码、facets、HTML 转义后的 `<mark>` 高亮。`GET /products?q=` 固定 PRODUCT 并按商品分类过滤。同步和全量重建均使用已安装 Meilisearch 的真实服务；返回结果前再查发布状态，索引异步删除尚未执行也不展示下线内容。缓存随内容修改及索引同步失效。
- 搜索索引生产/开发为 `content_<locale>`，隔离测试为 `test_content_<locale>`。重建先建临时索引再整体交换，失败非零退出，查询不可用为 503 UPSTREAM_UNAVAILABLE 并告警。后台手动重建返回 jobId，业务时区每日 03:00 重建；语言启停的后台 hook 将随配置模块接入，不计作已完成。
- BullMQ 的注册任务现在可收取数据，kick 返回 jobId；其他原有处理器无需参数。`pnpm search:rebuild` 与 OpenAPI 导出一样先编译再运行 JS，避免 ESM SDK 的类型路径被 tsx 当运行模块。Meilisearch 设置遵循[官方 API 文档](https://www.meilisearch.com/docs/reference/api/settings/list-all-settings)，本机版本通过真实服务验证。

## 2026-11-01 汇率管理

- 新增公开 `GET /exchange-rates` 与后台 `GET /fx/current`、`GET /fx/snapshots`、`POST /fx/refresh`（200）、`POST /fx/manual`（201）。后台需 setting:read/write；所有响应由 DTO 生成。manual/refresh 返回原始快照，current 返回展示结构，后台 current 另外含 snapshotId/source/isManual。
- rates 以 CNY 为基准，不带 CNY 自身项。手动录入必须覆盖全部已启用非 CNY 币种，值为正十进制字符串，保留 8 位有效数字；拒绝未知代码、非正值及会令支持的 INT 基准价格换算溢出安全整数范围的值。新启用但无汇率的币种暂不出现在 rates/PriceView.display 中。
- locked=true 选择最新手动快照，refresh 跳过上游但仍记录后台操作审计；未锁定时选择最新快照。上游失败保留原数据，refresh 返回 503 UPSTREAM_UNAVAILABLE。过期按 asOf 和 refreshMinutes×staleAfterCycles 判断，locked 时不标过期。过期告警 10 分钟去重，告警链路失败不会阻断旧汇率返回。
- 公开汇率 Redis TTL 为 600 秒，键含快照 ID/asOf/过期状态，时间跨越过期阈值不会复用“未过期”缓存；登录态不缓存。写入刷新 fx/events/products/articles 标签。
- 快照清理保护最新快照、最新手动快照、订单 rateSnapshotId 与报名 quote.rateSnapshotId；数据库先排除引用再每批最多删除 500 条，避免被引用的最旧批次永久阻塞后面的清理。定时维护入口及配置更新 reschedule hook 随下一模块完成。

## 2026-11-01 FR-6 浏览器文章阅读计数

- 新增公开 `POST /api/v1/articles/{slug}/views`，无请求体，成功（含重复访问）返回204空响应，`Cache-Control: private, no-store`。契约共200路径、275操作。
- `GET /api/v1/articles/{slug}`改为只读；SSR、预取、缓存刷新、预览均不计数。前端在文章实际展示后调用POST，复用现有客户端的Cookie、`X-Requested-With: xmarching-web`、Origin和`X-Device-Id`；不要从服务端取数函数或预览组件调用。调用失败不阻断正文显示，也不反复重试。
- 同一文章30分钟去重：登录态优先账号ID；匿名使用合法的`X-Device-Id`（1～64个字母、数字、点、下划线或连字符）；缺失或非法时按IP。复用前端现有设备ID，不新增指纹采集。继续受全站IP限流和来源校验约束。
- 只有已发布、到达发布时间、未删除文章可计数；其余404。阅读计数不改变内容version/updatedAt，也不触发页面缓存刷新。详情已有viewCount字段保持，官网当前300秒缓存意味着展示数字可能延迟更新；无需为刷新数字破坏正文缓存。
- 无数据库迁移或新依赖。Claude请同步03规格的文章详情计数说明，并重新生成前端API类型后接入；后端完成不代表浏览器已接好。

## 2026-11-01 P2 地址簿与站内通知

- 新增/me/addresses的GET/POST、/me/addresses/{id}的PATCH/DELETE；本人数据隔离，输入AddressInputDto，响应AddressViewDto；默认地址设置互斥，未设置时允许没有默认地址。
- 新增GET /me/notifications、GET /me/notifications/unread-count、POST /me/notifications/read；unreadOnly为boolean，read提交{all:true}或{ids:[...]}，成功204。通知由已启用的INBOX模板按用户语言回落渲染写入。
- 后台POST /notification-templates/{id}/test的to：EMAIL为邮箱、SMS为E.164号码、INBOX为有效用户ID。INBOX现在实际写入站内通知，返回{jobId:null,skipped:false}，不再跳过。
- 共282个操作，无新数据库迁移；下一模块为赛事报名。前端继续使用生成类型。


## 2026-11-01 P2 赛事报名

- 新增12个报名操作，覆盖公开登录用户的报价/提交/详情/修改/取消/个人列表，以及后台的列表/详情/更新/状态流转/统计/导出。响应使用RegistrationQuoteDto、RegistrationViewDto、AdminRegistrationDto、RegistrationStatsDto。
- POST/PUT报名使用UUID v4幂等键；拒绝后可原号重提。后台动作APPROVE/REJECT/CONFIRM_PAYMENT/CANCEL/REFUND，金额均为最小货币单位。
- 负责人确认：未传refund.amountBase的外币退款按paidAmountBase×refund.amount/paidAmount四舍五入到人民币分；全额退款冲回原收入。CNY忽略amountBase并使用原币金额。
- 前台时间线隐藏收退款内部备注，后台statusLogs保留。附件仍为私有FileView，签名下载接口授权不变。后台export返回25列xlsx，lang可选en。


## 2026-11-01 P2 订单、库存与营收

- 新增订单公开6、后台5、营收2个操作，OrderQuoteDto/OrderViewDto/AdminOrderDto/RevenueStatsDto由DTO生成。下单shipping为{addressId}或完整手填地址二选一，expectedSubtotalBase必填；POST带UUID v4幂等键。
- 确认订单需要shippingFeeBase（可0）；收款MARK_PAID、发货SHIP、完成COMPLETE、取消CANCEL、退款REFUND按状态流转。REFUND必须指定restock，外币默认人民币折算与报名一致。
- 营收summary/series按收款与退款各自日期，items按收款日期筛选；币种汇总保留最小货币单位。订单导出21列，营收导出10列；都支持lang=en。
- 报名（含PUT）及订单提交补齐每账号每分钟5次/24小时50次滑动窗口；429返回Retry-After，成功幂等重放不重复占额度。


## 2026-11-01 P2 留言与邮件订阅

- 新增12个操作，响应MessageViewDto/AdminMessageDto、NewsletterPendingDto/ActiveDto/UnsubscribedDto、SubscriberDto；站内通知列表新增可选lang，与其他个人列表兼容。
- 留言POST需要幂等键；关联ORDER/REGISTRATION的relatedId是内部ID并验证本人归属。后台关闭后回复返回INVALID_STATE_TRANSITION。
- newsletter订阅/确认/退订为POST 200；24小时一次性确认链接，退订永久令牌仅通过邮件提供；后台接口不导出任何令牌字段。新增确认、退订页面路径见backend-P2-progress.md，前端待接入。
- newsletter_subscribers.email使用utf8mb4_bin精确匹配，输入NFC及小写规范化；增量迁移不改变字段长度或API字段。

## 2026-11-01 投票待复核计数口径确认

- 负责人确认flaggedCount/totalFlagged表示当前FLAGGED票数，不累计已处理异常票。FLAGGED→INVALIDATED或VALID均减一；恢复VALID时增加voteCount，INVALIDATED→VALID不再次减flaggedCount；重复操作不重复计数，每日额度不返还。
- API字段和类型不变，DTO/OpenAPI新增含义说明。第11次增量迁移仅按vote_records当前状态重算候选flagged_count，不改原票状态、有效票或每日额度。部署须先停旧API和worker，再迁移并启动新版本；不应直接回滚到旧计数逻辑。
- Claude请同步02/04相关说明，前端候选/统计中的该数字可标为“待复核票数”，与工作台flaggedPending一致。
