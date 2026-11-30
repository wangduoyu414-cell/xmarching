# 第 5 批联调说明

2026-11-30。本机 API `http://localhost:3000/api/v1`；本轮不部署北京。沿用 Demo approved（老师）、Demo minor（学生）；普通成年账号凭据在 `server/.local/credentials/fr46-demo-accounts.json`，不复制到聊天或 Git。

客服链接前台无需改：企业微信“进入会话”事件已接，后台客服页可查来源和编号。真实通道默认关闭；欢迎语受微信资格和 20 秒时效限制，无资格时仅后台留来源，前台不承诺“客服一定收到自动消息”。迁移 81 仅本机，真实客户端验收见账号清单。

即时通讯补充：真实腾讯适配已接但本机继续 MOCK。将来 SDK 接入时 `TIMCustomElem.MsgContent.Data` 为 `{type:"xmarching.message",id,hash}`，收到后刷新现有消息/未读接口，不把供应商历史当作正文来源。消息新增 SENDING/UNCERTAIN（投递中/待核对）；后者不会自动重发，收到原生确认再恢复 SENT。发送仍走现有审核接口，SDK 直接发送被拒。

保密附件已改为实际水印预览：`/im/messages/{id}/file` 返回 PRIVATE_PREVIEW、previewMime 和 60 秒链接，读取链接仍须当前用户 Cookie；过期或 API 重启后重新取 file。图片为 PNG、PDF 为清理动作后的带水印 PDF，音频也返回带水印画面的 MP4，按 previewMime 选查看器；跨本机端口的 PDF 可带凭据 fetch 后用 Blob 显示。禁止下载/转发时不展示按钮；原文件地址不返回，但不能承诺防截屏或浏览器另存。PDF 上限 100 页、音视频 10 分钟，转换忙返回 503 PREVIEW_BUSY，超限返回文件错误；不轮询重跑转换。真实 iOS 微信、长视频质量待联调。

## 课时与演示数据

课程 `demo-batch5-practice`（`00000000003562F112504EA471`）免费、需登录。使用 `GET /lessons/{id}` 的 tips/mistakes 和 `GET /lessons/{id}/timeline`：

| 场景 | lessonId | timelineId |
|---|---|---|
| 单人虚拟示范员 | `000000000001B3D61DFCCD9DD2` | `00000000000A1FC1DB13AB83F3` |
| 四人队形 3D | `000000000004877EE6C822A130` | `000000000028F1D2EF8A4CA504` |
| 预备拍自测 | `0000000000163077B9E5C692A2` | `000000000040F24FDFEE159705` |

XM_TIMELINE_V1：80 BPM、4/4、32 拍、24 秒，field 为米，tracks.performers 含起止坐标和动作片段；示范资源 `drummer-01`、`march_in_place`。自测复用 cues：kind=QUIZ，payload 的 question/options（JSON 字符串）/correctIndex/explanation；这是答案公开的练习题，不是证书考试。前端负责 3D、音画同步与自测交互，后端不返回渲染截图。

## 直播

老师 Demo approved，学生 Demo minor，范围为演示学校乐团 `0000000000575639EA9F0C6257`。

| 场次 | id | 保留用途 |
|---|---|---|
| 待开始 | `00000000005A41FF186DA37DE8` | SCHEDULED；老师可按 version 开始 |
| 进行中 | `0000000000FEF6C1812654B5F5` | LIVE；已留学生连麦、审核通过弹幕、签到、小测和跟练记录 |
| 回放演练 | `000000000028F378CEF4A1C90E` | REPLAY_READY；回放课时 `01M8NEFC0DH65N4VTRXCEGYC0C` |

