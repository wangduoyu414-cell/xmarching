# 前端联调补充

## WP2.4 异步看片会（2026-11-28）

**代码完成、本地流程完成；外部平台实测未完成。** DEV/TEST 45 项迁移，后台“社区与问答”含场次与投稿页；演示场次保留草稿，community 开关仍关，北京未更新，待 Claude 页面联通。

- 老师 `POST clinics/{id}/submissions` 传本团 workId、可选 showId、问题和 anchors；后台接收后，专家 `POST comments` 传 `targetType=WORK`、作品 ID、clinicSessionId、`visibility=TEAM`、anchor/skillTags；教师追问带 parentId。点评复用审核队列，专家 `POST clinic-submissions/{id}/complete` 完成，老师 `POST .../publish` 显式公开或收回。
- 节目页取 `GET clinic-submissions?showId=`，再以 `GET comments?targetType=WORK&targetId=&clinicSessionId=&skillTag=` 分页读取点评层；投稿详情有 reviewCount、skillSummary、canReview/canPublish。`GET .../{id}/play` 返回五分钟 url/expiresAt，按当前范围签发。作品未来发布、赛季撤下、撤销公开、成员移除均会收回对应读取入口。
- AI 初评只走 `GET/POST .../{id}/ai-draft`，当前受邀且认证有效专家可读；MOCK 明示未分析真实视频，需专家另写并提交点评。通用详情和评论不含 AI 草稿，重试也重验专家资格；注销清理问题、锚点和初评。
- 验证：2 项端到端覆盖完整 5 点点评/追问/公开与撤回、当前权限/发布时间/赛季/注销；7 单元与契约检查、服务端类型/lint、后台构建及类型检查通过。浏览器实际编辑并保存场次、投稿列表正常，临时账号已清理；开发热重启期间的 502 在服务恢复后消失。独立定向复核发现并修正公开发布时间与赛季边界，复核后无剩余高置信阻断。证据：`server/.local/full-plan/clinic-{e2e-reviewed,unit-contract-final,typecheck-final,lint-final,admin-build,admin-types-final,seed-ui,ui-cleanup}.log`。

## WP2.1–2.3 社区与治理（2026-11-28）

**代码完成、本地流程完成；外部平台实测未完成。** 后台已有“社区与问答”“审核与治理”。DEV/TEST 迁移累计 44 项，community 开关保持关闭；北京仍为 `54e5ddd`，待 Claude 社区页面接通后备份并更新。

- 分区/帖子/回答/采纳/评论/反应、相似问题、关注流已实现；详情含 `images`、`entityTags`、`moderationCaseId`、`canEdit/canReply/canAccept`，问题详情默认前 20 个回答，完整列表走 `GET posts/{id}/answers`。关注流最后一页 `end=true`。只开社区时，关注列表须带 `targetType=SPACE` 或 `POST`。
- 作者通过 `me/moderation-cases` 与详情查看审核及提交申诉；版主通过 `spaces/{spaceId}/moderation-cases` 查看本区队列并通过/隐藏/上报。版主默认空缺，须在范围角色后台任命当前有效认证的成年教师/专家，不能审核本人内容或全站封禁。
- 审核图片、申诉材料返回 60 秒私有签名地址；客户端不应缓存。问答数已接社区概览，只计当前赛季公开且采纳仍有效的问题。发布会保存身份快照；未成年人昵称遮蔽，私有范围角色不外泄。
- 信任等级、贡献及学时已接；周报审核后写站内通知。内容安全和服务号适配默认 MOCK，不能据此声称平台实测通过。默认数值及成绩时间假设见 backend-questions。

验证：`pnpm --dir server test:e2e --runTestsByPath test/community-e2e.spec.ts test/community-overview-e2e.spec.ts` **6/6 通过**；社区单元与计划契约 **10/10 通过**；OpenAPI 导出、类型生成、ESLint、后台构建通过。浏览器完成原文/机器结论查看、审核通过、列表变为已处理且操作消失，零控制台错误；数据库复核已保存，临时账号与内容已清理。演示重复执行不改已有记录及开关。独立只读权限复核未发现阻断，仅覆盖社区访问/治理/注销，不代表外部平台验收。

