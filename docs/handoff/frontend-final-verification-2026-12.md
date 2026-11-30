# 官网与学堂前端全阶段交付验收报告与微信真机实测清单（2026-12）

> 本报告汇总官网（`apps/web`）、学堂（`apps/learn`）及前端共享包（`packages/timeline`、`packages/community-ui`）五个阶段的本地代码交付、真实本机 API 联调与 5 档响应式零溢出验收结果，并明确区分**本机 / MOCK 已验项**与**待真机 / 外部账号验收项**（绝不将本地 HTTP/MOCK 通过等同于真机或外部平台验收）。

---

## 1. 五阶段交付总览

| 阶段 | 范围与核心交付 | 本地提交 | 关键验证结果 |
|---|---|---|---|
| **Phase 1** | 真实数据纠偏、3 处高频体验直达、消除 `/learn/live` 404 入口、新建 `@xmarching/community-ui`（`IdentityBar`、`SponsorBadge`、`FollowButton`、`SharePosterButton`） | `c44f63a`（52 files） | `typecheck` / `test` / `lint` / 双应用 `build` 通过；本机真实 API 验证通过 |
| **Phase 2** | 学堂全站桌面端响应式壳层（`<1024px` 底部五格 TabBar / `≥1024px` 固定左侧导航栏）、PC 优先工作台（`/teach` 含 WP2.14 学期汇报与 WP4.3 毕业校友、`/me/alumni`、`/manage`、`/org` 分栏收件箱与表格、`/studio` 双栏与表格、需求并排比价表）及首页/消息/社区/问答/课时桌面双栏 | `a6dff3c`（20 files） | 真实接口走通汇报生成→编辑→导出 `.xlsx`（7544B）、批量毕业→校友查询→撤销；3 账号 × 5 档宽度 **90 项检查 0 溢出** |
| **Phase 3** | FR-57 官网与社区留存证据闭环：五类实体（乐团/节目/人物/机构/装备）`FollowButton` + `SharePosterButton`、48 小时参演卡 `/learn/me/participation-cards`、装备墙与“我们也在用”+ `/learn/manage` 乐团装备维护、官网 `/community/clinics` & `/community/clinics/[id]` + 学堂 `/learn/clinics/[id]`、问答相关知识卡、动态冷静期提示、认证领队成绩问询与 `/seasons/[year]/inquiry-summary`、`/community/rules`、`/about/disclosure`、五类场景客服 `SceneCsButton`、已登录 `POST /activity-events`、八语齐备 | `fdfc3f0`（49 files） | `@xmarching/web` 46/46 单测（含 8 语 ICU 与标点校验）通过；FR-57 全量真接口联调通过；10 路由 × 5 档宽度 **50 项检查 0 溢出** |
| **Phase 4** | 第 5 批重交互模块（FR-56 + 云合奏）：`@xmarching/timeline` 升级支持 `XM_TIMELINE_V1` + 零外链 Three.js 3D 示范员与队形引擎；`Timeline3DPlayer`（`AVATAR_3D` / `DRILL_3D` / `QUIZ` + WebGL 降级 2D）；完整互动直播间 `/learn/live/[id]`（入场/30s 心跳/≥60s 签到/先审后发弹幕/连麦控场/按 `serverAt` 校准 3D 课件/随堂测/回放/教师出勤与汇总）；AI 伴学 `/learn/companion` SSE + 教师转交 `/learn/me/companion-handoffs`；云合奏 `CloudBandPanel`；端侧 `POSE`/`RHYTHM` 跟练评测 `AssessmentPanel`；创作者 3D 时间轴预演 | `a3c36f1`（21 files） | `@xmarching/timeline` 6/6 单测通过；10 路由 HTTP 200、3 类时间轴课时、直播汇总 RBAC（老师 200 / 学生 403）、伴学 SSE、云合奏 `/media`、成年 POSE/RHYTHM 上报与未成年 `guardianRequired=true` 全部真接口通过；16 角色路由 × 5 档宽度 **80 项检查 0 溢出** |
| **Phase 5** | 共享组件收口（`CritiquePlayer` / `AnchorChip` / `SkillTagChips` / `formatAnchorMs` 抽入 `@xmarching/community-ui` 并补单元测试，官网与学堂看片会双端复用）；补齐订单与收藏日场空状态插画（`/art/empty/no-orders.webp`、`/art/empty/no-favorites.webp`）；视觉文档 `07 §12` 与 `09 §10` 按线上“日场 · 收严肃”代码 1:1 定稿；交付本总验收报告与微信真机实测清单 | Phase 5 本次提交 | 全仓前端四包 `typecheck` / `test` / `lint` / 生产 `build` 全绿；官网与学堂关键更新页 5 档宽度 **0 溢出** |

