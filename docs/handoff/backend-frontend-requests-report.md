# 后端接口联调约定

本文件合并旧模块报告，只保留接入约定；完成状态和日志见 [总进度表](build-tracker.md)，默认值见 [业务假设](backend-questions.md)，发布限制见 [验收站维护](../../deploy/beijing-acceptance/README.md)。旧执行过程由 Git 历史保留。

## 当前部署与后续接入（2026-11-29）

- 北京 API 为 `fba74e7`，官网/学堂/后台为联合候选 `74b07b1`，已含作业重交及节目/人物/机构页面。69 迁移，无 seed，19 开关全关；旧节内“北京未更新”仅描述当时状态，当前以 [总进度表](build-tracker.md) 为准。
- 后端/后台本地工作和 FR-20–30 已完成。待前台接入的模块仍以进度表 Claude 列为准；特别是社区首页、首页后台主图、教师/机构工作台及后续社区、直播、创作页面。公开机构页在 organizations 关闭时返回 404 属预期；节目和人物的详情页已存在，`/shows`、`/people` 列表页尚未落地。
- 外部服务仍 MOCK；真实账号、微信真机、真实内容和学校名单到位后才能完成相应验收。每次后续北京更新仍先备份，正式生产另行决定。

## WP4.2 高峰与降级接入

- 海报成功响应不变。503 且 reason=POSTER_BUSY 时显示稍后重试，遵守 Retry-After:5，不立即循环重发；同一请求可复用幂等键。进程内排队不跨重启持久化。
- 搜索 503 且 reason=SEARCH_UNAVAILABLE 时展示暂不可用和 details.fallbackPaths 的首页入口，遵守 Retry-After:30，不伪装空结果。CDN/OFF 直播降级继续使用赛事播出设置。
- 本地负载只测 200 个独立客户端地址的 API 突发，未含前台渲染或真实媒体；同一出口每 IP 每分钟 300 次限流仍生效。官网/学堂降级提示与峰值联合验收归 Claude，本次不改前台。

## WP5.1 / WP3.12 知识卡、专题与清单

- `GET cards/{slug}` 只返回已发布、当前专家核对有效且来源公开的卡片。`GET me/card-reviews`、`GET card-reviews/{id}`、`POST card-reviews/{id}/decide` 提供受邀专家手机核对，决定带 version/decision；编辑与核对使用版本冲突保护，后台单独发布。
- 后台 cards/topics CRUD、publish/unpublish 已实现，DELETE 带 version 表示撤下；`cards/draft` 从 sourcePostIds 生成 MOCK 草稿，`cards/{id}/assign` 分派 reviewerUserId，候选来自 card-reviewers。后台编辑/复核提醒已接；赛季清单的 cardIds 现可保存当前有效知识卡。
- `GET topics/{slug}` 按 publishAt 展示有效引用；kind=PRESEASON 关联 eventId，默认前 42 天显示。items 新增 LIVE/CAMP，可组合课程、直播和学习营；只返回可公开发现的资源编号，进入资源后仍检查原有权限。新功能默认关，等待前台联合验收。

## WP3.10 创作者市场

- 工作室先 `GET/POST studio/creators` 建立本人 PERSON 或当前管理 ORG 的档案；`studio/items` 创建/修改后为 DRAFT，`POST studio/items/{id}/submit` 带 version 送审。上传使用 MARKET_ASSET（私有 PDF/GLB），公开商品 fileIds 始终为空；免费公开课程时间轴可作预览。
- `POST market/items/{id}/purchase` 必填 itemVersion、expectedAmount、teamId、seasonId；未成年人先请求 `/consent`，监护人从 `me/market-consents` 查看并 `/market-consents/{id}/decide`，购买携 guardianConsentId。`licenses/{id}/pay`、`/payment`、`/cancel` 沿用支付/版本 DTO，`GET me/licenses` 查本人授权。
- `GET licenses/{id}/download` 返回需本人登录的 `/file` ZIP 链接（不提供公共永久地址）；PDF 为可见买方水印，GLB 含授权元数据。`studio/sales` 是原始成交额，退款净额看 `studio/settlements`；后台 `/ecosystem/market` 支持审核、规则、收款资料、退款和月结。功能默认关；支付与打款仅 MOCK，待前台接通再联合部署。

## 基础与档案接法（合并旧模块报告）

