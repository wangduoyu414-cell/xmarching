# XMarching 现在怎么用

**本页说明本地验收版已实现的体验。** 页面能打开、账号有权操作、业务已向公众开放是三件事。选入口看下表，逐项核对交付范围看[功能清单](catalog.md)，目标环境、真实材料与外部服务的开放条件看[发布说明](release.md)。

| 我想做什么 | 从哪里开始 | 谁接手 |
| --- | --- | --- |
| 查赛历、看节目、选课、查成绩 | 官网「赛事」「社区」「学堂」和赛季回顾 | 访客可看公开内容。需要报名、登记、收藏、购买时登录 |
| 报名、缴费、确认改期 | 从官网赛事详情报名，到「我的 → 报名记录」跟进 | 提交报名的账号办理，赛事人员在后台审核 |
| 入团、跟练、交作业、回复排练 | 学堂 `/learn` → 学习或乐团 | 学员处理自己的任务，老师在教学工作台点评 |
| 看孩子的练习、决定是否录制或购买 | 学堂「我的」→ 孩子与监护授权 | 孩子与家长各用自己的账号，按事项确认 |
| 带团、编队形、接需求 | 学堂管理、创作或机构工作台 | 按当前有权管理的学校、乐团、作品或机构操作 |
| 发内容、处理报名、修订成绩、管订单 | 独立后台 | 管理员按岗位授权，前台账号不能直接进入 |

## 一　同一个品牌，三个入口

官网和学堂共用前台账号与登录状态。官网路径带语言前缀，下文省略该前缀，例如简体中文赛历是 `/zh-cn/season`。官网支持[简体中文、繁体中文、英语、日语、韩语、西班牙语、法语、德语](../apps/web/src/i18n/routing.ts)，切换菜单取决于已启用语言。界面译文与运营录入的文章、赛事、课件译文各自维护。学堂使用中文，路径统一从 `/learn` 开始。后台有独立登录入口、[管理员账号](../server/src/domain/auth/admin-auth.ts)和角色权限，官网与学堂不设后台快捷入口。

**官网保留日场首页。** [主导航](../apps/web/src/components/layout/SiteHeader.tsx)依次为首页、赛事、学堂、社区、名人堂、文创、关于我们。「学堂」打开官网介绍页 `/learning`，「进入学堂」直达学习区。首页保持看台视角、球场主图、码线和原有十个模块的顺序。

| 首页位置 | 看什么 | 内容从哪里来 |
| --- | --- | --- |
| 1–3 | 看台首屏 → 焦点轮播 → 五个内容入口 | 主图可配图片、人物点位、镜头和图注。访客可切换声部镜头，标出队员并看变阵。轮播可配图与链接。五个入口分别通往赛事、学堂、社区、名人堂、关于我们 |
| 4–6 | 近期赛事 → 赛季回顾 → 最新资讯 | 取赛事、作品与文章数据。没有近期赛事时可展示最近结束的比赛，季历读取失败仍可进入赛历 |
| 7–10 | 走进实训基地 → 联盟故事 → 名人堂 → 合作与交流 | [基地三联照](../apps/web/src/components/home/EducationGlimpse.tsx)和联盟故事使用固定素材与文案，名人堂与合作区使用精选人物、合作方等资料 |

没有轮播或合作内容时相应区域可以隐藏。缺少可用自定义主图时沿用内置球场。换图不会改变[首页结构与顺序](../apps/web/src/components/home/home.test.tsx)。对外名称写作 **XMarching**，中文全称用「XMarching 国际行进艺术联盟」。[官网](../apps/web/src/app/globals.css)与[学堂](../apps/learn/src/app/globals.css)沿用纸白底、白卡、蓝墨字，朱红、藤黄、石青、石绿分别对应打击乐、铜管、旗舞、指挥。题名和正文用黑体，拍号、成绩、金额突出数字。官网留出影像和档案阅读空间，学堂手机用底栏，桌面用侧栏，课时与工作台给练习和编辑留出空间。

## 二　学生入团，家长处理授权

