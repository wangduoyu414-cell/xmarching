# 外部账号接入清单

2026-11-30 更新。供负责人申请账号、后端接入、前台联合验收使用。条款见 [10 号计划](../10-开发总计划-v1.md)；所有项目的**外部平台实测均未完成**，本机 MOCK 通过不算真实验收。FR-54～57 代码与本机联调已完成，接法见 [联调说明](backend-integration-batch5.md)。

回调域名为 `https://xmarching.wangduoyu.online`（下文记为 `站点`）。后台入口为 `https://xmarching-admin.wangduoyu.online`。**后台目前只配业务规则，不录供应商密钥**：维护者将密钥写入北京 `/srv/xmarching/shared/acceptance.env`，只允许 root 读取，不进 Git、文档或聊天。标“待适配”的字段先由账号持有人保管，当前没有对应环境变量或后台密钥表单。新开关保持关闭，接通一项再单独开启验收。

**谁提供、谁验收**：下表是职责分配建议，负责人确定具体人员；尚未收到真实账号。负责人/账号持有人完成实名、产品申请及费用授权，通过受控方式交付下文参数；GPT 负责后端适配、回调和后台，Claude 负责页面/播放器/SDK，双方对同一部署版本验收。

| 项目 | 账号/材料由谁提供 | 真实验收参与者及最小闭环 |
|---|---|---|
| 微信支付与分账 | 财务或商户主体管理员；另提供实际收款机构/创作者和获批分账模式 | 财务提供受控测试付款人/收款人，后端核对订单、回调、退款及账单；平台代收必须另验真实分账/失败重试，普通支付通过不代表分账通过。 |
| 支付宝与分账 | 财务/开放平台管理员；独立沙箱及正式应用、分账产品授权 | 同上，支付宝独立验一笔完整链路；真实小额、退款和收款方先由负责人确认。 |
| 阿里云点播/加密 | 云账号管理员；RAM、域名、转码与私有加密权限 | 内容负责人提供有授权的短视频，Claude 验播放器，GPT 验上传回调、转码及权限；iPhone 微信和 Android 微信各录制上传。 |
| 腾讯云 TRTC | 云管理员；音视频应用、录制存储、回调配置 | 老师、学生及测试组织者提供真机与观看端；验连麦、同步、弱网降级、签到与回放转课时，另按 WP2.9 验 200 人真实媒体负载。 |
| 腾讯云 IM | 云管理员；IM 应用及服务端管理身份 | 学校管理员、老师、成年/未成年测试账号及监护人；验邀请私聊、学校关闭后的拦截、发送前审核、撤回和保密频道收回。 |
| 内容安全 | 云管理员开通审核服务；运营给合规测试样本与裁定标准 | 运营确认文本/图片/视频结果进入审核队列，后端验异步失败/重试与人工申诉；不上传真实未成年人资料做样本。 |
| 国内大模型 | 企业模型平台管理员；模型额度与国内 Endpoint | 教研/种子老师给课内、课外及资料不足问题；核对回答引用、拒答、AI 标识、诊断/计划/陪练/周报及转老师，不把 MOCK 摘录当语义验收。 |
| 微信服务号 | 服务号管理员；授权域名/白名单与获批通知模板 | 运营提供已关注的测试微信，老师/学生验授权、分享、通知到达和退订；OAuth/JS-SDK 通过不代表通知发送完成。 |
| 企业微信客服 | 企业微信管理员及客服负责人；真实客服链接与事件权限 | 客服本人打开坐席，测试者从商品/课程/培训/机构进入，客服侧核对场景编号；能打开链接不等于已收到编号。 |

**真机补验（仍未完成）**：负责人协调设备与测试账号，Claude 操作页面，GPT 对照请求、回调和后台记录。最少包含一台 iPhone 的微信内置浏览器、一台 Android 微信及桌面浏览器；每项记录型号/系统/微信版本、候选 Git 版本、结果和日志位置到进度表，不另写报告。