- 共用登录：学堂和官网都调用根路径 `/api/v1/auth/*`；`/me` 成功后设置 `localStorage.xm_signed_in=1`，401 后清除。标记只决定前端是否尝试恢复会话，不授予权限。
- 学校与家长：`POST /me/guardian-invitations` → 对方 `/me/children/bind` → 请求发起人处理 BIND；以 responderUserId 判断谁能同意。种子名录仅北京高中招生资格名单，不等于联盟合作名单。
- 关注、核验与海报：关注沿用目标 type/id；核验仅证明当前公开记录。海报返回短期私有地址，参演履历依据已发布成绩，报名通过不算参演事实。
- 档案公开 DTO 的文字按 lang 返回，图片使用 ImageDto；隐藏、草稿、未成年人和私有履历不进入公开读取。旧实体合并后按 308 跳转。
- 年鉴：`/yearbook/{year}`、`/teams/{id}/annual-reviews/{year}`；个人 `/me/annual-reviews/{year}`，二进制导出在 `/pdf`，私有海报在 `/poster`。
- 利益说明：targetType/targetId 成对传入；只显示当前有效且目标可见的说明。种子 JOINED 仅表示运营跟进，不授予角色或会员；创始合作权益在后台配置并有到期日。
- 课程：`/lessons/{id}`、`/lessons/{id}/timeline`、`/courses/{id}/stages`、`/me/skills`；时间轴每次读取重新鉴权。完成事实以服务端时长为准。
- 打卡与请假：`/check-ins`、`/me/check-ins`、`/check-in-walls`、`/me/stamps`；`/leave-requests` 及 `/{id}/review`；`/teams/{id}/attendance` 和 `/learning/team-rankings`。
- 学习营：`/camps/{id}`、`/me/camps`、`/camps/{id}/enrollments`、`/camp-enrollments/{id}`、`/challenges`；修改带 version，FULL 是 OPEN 的容量推导状态；作业 campId 与 teamId 互斥。
- 行为事件：客户端仅能上报 lesson_started、digest_opened、notification_clicked，必须登录且目标真实有效；不能伪造用户和业务结果。指标纯日期按北京时间，最多 366 天。
- 搜索新增 TEAM/SHOW/PERSON/ORG；档案修改自动排队更新，迁移部署后须重建索引。词表上下位关系不当作同义词。
- 后台范围权限每次按当前账号校验；策略的免打扰 windows 是只读分钟区间，保存仍传 start/end/timezone。
- 历史草稿命令 `server/scripts/history-drafts.ts` 默认只预览，`--apply` 仅本机开发/测试库；未核实人物和机构保持私有草稿。资料导入示例由 `scripts/backfill-example.ts` 生成。

## WP3.7 48 小时内容包

- `GET events/{id}/content-pack?lang=` 返回人工发布的新闻、AI/provider 标识及当前有效素材（照片为 ImageDto）；内容包与素材撤下立即停止读取。后台 `content-packs` 列表及 `events/{id}/content-pack` 的 generate、PUT、publish、unpublish 已实现。
- `GET me/participation-cards`、`GET/PATCH participation-cards/{id}` 供本人领取及设置 PRIVATE/TEAM/PUBLIC，修改带 version；只依据已确认个人署名发卡。可用 resultId 接现有 PARTICIPATION_CARD 分享目标和 PARTICIPATION 模板（乐团成绩卡，不暴露个人信息）。公开履历仅含本人选择 PUBLIC 且当前来源有效的卡片。

## WP3.3 履历与证书

- `GET me/resume?lang=` 返回 displayName、maxVisibility 和带 key/source/visibility/version 的条目；`PATCH me/resume/items/{key}` 传 visibility/version，兼容参演卡与录用的原隐私字段。已有公开成员/署名保持原范围，新增加的成绩、课程、认证、证书默认 PRIVATE；未成年人最多 TEAM。
- `POST me/resume/exports` 传 itemKeys、PDF/POSTER、visibility、可选 lang；PDF 最多 100 项，海报最多 10 项。返回 verifyUrl/downloadPath；带登录与正常请求头获取二进制文件。`GET exports`/`exports/{id}` 查记录，`POST exports/{id}/revoke` 收回核验。现行来源改变后 valid=false，文件下载返回 409，重新导出即可。
- 沿用 `GET verify/{code}`：私密及本团范围只显示“联盟核验”和有效记录数，公开导出须本人公开成年档案及所有所选项 PUBLIC。后台 `resumes/{userId}` 选有效来源，`resume-certificates` 签发/列表，`/{id}/revoke` 撤销；valid 区分当前可核验与历史签发状态。

## WP2.4 异步看片会（2026-11-28）

