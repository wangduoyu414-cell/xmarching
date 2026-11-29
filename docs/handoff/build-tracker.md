# 总进度表

一次推进到全部完成用的进度表（做法见 [next-steps-2026-12](next-steps-2026-12.md)）。每个工作包一行，工作包的内容见 [10 开发总计划](../10-开发总计划-v1.md)。

- GPT 更新“后端与后台”列，Claude 更新“官网与学堂”列，外部服务的真实验收谁做谁填。
- 状态依次是：未开始 → 契约 → 进行中 → 代码完成 → 本地通过 → 已部署（验收站）→ 真实验收。不涉及的写“—”。
- “顺序”是 next-steps §4 里 GPT 的步骤号；官网和学堂的页面跟着对应步骤做。
- 后端证据写在对应格；下列日志路径均相对 `server/.local/full-plan/`。外部平台未实测的保持待账号/设备，不用本地或 MOCK 代替。
- 北京验收站：四应用版本 `54e5ddda26c17ebd2fd3ad9b957df8ea3490f943`，43 迁移、19 开关全关，覆盖步骤 0–6；后续模块待前台联通后联合更新。备份恢复及 38 项检查见 `beijing-54-{probe-migrate,cutover,http,finalize,cleanup}.log`；恢复限制见 [验收站维护](../../deploy/beijing-acceptance/README.md)。

## 进行中的两条线

| 线 | 后端与后台（GPT） | 官网与学堂（Claude） | 外部实测 |
|---|---|---|---|
| A. 11 月调整 | 代码完成，已随 `57c4f1a` 部署；[验收站证据](backend-beijing-2026-11-28.md) | 本地通过：赛季与赛事、社区回顾、关于我们与名人堂（`57c4f1a`，已部署）；学堂入口与培训研学在线报名（`c0c7f82`）；首页入口、报名向导队伍照片与简介（`fadab41`）。剩：首屏配置化与标定工具；课程详情、播放器、我的学习放进学堂（WP1.8、1.9）。见 [revamp-2026-11-progress](revamp-2026-11-progress.md) | 在线报名、关注提醒待演示数据（FR-15） |
| B. 日场改版 | 代码、本地流程完成；已随 `57c4f1a` 部署，见 [验收站证据](backend-beijing-2026-11-28.md) | 本地通过：外框、整页深色页面、名人堂肖像、空状态（`d0b3acf`、`57c4f1a`，已部署；`c0c7f82`、`fadab41` 待部署）。剩：订单和收藏的空状态插画、样张同步、视觉规范定稿。见 [rizhang-migration-progress](rizhang-migration-progress.md) | — |

## 10 号计划

