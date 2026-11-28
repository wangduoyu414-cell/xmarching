# 总进度表

一次推进到全部完成用的进度表（做法见 [next-steps-2026-12](next-steps-2026-12.md)）。每个工作包一行，工作包的内容见 [10 开发总计划](../10-开发总计划-v1.md)。

- GPT 更新“后端与后台”列，Claude 更新“官网与学堂”列，外部服务的真实验收谁做谁填。
- 状态依次是：未开始 → 契约 → 进行中 → 代码完成 → 本地通过 → 已部署（验收站）→ 真实验收。不涉及的写“—”。
- “顺序”是 next-steps §4 里 GPT 的步骤号；官网和学堂的页面跟着对应步骤做。
- 状态后面写证据的位置（交接文档、提交号）。

## 进行中的两条线

| 线 | 后端与后台（GPT） | 官网与学堂（Claude） | 外部实测 |
|---|---|---|---|
| A. 11 月调整 | 代码完成，已随 `57c4f1a` 部署；[验收站证据](backend-beijing-2026-11-28.md) | 本地通过：赛季与赛事、社区回顾、关于我们与名人堂（`57c4f1a`，已部署）；学堂入口与培训研学在线报名（`c0c7f82`）；首页入口、报名向导队伍照片与简介（`fadab41`）。剩：首屏配置化与标定工具；课程详情、播放器、我的学习放进学堂（WP1.8、1.9）。见 [revamp-2026-11-progress](revamp-2026-11-progress.md) | 在线报名、关注提醒待演示数据（FR-15） |
| B. 日场改版 | 代码、本地流程完成；已随 `57c4f1a` 部署，见 [验收站证据](backend-beijing-2026-11-28.md) | 本地通过：外框、整页深色页面、名人堂肖像、空状态（`d0b3acf`、`57c4f1a`，已部署；`c0c7f82`、`fadab41` 待部署）。剩：订单和收藏的空状态插画、样张同步、视觉规范定稿。见 [rizhang-migration-progress](rizhang-migration-progress.md) | — |

## 10 号计划