- 老师 `POST clinics/{id}/submissions` 传本团 workId、可选 showId、问题和 anchors；后台接收后，专家 `POST comments` 传 `targetType=WORK`、作品 ID、clinicSessionId、`visibility=TEAM`、anchor/skillTags；教师追问带 parentId。点评复用审核队列，专家 `POST clinic-submissions/{id}/complete` 完成，老师 `POST .../publish` 显式公开或收回。
- 节目页取 `GET clinic-submissions?showId=`，再以 `GET comments?targetType=WORK&targetId=&clinicSessionId=&skillTag=` 分页读取点评层；投稿详情有 reviewCount、skillSummary、canReview/canPublish。`GET .../{id}/play` 返回五分钟 url/expiresAt，按当前范围签发。作品未来发布、赛季撤下、撤销公开、成员移除均会收回对应读取入口。
- AI 初评只走 `GET/POST .../{id}/ai-draft`，当前受邀且认证有效专家可读；MOCK 明示未分析真实视频，需专家另写并提交点评。通用详情和评论不含 AI 草稿，重试也重验专家资格；注销清理问题、锚点和初评。

## WP2.1–2.3 社区与治理（2026-11-28）

- 分区/帖子/回答/采纳/评论/反应、相似问题、关注流已实现；详情含 `images`、`entityTags`、`moderationCaseId`、`canEdit/canReply/canAccept`，问题详情默认前 20 个回答，完整列表走 `GET posts/{id}/answers`。关注流最后一页 `end=true`。只开社区时，关注列表须带 `targetType=SPACE` 或 `POST`。
- 作者通过 `me/moderation-cases` 与详情查看审核及提交申诉；版主通过 `spaces/{spaceId}/moderation-cases` 查看本区队列并通过/隐藏/上报。版主默认空缺，须在范围角色后台任命当前有效认证的成年教师/专家，不能审核本人内容或全站封禁。
- 审核图片、申诉材料返回 60 秒私有签名地址；客户端不应缓存。问答数已接社区概览，只计当前赛季公开且采纳仍有效的问题。发布会保存身份快照；未成年人昵称遮蔽，私有范围角色不外泄。
- 信任等级、贡献及学时已接；周报审核后写站内通知。内容安全和服务号适配默认 MOCK，不能据此声称平台实测通过。默认数值及成绩时间假设见 backend-questions。

## FR-19 我的作业（2026-11-28）

`GET /me/homework?status=OPEN` 返回截止时间、所属乐团名称和自己的提交状态；教师列表、评分、按拍点评及私有媒体读取同步可用，支持乐团、声部与学习营。

## FR-21 本机演示入口（2026-11-28）

```sh
NODE_ENV=development pnpm --dir server exec tsx scripts/dev-learning-preview.ts
```

显式开发预览命令仅允许本机开发库，启用 identity、schools、learning、graph、claims、yearbook、organizations；普通 seed 不改变开关。

## FR-34 公开 GET 的 lang（2026-11-29）

公开 GET 统一接受 `?lang=`，匿名 GET 均在契约声明；无关参数仍返回 400。现有多语言 DTO 沿用解析与 locale/isFallback；Space.name、Opportunity.title、ClinicSession.title 在当前模型中都是单语字符串，按 FR 要求忽略 lang，没有新增翻译功能。16 项定向读取/非法参数检查及 7 契约通过，见 `fr34-{e2e,contract}.log`。

## FR-33 全模块本机联调（2026-11-29）

`NODE_ENV=development pnpm --dir server exec tsx scripts/dev-ecosystem-preview.ts`：要求已有开发种子、本机数据库与 MinIO/S3、MOCK 点播，含 FR-31 并显式打开本机全部 19 开关。输出可用记录的 ID/slug；approved 老师可读直播、频道、帖子问答、需求报价与赛季清单，creator@demo.example.test（沿用演示密码 DemoPass1234!）可进入创作者中心、查看报价。该账号的专家/实名为本机模拟认证，绝不导入北京。装备、机会、市场作品、知识卡和专题均有可读样例。

只发布版本 1 的未编辑演示草稿，重放保留撤下、撤权、审批和内容编辑；显式重跑会重新打开本机开关。首次 HTTP 检查暴露创作者缺 verifiedEmailKey，已补齐并定向复验登录/工作台；其他 14 个读取已通过，不重复跑全套。证据 `fr33-{http,creator,replay,types,lint}.log`，真实平台实测仍待账号。

## FR-32 团内队形名册（2026-11-29）

`GET teams/{id}/roster` 带现有登录 Cookie 即可；本团当前成员和有效老师可读未公开乐团。访客仅可读已发布乐团的点阵与声部，成年昵称受 `roster.display` 控制，未成年人始终为点；未公开且无权返回 404，graph 关闭仍 403。接口不缓存，退团/毕业/到期/撤权即时生效。DTO 不变，OpenAPI/api-types 已同步；`fr32-e2e.log` 覆盖关键权限与隐私；已随第 1 批 `41490f3` 联合部署，北京 19 个开关全关，发布证据见进度表顶部。

