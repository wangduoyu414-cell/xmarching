# 学习开通与付费交付

2026-11-28，WP2.12，步骤 6。

- **代码完成**：七表及第 38 项迁移；课程/阶段套餐、学校/乐团席位、加密兑换码与 Excel 导出、独立 LearnOrder；复用现有模拟/真实支付适配、回执、对账、全额退款。公开和后台接口已实现，后台 `/learning/access` 含套餐、团体、批次、订单及支付记录；默认功能开关不变。
- **本地流程完成**：兑换一次生效、批次停用、席位补位及退团范围检查；家长按套餐版本/金额确认；重复回执不重复发权益，退款撤回原权益；收银台创建后撤销授权的到账保留为 `LATE_RECEIPT`，可单独退款且不开通。iOS 微信隐藏价格与购买，仍可关闭交易/取消订单。外币报价与人民币结算分别保留，退款按实际支付记录金额操作。
- **验证证据**：`server/.local/full-plan/entitlements-e2e-fx.log` 的 7 项模块端到端通过；`entitlements-e2e-financial.log` 的 6 项模块及 8 项既有支付回归通过（含本地签名回调协议）；`entitlements-unit-final.log` 的 2 项日期/客户端规则及 6 项契约通过。`entitlements-export-final.log`、`entitlements-types-final.log`、`entitlements-typecheck.log`、`entitlements-admin-final.log`、`entitlements-lint-final.log`、`entitlements-style.log` 分别记录导出、生成、类型、后台构建、代码与界面检查通过。
- **后台与演示**：本机实操套餐价格保存为 1100 分、60 席位/已用 1、批次详情及导出入口、订单入口，浏览器无错误或警告；`entitlements-admin-codes.txt` 已隐去兑换码。演示含一门受限课、套餐、三枚码、团体授权，重复 seed 保留现状；`entitlements-seed.log` / `entitlements-ui-cleanup.log` 记录临时账号清理及原六开关保留。
- **证据限制**：早期失败包含测试夹具必填/二进制读取/独立模拟账本缺失、学校与乐团归属预期混淆及通知计数更新；均修正后按上列命令通过。只读资金审查发现外币结算和已出收银台后撤销授权两处问题，已修复并定向复核；这是代码审查，不是发布验收。后台仍有既有大包体积提示。
- **外部平台实测**：未使用真实商户、未做真实扣退款或微信设备验收。真实商户须配置 LEARN_ORDER 业务；北京未部署，学堂由 Claude 接入。数据库备份/联合更新与 FR-20 一起处理。

契约为 617 项计划操作（399 实现、22 沿用、196 草案），OpenAPI 818 路径、1062 操作、1469 schema。新增公开套餐、我的订单、支付状态/关闭/取消及团体详情；后台有线下到账/退款、支付记录、在线全额退款/刷新和兑换码导出。`GET /me/entitlements` 保持数组；所有金额为最小货币单位。业务默认及假设见 [backend-questions](backend-questions.md) 的 WP2.12 节。
