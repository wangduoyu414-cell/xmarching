# P4 后端进度（本地MOCK）

## 2026-11-01：三方登录与微信分享签名

- 6个接口：authorize-url、login、bind、我的身份列表/解绑、wechat/jssdk-config。provider使用WECHAT_OPEN/WECHAT_MP/QQ/XHS/GOOGLE/APPLE；由features中的各登录开关控制，默认仍关闭。
- 授权URL打开后端本地模拟页，输入字母/数字/下划线/连字符的模拟用户标识，返回官网redirect并带code/state。相同provider+标识代表同一MOCK身份；微信开放平台/公众号相同标识共享模拟unionId。所有页面明确标注MOCK，不访问真实平台。
- 前端先请求authorize-url并携带credentials保存HttpOnly Cookie，再在返回页POST code/state登录；redirect仅允许WEB_ORIGIN。state绑定发起浏览器、10分钟且一次性；模拟code2分钟且一次性。不应让前端构造code或忽略Cookie。
- 未绑定返回NeedBind。发送BIND验证码须带bindTicket，验证已有联系方式后绑定并登录；新联系方式返回NeedRegister，继续原完整注册（含未成年/协议）并在同一事务内绑定。bindTicket/registerTicket30分钟且一次性，失败需重新发起。不得把平台profile昵称直接替代必填注册资料。
- 并发绑定用身份锁与唯一键避免跨账号抢绑；登录核对账号状态，微信unionId仅在同平台族中查找。解绑必须保留至少一种已验证联系方式或其他身份，并撤销其他登录会话。
- jssdk-config对官网URL去掉fragment后生成MOCK签名，appId为mock-wechat-app。它只供前端数据形状和降级联调，不能启用真实微信分享。真实OIDC验签、平台SDK和资质仍待提供，不把模拟等同实接。
- 验证：oauth-e2e最终6项通过（浏览器state/重放/跳转范围、已有绑定、新注册、微信跨渠道、最后登录方式、禁用账号、并发争绑、分享及生产禁用）。首轮2项因手建测试用户缺birthDate导致契约拒绝，补齐夹具后通过；没有放宽契约。类型、受影响ESLint、格式及OpenAPI导出通过；日志p4-oauth-*。支付模块继续实施。
- 独立静态复核e11cd93发现两处竞争窗口：联系信息换绑后旧OTP仍可能绑定；身份在登录等待用户锁时被解绑后可能重建。现已在用户行锁内重新核对联系信息与身份归属，补两项确定性交错测试，最终oauth-e2e 8/8通过（p4-oauth-e2e-3.log）。复核未运行数据库，执行证据由主代理提供；不是生产平台验收。

## 2026-11-01：在线支付、退款与对账MOCK

- 新增订单/报名POST pay与GET payment-status；后台各业务GET payment和POST payment/refund；支付签名回调及后台payments/reconciliation。支付方法JSAPI/H5/NATIVE映射模拟微信、PC/WAP映射模拟支付宝、PAYPAL映射模拟PayPal。渠道实际支持币种、平台资格和签名算法待实接确定，目前使用业务报价快照金额。
- features.onlinePayment默认关闭，后台打开后可联调。前端提交{method,returnUrl}，返回PaymentView和mockUrl；打开mockUrl选择模拟成功或失败。页面只产生模拟账单，不收取真实资金。returnUrl只允许官网来源。支付状态轮询只允许业务本人读取，后台按订单/报名原有权限访问。
- 同一业务最多一笔CREATED，重复发起同方法返回同一笔；切换方法须先结束旧尝试。有效期最长30分钟且不超过业务付款截止。未支付业务取消时关闭支付；过期任务每10分钟清理。迟到收款不会把已取消业务改成已支付，对账产生差异，需人工核对退款，不擅自重开库存/报名名额。
- 回调X-Signature为PAYMENT_CALLBACK_SECRET（本地未配置则PREVIEW_SECRET）对`payment:v1:`+原始JSON字节做HMAC-SHA256。timestamp有效窗口5分钟；金额/币种、业务状态与平台交易号均校验。专用回调按签名验证，不要求浏览器CSRF头；契约已同步这一点，包括已有视频回调。
- 支付记录、原有MARK_PAID/CONFIRM_PAYMENT/REFUND状态转换、销量/库存、状态日志和通知入队在同一事务。在线收款不能从线下人工收款/退款入口绕过。退款申请先REFUNDING、业务仍保持原状态；打开返回的mockUrl模拟退款回调后才完成退款。沿用P2一次终结性部分/全额退款模型，人民币退款按原收款比例折算，订单可选择回库。
- 第10迁移新增payments与独立mock_payment_ledger模拟平台账本，并扩展报名收款渠道。对账按业务日比较两份记录，每日03:30发现差异写error日志与审计；后台可按date查询。账本和模拟流程重启后仍保留。已支付的回调可重试，不重复记账。
- 验证：payments-e2e 6项通过（并发发起/回调、签名/金额/时间戳、模拟页面、外币部分退款/回库幂等、报名全额退款、失败重试/过期/迟到回调、独立账本漏回调、事务故障回滚）；受影响P2订单与报名16项回归通过。类型、全后端ESLint、OpenAPI导出通过，最终契约/格式日志p4-payment-*。故障注入测试预期出现一次500，验证回滚后重试成功。
- 独立静态复核a7746ad发现模拟收银ticket接受额外后缀导致HTML注入，以及报名SYSTEM收款/退款动作误记PAYMENT_TIMEOUT；均已修复。完整ticket语法严格校验，只有SYSTEM CANCEL记为超时。补入未签名HTML后缀拒绝和状态日志断言，支付6项重新通过（p4-payment-e2e-2.log）。复核未发现其他具体重复入账/退款/库存或签名边界问题，真实供应商不在范围内。