## FR-31 老师端本机联调（2026-11-29）

```sh
NODE_ENV=development pnpm --dir server exec tsx scripts/dev-teacher-preview.ts
```

先有开发演示种子；沿用 FR-21 的本机开关，额外要求 MOCK 点播及本机 MinIO/S3。使用现有 approved 老师与 minor 学员演示账号：老师增加学校/乐团管理权限，乐团有 4 名已确认队员、待批请假、学校归属与入团申请、有效邀请，以及 VIDEO/AUDIO 两份作业；学员录像已提交并可取四秒 MOCK HLS。命令输出各 ID，重复执行保留审批、评分与撤权结果；北京不执行。代码与本地流程完成（`fr31-{http,replay,guards,types,lint}.log`），真实录像仍待微信设备验收。

## FR-17、18、22（2026-11-28）

- **FR-17**：`GET /me/team-members?lang=` 使用 `MyTeamMemberDto`，新增 `team: { id, slug, name }`；乐团已删除时为 null，成员历史仍保留。
- **FR-18**：`LearnLessonDto` 新增 `course: { slug, title }`、本地化 summary 和 tips/mistakes 字符串数组；未获课程访问权限时要领和错误数组为空。课程工坊“课时配置与要领”可编辑这三项，逗号保留在条目内。迁移 34 给旧课时回填空数组；演示种子补充示例。
- **FR-22**：人物、节目、机构公开 GET 改用 `*PublicDto`；文字按 lang 解析，含 locale/isFallback，图片为 avatar/cover/logo `ImageDto | null`。机构只返回两档 claimStatus 和 foundingPartner 布尔值，不公开结算、会员、合作条款或内部关联。后台 DTO 保留。
- 节目详情一次返回 team、season、credits（subject 含类型/id/slug/name）、music、works（含签名播放）、results；人物详情 items 含角色、对象 slug、年份和已有有效的署名核验码。无已发核验码的履历不伪造核验。草稿赛季、隐藏作品/成绩、未成年与未公开人物均过滤，公开响应 no-store。
- 前端请使用新公开 DTO；`/people/{id}` 也接受 slug，节目暂以 id 作稳定路径。

## FR-13–16


- FR-13：津宝新建种子为协办，主办方填津宝音乐嘉年华组委会；只修复原演示图片且仍为默认空主办方的旧演示记录。北京记录由运营后台修改。
- FR-14：8 个虚构区域理事标明“演示”，覆盖浙江、江苏、广东、四川、山东，保留稳定 ID。旧演示仅在 version=0 且原姓名/国籍/职务未改时转换；人工编辑不覆盖。
- FR-15：新增 `demo-online-training`，在线开放、逐人登记、每单 5 人、50 名额、首次生成起 14 天报名截止；入门 MOCK 课程见课程交付。重跑不移动截止日。
- FR-16：9 个报名请求字段和额外发现的 2 个年鉴请求字段明确为可空 string；OpenAPI/api-types 已同步，前端可移除对应对象类型断言。契约测试遍历全部请求 schema，禁止无定义的裸 object。


## 学习营接续（2026-11-28）

FR-19 的 CAMP 已接通：我的作业可按 campId 查询，营负责人使用原教师作业/点评接口。

## WP1.11 客服链接（2026-11-28）

后台“设置→客服”增加链接与来源模板；演示记录保持禁用。前端使用服务端完整链接，不自行拼编码；商城提示仅在 `softPromptAllowed` 为 true 时按浏览器显示一次。

迁移 39 已在 DEV/TEST 应用；catalog-e2e 8 通过、customer-service-links 单元 2 通过；OpenAPI/类型生成、typecheck、ESLint、后台构建通过（仍有原大包警告）。后台保存后重读模板正确、演示仍禁用、控制台零错误。日志：`server/.local/full-plan/customer-service-{e2e,unit,export,types,typecheck,lint,admin-build,ui-cleanup}.log` 与 `customer-service-browser.txt`；初次页面登录遇到 Prisma 生成期间开发进程停机，重启 watcher 后正常，临时账号已清理。

## FR-25、26、28 与作业重交（2026-11-28）

