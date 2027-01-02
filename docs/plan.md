# 分批交付与场景回归

[现有功能](current.md) · [功能清单](catalog.md) · [本轮实现与复验](tasks.md) · [发布与外部验收](release.md) · [模块边界](current.md#boundaries)

按照交付方承担开发、测试、部署、监控、修复和后续运维的方式安排。甲方编辑可独立更新核准范围内的图文。谁能批准公开、改变赛制、裁定成绩、授予教学许可、指示退款，按业务授权单独确定。每次只给完成该项工作所需的权限。

| 选择 | 功能数 | 开始条件 | 结束条件 |
|---|---:|---|---|
| [首版标配](#first) | 52 | [P01](#p01) 先建隔离环境，技术、内容、赛事和教学可分工 | 按所选入口验收，公共页面、单场、单团各自批准 |
| [按需启用](#optional) | 38 | 出现对应场景，核对本功能依赖 | 按渠道、学校、场次或商品启用，可独立停用 |
| [迭代补强](#improve) | 14 | 观察到对应问题，有对照样本 | 复测错漏、用时和恢复效果，确认值得保留 |
| [专项交付](#special) | 14 | 确定范围、验收人、成本上限和应急办法 | 真机或真通道验收，保留该项停用和存量处理能力 |

## 按开放入口选回归范围

[本轮改动](tasks.md)按卡号回查。下文按用户场景保留测试入口和停用办法，供联调时查阅。选定入口后按表中顺序联测，跨场景复用同一张卡的结果。未选的分支不排期。

| 要开放的入口 | 必要顺序 | 未通过时保留 |
|---|---|---|
| 甲方编辑和官网 | [P01](#p01) → [P03](#p03) → [P04](#p04) 与 [P05](#p05)。对外另过 [P02](#p02)，后台只发受限编辑身份 | 内部预览与已核准的静态介绍 |
| 单场赛事 | [P05](#p05) 与 [P06](#p06) → [P08](#p08) → [P09](#p09)。仅发榜从 [P05](#p05) 直接接 [P10](#p10)。领队问询加 [P07](#p07) 和 [P08](#p08)，收费加 [O13](#o13)、[O14](#o14)，强制复核加 [S07](#s07) | 咨询、主办方外链、许可内回顾 |
| 单团教学 | [P06](#p06) → [P07](#p07) → [P11](#p11) → [P12](#p12)。[P13](#p13) 的手工排练接 [P07](#p07)，编导仅复用 [O18](#o18) 的创作者入口。真实录制加 [O08](#o08)，公开招生加 [O07](#o07) | 线下示范、手工排练、已获准的单节内容 |
| 社区或合奏 | 发言先过 [O10](#o10) 治理，合奏先验 [S08](#s08) 观看与撤回。试点仅面向核准对象 | 精选只读、正常教学 |
| 交易 | [O13](#o13) 先过存量和账务，再按业务接订单。实际线上扣款须通过 [S01](#s01)，代收与许可分别验 [S02](#s02)、[S03](#s03) | 联系咨询、历史记录和既有售后 |

对[跨业务工作助手](staff-assistance.md)使用两种岗位。选两条记录，修改其中一条原稿，确认仅保存未冲突的项目。再试过期、重复提交、切换账号、撤销编辑权限、批量建稿和重复网址标识。教师先改总评再加载旧建议。云盘以试用者和范围外账号分别验证上传、下载、改名、删除及超额拦截。

## 联调准备

1. **核对现有生产接入。** 学堂服务、健康检查、学堂转发、后台只读例外与刷新路径已有[路由测试](../deploy/routing.test.mjs)。按[运维手册](../deploy/OPERATIONS.md)核运行配置、实际跳转、静态资源、拒绝路径与发布撤稿后的缓存失效。生产、北京和本机分开记录。
2. **保留独立的数据来源。** 页面只传业务编号、版本和目标范围。课程决定作业与点评，排练只读取有权看到的结果。报名负责名额，档案单独批准公开，问询单独核权。交易保存报价快照，账务记录真实资金事件。仅重试可确认失败且可重试的通知，结果不明先核对渠道状态，不能重复提交原业务。
3. **先写反例再接界面。** 按涉及的场景用合成记录固定正常、无权、重复、过期或冲突例。先改领域规则和接口，再同步[契约及类型](../contracts/CHANGELOG.md)，最后更新页面、后台和回退。列出的测试是补测入口，部分场景仍需新增断言和真机操作。运行[项目检查](../README.md#checks)后到[发布单](release.md)登记版本、受众、证据、未通过项和责任人。
4. **按依赖交接。** 每包的前置指共同需要的结果。分支依赖只在启用对应操作时生效。开发可用固定样本提前开始。同包可选项按说明分别启用。关闭新增后保留必要的读取、纠错和售后。疑似越权或错账按[回退步骤](release.md#rollback)暂停对应范围。

### 可复用的隔离样本

使用[独立展示库样本](../deploy/beijing-acceptance/README.md#local-scenarios)覆盖有数据、无记录、权限受限和失败重试。按访客、学员、教师及后台身份复验桌面、竖屏和横屏，在原入口切换方向后核对筛选、选择、表单、抽屉和播放器。汇总每次路由、角色、更新后的状态、异常与复查结果。单独复验以下操作。

- 同人数换人后重新确认，改派后旧打卡失效，延期保留有效凭据。已离开作业范围的人不接收重交要求。
- 本机整理分别验证授权专用目录和手动导出。按时限筛选，同批回站，重读和确认。检查切到后台暂停读取、关闭弹窗断开、过期、错误文件与手动恢复。穿插旧批次、重复行、切号和并发处理。
- 成绩五列补分、七列显式清空、重复行、版本冲突、授权撤回、两人分别查看回执。
- 对同一片段比较原件和上传副本的尺寸、时长、帧数、音轨与峰值内存。确认列表滚动不启动视频，离开跟练后停播。
- 在课程工坊、课时、竖屏作业中记录点击前后的媒体请求。检查两个编辑窗口先后申请视频上传、失效回调和取消后重试。文字点评发送后中断回执，原页手动复核，同一份提交只生成一条新点评和对应通知。
- 只读访问有配图及无配图的赛事和文章，按页比较活动状态、币种、组别与剩余名额。分别用访客和登录账号检查公开问答、待复核回答、限定招募和未发布档案。核对旧版需求与报价通知，保留原始字段和交易状态。

| 场景 | 固定输入 | 必验结果 |
|---|---|---|
| 家庭与成员 | 两校两团、跨团老师、新成员、待审成员、低龄学生、已绑定和未绑定家长 | 换人换团无残留，家长注册确认、家庭关系与作业授权分开 |
| 教学 | 12 人中 7 人已确认、2 人重交待看、2 人待重交、1 人未交。另备线下与原片过期样本 | 数字回名单，下一份不带前一份素材。线下不扣线上次数 |
| 排练和合奏 | 同节目两版、两次排练，只换两人位置。入选、未入选、撤回音轨各一 | 位置、预计出席和现场点名分别记录，改期重新确认。成片按入选事实和当前权限读取 |
| 赛事 | 两队报名，两位同团成年领队均有 `TEAM_ADMIN` 与 `TEAM_OFFICIAL`，两次改期、未读、已读未确认、已发榜和更正、私有问询 | 公告、个人收件、确认和问询分开，访客只能读已公开资料 |
| 交易 | 同一业务单下成功、重复回调、取消、部分退款和已获权样本 | 核对次数、明细和权益，停新增仍能处理未结事项 |

<a id="first"></a>

## 首版标配

[P01 隔离演练与权限开关](#p01) · [P02 部署、授权和媒体隔离](#p02) · [P03 甲方编辑与后台处理](#p03) · [P04 原首页与公共内容](#p04) · [P05 赛历、回顾、目录和社区只读](#p05) · [P06 账号、家庭与站内回执](#p06) · [P07 学校、团队及非收费开通](#p07) · [P08 无收费报名和公开许可](#p08) · [P09 赛程变更与知悉确认](#p09) · [P10 发榜、更正与私有问询](#p10) · [P11 授权学习与任务布置](#p11) · [P12 交作业、点评和第二次复练](#p12) · [P13 手工排练与队形编辑](#p13)

<a id="p01"></a>

### P01　隔离演练与权限开关

**范围** [B01](catalog.md#b01) [B06](catalog.md#b06) [B07](catalog.md#b07) [B11](catalog.md#b11)　**前置** 可直接开始

**本轮关联** [T01](tasks.md#t01)

使用[隔离演练命令](../deploy/LOCAL-FULLSTACK.md#trial-data)分别预览教学和赛事清单。核对新增、已存在及冲突，再导入、重复导入、定向清理。写权限依次试只读、指定已有账号、截止后重试和开放。注册、第三方登录、图片、发帖及下单都要从页面和直连接口核对。

**验收与退路** 保留场景清单及范围快照，确认冲突无覆盖，清理只影响该场景。范围异常时恢复只读，撤销邀请并复查旧会话。

**落点** [features](../server/src/domain/ecosystem/features.ts)、[feature-availability](../server/src/domain/ecosystem/feature-availability.ts)、[permissions](../server/src/domain/auth/permissions.ts)、[populate-showcase](../deploy/beijing-acceptance/populate-showcase.mjs)、[trial-data](../server/scripts/trial-data.ts)、[trial-runner](../server/scripts/trial-runner.ts)、[intake](../server/src/config/intake.ts)、[intake](../packages/api-types/src/intake.ts)、[IntakeNotice](../apps/web/src/components/IntakeNotice.tsx)、[IntakeNotice](../apps/learn/src/components/IntakeNotice.tsx)　**回归** [feature-availability](../server/test/feature-availability.spec.ts)、[ecosystem-policies-e2e](../server/test/ecosystem-policies-e2e.spec.ts)、[security-regressions](../server/test/security-regressions.spec.ts)、[trial-data.spec](../server/test/trial-data.spec.ts)、[intake.spec](../server/test/intake.spec.ts)、[intake-http.spec](../server/test/intake-http.spec.ts)

<a id="p02"></a>

### P02　部署、授权和媒体隔离

**范围** [B08](catalog.md#b08) [B09](catalog.md#b09) [B10](catalog.md#b10)　**前置** [P01](#p01)

**本轮关联** [T04](tasks.md#t04)

把核准主体、文本版本与文件用途、公开范围、到期日绑定。按[生产接入清单](../deploy/OPERATIONS.md)逐入口验证官网、学堂、后台登录、内网刷新及外网拒绝。隔离恢复数据库、对象和旧密钥，记录数据损失与恢复耗时。

**验收与退路** 交出恢复演练和外部验收记录。未核准的文件撤下并验证旧地址失效，受阻服务留在测试环境。

**落点** [files](../server/src/domain/files/files.ts)、[admin](../deploy/nginx/admin.conf)、[production](../deploy/nginx/production.conf)、[docker-compose.production](../deploy/docker-compose.production.yml)、[docker-compose.frontends](../deploy/docker-compose.frontends.yml)　**回归** [files-e2e](../server/test/files-e2e.spec.ts)、[aliyun-oss](../server/test/aliyun-oss.spec.ts)、[routing.test](../deploy/routing.test.mjs)

<a id="p03"></a>

### P03　甲方编辑与后台处理

**范围** [B02](catalog.md#b02) [B03](catalog.md#b03) [B04](catalog.md#b04) [B05](catalog.md#b05)　**前置** [P01](#p01)

**本轮关联** [T04](tasks.md#t04)

核验[授权改稿与回执](current.md#本机-agent-与工作人员分工)，单篇编辑、批量改稿与桌面助手使用相同的版本和权限检查。建立日常编写和发布两个账号，分别核实 `DAILY_EDITOR` 和 `DAILY_PUBLISHER`。编写者新建新闻草稿、维护介绍单页及官网图文，发布者核对版本后发布。联系方式等获准设置保存即生效，单验受限字段与回退。主图按实际入口核权，不给日常账号追加全局管理权限。两人交叉改稿，旧窗口必须报冲突。测试受限编辑不能发布、改协议、修改全局图片描述或借图文接口改赛程、名额、收费、库存、上下架和登录规则。核对作品预览、撤回和历史恢复。另用赛事发布岗分别处理已发布和已归档赛事，在旧窗口核对过期预览、退稿冲突，检查改稿应用后赛程及归档状态不变。文章及单页各恢复一份历史稿，先发默认语再发指定译文，核对其他译文、停用语言及原网址不变。裁切连续撤销和重做，试填非法变量核对字段定位。从日常入口进入联盟介绍，保存或取消后回到该介绍摘要。专业列表进入的仍返回列表。

按[四个分组](button-map.md#daily)复验。待办核对资讯、官网、赛事各自状态。按首页十区逐项直达，返回原处。核对 100 条以上分类、定时发布返回、旧确认失效、带改稿撤回与恢复。联系信息并发时保留本地输入，放弃后再读最新版本。编辑未保存、上传中、账号切换时分别验证拦截和缓存隔离。桌面和手机都要能看到关键操作。

在「稿件与资料」用受限账号分别改一项在展轮播、合作方、名人堂、中国区人物、基地和联盟数字，保存后读匿名结果。再提交已过期的版本、下线对象、活动外链或其他人的未引用图片，均应拒绝。发布岗不继承直接更新权限。检查角色授权增减、未知旧权限保留和并发保存冲突。单页检查应能区分缺页、未发布和缺少发布快照。

核对「官方社媒」的 Logo 和二维码能由日常编辑独立上传，发布岗与只读账号不能借此浏览素材库或换图。从[官网图文](../apps/admin/src/content/WebsiteDesk.tsx)选首页入口、学堂介绍和基地照片，使用同一底图分别更新两页，确认其他语言、位置和原文件不变。核对[位置权限](../server/src/domain/site/website-catalog.ts)与[跨账号用例](../server/test/restricted-content-e2e.spec.ts)，展示端仅取已发布版本。核对桌面与手机裁切、替代文字和撤回后的原图回退，既有原件保持不变。[联盟故事](../apps/web/src/components/home/StoryTimeline.tsx)分别在首页和关于页增减、排序并撤回节点，核对旧年份与各语种原文。合作赛事验默认、跨年指定、下架与链接复用。核对站点标志、网站图标、摘要及分享封面在单处覆盖和缺图时的回退。

**验收与退路** 编辑保存后对照匿名页、搜索与旧链接。发布前限定原文和改稿版本，错误稿不得覆盖。异常撤回最新发布、复核审计。未开放的字段仍由交付方按确认单维护。

**落点** [角色](../server/prisma/seed/roles.ts)、[单页入口](../server/src/api/admin/pages.controller.ts)、[单页规则](../server/src/domain/content/pages.ts)、[设置入口](../server/src/api/admin/settings.controller.ts)、[设置字段](../server/src/domain/site/settings.dto.ts)、[文章](../server/src/api/admin/articles.controller.ts)、[商品](../server/src/api/admin/products.controller.ts)、[events.controller](../server/src/api/admin/events.controller.ts)、[events](../server/src/domain/events/events.ts)、[operations](../server/src/domain/ecosystem/operations.ts)、[DailyContentPage](../apps/admin/src/pages/DailyContentPage.tsx)、[editor-policy](../server/src/domain/content/editor-policy.ts)、[content-file-policy](../server/src/domain/files/content-file-policy.ts)、[article-draft](../server/src/domain/content/article-draft.ts)、[ArticleDraftDialog](../apps/admin/src/content/ArticleDraftDialog.tsx)、[赛事改稿](../server/src/domain/events/event-draft.ts)、[赛事审核窗口](../apps/admin/src/events/EventDraftDialog.tsx)　**回归** [content-e2e](../server/test/content-e2e.spec.ts)、[settings-e2e](../server/test/settings-e2e.spec.ts)、[event-operations-e2e](../server/test/event-operations-e2e.spec.ts)、[editor-permissions.spec](../server/test/editor-permissions.spec.ts)、[日常角色与并发发布](../server/test/restricted-content-e2e.spec.ts)、[编辑版本保护](../apps/admin/src/content/editor-snapshot.test.ts)、[http.spec](../server/test/http.spec.ts)、[article-draft.spec](../server/test/article-draft.spec.ts)、[赛事改稿并发](../server/test/event-draft.spec.ts)、[改稿字段](../apps/admin/src/events/eventDraft.test.ts)

<a id="p04"></a>

### P04　原首页与公共内容

**范围** [A01](catalog.md#a01) [A02](catalog.md#a02) [A03](catalog.md#a03) [A04](catalog.md#a04) [A05](catalog.md#a05) [A06](catalog.md#a06) [A07](catalog.md#a07) [A08](catalog.md#a08) [A09](catalog.md#a09) [B15](catalog.md#b15)　**前置** [P03](#p03)

固定首页十段的顺序、各尺寸截屏和导航。用[本机体验检查](../deploy/LOCAL-FULLSTACK.md#experience)跑八语首页、窄屏、键盘、断网恢复和弱网。再验换图、联系方式、预览及过期下架。用同一条内容核对搜索、详情、关键译文、分享和撤回。

**验收与退路** 合格内容逐语言发布。索引失败留导航并重建，未通过的图文退上一版，失效链接保留返回入口。

**落点** [home-hero](../server/src/domain/site/home-hero.ts)、[home-content](../server/src/domain/site/home-content.ts)、[articles](../server/src/domain/content/articles.ts)、[search](../server/src/domain/search/search.ts)、[page](../apps/web/src/app/%5Blocale%5D/page.tsx)　**回归** [home-hero](../server/test/home-hero.spec.ts)、[home-content](../server/test/home-content.spec.ts)、[public-language-e2e](../server/test/public-language-e2e.spec.ts)、[search-recovery](../server/test/search-recovery.spec.ts)、[experience-check](../scripts/experience-check.mjs)、[跨页面联调](../scripts/journey-check.mjs)

<a id="p05"></a>

### P05　赛历、回顾、目录和社区只读

**范围** [A10](catalog.md#a10) [A11](catalog.md#a11) [A12](catalog.md#a12) [A14](catalog.md#a14) [A15](catalog.md#a15)　**前置** [P03](#p03)

**本轮关联** [T15](tasks.md#t15)

按未定日期、可报名和已结束三类核对卡片、详情、报价与重报。人工开放不得绕过结束时间。社区独立只读时，从菜单、旧链接和直连接口验证访客、普通成员及受邀成员能读，发帖、回复、互动、上传及完成上传均被拒。按赛事设置咨询或外链，商品用仅联系。

**验收与退路** 公开区只显示获准档案。误开放时停写，保留赛历、咨询和授权摘要，回查是否产生订单或投稿。

**落点** [events-public](../server/src/domain/events/events-public.ts)、[public-review](../server/src/domain/review/public-review.ts)、[community-access](../server/src/domain/ecosystem/community-access.ts)、[products-public](../server/src/domain/products/products-public.ts)、[quotes](../server/src/domain/orders/quotes.ts)、[intake](../server/src/config/intake.ts)、[features](../apps/learn/src/lib/features.ts)　**回归** [events-e2e](../server/test/events-e2e.spec.ts)、[community-scope](../server/test/community-scope.spec.ts)、[products-e2e](../server/test/products-e2e.spec.ts)、[community-e2e.spec](../server/test/community-e2e.spec.ts)

<a id="p06"></a>

### P06　账号、家庭与站内回执

**范围** [C01](catalog.md#c01) [C02](catalog.md#c02) [C03](catalog.md#c03) [C04](catalog.md#c04) [C05](catalog.md#c05) [C13](catalog.md#c13) [B12](catalog.md#b12)　**前置** [P01](#p01)

先打通成人、学生与家长的注册、找回、换绑和退出。分别演练 13 岁家长短信、16 岁本人验证和无个人手机路径。两户切换孩子后重查权限，重复投递只产生一项可操作任务。官网和学堂分别从「我的进度」进入练习、反馈、报名与订单，核对未读数、来源回跳、单项断网恢复和退出换号。

**验收与退路** 真实通道验收前用合成回执。绑定过期收回相关读取权，停外发仍能查原任务，保留找回与注销。

**落点** [user-auth](../server/src/domain/auth/user-auth.ts)、[guardians](../server/src/domain/ecosystem/guardians.ts)、[inbox](../server/src/domain/notifications/inbox.ts)、[notifications](../server/src/domain/notifications/notifications.ts)、[本人进度](../packages/api-types/src/member-tasks.ts)、[官网](../apps/web/src/components/account/MemberTasks.tsx)、[学堂](../apps/learn/src/components/me/MemberTasks.tsx)　**回归** [student-registration](../server/test/student-registration.spec.ts)、[auth-e2e](../server/test/auth-e2e.spec.ts)、[ecosystem-identity-e2e](../server/test/ecosystem-identity-e2e.spec.ts)、[notification-template](../server/test/notification-template.spec.ts)、[任务筛选](../packages/api-types/src/member-tasks.test.ts)、[详情隔离](../apps/web/src/components/account/MemberDetails.test.tsx)、[浏览器联调](../scripts/journey-check.mjs)

<a id="p07"></a>

### P07　学校、团队及非收费开通

**范围** [C06](catalog.md#c06) [C07](catalog.md#c07) [C08](catalog.md#c08)　**前置** [P06](#p06)

**本轮关联** [T06](tasks.md#t06)

建两校两团与一名跨团老师，按邀请、待审、分组、获权、换团、离团依次办理。教学工作台已有重选保护，复验新作业与新排课对无效、冲突目标和切换账号的处理。个人自学直接验个人权益。用已满、过期、撤销的邀请回试。

**验收与退路** 交出成员标识与有效范围。双团教师点失效链接时须重选，不能默认切团。撤权后旧标签页不得读取新名单。出现错团停发该团邀请，保留其他团队。

**落点** [schools](../server/src/domain/ecosystem/schools.ts)、[team-invites](../server/src/domain/ecosystem/team-invites.ts)、[教学范围](../apps/learn/src/components/teach/TeachHome.tsx)、[courses](../server/src/domain/courses/courses.ts)　**回归** [ecosystem-schools-e2e](../server/test/ecosystem-schools-e2e.spec.ts)、[learning-season-e2e](../server/test/learning-season-e2e.spec.ts)

<a id="p08"></a>

### P08　无收费报名和公开许可

开启自动清单需逐场设置、撮合服务及模板同时满足。无模板、关闭服务或未设置时批准报名不新建清单。故障保留审核结果，按[赛期说明](current.md#registration-checklist)补办。

**范围** [D03](catalog.md#d03) [D01](catalog.md#d01) [D02](catalog.md#d02)　**前置** [P05](#p05)、[P06](#p06)

**本轮关联** [T11](tasks.md#t11) · [T15](tasks.md#t15)

分别用新队、已有队、同名队验证审核。照片只允许本人私有图片，未授权不带出资料。队名按场次预览、留存依据、撤回。公开档案仍有效时也要复核该场排程和公榜里的队标与链接。另跑最后名额并发、重复提交、驳回和释放。按[历史图片清单](../deploy/beijing-acceptance/README.md#photo-audit)核对旧图。

**验收与退路** 无许可阻止对应发榜，撤回后核查榜单、档案链接、履历缓存和内容包。旧公开对象、队徽副本与 CDN 单独核准处理。异常停止收件，保留原始成绩与私有回执。

**落点** [quotes](../server/src/domain/registrations/quotes.ts)、[transitions](../server/src/domain/registrations/transitions.ts)、[graph-registration](../server/src/domain/ecosystem/graph-registration.ts)、[RegistrationPublication](../apps/admin/src/events/RegistrationPublication.tsx)、[publication](../server/src/domain/registrations/publication.ts)、[check-registration-photos](../deploy/beijing-acceptance/check-registration-photos.mjs)　**回归** [registrations-e2e](../server/test/registrations-e2e.spec.ts)、[ecosystem-graph-e2e](../server/test/ecosystem-graph-e2e.spec.ts)、[registration-publication.spec](../server/test/registration-publication.spec.ts)、[registration-photos.test](../deploy/beijing-acceptance/registration-photos.test.mjs)

<a id="p09"></a>

### P09　赛程变更与知悉确认

**范围** [D06](catalog.md#d06)　**前置** [P08](#p08)

用两支队同日两场模拟检录提前 20 分钟、演出不动。覆盖公共、单队、纯排序、撤场、连续改期和归档。原报名账号确认变更，署名领队不可代签。旧通知回列表，被替代的只读。未读看收件箱，后台核已通知与已确认。

**验收与退路** 受影响名单精确到场次和版本。错发时停重试，发布更正并重新确认，站外报名保留联络清单。

**落点** [schedule-changes-policy](../server/src/domain/events/schedule-changes-policy.ts)、[schedule-changes](../server/src/domain/events/schedule-changes.ts)、[ScheduleReceipts](../apps/admin/src/events/ScheduleReceipts.tsx)、[ScheduleChanges](../apps/web/src/components/registration/ScheduleChanges.tsx)　**回归** [schedule-changes](../server/test/schedule-changes.spec.ts)、[schedule-changes-e2e](../server/test/schedule-changes-e2e.spec.ts)

<a id="p10"></a>

### P10　发榜、更正与私有问询

**范围** [D09](catalog.md#d09) [D10](catalog.md#d10) [D11](catalog.md#d11)　**前置** [P05](#p05)

录成绩可用站外参赛队。先把只公开队名与成绩、整队不公开、待缴、已确认四种样本与公榜逐队对照，发现漏队或过度公开就停发。两人同开工作区，Excel 覆盖官方榜先存稿，手工修订核对说明后允许直接发布。阻止旧版覆盖，保留首次公布时间与同组同队成绩编号。启用问询另接 [P07](#p07) 和 [P08](#p08)，已确认报名团的合资格领队可看问询，仅报名人身份不可看。

**验收与退路** 按连续 24 小时跨周末验证首次发榜至问询、提交至答复两个时限。异常冻结更正，保留已发布版本与私有证据，公榜不带原件。

**落点** [result-revisions](../server/src/domain/results/result-revisions.ts)、[official-ranking](../server/src/domain/results/official-ranking.ts)、[inquiries](../server/src/domain/ecosystem/inquiries.ts)、[ResultsDesk](../apps/admin/src/management/results/ResultsDesk.tsx)　**回归** [result-revisions](../server/test/result-revisions.spec.ts)、[official-ranking](../server/test/official-ranking.spec.ts)、[results-e2e](../server/test/results-e2e.spec.ts)、[inquiries-e2e](../server/test/inquiries-e2e.spec.ts)

<a id="p11"></a>

### P11　授权学习与任务布置

老师从备课笔记或现成稿预览、回填及撤销。在提交前确认课时版本、练习目标和接收范围。学生个人信息不进入备课稿整理过程。

**范围** [E02](catalog.md#e02) [E04](catalog.md#e04) [E05](catalog.md#e05)　**前置** [P06](#p06)

个人自学只核个人权益、续播和失权。教学分支另接 [P07](#p07)，老师选团、目标、拍点、期限，学生选录制或线下。分开验证监护同意、拒绝、先选线下、解绑与作业改版。

在[课程工坊](../apps/admin/src/ecosystem/CurriculumPage.tsx)用具备课程与教学编辑权限的账号完成课时排序、封面与要领维护。单人更换示范员，整队仅更换一个席位，核对角色、器材和镜头，保留其余内容。给同声部两席分别设色，核对全队及跟随近景。再批量套用同声部颜色、恢复单席默认色，确认其他声部未变。试播定位后加题，切「学员视角」核对提示、题目、解析和拍段，返回检查未保存内容。用两个窗口改同一时间轴，先存草稿，另一窗口用旧版本保存或发布均应被拒。学员仍见原版。审核发布后核对原片时长、末拍、暂停出题和答错重试，见[发布回归](../server/test/timeline-publication.spec.ts)与[课程联调](../server/test/curriculum-e2e.spec.ts)。

从课时或当前拍布置作业，核对接收范围、课时与可选拍段。发布前更换课件，旧拍段失效或重复时应提示重新选择。学员直达课时只显示自己的待办，老师与工作人员不计入应交名单。

抽查同一门课的两个课时，单独更换、清空其中一张封面，确认另一课时不变。用[管理端接口测试](../server/test/catalog-e2e.spec.ts)检查文件用途和原件保留。启用阿里云私有加密前，按[学堂说明](../apps/learn/README.md)核对域名授权、播放器脚本与 CSP。在真实浏览器和微信真机用获准加密片源验收 `ALIYUN_PLAYAUTH`，复核凭证过期、续播、设备接管与失权停播。本地 MP4 和模拟 SDK 仅用于交互回归。

**验收与退路** 交出任务与本次决定。网页录音在开始前、权限返回后和录制期间复核，确认失权即停流并放弃片段。系统相机只在启动前和文件回传时核验。保留获准的非录制练习。真实录制先过 [O08](#o08) 的撤回验证。

**落点** [courses](../server/src/domain/courses/courses.ts)、[homework](../server/src/domain/courses/homework.ts)、[homework-recording-access](../server/src/domain/courses/homework-recording-access.ts)、[RecordingDecision](../apps/learn/src/components/homework/RecordingDecision.tsx)　**回归** [learning-season-e2e](../server/test/learning-season-e2e.spec.ts)、[homework](../server/test/homework.spec.ts)、[homework-e2e](../server/test/homework-e2e.spec.ts)

<a id="p12"></a>

### P12　交作业、点评和第二次复练

**范围** [E07](catalog.md#e07) [E09](catalog.md#e09) [E10](catalog.md#e10)　**前置** [P07](#p07)、[P11](#p11)

**本轮关联** [T07](tasks.md#t07)

先关录制，在同一团队同一天完成两节课并分别提交打卡作业。出勤只记一次，逐课核对布置后的学习凭据。退回后须重新练习，旧版答案、其他课时记录或旧凭据不可重交。见[凭据与拍段校验](../server/src/domain/courses/homework-lesson.ts)和[作业联调](../server/test/homework-e2e.spec.ts)。

另用合成媒体核上传前后的作业范围。按账号、任务和提交标识验当页暂存、上传、已收件与失败。网络中断后先查收件，重试复用已上传文件，核实只扣一次。切号清理旧状态，两个老师并发时旧页不得覆盖。退回后第 4 拍复练、第 5 拍用两种速度对照，无可靠拍点改手动。

**验收与退路** 重交版和原点评可追溯，过期、换账号、撤权停止重试。上传异常先查收件再重试。仅待选择且需授权者可主动选线下。申请中或已同意时可联系老师另约示范，不能擅改任务状态、次数和结论。

**落点** [homework](../server/src/domain/courses/homework.ts)、[SubmitPanel](../apps/learn/src/components/homework/SubmitPanel.tsx)、[ReviewEditor](../apps/learn/src/components/teach/ReviewEditor.tsx)、[ReviewComparison](../apps/learn/src/components/teach/ReviewComparison.tsx)、[submission-attempt](../apps/learn/src/lib/submission-attempt.ts)　**回归** [homework](../server/test/homework.spec.ts)、[homework-e2e](../server/test/homework-e2e.spec.ts)、[逐拍定位](../apps/learn/src/lib/review-timing.test.ts)、[submission-attempt.test](../apps/learn/src/lib/submission-attempt.test.ts)

<a id="p13"></a>

### P13　手工排练与队形编辑

**范围** [F01](catalog.md#f01) [F02](catalog.md#f02) [F04](catalog.md#f04)　**前置** [P06](#p06)

手工排练按 [P07](#p07) 取有权团队，在教学页用无节目排练核对指定成员、位置确认、预计出席和点名，编导分支复用 [O18](#o18) 的创作者档案与 `market` 入口，独立于交易。用两版队形跑漏一人、重复点位、修正、撤销和本机留版。切换声部，核对二维点位和三维跟随，抽查预备四拍、最后一拍和方向变化。见[模型与席位回归](../packages/timeline/src/stage-actors.test.ts)。只重置受影响的位置回复。

**验收与退路** 同一名单可分别看三种状态。无创作者档案时应引导开通或保持手工排练。缺点位不可显示通过。自动关联未启用时按手工位置继续排练。

**落点** [rehearsals](../server/src/domain/ecosystem/rehearsals.ts)、[RehearsalPanel](../apps/learn/src/components/teams/RehearsalPanel.tsx)、[DrillEditor](../apps/learn/src/components/studio/drill/DrillEditor.tsx)、[创作者准入](../server/src/domain/ecosystem/market-access.ts)、[drill-warnings](../apps/learn/src/components/studio/drill/drill-warnings.ts)　**回归** [ecosystem-schools-e2e](../server/test/ecosystem-schools-e2e.spec.ts)、[排练回执](../apps/learn/src/lib/rehearsal.test.ts)、[队形预警](../apps/learn/src/components/studio/drill/drill-warnings.test.ts)

<a id="optional"></a>

## 按需启用

[O01 节目视频与授权内容包](#o01) · [O02 关注、订阅与通知](#o02) · [O03 第三方登录与留言](#o03) · [O04 个人会员和等级](#o04) · [O05 研学与现场协作](#o05) · [O06 赛后私件和人气评选](#o06) · [O07 试听、招生与站位示意](#o07) · [O08 真实录制的撤回与设备检查](#o08) · [O09 训练营与课件同步](#o09) · [O10 社区治理、问答和知识库](#o10) · [O11 认领、署名、证明和装备](#o11) · [O12 机构与商业披露](#o12) · [O13 历史订单、权益和账目](#o13) · [O14 报名收费与名额](#o14) · [O15 文创下单与履约](#o15) · [O16 付费课与机构订阅](#o16) · [O17 线下撮合](#o17) · [O18 投稿和市场预览](#o18) · [O19 跨币种报价](#o19)

<a id="o01"></a>

### O01　节目视频与授权内容包

**范围** [A13](catalog.md#a13) [D13](catalog.md#d13)　**前置** [P05](#p05)

有节目授权时登记到期、播放范围和下架人，逐节目挂接原赛季与获奖链接。复核访客、领队、当事人视角，接入本站成绩时再验 [P10](#p10)。

**验收与退路** 停播后只留获准的封面、文字和原始成绩，原片与私有证据均不能由榜单访问。

**落点** [videos](../server/src/domain/review/videos.ts)、[content-packs](../server/src/domain/ecosystem/content-packs.ts)、[graph-maintenance](../server/src/domain/ecosystem/graph-maintenance.ts)　**回归** [review-e2e](../server/test/review-e2e.spec.ts)、[content-packs-e2e](../server/test/content-packs-e2e.spec.ts)

<a id="o02"></a>

### O02　关注、订阅与通知

**范围** [A16](catalog.md#a16) [A17](catalog.md#a17) [C14](catalog.md#c14)　**前置** [P01](#p01)

现有订阅、确认、退订和导出可先验。批量投递需补队列、限额和失败恢复，与服务通知分开。赛事关注及账号消息接 [P06](#p06)，按对象和变更版本去重。逐渠道验证同意、到达、退信、取消、超额和停发。

**验收与退路** 关闭异常渠道保留站内原任务。批量推广不能占用验证码配额。

**落点** [event-follows](../server/src/domain/events/event-follows.ts)、[newsletter](../server/src/domain/messages/newsletter.ts)、[wechat-notifications](../server/src/domain/notifications/wechat-notifications.ts)、[ops-digests](../server/src/domain/ecosystem/ops-digests.ts)　**回归** [events-e2e](../server/test/events-e2e.spec.ts)、[messages-e2e](../server/test/messages-e2e.spec.ts)、[wechat-notify-e2e](../server/test/wechat-notify-e2e.spec.ts)

<a id="o03"></a>

### O03　第三方登录与留言

**范围** [C09](catalog.md#c09) [C12](catalog.md#c12)　**前置** [P06](#p06)

两个入口独立启用。逐平台验授权取消、绑定冲突和回到原页。留言验分类、本人查看、回复通知、超时及升级。

**验收与退路** 故障时关闭相应入口，保留可用登录方式和既有留言办理记录。

**落点** [oauth](../server/src/domain/auth/oauth.ts)、[messages](../server/src/domain/messages/messages.ts)　**回归** [oauth-e2e](../server/test/oauth-e2e.spec.ts)、[messages-e2e](../server/test/messages-e2e.spec.ts)

<a id="o04"></a>

### O04　个人会员和等级

**范围** [C10](catalog.md#c10) [C11](catalog.md#c11)　**前置** [P06](#p06)

有入会需求再收证件，限定审核人并验证重复申请、驳回和资料删除。等级影响报价时冻结当次折扣规则，核对过期和退费。

**验收与退路** 先开登记再开权益。异常停新申请，保留已核历史与有效权益。

**落点** [memberships](../server/src/domain/memberships/memberships.ts)、[levels](../server/src/domain/memberships/levels.ts)　**回归** [membership-e2e](../server/test/membership-e2e.spec.ts)

<a id="o05"></a>

### O05　研学与现场协作

**范围** [D04](catalog.md#d04) [D07](catalog.md#d07)　**前置** [P05](#p05)、[P06](#p06)

**本轮关联** [T16](tasks.md#t16)

培训与研学按人数核名额。免费和未收款报名取消后不产生退款。已收款的取消后进入待退款，核对原报价、线下全额退回凭据和核销人。验[备注权限](../server/test/enrollment-privacy.spec.ts)与[重复核销拦截](../server/test/enrollment-refund.spec.ts)。七类订单停收不能代替研学停收。多场地再配值守、故障联络与领队清单，使用本站报名时接 [P08](#p08) 和 [P09](#p09)。

**验收与退路** 满额停收，已确认记录可回查。断网有脱敏清单和恢复后单次补录。

**落点** [enrollments](../server/src/domain/enrollments/enrollments.ts)、[checklists](../server/src/domain/ecosystem/checklists.ts)、[event-operations](../server/src/domain/ecosystem/event-operations.ts)　**回归** [learning-season-e2e](../server/test/learning-season-e2e.spec.ts)、[checklists-e2e](../server/test/checklists-e2e.spec.ts)、[event-operations-e2e](../server/test/event-operations-e2e.spec.ts)

<a id="o06"></a>

### O06　赛后私件和人气评选

**范围** [D12](catalog.md#d12) [D14](catalog.md#d14)　**前置** [P05](#p05)、[P06](#p06)

发私件前匹配 [P08](#p08) 的报名人，错配、撤回和补发分别验。投票另设起止、候选、计票与申诉，压测峰值和异常票。

**验收与退路** 文件撤回使旧链接失效。停投保留审计，官方榜完全独立。

**落点** [registration-documents](../server/src/domain/registrations/registration-documents.ts)、[votes](../server/src/domain/voting/votes.ts)、[vote-moderation](../server/src/domain/voting/vote-moderation.ts)　**回归** [registrations-e2e](../server/test/registrations-e2e.spec.ts)、[voting-e2e](../server/test/voting-e2e.spec.ts)

<a id="o07"></a>

### O07　试听、招生与站位示意

**范围** [E01](catalog.md#e01) [E03](catalog.md#e03) [F05](catalog.md#f05)　**前置** [P04](#p04)

试听只公开获准单节。整课另验逐节授权、真人课件和有效示意，接 [P11](#p11) 后再招收学员。平面拍点表与 3D 对齐拍号、口令，低端机和无 WebGL 设备核对降级。个人坐标另见 [I05](#i05)。

**验收与退路** 输出逐课缺项。授权或播放失效撤对应推荐，保留指南和可用试听。

**落点** [catalog-readiness](../server/src/domain/courses/catalog-readiness.ts)、[timeline](../server/src/domain/courses/timeline.ts)、[check-content-readiness](../deploy/beijing-acceptance/check-content-readiness.mjs)、[index](../packages/timeline/src/index.ts)　**回归** [catalog-readiness](../server/test/catalog-readiness.spec.ts)、[curriculum-e2e](../server/test/curriculum-e2e.spec.ts)

<a id="o08"></a>

### O08　真实录制的撤回与设备检查

**范围** [E06](catalog.md#e06) [E12](catalog.md#e12)　**前置** [P11](#p11)

合成样本先验撤销监护绑定、暂停读取和重新签发，分清普通截止、作业修改和明确撤权。核对录前授权、权限弹窗中离页、录制时换号和拒绝摄录。收真实录制前另行决定单次自主撤回、旧文件追溯、点评保留、重交期限和通知。跟练镜与八拍练习分别测真机。

**验收与退路** 未通过只能走非录制路径。明确撤权后拒绝教师和学生再次请求原件或签发新地址，已签直链仍可能存续至原最长 300 秒期限。核查到期计次及清理先后顺序。

**落点** [homework-recording-access](../server/src/domain/courses/homework-recording-access.ts)、[homework](../server/src/domain/courses/homework.ts)、[ChildrenView](../apps/learn/src/components/children/ChildrenView.tsx)、[recording-capture](../apps/learn/src/lib/recording-capture.ts)　**回归** [homework](../server/test/homework.spec.ts)、[homework-e2e](../server/test/homework-e2e.spec.ts)、[recording-capture.test](../apps/learn/src/lib/recording-capture.test.ts)、[homework-withdrawal.spec](../server/test/homework-withdrawal.spec.ts)

<a id="o09"></a>

### O09　训练营与课件同步

**范围** [E14](catalog.md#e14) [E15](catalog.md#e15)　**前置** [P11](#p11)

按营期或排课分别选成员与课件，普通营期不依赖课堂。用师生两个账号在 `RTC_PROVIDER=OFF` 下验[课件同步与出勤](../server/test/live-e2e.spec.ts)，再验换老师、断线重进、结束和过期。核对历史进度，确认移出后须允许重进才能再次入场。横竖屏检查同名学员辨识、取消操作、待审列表有新消息时的定位和课表筛选恢复。按[集中入场检查](../server/test/peak-load-e2e.spec.ts)分别用独立地址及同一学校出口验 200 个已登录账号。入场、读取课件和真实音视频分项记录。核对 200 条出勤记录的第一页和末页、课后汇总、跨页弹幕审核。检查旧服务无出勤摘要时的首次上报和恢复计时，核对满员后重试、教师结束课堂和同账号多端重入。

**验收与退路** 故障回普通课或手工安排。摄像、连麦和回放另按 [S04](#s04) 验收。

**落点** [camps](../server/src/domain/courses/camps.ts)、[live](../server/src/domain/ecosystem/live.ts)、[live-access](../server/src/domain/ecosystem/live-access.ts)　**回归** [camps-e2e](../server/test/camps-e2e.spec.ts)、[live-scope](../server/test/live-scope.spec.ts)、[live-e2e](../server/test/live-e2e.spec.ts)

<a id="o10"></a>

### O10　社区治理、问答和知识库

**范围** [G02](catalog.md#g02) [G01](catalog.md#g01) [G03](catalog.md#g03)　**前置** [P05](#p05)

知识卡可随只读开放。发帖前接 [P06](#p06)，先走举报、申诉、复核与停写，再按分区验发布、采纳、撤稿和精选索引。

**验收与退路** 审核不可用即停新增，已核准内容可读，旧举报继续处理。

**落点** [moderation](../server/src/domain/ecosystem/moderation.ts)、[community-scope](../server/src/domain/ecosystem/community-scope.ts)、[knowledge](../server/src/domain/ecosystem/knowledge.ts)　**回归** [community-scope](../server/test/community-scope.spec.ts)、[community-e2e](../server/test/community-e2e.spec.ts)、[knowledge-e2e](../server/test/knowledge-e2e.spec.ts)

<a id="o11"></a>

### O11　认领、署名、证明和装备

**范围** [G05](catalog.md#g05) [G06](catalog.md#g06) [G07](catalog.md#g07) [G11](catalog.md#g11)　**前置** [P05](#p05)

展示授权档案后按需接 [P06](#p06) 办认领。使用稳定实体编号，逐项确认重名合并、演职员署名、学时来源与证书撤销。装备展示独立，用户评价先过 [O10](#o10)。

**验收与退路** 争议只冻结有关署名或证明，撤证明后公开核验只显示许可状态，旧地址还能追溯。

**落点** [claims](../server/src/domain/ecosystem/claims.ts)、[graph-sharing](../server/src/domain/ecosystem/graph-sharing.ts)、[resume](../server/src/domain/ecosystem/resume.ts)、[gear](../server/src/domain/ecosystem/gear.ts)　**回归** [claims-e2e](../server/test/claims-e2e.spec.ts)、[graph-sharing-e2e](../server/test/graph-sharing-e2e.spec.ts)、[resume-e2e](../server/test/resume-e2e.spec.ts)、[gear-e2e](../server/test/gear-e2e.spec.ts)

<a id="o12"></a>

### O12　机构与商业披露

**范围** [G12](catalog.md#g12) [G13](catalog.md#g13)　**前置** [P03](#p03)

赞助展示前标明性质、范围和期限。机构自助先接 [P06](#p06)，逐人验证认证、离职、交接和权限，禁止通过机构读取学员。

**验收与退路** 到期撤展示位，排名与评价不变。撤机构管理员保留归属和审计。

**落点** [org-center](../server/src/domain/ecosystem/org-center.ts)、[disclosures](../server/src/domain/ecosystem/disclosures.ts)、[sponsors](../server/src/domain/ecosystem/sponsors.ts)　**回归** [disclosures-e2e](../server/test/disclosures-e2e.spec.ts)、[sponsors-e2e](../server/test/sponsors-e2e.spec.ts)

<a id="o13"></a>

### O13　历史订单、权益和账目

**范围** [H10](catalog.md#h10) [H03](catalog.md#h03)　**前置** [P06](#p06)

用同一原单跨月收退，对照北京时间、原币种和人民币净额，核对发生日流水与导出一致。逐个设置 `ORDER_INTAKE_CLOSED` 中七类业务的代码（含[作品云盘](project-drive.md)的 `DRIVE_ORDER`），验证新单被拒，其他业务可继续。检查旧单支付发起、回调、退费、履约、许可下载和到期回收。用合成账核对申请、实收、退款、权益及按渠道和日期的汇总。

**验收与退路** 首笔收费前必须通过。对不上就冻结对应业务新单，保留售后、核账与差异清单。

**落点** [reports](../server/src/domain/orders/reports.ts)、[revenue](../server/src/domain/orders/revenue.ts)、[statements](../server/src/domain/payments/statements.ts)、[intake](../server/src/domain/orders/intake.ts)、[intake](../server/src/config/intake.ts)　**回归** [orders-e2e](../server/test/orders-e2e.spec.ts)、[platform-finance-e2e](../server/test/platform-finance-e2e.spec.ts)、[order-intake.spec](../server/test/order-intake.spec.ts)、[market-e2e.spec](../server/test/market-e2e.spec.ts)

<a id="o14"></a>

### O14　报名收费与名额

**范围** [D05](catalog.md#d05)　**前置** [P08](#p08)、[O13](#o13)

确定认款权限、支付期限与释放时点，逐场验错单、迟到回执、取消、退款和名额。真实线上扣款还要通过 [S01](#s01)。

**验收与退路** 异常停该场收费，保留原报名与认款记录，人工核差后再开。

**落点** [quotes](../server/src/domain/registrations/quotes.ts)、[offline](../server/src/domain/payments/offline.ts)、[transitions](../server/src/domain/registrations/transitions.ts)　**回归** [registrations-e2e](../server/test/registrations-e2e.spec.ts)、[payments-e2e](../server/test/payments-e2e.spec.ts)

<a id="o15"></a>

### O15　文创下单与履约

**范围** [H01](catalog.md#h01)　**前置** [P05](#p05)、[O13](#o13)

有实物供货后核地址、最终价格、库存锁定、发货、退换和最后一件并发。实收按渠道验收。

**验收与退路** 停新单前核对待支付旧单走继续、关闭或人工处理。真实通道切 `CONTACT_ONLY` 会挡旧单新支付，模拟通道不能验此项。关新增后仍须可查、可履约、可退。

**落点** [orders](../server/src/domain/orders/orders.ts)、[transitions](../server/src/domain/orders/transitions.ts)、[skus](../server/src/domain/products/skus.ts)　**回归** [orders-e2e](../server/test/orders-e2e.spec.ts)、[products-e2e](../server/test/products-e2e.spec.ts)

<a id="o16"></a>

### O16　付费课与机构订阅

**范围** [H04](catalog.md#h04) [H07](catalog.md#h07)　**前置** [O13](#o13)

个人课程接 [P11](#p11) 的 E02。需监护同意时由家长确认当次报价，学员本人下单获权，再核对课包与退款收权。公开整课招生才追加 [O07](#o07)。机构订阅接 [O12](#o12)，单独验优惠期、票据、账单和到期。

**验收与退路** 按产品停续费及新购，既有承诺按原有效期处理，账单与权益可核对。

**落点** [org-billing](../server/src/domain/ecosystem/org-billing.ts)、[learning-commerce](../server/src/domain/courses/learning-commerce.ts)、[下单](../server/src/domain/courses/learning-orders.ts)　**回归** [learning-commerce-e2e](../server/test/learning-commerce-e2e.spec.ts)、[org-membership-e2e](../server/test/org-membership-e2e.spec.ts)

<a id="o17"></a>

### O17　线下撮合

**范围** [H05](catalog.md#h05)　**前置** [O12](#o12)、[P06](#p06)

按单保存需求、报价版本、交付范围、期限、双方确认和验收结果。分别核对撤回与非当事人访问。

**验收与退路** 异常暂停新需求，保留原沟通和凭据。平台代收单独走 [S02](#s02)。

**落点** [matching](../server/src/domain/ecosystem/matching.ts)、[matching-deals](../server/src/domain/ecosystem/matching-deals.ts)　**回归** [matching-e2e](../server/test/matching-e2e.spec.ts)

<a id="o18"></a>

### O18　投稿和市场预览

**范围** [H08](catalog.md#h08)　**前置** [P06](#p06)

从创作存档显式另存送审稿。校验来源、作者、素材变更、许可标记与版本，带许可的副本禁止再次上架。

**验收与退路** 审核失败留私人草稿，撤稿后清公开预览，既有许可单独核权。

**落点** [market](../server/src/domain/ecosystem/market.ts)、[market-access](../server/src/domain/ecosystem/market-access.ts)　**回归** [market-e2e](../server/test/market-e2e.spec.ts)、[market-timeline](../server/test/market-timeline.spec.ts)

<a id="o19"></a>

### O19　跨币种报价

**范围** [A19](catalog.md#a19)　**前置** [P05](#p05)

默认关闭。官网、报名和商城按人民币报价，切换语言及旧币种偏好都不触发换算。后台隐藏入口、设置和过期提醒，停止定时刷新。保留原始币种、历史汇率、外币定价和账单。人民币新订单的汇率引用为 26 个零，表示未换算，确认运费无需读取快照。

恢复时按[上线清单](release.md#channels)显式启用，核对境外价格、更新时间、失效规则及实际结算。

**验收与退路** 关闭时以旧外币偏好访问中英文官网，验证桌面、手机、报名和订单均为人民币，原外币订单仍按原快照确认运费。重新开启后验证币种选择、刷新、锁价及过期提醒。

**落点** [fx](../server/src/domain/site/fx.ts)、[prices](../server/src/domain/site/prices.ts)、[quotes](../server/src/domain/orders/quotes.ts)　**回归** [fx-e2e](../server/test/fx-e2e.spec.ts)、[订单](../server/test/orders-e2e.spec.ts)、[报名](../server/test/registrations-e2e.spec.ts)

<a id="improve"></a>

## 迭代补强

[I01 多语协作](#i01) · [I02 工作区返回与连续批改](#i02) · [I03 统计、变更影响和现场岗位](#i03) · [I04 本机草稿与学习记录](#i04) · [I05 教学版本和个人走位表](#i05) · [I06 指挥汇总](#i06) · [I07 合奏音轨对照](#i07) · [I08 年度档案与评选](#i08)

<a id="i01"></a>

### I01　多语协作

**范围** [A18](catalog.md#a18)　**前置** [P04](#p04)

按保存后的原文和多语状态逐字段核对缺失、过期、待审机译和人工保护。实际改期一次，核对译文差异、术语和发布前提示。单独验证审校和强制覆盖的权限、确认与计费。

**验收与退路** 用一场改期验旧译文、撤回和人工保护。超预算停机译，手工审校继续。

**落点** [glossary](../server/src/domain/content/glossary.ts)、[settings](../server/src/domain/site/settings.ts)、[TranslationReadiness](../apps/admin/src/content/TranslationReadiness.tsx)　**回归** [translation](../server/test/translation.spec.ts)、[translation-e2e](../server/test/translation-e2e.spec.ts)、[translation-readiness.test](../apps/admin/src/content/translation-readiness.test.ts)

<a id="i02"></a>

### I02　工作区返回与连续批改

**范围** [B13](catalog.md#b13) [E11](catalog.md#e11)　**前置** [P01](#p01)

分别从待办进入报名和问询，办完后返回同一筛选、页码与行。教学按团队和重交队列接下一份，核对两位老师并发。切换账号、权限、赛事或校团时清空旧状态，不在地址栏或持久存储保留后台搜索正文。

**验收与退路** 切账号、换团和失权时清旧条件。比较错跳、漏批与单份用时，异常回当前有权列表。

**落点** [LazyPage](../apps/admin/src/LazyPage.tsx)、[InquiriesPage](../apps/admin/src/ecosystem/InquiriesPage.tsx)、[ReviewQueue](../apps/learn/src/components/teach/ReviewQueue.tsx)、[useListReturn](../apps/admin/src/useListReturn.ts)　**回归** [inquiries-e2e](../server/test/inquiries-e2e.spec.ts)、[homework-e2e](../server/test/homework-e2e.spec.ts)、[navigation-memory.test](../apps/admin/src/navigation-memory.test.ts)

<a id="i03"></a>

### I03　统计、变更影响和现场岗位

**范围** [B14](catalog.md#b14) [B16](catalog.md#b16) [D08](catalog.md#d08)　**前置** [P03](#p03)

按两次改期复验五个岗位的负责人状态、任务版本、原截止与当前赛期推算截止。生成时只补缺失项，已完成或已分派的任务不得被改写。用现场漏接情况决定替班和岗位回执。自动综述只供核对。

**验收与退路** 拿两次连续改期核清名单和去重。撤岗位追踪后队伍确认不变。年度对比只用完整周期。

**落点** [metrics-v2](../server/src/domain/ecosystem/metrics-v2.ts)、[event-operations](../server/src/domain/ecosystem/event-operations.ts)、[ops-digests](../server/src/domain/ecosystem/ops-digests.ts)　**回归** [metrics-v2-e2e](../server/test/metrics-v2-e2e.spec.ts)、[event-operations-e2e](../server/test/event-operations-e2e.spec.ts)

<a id="i04"></a>

### I04　本机草稿与学习记录

**范围** [E08](catalog.md#e08) [E13](catalog.md#e13)　**前置** [P12](#p12)

有丢稿证据才试跨刷新恢复，默认不落盘保存未成年人录制。选用后限定本人、期限、清除和重验权限。打卡与印章另按学习记录计算。

**验收与退路** 共享设备换号、过期与注销后无残留。停本机缓存仍可查服务端回执，打卡不改变排练点名。

**落点** [homework](../server/src/domain/courses/homework.ts)、[checkins](../server/src/domain/courses/checkins.ts)、[SubmitPanel](../apps/learn/src/components/homework/SubmitPanel.tsx)　**回归** [homework](../server/test/homework.spec.ts)、[checkins-e2e](../server/test/checkins-e2e.spec.ts)

<a id="i05"></a>

### I05　教学版本和个人走位表

**范围** [F06](catalog.md#f06) [F07](catalog.md#f07)　**前置** [P13](#p13)

核对许可来源、用途、团队和失权条件。用两版队形对照稳定队员编号，复核重复、缺员与席位变更。在工作稿与有权读取的队形课时按唯一席位编号抽查方向、单位和拍数。模拟切换课时、账号、版本与退课失权，不得保留原选择或失权内容。许可和教学版绑定未确认前只预检，负责人手工核版。

**验收与退路** 旧作业保留版本依据，失权只留获准说明。无 3D 时逐拍对照平面，错配回手工指定。

**落点** [timeline](../server/src/domain/courses/timeline.ts)、[rehearsals](../server/src/domain/ecosystem/rehearsals.ts)、[market-orders](../server/src/domain/ecosystem/market-orders.ts)、[RevisionPanel](../apps/learn/src/components/studio/drill/RevisionPanel.tsx)、[TeachingMappingPanel](../apps/learn/src/components/studio/drill/TeachingMappingPanel.tsx)、[PersonalCueSheet](../apps/learn/src/components/studio/drill/PersonalCueSheet.tsx)、[课时走位](../apps/learn/src/components/lesson/LessonCueSheet.tsx)　**回归** [market-timeline](../server/test/market-timeline.spec.ts)、[ecosystem-schools-e2e](../server/test/ecosystem-schools-e2e.spec.ts)、[teaching-mapping.test](../apps/learn/src/components/studio/drill/teaching-mapping.test.ts)、[personal-cues.test](../apps/learn/src/components/studio/drill/personal-cues.test.ts)、[课时授权和走位](../apps/learn/src/lib/lesson-cues.test.ts)

<a id="i06"></a>

### I06　指挥汇总

**范围** [F03](catalog.md#f03)　**前置** [P12](#p12)、[P13](#p13)

手工版本和席位可先用，自动关联教学版本再接 [I05](#i05)。按场次只读汇总分排、待核位置和缺员。按作业权限裁剪原因，每个数字回原范围名单，确认与点名仍走原接口。

**验收与退路** 同节目两次排练只换两人。改版只重置受影响者，排练负责人不得自动看学生原片。错误时回分表。

**落点** [rehearsals](../server/src/domain/ecosystem/rehearsals.ts)、[RehearsalPanel](../apps/learn/src/components/teams/RehearsalPanel.tsx)、[HomeView](../apps/learn/src/components/home/HomeView.tsx)　**回归** [homework-e2e](../server/test/homework-e2e.spec.ts)、[ecosystem-schools-e2e](../server/test/ecosystem-schools-e2e.spec.ts)

<a id="i07"></a>

### I07　合奏音轨对照

**范围** [F10](catalog.md#f10)　**前置** [S08](#s08)

选两条有权试听的分轨，对比原始、已有建议和手调。用足够的重叠时长与有效速度试听首尾八拍，标记两轨首尾各一个同拍位置。核对偏移差和跨度，排查漂移、剪切或标注误差，手动确认保存。

**验收与退路** 用相同速度、固定延迟、逐渐漂移和不足八拍的样本复验。缺少建议不生成伪值，素材撤权即停止访问，无法对照时保留单轨手调。

**落点** [cloud-band](../server/src/domain/courses/cloud-band.ts)、[CloudBandPanel](../apps/learn/src/components/camps/CloudBandPanel.tsx)、[BandAudition](../apps/learn/src/components/camps/BandAudition.tsx)、[band-audition](../apps/learn/src/lib/band-audition.ts)　**回归** [cloud-band-input](../server/test/cloud-band-input.spec.ts)、[cloud-band-e2e](../server/test/cloud-band-e2e.spec.ts)、[band-audition.test](../apps/learn/src/lib/band-audition.test.ts)

<a id="i08"></a>

### I08　年度档案与评选

**范围** [G08](catalog.md#g08) [G09](catalog.md#g09)　**前置** [O11](#o11)

跨学期数据完整后先出内部核对稿。校友与毕业声明重新核权，评选另验利益披露、异常票和争议。

**验收与退路** 离校即时撤权，公开报告可撤，不影响个人证明和原赛季成绩。

**落点** [alumni](../server/src/domain/ecosystem/alumni.ts)、[annual-reviews](../server/src/domain/ecosystem/annual-reviews.ts)、[industry-reports](../server/src/domain/ecosystem/industry-reports.ts)、[elections](../server/src/domain/ecosystem/elections.ts)　**回归** [alumni-e2e](../server/test/alumni-e2e.spec.ts)、[annual-review-e2e](../server/test/annual-review-e2e.spec.ts)、[industry-reports-e2e](../server/test/industry-reports-e2e.spec.ts)、[elections-e2e](../server/test/elections-e2e.spec.ts)

<a id="special"></a>

## 专项交付

[S01 商户收款和原路退款](#s01) · [S02 代收与分账](#s02) · [S03 买方许可与作品下载](#s03) · [S04 音视频课堂](#s04) · [S05 伴学与转交老师](#s05) · [S06 课堂频道与私聊](#s06) · [S07 场次评审与执裁](#s07) · [S08 云合奏与成片](#s08) · [S09 专家看片会](#s09) · [S10 招募与投递](#s10) · [S11 独立客户端和大型活动](#s11)

<a id="s01"></a>

### S01　商户收款和原路退款

**范围** [H02](catalog.md#h02)　**前置** [O13](#o13)

逐业务、商户和渠道用获批小额实单验签、超时、重复与乱序回调、差额、取消、原路退款及日结。接单前核对授权范围和异常处理人。

**验收与退路** 账实一致才开该渠道。异常暂停支付发起，保留回调核实、退款和历史查询。

**落点** [online-boundary](../server/src/domain/payments/online-boundary.ts)、[payments](../server/src/domain/payments/payments.ts)、[statements](../server/src/domain/payments/statements.ts)　**回归** [payment-gateways](../server/test/payment-gateways.spec.ts)、[payments-e2e](../server/test/payments-e2e.spec.ts)

<a id="s02"></a>

### S02　代收与分账

**范围** [H06](catalog.md#h06)　**前置** [S01](#s01)

先验平台通用收款户、实际手续费、原单分账、冻结和释放。撮合代收另接 [O17](#o17)，确认履约节点、资金指令和争议规则，再演练部分退款、结算重试、跨期差异与重复提交。

**验收与退路** 每笔能对到原单与受益方，异常冻结结算，保留人工处理与线下撮合。

**落点** [matching-deals](../server/src/domain/ecosystem/matching-deals.ts)、[settlements](../server/src/domain/ecosystem/settlements.ts)、[settlement-worker](../server/src/domain/ecosystem/settlement-worker.ts)　**回归** [settlements-e2e](../server/test/settlements-e2e.spec.ts)、[platform-finance-e2e](../server/test/platform-finance-e2e.spec.ts)

<a id="s03"></a>

### S03　买方许可与作品下载

**范围** [H09](catalog.md#h09)　**前置** [P07](#p07)、[O18](#o18)

核对已发布团队、赛季与成员或管理资格。先用合成订单验证许可和撤权。当前支付关闭时零价新购也会被拒。真实购买另过 [S01](#s01)，付费发行再过 [S02](#s02) 通用结算，无须启用撮合。锁定版本和用途，验证原买家下载、退款失权及作者结算。用带许可文件试再次上架，服务端必须拒绝。

**验收与退路** 先单独拦新订单，再验原买家实时鉴权下载、创作和月结。关 `market` 或将购买策略设为 `OFF` 都可能阻断已购下载，不能替代关新单。未隔离前暂缓销售。

**落点** [market-orders](../server/src/domain/ecosystem/market-orders.ts)、[market-download](../server/src/domain/ecosystem/market-download.ts)、[market-access](../server/src/domain/ecosystem/market-access.ts)、[market-royalties](../server/src/domain/ecosystem/market-royalties.ts)　**回归** [market-e2e](../server/test/market-e2e.spec.ts)、[market-timeline](../server/test/market-timeline.spec.ts)

<a id="s04"></a>

### S04　音视频课堂

**范围** [E16](catalog.md#e16)　**前置** [O09](#o09)

在获批的测试构建中核对客户端媒体开关与房间票据，验证先连接、后独立启用麦克风与摄像头，观众不能发布。测试连麦、下麦、换老师、权限过期、弱网重连、离页释放、录制同意、回看和峰值费用。

**验收与退路** 按房间停音视频，退到同步课件，关回放后复查旧地址。真实媒体链路独立验收。

**落点** [LiveMediaPanel](../apps/learn/src/components/live/LiveMediaPanel.tsx)、[会话管理](../apps/learn/src/lib/live-media.ts)、[客户端适配](../apps/learn/src/lib/trtc-media-client.ts)、[live-access](../server/src/domain/ecosystem/live-access.ts)、[live-recordings](../server/src/domain/ecosystem/live-recordings.ts)、[live-rules](../server/src/domain/ecosystem/live-rules.ts)　**回归** [会话生命周期](../apps/learn/src/lib/live-media.test.ts)、[客户端模拟](../apps/learn/src/lib/trtc-media-client.test.ts)、[trtc-live](../server/test/trtc-live.spec.ts)、[入场凭证与排队](../server/test/live.spec.ts)、[live-e2e](../server/test/live-e2e.spec.ts)

<a id="s05"></a>

### S05　伴学与转交老师

**范围** [E18](catalog.md#e18) [E17](catalog.md#e17)　**前置** [P11](#p11)

学生从已完成的问答勾选两条，核对接收老师和预览后转交。再追问一条、调换老师、撤权、切账号并让会话过期。在老师端和获授权后台分别确认范围固定，历史缺少范围的任务隐藏。模型接入另验课程依据、预算、停用和人工答疑。

**验收与退路** 继续追问不进入旧任务，转团、撤权和删除均失效。范围失守即停转交，人工答疑仍可用。

**落点** [companion](../server/src/domain/ecosystem/companion.ts)、[companion-sources](../server/src/domain/ecosystem/companion-sources.ts)、[CompanionView](../apps/learn/src/components/companion/CompanionView.tsx)、[HandoffPanel](../apps/learn/src/components/companion/HandoffPanel.tsx)、[companion-handoff](../server/src/domain/ecosystem/companion-handoff.ts)　**回归** [companion](../server/test/companion.spec.ts)、[companion-e2e](../server/test/companion-e2e.spec.ts)、[dashscope-companion](../server/test/dashscope-companion.spec.ts)、[companion-handoff.spec](../server/test/companion-handoff.spec.ts)、[handoffs.test](../apps/learn/src/lib/handoffs.test.ts)

<a id="s06"></a>

### S06　课堂频道与私聊

**范围** [F11](catalog.md#f11) [F12](catalog.md#f12)　**前置** [P07](#p07)、[O10](#o10)

现有团队范围仍允许成员发言。先补仅在任教师可发的服务端策略，显式关闭两类私聊，再验入退团、禁言、举报、留存和失败送达。私聊独立审批对象范围与未成年人保护，再验屏蔽、退群和申诉。

**验收与退路** 可单停私聊或全停即时通信。重要业务仍有站内任务和可追记录。

**落点** [im-access](../server/src/domain/ecosystem/im-access.ts)、[im-rules](../server/src/domain/ecosystem/im-rules.ts)、[im](../server/src/domain/ecosystem/im.ts)　**回归** [im](../server/test/im.spec.ts)、[im-e2e](../server/test/im-e2e.spec.ts)、[tencent-im](../server/test/tencent-im.spec.ts)

<a id="s07"></a>

### S07　场次评审与执裁

**范围** [D15](catalog.md#d15)　**前置** [P05](#p05)

仅在赛制要求时作为 [P10](#p10) 发榜前置。按场确认双人互斥、暂定与正式榜、逐项计分、锁分、重开及离线补录，分开记录两人决定。

**验收与退路** 模拟一人掉线和两人冲突。未达强制规则时停发，保留工作稿，由赛方核准备选流程。

**落点** [results](../server/src/domain/results/results.ts)、[result-revisions](../server/src/domain/results/result-revisions.ts)、[inquiries](../server/src/domain/ecosystem/inquiries.ts)　**回归** [result-revisions](../server/test/result-revisions.spec.ts)、[results-e2e](../server/test/results-e2e.spec.ts)、[inquiries-e2e](../server/test/inquiries-e2e.spec.ts)

<a id="s08"></a>

### S08　云合奏与成片

**范围** [F09](catalog.md#f09) [F08](catalog.md#f08)　**前置** [P07](#p07)、[O09](#o09)

只复用 [O09](#o09) 的挑战能力，检查 `learning` 与 `cloudBand`、团队、声部或营的范围、当前成员资格。先用合成文件验证成片只允许负责人和本人音轨当前入选者观看，再开放分轨录制、选轨、合成、失败重算及配额。单独核准分轨、成片与撤回，[O08](#o08) 只复用设备和撤回测试。未成年人适用授权未验前限合成或获准成人样本。

**验收与退路** 未入选、撤回、退团、过期和旧链接均拒绝。出错先撤片并停合成，回收临时分轨。

**落点** [cloud-band](../server/src/domain/courses/cloud-band.ts)、[BandRecorder](../apps/learn/src/components/camps/BandRecorder.tsx)、[CloudBandPanel](../apps/learn/src/components/camps/CloudBandPanel.tsx)　**回归** [cloud-band-input](../server/test/cloud-band-input.spec.ts)、[cloud-band-renderer](../server/test/cloud-band-renderer.spec.ts)、[cloud-band-e2e](../server/test/cloud-band-e2e.spec.ts)

<a id="s09"></a>

### S09　专家看片会

**范围** [G04](catalog.md#g04)　**前置** [O10](#o10)

按场确认片源、投稿、讲评可见人群和撤稿。同步场次加 [O09](#o09) 课件入场，另验经核准的投稿播放与失权。逐项核实报名、同步播放、断线和结束访问。需要实时音视频才加 [S04](#s04)。

**验收与退路** 片源失权立即撤下，保留获准的文字讲评，回放独立审批。

**落点** [clinics](../server/src/domain/ecosystem/clinics.ts)、[clinic-live](../server/src/domain/ecosystem/clinic-live.ts)　**回归** [clinics-e2e](../server/test/clinics-e2e.spec.ts)、[clinic-ai](../server/test/clinic-ai.spec.ts)

<a id="s10"></a>

### S10　招募与投递

**范围** [G10](catalog.md#g10)　**前置** [P06](#p06)

乐团接 [P07](#p07)，机构接 [O12](#o12)。验发布人资质、年龄限制、接收范围、材料留存、撤回和到期。岗位截止与附件访问到期分开验。离职、账号切换和错收件人逐项复验。

**验收与退路** 有异议先停岗位和文件访问，通知已投递者，保留获准审计。

**落点** [opportunities](../server/src/domain/ecosystem/opportunities.ts)、[opportunity-rules](../server/src/domain/ecosystem/opportunity-rules.ts)　**回归** [opportunities-e2e](../server/test/opportunities-e2e.spec.ts)

<a id="s11"></a>

### S11　独立客户端和大型活动

**范围** [G14](catalog.md#g14)　**前置** [P04](#p04)

根据微信内失败率、复访、合同目标分开评估客户端和并发活动。先定平台、峰值、费用上限、支持周期和退出条件，再做最小原型、兼容测试与压测。

**验收与退路** 按目标平台或活动独立签收。未达标保留网页和限流排队方案，不预报未经验证的容量。

**落点** [SiteHeader](../apps/web/src/components/layout/SiteHeader.tsx)、[openapi](../contracts/openapi.json)　**回归** [peak-load-e2e](../server/test/peak-load-e2e.spec.ts)
