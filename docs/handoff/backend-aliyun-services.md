# 阿里云国际站：短信、邮件、存储与视频

更新：2026-11-02。翻译独立说明见 [backend-aliyun.md](backend-aliyun.md)。本文记录已实现的适配及开通后的接法；代码验收不等于真实账号验收。

## 短信与邮件

已实现国际站短信 `SMS_PROVIDER=ALIYUN`，固定新加坡 HTTPS 端点，使用官方 SDK。`+86` 号码走已审核模板；其他国家/地区（含港澳台）发送后台模板渲染后的文本。现有验证码、通知模板、发送记录接口不变，前端无需新增短信 SDK。

在部署端配置专用 RAM 身份的 `SMS_ACCESS_KEY_ID` / `SMS_ACCESS_KEY_SECRET`、大陆审核签名 `SMS_SIGN_NAME_CN`、国际 Sender ID `SMS_SIGN_NAME_INTL`。该身份仅需相应发送操作权限。大陆模板在国际站的 Go China 配置审核后，将其 `SMS_…` 编码填入后台通知模板的 `providerTemplateCode`；验证码模板必须包含与后台一致的变量。不能把开发业务键 `AUTH_CODE` 当成阿里云模板编码。国际 Sender ID 及目的国的注册/内容规则由账号负责人在控制台确认。

邮件复用 SMTP，支持 DirectMail 新加坡 `smtpdm-ap-southeast-1.aliyuncs.com:465`。使用已验证发信地址的 **SMTP 密码**，不是 RAM AccessKey：配置 `EMAIL_PROVIDER=SMTP`、`SMTP_HOST`、`SMTP_PORT`、`SMTP_USER`、`SMTP_PASS` 和 `EMAIL_FROM`。真实 SMTP 强制 TLS，账号/密码缺失时拒绝启动；本地 Mailpit 配置不变。域名验证、SPF/DKIM/DMARC 和发信地址需在正式域名及云账号准备后配置。

投递规则与维护：

- `SENT` 表示服务商已接受提交，不代表收件箱/手机最终送达；`providerMessageId` 用于控制台查询。真实验收必须检查实际收件、服务商回执和账单。
- SDK 自动重试关闭。队列仅对明确的限流或 SMTP 临时拒绝有限重试；凭据、模板及永久拒绝直接失败。发送前在数据库原子登记处理中，防止重复任务再次提交。
- 超时后无法确认是否提交、处理中断或服务商接受后落库失败，标记 `DELIVERY_UNCERTAIN` 并停止自动重发；敏感投递内容清除。先由运维核对云端记录，不要直接改数据库或重播旧队列。用户主动再次申请验证码属于一条新请求，仍受频率限制。
- `SMS_AUTH` / `EMAIL_AUTH` 检查凭据和权限；`SMS_TEMPLATE_REQUIRED` 检查大陆模板；`SMS_REJECTED` / `EMAIL_REJECTED` 检查控制台原因；`SMS_RATE_LIMIT` / `EMAIL_TEMPORARY_REJECTION` 是明确可重试错误。日志只记录固定错误码，不输出收件人、验证码或上游私密响应。
- 切换真实服务前，先停止旧版本 worker、更新全部后端实例，再启用真实配置。旧版本不理解处理中标记，存在未完成投递时不可直接回退；先核对发送记录，优先向前修复。无数据库迁移。

短信发送和邮件超额使用可能收费，本轮没有开户、购买、写入真实凭据或向真实收件人发送。国际短信按提交计费等规则以实际账号为准，发送失败不必然免单。首轮云端验收由资源负责人配置后，用批准的测试号码/邮箱各发一条大陆模板短信、国际短信和邮件，检查投递记录与费用。