证据集中于 `server/.local/full-plan/community-{e2e-final,governance-final,unit-contract,openapi-final,types,lint-final,admin-build,ui-cleanup,seed-final}.log`。最后补齐注销后的后台身份占位与摘要取消关注过滤，社区 4 项再次通过，概览 2 项证据仍有效。早期编译及测试夹具/请求与契约问题已修正；未绕过测试或修改生产规则迎合测试。原 Vite 大包警告保留。

## FR-19 我的作业（2026-11-28）

`GET /me/homework?status=OPEN` 已实现，含截止时间、所属乐团名称和自己的提交状态；教师列表、评分、按拍点评及私有媒体读取同步可用，见 [作业交付](backend-homework-report.md)。乐团/声部代码与本地流程完成；学习营关联随下一模块接通，微信真机未实测。

## FR-21 本机演示入口（2026-11-28）

代码完成、本机流程完成；外部平台未实测，北京未改。已在本机开发库执行：

```sh
NODE_ENV=development pnpm --dir server exec tsx scripts/dev-learning-preview.ts
```

该显式命令只接受 localhost/127.0.0.1 开发库，启用 identity、schools、learning、graph、claims、yearbook 六个开关，发布既有“关节活动”演示课/时间轴及初始 2026 演示年鉴，复用有效乐团核验码。普通 seed 和新开关默认值不变；不覆盖人工编辑的年鉴，不恢复已撤销核验码。

本机 API：`/api/v1/courses/demo-joint-activities`；课时 `00000000003FA417B704B43250`；`/api/v1/yearbook/2026`；`/api/v1/verify/0000000000E64EFE479E5285`。这份课只含方案片段，供页面联调。

3 项种子边界单元通过，lint 通过；命令重跑内容/版本不变，课程、课时、时间轴、年鉴、核验 5 个真实本机 HTTP 请求均 200，核验 valid=true。证据：`server/.local/full-plan/dev-preview-unit-final.log`、`dev-preview-lint.log`、`dev-preview-verify-final.log`。首轮脚本类型和验收路径错误已修正；未改 HTTP 契约。

## FR-17、18、22（2026-11-28）

代码完成、本地流程完成；北京未部署，视频仅 MOCK，外部平台未实测。

- **FR-17**：`GET /me/team-members?lang=` 使用 `MyTeamMemberDto`，新增 `team: { id, slug, name }`；乐团已删除时为 null，成员历史仍保留。
- **FR-18**：`LearnLessonDto` 新增 `course: { slug, title }`、本地化 summary 和 tips/mistakes 字符串数组；未获课程访问权限时要领和错误数组为空。课程工坊“课时配置与要领”可编辑这三项，逗号保留在条目内。迁移 34 给旧课时回填空数组；演示种子补充示例。
- **FR-22**：人物、节目、机构公开 GET 改用 `*PublicDto`；文字按 lang 解析，含 locale/isFallback，图片为 avatar/cover/logo `ImageDto | null`。机构只返回两档 claimStatus 和 foundingPartner 布尔值，不公开结算、会员、合作条款或内部关联。后台 DTO 保留。
- 节目详情一次返回 team、season、credits（subject 含类型/id/slug/name）、music、works（含签名播放）、results；人物详情 items 含角色、对象 slug、年份和已有有效的署名核验码。无已发核验码的履历不伪造核验。草稿赛季、隐藏作品/成绩、未成年与未公开人物均过滤，公开响应 no-store。
- 路由数量不变；OpenAPI 790 路径、1031 操作、1452 schema，类型已重新生成。前端请使用新公开 DTO；`/people/{id}` 也接受 slug，节目暂以 id 作稳定路径。

