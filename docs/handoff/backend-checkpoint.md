# 后端执行检查点

更新：2026-11-29。负责人确认 09 与 10 §1，授权持续推进后端与后台。模块证据只记 build-tracker，接口约定集中到 backend-frontend-requests-report。

- **范围**：server、contracts、deploy、apps/admin、packages/api-types、后端交接文档。官网、学堂及其包归 Claude；不动他人在途改动，不 push、不提交 .env。正式生产发布另行决定；小程序只评估，阶段 6 的 App 与赛事 SaaS 不实施。
- **代码与本地流程**：步骤 0–12 后端/后台完成；步骤 13 的 API 负载、海报/搜索降级、告警、备份恢复、天津地区准备和小程序评估完成。DEV/TEST 69 迁移，916 操作（894 实现、22 沿用），原附录 B 无剩余草案；FR-20–30 后端项完成。具体证据及限制见 build-tracker。
- **北京验收站**：API `fba74e765ebdfb2b30eb954934d9fd8414e76586`；官网、学堂、后台沿用联合构建 `74b07b136ebd537e7a556941aa9ae19bda8f9beb`，包含 Claude 的 31a67c0、3b64cea。current 指向 `/srv/xmarching/releases/fba74e765ebd`；69 迁移、0 未完成，未 seed，保留 5 文章/1 用户，19 开关全关。
- **发布证据**：联合更新前备份 `xmarching-20261129T081149Z-4185170.sql.gz` 完成隔离恢复及 43→69 升级；最后 API 补丁前另备份 `xmarching-20261129T083125Z-56009.sql.gz` 并核对 SHA/gzip。42 项联合 HTTPS 检查、最终 API 8 项检查及三个入口浏览器通过；见 `server/.local/full-plan/beijing-69-{probe-migrate,http,final-cutover,final-http,finalize,browser,cleanup}.log`。临时库/账号/配置/隧道/registry 已清理，根卷剩余约 1.27 GiB；不可盲回切旧 API。
- **执行约束**：新功能默认关；业务数值后台可配置；外部提供方默认 MOCK。每模块已独立本地提交，只保留关键规则与流程检查，不重复跑成功检查，不新增模块报告。
- **尚未完成的验收**：Claude 尚未接通的前台页面与降级提示；真实支付/分账、内容安全、RTC/IM、模型、服务号和点播；微信 iOS/安卓录制、跟练与真实 200 人媒体负载；真实内容/学校/负责人资料。不能将模拟或 API 突发检查当作这些验收通过。
- **下一步**：按前台的新提交和实际账号/设备继续联通、真实验收，再按已授权流程备份并更新北京；现阶段没有需要重复测试或扩展设计的独立后端开发项。正式上线需另行决定。
