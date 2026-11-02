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

## 接续状态

点播适配继续开发；暂不能将 MOCK 视频称为阿里云真实接入。支付商户主体未定，负责人已要求先完成不依赖商户信息的部分。阿里云资源已存在但具体信息未提供，不代为登录、开通或猜测配置。

负责人允许使用本机曾登录的腾讯云北京服务器作测试候选。当前只读 SSH 核查未成功：保存的跳转路径超时，直连被关闭；外部三个节点确认 TCP22 可达，不能据此判断 SSH 认证或主机服务正常。尚未上传、安装或改动任何远端服务；继续本地验收。