- 列表/详情 `GET /live`、`/live/{id}`；start/end/cancel 为 POST，传 version。实时提供商当前为 MOCK，join 返回的凭据不能连真实 TRTC。
- TRTC join 含 privateMapKey，SDK 使用字符串 roomId；获准连麦后重新 join，拿新票据更新 SDK 角色。mic 增 REMOVE / RESTORE，出勤状态增 REMOVED；移出后 join 为 403，RESTORE 后可重新 join，但需重新邀请才能上麦。前台可沿用原邀请/下麦交互，后台已有移出/允许重进。本机保持 MOCK，真实媒体尚未验收。
- 录制转存代码已补，独立默认 OFF，仅录老师/助教且需绑定课程。老师详情可读 recording 状态/分段统计，普通成员不返回；回放仍用 replayLessonId，长录制按顺序生成多个 LIVE_REPLAY 课时，列表用原课程课时接口。不会把失败/部分录制标为回放可用，原本的 MOCK 演示不变。迁移 79；真实云录制和私有点播须账号验收后开通。
- 入场 `POST /live/{id}/join`；每 30 秒 POST heartbeat。在线时长达 60 秒后 POST check-in，传 `followAlongCompletion:100`、`quizAnswers:[{id:"beat",answerIndex:1}]`；服务端计时、首次答案评分并关联打卡，不接受客户端伪造时长。
- 弹幕 `POST /live/{id}/messages {text}`，待审由老师 `PATCH /live/{id}/messages/{messageId} {version,status:"APPROVED"}`；只播放已通过的消息。
- 连麦依次 POST mic：学生 REQUEST、老师 INVITE（带 userId）、学生 ACCEPT；STOP 停止。展示状态可联调，音视频通话待真实 SDK。
- 同步跟练 `PATCH /live/{id}/presentation`：version、kind=TIMELINE、resourceId=上表队形 timelineId、positionSeconds、playing；客户端按 serverAt 校准。
- 老师 `GET /live/{id}/attendance`、新增 `/summary`。汇总分母为实际入场学员，不含主讲/助教；签到率沿用服务端时长，完成率指跟练自报 100%，薄弱项取首次小测错答率，未答不算错。quizzes 可选 skillCode；学生读 summary 返回 403。
- end 后任务约一分钟处理录制，详情返回 replayLessonId 后用现有课时播放入口；权限收回后仍不可播放。MOCK 回放只验证转课时与授权，真实视频生成、加密、播放延迟另验。

## 伴学、转老师与设备结果

- `POST /companion/messages {lessonId,message,sessionId?}` 为 SSE；按 START、DELTA、CITATIONS、HANDOFF、DONE 处理。诊断/计划/陪练/周报用同一入口，分别问“预备拍抢拍先检查什么”“每天怎样安排预备拍练习”“带我慢速练预备拍”“回顾本周预备拍练习”。本机 MOCK 从当前可见课程要领摘录并给引用，不生成虚构练习历史，也不代表真实诊断能力。
- `POST /companion/handoff {sessionId,reason}`；老师从 `/me/companion-handoffs` 进入，`GET /companion/handoffs/{id}` 查看，按契约回复。已留待处理任务 `01M8NECVGNVY725497ZR9P1GYD`。老师演示身份增加了明确标注的本机模拟教师认证，原隐私设置不变。
- 成年账号先 GET/PATCH `/me/assessment-consents`，CAMERA 明确同意后上报 `POST /assessments {lessonId,kind:"POSE",score:92,completion:100,metrics:[{key:"sampleCount",value:"120"}]}`。响应 source=CLIENT_REPORTED，`GET /me/assessments` 读取历史。
- 打击乐上报 kind=RHYTHM、score=88、metrics 为 beatCount=8、meanOffsetMs=-20。录音保存另需 RAW_AUDIO 同意、私密 ASSESSMENT_AUDIO 文件；不保存原音频的结果上报不等于真实录音识别通过。未成年人另检查家长 CAMERA/AUDIO 授权，不沿用成年人的同意。

## 重放与边界

在 `server/` 编译后运行 `node dist/scripts/dev-batch5-preview.js`，只允许 development + 本机数据库 + MOCK 点播。脚本只补缺，不重置用户已改的课程、直播状态、教师认证、私聊或交易；待开始/进行中时间以首次创建为准，过期后老师另建场次。演示学生已通过 /me/consents 接受当前两份协议；未改家长设备授权。当前仅本机原 19 项业务开关打开，新增 commercial 仍默认关闭。

代码与本机结果分开记录在进度表。摄像头、录音算法、3D 真机表现、RTC 媒体和模型输出仍须按账号清单实测；本说明不把 HTTP 成功等同真机验收。

## 第 2 批剩余页面（FR-57）

以下均已用本机接口读取。新增演示只补缺，运行方式为编译后 `node dist/scripts/dev-community-finish-preview.js`；完整 id 表在 `server/.local/full-plan/fr57-preview-apply.log`（无凭据）。所有历史赛事、成绩与赞助均明确标为虚构，不进入北京。