---

## 2. 本机技术栈与质量门禁清单

全部检查均在生产构建（`next build` + `next start`）与本机真实 `:3000` 后端（8 组演示数据 + 83 迁移）下执行：

- **类型检查（`typecheck`）**：`@xmarching/community-ui`、`@xmarching/timeline`、`@xmarching/web`、`@xmarching/learn` 全部 `tsc --noEmit` 0 错误。
- **单元测试（`test`）**：
  - `@xmarching/web`：46/46 通过（覆盖 8 语 `zh-CN / zh-TW / en / ja / ko / es / fr / de` 键对齐、ICU 语法、非 CJK 语种标点与工具函数）。
  - `@xmarching/timeline`：6/6 通过（覆盖旧拍点表兼容、`XM_TIMELINE_V1` 解析、队员坐标插值、旁白与 `QUIZ` cue 解析）。
  - `@xmarching/community-ui`：4/4 通过（覆盖时间锚点格式化、社区身份枚举、未成年人赞助外链隔离与关注查询键）。
- **代码规范（`eslint` + `prettier`）**：`apps/web/src`、`apps/learn/src`、`packages/timeline/src`、`packages/community-ui/src` 全部 0 错误、0 告警。
- **生产构建（`next build`）**：`apps/web`（`:3001`）与 `apps/learn`（`:3081`，经 `:3001/learn` 反代）均完成完整 Turbopack 生产构建与静态页面预渲染。
- **五档响应式零横向溢出扫描**：使用无头 Chrome CDP 在 `320 / 390 / 768 / 1024 / 1440px` 五档宽度下累计完成 **220+ 次页面宽度检测**（覆盖匿名、老师、未成年学员、成年学员、机构角色），横向溢出全部为 `0px`。
- **未成年人保护与合规硬性核对**：
  - 所有写接口均携带 UUID v4 `Idempotency-Key` 与 `Origin`；分页参数均满足 `pageSize <= 100`；金额均以分为单位（展示除以 100）；日期均按北京时间 `Asia/Shanghai` 格式化。
  - 未成年人页面隐藏商业推荐卡与客服轻提示；赞助署名 `SponsorBadge` 仅渲染文字不输出外链；`AssessmentPanel` 严格校验 `guardianRequired && !guardianApproved` 不沿用成年同意；`POSE` 跟练仅在本机离屏画布计算，零摄像头画面帧上传；`RAW_AUDIO` 策略关闭时不展示越权授权按钮。

---

## 3. 明确边界：本地 / MOCK 已验 vs 待外部与真机验收

> **重要声明**：以下本机验收全部基于本地数据库、MOCK 点播/直播/大模型/支付/内容安全/企业微信通道与桌面无头浏览器完成，**不等同于**微信真机、iOS Safari、外部云服务或线上商户收款验收。北京验收站当前因磁盘剩余空间门禁按指令暂停发布（见 `docs/handoff/build-tracker.md` 表头说明）。

---

## 4. 微信真机与外部账号联合实测清单（WP0.2 / 上线前必做）

