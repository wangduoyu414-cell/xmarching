# 第三方登录：接入与维护

## 交付范围

新增 `OAUTH_MODE=LIVE`：微信开放平台网站扫码、微信服务号网页授权、QQ、Google、Apple 的授权码交换；微信 JS-SDK 签名；Apple 撤销与账号变更通知。保留本地 MOCK。未提供真实应用、域名和密钥，目前只完成协议 fixture、真实本地数据库和 HTTP 契约验收，尚未完成平台账号或浏览器实连。

小红书仍只有本地 MOCK，LIVE 明确返回 FEATURE_DISABLED，`/site.features.xhsLogin` 为 false。已查到的[小红书公开授权文档](https://open.xiaohongshu.com/document/developer/file/38)用于店铺主账号授权，不能据此实现普通访客网站登录。取得适用的正式产品权限/协议后再接，不使用店铺账号替代。

## 配置

`server/.env.production.example` 有全部占位项，不含凭据。每个平台填齐后，再在后台 `features` 开启对应开关；`/api/v1/site` 返回开关与实际可用配置的交集。微信共用一个开关，但两个应用按访问环境分别核对配置。LIVE 下未配置的平台返回 FEATURE_DISABLED，不回退到模拟登录。生产明确拒绝 OAUTH_MODE=MOCK。

| 平台 | 所需配置前缀与字段 | 控制台准备 |
|---|---|---|
| Google | `OAUTH_GOOGLE_`：CLIENT_ID、CLIENT_SECRET、REDIRECT_URI | Web OAuth 应用、同意屏幕和测试/正式用户范围 |
| QQ | `OAUTH_QQ_`：CLIENT_ID、CLIENT_SECRET、REDIRECT_URI | 审核通过的网站应用与授权回调 |
| 微信网站 | `OAUTH_WECHAT_OPEN_`：CLIENT_ID、CLIENT_SECRET、REDIRECT_URI | 开放平台网站应用，PC 扫码；字段 CLIENT_ID 对应 AppID |
| 微信内网页 | `OAUTH_WECHAT_MP_`：同上 | 有网页授权权限的已认证服务号、网页授权域名、JS 接口安全域名、后端出口 IP 白名单 |
| Apple | `OAUTH_APPLE_`：CLIENT_ID、TEAM_ID、KEY_ID、PRIVATE_KEY、REDIRECT_URI | 网站 Services ID、对应主 App ID、Sign in with Apple P-256 私钥与通知地址 |

REDIRECT_URI 必须是 WEB_ORIGIN 下的精确 HTTPS 地址，不含查询串和片段，例如 `https://www.example.com/auth/google/callback`。每个平台独立配置，前端传来的 redirect 必须与该值完全相同。微信两个应用需关联同一开放平台主体，才能按 UnionID 合并身份。现有数据库身份绑定于既有平台应用；更换 AppID、Apple Team 或应用分组须单独制定迁移，不直接覆盖配置。

Apple 私钥留在受限部署配置，可用单行中的字面量 `\n` 表示 PEM 换行。服务端每次生成短期 ES256 client secret；平台 ID token 按 RS256/JWKS、issuer、audience、nonce、有效期校验。Google 另使用 PKCE。不会从平台 email 自动认领本站账号。

## Claude 前端接法

1. 按 `/site.features` 展示入口。点击调用现有 `GET /api/v1/auth/oauth/{provider}/authorize-url?env=...&redirect=...`，带 Cookie；PC 微信用 WECHAT_OPEN，微信内用 WECHAT_MP。
2. 导航到返回的 url；本站回调页读取 code/state，POST 到现有 `/api/v1/auth/oauth/{provider}/login`。继续带 Cookie、Origin 和 `X-Requested-With: xmarching-web`。code 最大 4096 字符；不要记录回调 query，不向外部统计发送 code/state。
3. 同一浏览器一次进行一个授权流程。state 和 HttpOnly Cookie 绑定、10 分钟内一次使用；授权失败或已消费后重新开始。取消授权在前端展示并返回原页，不提交空 code。授权前的业务返回页放在本站受约束的前端状态中，不拼进平台回调地址。
4. 返回 needBind 时，使用 bindTicket 发送 BIND 验证码并调用 `/auth/oauth/bind`。已验证的本站联系人可登录；新联系人返回 registerTicket，进入现有完整注册流程，保留协议、年龄和监护人要求。
5. Apple 本轮不请求姓名/邮箱 scope，因此可以采用 code/query 回调，profile 可为空；本站联系人由上述流程验证。不要为补昵称而改成要求跨站 POST 的回调模式。
6. 微信分享调用 `/api/v1/wechat/jssdk-config?url=<当前页面完整地址>`，传入原始页面 URL，服务端去掉 # 片段后签名。票据仅留服务端 Redis，跨实例锁定刷新；短暂竞争返回429时按 Retry-After 重试。测试环境使用缓存的假平台响应，微信客户端签名及域名配置仍需实测。

## Apple 账号生命周期

- 刷新令牌只以 AES-GCM 密文写入新增 `user_identities.token_cipher`，不出现在接口 profile、用户详情或日志中。密钥轮换脚本已覆盖该列；备份和轮换必须保留旧密钥。
- 解除绑定及最终注销会先向 Apple 撤销全部相关令牌，再删除本地身份。每个请求限时8秒，同一账号的多身份并发撤销并等待全部结果，数据库事务限时20秒。平台失败时不删除凭据；解绑返回503，注销保持待处理，由原定时任务重试。网络结果与数据库不能跨平台原子提交，Apple 对已无效 token 返回200，重试是幂等的。任务持续失败需核对应用配置及连通性。
- 在 Apple 控制台配置 `POST https://<APP_BASE_URL主机>/api/internal/oauth/apple/notifications`。接口验证 Apple 签名、配置的 CLIENT_ID audience 和事件时间，接受 `{payload: "JWT"}`；成功返回200。撤销/删除 Apple 账号会撤销本站会话并清除相应 Apple 身份；本站已验证联系人可继续作为恢复入口。邮箱转发事件不改变本站自行验证的邮箱。
- `sequences` 中保存哈希 subject 的最新撤销时间及哈希 jti 去重记录，拦截通知前签发、通知后才提交的 bind/register 票据，也避免旧通知删除新授权。不要将这些记录当普通计数器批量清空。密钥重加密与通知、最终注销与通知的交错已纳入本地验证。

## 上线验收与边界

需要真实应用授权后，用各平台测试账号验证：允许/取消授权、首次绑定、新用户完整注册、重复回调、微信两环境、Apple 解除绑定/注销/平台通知、真实微信分享。确认域名、Cookie 同站传输、回调和反代日志不泄露票据。北京服务器此前 SSH 跳转超时、直连关闭，尚未部署到该机；外部TCP22可达不是SSH登录成功的证明。

新增迁移 `20261102090000_oauth_credentials` 只增加可空列，保留旧行。开启 LIVE 后产生加密凭据和撤销记录，不能回退到不处理这些数据的旧版本后继续提供平台解绑/注销；出现问题优先修复前进。正式业务和测试仍需不同数据库、Redis、搜索索引及平台应用。

实现沿用现有 Nest JWT/Node 加密库，无新增依赖。官方协议依据：[Google OIDC](https://developers.google.com/identity/openid-connect/openid-connect)、[QQ 授权码](https://wiki.connect.qq.com/使用authorization_code获取access_token/)、[微信网站登录](https://developers.weixin.qq.com/doc/oplatform/Website_App/WeChat_Login/Wechat_Login.html)、[微信网页授权](https://developers.weixin.qq.com/doc/service/guide/h5/auth.html)、[微信票据](https://developers.weixin.qq.com/doc/service/api/invoice/FiscalReceipt/api_getticket)、[Apple 授权](https://developer.apple.com/documentation/signinwithapplerestapi/request-an-authorization-to-the-sign-in-with-apple-server.)、[Apple 撤销](https://developer.apple.com/documentation/signinwithapplerestapi/revoke-tokens)、[Apple 通知](https://developer.apple.com/documentation/signinwithapple/processing-changes-for-sign-in-with-apple-accounts)。