| 页面/能力 | 接口与演示接法 |
|---|---|
| 看片会与典型问题 | `GET /clinics`、`/clinics/{id}`；场次 `000000000036ADAD0532AB2FCB`。`GET /clinic-submissions?sessionId=…&skillTag=demo.joints`，新增 skillTag 按有效的已发布点评筛选；投稿 `000000000012052D6EDCADD0F3`，返回 skillSummary。点评 `GET /comments?targetType=WORK&targetId=000000000019AF2426BD7156B8&clinicSessionId=…`，播放 `/clinic-submissions/{id}/play`，按 anchor 对位。 |
| 公约、季度治理报告 | `GET /pages/COMMUNITY_RULES`、`/pages/COMMUNITY_GOVERNANCE`。复用后台 `/pages/{key}` 编辑/发布和历史版本，前台放 `/community/rules`。迁移只建未发布空稿；本机才有明确标注的演示稿，无编造治理数字。运营可在同一报告正文按季度追加已核对的汇总，不向公开接口开放后台案件或举报人。 |
| 利益关系说明 | `GET /disclosures?lang=…`，可按 targetType/targetId 过滤；statement 已本地化，targets 带 name/slug。已增加虚构赛事/装备赞助说明。 |
| 五类关注与海报 | `POST /follows {targetType,targetId,level:"DIGEST"}`，取消 DELETE 同路径，`GET /me/follows`；TEAM/SHOW/PERSON/ORG/GEAR 均已实际关注。海报 `POST /share-cards {targetType,targetId,template:"ARCHIVE"}` 返回文件、verifyCode、shareUrl；`GET /verify/{code}` 复核当前可见性。五类均已生成并核验；前台用返回文件和 URL，不自行拼核验链接。 |
| 装备墙、“我们也在用” | `GET /teams/0000000000575639EA9F0C6257/gear`、`GET /gear/000000000005853B56EC1188B8/teams`；老师 `POST /teams/{id}/gear {gearModelId,sectionCode,sinceYear}`，维护 `PATCH /team-gear/{id} {version,status}`。已有同乐团/装备/声部记录不用重复添加；普通队员没有修改权。 |
| 成绩冷静期 | 演示赛事 `00000000000A82EF53D70874DB`，`GET /events/{id}/results-discussion` 返回 cooldownActive/cooldownUntil/postingRule/inquiryEnabled/submitUntil。节目 `0000000000C1445D3635838E8D` 的 `GET /shows/{id}` 已带 results[].event.id，逐个读取对应赛事提示，不在前台写死冷静期。演示有效期从首次创建起计算，重跑不延长。 |
| 领队问询/答复 | Demo approved 有本机模拟领队认证和已确认报名。`POST /events/{id}/inquiries {teamId,registrationId,item,question,evidenceFileIds:[]}`；报名 id 从 `/me/events` 取。`GET /me/inquiries`、`/inquiries/{id}`；已留一条待处理问询及已答复 `0000000000E9A772738E5FE9FE`。后台沿用 `/ecosystem/inquiries` 问询流程；私密原问/答复不进公开摘要。 |
| 赛季问询汇总 | 新增 `GET /seasons/2001/inquiry-summary?lang=…`，按赛事分组，仅返回人工允许公开的匿名摘要。2001 是独立虚构历史赛季；当前赛季、仍有未结束赛事、开关关闭时 published=false、events=[]。原 `/events/{id}/inquiry-summary` 保留。 |
| 问题相关知识卡 | 新增 `GET /posts/000000000051C837DE7F989D07/cards`，已关联 `demo-question-linked-card`。最多 6 张，按当前可见问题/答案来源匹配；审核失效、到期、来源隐藏立即排除。返回完整 KnowledgeCardDto，可按 slug 打开。 |
| 参演卡领取/分享 | 现有创作者/专家演示账号 `GET /me/participation-cards`、`/participation-cards/0000000000E46819C76321A0CA`；基于已确认署名和已发布内容包自动发放，无需再调用领取写接口。默认 PRIVATE，改范围 PATCH（version/visibility）。分享用卡中 resultId=`00000000003C0FDEA33161F236`，POST share-cards，targetType=PARTICIPATION_CARD、template=PARTICIPATION；生成的是公开乐团参演记录海报，不公开个人私密履历。 |
| 场景客服 | `GET /customer-services?scene=EVENT&targetId=…&lang=zh-CN`；另支持 SHOP/TRAINING/COURSE/ORG。使用 contactUrl，按 softPromptAllowed 展示轻提示。新增“本机模拟客服”仅检查 enc_scene 保留、scene_param 带编号，链接不能联系真人；真实客服收到编号仍待企业微信账号。 |
| 行为上报 | `POST /activity-events`，已实际验 `lesson_started`（先成功 POST lessons/{id}/play）；另支持 digest_opened/notification_clicked，targetType=NOTIFICATION、目标必须为本人通知。context 只接受 surface/entry 枚举，传 UUID v4 Idempotency-Key。发帖、投递、成交等业务事件由服务器记录，前端不要重复上报；匿名浏览不报这个登录接口。商业展示另用 FR-54 反馈接口。 |