请测试与运营同学按以下清单在真实手机与正式外部账号开通后逐项签收，并回填至 `docs/handoff/build-tracker.md` 的“外部实测”列：

| 编号 | 模块与对应 WP | 所需设备 / 外部账号 | 实测步骤 | 通过标准 | 当前状态 |
|---|---|---|---|---|---|
| **T1** | 微信内摄像头姿态跟练帧率与方向（WP0.2 / WP3.8） | iPhone（iOS 16+ 微信内置浏览器）+ 安卓中端机（微信内置浏览器）；成年与未成年各 1 账号 | 登录学堂进入 3D 示范课 `/learn/lessons/000000000001B3D61DFCCD9DD2`；成年账号同意 `CAMERA` 后点击“开始本机 6 秒跟练检测”；切换未成年账号验证未获家长授权时不可启动 | iOS/安卓微信内可正常唤起前置摄像头、画面方向正确无镜像错位、离屏采样帧率稳定、无卡顿崩溃；抓包确认零视频/图片帧上传；上报 `POST /assessments` 成功且未成年人被拦截 | 待微信真机实测 |
| **T2** | iOS / 安卓微信内录音与打击乐 8 拍评测（WP0.2 / WP3.9 / WP2.11） | 同上 iPhone + 安卓微信真机 | 1) 在课时页点击“开始本机 8 拍打击乐评测”，实际敲击 8 拍节拍；2) 在作业页录制 15 秒视频/语音并上传；3) 后台开启 `RAW_AUDIO` 后验证可选私有录音上传与撤回 | iOS 微信内 `AudioContext` 经点击手势可正常解锁，8 拍节拍偏差计算合理且可重复；作业录像/录音在微信 WebView 下编码格式被后端接受、回放与按拍标注坐标对位 | 待微信真机实测 |
| **T3** | 3D 示范员与队形 WebGL 真机流畅度与降级（WP1.9） | 2 款真机（含低端安卓或旧款 iOS） | 依次打开 `AVATAR_3D` 与 `DRILL_3D` 课时，切换多机位、开启镜像跟练、拖动旋转视角、选择“我的位置”跟随、播放 60%/80%/100% 速度与节拍器；在禁用 WebGL 环境下打开页面 | 3D 渲染帧率 ≥ 30fps、无 WebGL 上下文丢失或内存暴涨、节拍器与动作节拍同步；不支持 WebGL 时无白屏并自动回退为 2D `BeatPlayer` | 待微信真机实测 |
| **T4** | 云合奏 iPhone 分轨上传与成片播放（WP1.9） | iPhone + 安卓微信真机；领队与 2 名团员账号 | 团员在 `/learn/challenges/{id}` 勾选录音授权后上传手机拍摄的 MP4/MOV/M4A 分轨并试听/撤回；领队挑选分轨、调整 `offsetMs`/`gain` 并触发合成；轮询完成后用不同权限账号播放成片 | 手机相册与直拍文件均可通过 `CLOUD_BAND_MEDIA` 上传完成；合成完成后 `/cloud-band-mixes/{id}/media` 在 iOS 微信支持 `Range 206` 拖动播放；无权访问者返回 403 | 待真机实测 |
| **T5** | 真实 TRTC 直播间、控场与 200 人弱网压测（WP2.9 / WP4.1 / WP4.2） | 正式 TRTC SDKAppID / Key + COS 录制桶；主讲、助教、学员多终端 | 切换后端 TRTC 开关为真实通道；主讲开播、推流、同步切换 3D 课件；学员端 4G/弱网入场、30s 心跳、满 60s 签到、发弹幕审弹幕、举手获邀上麦（校验 `privateMapKey` 更新与下麦恢复）；结束直播等待分段录制生成回放课时 | 音视频低延迟流畅、200 并发稳定无雪崩、弱网降级与断线重连正常、回放课时加密播放可用、撤权后不可再看 | 待 TRTC 账号 |
| **T6** | 真实大模型 AI 伴学与知识卡引用质量（WP2.10 / WP5.2 / WP2.2） | 阿里云百炼正式 API Key + 阿里云内容安全正式账号 | 关闭 MOCK，在 `/learn/companion` 实测诊断/计划/陪练/周报四类问题、超出可见范围的越权提问、敏感词提问及“一键转交老师” | SSE 流式首字延迟可控、严格仅引用可见课程要领与公开已核对知识卡、资料不足明确拒答不编造、内容安全拦截生效 | 待大模型与内容安全账号 |
| **T7** | 微信服务号分享、一次订阅与周报送达（WP1.6 / WP2.3） | 已认证微信服务号 + JS-SDK 签名域 + 模板消息资格 | 微信内分享五类实体页与海报扫码核验 `/verify/{code}`；点击一次订阅组件授权后触发周报/通知投递 | 微信内卡片标题/封面/描述正常、二维码扫码核验有效及撤销态准确、真机微信收到实际订阅推送 | 待服务号账号 |
| **T8** | 企业微信真实客服会话与场景归因（WP1.11） | 正式企业微信客服账号与后台配置链接 | 在官网商城、培训研学、课程、赛事、机构五个场景点击 `SceneCsButton` 进入企微客服会话 | 正确唤起对应企微客服窗口、客服端可见来源场景与对象标识、未成年账号不展示软提示 | 待企微账号 |
| **T9** | 真实商户支付、分账结算与 iOS 微信虚拟商品合规（WP2.7 / WP2.12 / WP3.5 / WP3.10） | 微信支付收付通 / 支付宝直付通正式商户号 + iOS 微信真机 | 实测课程开通、机构会员费、平台代收需求成交（付款→交付→确认→分账结算）、创作者市场作品购买与退款；在 iOS 微信内打开课程开通面板核查价格展示 | 真实收款/退款/分账对账零误差；iOS 微信环境不展示违规虚拟商品价格与直接内购按钮 | 待正式商户号 |

