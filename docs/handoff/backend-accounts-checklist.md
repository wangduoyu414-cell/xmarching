# 外部账号接入清单

2026-11-29。供负责人申请账号、后端接入、前台联合验收使用。条款见 [10 号计划](../10-开发总计划-v1.md)；所有项目的**外部平台实测均未完成**，本机 MOCK 通过不算真实验收。

回调域名为 `https://xmarching.wangduoyu.online`（下文记为 `站点`）。后台入口为 `https://xmarching-admin.wangduoyu.online`。**后台目前只配业务规则，不录供应商密钥**：维护者将密钥写入北京 `/srv/xmarching/shared/acceptance.env`，只允许 root 读取，不进 Git、文档或聊天。标“待适配”的字段先由账号持有人保管，当前没有对应环境变量或后台密钥表单。新开关保持关闭，接通一项再单独开启验收。

1. **微信支付（含分账）**
   - **申请/字段**：认证商户、对应 AppID，按需要开通 Native/H5/JSAPI；提供 `WX_PAY_APP_ID`、`WX_PAY_MCH_ID`、`WX_PAY_SERIAL`、`WX_PAY_PRIVATE_KEY`、`WX_PAY_PUBLIC_KEY_ID`、`WX_PAY_PUBLIC_KEY`、32 字节 `WX_PAY_API_V3_KEY`。现有验签走微信支付公钥模式；JSAPI 的 openid 必须属于同一 AppID。分账另申请适用的商户/服务商产品，提供获批模式、子商户（如有）、接收方账号、分账比例与冻结期限限制。[支付参数](https://pay.wechatpay.cn/doc/v3/merchant/4013070756)、[分账接入](https://pay.wechatpay.cn/doc/v3/merchant/4012067989)。
   - **回调/配置**：支付与退款通知均为 `站点/api/v1/payments/notify/wechat`；不要填 MOCK 的 `/payments/callback/*`。普通支付已有真实适配，接入时配置 `PAYMENT_MODE=GATEWAY`、`WX_PAY_METHODS`、`WX_PAY_BUSINESSES`、`WX_PAY_PAYEE_NAME`、`WX_PAY_SETTLEMENT_CURRENCY`。后台“站点配置” `/settings/site` 控制支付开关，“平台收款与结算” `/ecosystem/settlements`、“创作者市场” `/ecosystem/market` 配规则。**分账仍为 MOCK，原生回调及真实分账适配待接入**，不能仅切支付模式就开平台交易。
   - **实测**：WP2.12 团体 60 席位、iOS 微信隐藏价格；另验支付通知幂等、退款后权益。分账按 WP3.5 付款→交付→确认→分账及争议退款，WP3.10 买方水印与净实收分成。按获批产品确认沙箱能力；无对应沙箱时再约定真实小额验收及收款方。

2. **支付宝（含分账）**
   - **申请/字段**：企业开放平台应用及 PC/WAP 支付能力；`ALIPAY_APP_ID`、`ALIPAY_SELLER_ID`、RSA2 的 `ALIPAY_PRIVATE_KEY`（PKCS8）与 `ALIPAY_PUBLIC_KEY`。沙箱与正式账号分开。分账/延迟结算另提供获批产品名称、接收方、比例和结算限制，不预设普通支付账号自带这些权限。[应用接入](https://open.alipay.com/paymentServicer/paymentProvider.htm)。
   - **回调/配置**：`站点/api/v1/payments/notify/alipay`；普通支付已有真实适配。配置 `ALIPAY_ENV=SANDBOX|LIVE`、`ALIPAY_METHODS=PC,WAP`、`ALIPAY_BUSINESSES`、`ALIPAY_PAYEE_NAME`、`ALIPAY_SETTLEMENT_CURRENCY` 及上项支付模式；后台位置同上。沙箱用独立测试库，不与真实微信收款混用。**分账仍为 MOCK，无可填写的原生分账回调**。
   - **实测**：WP2.12、WP3.5、WP3.10，同上；分别保留支付宝支付、退款、分账结果，不能用微信通过替代。

3. **阿里云点播与课程加密**
   - **申请/字段**：开通点播、转码、HTTPS 播放域名及私有加密；最小权限 RAM 的 `VOD_ACCESS_KEY_ID`、`VOD_ACCESS_KEY_SECRET`，`VOD_REGION`、`VOD_PLAY_DOMAIN`、Type A 鉴权 `VOD_PLAY_AUTH_KEY`、有效期 `VOD_URL_AUTH_VALIDITY_SECONDS`、普通转码组 `VOD_TRANSCODE_TEMPLATE_GROUP_ID`、回调鉴权 `VOD_CALLBACK_SECRET`（16–32 位字母数字）、课程加密转码组 `VOD_COURSE_TEMPLATE_GROUP_ID`。**当前适配限定新加坡 `ap-southeast-1`**；若选国内区域，先调整并验证适配，不能直接填另一区域。
   - **回调/配置**：服务端已实现 `站点/api/internal/vod/aliyun/callback`，但北京 Nginx 目前封闭 `/api/internal`；接账号时只放行这个已验签的精确地址，再填写点播 HTTP 回调。`VOD_PROVIDER=ALIYUN`、`VOD_COURSE_ENCRYPTION=ALIYUN_PRIVATE`；后台“课程工坊” `/learning/courses`。前台需用支持阿里云私有加密的播放器。[回调与鉴权](https://help.aliyun.com/zh/vod/user-guide/http-callbacks)。
   - **实测**：WP1.9 第一课播放与进度；WP0.2、WP2.11 微信内录 30 秒→上传→转码→老师点评→学生标注对位；另验过期链接、权限收回与加密播放。

4. **腾讯云 TRTC**
   - **申请/字段**：音视频应用、云端录制；SDKAppID、UserSig 签名密钥、录制 API 的 SecretId/SecretKey、区域，录制 COS 桶及授权或腾讯云点播应用、录制回调校验密钥；低端设备降级需要 CDN 播放域名。[录制接入](https://cloud.tencent.com/document/product/647/73786)、[录制回调](https://cloud.tencent.com/document/product/647/81113)。
   - **回调/配置**：当前仅 MOCK，**没有可填的原生录制回调**；接真实适配后再登记。后台“直播排期与出勤” `/ecosystem/live`，开关 `/ecosystem/settings`、规则 `/ecosystem/policies`。
   - **实测**：WP0.2、WP2.9：真实 200 人观看的延迟/卡顿、老师与学生同步播放、回放自动进课程；API 并发不能代替媒体实测。

5. **腾讯云即时通讯 IM**
   - **申请/字段**：IM 应用、SDKAppID、UserSig 签名密钥、REST 管理员 UserID、区域及回调安全配置。[应用与签名](https://cloud.tencent.com/document/product/269/124920)、[回调接入](https://cloud.tencent.com/document/product/269/2570)。
   - **回调/配置**：`/api/v1/im/callback/before-send` 是项目自己的 MOCK 签名桥接，**不能当腾讯原生回调地址填写**；真实适配后再确定发送前回调。后台“频道与聊天” `/ecosystem/im`，开关与规则同上。
   - **实测**：WP2.13 学校关闭同校私聊后跨团消息被拒并说明原因；补验发送前内容审核、保密频道收回及家长只看联系对象。

6. **阿里云内容安全**
   - **申请/字段**：认证账号开通内容审核增强版的文本、图片、视频（录音需要时含音频）；最小权限 RAM AccessKeyId/Secret、服务区域/Endpoint、业务审核服务或策略标识。[服务接入](https://help.aliyun.com/zh/document_detail/477720.html)。
   - **回调/配置**：目前 MOCK，待真实适配；同步调用/结果查询无需本站回调，选择异步推送则另接原生验签路由，当前没有可填地址。后台“审核与治理” `/ecosystem/moderation` 与运营台。
   - **实测**：WP0.2 文本、图片、视频各一次进入审核队列；WP2.2 的新用户审核、举报隐藏、申诉恢复沿用原规则。

7. **国内大模型**
   - **申请/字段**：企业 API 账号、API Key、区域匹配的 Base URL、已开通的模型 ID、工作空间及额度；可选百炼国内 API，不能用个人聊天/Coding 套餐替代。账号与 Endpoint 必须同区。[API Key](https://help.aliyun.com/zh/model-studio/get-api-key/)、[地址](https://help.aliyun.com/zh/model-studio/base-url)。
   - **回调/配置**：目前 MOCK，待真实适配；后端调用模型并转发流式响应，无需供应商回调。后台“AI 转老师” `/ecosystem/companion`、规则 `/ecosystem/policies` 配课程范围与用量。
   - **实测**：WP2.10 课外问题拒答、转老师入口、AI 标识；WP5.2 引用回到当前可见且有效的课程/知识来源。

8. **微信服务号**
   - **申请/字段**：认证服务号，网页授权、JS-SDK 与获批通知能力；AppID/AppSecret，获批模板或订阅通知 ID、场景；事件接入所需 Token/EncodingAESKey。通知权限按账号实际获批能力对接。
   - **回调/配置**：网页授权域名、JS 接口安全域名填 `xmarching.wangduoyu.online`，完成域名校验与服务器出口 IP 白名单；OAuth 回跳为 `站点/zh-cn/oauth/WECHAT_MP`。已有 OAuth/JS-SDK 真实适配，配置 `OAUTH_MODE=LIVE`、`OAUTH_WECHAT_MP_CLIENT_ID`、`OAUTH_WECHAT_MP_CLIENT_SECRET`、`OAUTH_WECHAT_MP_REDIRECT_URI`。**消息事件与通知发送仍待真实适配，没有消息服务器 URL 可填**。后台登录开关 `/settings/site`、二维码 `/settings/social`、通知文案 `/settings/notification-templates`。
   - **实测**：WP0.2 网页授权、JS-SDK 分享、通知各一次；课程/打卡周报到真实微信才计通过。JSAPI 支付再核对支付 AppID。

9. **企业微信 / 微信客服**
   - **申请/字段**：企业账号开通微信客服、客服账号 `open_kfid`、平台生成的 `https://work.weixin.qq.com/kf/...`（或 `/kfid/...`）链接；保留原 `enc_scene`。需要 API/事件时另提供 CorpID、授权自建应用 AgentID/Secret、回调 Token/EncodingAESKey。[客服链接与场景参数](https://developer.work.weixin.qq.com/document/path/94665)。
   - **回调/配置**：后台“客服” `/settings/customer-services` 填 `serviceUrl`、`sceneParamTemplate`（例如 `{scene}:{targetId}:{lang}`），编码后不超过 128 字节。打开链接无需回调；**客服收到 scene_param 需接“进入会话”事件，目前未实现原生事件回调**，不能把可跳转当作商品编号已到客服。
   - **实测**：WP1.11 从真实商品点客服，客服侧确实看到该商品编号，再验培训、课程、机构场景。

**北京空间与更新预算**：已清理 5 个无引用旧发布目录、旧应用镜像及压缩包、5 份被新备份覆盖的数据库快照；保留当前版本、必要恢复镜像、最近 3 份数据库备份和唯一媒体备份，SHA/gzip 核验通过。释放约 **663 MiB**，清理后可用 **1.95 GiB**，第 1 批联合更新后现余 **1.56 GiB（1,672,830,976 字节）**，服务健康；证据 `server/.local/full-plan/beijing-support-cleanup.log`。本批新增压缩层约 86 MiB、展开约 229 MiB、源码约 40 MiB，含运行开销实际占用约 388 MiB；发布后另淘汰 1 份旧快照，仍保留最近 3 份。普通前台批次按 **0.5–1 GiB** 临时空间估算，依赖或完整 API 镜像变化按 **1.5–2.5 GiB** 预留，真实数据增长另计。建议系统盘 **40→80 GiB（扩 40 GiB）**，每次更新前保持至少 5 GiB 空余；当前余量不足以稳定覆盖后续六批。尚未执行扩容。继续按每批不可变提交构建、先备份再联合更新，视频进入对象存储。
