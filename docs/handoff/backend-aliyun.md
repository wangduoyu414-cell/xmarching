# 阿里云国际站机器翻译

更新：2026-11-02。本轮按负责人要求，优先接入正在讨论的机器翻译；不是整套云平台迁移。

## 状态与费用

- 已支持 `TRANSLATE_PROVIDER=ALIYUN`，使用官方 SDK 通用版批量翻译、新加坡区域。保留 Azure 和开发 MOCK；生产仍禁止 MOCK。
- 复用翻译任务、术语表、人工审核、源文变化检测、日额度与审计；无新表/迁移/前端端点。OpenAPI 重导出后无变化。
- 类型、全后端 lint、15 项翻译单元、16 项真实 MySQL/Redis 工作流通过。云端响应使用 SDK fixture，尚无真实账号/质量/账单验收；本地翻译仍为 MOCK，没有新增密钥或产生云端调用费。

按当日[国际站官方价格](https://www.alibabacloud.com/help/en/machine-translation/product-overview/product-pricing)：每月免费 100 万字符，超出按量价每百万字符 33 美元；资源包每百万字符 15 美元、有效期一年，需要购买。资源包用完可转按量计费。免费额度不是自动停用上限，不能套用中国站人民币报价，以实际账号开通页/账单为准。

多目标分别计量：约 2,000 字正文译成 7 种语言约消耗 14,000 字符；70 篇约 98 万字符，另有标题/摘要、重试、重译用量。译文存库，访客浏览不触发翻译。

现有 `i18n.config.dailyCharLimit` 是应用日额度，`maxCharsPerTask` 是单任务限制，均不是供应商月额度硬上限，重试及外部调试可能额外计费。首期建议保持 `autoTranslateOnPublish=false`，人工选稿和目标语言，按发布量设置日额度，并查看阿里云实际用量、设置费用预警。本轮没有增加另一套账单系统或自动购买功能。

## 开通与配置

1. 在自己的阿里云**国际站**账号开通机器翻译通用版，确认新加坡可用和超额计费规则。本轮没有代开户/购买/启用。
2. 创建专用 RAM 身份，只授予所需 `alimt:GetBatchTranslate` 权限，资源范围依照 [API 授权说明](https://help.aliyun.com/zh/machine-translation/developer-reference/api-alimt-2018-10-12-getbatchtranslate/)。不要用主账号密钥或复用短信/存储凭据。
3. 在部署端私密环境文件或 Secret 配置以下内容；密钥不发聊天、不进 Git、不发前端。

```dotenv
TRANSLATE_PROVIDER=ALIYUN
TRANSLATE_ACCESS_KEY_ID=<专用RAM AccessKey ID>
TRANSLATE_ACCESS_KEY_SECRET=<对应AccessKey Secret>
TRANSLATE_ENDPOINT=https://mt.ap-southeast-1.aliyuncs.com
TRANSLATE_REGION=ap-southeast-1
```

后两项留空会采用上述默认值；其他区域/域名拒绝启动。`TRANSLATE_API_KEY` 是 Azure 专用，`TRANSLATE_MODEL` 不用于通用翻译。

4. 更新到含本适配的后端，切换配置并重启。先用一篇短稿验收英文和繁体译文、术语/排版、任务状态、实际用量。真实调用须由账号负责人明确启用；接口调试也可能计费。
5. 运营操作不变：在后台选内容、源语言、目标语言及字段→提交翻译任务→检查译文→人工审核。默认保护已有人工译文，显式选择覆盖才允许重译。发布前处理失败原因。

## 边界与维护

- `zh-CN` 映射 `zh`，`zh-TW` 映射 `zh-tw`，其他现有语言保留代码。官方通用版繁体只与简体互译，英文直接到繁体等组合返回 `ALIYUN_LANGUAGE_PAIR`，不自动中转并增加费用。项目以简体为源可覆盖目前启用的全部目标。见[语言说明](https://www.alibabacloud.com/help/en/machine-translation/developer-reference/machine-translation-language-code-list)。
- 长文本按文本节点及适当断点分段；每项最多 1,000 字符，每批最多 50 项/8,000 字符，同组重复片段复用。链接/图片/HTML 属性不上传翻译；原标签本地重组，返回值按文本转义，不能注入标签。
- 术语按最长词优先，指定译名不送机器翻译。术语与 HTML 节点间分段可能影响整句流畅度，须人工审核；不要将机器译文直接视为正式协议。
- SDK 重试关闭；工作流只对明确临时错误有限重试。凭据、账户、语言组合或响应格式错误不重试；已成功分批/部分成功时不自动重发整组。15 秒请求组预算控制后续分批，连接/读取超时使用剩余预算；工作流外层等待上限仍是 20 秒。慢任务可失败，运营拆小后手工重试。
- 原因码：`ALIYUN_AUTH` 检查 RAM 权限/密钥；`ALIYUN_ACCOUNT` 检查开通/欠费；`ALIYUN_LANGUAGE_PAIR` 检查语言组合；`ALIYUN_RATE_LIMIT` 频率限制；`ALIYUN_RESPONSE` 缺失/重复/异常响应；`PROVIDER_TIMEOUT/PROVIDER_UNAVAILABLE` 超时/不可用。失败保留旧内容，仅返回固定原因码，不输出上游私密异常。
- 切回 Azure 时恢复 `AZURE` 及对应 API key、端点/区域后重启，不删除既有译文。不认识 ALIYUN 的旧后端须先恢复其支持的配置才能回退，没有跨供应商自动收费回退。

依据：[国际站批量协议](https://www.alibabacloud.com/help/en/machine-translation/developer-reference/api-machine-batch-translation-call-guide)、[最新每批总长度](https://help.aliyun.com/en/machine-translation/developer-reference/api-alimt-2018-10-12-getbatchtranslate)、[官方端点](https://help.aliyun.com/zh/machine-translation/developer-reference/api-alimt-2018-10-12-endpoint)。旧英文指南没有列出总计 8,000 字符，实现同时遵守最新接口限制。

## 其他服务

国际站有短信、DirectMail、OSS、ApsaraVideo VOD；Captcha 也有新加坡接入点。这些各自需要开通、区域/模板/域名配置和适配验收，不能因翻译完成就认定全部接好了。

当前人机验证保留 Turnstile 适配，汇率用免费 Frankfurter，因此并非只有翻译在阿里云之外。真实第三方登录/支付仍需各平台账号及细则。本轮没有更换这些服务或关闭既有需求。
