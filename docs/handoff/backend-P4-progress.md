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