证据在 `server/.local/full-plan/`：`test:e2e --runTestsByPath test/ecosystem-graph-e2e.spec.ts test/curriculum-e2e.spec.ts test/disclosures-e2e.spec.ts` 13 通过（frontend-views-e2e.log）；补齐实际视频/成绩/核验及草稿赛季用例后，档案 6 项再次通过（frontend-views-graph-final.log）。契约 6 通过；编译、变更 lint、api-types typecheck、admin build/样式通过（frontend-views-* 日志）。后台实际保存并重新读取简介、完整要领和错误，0 控制台错误；临时账号已删除、开关仍全关（frontend-views-browser.txt、frontend-views-ui-cleanup.log）。独立静态复核指出草稿赛季遗漏，已修正并通过上述回归；不等于发布门禁。

FR-19 见上；FR-20 已联合部署，见文末；FR-21 见上。FR-24 见下方首页配置。

## FR-13–16

2026-11-28。代码完成、本地流程完成；北京未修改，外部平台不涉及。

- FR-13：津宝新建种子为协办，主办方填津宝音乐嘉年华组委会；只修复原演示图片且仍为默认空主办方的旧演示记录。北京记录由运营后台修改。
- FR-14：8 个虚构区域理事标明“演示”，覆盖浙江、江苏、广东、四川、山东，保留稳定 ID。旧演示仅在 version=0 且原姓名/国籍/职务未改时转换；人工编辑不覆盖。
- FR-15：新增 `demo-online-training`，在线开放、逐人登记、每单 5 人、50 名额、首次生成起 14 天报名截止；入门 MOCK 课程见课程交付。重跑不移动截止日。
- FR-16：9 个报名请求字段和额外发现的 2 个年鉴请求字段明确为可空 string；OpenAPI/api-types 已同步，前端可移除对应对象类型断言。契约测试遍历全部请求 schema，禁止无定义的裸 object。

证据在 `server/.local/full-plan/`：`pnpm --dir server test --runTestsByPath test/plan-contract.spec.ts` 6 通过（frontend-requests-contract-final.log）；demo 边界 2 通过；`pnpm --dir server test:e2e --runTestsByPath test/demo-e2e.spec.ts -t 'seeds source-based'` 1 通过、2 个无关用例排除（frontend-requests-demo-e2e-final.log），含公开接口、种子重跑和人工省份保留。构建/导出、ESLint/Prettier、api-types 生成/typecheck 通过；开发库 seed 已执行（frontend-requests-dev-seed.log）。

第一次端到端遇到旧测试将所有演示用户总数固定为 3；改为核对该用例的 3 个明确账号及 3 个队伍，保留原断言目标并兼容新增模块演示。既有前端重验证任务在测试环境失败，未计为页面联调。

## 学习营接续（2026-11-28）

FR-19 的 CAMP 已接通：我的作业可按 campId 查询，营负责人使用原教师作业/点评接口；报名、营名单、挑战接口与 DTO 见 [学习营交付](backend-camps-report.md)。本机已 seed 学习营、挑战、营内作业，保留六项联调开关；未动官网/学堂代码。

## WP1.11 客服链接（2026-11-28）

代码完成、本地流程完成；外部平台实测待企业微信账号，北京待联合更新。`GET /customer-services?scene=SHOP|TRAINING|COURSE|ORG|EVENT&targetId=<id>&lang=zh-CN` 返回 `contactUrl`（无配置为 null）和 `softPromptAllowed`；已下架或未公开目标返回 404。商品、活动、赛事详情内客服同时携带对象编号。原电话、二维码和通用客服回退保留。

后台“设置→客服”增加链接与来源模板；演示记录保持禁用。前端使用服务端完整链接，不自行拼编码；商城提示仅在 `softPromptAllowed` 为 true 时按浏览器显示一次。

迁移 39 已在 DEV/TEST 应用；catalog-e2e 8 通过、customer-service-links 单元 2 通过；OpenAPI/类型生成、typecheck、ESLint、后台构建通过（仍有原大包警告）。后台保存后重读模板正确、演示仍禁用、控制台零错误。日志：`server/.local/full-plan/customer-service-{e2e,unit,export,types,typecheck,lint,admin-build,ui-cleanup}.log` 与 `customer-service-browser.txt`；初次页面登录遇到 Prisma 生成期间开发进程停机，重启 watcher 后正常，临时账号已清理。