依据：[国际短信接口](https://www.alibabacloud.com/help/en/sms/developer-reference/api-dysmsapi-2018-05-01-sendmessagetoglobe)、[大陆模板接口](https://www.alibabacloud.com/help/en/sms/developer-reference/api-dysmsapi-2018-05-01-sendmessagewithtemplate)、[DirectMail SMTP 端点](https://www.alibabacloud.com/help/en/direct-mail/smtp-endpoints)。

## OSS 文件存储

已实现 `STORAGE_PROVIDER=OSS`，使用 `ali-oss` 的 V4 POST/下载签名及原生对象操作。原 S3/MinIO 保留。本地继续使用 MinIO，不自动搬运现有文件或改真实配置。

配置示例（桶名必须换成账号中实际存在且唯一的名称）：

```dotenv
STORAGE_PROVIDER=OSS
STORAGE_REGION=ap-southeast-1
STORAGE_ENDPOINT=https://oss-ap-southeast-1.aliyuncs.com
STORAGE_PUBLIC_ENDPOINT=https://oss-ap-southeast-1.aliyuncs.com
STORAGE_PUBLIC_BUCKET=<公开素材专用桶>
STORAGE_PRIVATE_BUCKET=<证件资料专用桶>
STORAGE_ACCESS_KEY_ID=<专用RAM AccessKey ID>
STORAGE_ACCESS_KEY_SECRET=<对应Secret>
CDN_BASE_URL=https://<公开素材桶>.oss-ap-southeast-1.aliyuncs.com
```

- 两个桶必须不同、同区域且默认 ACL 都设为 `private`，健康检查会核对。所有 `pending/` 上传以私有 ACL 保存；完成 MIME/大小/文件头/ETag 校验后才复制到正式键，公开素材的正式对象设为 `public-read`，证件保持 `private`。公开素材桶需允许该对象 ACL；私有桶应启用阻止公共访问。不要添加允许匿名访问整个桶或 `pending/` 的 Bucket Policy/CDN 回源规则。
- RAM 仅授权这两个桶所需 `oss:GetBucketAcl`，对象所需 `oss:GetObject`、`oss:PutObject`、`oss:DeleteObject`、`oss:PutObjectAcl`；不用账号全权限。控制台建桶、配置 CORS/生命周期/备份是管理员操作，应用不自动建桶或修改桶策略。
- CORS 来源写正式官网和后台 origin，方法 `POST/GET/HEAD`，允许浏览器上传所需头，可暴露 `ETag/x-oss-request-id`；不使用通配来源。建议给 `pending/` 设置 1 天清理生命周期，同时保留现有应用清理任务。文件备份/版本保留需另设预算和策略。
- 仅服务器位于同区域阿里云内网且可达时，`STORAGE_ENDPOINT` 可使用对应 `-internal` 端点；签名上传/下载始终使用公网 HTTPS 端点。腾讯云测试机应使用公网端点。正式 CDN 域名只用于已公开素材，不把证件 URL 换成公共 CDN。
- Claude 前端仍按 `/uploads/policy` 返回的 `uploadUrl + fields` 构建 FormData，最后追加 file；不要假定字段是 AWS 签名字段，不要自行解码/改写。上传成功后调用原 complete 接口。私有资料通过原权限接口取得 5 分钟 URL；换桶或凭据后要重启后端。
- 验收：4 项原生适配单元（含独立签名计算、SDK 条件复制、ACL 与错误边界）、13 项原有真实 MySQL/MinIO 文件流程、类型/lint/契约导出通过。OSS 网络响应为 fixture，未验证真实 OSS/CORS/账单；MinIO 通过不能代替 OSS 实传。

资源可用后，使用一张测试图片和一个虚拟证件附件确认：上传、complete、公开图片可读、pending/匿名证件不可读、私有签名过期、错误 ETag 拒绝、清理成功。存储容量、请求和公网流量可能计费；本轮没有调用真实 OSS。

依据：[V4 POST 签名](https://www.alibabacloud.com/help/en/oss/developer-reference/signature-version-4-recommend)、[Node.js 条件复制](https://www.alibabacloud.com/help/en/oss/developer-reference/copy-objects-5)、[桶 ACL 权限](https://www.alibabacloud.com/help/en/oss/developer-reference/getbucketacl)、[CORS](https://help.aliyun.com/en/oss/user-guide/configure-cross-origin-resource-sharing)。

## ApsaraVideo VOD 点播

已实现 `VOD_PROVIDER=ALIYUN`：新加坡上传凭证、原视频凭证续期、原生 HTTP 回调、转码查询、HLS/截图限时 URL、替换后清理与软删除保留期清理。无新表或迁移。本地保持 MOCK，未上传真实视频或发生云端使用费。

在实际账号中启用新加坡点播，选择项目专用存储/应用权限，配置一个输出 **H.264、未加密 HLS（m3u8）** 的转码模板组，保存其 ID。当前网页使用普通 HLS 播放，不启用需另一套播放器/许可证的私有加密或 DRM。播放域名需 HTTPS 和 Type A URL 鉴权，源站文件不得匿名公开以绕过鉴权。

```dotenv
VOD_PROVIDER=ALIYUN
VOD_REGION=ap-southeast-1
VOD_ACCESS_KEY_ID=<专用RAM AccessKey ID>
VOD_ACCESS_KEY_SECRET=<对应Secret>
VOD_TRANSCODE_TEMPLATE_GROUP_ID=<32位模板组ID>
VOD_PLAY_DOMAIN=https://vod.example.com
VOD_PLAY_AUTH_KEY=<控制台Type A鉴权key>
VOD_URL_AUTH_VALIDITY_SECONDS=1800
VOD_CALLBACK_SECRET=<16至32位大小写字母和数字>
```

`VOD_URL_AUTH_VALIDITY_SECONDS` **必须与控制台的默认 URL 鉴权有效期一致**。Type A 的实际过期时间是签名 timestamp 加控制台默认期，后端据此生成 2 小时播放/截图 URL；仅填 API 的 expiresAt 不能改变 CDN 有效期。云端返回永久 URL、不同域名、不同鉴权密钥或无 HLS 时后端拒绝返回可播放地址。截图存不带旧票据的地址，展示时重新签名，避免把一次性过期截图永久存成封面。自定义上传封面仍优先。

专用 RAM 身份需 `vod:CreateUploadVideo`、`vod:RefreshUploadVideo`、`vod:GetVideoInfo`、`vod:GetPlayInfo`、`vod:DeleteVideo` 权限，按实际应用/账号边界约束；API 支持的资源级别见相应授权表。不要把主账号 key 发给前端。前端得到的 `uploadAuth` 是供应商签发的临时凭据，仅管理员上传流程可取得，后端不存入审计记录。

新增或变化的接法：

- 原 `POST /api/admin/v1/works/{id}/video/upload-auth` 返回结构不变，`provider=ALIYUN` 时将 `videoId/uploadAuth/uploadAddress` 交给阿里云 Web 上传 SDK，开启 HTTPS。后台已将上传端点限定为新加坡公网 HTTPS。
- 新增 `POST /api/admin/v1/works/{id}/video/renew-upload-auth`，供上传 SDK 凭据过期回调使用。无需请求体，仅续期当前 UPLOADING 的同一 videoId；不要重新调用 upload-auth 创建替代视频。已完成、已替换、已删除或不同 provider 的视频拒绝续期。
- 点播控制台回调 URL 填 `APP_BASE_URL + /api/internal/vod/aliyun/callback`，开启回调鉴权，使用相同 `VOD_CALLBACK_SECRET`，选择上传/分析/转码/截图及审核状态事件。接口接收阿里原生消息，成功返回 **HTTP 200**。原 `/api/internal/vod/callback` 仅保留 MOCK，不能用于真实阿里回调。
- 回调验签检查固定 URL、5 分钟时间窗及官方 MD5 算法。由于该算法不签正文，消息只触发按 videoId 查询；状态、时长、截图都来自 `GetVideoInfo`。重复回调不重复写入，已替换或其他 provider 的资产不会被更改；漏回调由原 10 分钟轮询补偿。服务端被封禁的视频可从 READY 变为 FAILED。
- 切换 provider 不迁移现有视频。旧 provider 的资产不会交给新服务播放、续期或删除；先由资源负责人迁移/清理旧资产，再切换，或使用隔离的空测试库。上传落库确认丢失时取得同一作品行锁核对结果，未能核对则保留未知资产，不猜测删除。

验证：5 项适配单元、5 项真实 MySQL/Redis 作品流程及 1 项提交丢确认/续期状态交错用例通过；HTTP 返回通过 OpenAPI 校验。类型/lint/契约导出通过；两处并发问题经独立静态复核后修正。SDK 云端响应为 fixture，丢确认测试覆盖提交已完成后的应答丢失；未决事务行锁路径经过源码复核，未作独立故障注入。真实上传、转码质量、CDN/截图过期和浏览器播放器仍待云账号/域名及 Claude 前端联调。

资源到位后用一段获准的短片实测上传、续期、回调/查询、发布/播放、截图、链接过期、替换及清理，并检查实际存储/转码/流量费用。不要用正式作品做删除测试。回调秘钥更换会暂时影响回调，轮询可补偿；安排窗口同步更新后端与控制台，再验证回调。

依据：[上传凭证](https://www.alibabacloud.com/help/en/vod/developer-reference/api-vod-2017-03-21-createuploadvideo)、[回调认证](https://www.alibabacloud.com/help/en/vod/user-guide/http-callbacks)、[播放信息](https://www.alibabacloud.com/help/en/vod/developer-reference/api-vod-2017-03-21-getplayinfo)、[Type A](https://www.alibabacloud.com/help/en/vod/user-guide/type-a-signing)。

## 接续状态

短信、邮件、OSS、点播的代码与配置准备已完成，真实账号验收待资源信息。支付商户主体未定，负责人已要求先完成不依赖商户信息的部分。阿里云资源已存在但具体信息未提供，不代为登录、开通或猜测配置。

负责人允许使用本机曾登录的腾讯云北京服务器作测试候选。当前只读 SSH 核查未成功：保存的跳转路径超时，直连被关闭；外部三个节点确认 TCP22 可达，不能据此判断 SSH 认证或主机服务正常。尚未上传、安装或改动任何远端服务；继续本地验收。