| 工作包 | 优先级 | 顺序 | 后端与后台（GPT） | 官网与学堂（Claude） | 外部实测 |
|---|---|---|---|---|---|
| WP0.1 约定与契约 | P0 | 0–1 | 代码完成、本地流程完成：743 操作（658 实现、22 沿用、63 草案），契约与类型已同步；`checklists-contract.log`。 | 核对中：学堂用到的接口已按页面核对（身份、学校与入团、家长、课程、课时、进度、底栏、通知），缺口记为 FR-17–21；社区档案页的接口做页面时核对 | — |
| WP0.2 技术实测 | P0 | 13 | 海报渲染及共用登录本地流程完成；`server/.local/phase0-poster/results.json`、`server/.local/phase0-learn/http-results.json`。负载与真实平台留在步骤 13。 | 微信内姿态帧率、iOS 录像录音：未开始 | 内容安全、TRTC、服务号：待账号 |
| WP0.3 数据盘点与实体草稿 | P0 | 4 | 代码完成、本地流程完成：历史档案转换及重放不覆盖人工数据；`history-e2e.log`, `history-{applied,replayed}.json`。北京未执行转换。 | — | — |
| WP0.4 设计稿 | P0 | 6 | — | 改为直接做真页面；学堂首页和课程页先给你看 | — |
| WP0.5 2026 年鉴轻量版 | P1 | 5 | 代码完成、本地流程完成：公开年鉴与 PDF；`yearbook-{e2e-pass,unit}.log`。 | 并入 WP5.3 | — |
| WP0.6 内容与运营准备 | P0 | — | — | — | 你方：拍点表、定妆、种子名单、学校名单 |
| WP1.1 身份、范围角色与管理员占位 | P0 | 2 | 代码完成、本地流程完成：身份、范围角色、后台与审计；`identity-{unit-final,http-compat-final}.log`。 | 未开始 | — |
| WP1.2 开关中心 v1 | P0 | 2 | 代码完成、本地流程完成：开关、范围继承/锁定及未成年人策略；`policy-{unit,http}-final.log`。 | 未开始 | — |
| WP1.3 学校库、学校归属与邀请码入团 | P0 | 3 | 代码完成、本地流程完成：学校、入团、监护与教师管理；`schools-e2e-third.log`、`learning-fixes-e2e.log`。 | 未开始 | — |
| WP1.4 认证与认领 | P0 | 5 | 代码完成、本地流程完成：认证、认领、注销证据及合并撤销；`claims-{e2e-pass,private-final,list-final}.log`。 | 未开始 | — |
| WP1.5 图谱 v1 | P0 | 4 | 代码完成、本地流程完成：人物、节目、署名、曲目、师承及公开 DTO；`frontend-views-{e2e,graph-final}.log`。 | 未开始 | — |
| WP1.6 关注、分享与核验 | P0 | 4 | 代码完成、本地流程完成：关注、核验、私有海报及扫码归因；`share-{e2e-checked,qr-decode}.log`。 | 未开始 | 微信分享：待服务号 |
| WP1.7 官网导航、首页与社区档案页 | P0 | 4 | 代码完成、本地流程完成：FR-23/27 概览与本机档案、FR-24 首页配置与标定；`overview-e2e.log`、`hero-{e2e,ui-cleanup}.log`。 | 进行中：导航、首页五个入口、学堂介绍页、页头“进入学堂”、搜索八类（`96b3f84`）；乐团名录与核验页（`cec2d2a`）、年鉴页（`690b86c`）；节目、人物、机构名录与机构页，乐团页“节目档案”（`3b64cea`，本机 80 次打开无溢出）。待：社区首页 `/community`（FR-23 已就绪）、首页主画面读后台配置（FR-24 已就绪） | — |
| WP1.8 学堂骨架 `apps/learn` | P0 | 2 | 共用登录与学堂网关本地流程完成；`server/.local/phase0-learn/http-results.json`。 | 进行中（`6246777`、`d7788a1`）：骨架、底栏读后台配置、按身份首页、首次进入（选身份 → 选学校或邀请码）、入团落地页、我的、消息、乐团、赛事入口、家长视图（待同意事项、孩子本周、扫码绑定）。待：乐团主页、`/learn/manage`（等 FR-25）、隐私设置；本机开关见 FR-21，部署见 FR-20 | — |
| WP1.9 课程框架与播放器 v1 | P0 | 6 | 代码完成、本地流程完成：课程、时间轴、技能、营与挑战；`curriculum-e2e-final.log`、`camps-e2e-close.log`。 | 进行中（`6246777`、`4afe338`）：课程列表、课程详情（阶段、解锁、试看）、课时页：视频（签名 HLS、动态水印、进度）和拍点跟练播放器（平面版，`packages/timeline`）。本地通过（真实接口）：“学堂课程”开关关着时视频课走原有播放接口，进度写入“我的学习”，首页出现“接着学”。待：3D 示范员、队形播放器、要领卡（FR-18） | 点播加密：待账号 |
| WP1.10 打卡与印章 | P0 | 6 | 代码完成、本地流程完成：打卡、印章、请假、周出勤与聚合榜；`checkins-e2e-close.log`、`learning-fixes-e2e.log`。 | 学生端完成（`d9d288d`、`f9a3673`、`31a67c0`）：打卡与印章册、学完盖章、本周出勤与补卡、乐团或学习营打卡墙、请假；本机真实接口走通。待：老师看出勤和批请假（随教师工作台） | — |
| WP1.11 企业微信客服链接 | P1 | 6 | 代码完成、本地流程完成：客服链接、后台配置及保存；`customer-service-{e2e,ui-cleanup}.log`。 | 未开始 | 企业微信：待账号 |
| WP1.12 运营台 v1 与自动化规则 | P0 | 2 | 代码完成、本地流程完成：运营待办、自动规则、回复模板与摘要；`ops-{http-ready,unit-sla}.log`。 | — | — |
| WP1.13 历史补录与实体合并 | P1 | 4 | 代码完成、本地流程完成：补录、查重、合并与完整度；`backfill-e2e-final.log`。 | — | — |
| WP1.14 利益关系说明与种子名单 | P1 | 4 | 代码完成、本地流程完成：公开说明、种子跟进和合作到期；`disclosures-e2e.log`。FR-30 lang 查询通过（`fr30-e2e.log`）。 | 未开始 | — |
| WP1.15 行为事件、指标与搜索扩展 | P0 | 2、4 | 代码完成、本地流程完成：行为事件、指标与搜索；`analytics-http-ready.log`、`search-{e2e-pass,privacy-final}.log`。 | 未开始 | — |
| WP2.1 社区内容核心 | P0 | 7 | 代码完成、本地流程完成：分区、帖子、评论、关注流及后台；`community-{e2e-final,unit-contract}.log`。 | 未开始 | — |
| WP2.2 审核与治理 | P0 | 7 | 代码完成、本地流程完成：审核、举报、处罚、申诉与贡献；`community-{governance-final,ui-cleanup}.log`。内容安全仅 MOCK。 | 未开始 | 内容安全：待账号 |
| WP2.3 广场与问答 | P0 | 7 | 代码完成、本地流程完成：问答、采纳、排序与摘要；`community-e2e-final.log`。服务号仅 MOCK。 | 未开始 | — |
| WP2.4 看片会 v1：异步 | P1 | 7 | 代码完成、本地流程完成：异步投稿、点评、公开授权及后台；`clinic-{e2e-reviewed,ui-cleanup}.log`。AI/VOD 仅 MOCK。 | 未开始 | — |
| WP2.5 装备库与装备墙 | P0 | 8 | 代码完成、本地流程完成：装备、墙、合并及后台；`gear-{e2e-accepted,unit-contract,ui-cleanup}.log`。 | 未开始 | — |
| WP2.6 需求单 v1：仅撮合 | P0 | 8 | 代码完成、本地流程完成：需求、私密报价、比价、双确认成交；`matching-{final-e2e,unit-contract}.log`。 | 未开始 | — |
| WP2.7 机构入驻与会员费 | P0 | 8 | 代码完成、本地流程完成：会员、优惠、产品、发票及品类多语言；`org-{e2e-regression,brand-expiry}.log`、`fr30-{category-final,contract,migration}.log`。支付仅 MOCK。 | 未开始 | 支付：待商户 |
| WP2.8 机构中心 v1 `/learn/org` | P0 | 8 | 代码完成、本地流程完成：机构成员、产品、会员、收件箱和统计；`org-brand-expiry.log`、`matching-final-e2e.log`。 | 未开始 | — |
| WP2.9 直播 | P1 | 9 | 代码完成、本地流程完成：排期/角色、出勤与测验、预审弹幕、邀请上麦、共享课件状态及受保护回放，52 迁移；1 关键端到端、2 规则单元、6 契约及后台保存通过，见 `live-{e2e-accepted,unit-contract,admin-final,ui-cleanup}.log`。外部平台实测未完成：TRTC/录制 MOCK，真机/降级/负载待验。 | 未开始 | TRTC：待账号 |
| WP2.10 AI 伴学 v1 | P1 | 9 | 契约：草案 501，见 backend-contract-draft；业务未实现 | 未开始 | 大模型：待账号 |
| WP2.11 录像作业与按拍点评 | P0 | 6 | 代码完成、本地流程完成；支持手机录像、退回后一次重交及历史点评。FR-29 同内容重交返回 409，定向端到端通过（`server/.local/full-plan/fr29-e2e.log`）；外部真机未测 | 学生端完成（`d9d288d`、`f9a3673`、`31a67c0`）：交录像、录音、打卡作业，看按拍点评（标注按千分比对位），退回后重交；本机真实接口走通，录像点评用模拟数据检查。待：老师布置与逐拍点评（教师工作台）、微信真机 | — |
| WP2.12 开通与付费 | P0 | 6 | 代码完成、本地流程完成：课程开通、兑换、团体、订单与退款；`entitlements-{e2e-fx,e2e-financial,unit-final}.log`。支付仅 MOCK。 | 未开始 | 支付：待商户 |
| WP2.13 频道与聊天 | P1 | 9 | 代码完成、本地流程完成：频道/私聊/发送前策略、保密访问及家长对象名单、后台审批、53 迁移。1 关键端到端、2 规则+6 契约及构建通过；`server/.local/full-plan/im-{e2e-pass,unit-contract,ui-cleanup}.log`。外部平台实测：仅 MOCK，真实 IM/回调/保密预览未测。 | 未开始 | 即时通讯：待账号 |
| WP2.14 教师工作台 v1 `/learn/teach` | P0 | 6 | 请假/周出勤、乐团/声部/营作业列表、评分、按拍点评及营内名单接口代码与本地完成；教师前端待接。见 WP1.10 / WP2.11 / [学习营](backend-frontend-requests-report.md)。 后端/后台已随 `54e5ddd` 部署（新开关全关）；见 [联合更新](backend-frontend-requests-report.md)。 | 未开始 | — |
| WP3.1 赛季清单 | P0 | 8 | 代码完成、本地流程完成：报名生成、指派/依赖、需求关联、提醒与后台；51 迁移，1 关键端到端、2 规则单元、6 契约及后台保存通过，见 `checklists-{e2e-accepted,unit-contract,contract,ui-cleanup}.log`。外部平台实测不涉及；知识卡关联待步骤 12。 | 未开始 | — |
| WP3.2 机会与招募 | P0 | 8 | 代码完成、本地流程完成：机会审核、私密投递、家长同意与履历确认；`opportunities-{e2e,unit-contract,ui-cleanup}.log`。 | 未开始 | — |
| WP3.3 履历与证书导出 | P0 | 10 | 未开始 | 未开始 | — |
| WP3.4 评价 | P1 | 8 | 代码完成、本地流程完成：成交评价、回复、审核与举报；`matching-final-e2e.log`。 | 未开始 | — |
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
| WP5.3 年度回顾与年鉴 | P0 | 5 | 代码/后台完成；本地 2 端到端、6 单元/契约及 PDF/浏览器检查通过；外部未实测、待前端。见 [证据](backend-frontend-requests-report.md) 后端/后台已随 `54e5ddd` 部署（新开关全关）；见 [联合更新](backend-frontend-requests-report.md)。 | 未开始 | — |
| WP5.4 年度评选 | P2 | 12 | 未开始 | 未开始 | — |
| WP5.5 二手与租赁 | P2 | 12 | 未开始 | 未开始 | — |
| WP5.6 行业报告 | P2 | 12 | 未开始 | 未开始 | — |
| WP5.7 小程序评估与地区扩展 | P2 | 13 | 只做评估 | 只做评估 | — |