## FR-25、26、28 与作业重交（2026-11-28）

代码完成、本地流程完成；外部平台实测未完成（iPhone/微信真机、真实点播），北京待更新。

- 管理学校归属加 displayName，乐团成员加 nickname/sectionName，me/scopes 加 name。未成年人及年龄未知昵称为首字加 **。学校归属、团员和打卡墙使用专用查询 DTO。
- 印章返回 art（ImageDto/null）；作业、请假 teamName 与公开说明 statement 按 lang 返回字符串。作业带 lesson（id/title/courseSlug 或 null）；前端移除原多语言对象读取。乐团出勤榜按日期/语言缓存 180 秒，分页共用，开关和乐团公开状态每次复核。
- 上传支持 MOV、M4A、AAC；迁移 40 给已有作业/语音点评配置追加对应格式，不改尺寸/存储桶，部署北京时同步生效。文件头校验和本地对象存储上传完成。
- 教师/后台 POST homework-submissions/{id}/return，body 为 version/reason。仅首次提交可退回；学生在 OPEN 且截止前沿原 submissions 接口重交一次。响应新增 attempt、previousSubmissionId、returnReason；旧文件、评分、点评保留在旧提交 ID 下，按原留存期清理。我的作业指向最新提交；后台提供“退回重交”。迁移 41 保留旧行并添加次数唯一键。产生重交后不能直接回切不识别次数的旧 API。

验证：26 项相关端到端中首轮 25 通过；旧清理断言误含新建未过期文件，修正为指定到期文件并确认其他文件保留后，作业 6 项通过；其余 20 项无需重跑。2 单元、6 契约、类型与后台构建通过；后台实际退回后显示“已退回”且不再提供重复退回/评分，零控制台错误。临时账号和作业已清理。证据：server/.local/full-plan/learning-fixes-{e2e,homework-final,unit,contract,export,types,typecheck,admin-build,lint,ui-cleanup}.log，learning-fixes-browser.txt。

## FR-23、27 社区概览与本机档案（2026-11-28）

代码完成、本地流程完成；北京未更新，视频仅 MOCK，外部平台实测未完成。

- `GET /community/overview?lang=` 返回当前赛季阶段、按赛事当地日期显示的开赛/报名截止、真实计数和年鉴发布状态。活跃乐团复用 north_star_teams 最新快照，附 activeTeamsAsOf；节目只计当前公开乐团下的公开节目，新机构计本季认领通过且当前公开的机构。所属开关关闭或没有指标快照时为 null。answeredQuestions 暂为 null，步骤 7 接真实问答后补齐。
- FR-21 的显式开发命令现增加 organizations，共七项开关；仅发布未经编辑的初始档案。节目 `/shows/0000000000744C53ADA04A7C82` 含已确认署名、曲目、四秒 MOCK 作品和成绩；成年人物 `/people/demo-graph-arranger`、机构 `/orgs/demo-graph-studio` 均可公开读取。普通 seed 默认值不变，撤回/人工编辑记录不重新发布。
- 验证：2 项概览 HTTP 端到端、9 项既有种子/契约单元通过；OpenAPI 导出、类型生成/typecheck、ESLint 通过。开发命令重跑记录与版本不变，3 个档案 HTTP 均 200，节目四类关联均非空。证据：`server/.local/full-plan/overview-{e2e,unit-contract,export,types,typecheck,lint}.log`、`graph-preview-verify.log`。

## FR-24 首页主图（2026-11-28）

代码完成、本地流程完成；官网待 Claude 接 `GET /home` 的 hero，北京待部署，外部平台实测不涉及。hero 为 null 时沿用官网内置插画；非 null 含 image、width/height、performers、lenses（all/drums/brass/guard）与按 lang 解析的 caption。所有坐标采用原图像素，scale 为 1–8；不使用缩略图像素。

