# 后端执行检查点

更新：2026-11-29。负责人确认 09 与 10 §1，授权按 next-steps §4 连续推进全部后端与后台。本文是恢复执行入口；模块证据记入 build-tracker，历史日志保留原路径，接口约定合并到 backend-frontend-requests-report。

- **范围**：server、contracts、deploy、apps/admin、packages/api-types、后端交接文档。官网、学堂及其包归 Claude；不动他人在途改动，不 push、不提交 .env。正式生产发布不在本次授权内；小程序只评估，阶段 6 的 App 与赛事 SaaS 不实施。
- **已完成**：上一轮密钥轮换、日场演示素材、海报与共用登录探针、数据盘点已提交 `3275c86`；证据见 [backend-phase0-report](backend-frontend-requests-report.md)。这些本地结果不等于 Linux 负载、真实平台或所有页面验收。
- **当前步骤**：步骤 0–7 后端/后台代码与本地流程完成，步骤 8 核心流程已完成，步骤 9 直播、IM、伴学与引用问答本地流程完成，转入步骤 10。学堂及之前模块已随 `54e5ddd` 更新北京；后续待 Claude 前台联通后联合部署。DEV 七项原联调开关开启，新增功能仍关，北京全关。明细以 build-tracker 为准。
- **北京验收站**：四应用已更新到不可变提交 `54e5ddda26c17ebd2fd3ad9b957df8ea3490f943`，43 项迁移、无 seed，原 5 文章/1 用户保留，19 项开关全关。备份 `xmarching-20261128T204226Z-2007539.sql.gz` 完成隔离恢复和升级验证；38 项 HTTPS/登录检查及三个入口浏览器通过。临时库/账号/隧道已清理，剩余约 1.77 GiB；旧 API 的本地完整层副本已核对，远端已移除。只能前滚修复，不能盲回切旧 API。见 deploy/beijing-acceptance/README.md 与 `server/.local/full-plan/beijing-54-*`。
- **后续顺序**：基础身份/策略/运营/指标 → 学校 → 图谱 → 认证年鉴 → 学堂 → 社区 → 机构对接 → 直播 IM AI → 赛季结算 → 创作者评测 → 知识内容 → 加固与验收，具体以 next-steps §4 为准。
- **步骤 7 已完成**：WP2.1–2.4 社区核心/问答/治理/异步看片会代码、后台、演示、本地流程完成。外部内容安全/服务号/AI/VOD 仅 MOCK，前台待 Claude；community 开关仍关，北京不变。
- **步骤 8–9 收口**：装备、会员/机构中心、对接/评价、机会/投递、赛季清单代码与本地核心流程完成；知识卡关联随步骤 12 接入。FR-29/30 完成；旧报告已归并。直播已提交 `25776ec`、IM 已提交 `6d732ca`；伴学/引用问答代码及本地流程完成，DEV/TEST 54 迁移，1 关键端到端、2 规则+6 契约、构建及后台分派保存通过，证据 companion-{e2e-accepted,unit-contract,ui-cleanup}.log。外部音视频、IM、模型与安全仍 MOCK。下一项为步骤 10 成绩冷静期与问询。
- **步骤 10 当前**：伴学已提交 `259a427`、成绩问询已提交 `3582795`，DEV/TEST 55 迁移。WP3.7 内容包代码及本地流程完成，DEV/TEST 56 迁移，1 端到端、8 规则/契约、后台构建通过，证据 content-packs-{e2e,rules-contract,admin-build,seed}.log。MOCK 与前台刷新限制见进度格。内容包已提交 `0d018c8`。WP3.3 履历与证书代码及本地流程完成，DEV/TEST 57 迁移，1 端到端、8 规则/契约及后台构建通过；实际 PDF/海报已生成，证据 resume-{e2e,rules-contract,admin-build,final-seed-render}.log。履历已提交 `89139fb`。WP3.5 平台收款与分账代码及本地流程完成：DEV/TEST 58 迁移，2 条关键流程、8 规则/契约、后台构建和演示幂等通过；证据 settlements-{e2e-first,e2e-split,rules-contract,admin-build,seed}.log。全部外部支付仍 MOCK、未部署。WP3.5 已提交 `6a0b12f`。WP3.11 数据看板 v2 代码及本地流程完成，DEV/TEST 59 迁移；1 关键流程、7 规则/契约、后台构建与演示幂等通过，证据 metrics-v2-{e2e-final,rules-contract,admin-accepted,seed}.log。已提交 `e5dc779`。WP4.1 赛期支持代码及本地流程完成：DEV/TEST 60 迁移，1 端到端、8 规则/契约、后台构建和演示通过，证据 event-ops-{e2e,rules-contract,admin-accepted,seed}.log；外部平台、前台与实际值守未验。已提交 `62d5f2e`，未部署。WP4.3 毕业与校友代码及本地流程完成，DEV/TEST 61 迁移；1 关键端到端、8 规则/契约、后台构建、实际海报及演示幂等通过，证据 alumni-{e2e-final,rules-contract,admin-build,seed}.log。前台刷新未验收，未部署。下一项步骤 11 测评结果与创作者市场；仍需接通 LIVE 看片会，步骤 12 补知识卡清单关联。
- **执行方式**：负责人再次要求提速。复用现有结构，关键业务/权限检查通过即提交；不重复点击已复用后台列表，不重复跑成功检查。只保留进度格、必要接口差异和本检查点，不新增报告。
- **实施约束**：未实现接口 501；新功能默认关；外部服务默认 MOCK；业务数值后台可配置。每模块独立提交，并区分代码完成、本地流程完成、外部平台实测。每次北京更新从不可变提交构建，先备份数据库。23→43 项迁移须先停止旧 API/worker；收藏迁移收窄旧字段后按前滚修复处理，不能盲回切旧 API。
- **限制**：真实供应商、微信真机、真实商户等实测依赖账号与设备；不以这些缺口阻止本地开发，也不把模拟通过写成真实通过。
