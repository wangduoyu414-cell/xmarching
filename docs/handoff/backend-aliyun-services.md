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

## 接续状态

OSS 原生签名和点播适配继续开发；暂不能将已有 S3 或 MOCK 视频称为阿里云真实接入。支付商户主体未定，负责人已要求先完成不依赖商户信息的部分。阿里云资源已存在但具体信息未提供，不代为登录、开通或猜测配置。

负责人允许使用本机曾登录的腾讯云北京服务器作测试候选。当前只读 SSH 核查未成功：保存的跳转路径超时，直连被关闭；外部三个节点确认 TCP22 可达，不能据此判断 SSH 认证或主机服务正常。尚未上传、安装或改动任何远端服务；继续本地验收。