后台“设置→首页主图”复用现有图片上传与站点设置接口，提供标点、拖动/键盘微调、声部、四镜头中心和准星、实时预览、撤销移除与版本冲突保护。更换图片清空原标点并重置镜头；恢复内置插画须保存。迁移 42 默认 imageFileId=null，不覆盖已有配置。临时演示验收后恢复默认。

验证：settings/aggregates 12 项端到端、7 项单元/契约通过，含私有图片拒绝、越界/尺寸校验、版本冲突和取消配置即时生效。导出、类型生成/typecheck、lint、后台构建/样式检查通过；初次后台构建的 React ref 类型错误已修正，既有 Vite 大包警告保留。浏览器完成新增点、方向键、拖动、放大与保存重读，控制台零错误；临时账号已清理。证据：`server/.local/full-plan/hero-{e2e,unit-contract,export,types,typecheck,lint,admin-build-final,style,ui-cleanup}.log`、`hero-browser.txt`。

## FR-20 北京联合更新（2026-11-28）

代码完成、本地流程完成；北京四应用已部署 `54e5ddd`，覆盖上文已提交后端改动。`/learn` 与 `/learn/` 接学堂，`/learning` 接官网；迁移累计 43 项，上传网关 210 MiB。19 项开关保持关闭、未 seed；本机七项演示开关不影响北京。官网首页主图尚待 Claude 接 hero，新增业务前台逐项联调状态以上文和 tracker 为准。

数据库备份经隔离恢复及升级验证，原数据保留。38 项 HTTPS/登录检查通过，浏览器学堂/课程空状态、官网介绍、后台登录表单通过；临时库、账号和隧道已清理。外部平台实测未完成。发布与恢复限制见 [验收站维护](../../deploy/beijing-acceptance/README.md)，证据 `server/.local/full-plan/beijing-54-{probe-migrate,cutover,http,finalize,cleanup}.log`、`beijing-54-browser.txt`。registry 停止后自动删除，随后显式删除收到“已在删除”；已核对容器消失及端口关闭。

## WP2.5 装备库与装备墙（2026-11-28）

**代码完成、本地流程完成；外部平台实测未完成（真实对象存储），北京未更新。** `GET /gear`、`/gear/rankings`、`/gear/{slug}`、`/gear/{id}/teams`、`/teams/{id}/gear` 和 `/orgs/{id}/gear` 已接真实数据；排名按不同公开乐团的 IN_USE 记录计数，同团多声部只算一次。旧 slug 合并后 308 到目标型号。机构中心可直接使用 `/orgs/{id}/gear` 的 teamCount 与 organizations（MAKER/SELLER/REPAIRER）；制造品牌的公开利益关系随 `GET /disclosures?targetType=GEAR&targetId=` 返回。

乐团管理员使用 `POST /teams/{id}/gear` 与 `PATCH/DELETE /team-gear/{id}`；机构 OWNER/ADMIN 可管理自身 SELLER/REPAIRER 关联。当前权限每次复核；公开墙省略 dealId。后台“装备库与装备墙”维护型号、分类、关联与墙记录；合并只收真实 ID，同类同品牌，保留目标资料并原子迁移关联。model3d 返回 id/url；文件先走管理员上传 GEAR_MODEL_3D（20 MiB、自包含 GLB 2），imageFileIds 走 CONTENT_IMAGE。迁移 46 已应用 DEV/TEST，演示草稿重跑不覆盖人工记录/开关。gear、community 均保持关，DEV 七项原联调开关保留。

