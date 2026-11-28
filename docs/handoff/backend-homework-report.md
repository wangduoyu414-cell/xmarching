# 作业与按拍点评交付

2026-11-28。WP2.11 / FR-19；学习营关联在下一模块接通。

- **代码完成范围**：乐团/声部作业、老师布置与关闭、学生一次提交、评分、带时间/拍点/图形/录音的点评；私有上传、转码适配、保存期和注销清理、站内截止提醒；后台 `/learning/homework`。CAMP 尚无业务数据，下一模块补齐；不将该依赖标成已完成。
- **本地流程完成**：14 项规则/适配/契约检查、5 项端到端通过；真实本机 MinIO 上传和签名读取、MOCK HLS、权限隔离、评分版本、保留期清理、外部回执故障及跨页清理均覆盖。后台实际保存 88 分和 500ms/第 3 拍点评，筛选器与名称显示通过；演示 seed 重跑不改数据，临时验收账号已移除，开发库仍保留显式预览的六个开关。
- **外部平台实测**：未做阿里云真实转码、iOS 微信录制上传。站内通知已接通，微信服务号/短信联动随通知适配继续；北京未部署本模块。

## 接口与规则

- 新增 Homework、HomeworkSubmission、Comment；迁移 35/36 已在开发库和测试库应用，现有内容未覆盖。共享 Comment 先用于私有作业，社区通用接口仍按各自状态推进。
- 原作业 11 项草案实现，新增我的/教师列表、教师修改/评分、用户与后台点评/媒体读取 11 项；计划 597 操作：346 实现、22 沿用、229 草案。OpenAPI 798 路径、1042 操作、1459 schema，api-types 同步。
- `GET /me/homework?status=OPEN` 返回 dueAt、teamId/teamName、submissionId/submissionStatus；教师用 `GET /manage/homework` 和 `/manage/homework-submissions?homeworkId=`。提交响应补齐 version、homeworkTitle/userName、mediaStatus；所有私有读取 no-store。
- TEAM 的 scopeId 是乐团 ID；SECTION 同样用乐团 ID，并填 sectionCode。老师必须具有当前乐团/学校管理角色，学生必须当前在团且声部匹配。截止或关闭后拒绝提交；同内容重复提交返回原记录，已有提交后不能改变作业对象和类型。
- `homework.video` 沿用默认：启用、180 天、本团老师；本人始终可读自身未到期记录，其他读取每次检查当前策略及角色。保存期在提交时确定，过期即拒绝读取，后台任务删除媒体、点评和提交。
- `HOMEWORK_MEDIA` 默认私有 200 MiB，支持 MP4/WebM 视频及 MP3/M4A/WebM/WAV 音频；`HOMEWORK_FEEDBACK` 私有音频 20 MiB。格式和大小可在 upload.limits 收紧，不能改公开桶；通用文件 URL 接口不签发作业链接。未挂接录音在 24 小时后清理。
- 点评 GET/POST `/homework-submissions/{id}/comments`；媒体 GET `/homework-submissions/{id}/media`。anchor 的 startMs/endMs 为毫秒，count/set 为拍点标记；shapes 为 JSON 字符串，`{kind:"circle",x,y}` 或 `{kind:"arrow",x,y,x2,y2}`，坐标相对画面为 0–100。skillTags 使用技能 code。
- VOD 默认 MOCK，响应 mock 明示；后台播放上传原文件。真实适配使用已有阿里云 SDK。先持久化加密源 URL，再导入一次并保存回执，随后独立轮询；响应未知保持 UNKNOWN，只查询对账，不自动重新导入。未能确认远端删除的记录保留对账信息，分页继续清理其他到期记录。新密文纳入现有轮换脚本。

## 证据

日志均在 `server/.local/full-plan/`：`homework-unit-final.log`（14 通过）、`homework-e2e-finish.log`（5 通过）、`homework-export-close.log`、`homework-types-close.log`、`homework-types-check.log`、`homework-admin-close.log`、`homework-style.log`。ESLint 通过；`homework-lint-final.log` 发现一个格式警告，修正后 `homework-format-close.log` 通过。后台操作与清理见 `homework-browser.txt`、`homework-ui-setup.log`、`homework-ui-cleanup.log`。

有界独立静态审查指出转码回执与清理竞态，已修正；新增故障/过期/跨页用例通过。一次端到端故障注入被自动任务提前执行干扰（`homework-e2e-close.log`）；测试隔离该定时触发，显式执行相同维护方法后通过，未改变生产行为。首轮后台登录遇到本机生成类型后的 watch 重启失败，生成类型就绪后恢复 API 并重新完成操作；InputNumber 弃用属性已替换。上述结果不是发布门禁或真实平台验收。