1. **先有自己的账号。** 成人可用手机或邮箱验证。未满 18 岁走[学生注册](../apps/web/src/components/account/RegisterForm.tsx)，填写昵称、出生日期、登录名、密码并确认协议。低于 14 岁或站点设定的更高监护门槛时，须由监护人确认并提供短信验证码。若站点禁止该年龄段注册，仍按限制执行。达到自验年龄的学生可用本人手机或邮箱。学生不能自行修改出生日期，报名或发起支付时缺姓名须先补齐。
2. **再看入团结果。** 从 `/learn/join/[code]` 进入，已有账号登录，新学生可带邀请码注册。按[邀请规则](../server/src/domain/ecosystem/team-invites.ts)直接入团或等负责人审核。邀请码控制入团，不能把全站注册限制为仅受邀者可用。
3. **家长与孩子另行绑定。** 注册短信只确认注册，家长手机号可以用于相应学生账号的找回。孩子从学堂「我的」出示一次性二维码，家长登录后扫码、选择关系，孩子再回[「让家长绑定我」](../apps/learn/src/components/me/GuardianInvite.tsx)核对身份。绑定生效后，家长在 `/learn/children` 查看获准的周报、处理待办、调整可设的隐私项。
4. **逐项做决定。** 跟练镜、原始录音、本次作业录制、购课、作品许可、机会投递分别核权。需家长同意时，只认当前有效关系和对应请求。换了作业版本、购买报价或授权对象，要重新核对。家长同意购课后，仍由学员本人下单获权。[授权匹配规则](../apps/learn/src/lib/guardians.ts)会核对套餐期限、金额、版本或指定乐团与赛季。

[学堂首页](../apps/learn/src/components/home/HomeView.tsx)随主身份变化。学员先看接着学和今日练习，家长先看孩子，老师看待批作业，机构成员看需求。切换身份改变常用入口。专家、评委需邀请认证，管理校团还要有有效范围角色。进入 `/learn/manage` 时，明确指定的学校或乐团若已失效，须[重新选择](../apps/learn/src/components/manage/manage-scope.ts)，系统不会把该操作转到另一团。教学页 [TeachHome](../apps/learn/src/components/teach/TeachHome.tsx) 在指定的目标失效、为空或相互冲突时也要求重新选择。

**同一账号查看进度。** [官网个人中心](../apps/web/src/components/account/MemberTasks.tsx)和[学堂「我的」](../apps/learn/src/components/me/MemberTasks.tsx)都有「我的进度」。官网先看报名和通知，学堂先看待练习与老师反馈。两边都能按开关查看最近一笔报名、商城或学堂订单和留言。点击后进入原业务详情，返回时回到发起端的进度区。退回重练可以同时出现在练习和反馈中，已过期、已线下完成的练习不催办。单项失败可单独重试，停用项目隐藏。切换账号后重新查本人的记录。

## 三　从一节课到一场排练

### 找课、试学与继续练习

官网 `/learning` 提供课程介绍、培训研学和建团指南。整课推荐要求服务端[逐课判定达标](../server/src/domain/courses/catalog-readiness.ts)，包括封面、难度、简介、时间轴和至少五个不同的 60–180 秒视频，视频须有练习要点、常见错误且时长匹配。介绍页推荐试练还要核对所属课程。首页五个入口里的免费单节体验按单节条件选取。目录为空仍可去 `/learn/courses`，实际可学范围取决于课时开放条件、本人权益和媒体状态。

学员可续播、按段练习、看 3D 示范或队形，日常打卡、参加学习营与挑战。视频进度记录看到哪里。跟练镜只在本机显示画面，按同步播放时长记完成度，不评价动作对错。[八拍练习](../apps/learn/src/components/lesson/RhythmPractice.tsx)仅在有线耳机回声校准与回环通过，且采样率、收音方式匹配时评估逐拍早晚。其余仅评本机稳定度，普通练习不保存原录音。若另行启用原音上传，按[设备与授权策略](../server/src/domain/courses/assessment-access.ts)另行判断。