验证：装备 2 项端到端通过（含真实本机 MinIO 上传、版本冲突、私有成交号、分类隐藏和别名自合并拒绝）；既有图谱补录/分享/披露 3 套共 10 项通过；装备单元与契约 8 项通过；后端类型/ESLint、后台构建、api-types 检查通过（原 Vite 大包警告保留）。浏览器编辑分类成功且持久化，console errors=[]，临时账号/数据已清理。定向独立静态复核修正自合并风险，最终范围内无确定阻断；不代表部署验收。日志为 `server/.local/full-plan/gear-{e2e-accepted,unit-contract,lint-final,typecheck-final,admin-build-final,types-check,seed-ui,ui-cleanup}.log` 和 gear-browser.txt。首轮 12 项端到端中 11 通过、1 因测试误读数组响应失败；后续 GLB 样本及返回字段断言修正后，两项装备测试完整通过，原失败日志保留，未改变生产行为迎合断言。

## WP2.7 会员与 WP2.8 机构中心接口（2026-11-28）

**代码完成、本地流程完成；外部平台实测未完成，北京未更新。** DEV/TEST 迁移累计 47 项，套餐、优惠、订阅、发票、产品五表；后台“机构会员与产品”可配置、确认线下到账/退款、核对在线付款和处理发票。演示套餐与优惠均禁用，重跑稳定且不改开关。19 项新增操作、25 项草案转实现，计划操作共 685（555 实现、22 沿用、108 草案），OpenAPI/api-types 已同步。

前端用 `GET /org-plans?orgId=` 获取当前机构报价，`POST /org-center/{orgId}/subscriptions` 带 expectedAmount；免费立即开通，付费保存价格/权益快照。`/org-subscriptions/{id}/pay` 改用共用 PayDto（method、returnUrl）和 PaymentViewDto；支付开关与当前管理资格均检查。另有订阅详情、payment、payment/close、cancel。发票申请沿用原路径，机构发票列表在 `/org-center/{orgId}/invoice-requests`，fileUrl 为 5 分钟私密签名。公开 orgs 增 membershipStatus，不含金额或套餐档次。

机构中心、产品/成员/统计接口已实现。用户产品图片用途 ORG_PRODUCT_IMAGE，后台 CONTENT_IMAGE 或 ORG_PRODUCT_IMAGE；发票仅管理员 ORG_INVOICE 私密 PDF。公开产品在 `/orgs/{orgId}/products` 及 `/{id}`，可关联装备型号。套餐约束产品、成员与品牌帖；到期保留已有公开内容。WP2.8 的报价沟通与需求统计仍随 WP2.6 接入，前台归 Claude。

验证：机构 2 项端到端、学习付费 7 项回归、价格/月末与契约 8 项通过；品牌额度接入后定向开通/额度/到期用例通过。浏览器套餐编辑持久化、console errors=[]；本机 MinIO 私密 PDF 上传/下载通过。后端类型/ESLint、后台构建/类型、api-types 检查通过（既有 Vite 大包提示保留）。定向独立静态复核发现免费累积年限，已修正且回归覆盖。证据在 `server/.local/full-plan/org-*`：e2e-regression、brand-expiry、unit-contract、admin-build、types-check、seed-ui、ui-cleanup；图谱旧隐私断言随新增公开状态更新后单项复测，见 graph-targeted-final。

保留的失败记录：初次测试编译暴露继承 DTO 重复字段，已删除重复声明；跨北京时间日期统计漏计已修复；首次组合命令误写图谱文件名导致该套未运行，另外两套 9 项通过；图谱原套 5 通过、1 旧字段断言失败，单项执行又暴露依赖前序开关设置，已使该用例自行准备机构开关。真实支付商户、对象存储和服务号待账号；站内提醒及 MOCK 付款不能视为外部验收。

## WP2.6 / WP3.4 需求对接与评价（2026-11-28）

**代码完成、本地流程完成；外部平台未实测，北京未更新。** 迁移 48 新增模板、需求、报价、成交、评价；管理后台“需求对接与评价”含模板、需求/比价、交付与评价入口。3 类演示模板默认停用，重复执行不改人工数据和开关。计划操作 721 项（618 实现、22 沿用、81 草案），OpenAPI/api-types 已同步。