- WP0.2 / WP1.9 / WP2.11：iOS 微信录制 30 秒 `.mov` 上传、转码、老师按拍标注、学生对位；补 m4a/aac 录音、权限拒绝/中断重试和过期播放链接。FR-28 只完成格式支持，尚未真机通过。
- WP1.8 / 第 5 批：虚拟示范员及四人队形 3D 的拍点、镜头与触屏；摄像头拒绝/撤销同意、帧率与降级；打击乐实际录音节奏偏差与噪声样本。当前 POSE/RHYTHM 是 CLIENT_REPORTED，须由前端真实采集/算法生成后再核对，另验未成年家长授权撤销。
- WP2.9：两端同时播放、举手邀请上麦、后台切换、网络抖动、签到不虚增、首答评分、回放入课。HTTP 和模拟房间不能替代音视频结果。
- 云乐团：无新增服务账号；负责人/团员提供 iPhone 微信内 MOV/M4A 与 Android 录制样本，验证上传、对齐、审看及撤回后不可读；上线前后端在目标 Docker 核验系统 FFmpeg 与磁盘余量。本机合成音通过不是真人/真机验收。
- WP2.12 / WP3.5 / WP3.10：iOS 微信价格/开通提示、真实渠道支付退款、交付确认与分账；账号到位后再按获批产品测，不能直接对 MOCK 成交切真实收款。
- WP1.6 / WP1.11 / WP0.2：五类档案及参演卡海报微信保存/转发/扫码，核验页与渠道归因；服务号通知到达、客服坐席实际收到编号。不能以本机 PNG 或链接生成成功替代。

