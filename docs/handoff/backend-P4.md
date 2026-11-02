# P4 本地MOCK交接

> 本文是模拟流程的接法和当时证据。后续微信/QQ/Google/Apple 真实协议及微信分享已实现，当前接法见 [backend-oauth.md](backend-oauth.md)；不要再按下文历史“尚未实施”重复开发。支付仍按本文件的本地模拟边界。

负责人明确授权本期完成本地模拟流程，真实平台接入待账号和细则齐备。OAuth、微信分享数据接口、在线支付、退款、对账已实现；不能把本期结果称为真实第三方接入。

## 前端接入

- 从contracts/openapi.json生成类型。登录调用authorize-url时保存Cookie，打开本地模拟授权页，再把回跳的code/state提交login；NeedBind/NeedRegister接现有验证码和完整注册流程。
- 登录入口及在线支付受后台features控制，默认关闭，不自动向用户展示尚未联调的按钮。微信只在PC走WECHAT_OPEN、微信环境走WECHAT_MP。
- 订单/报名在AWAITING_PAYMENT时发起pay，打开返回的mockUrl。回跳仅用于导航，最终状态必须查询payment-status，不凭浏览器参数判定支付成功。
- 后台退款通过业务的payment/refund入口。申请与退款完成分开；模拟确认页面触发回调后才更新业务、收入与库存。对账后台查询/api/admin/v1/payments/reconciliation?date=YYYY-MM-DD。

## 验证与边界

- OAuth最终8项集成通过；独立复核7f5bc08确认两处已报告竞争路径关闭。支付专项6项与P2订单/报名回归16项通过。每个业务HTTP返回均进行OpenAPI响应检查，日志见backend-P4-progress.md。
- 所有模拟授权/收银入口只允许development/test；生产配置拒绝MOCK。模拟签名不适用于真实微信JS-SDK。Google/Apple真实OIDC验签及各支付网关SDK尚未实施，需在账号、回调域名和平台规则确定后接入并验收。
- 新增两张表与报名支付方式增量迁移；已发生在线支付后回滚旧版本前必须关闭入口、处理待付/退款记录，不能直接让旧版本处理新渠道数据。
- 迟到付款、对账差异需要人工核实；不自动改账。一次退款后业务终结，未引入多次部分退款或分账系统。
- 支付独立复核发现的模拟收银票据尾部注入与系统收款日志动作问题已在19a3e35修复并复验关闭；后续运行候选包含该修复。
- P5部署模板、备份恢复、代理和维护说明现已完成，见backend-P5.md；本轮没有push或部署生产。