---

## 5. 北京验收站实机部署记录（2026-11-30）

- **发布版本**：`7ccc5ada98f6af6d7af47d2e159ada66e5216abc`（四应用 `api` / `web` / `learn` / `admin` 统一 `linux/amd64` 固定摘要镜像，当前 `/srv/xmarching/current -> /srv/xmarching/releases/7ccc5ada98f6`）。
- **磁盘空间与备份演练**：经授权清理北京主机全部无容器旧镜像后可用空间 `2.14 GiB → 5.38 GiB`（不碰任何运行容器、数据卷与 `d295f3895510` 回退镜像）；上线前完成新备份 `xmarching-20261130T151811Z-1699956.sql.gz` 校验及临时隔离库 `70→83` 迁移演练（83 项通过 / 0 未完成 / 235 表，演练库已销毁）。
- **生产切换与数据状态**：停旧 API → 执行 `pnpm db:migrate`（无 `db:seed`）→ 重建四应用容器 → 更新并重载 Nginx → 原子切换 `current`。切换后 `completed_migrations = 83`、`articles = 5`、`users = 1`、`courses = 0`、`lessons = 0`、`flags = 21`（全部保持关闭），剩余磁盘 **`3.4 GiB`**。
- **公网 HTTPS 验收（25/25 全部通过）**：`https://xmarching.wangduoyu.online`（首页中英、赛季、社区、公约、利益关系、看片会、订单、收藏及新日场空状态插画 `/art/empty/no-orders.webp` & `no-favorites.webp`）、`https://xmarching.wangduoyu.online/learn`（学堂首页、直播、AI 伴学、校友、参演卡、伴学转交）、`https://xmarching-admin.wangduoyu.online/` 及 5 项安全隔离检查（`/api/admin`、`/api/internal`、`/api/docs` 返回 404，匿名 `/api/v1/me` 返回 401）全部通过。