1. **微信支付（含收付通）**
   - **申请/字段**：商户管理员提供获批支付 AppID、Native/H5/JSAPI 权限及 `WX_PAY_APP_ID/MCH_ID/SERIAL/PRIVATE_KEY/PUBLIC_KEY_ID/PUBLIC_KEY/API_V3_KEY`；JSAPI openid 必须属于同一 AppID。平台交易另申请微信电商收付通及卖家二级商户进件，不能用普通直连支付替代；财务核对每个申请主体、申请号与机构/创作者归属，再在后台登记。个人创作者资格以获批主体类型为准。[收付通](https://pay.wechatpay.cn/doc/v3/partner/4012086891)、[分账](https://pay.wechatpay.cn/doc/v3/partner/4012691594)。
   - **回调/配置**：`站点/api/v1/payments/notify/wechat`（支付/退款），不用 MOCK callback。普通支付配置 `PAYMENT_MODE=GATEWAY`、`WX_PAY_METHODS/BUSINESSES/PAYEE_NAME/SETTLEMENT_CURRENCY`。平台另设 `WX_PLATFORM_MODE=LIVE`、`WX_PLATFORM_PRODUCT_APPROVED=true`、`WX_PLATFORM_RECEIVER_REGISTERED=true`、`WX_PLATFORM_RECEIVER_ID`（已登记的平台商户号）、`WX_PLATFORM_MAX_COMMISSION_BPS`（获批上限，基点）；默认 OFF。后台 `/ecosystem/settlements` →“渠道收款户”登记原生进件申请号并查询，只有原生完成状态才能 READY，新支付需 24 小时内复核。业务开关在 `/settings/site`，分成规则在 `/ecosystem/market`。
   - **实测**：WP2.12 普通支付/退款及权益；WP3.5 原生开户→卖方冻结收款→交付确认→实际手续费账单→平台佣金分账及余款释放，另验争议退款、重复回调和未知响应恢复；WP3.10 作品购买/退款及逐原交易月结。微信冻结期限按本适配 180 天，接近期限提前转人工，不承诺无限期冻结；双方财务核对渠道余额及银行卡到账。后台 SUCCEEDED/PAID 仅代表分佣与余额释放，**不是银行卡到账**。真实小额付款须负责人另授测试额度。

2. **支付宝（含直付通）**
   - **申请/字段**：企业开放平台应用与 PC/WAP 能力，`ALIPAY_APP_ID/SELLER_ID/PRIVATE_KEY/PUBLIC_KEY`（RSA2）；沙箱和正式账号隔离。平台交易另申请直付通、卖家间连进件及周期结算/分账产品，由财务核对申请主体和产品资格；后台登记原生申请号，查询状态 99 才 READY。[应用接入](https://open.alipay.com/paymentServicer/paymentProvider.htm)、[官方接口模型](https://github.com/alipay/alipay-sdk-java-all/tree/master/v2/src/main/java/com/alipay/api/domain)。
   - **回调/配置**：`站点/api/v1/payments/notify/alipay`；普通支付设 `ALIPAY_ENV=SANDBOX|LIVE`、`ALIPAY_METHODS/BUSINESSES/PAYEE_NAME/SETTLEMENT_CURRENCY`。真实平台另需 `ALIPAY_ENV=LIVE`、`ALIPAY_PLATFORM_MODE=LIVE`、`ALIPAY_PLATFORM_PRODUCT_APPROVED=true`、`ALIPAY_PLATFORM_RECEIVER_REGISTERED=true`、`ALIPAY_PLATFORM_RECEIVER_ID`、`ALIPAY_PLATFORM_MAX_COMMISSION_BPS`、`ALIPAY_PLATFORM_FREEZE_DAYS`（按获批账期明确填 1–365 天）；默认 OFF。可选 `ALIPAY_PLATFORM_RECEIVER_OPEN_ID` 必须由管理员确认是同一应用下同一平台收佣账户；回执带 OpenID 时优先严格匹配，未绑定不放行。后台位置同微信。
   - **实测**：WP2.12、WP3.5、WP3.10 分别验支付宝完整链路：间连卖方收款、账期确认、实际渠道费用、原单分账/释放、争议退款和重复月结。没有独立“分账回调”配置，结算按原请求号查询；未知状态不生成新付款。须核对原生状态、费率/期限限制及真实收款，不以微信结果替代。

**两渠道共同边界**：代码与本地协议/关键流程已完成，真实账号、平台及银行卡均未实测。卖方承担渠道实际手续费，缺账单/余额留待对账，不估算净实收；月结逐原交易分佣和释放，不再汇总转账。当前真实月结 `taxWithheld` 仅接受 0；非零代扣税需财务和渠道明确税款产品责任，明确拒绝，不将税款当平台佣金。MOCK/LIVE 混合月账单拒绝混结，真实环境开通前先隔离模拟账务；历史 MOCK 订单不会转为真实付款。

3. **阿里云点播与课程加密**
   - **申请/字段**：开通点播、转码、HTTPS 播放域名及私有加密；最小权限 RAM 的 `VOD_ACCESS_KEY_ID`、`VOD_ACCESS_KEY_SECRET`，`VOD_REGION`、`VOD_PLAY_DOMAIN`、Type A 鉴权 `VOD_PLAY_AUTH_KEY`、有效期 `VOD_URL_AUTH_VALIDITY_SECONDS`、普通转码组 `VOD_TRANSCODE_TEMPLATE_GROUP_ID`、回调鉴权 `VOD_CALLBACK_SECRET`（16–32 位字母数字）、课程加密转码组 `VOD_COURSE_TEMPLATE_GROUP_ID`。**当前适配限定新加坡 `ap-southeast-1`**；若选国内区域，先调整并验证适配，不能直接填另一区域。
   - **回调/配置**：服务端已实现 `站点/api/internal/vod/aliyun/callback`，但北京 Nginx 目前封闭 `/api/internal`；接账号时只放行这个已验签的精确地址，再填写点播 HTTP 回调。`VOD_PROVIDER=ALIYUN`、`VOD_COURSE_ENCRYPTION=ALIYUN_PRIVATE`；后台“课程工坊” `/learning/courses`。前台需用支持阿里云私有加密的播放器。[回调与鉴权](https://help.aliyun.com/zh/vod/user-guide/http-callbacks)。
   - **实测**：WP1.9 第一课播放与进度；WP0.2、WP2.11 微信内录 30 秒→上传→转码→老师点评→学生标注对位；另验过期链接、权限收回与加密播放。

4. **腾讯云 TRTC**
   - **申请/字段**：音视频应用、云端录制；SDKAppID、UserSig 签名密钥、录制 API 的 SecretId/SecretKey、区域，录制 COS 桶及授权或腾讯云点播应用、录制回调校验密钥；低端设备降级需要 CDN 播放域名。[录制接入](https://cloud.tencent.com/document/product/647/73786)、[录制回调](https://cloud.tencent.com/document/product/647/81113)。
   - **回调/配置**：本机仍 MOCK；配置 `RTC_PROVIDER=TRTC`、`TRTC_SDK_APP_ID`、`TRTC_USER_SIG_KEY`，开启[高级权限控制](https://cloud.tencent.com/document/product/647/32240)后设 `TRTC_ADVANCED_PERMISSION_ENABLED=true`；云 API 凭据 `TRTC_SECRET_ID/KEY` 授予控场及录制权限，`TRTC_REGION=ap-beijing`（或 ap-guangzhou）。原生房间/媒体及录制事件地址均填 `https://xmarching.wangduoyu.online/api/internal/trtc/callback`，控制台与服务端同设 `TRTC_CALLBACK_KEY`（24–32 位字母数字）；订阅入房、转角色、开始音视频/辅路推流和 301/310 录制事件。路由尚未部署北京。录制独立 `TRTC_RECORDING_MODE=OFF`；批准试录后设 COS，填私有 `TRTC_COS_BUCKET/REGION/SECRET_ID/SECRET_KEY`（仅该桶 live 前缀写/读权限），同时配置阿里云点播和课程转码模板；COS 中转文件生命周期由云管理员设置。后台 `/ecosystem/live` 看状态，规则 `/ecosystem/policies`，仍不能在真机验收前开放给用户。
   - **实测**：WP0.2、WP2.9：先验只有 UserSig/错误房间/观众伪造上麦均被拒；票据刷新、撤权和停播均有效，再验真实 200 人观看、弱网与同步、只录老师/助教、长视频分段按序入课和私有加密播放。停录成功不等于上传完成；任务或导入结果不明时核对腾讯任务/COS 文件与阿里云上传记录，不重开付费任务、不直接改 READY。永久丢失原生回调需人工核对恢复。原生接口依据[开始录制](https://cloud.tencent.com/document/api/647/73786)及[录制事件](https://cloud.tencent.com/document/product/647/81113)；本机协议替身不算真实媒体实测。

5. **腾讯云即时通讯 IM**
   - **申请/字段**：IM 应用、SDKAppID、UserSig 签名密钥、REST 管理员 UserID、区域及回调安全配置。[应用与签名](https://cloud.tencent.com/document/product/269/124920)、[回调接入](https://cloud.tencent.com/document/product/269/2570)。
   - **回调/配置**：真实代码已接，生产 `IM_PROVIDER=OFF`；接入时用 `TENCENT_IM`，填写 `IM_SDK_APP_ID`、`IM_USER_SIG_KEY`、独立 `IM_ADMIN_ID`、`IM_CALLBACK_TOKEN`（32～128 位）。目前限中国区。原生地址 `https://xmarching.wangduoyu.online/api/internal/tencent-im/callback`；启用单聊/群聊发送前后、建群前、申请/邀请入群前回调；发送前失败必须拒绝，并禁用客户端跳过回调/审核。核对控制台后才设 `IM_CALLBACK_GUARDS_CONFIRMED=true`；所需发送前回调套餐由云管理员确认并申请，不自行开通付费。MOCK 桥接不能填入控制台。后台 `/ecosystem/im` 查看待核对记录；签名依据[原生回调说明](https://cloud.tencent.com/document/product/269/1522)，撤回逐条核对[结果码](https://cloud.tencent.com/document/product/269/12341)。
   - **实测**：WP2.13 学校关闭后跨团消息拦截、审核后实时更新、撤回与离群 60 秒内移除、SDK 直接发消息/自建群/拉人被拒、群聊无离线打扰；模拟投递响应丢失后原生回调只恢复一次，永久丢失时人工核对、不重发。SDK 只接更新通知，正文/文件必须重新请求平台权限接口；保密预览已接，真机验图片/PDF/音视频水印、链接过期、关闭频道即时拒绝及前台隐藏下载/转发按钮；不能保证防截屏/另存，家长只看联系对象。尚无真实账号验收。

6. **阿里云内容安全**
   - **申请/字段**：认证账号开通内容审核增强版的文本、图片、视频（录音需要时含音频）；最小权限 RAM AccessKeyId/Secret、服务区域/Endpoint、业务审核服务或策略标识。[服务接入](https://help.aliyun.com/zh/document_detail/477720.html)。
   - **回调/配置**：真实适配代码完成，当前仍 MOCK、未调用真实账号。配置 `CONTENT_SAFETY_MODE=ALIYUN`、`SAFETY_ACCESS_KEY_ID/SECRET`、`SAFETY_REGION=cn-shanghai`；文本/图片/视频/音频服务分别由 `SAFETY_TEXT/IMAGE/VIDEO/AUDIO_SERVICE` 指定，默认 `ugc_moderation_byllm_pro` / `baselineCheck` / `videoDetection` / `audio_media_detection`。使用上海固定官方 Endpoint，文件需有供应商可访问的临时 HTTPS 地址。同步结果与任务查询无需回调，勿填项目 MOCK 回调。密钥在服务环境配置，后台“审核与治理” `/ecosystem/moderation` 与运营台处理人工复核；生产默认 OFF，不能 MOCK。
   - **实测**：WP0.2 文本、图片、视频、音频分别用无风险/风险样本核对；音视频待结果期间不得通过，错误/超时留人工审核。WP2.2 核对新用户审核、举报隐藏、申诉恢复；WP2.13 核对待审聊天只在通过且仍有权限时投递。超过 4000 字符或 4 个文件转人工审核；原文/临时 URL 不写入供应商任务表，任务状态保存 30 天。

7. **国内大模型**
   - **申请/字段**：企业 API 账号、API Key、区域匹配的 Base URL、已开通的模型 ID、工作空间及额度；可选百炼国内 API，不能用个人聊天/Coding 套餐替代。账号与 Endpoint 必须同区。[API Key](https://help.aliyun.com/zh/model-studio/get-api-key/)、[地址](https://help.aliyun.com/zh/model-studio/base-url)。
   - **回调/配置**：百炼文本伴学/知识卡草稿适配已完成，无需回调；`COMPANION_MODE=DASHSCOPE`、`COMPANION_API_KEY`、`COMPANION_BASE_URL`、`COMPANION_MODEL`（选支持 JSON Object 与关闭思考的模型）。仅允许 `https://dashscope.aliyuncs.com/compatible-mode/v1` 或北京业务空间专属地址；不接受国际 Endpoint。开发/测试默认 MOCK，生产默认 OFF；完整校验后走现有 SSE，故障不伪装为模拟成功，不自动重试付费请求。当前未配置真实账号；内容安全真实适配也已补，启用前须一起验收。八语新闻适配已补：`CONTENT_PACK_AI_MODE=DASHSCOPE` 复用上述凭据，后台 `ai.drafts.news` 逐项控制；生产默认 OFF，仍须运营审定。WP3.7 实测八语完整、成绩/名称不捏造、未审不公开及资料撤回边界。看片会视觉草稿适配已写：独立 `CLINIC_AI_MODE=DASHSCOPE`、`CLINIC_AI_API_KEY/MODEL/BASE_URL`，只允许国内 Qwen-VL 视觉模型，生产 OFF、本机 MOCK。须已有≤10分钟/100MiB 的未加密 MP4 点播转码输出，服务端校验后仅给模型 5 分钟签名地址；不自动转码、不取永久原片、不评音准/音色。未知响应不重试付费，仍须专家核验才可发布；真实质量与短地址时效待账号实测。[视频理解](https://help.aliyun.com/zh/model-studio/vision)。后台“AI 转老师” `/ecosystem/companion`、规则 `/ecosystem/policies` 配课程范围与用量。
   - **实测**：WP2.10 课外问题拒答、转老师入口、AI 标识；WP5.2 引用回到当前可见且有效的课程/知识来源。

8. **微信服务号**
   - **申请/字段**：认证服务号，网页授权、JS-SDK 与获批通知能力；AppID/AppSecret，获批模板或订阅通知 ID、场景；事件接入所需 Token/EncodingAESKey。通知权限按账号实际获批能力对接。
   - **回调/配置**：网页授权域名、JS 接口安全域名填 `xmarching.wangduoyu.online`，完成域名校验与服务器出口 IP 白名单；OAuth 回跳为 `站点/zh-cn/oauth/WECHAT_MP`。已有 OAuth/JS-SDK 真实适配，配置 `OAUTH_MODE=LIVE`、`OAUTH_WECHAT_MP_CLIENT_ID`、`OAUTH_WECHAT_MP_CLIENT_SECRET`、`OAUTH_WECHAT_MP_REDIRECT_URI`。原生订阅通知与安全模式事件已接，独立 `WECHAT_NOTIFY_MODE=LIVE`，复用前述 AppID/Secret，另填 `WECHAT_NOTIFY_ACCOUNT`（gh_ 原始 ID）、`WECHAT_NOTIFY_TOKEN`、`WECHAT_NOTIFY_AES_KEY`。消息服务器填 `https://xmarching.wangduoyu.online/api/internal/wechat/callback`，安全模式；先申请订阅通知能力和对应类目模板，再在 `/settings/notification-templates` 配 WECHAT_SUBSCRIBE 与获批 ID/静态 JSON 字段。非长期资格不做自动长期订阅；密钥仅服务环境，默认 OFF。
   - **实测**：WP0.2 网页授权、JS-SDK 分享、通知各一次；课程/打卡/社区周报须用户主动订阅后真实到达；验一次额度、拒收、取消关注、夜间免打扰与响应丢失不重发。ACCEPTED 只是接口受理，回执不能按时间猜测关联；先保留站内通知。JSAPI 支付再核对支付 AppID。[订阅规则](https://developers.weixin.qq.com/doc/service/guide/product/subscription_messages/intro.html)、[原生发送](https://developers.weixin.qq.com/doc/service/api/notify/notify/api_sendnewsubscribemsg.html)、[事件格式](https://developers.weixin.qq.com/doc/service/guide/product/subscription_messages/push.html)。

9. **企业微信 / 微信客服**
   - **申请/字段**：企业账号开通微信客服、客服账号 `open_kfid`、平台生成的 `https://work.weixin.qq.com/kf/...`（或 `/kfid/...`）链接；保留原 `enc_scene`。需要 API/事件时另提供 CorpID、授权自建应用 AgentID/Secret、回调 Token/EncodingAESKey。运营每日摘要另需企业微信群机器人 Webhook，或专用 SMTP 发件配置；摘要真实适配已补，生产默认 OFF；服务配置 `OPS_DIGEST_MODE=LIVE`，企微填 `OPS_DIGEST_WECOM_WEBHOOK`，邮件用 `EMAIL_PROVIDER=SMTP` 和原 SMTP 配置。后台 `/ecosystem/operations` 选渠道/时间/收件人（企微仅选一位运营负责人，确保群仅运营加入）。WP1.12 实测邮箱/群真正收到、静默/退订/每日去重；未知结果按记录号查群或 SMTP Message-ID 日志，不自动重发。[客服链接与场景参数](https://developer.work.weixin.qq.com/document/path/94665)。
   - **回调/配置**：原生事件代码已接，`WECOM_CS_MODE=OFF` 默认关。真实接入填 `WECOM_CORP_ID`、`WECOM_KF_SECRET`（获准调用微信客服的自建应用 Secret，不能用未获准的旧系统应用 Secret）、`WECOM_CALLBACK_TOKEN/AES_KEY`、`WECOM_KF_SERVICES`（JSON：open_kfid→现有客服记录 ID）；确认应用可见范围和“通过 API 管理的客服账号”。安全模式回调 `https://xmarching.wangduoyu.online/api/internal/wecom/callback`，订阅 `kf_msg_or_event`。后台 `/settings/customer-services` 填原链接及 `{scene}:{targetId}:{lang}` 模板，“咨询来源”可查看 30 天内的记录；密钥在服务环境，不填页面。
   - **实测**：WP1.11 真实商品/课程/机构点客服，核对后台来源编号与会话欢迎语。微信仅在符合条件时给 20 秒有效的 welcome_code；无资格/过期时只记录后台来源，不强发消息。模拟丢失响应后核对 UNCERTAIN 不重复发送，再验重复回调、空消息页后仍继续拉取和对象下线不发送；真实客服端可见性尚未验。[读取事件](https://developer.work.weixin.qq.com/document/path/94670)、[欢迎语规则](https://developer.work.weixin.qq.com/document/path/95122)、[安全模式](https://developer.work.weixin.qq.com/document/path/90968)。

**北京空间与更新预算**：11 月 30 日改版候选 `53f08d2` 已精简 API 运行依赖；清掉未使用的第 3 批镜像/源码后，余 **2.12 GiB（2,277,105,664 字节）**，保留运行中的第 4 批与数据卷。新压缩层约 492 MiB、展开层 1,417 MiB、源码/归档约 60 MiB，再留 600 MiB 运行余量，共需 **2.51 GiB**，缺约 **398 MiB**，发布已停止，未扩盘或切换。当前项目旧发布已清完，其他项目不擅删。长期仍建议系统盘 **40→80 GiB（扩 40 GiB）**，每次更新前至少 5 GiB 空余；是否扩容由负责人决定，单纯补 398 MiB 只能勉强过本版门槛。预算与清理证据 `server/.local/full-plan/beijing-redesign-{space-gate.json,retention.log}`。恢复时重新备份并验 70→78 隔离迁移，不将构建通过算线上完成。
