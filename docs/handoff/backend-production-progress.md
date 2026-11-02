# 全功能首发：后端接续

## 2026-11-02 范围与状态

负责人确认首发“全要”：保留自动翻译、自动汇率、三方登录与在线支付等完整需求，不采用关闭可选服务或人工替代的首发方案。已选择自动日更免费汇率、Turnstile和Azure Translator F0，其余服务商待定。没有授权开户、购买、连接新账号或生产发布；现有生产拒绝MOCK的校验保持。

## 缓存刷新回调已核对

- 当次检查，宿主机和后端容器访问官网3001均为ECONNREFUSED；前后端刷新密钥一致。说明当前失败边界是官网未监听，不能把旧日志笼统认定为后端业务缺陷。
- voting-e2e此前没有独立HTTP回调，继承本地REVALIDATE_URL，会依赖官网是否启动并影响开发缓存。现改为测试自己创建并关闭临时HTTP回调，使用独立临时测试密钥，验证复核后的votes/rankings/works/home标签送达；没有跳过队列，也没有把失败当成功。
- 类型与指定文件ESLint/Prettier通过；voting-e2e 6项通过，revalidate.web失败日志0条。证据server/.local/revalidation-{types,votes-e2e}.log、revalidation-test-result.json。
- 启动已有官网`pnpm dev:web`后，真实容器到官网的回调返回200，错误密钥401；通过运行中BullMQ worker执行的一条刷新任务completed。证据revalidation-live.json。此项证明回调与队列链路，不代替所有页面的浏览器缓存验收。
- 官网保留在3001供联调；未修改前端源码或.env。Next启动自动生成的AGENTS.md仅含框架提示，已移除本次生成且未被修改的文件，没有提交它或Claude的在途改动。后端生产代码仍为bded759，本次只改测试和交接，无需重建后端镜像。

## 免费方案核对（报价与额度以实际开通时为准）

| 服务 | 可选方案与边界 |
|---|---|
| 人机验证 | [Cloudflare Turnstile Free](https://developers.cloudflare.com/turnstile/plans/)有免费生产套餐、无限验证请求，最多20组件；需账号/站点配置，目标用户网络可用性尚未实测。 |
| 翻译 | [Azure Translator F0](https://www.microsoft.com/en-us/translator/business/faq/)每月200万字符；用完暂停，付费升级才继续。不同目标语言分别消耗额度，不能理解为无限翻译。 |
| 汇率 | [Frankfurter](https://frankfurter.dev/)免费、无需API key、自动日更；已只读实测CNY基准覆盖项目另外12币种，HTTP200、无缺失、正数汇率，记录free-fx-probe.json。日更不能等同于原规划10分钟新行情，需确认口径再实现。未写入业务汇率库。 |
| 短信 | [阿里云短信](https://help.aliyun.com/zh/sms/product-overview/billing-overview/)提供测试额度和付费发送，不能把测试包当长期免费。尚未选定或开通。 |
| 视频 | 托管存储/播放需用量预算。例如[Cloudflare Stream](https://developers.cloudflare.com/stream/pricing/)每1000分钟存储容量5美元/月、每1000分钟观看1美元；这仅为费用示例，不是已选服务商。 |
| 支付 | 真实交易需按最终渠道费率预算；例如[Stripe标准价](https://stripe.com/pricing)按成功交易收费。这里未选择Stripe，也未替换规划中的支付渠道。 |

负责人已确认免费日更汇率及Turnstile/Azure免费方案。三方平台/短信/视频/支付真实适配仍待选型，不代替负责人开通账号。

## 模块：免费日更汇率（2026-11-02）

- `FX_PROVIDER=FRANKFURTER`使用v2 CNY基准接口，覆盖全部12个外币；无需账号或密钥。适配器真实请求通过，数据日期2026-11-02，证据`server/.local/frankfurter-live.json`。
- 刷新与过期判断统一至少1440分钟；建议后台将`fx.config.refreshMinutes`设为1440，默认3周期表示3天。周末/假期保留上游参考日期，长期无新数据仍标记stale。手工锁定规则不变。
- 缺币种、无效/未来日期、负数、重复币种或HTTP错误均拒绝入库，保留既有快照。MOCK仍按原配置运行。
- 类型检查、指定ESLint/Prettier、5项适配/过期单元及4项真实数据库汇率流程通过，OpenAPI重新导出。无新增端点，配置字段说明注明日更最低间隔。代码提交`f47e061`。
- 运行中容器待本组三适配完成后统一更新；未修改本地.env。

## 模块：Turnstile（2026-11-02）

- `CAPTCHA_PROVIDER=TURNSTILE`、`CAPTCHA_APP_ID=<公开sitekey>`、`CAPTCHA_SECRET=<服务端secret>`。正式密钥验证success、hostname和action；管理员只认ADMIN_ORIGIN域名，其余认WEB_ORIGIN域名。超时、HTTP/解析错误和无效票据均拒绝。正式环境拒绝官方测试密钥。
- `/api/v1/site`新增`captcha: {provider: 'MOCK' | 'TURNSTILE', siteKey: string | null}`，DTO与OpenAPI同步；不包含secret。公开配置缓存包含provider/sitekey，切换配置不会沿用旧key。管理员和投票票据上限统一2048。
- Claude前端接法：使用公开siteKey渲染官方组件，提交回调token到现有`captchaTicket`，失败或过期重新取票。action严格对应：后台登录`ADMIN_LOGIN`；发送验证码`sendCode`；用户密码登录`passwordLogin`；投票`vote`；订阅`newsletter`。每次提交使用新票，不能跨动作复用。网站与后台域名须在Cloudflare组件允许列表里。
- 真实公开测试接口返回测试metadata，没有文档示例的action；已兼容仅非生产测试密钥+精确dummy token，正式验证不放宽。首轮实连因示例差异未通过，修正后结果见`server/.local/turnstile-live-final.json`；初次结果保留。
- 定向单元、类型、ESLint/Prettier通过；认证/P0真实数据库流程32项先通过，1项因SiteConfig增加字段而旧清单未更新失败，修正后该项单独通过。API响应同时经过OpenAPI校验。独立审查认证边界及测试响应兼容，无已证实问题，未把fixture测试算成正式账号/浏览器验证。
- 本地仍保留MOCK，避免前端尚未接组件时阻断登录。需要负责人创建Cloudflare Turnstile组件、提供公开sitekey并在部署端安全配置secret，再由Claude做真实浏览器联调。

参考：[服务端验证](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/)、[官方测试密钥](https://developers.cloudflare.com/turnstile/troubleshooting/testing/)。