五类海报的本机对象：TEAM=`0000000000575639EA9F0C6257`、SHOW=`0000000000C1445D3635838E8D`、PERSON=`00000000007E1A8D83BF187F4D`、ORG=`0000000000BB32D9126DC55342`、GEAR=`000000000005853B56EC1188B8`。本轮未覆盖真实微信扫码/转发，列入账号与真机验收清单。


### 教师学期汇报（补齐 WP2.14）

`/api/v1/manage/teaching-reports`：列表 GET 传 teamId；POST 传 teamId、fromDate、toDate（北京日期 YYYY-MM-DD），返回自动统计与默认总结。详情 `/{id}`；PATCH 带 version 和需改的 title/summary/achievements/nextSteps；`/{id}/export` 为受当前权限保护的 Excel 下载。创建/修改均带 Idempotency-Key，沿用 learning 开关。生成时的数字固定、文字可编辑；更新统计另生成一份，无名单和学生原始点评，统计口径见 methodology。

后台入口“作业与点评 → 学期汇报”。本机演示命令 编译后 `pnpm --dir server exec node dist/scripts/dev-teaching-report-preview.js` 只补缺，不覆盖老师编辑稿；产出 id 见 `server/.local/full-plan/teaching-reports-preview-compiled.log`，北京不执行。


### 社区推荐补齐

FR-48/54 接法不变，recommended 已区别于 latest；sectionCode 对自然内容生效，具体分区用 spaceCode、顶部类型标签用 type。每次推荐最多 280 个候选，翻页游标有效 10 分钟；收到 FEED_CURSOR_EXPIRED_OR_CONTEXT_MISMATCH 时清 cursor/browseId 从第一页开始，语言或筛选条件变化也重开。每页仍重查可见性，可能出现短页；以 hasMore 判断结束。主动关注机构的品牌卡也进入 following，仍需每 8 条自然内容、每日同品牌 1 次及每次最多 3 张，commercial 默认继续关。


## 云乐团（补齐，2026-11-30）

- 本机挑战 `000000000098D367EC767341ED`（示范学校团），2 轨为程序生成的色块与正弦音，没有真人录音；已生成 3 秒 READY 成片 `01M8NJS6FG6AZAP9PZG7D9DW03`。Demo minor 可看/撤回自己的分轨，Demo approved 可选用、对齐、合成和审看。本机 cloudBand 已开，默认与北京仍关。增量脚本 `pnpm --dir server exec node dist/scripts/dev-cloud-band-preview.js`，已有挑战则保持操作员修改；日志 `cloud-band-preview.log`。
- 接口见 CHANGELOG：先 uploads 上传 CLOUD_BAND_MEDIA，再 POST cloud-band-tracks（必须确认仅用于团内合成的录制授权）。GET 列表带 challengeId；普通成员只见自己，mixes 仅负责人。调整 PATCH track，POST mix 后用 GET mix 轮询；媒体直接从受权限校验的 `/{id}/media` 读，支持 Range。禁止把链接公开或通过通用 files/url 获取签名。
- 默认 60 秒/8 轨/30 天/每天 6 次；后台在“学习营与挑战 → 挑战详情 → 成员分轨/合成作品”，可选用、调整、创建、刷新及下载。撤回/调整让旧片 CANCELLED；队员退出或负责人撤权立即阻断，失败需检查 errorCode 再新建，不自动重复消耗资源。成片不是公开节目，公开仍需另做授权。
- **代码完成、本地流程完成**：2 条规则/真实编码测试、1 条含权限/撤回/真实编码的端到端、编译/lint/后台/API 类型通过；`cloud-band-{renderer,e2e-final,build-accepted,lint-final,admin-types-final,api-check,ui-check,preview}.log`。首次名单夹具用错状态和脚本 AuditActor 类型已修正。**外部平台实测**：本模块无外部媒体服务；iPhone/微信真实录制、北京 Docker 编码及后台浏览器操作未验，不替代上线验收。


## 真实文本模型适配（2026-11-30）

百炼伴学回答和知识卡草稿代码已接入，接口/DTO 不变；当前本机继续 MOCK，未发送课程或教材到外部。真实模式配置与验收见账号清单，需选支持非思考 JSON Object 的文本模型。模型返回后先核对结构和引用，再由现有内容安全/权限检查及 SSE 输出；超时/未知引用等为 503，没有假成功。`companion-live-{unit,e2e,build,lint,style}.log`：7 条规则/协议、伴学及知识卡 2 条关键流程通过，真实账号与语义/安全验收未做。看片会视频初评是独立适配，见文末；本机仍 MOCK。

