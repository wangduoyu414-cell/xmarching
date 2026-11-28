# WP1.14 利益关系说明与种子名单

2026-11-28。

- **代码完成**：Disclosure、SeedProgramEntry 两表和机构权益/义务字段，第 28 项迁移；公开说明及两组后台增改查删、机构合作标识、演示数据。已有档案合并同时迁移说明和种子引用。
- **本地流程完成**：DEV/TEST 迁移通过；3 项真实 MySQL/HTTP 端到端、2 单元、5 契约通过，覆盖公开有效期、关联对象下线、隐私、版本冲突、合并引用、合作标识到期和撤权。OpenAPI/types、ESLint、后台构建及样式检查通过。浏览器查看演示说明、种子名单和两个编辑表单，未提交真实业务改动，控制台无错误。
- **外部平台实测**：本模块不调用新供应商。官网/装备页展示待 Claude 接入，未部署北京；装备目标仍 501，随装备模块实现。

## 接口与默认值

- `/api/v1/disclosures?targetType=ORG&targetId=<id>` 返回当前有效且关联档案可见的说明；无目标参数用于总说明页，仍可分页。targetType/targetId 成对传入，响应 no-store。沿用 graph 开关，机构可见性另服从 organizations。
- 说明默认不公开；后台支持代理、经销、协办、赞助、自营、投资、雇佣及其他关系。仅公开 ORG/EVENT/PRODUCT 的有效关联；不把私有种子备注放进公开响应。
- 种子计划状态仅作跟进记录，JOINED 不授予账号、机构角色或付费权益。同一计划/档案保持唯一，删除是留痕移除，不可用删除重复发起招募；暂停跟进使用 PAUSED。管理员可填写负责人，普通运营在页面可选择本人或保留既有负责人。
- 创始合作伙伴仅后台 `OrganizationAdminPatchDto` 可改，须有到期日、权益和义务；公开布尔值到期自动为 false。普通机构编辑 DTO 不包含这些字段。首年免费在机构套餐模块兑现，本模块不变更收费或会员状态。
- 演示说明明确标注为模拟，public=false；演示种子为 CANDIDATE。种子脚本重跑保留人工改动，所有新功能开关仍关。

证据：`server/.local/full-plan/disclosures-{dev-migration,e2e,unit,lint-final,admin-build-final,style,browser-fixture,browser-cleanup}.log`；后台仅既有大包警告。浏览器实际写入由 HTTP 端到端覆盖。