| 工作包 | 优先级 | 顺序 | 后端与后台（GPT） | 官网与学堂（Claude） | 外部实测 |
|---|---|---|---|---|---|
| WP0.1 约定与契约 | P0 | 0–1 | 代码、本地流程完成：586 操作（324 实现、22 沿用、240 草案）；分享核心已完成待前端接入，基础契约已部署。见 [分享交付](backend-sharing-report.md) 后端/后台已随 `54e5ddd` 部署（新开关全关）；见 [联合更新](backend-frontend-requests-report.md)。 | 核对中：学堂用到的接口已按页面核对（身份、学校与入团、家长、课程、课时、进度、底栏、通知），缺口记为 FR-17–21；社区档案页的接口做页面时核对 | — |
| WP0.2 技术实测 | P0 | 13 | 海报渲染、`/learn` 共用登录：本机通过（[backend-phase0-report](backend-phase0-report.md)） | 微信内姿态帧率、iOS 录像录音：未开始 | 内容安全、TRTC、服务号：待账号 |
| WP0.3 数据盘点与实体草稿 | P0 | 4 | 代码/本地流程完成：转换 10 人物、11 机构、3 节目草稿；4 作品/3 成绩关联，重跑零变更，1 组重名候选；沿用档案后台，未在北京执行。见 [证据](backend-graph-report.md) 后端/后台已随 `54e5ddd` 部署（新开关全关）；见 [联合更新](backend-frontend-requests-report.md)。 | — | — |
| WP0.4 设计稿 | P0 | 6 | — | 改为直接做真页面；学堂首页和课程页先给你看 | — |
| WP0.5 2026 年鉴轻量版 | P1 | 5 | 代码/本地流程完成：认领登记、公开年鉴与 PDF；见 [年鉴证据](backend-yearbook-report.md)，待前端 后端/后台已随 `54e5ddd` 部署（新开关全关）；见 [联合更新](backend-frontend-requests-report.md)。 | 并入 WP5.3 | — |
| WP0.6 内容与运营准备 | P0 | — | — | — | 你方：拍点表、定妆、种子名单、学校名单 |
| WP1.1 身份、范围角色与管理员占位 | P0 | 2 | 代码完成；本地身份/角色/后台流程完成，核心已随 `4e54561` 部署，学校待办联动已在 WP1.3 本地通过；[证据](backend-identity-report.md) 后端/后台已随 `54e5ddd` 部署（新开关全关）；见 [联合更新](backend-frontend-requests-report.md)。 | 未开始 | — |
| WP1.2 开关中心 v1 | P0 | 2 | 代码完成、本地流程完成：53 键、真实范围继承/锁定、未成年人规则、后台与审计；后续领域范围随所属模块接入；外部平台不涉及，已随 `4e54561` 部署。见 [证据](backend-policy-report.md) 后端/后台已随 `54e5ddd` 部署（新开关全关）；见 [联合更新](backend-frontend-requests-report.md)。 | 未开始 | — |
| WP1.3 学校库、学校归属与邀请码入团 | P0 | 3 | 代码完成；本地流程完成：学校/审核/邀请码/监护、后台、名录、演示数据及 7 项端到端通过。外部平台未实测；前端待接入。见 [证据](backend-schools-report.md)；FR-25/26/28 与重交相关修正代码完成、本地流程完成，外部平台实测待设备/账号，见 [联调记录](backend-frontend-requests-report.md)。 后端/后台已随 `54e5ddd` 部署（新开关全关）；见 [联合更新](backend-frontend-requests-report.md)。 | 未开始 | — |
| WP1.4 认证与认领 | P0 | 5 | 代码/后台完成；本地 5 项端到端、15 项单元/契约通过，含注销私有证据、合并撤销和导出；外部未实测、前端待接入。见 [证据](backend-claims-report.md) 后端/后台已随 `54e5ddd` 部署（新开关全关）；见 [联合更新](backend-frontend-requests-report.md)。 | 未开始 | — |
| WP1.5 图谱 v1 | P0 | 4 | 核心代码/后台完成、本地流程完成：9 表及报名/作品/成绩关联，25 项端到端通过；实体合并已在 WP1.13 本地完成，前端待接入。见 [证据](backend-graph-report.md)；FR-17/18/22 页面契约已补齐（按相关项），见 [联调记录](backend-frontend-requests-report.md) 后端/后台已随 `54e5ddd` 部署（新开关全关）；见 [联合更新](backend-frontend-requests-report.md)。 | 未开始 | — |
| WP1.6 关注、分享与核验 | P0 | 4 | 核心代码/后台、本地流程完成：3 表、旧赛事迁移、私有 PNG/扫码归因/实时核验；4 项端到端通过。装备/社区等目标随对应模块接入。见 [证据](backend-sharing-report.md) 后端/后台已随 `54e5ddd` 部署（新开关全关）；见 [联合更新](backend-frontend-requests-report.md)。 | 未开始 | 微信分享：待服务号 |
| WP1.7 官网导航、首页与社区档案页 | P0 | 4 | 档案接口见 WP1.5、1.6；FR-23 概览与 FR-27 本机公开演示代码完成、本地流程完成（2 端到端、9 单元/契约），外部平台实测未完成；问答数待步骤 7；FR-24 首页配置/标定后台代码与本地完成（12 端到端、7 单元/契约），官网待接。见 [联调记录](backend-frontend-requests-report.md) 后端/后台已随 `54e5ddd` 部署（新开关全关）；见 [联合更新](backend-frontend-requests-report.md)。 | 进行中：导航、首页五个入口、学堂介绍页 `/learning`、页头“进入学堂”、搜索加乐团／节目／人物／机构四类（`96b3f84`）；乐团名录 `/teams`、核验页 `/verify/[code]`（`cec2d2a`）、年鉴页（`690b86c`，开关关着时 404）。本地通过：18 个页面 × 八种语言 × 375/1440 共 288 次打开，无横向溢出。节目、人物、机构页等 FR-22，社区首页等 FR-23 | — |
| WP1.8 学堂骨架 `apps/learn` | P0 | 2 | 网关见 WP0.2 后端/后台已随 `54e5ddd` 部署（新开关全关）；见 [联合更新](backend-frontend-requests-report.md)。 | 进行中（`6246777`、`d7788a1`）：骨架、底栏读后台配置、按身份首页、首次进入（选身份 → 选学校或邀请码）、入团落地页、我的、消息、乐团、赛事入口、家长视图（待同意事项、孩子本周、扫码绑定）。待：乐团主页、`/learn/manage`（等 FR-25）、隐私设置；本机开关见 FR-21，部署见 FR-20 | — |
| WP1.9 课程框架与播放器 v1 | P0 | 6 | 代码/后台、本地流程完成：5 端到端、7 单元/契约及后台检查通过；付费开通接 WP2.12，学堂待接。见 [课程证据](backend-curriculum-report.md)；FR-17/18/22 页面契约已补齐（按相关项），见 [联调记录](backend-frontend-requests-report.md)；学习营/挑战、CAMP 打卡与作业代码/后台/本地完成（8 端到端、8 单元/契约），见 [学习营证据](backend-camps-report.md)。 后端/后台已随 `54e5ddd` 部署（新开关全关）；见 [联合更新](backend-frontend-requests-report.md)。 | 进行中（`6246777`、`4afe338`）：课程列表、课程详情（阶段、解锁、试看）、课时页：视频（签名 HLS、动态水印、进度）和拍点跟练播放器（平面版，`packages/timeline`）。本地通过（真实接口）：“学堂课程”开关关着时视频课走原有播放接口，进度写入“我的学习”，首页出现“接着学”。待：3D 示范员、队形播放器、要领卡（FR-18） | 点播加密：待账号 |
| WP1.10 打卡与印章 | P0 | 6 | 代码完成、本地流程完成：打卡/印章、请假与周出勤、后台及演示；4 模块端到端、4 课程回归、12 单元/策略/契约通过，外部未实测、待前端。见 [证据](backend-checkins-report.md)；FR-25/26/28 与重交相关修正代码完成、本地流程完成，外部平台实测待设备/账号，见 [联调记录](backend-frontend-requests-report.md)。 后端/后台已随 `54e5ddd` 部署（新开关全关）；见 [联合更新](backend-frontend-requests-report.md)。 | 未开始 | — |
| WP1.11 企业微信客服链接 | P1 | 6 | 代码完成、本地流程完成：迁移 39；8 端到端、2 单元、类型/后台构建通过，后台实际保存成功。外部平台实测待企业微信账号；见 [联调记录](backend-frontend-requests-report.md)。 后端/后台已随 `54e5ddd` 部署（新开关全关）；见 [联合更新](backend-frontend-requests-report.md)。 | 未开始 | 企业微信：待账号 |
| WP1.12 运营台 v1 与自动化规则 | P0 | 2 | 核心代码完成、本地流程完成：待办/规则/回复模板/摘要；学校来源已在 WP1.3 本地通过；认证、认领随各模块接通补验。外部仅 MOCK，核心已随 `4e54561` 部署；见 [证据](backend-operations-report.md) 后端/后台已随 `54e5ddd` 部署（新开关全关）；见 [联合更新](backend-frontend-requests-report.md)。 | — | — |
| WP1.13 历史补录与实体合并 | P1 | 4 | 代码完成、本地流程完成：五类补录、查重/提交、实体合并/308、完整度及后台；3 端到端、2 单元、5 契约通过。见 [证据](backend-backfill-report.md) 后端/后台已随 `54e5ddd` 部署（新开关全关）；见 [联合更新](backend-frontend-requests-report.md)。 | — | — |
| WP1.14 利益关系说明与种子名单 | P1 | 4 | 代码完成、本地流程完成：公开说明、私有种子跟进、合作标识到期与后台；3 端到端/2 单元/5 契约通过，待前端。见 [证据](backend-disclosures-report.md) 后端/后台已随 `54e5ddd` 部署（新开关全关）；见 [联合更新](backend-frontend-requests-report.md)。 | 未开始 | — |
| WP1.15 行为事件、指标与搜索扩展 | P0 | 2、4 | 事件/日指标本批代码完成、本地流程完成（8 项模块端到端、29 项回归、后台实测）；核心已随 `4e54561` 部署（[发布证据](backend-beijing-foundation-2026-11-28.md)），外部点播仅 MOCK。搜索扩展/词表代码与本地流程完成（2 端到端、9 单元/契约及后台检查），待官网；后续领域发事件随所属模块接入。见 [搜索交付](backend-search-report.md)、[指标证据](backend-analytics-report.md) 后端/后台已随 `54e5ddd` 部署（新开关全关）；见 [联合更新](backend-frontend-requests-report.md)。 | 未开始 | — |
| WP2.1 社区内容核心 | P0 | 7 | 代码完成、本地流程完成：分区/成员、内容/问答/锚点评论、反应/标签、关注流/相似问题、后台与演示齐备；迁移 44，6 端到端与 10 单元/契约通过。外部平台实测未完成；待前端联合部署，见 [联调证据](backend-frontend-requests-report.md)。 | 未开始 | — |
| WP2.2 审核与治理 | P0 | 7 | 代码完成、本地流程完成：审核/举报/处罚/申诉、版主/信任/贡献/学时、关键词/运营待办；后台浏览器审核保存通过，独立权限复核无阻断。外部平台实测未完成，内容安全仅 MOCK；见 [联调证据](backend-frontend-requests-report.md)。 | 未开始 | 内容安全：待账号 |
| WP2.3 广场与问答 | P0 | 7 | 代码完成、本地流程完成：身份加权排序、采纳/立即站内通知、未成年人分区限制、每周摘要审核与站内发送；问答计数接社区概览。外部平台实测未完成，服务号仅 MOCK；见 [联调证据](backend-frontend-requests-report.md)。 | 未开始 | — |
| WP2.4 看片会 v1：异步 | P1 | 7 | 契约：草案 501，见 backend-contract-draft；业务未实现 | 未开始 | — |
| WP2.5 装备库与装备墙 | P0 | 8 | 契约：草案 501，见 backend-contract-draft；业务未实现 | 未开始 | — |
| WP2.6 需求单 v1：仅撮合 | P0 | 8 | 契约：草案 501，见 backend-contract-draft；业务未实现 | 未开始 | — |
| WP2.7 机构入驻与会员费 | P0 | 8 | 机构档案、成员、品类核心代码及本地流程完成，见 [档案交付](backend-graph-report.md)；套餐/年费/发票仍草案 501 | 未开始 | 支付：待商户 |
| WP2.8 机构中心 v1 `/learn/org` | P0 | 8 | 接口见 WP2.5–2.7 | 未开始 | — |
| WP2.9 直播 | P1 | 9 | 契约：草案 501，见 backend-contract-draft；业务未实现 | 未开始 | TRTC：待账号 |
| WP2.10 AI 伴学 v1 | P1 | 9 | 契约：草案 501，见 backend-contract-draft；业务未实现 | 未开始 | 大模型：待账号 |
| WP2.11 录像作业与按拍点评 | P0 | 6 | 乐团/声部作业与按拍点评代码/后台/本地完成；CAMP 已接通，FR-19 可接。验证见 [作业](backend-homework-report.md) / [学习营](backend-camps-report.md)；真机待验。FR-25/26/28 与重交相关修正代码完成、本地流程完成，外部平台实测待设备/账号，见 [联调记录](backend-frontend-requests-report.md)。 后端/后台已随 `54e5ddd` 部署（新开关全关）；见 [联合更新](backend-frontend-requests-report.md)。 | 未开始 | — |
| WP2.12 开通与付费 | P0 | 6 | 代码/后台、本地流程完成：7 模块端到端、8 既有支付回归、8 单元/契约通过；演示、家长审批、席位/兑换、到账与退款齐备，待学堂/真实商户。见 [证据](backend-learning-commerce-report.md) 后端/后台已随 `54e5ddd` 部署（新开关全关）；见 [联合更新](backend-frontend-requests-report.md)。 | 未开始 | 支付：待商户 |
| WP2.13 频道与聊天 | P1 | 9 | 契约：草案 501，见 backend-contract-draft；业务未实现 | 未开始 | 即时通讯：待账号 |
| WP2.14 教师工作台 v1 `/learn/teach` | P0 | 6 | 请假/周出勤、乐团/声部/营作业列表、评分、按拍点评及营内名单接口代码与本地完成；教师前端待接。见 WP1.10 / WP2.11 / [学习营](backend-camps-report.md)。 后端/后台已随 `54e5ddd` 部署（新开关全关）；见 [联合更新](backend-frontend-requests-report.md)。 | 未开始 | — |
| WP3.1 赛季清单 | P0 | 8 | 契约：草案 501，见 backend-contract-draft；业务未实现 | 未开始 | — |
| WP3.2 机会与招募 | P0 | 8 | 契约：草案 501，见 backend-contract-draft；业务未实现 | 未开始 | — |
| WP3.3 履历与证书导出 | P0 | 10 | 未开始 | 未开始 | — |
| WP3.4 评价 | P1 | 8 | 契约：草案 501，见 backend-contract-draft；业务未实现 | 未开始 | — |
| WP3.5 平台收款模式 | P1 | 10 | 契约：草案 501，见 backend-contract-draft；业务未实现 | 未开始 | 支付分账：待开通 |
| WP3.6 成绩讨论规则与成绩问询 | P0 | 10 | 契约：草案 501，见 backend-contract-draft；业务未实现 | 未开始 | — |
| WP3.7 48 小时内容包 | P0 | 10 | 契约：草案 501，见 backend-contract-draft；业务未实现 | 未开始 | — |
| WP3.8 摄像头跟练检测 | P1 | 11 | 契约：草案 501，见 backend-contract-draft；业务未实现 | 未开始 | 微信真机 |
| WP3.9 打击乐录音评测 | P1 | 11 | 契约：草案 501，见 backend-contract-draft；业务未实现 | 未开始 | 微信真机 |
| WP3.10 创作者市场 | P1 | 11 | 契约：草案 501，见 backend-contract-draft；业务未实现 | 未开始 | 支付：待商户 |
| WP3.11 数据看板 v2 | P1 | 10 | 契约：草案 501，见 backend-contract-draft；业务未实现 | — | — |
| WP3.12 赛前集训专题 | P1 | 12 | 未开始 | 未开始 | — |
| WP4.1 赛事期的运营支持 | P0 | 10 | 未开始 | 未开始 | — |
| WP4.2 压测与加固 | P0 | 13 | 未开始 | 未开始 | — |
| WP4.3 毕业“最后一场”与校友 | P1 | 10 | 未开始 | 未开始 | — |
| WP5.1 知识卡与专题 | P0 | 12 | 契约：草案 501，见 backend-contract-draft；业务未实现 | 未开始 | — |
| WP5.2 带引用的 AI 问答 | P1 | 9 | 契约：草案 501，见 backend-contract-draft；业务未实现 | 未开始 | 大模型：待账号 |
| WP5.3 年度回顾与年鉴 | P0 | 5 | 代码/后台完成；本地 2 端到端、6 单元/契约及 PDF/浏览器检查通过；外部未实测、待前端。见 [证据](backend-yearbook-report.md) 后端/后台已随 `54e5ddd` 部署（新开关全关）；见 [联合更新](backend-frontend-requests-report.md)。 | 未开始 | — |
| WP5.4 年度评选 | P2 | 12 | 未开始 | 未开始 | — |
| WP5.5 二手与租赁 | P2 | 12 | 未开始 | 未开始 | — |
| WP5.6 行业报告 | P2 | 12 | 未开始 | 未开始 | — |
| WP5.7 小程序评估与地区扩展 | P2 | 13 | 只做评估 | 只做评估 | — |