- 管理学校归属加 displayName，乐团成员加 nickname/sectionName，me/scopes 加 name。未成年人及年龄未知昵称为首字加 **。学校归属、团员和打卡墙使用专用查询 DTO。
- 印章返回 art（ImageDto/null）；作业、请假 teamName 与公开说明 statement 按 lang 返回字符串。作业带 lesson（id/title/courseSlug 或 null）；前端移除原多语言对象读取。乐团出勤榜按日期/语言缓存 180 秒，分页共用，开关和乐团公开状态每次复核。
- 上传支持 MOV、M4A、AAC；迁移 40 给已有作业/语音点评配置追加对应格式，不改尺寸/存储桶，部署北京时同步生效。文件头校验和本地对象存储上传完成。
- 教师/后台 POST homework-submissions/{id}/return，body 为 version/reason。仅首次提交可退回；学生在 OPEN 且截止前沿原 submissions 接口重交一次。响应新增 attempt、previousSubmissionId、returnReason；旧文件、评分、点评保留在旧提交 ID 下，按原留存期清理。我的作业指向最新提交；后台提供“退回重交”。迁移 41 保留旧行并添加次数唯一键。产生重交后不能直接回切不识别次数的旧 API。

## FR-23、27 社区概览与本机档案（2026-11-28）

- `GET /community/overview?lang=` 返回当前赛季阶段、按赛事当地日期显示的开赛/报名截止、真实计数和年鉴发布状态。活跃乐团复用 north_star_teams 最新快照，附 activeTeamsAsOf；节目只计当前公开乐团下的公开节目，新机构计本季认领通过且当前公开的机构。所属开关关闭或没有指标快照时为 null。answeredQuestions 暂为 null，步骤 7 接真实问答后补齐。
- FR-21 的显式开发命令现增加 organizations，共七项开关；仅发布未经编辑的初始档案。节目 `/shows/0000000000744C53ADA04A7C82` 含已确认署名、曲目、四秒 MOCK 作品和成绩；成年人物 `/people/demo-graph-arranger`、机构 `/orgs/demo-graph-studio` 均可公开读取。普通 seed 默认值不变，撤回/人工编辑记录不重新发布。

## FR-24 首页主图（2026-11-28）

后台“设置→首页主图”复用现有图片上传与站点设置接口，提供标点、拖动/键盘微调、声部、四镜头中心和准星、实时预览、撤销移除与版本冲突保护。更换图片清空原标点并重置镜头；恢复内置插画须保存。迁移 42 默认 imageFileId=null，不覆盖已有配置。临时演示验收后恢复默认。

## WP2.5 装备库与装备墙（2026-11-28）

公开 `/gear`、`/gear/rankings`、`/gear/{slug}`、`/gear/{id}/teams`、`/teams/{id}/gear`、`/orgs/{id}/gear`；排名按公开乐团去重，合并的旧 slug 返回 308。

乐团管理员使用 `POST /teams/{id}/gear` 与 `PATCH/DELETE /team-gear/{id}`；机构 OWNER/ADMIN 可管理自身 SELLER/REPAIRER 关联。当前权限每次复核；公开墙省略 dealId。后台“装备库与装备墙”维护型号、分类、关联与墙记录；合并只收真实 ID，同类同品牌，保留目标资料并原子迁移关联。model3d 返回 id/url；文件先走管理员上传 GEAR_MODEL_3D（20 MiB、自包含 GLB 2），imageFileIds 走 CONTENT_IMAGE。

## WP2.7 会员与 WP2.8 机构中心接口（2026-11-28）

前端用 `GET /org-plans?orgId=` 获取当前机构报价，`POST /org-center/{orgId}/subscriptions` 带 expectedAmount；免费立即开通，付费保存价格/权益快照。`/org-subscriptions/{id}/pay` 改用共用 PayDto（method、returnUrl）和 PaymentViewDto；支付开关与当前管理资格均检查。另有订阅详情、payment、payment/close、cancel。发票申请沿用原路径，机构发票列表在 `/org-center/{orgId}/invoice-requests`，fileUrl 为 5 分钟私密签名。公开 orgs 增 membershipStatus，不含金额或套餐档次。

机构中心、产品/成员/统计接口已实现。用户产品图片用途 ORG_PRODUCT_IMAGE，后台 CONTENT_IMAGE 或 ORG_PRODUCT_IMAGE；发票仅管理员 ORG_INVOICE 私密 PDF。公开产品在 `/orgs/{orgId}/products` 及 `/{id}`，可关联装备型号。套餐约束产品、成员与品牌帖；到期保留已有公开内容。报价沟通与需求统计已接通。

## WP2.6 / WP3.4 需求对接与评价（2026-11-28）

