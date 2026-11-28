# 2026-11 网站调整：进度记录

2026-11-25 · 未提交、未部署。改动前的工作区已备份：`refs/backup/wip-before-revamp-20261125`（已跟踪文件），未跟踪文件打包在会话临时目录。

## 已完成（本地测试通过）

**服务端**（`server/`）：迁移 `20261125000000_learning_season_teams`、`20261125000100_revamp_notifications` 已在本地库跑通。
- 专业方向字典：`expert_specialties.track`，新增 MARCHING；DRILL_DESIGN→行进编导、CONDUCTING→行进指挥（仅改未编辑过的默认值）；刘新波简介前两条对调。
- 赛事：`allianceRole`、`organizer`、`officialUrl`、`datePrecision`、报名方式 `EXTERNAL`；赛季文件 `season_documents`；赛季页返回 `documents`、`seasons`、`planning`。
- 关注赛事（收藏表 `EVENT`）+ 开报/截止提醒任务 + 后台“通知关注者”。
- 投票候选可为队伍（`vote_items.team_id`），后台“导入本季已确认报名的队伍”；队伍页带投票名次。
- 成绩奖项 `award`/`awardLabel`（导入模板加两列，旧模板仍可导入）；`GET /api/v1/seasons/{year}/winners`；队伍引用带 `countryCode`。
- 报名：队伍照片/简介；审核通过自动建立并发布队伍档案；赛后资料（证书、评委录音）上传与本人下载。
- 在线课程：`courses`/`lessons`/`lesson_progress`，课程表、详情、播放凭证（动态水印文字、同账号单设备）、进度、我的学习；可选阿里云私有加密（`VOD_COURSE_ENCRYPTION`、`VOD_COURSE_TEMPLATE_GROUP_ID`）。
- 培训/研学在线报名 `enrollments`（按人数计名额，证件号加密）。注意：`pnpm keys:reencrypt` 尚未覆盖 `enrollments.participants` 中的密文，轮换密钥前要补。
- 测试：单元 120 项、端到端 234 项全部通过；新增 `test/learning-season-e2e.spec.ts`。

**管理后台**（`apps/admin/`）：新增“学习交流 → 在线课程（含课时视频）/ 培训与研学报名”；赛事编辑器加联盟角色、日期精度、主办方、官网；文章活动加在线报名设置；赛季抽屉加章程/规划 PDF；报名详情显示队伍照片简介并可上传赛后资料；投票候选可导入队伍；成绩加奖项；菜单改名（名人堂、专业方向、中国区优秀行进人、货柜）。类型检查、lint、测试通过。

**官网**（`apps/web/`，进行中）：打击乐/旗舞、货柜文案（8 语）；国旗图标 `public/flags`（不含 TW、XK）；`CountryFlag`、`TeamTile`、`AwardBadge`、`WinnersBoard`；投票页支持队伍候选；榜单与成绩页带国旗和奖项；新接口的取数函数与类型。当前类型检查通过。

## 未完成

> 2026-11-28：官网部分的剩余项和日场改版合在一起按页推进，后端遗留项交给 GPT，见 [next-steps-2026-12](next-steps-2026-12.md)。

官网：导航去掉“教育”并跳转到学习交流、首页五项入口、学习交流合并页、课程表/课程详情/播放器（水印）、活动报名表与“我的报名”活动页签、我的学习、关注赛事按钮与“我关注的赛事”、赛季页（筹备态、文件、全球赛事筛选、往届切换、本届报道）、赛事页（官网报名、主办方、加入日历）、队伍页投票与奖项、回顾页获奖块、报名向导的队伍照片/简介、关于我们（名人堂 + 优秀行进人省份地图）、首屏配置化与标定工具、新增文案的 8 语翻译、官网测试与走查。之后提交并部署北京验收站（xmarching.wangduoyu.online，见 `deploy/beijing-acceptance/README.md`；部署前先备份数据库）。

待甲方确认：课程收费与权限、是否上 DRM、获奖按分档还是名次、外部赛事收录范围、港澳台旗帜口径、区域理事职责。