## 内容安全适配（2026-11-30）

阿里云真实适配和迁移 78 已补，现有接口不变；本机保持 MOCK，不影响前台联调。真实环境音视频先待审，再按已保存任务编号查询；检测未完不会发布内容或投递聊天，人工决定优先，消息投递前重查当前权限。文本超过 4000 字符或附件超过 4 个、服务错误/结果不明均转人工；生产默认 OFF 也转人工。账号字段、服务名、HTTPS 媒体要求及实测步骤见账号清单。3 条规则/协议、4 个关键流程及编译/lint 通过（`safety-provider-*`），未调用供应商、未部署。

## 首页改版补充演示（2026-11-30，仅本机）

学校乐团新增已确认报名的「学校行进交流日」`0000000000EE59EAAF12B72A0F`（12 月 14 日），清单 `0000000000038D8D5679CF2966`：老师负责核对名单，12 月 3 日北京日末截止；出发安排依赖名单完成，12 月 5 日截止。两项保留 TODO 供前台勾选，season/matching 开启。老师与 Demo minor 已同意私聊 `01M8M25Y30J72R4NSN852XP75P` 增两条明确演示消息，老师列表可见最后预览与 1 条未读。`dev-redesign-preview` 只补缺，重复执行新增消息 0；`redesign-http.json` 已核对实际我的赛事、清单统计、聊天预览和 CARD 摘要。北京不导入。


## 服务号订阅通知接法（2026-11-30）

`GET /api/v1/me/wechat-subscriptions`：OFF 返回空数组；真实模式返回当前语言模板的 `{key, templateId, requiresWechatLogin, remaining:0|1}`。按微信开放标签 `wx-open-subscribe` 让用户主动选择，不能调用本站接口伪造授权；登录身份须是同一 AppID 的真实 WECHAT_MP。每次原生授权最多一条，拒收/取消关注停止后续发送；前台不需轮询投递。课程/作业等已有站内通知、人工批准的 `follow_digest` 周报，配置对应 key 的服务号模板后由后台每分钟处理最近 24 小时记录。通知点击仅到 `/learn/me`，不外发私有正文。

后台“通知模板”选 WECHAT_SUBSCRIBE，body 例 `{"thing1":"有新的学习提醒","date2":"{{date}}"}`，模板获批字段须对应。投递页的 ACCEPTED 是微信接口受理，不能显示“用户已收到”；UNCERTAIN 人工核对，不自动重发。原生回执单列，不能按接近时间强行关联。实际开放标签、获批模板及微信到达仍须账号/真机验收；当前本机/生产默认 OFF，无真实通知。


## 看片会视频初评接法（2026-11-30）

沿用专家的 AI 草稿接口与时间点结构，不新增页面流程。生产 `CLINIC_AI_MODE=OFF`；本机 MOCK 仍明确标注未分析真实视频。显式 DASHSCOPE 仅取已存在、未加密且≤10分钟/100MiB 的 MP4，以五分钟签名地址提交国内 Qwen-VL。没有合格输出时 `CLINIC_MP4_RENDITION_REQUIRED`，不自动转码；媒体已替换/权限撤回时不保存结果。`CLINIC_AI_PROCESSING/UNCERTAIN` 显示处理中/待人工核对，不反复 POST 生成。视觉建议不包括音准音色与节奏准确性，仍由专家编辑核验再发布；已经发给模型的短签名地址不能瞬时撤销。


## 原生平台交易接法（2026-11-30）

本机原 MOCK 购买、报价与演示收款户保持不变。真实环境必须获批收付通/直付通并显式开启独立通道；旧模拟收款资料不代表真实 READY。后台“平台收款与结算”新增渠道收款户和原单结算页签：登记财务核对过的进件号 → 查询原生状态 → READY，支持暂停；对应 `/api/admin/v1/platform-finance/accounts`、`accounts/{id}/check`、`settlements`。

需求成交 DTO 新增 `feePending` 和可空 `feeAmount`；为 true 时展示“渠道手续费待对账”，不要把当前净额显示为最终到账。原生处理中或响应不明可能返回 UNCERTAIN，不能让用户反复点击新建交易；后台按原请求号恢复。创作者月结按原购买交易分佣及释放卖方余额，PAID 不等于银行卡到账。非零代扣税、混合 MOCK/LIVE 月账单明确拒绝，先由财务核对；免费授权不参与分账。前台公开交易路径沿用既有接口，新增字段已导出到 api-types。