- `GET /rfq-templates`、`GET /requests/{id}/quotes` 从草案数组改为分页。我的需求用 `/requests`，机构收件箱 `/org-center/{orgId}/requests`，认证个人用 `/requests?providerType=PERSON&providerId=`；供应方收件箱禁止买方身份筛选。详情返回 `templateFields` 与 `requiredAttachments` 快照；匿名的 buyerId/createdBy 可缺省。
- 报价支持我的/机构报价列表、详情、修改、withdraw、shortlist。沟通沿用 comments（targetType=QUOTE、visibility=PARTIES），community 关而 matching 开时仍可使用。私密附件用途 MATCHING_ATTACHMENT（PDF/图片，20 MiB）；必须走需求/报价/成交 `/{id}/files/{fileId}` 获取 5 分钟链接，当前权限每次复核。
- 发布、撤回、确认要求 version；关闭/取消另需 reason。MATCH_ONLY 成交交付后双方各确认一次，完成后 nextSteps 提示署名、装备墙和评价；PLATFORM_PAY 随步骤 10。比价 `GET /requests/{id}/comparison?format=xlsx|pdf` 直接返回文件，金额转币种主单位并标北京时间。
- 公开评价 `/reviews?providerType=ORG&providerId=`；双方私密查看 `/deals/{id}/reviews`，机构回复原路径。评价与回复审核通过后公开，争议用 reports（REVIEW/REVIEW_REPLY）；本人审核记录/申诉在任一相关模块开启时可使用。机构中心统计已接入需求、报价、成交、responseRate、averageResponseHours。

## 机会与投递接法（WP3.2）

- `GET /opportunities` 为可见公开列表；`/me/opportunities`、`/org-center/{id}/opportunities` 为当前管理范围。POST/PATCH 后待审核，关闭用 `/opportunities/{id}/close`（version、reason）。`commercial` 直接用于商业标识。
- 投递前用 `/me/application-resume` 预览快照。未成年人通过 `/me/guardian-requests` 创建 kind=OPPORTUNITY、targetId、targetVersion、guardianUserId 的请求；批准后以 guardianConsentId 投递。附件用 OPPORTUNITY_ATTACHMENT，下载走 `/applications/{id}/files/{fileId}`。
- `/me/applications` 是本人记录，发布方从 `/opportunities/{id}/applications` 读取；PATCH `/applications/{id}` 支持 VIEW/SHORTLIST/ACCEPT/DECLINE/WITHDRAW（version）。共用评论 targetType=APPLICATION、visibility=PARTIES，适用当前家长同意和成人回复规则。
- 录用后 POST `/applications/{id}/resume`（version、visibility=PRIVATE/TEAM/PUBLIC）才计入履历；公开成人档案只展示已确认且本人选为 PUBLIC 的机会项。未成年人禁止 PUBLIC。

## FR-30 品类与语言参数

`GET /disclosures`、`GET /org-categories` 可直接带 `lang`；后者的公开 DTO 为 OrgCategoryPublicDto，name 是字符串，附 locale/isFallback。后台品类 name 为语言键对象，缺译遵循站点回退链（例如 ja → en → zh-CN）。

## WP3.1 赛季清单

`GET /teams/{id}/checklists` 分页列出，`GET /teams/{id}/checklists/{checklistId}` 返回含依赖、品类、日期快照的 items；POST 同一路径创建（eventId，templateIds 可省略，重复返回原清单）。`PATCH /checklist-items/{id}` 带 version；assigneeUserId=null 取消指派。依赖未完成返回 409/CHECKLIST_DEPENDENCIES_PENDING。发需求单时传 checklistItemId，服务端同时绑定 requestId/eventId；当前知识卡关联留到步骤 12。

## 直播（WP2.9）

- `GET /live` 是登录后的范围日历；课程未开通可看排期，测验/演示/回放标识隐藏，详情/入场返回 403。`POST /live`、`PATCH /live/{id}` 保存排期，观看范围使用 `{scopeType,scopeId}`，主讲/助教分别对应 HOST/ASSISTANT。
- 到排期时间由主讲/助教 `POST /live/{id}/start {version}`；join 获取短期 MOCK/TRTC 凭证，随后每 30 秒 heartbeat，离开调用 leave。check-in 在服务端出勤达标后通过；quizAnswers 改为 `{id,answerIndex}[]`，followAlongCompletion 仅自报。attendance 普通用户只见自己，主讲/助教见全场。
- `POST /live/{id}/mic {action,userId?}` 支持 REQUEST/INVITE/ACCEPT/STOP，本人接受后重新 join 得 GUEST；默认邀请制。messages 发弹幕并读审核状态，主持 PATCH messages/{messageId} 审核；一般观众仅见通过的弹幕及自己的待审内容。
- `PATCH /live/{id}/presentation {kind,resourceId?,positionSeconds,playing,version}` 同步 NONE/LESSON/TIMELINE；读详情取 serverAt 与 version 对时。end 后任务挂接课程回放，沿用 lessons/{id}/play 权限；所有写接口带新的幂等键。后台 `/ecosystem/live` 可排期、取消、看出勤/测验、邀麦及审弹幕。
- live 默认关闭；当前外部适配仅 MOCK，未提供可用的 TRTC 媒体或 CDN 地址，不能据此验收真机音视频。伴学另行交付，证据只放进度表。