### 老师布置、学生提交、老师复核

| 场景 | 操作和结果 |
| --- | --- |
| 定目标 | 老师从 `/learn/teach` 选择有权教学的范围，可指定段落、起止拍、重点拍和速度。学生从作业进入对应课时看目标，直接打开课时不附带个人作业 |
| 选录制或线下 | 要求[本次录制授权](../server/src/domain/courses/homework-recording-access.ts)的音视频作业，需授权学生可在申请前选线下。发出申请后等家长决定。家长可同意或改选线下示范，老师另行核对线下完成情况，不生成录像提交。新收件关联当次授权，明确解除绑定后停止读取关联原件和点评，重新绑定不会恢复。私有链接仍按已签发的原期限过期 |
| 点评和重交 | 老师慢放、选主点评、标记拍点并退回。本页中断后先查询同一提交的收件结果，重试复用已完成的上传。切账号或切任务不复用上次暂存。学生从通知回到对应作业和点评复练、重交。按拍定位需标首拍、段落、拍号和匀速。首交退回后可重交一次，新片另标或手动定位。原片过期只留可见说明 |
| 复核和跟进 | 老师[对比两次提交](../apps/learn/src/components/teach/ReviewComparison.tsx)，一次只播放一路。可记「落点改善」「仍需练习」「无法判断」，后两项分别跟进分排或当面核对。按原团队和筛选条件衔接下一份，跟进不增加提交次数 |

### 负责人安排排练，队员分别回复

负责人在 `/learn/teach` 选有权管理的团队，填写排练时间、地点、节目、版本名和每人的位置，核对名单后通知。队员从乐团或消息进入[排练面板](../apps/learn/src/components/teams/RehearsalPanel.tsx)，可以同时回复「位置已确认」和「不能到」。改时间或地点需要重新回复出席，改标题或节目需全员重认位置，只改个人位置仅重置受影响的人。仅改版本名可保留位置确认。开排后的实际点名、请假审批、练习打卡和作业复核各自记录。 从教学链接进入时，失效、空值或相互冲突的目标要求重选。负责人可查看待确认和缺员汇总后核对相应成员。

[队形编辑器](../apps/learn/src/components/studio/drill/DrillEditor.tsx)需要可用的创作者档案和 `market` 开关。编导在 `/learn/studio/drill` 编辑队形，可预览、比较版本、定位缺点位、距离或速度预警并撤销修改。预警不自动改稿。[本机版本](../apps/learn/src/components/studio/drill/drill-revisions.ts)按账号和作品隔离，仅在当前浏览器保存。排练版本名与席位由负责人填写，保存草稿不会自动向全团更新教学内容。 [席位核对](../apps/learn/src/components/studio/drill/TeachingMappingPanel.tsx)仅对本人自有工作稿按稳定编号预检重复和缺失，拒绝带许可标记的购买副本。预检不会生成教学授权版本。[个人走位表](../apps/learn/src/components/studio/drill/PersonalCueSheet.tsx)在编导工作稿页从同一时间轴取得席位、拍数与方向。已获授权的[队形课时](../apps/learn/src/components/lesson/LessonCueSheet.tsx)也可以从已下发的时间轴选择唯一席位编号，不读取私人名单。课时或版本变化后重新选择，失去课时权限后隐藏。表格计算不依赖 WebGL。

### 同步课堂、伴学与云合奏

