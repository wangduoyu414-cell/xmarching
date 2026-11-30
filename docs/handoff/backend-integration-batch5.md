# 第 5 批联调说明

2026-11-30。本机 API `http://localhost:3000/api/v1`；本轮不部署北京。沿用 Demo approved（老师）、Demo minor（学生）；普通成年账号凭据在 `server/.local/credentials/fr46-demo-accounts.json`，不复制到聊天或 Git。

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