## 频道与聊天（WP2.13）

- `GET /im/usersig` 返回标明 MOCK 的短期凭证；`/me/channels` 返回数组，`/im/channels` 分页。频道对应同一个 Space，沿用动态/聊天两面；`POST /im/groups {teamId,name,tier,memberIds}` 可返回 PENDING，老师通过 PATCH `/im/channels/{id} {version,status:ACTIVE}` 批准。后台 `/ecosystem/im` 负责映射、审批、内容审核和保密访问记录。
- POST `/im/conversations {userId}` 返回 ACTIVE/PENDING/BLOCKED；陌生人验证由对方 PATCH `{version,action:ACCEPT}`，任一方可 BLOCK。`POST /im/messages` 只能给 channelId 或 conversationId 之一，先 QUEUED、审核或拦截，任务投递前再算最新策略。GET 同路径分页查询；SENT 才表示适配器已接收，MOCK 不表示真实送达。silent=true 的群消息不要触发离线提醒。
- 附件上传 purpose=IM_MEDIA；通过 `/im/messages/{id}/file` 获取当前权限允许的预览。保密默认无下载/转发、带 watermark，MOCK 只回 simulation，不展示原附件。转发传 forwardFromId，撤回 POST `/im/messages/{id}/recall {version}`。
- `/guardians/{childId}/im-contacts` 仅已批准监护人且配置开启后可读，仅含 userId/displayName/lastMessageAt。所有写操作带新幂等键；401/403、QUEUED/PENDING_REVIEW 和 MOCK 应分别呈现，勿把排队或模拟作为真实送达。

## AI 伴学与引用问答（WP2.10 / WP5.2）

- POST `/companion/messages` 沿用消息 DTO，使用 fetch 读取 SSE；带 CSRF 与 Idempotency-Key，同一请求重试复用键。事件依次 START、DELTA、CITATIONS、可选 HANDOFF、DONE，均标 AI/provider；MOCK 不能标成真实模型。引用使用 authorName/href/sourceVersion 展示来源。
- GET `/companion/usage`、`/companion/sessions`、`/companion/sessions/{id}` 读本人用量与历史；POST `/knowledge/ask` 返回结构化答案，要求登录及 OPEN 策略，COURSE_ONLY 不允许泛知识问答。资料不足、范围外及审核拒答分别展示状态，不能显示为可靠结论。
- POST `/companion/handoff` 由用户确认分享课程会话；GET `/me/companion-handoffs` 与 `/companion/handoffs/{id}` 查任务，老师 POST `/companion/handoffs/{id}/reply` 带 version 回复。后台 `/ecosystem/companion` 只分派给接口列出的当前合格老师。
- GET `/cards/{slug}` 已接公开核对卡片，knowledge 开关仍默认关闭；完整卡片管理与专题随步骤 12。证据见进度表，真实大模型与内容安全未实测。

## 成绩问询（WP3.6）

- `GET /events/{id}/results-discussion?lang=` 给首次公开时间、冷静期提示、投稿规则、问询截止和评分说明；节目页可用 results[].event.id 查询。发布/编辑/回复成绩相关内容均在服务端再算当前规则。
- `POST /events/{id}/inquiries` 提交、`GET /me/inquiries` 查看当前管理乐团问询、`GET /inquiries/{id}` 详情；证据经 `/inquiries/{id}/files/{fileId}` 获取短期私有地址。上传复用 REGISTRATION_ATTACHMENT，也可引用当前报名的赛后文件。写请求带幂等键。
- 后台 `/ecosystem/inquiries` 受理、答复、拒绝、归档及编辑/撤下人工匿名摘要；运营台同时出现到期任务。公开 `/events/{id}/inquiry-summary` 在赛季未结束或关闭公开时返回 published=false，绝不拼接原问询正文。

## 平台收款与分账（WP3.5）