- `GET /rfq-templates`、`GET /requests/{id}/quotes` 从草案数组改为分页。我的需求用 `/requests`，机构收件箱 `/org-center/{orgId}/requests`，认证个人用 `/requests?providerType=PERSON&providerId=`；供应方收件箱禁止买方身份筛选。详情返回 `templateFields` 与 `requiredAttachments` 快照；匿名的 buyerId/createdBy 可缺省。
- 报价支持我的/机构报价列表、详情、修改、withdraw、shortlist。沟通沿用 comments（targetType=QUOTE、visibility=PARTIES），community 关而 matching 开时仍可使用。私密附件用途 MATCHING_ATTACHMENT（PDF/图片，20 MiB）；必须走需求/报价/成交 `/{id}/files/{fileId}` 获取 5 分钟链接，当前权限每次复核。
- 发布、撤回、确认要求 version；关闭/取消另需 reason。MATCH_ONLY 成交交付后双方各确认一次，完成后 nextSteps 提示署名、装备墙和评价；PLATFORM_PAY 随步骤 10。比价 `GET /requests/{id}/comparison?format=xlsx|pdf` 直接返回文件，金额转币种主单位并标北京时间。
- 公开评价 `/reviews?providerType=ORG&providerId=`；双方私密查看 `/deals/{id}/reviews`，机构回复原路径。评价与回复审核通过后公开，争议用 reports（REVIEW/REVIEW_REPLY）；本人审核记录/申诉在任一相关模块开启时可使用。机构中心统计已接入需求、报价、成交、responseRate、averageResponseHours。

验证：2 项对接端到端（同单 3 报价、匿名旁路、私有附件/撤权、双确认、个人提供方、评价、额度/过期/取消）和 4 项社区回归通过；2 单元与 6 契约通过。后台模板浏览器保存持久化、console errors=[]、临时数据清理；中文 PDF 检视、演示重跑、后端 ESLint/类型、后台构建/类型、api-types 通过。静态定向复核发现的两项匿名泄漏已修正并纳入主流程，不作为发布门禁。首次执行中的编译/测试准备、品类策略与 DTO 空字段问题均已修正，失败日志保留。证据为 `server/.local/full-plan/matching-{final-e2e,unit-contract,final-lint,admin-build-third,admin-types-final,api-types,ui-fixture,ui-cleanup}.log` 及 matching-comparison.pdf。内容安全/存储只做本机和 MOCK；等待 Claude 页面联通后再按备份流程联合更新验收站。

## 机会与投递接法（WP3.2）

- `GET /opportunities` 为可见公开列表；`/me/opportunities`、`/org-center/{id}/opportunities` 为当前管理范围。POST/PATCH 后待审核，关闭用 `/opportunities/{id}/close`（version、reason）。`commercial` 直接用于商业标识。
- 投递前用 `/me/application-resume` 预览快照。未成年人通过 `/me/guardian-requests` 创建 kind=OPPORTUNITY、targetId、targetVersion、guardianUserId 的请求；批准后以 guardianConsentId 投递。附件用 OPPORTUNITY_ATTACHMENT，下载走 `/applications/{id}/files/{fileId}`。
- `/me/applications` 是本人记录，发布方从 `/opportunities/{id}/applications` 读取；PATCH `/applications/{id}` 支持 VIEW/SHORTLIST/ACCEPT/DECLINE/WITHDRAW（version）。共用评论 targetType=APPLICATION、visibility=PARTIES，适用当前家长同意和成人回复规则。
- 录用后 POST `/applications/{id}/resume`（version、visibility=PRIVATE/TEAM/PUBLIC）才计入履历；公开成人档案只展示已确认且本人选为 PUBLIC 的机会项。未成年人禁止 PUBLIC。

## FR-30 品类与语言参数

`GET /disclosures`、`GET /org-categories` 可直接带 `lang`；后者的公开 DTO 为 OrgCategoryPublicDto，name 是字符串，附 locale/isFallback。后台品类 name 为语言键对象，缺译遵循站点回退链（例如 ja → en → zh-CN）。