- **同步课堂**在 `/learn/live` 支持签到、同步 3D 课件、审核后展示的弹幕和随堂测。[课堂界面](../apps/learn/src/components/live/LiveRoomView.tsx)默认使用同步课件。[音视频组件](../apps/learn/src/components/live/LiveMediaPanel.tsx)仅在启用后按需加载腾讯实时音视频客户端。连接、打开麦克风、打开摄像头分别由用户确认。当前开关关闭，真机、实际票据和录制须按 [S04](plan.md#s04) 验收。
- **AI 伴学**依据有权阅读的课时要点和公开知识卡回答，标注来源。通用问答不转交。课时会话在[转交预览](../apps/learn/src/components/companion/HandoffPanel.tsx)显示最近 100 轮，学生勾选已完成的问答和可接收的老师。首位老师办理，获授权运营人员可以核对或在所选名单中转派。[服务端](../server/src/domain/ecosystem/companion.ts)只按固定的消息编号读取，继续追问不会加入。过期、失权、缺少明确范围的旧任务限制访问。真实接入按 [S05](plan.md#s05) 另验。
- **云合奏**在团队、声部或学习营的合奏挑战里异步收分轨。成员提交时确认分轨权利，与单次作业的监护授权分开。负责人选轨、试听、调整偏移和音量，再触发合成。偏移建议由负责人决定是否采用。[成片可见范围](../server/src/domain/courses/cloud-band.ts)由服务端核对。除有管理权限者外，成员只能在线播放实际采用自己当前有效分轨版本的成片。撤回后重传不会恢复旧片权限。页面不提供成片下载，浏览器无法保证阻止录屏。 [参考轨对照](../apps/learn/src/components/camps/BandAudition.tsx)可切换原始、已有建议和手调，按共同可播放区间试听首尾八拍。人工标记两轨的同一首拍、尾拍后，对比所需的偏移和跨度。结果供粗听复核，保存仍由负责人确认。

## 四　从一场赛事到正式成绩

**看赛历和报名。** 官网 `/season` 进入赛事，日程按举办地时区显示。赛事可提供联系、外部报名或本站在线报名。本站入口还看站点设置、开放时段和赛事状态。报名账号填写组别、人数、队伍、领队、节目与资料，核对报价后提交。培训和研学从对应文章报名，另有[受理规则](../server/src/domain/enrollments/enrollments.ts)。外部渠道名单不会自动生成站内回执。

**审核与缴费。** 在官网「我的 → 报名记录」查看进度。待审可修改，未通过可修改重提。免费场次审核通过即确认，收费场次还要在期限内完成缴费。订单关闭后才收到款项需核对，原名额不会自动恢复。

**报名与公开分开。** [审核](../server/src/domain/registrations/transitions.ts)新建的团队处于草稿状态，既有档案保留原文。报名资料不自动补进公开照片、简介或成员身份。新队照按私有附件保存。获授权人员在[报名页](../apps/admin/src/events/RegistrationPublication.tsx)核对队名和依据后，可允许该场只展示队名或撤回许可。仅队名的记录不链接队伍详情，不从这条报名派生节目或参演者。撤回后公榜隐藏该关联，原成绩保留。既有独立公开档案及历史公开图片按[验收清单](release.md)复核。

**改期与确认。** 学堂 `/learn/events` 看本团赛事与赛季清单。场次增删改按公共或指定队伍范围生成[变更记录](../server/src/domain/events/schedule-changes.ts)，纯排序不触发确认。原报名账号在官网报名详情逐场核对前后变化，可跳回公开日程。领队署名、消息已读均不能代替账号确认。新变更需重新确认，已被替代的版本和归档赛事只读。后台只把仍可确认且尚未通知的记录列入提醒候选。 后台可预览五类岗位现有任务、负责人状态、原截止和按当前赛期计算的截止。补缺不会改写已分派或已完成的任务。

**录入与更正。** 后台「赛事与成绩 → 成绩」按赛事打开[工作区](../apps/admin/src/management/results/ResultsDesk.tsx)。已发榜后导入 Excel 先形成工作稿，核对有效行、错误行和保留行。手工修改可存稿或核对差异、填写公开更正说明并确认后直接发布，无强制双人审批。旧窗口遇版本冲突须重载。草稿可放弃，公开页只显示正式结果。[公榜](../server/src/domain/results/rankings.ts)还会筛选已发布的队伍，录入成绩本身不要求站内报名。发布修订保留同组同队的原成绩编号和首次公布时间。公开说明须剔除个人资料和私有证据。

**看榜。** 赛事成绩见 `/events/[slug]/results`。赛季回顾中的[官方榜](../server/src/domain/results/official-ranking.ts)每团同场取最高分，按配置比较最近成绩或最近至多三场的平均分，均分保留三位小数，同分并列。人气票与点赞各自成榜。

**发起问询。** 成年领队须同时具有本团有效管理员角色和领队认证，本团报名已确认且有已公布成绩，才能在开放期内从学堂赛事页提交[私密问询](../server/src/domain/ecosystem/inquiries.ts)。更正不重启问询期。学堂按北京时间显示答复期限。原问题、附件和答复限有权人员查看，赛季结束后可另发经审核的匿名汇总。

## 五　公开档案、社区和消息

访客可从官网搜索、乐团、节目和作品页追踪公开的赛季、人员署名、成绩与关联资料，也可浏览机构、装备、名人堂和年鉴。认领、确认个人署名、管理履历与证明在学堂办理。履历导出和对外展示分别控制，[核验页](../apps/learn/src/components/records/ResumeView.tsx)能否关联公开人物页还取决于条目及人物页的可见性。

官网社区可读已公开的问题、知识卡、专题、看片会和机会，提问、回答、参与看片会或投递会转到学堂。分区版主按范围审帖，提问人可采纳，读者可举报，作者可查处理记录并申诉。知识卡和专题由编辑另行整理发布。公开讨论不会自动成为正式成绩问询。

站内通知可从官网「我的」或学堂「消息」查看，按链接回到原业务。全部已读只清通知未读状态。频道与私聊另受即时通信服务、成员资格和发言策略限制。家长决定、报名确认和老师复核均须在对应页面完成。

## 六　会员、购买和机构合作

| 场景 | 用户获得什么 | 关键边界 |
| --- | --- | --- |
| 联盟会员 | 官网「关于我们 → 加入我们」登记，在「我的 → 会员登记」看审核与有效状态 | 前台注册、联盟会员、学堂学习权益、机构会员分别管理 |
| 学习开通 | 学堂按本人权益学习，可用兑换码、团体开通或适用课包 | 按受益人、套餐、期限核对。策略要求家长同意时，购课请求只适用于当次报价，已使用的同意不能重复下单 |
| 文创实物 | 官网 `/shop` 选规格、填地址，订单里跟踪履约 | 仅咨询模式不接新单，实付环境下旧单也无法发起新支付。单关线上支付时，线下确认模式仍可形成订单 |
| 作品市场 | 创作者送审上架，买家在 `/learn/market` 选乐团，页面取当前赛季。[下载](../server/src/domain/ecosystem/market-orders.ts)只对原购买账号开放，核对已支付状态、当前团队资格、创作者和适用的监护同意 | 未成年人须请家长同意。带 `xmarchingLicense` 的时间轴可在授权范围内预览、制课，禁止以新作品再次上架。[文件标记](../server/src/domain/ecosystem/market-watermark.ts)不能代替人工权属核验 |
| 招募与投递 | 发布方查看投递、决定入围或录用，投递人查进度 | [未成年人投递](../server/src/domain/ecosystem/opportunity-rules.ts)限本人所在乐团或所属学校的乐团发布、且接受未成年人的招募或选拔营，须家长同意。附件和履历快照不作为公开招募内容 |
| 机构与需求 | 机构中心按角色和套餐管理成员、产品、报价与账单。校团可发需求、比较报价、定标和评价 | [撮合成交与平台代收](../apps/learn/src/components/matching/DealView.tsx)分开。前者双方确认完成，后者还涉及付款、交付、确认、争议处理与结算 |

## 七　运营能改什么，哪些改动需要开发

甲方用 [日常内容编辑](../apps/admin/src/pages/DailyContentPage.tsx) 办理日常图文。交付方分配 `DAILY_EDITOR` 或 `DAILY_PUBLISHER`，按[字段与页面范围](../server/src/domain/content/editor-policy.ts)限制新闻、关于介绍、主图、社媒与联系信息、赛事和文创图文。登录策略、协议、价格、赛程、名额、收件规则和上下架状态另行授权。受限账号可以上传自己的图文素材，不能改全站图片描述。交付方维护系统，业务负责人确认授权、收费及对外承诺。

[赛事图文审核](../apps/admin/src/events/EventDraftDialog.tsx)可从日常编辑或赛事列表进入。已发布、已归档赛事分开保存名称、摘要、介绍和封面改稿，列表可看待审标记。具备 `event:publish` 的人员核对预览后可以应用或退稿，归档状态保持不变。编辑时若原文或改稿已更新，先复制本地修改、重读再核对。赛程、费用、名额和报名规则仍从赛事业务入口办理。

已发布新闻可用[独立改稿](../apps/admin/src/content/ArticleDraftDialog.tsx)保存图文，公开页仍沿用原稿。核对原版本与改稿版本后再应用，放弃改稿不会改变线上内容。列表标出待审稿，暂未启用的语言仍保留原文。文章与介绍单页的受限发布要提交已核对的版本。别人保存新稿后，旧确认将被拒绝。多语编辑可核对缺项、源文过期和人工审校状态，强制覆盖需要单独确认。[后台返回记录](../apps/admin/src/navigation-memory.ts)在当前会话内按身份、权限和范围恢复报名、问询及待办列表条件，搜索内容不进入地址栏。

[后台菜单](../apps/admin/src/menu.tsx)按七个域组织。具备运营台权限的账号登录后优先看待办，其他账号按权限看仪表盘或功能导览。下表是后台整体能力，单个岗位能看到哪些菜单，能否读写、导出和发布，分别受权限约束。

| 后台一级域 | 可维护或处理的内容 |
| --- | --- |
| 运营台 | 待办分派、处理和重开，查看报名、订单、留言等待处理入口及统计。业务结论回对应模块核实 |
| 官网与内容 | 首页主图、轮播、合作方、社媒、单页协议、文章与分类、内容关联和推广 |
| 赛事与成绩 | 赛季、赛事、报名、值守、清单、成绩与问询、队伍、作品、投票、赛后内容包和年鉴 |
| 学堂与直播 | 课程与课时、工坊、测评、作业、课程开通和订单、营与挑战、培训报名、同步课、伴学转交与频道 |
| 社区与档案 | 分区问答、知识卡与专题、人物节目、认领认证、学校与监护、装备、联盟会员、基地、名人堂、留言与订阅 |
| 交易与财务 | 商品、订单、营收、币种与汇率、作品市场、投递与需求、机构套餐、收款结算 |
| 系统与权限 | 管理员、角色和日志，功能与策略、审核治理、站点、客服、语言、术语翻译、素材与通知模板 |

**页面固定结构由代码维护。** 后台能更新资料、配置已支持的规则、指定发布状态。首页模块增删排序、导航结构、固定界面文字、新语言适配、交互流程、权限算法和新支付渠道需要开发。富文本、图片与翻译内容还须在实际展示语言和设备上核对。

**服务端决定能否办理。** [生态功能开关与分层策略](../server/src/domain/ecosystem/policy.catalog.ts)和[站点设置](../server/src/domain/site/settings.dto.ts)分别管理。功能列表暂时读不到时，学堂部分入口仍会显示。即时通信和 AI 伴学依赖相应服务，支付未接通时，学习、市场等仍可保留浏览或免费内容。[服务依赖](../server/src/domain/ecosystem/feature-availability.ts)与真实短信、邮件、媒体、支付回调、结算的验收要分别核实。

**小范围试用。** [试用范围](../server/src/config/intake.ts)可设公开读、指定既有用户写及截止时间，社区可单独只读，发帖、回复、互动和社区图片上传同受限制。[收费入口](../server/src/domain/orders/intake.ts)按业务单独停接新单，保留其他业务与已获权益。总开关及购买策略可能同时限制下载，停接新单应使用专用配置。[办理提示](../packages/api-types/src/intake.ts)读取当前会话的可用状态，提示注册、新购和社区限制。具体值和验证顺序见[运维手册](../deploy/OPERATIONS.md)。

**三端通过链接、会话与接口协作。** 官网和学堂各自渲染页面，后台单独构建。公共能力通过[接口类型](../packages/api-types/)、[社区组件](../packages/community-ui/)、[图片编辑](../packages/image-editor/)和[时间轴](../packages/timeline/)共享。服务端维护业务状态、文件访问与审计。涉及接口字段的改动由服务端定义，再同步[接口规范](../contracts/openapi.json)与类型。代码依赖范围见[模块边界检查](../scripts/module-boundaries.mjs)。

<a id="boundaries"></a>

## 八　模块边界与数据归属

| 需要改变什么 | 负责决定的模块 | 其他端怎么接手 |
|---|---|---|
| 公开展示与入口 | [官网首页](../apps/web/src/app/[locale]/page.tsx)组织原有模块。[入口回归](../apps/web/src/components/home/home.test.tsx)约束顺序与空内容 | 官网与学堂共享会员会话，经 `/learn` 跳转。官网不导入学堂组件，后台独立登录。介绍页整课推荐与公开单节体验条件分开。[官网回跳](../apps/web/src/lib/public-return.ts)和[学堂回跳](../apps/learn/src/lib/session.ts)按入口保留必要参数。课程方向、活动分类与教学目标可由[联调脚本](../scripts/journey-check.mjs)复测 |
| 学生注册与监护 | [账号](../server/src/domain/auth/user-auth.ts)核注册及身份。作业的[录制授权](../server/src/domain/courses/homework-recording-access.ts)另核监护关系、版本和选择 | [注册表单](../apps/web/src/components/account/RegisterForm.tsx)不替家长授权。[学堂](../apps/learn/src/components/homework/RecordingDecision.tsx)可以询问或提供线下方式，最终提交重新核权 |
| 当前学校、乐团、老师身份 | [管理范围选择](../apps/learn/src/components/manage/manage-scope.ts)只筛有效角色、生成组合键并解析用户选择。[页面](../apps/learn/src/components/manage/ManageHome.tsx)负责状态和切换 | 管理页明确目标失效时要求重选，首次无目标才取默认项。教学页另见 P07。账号、学校、乐团切换清理表单。界面选择不能给用户增权 |
| 练习与点评 | [时间定位](../apps/learn/src/lib/review-timing.ts)决定展示区间、能否按拍比较。[作业服务](../server/src/domain/courses/homework.ts)决定次数、状态、过期处理和复核 | [比较视图](../apps/learn/src/components/teach/ReviewComparison.tsx)同时只播放一路。老师的结论独立于排练出勤，过期后不从旧地址取媒体 |
| 站位与队形检查 | [时间轴包](../packages/timeline/src/index.ts)解释采样。[队形预警](../apps/learn/src/components/studio/drill/drill-warnings.ts)按同一坐标求距离、速度和缺点位。[展示组件](../apps/learn/src/components/studio/drill/DrillWarnings.tsx)分页与定位 | [编导编辑器](../apps/learn/src/components/studio/drill/DrillEditor.tsx)接受明确修改并负责撤销。预警不回写原稿。[drill-model](../apps/learn/src/components/studio/drill/drill-model.ts)保留兼容导出 |
| 教学版本与排练席位 | [本机版本](../apps/learn/src/components/studio/drill/drill-revisions.ts)按账号与作品隔离。[排练服务](../server/src/domain/ecosystem/rehearsals.ts)维护场次、席位和回复 | 当前[排练面板](../apps/learn/src/components/teams/RehearsalPanel.tsx)由负责人填版本名和席位。以后引用教学版本应保留不可混淆的版本依据，避免把本地草稿直接当作授权版本 |
| 合奏、作品和许可证 | [合奏](../server/src/domain/courses/cloud-band.ts)按负责人、本人实际入选分轨和素材有效性核权。[时间轴](../server/src/domain/courses/timeline.ts)与[市场](../server/src/domain/ecosystem/market.ts)检查带标记副本 | 播放权限、下载、上架分别判定。偏移建议须由负责人采用。带许可标记的副本不得再上架。文件标记不代替人工权属核验 |
| 赛程确认 | [资格判断](../server/src/domain/events/schedule-changes-policy.ts)只接收赛事、收件、有效报名和变更时间。[服务](../server/src/domain/events/schedule-changes.ts)加载数据、加锁、写确认和发站内通知 | [报名人页面](../apps/web/src/components/registration/ScheduleChanges.tsx)负责请求与缓存，[记录项](../apps/web/src/components/registration/ScheduleChangeItem.tsx)只展示前后变化。[后台收件分组](../apps/admin/src/events/scheduleRecipients.ts)按服务端许可统计，已读和确认分开 |
| 修改成绩 | [修订规则](../server/src/domain/results/result-revisions.ts)处理版本摘要、覆盖条件和行差异。[服务](../server/src/domain/results/results.ts)负责输入校验、依赖锁、事务、审计和缓存 | [工作区](../apps/admin/src/management/results/ResultsDesk.tsx)选择赛事。[请求](../apps/admin/src/management/results/useResultWorkspace.ts)按赛事隔离。[提交构造](../apps/admin/src/management/results/workspace.ts)只传可编辑字段与打开时的版本。[差异](../apps/admin/src/management/results/ResultDiff.tsx)和[编辑](../apps/admin/src/management/results/ResultEditor.tsx)分别负责核对和确认 |
| 榜单与问询 | [官方排序](../server/src/domain/results/official-ranking.ts)统一同场取值、近三场平均、并列与精度。[查询](../server/src/domain/results/rankings.ts)读取配置和可见数据。[问询](../server/src/domain/ecosystem/inquiries.ts)计算答复截止时刻 | [官方榜](../apps/web/src/components/review/OfficialBoard.tsx)展示服务端名次和主值，不在分页结果中重排。人气和点赞仍由[原榜单](../apps/web/src/components/review/RankingBoard.tsx)承载。[领队入口](../apps/learn/src/components/events/InquiriesPanel.tsx)显示服务端时刻并注明北京时间 |
| 后台资源加载 | [路由](../apps/admin/src/App.tsx)仍由同一菜单和权限控制。[加载组件](../apps/admin/src/components/lazyComponent.tsx)只处理代码加载失败 | [富文本](../apps/admin/src/content/LazyRichTextEditor.tsx)在字段挂载时才请求。直接进入成绩工作区不应依赖整个通用业务台或富文本包。普通业务异常仍由原错误处理流程负责 |

[边界检查](../scripts/module-boundaries.mjs)覆盖三端、共享包和服务端的静态导入、转出及字面量动态导入。应用不直接导入彼此源码，共享包使用公开入口，领域规则不反向依赖界面或接口层。运行时权限、并发和数据隔离仍需专项用例。改动入口见[分批计划](plan.md)，发布前按[验收清单](release.md)复核。

### 开关与实际业务

[策略目录](../server/src/domain/ecosystem/policy.catalog.ts)定义的生态开关与站点级报名、订单等设置分开。按目标环境读取实际值，逐项核对授权、依赖、写接口和已有数据。

| 功能 | 开关键 | 需要一起核对 |
|---|---|---|
| 身份与分工 | `identity`、`policies`、`operations` | 身份、策略、待办与授权时效 |
| 学校与学习 | `schools`、`learning` | 任教、入团、课程权益与监护决定 |
| 赛事与档案 | `season`、`graph`、`claims` | 站点报名模式、资料公开和认领 |
| 社区与知识 | `community`、`knowledge`、`yearbook` | 只读范围、分区审核和年度授权 |
| 课堂扩展 | `live`、`im`、`companion`、`cloudBand` | 同步课件、音视频、频道、伴学和分轨分别验 |
| 机构与交易 | `organizations`、`gear`、`matching`、`commercial`、`market` | 机构资质、披露、订单、支付和许可 |
| 指标 | `analytics` | 样本、分母、缺失和测试数据隔离 |