- 报价选定时 mode=PLATFORM_PAY；失败原因会区分策略禁止和账户未就绪。机构通过 GET/POST `/orgs/{id}/payout-account` 查看或申请开户；后台 `/ecosystem/settlements` 负责开通/暂停、分账、争议处理，当前全部 MOCK。
- 买方 POST `/deals/{id}/pay` 后读取 `/deals/{id}/payment`；服务方在 PAID_HELD 后 deliver，买方确认后 CONFIRMED→SETTLED。佣金、净额和分账状态从 `/deals/{id}/settlement` 获取；以回调及当前状态为准，不把跳转当作付款成功。
- 买方 POST `/deals/{id}/dispute {version,reason}`，双方可 GET 同路径；DISPUTED 期间停止自动结算。后台裁定 REFUND 后先 REFUNDING，回调后 REFUNDED；迟到收款走后台 payments/refund。写请求均带幂等键，新开关与北京版本不变；FR-20–30 状态无新增变化。

## 数据看板 v2（WP3.11）

- 登录 GET `/teams/{id}/metrics`、`/schools/{id}/metrics`、`/orgs/{id}/metrics`，仅收可选 year；返回 ScopedMetricReportDto，metrics 为带说明的键值数组、series 为空（即时范围汇总）。失去管理角色或 analytics 关闭返回 403，不缓存先前权限下的结果。
- 后台 metrics 增 retention/governance/operations 日快照和 `/metrics/scopes/{scopeType}/{id}` 即时汇总，沿用重算入口与后台 `/ecosystem/metrics`。赛季边界复用现有配置；涉及未成年人的治理数据只给平台总数。

## 赛期值守与直播入口（WP4.1）

- 官网/学堂 GET `/events/{id}/broadcast?lang=`，不缓存。mode=RTC 时登录后沿用 `/live/{liveSessionId}/join`；provider=MOCK 必须标模拟。mode=CDN 使用 url，播放器失败或旧设备可使用 fallbackUrl；mode=OFF 不播放。通知只展示返回的 notice，不取管理员配置。
- 后台 `/ecosystem/event-operations` 读取/保存播出设置、生成清单并沿用运营台分派与处理；清单覆盖直播、现场支持、安全、成绩、48 小时内容包。原内容包、参演卡、成绩问询和投票入口保持现行接口。
- 值守步骤：活动前由运营填负责人和升级联系人，为五项待办分派具体人员；验证主备地址、合法观看范围和账号后才开播。RTC 故障在同页切 CDN，整体暂停选 OFF 并更新公开提示；恢复前由直播值守确认。赛后关闭播出、处理问询、人工审核内容包并完成待办。实际播出、排班和平台演练待联合验收，不等同本地 MOCK 通过。

## 毕业与校友（WP4.3）

- 老师 GET/POST `/teams/{id}/graduations`，列表 state=CURRENT/ALUMNI/ALL；提交 members[{id,version}]、reason、可选 graduatedAt/lastShowId。POST `/team-members/{id}/graduation/revoke` 带 version/reason。后台同路径及 `/ecosystem/alumni`。
- 本人 GET `/me/alumni`，POST `/me/alumni/{id}/poster` 返回既有 ResumeExportDto（私有下载）；GET/PATCH `/me/alumni/preferences` 用 opportunityDigest/version 自愿订阅，GET `/me/alumni/opportunities` 分页查看。均不缓存，写请求带幂等键。最后一场不足署名整批拒绝；毕业撤销后停止重放原海报。
- 本地 1 条关键端到端、8 规则/契约、后台构建、实际海报及演示幂等通过；首次测试因夹具漏必填字段未执行，修复后通过。测试前台未启，缓存刷新任务失败单列，前台与北京联合验收未完成。

## 设备端跟练与录音结果（WP3.8 / WP3.9）

- GET `/me/assessment-consents` 显示 notice、enabled、guardianRequired/Approved；家长同意沿用 `/guardians/consents` 的 CAMERA/RAW_AUDIO 请求。本人明确同意后 PATCH `/me/assessment-consents {kind,accepted,version}`，随时可撤回。
- POST `/assessments {lessonId,kind,score,metrics,completion?,rawFileId?,consentId?}`；metrics 使用 `{key,value}` 数值字符串，白名单见 backend-questions。响应 source=CLIENT_REPORTED、checkInIds；未达到阈值或无完成度仍可保存练习结果。
- GET `/me/assessments` 查本人，DELETE `/me/assessments/{id}` 删除。策略允许且同意后才上传 purpose=ASSESSMENT_AUDIO；读取 `/me/assessments/{id}/audio` 短期私有地址，不调用通用 files/url。摄像头只在设备处理。后台 `/learning/assessments` 只读结果。
- 1 关键端到端、8 规则/契约、后台构建及演示通过；首轮夹具枚举编译失败和后台 JSX 已修复。不代表微信真机、15fps 或节拍器准确性通过；FR-20–30 无新增状态变化，北京未更新。
