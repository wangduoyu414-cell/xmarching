# 全功能首发：后端接续

## 本组本机更新完成（2026-11-02）

- 当前后端代码：`84d8c0b48d2fdef52136d31a90bb48221e513a81`；镜像 `xmarching-backend:84d8c0b`，实际运行 image ID `sha256:6420460b42fe71d84b66902d4649f76678c0357f5520907b450efb6258a4f387`。按提交的 server 子树归档构建，本地架构linux/arm64，容器内编译通过，未混入前端在途文件；远端使用前须核对其架构，未push、未部署远端。
- 迁移前已做MySQL备份并验证gzip/SHA256，位置 `server/.local/backups/services-84d8c0b/`。队列active/waiting为0后停旧server，切换镜像，由本地既有启动流程迁移/seed。现12次迁移全部完成，新增token_cipher为可空TEXT，本地真实Apple凭据数量0。旧9451922镜像保留；新票据/真实Apple数据投入使用后不承诺直接回退旧OAuth代码，按运维说明先判断兼容性。
- 四项健康db/redis/search/storage均ok；实时OpenAPI与contracts/openapi.json完全一致，304路径/398操作/652 schemas；英文/site读取正常。新worker执行刷新任务10539已completed，active/waiting为0。77条历史failed均为先前官网不在线的revalidate.web，未删除或盲目重播；本次已刷新site/home及主要内容标签。
- 官网3001已用已有启动脚本启动，接口3000、后台预留3002不改。从真实容器调用刷新接口正确密钥200、错误密钥401。没有修改前端源码；Next启动自动生成的AGENTS.md已移入server/.local留档，不纳入前端或Git。页面浏览器、真实验证码/平台授权和云端上传仍由后续联合验收完成。
- 本地.env未改：FX仍FRANKFURTER，其余短信/验证/翻译/存储/点播/邮件及OAuth仍为MOCK（邮件发往Mailpit）。没有配置真实应用、开通付费服务或发送真实短信。
- 证据：server/.local/services-{image-build,backup,local-update,runtime-check}.log、services-runtime.json。一次切换前只读队列探针因pnpm改变工作目录而读错.env路径失败，修正工作目录后active/waiting均0；未因此切换或重复发送任务。镜像构建下载较慢但最终成功，应用与新迁移均通过验证。
- 本轮可独立实施的后端适配和本地验收已收尾。外部待办：提供阿里资源/域名并在部署端配置凭据；各登录应用及真实人机验证前端联调；确定支付商户主体/结算币种后补正式支付渠道；确认小红书适用的网站登录产品；恢复北京SSH可登录路径后核对远端架构和隔离部署位置。用户的全功能需求保留，不能把本地通过表述为生产全部上线。

## 真实第三方登录协议（2026-11-02）

- 微信网站/服务号、QQ、Google、Apple LIVE 适配及微信JS-SDK已完成；前端仍用现有authorize/login/bind/register接口。配置、固定回调和维护见[backend-oauth.md](backend-oauth.md)。新增Apple签名通知路径和可空令牌密文列，密钥轮换涵盖该列。没有配置真实应用或调用真实账号。
- 生产不接受MOCK；绑定与注册票据绑定模式和应用，平台邮箱不自动匹配本站账号。Apple解绑/最终注销先撤销全部授权，失败保留凭据待重试；平台通知去重且记录subject撤销时间，防止旧授权票据晚到绑定。独立复核发现的旧模式票据、生产BIND门禁、撤销早于绑定、重加密交错、多身份撤销和锁顺序问题均已修正，最终增量复核无剩余发现。
- 验证：类型检查、全后端lint/OpenAPI导出通过，最后锁序修改补过定向ESLint/Prettier；平台单元6项、运维单元3项通过；第一轮账号DB回归33项通过，安全修复后最终LIVE7项通过（包含确定性交错，不累计为额外40项）。真实HTTP返回同时校验OpenAPI。契约现304路径/398操作/652 schemas。
- 初版测试存在缺失exp的构造错误和Prisma JSON输入类型错误，已修正并复验；最终证据server/.local/oauth-{types-final,unit-security,live-final,lint,openapi}.log及oauth-e2e.log。测试期间官网未运行的revalidate失败未计为前端通过；本机更新后另验真实刷新回调。
- 小红书仍缺适用于普通访客网站登录的正式产品协议，公开电商授权不能替代；真实支付商户/结算币种未定，按负责人答复继续保留已完成MOCK，不猜测商户接法。其余真实服务等待资源详情、应用/域名和安全配置；没有开户、购买、push或远端部署。
- 模块已提交84d8c0b，本机更新与验收结果见本页首条。

## 阿里云点播（2026-11-02）

- 已完成真实 SDK 适配、上传续期端点及原生回调；核实上游状态后写库，播放/截图使用 Type A 限时地址，跨 provider 资产隔离。具体开通、前端、回调及签名默认期约束见 [backend-aliyun-services.md](backend-aliyun-services.md)。本地仍 MOCK，没有真实上传、账号写入或云端验收。
- 5 项适配单元、5 项真实 DB 作品流程、1 项丢确认/续期交错定向用例通过（该次另 5 项未选择）；类型、lint、契约导出通过。初版单测误把应用 size 字段也断言成 SDK 字段，修正为官方 fileSize；补偿方法的返回类型需收窄为 Work，已修正后通过。证据 `server/.local/vod-*`。
- 独立复核发现补偿无锁读取和续期回读状态遗漏，均修正；最终未发现剩余可证明代码缺陷。测试覆盖提交完成后应答丢失，未决 COMMIT 的行锁路径仅有源码复核证据；真实 CDN 鉴权和控制台默认期仍待验证。相关测试仍记录未就绪前端的 revalidate.web 失败，不将其算作页面刷新通过。
- OSS 已提交 `98638ef`。新增两条接口，Claude 需重生成类型并接真实上传 SDK；后端本机镜像将在本组后续工作结束统一更新。

## OSS 原生文件存储（2026-11-02）

- 新增 `STORAGE_PROVIDER=OSS`，使用官方 SDK 原生 V4 签名，精确限定上传 key/MIME/大小/ACL。临时文件私有、ETag 条件读取/复制，公开正式素材与私有证件分桶；健康检查要求两桶默认私有。配置/权限/CORS/前端接法见 [backend-aliyun-services.md](backend-aliyun-services.md)。保留 S3/MinIO，本地没有切换存储或迁移文件。
- 类型、全后端 lint、4 项 SDK/签名边界单元和 13 项真实 MySQL/MinIO 文件流程通过；OpenAPI 重导出无 API 变化。初版类型检查发现 SDK headers 声明仅为 object，已在适配边界收窄为字段字典，最终通过。证据 `server/.local/oss-*`。私有文件/凭据边界经独立静态复核未发现可证明缺陷，真实 OSS 请求/CORS 未验收；文件回归中与本轮无关的 `revalidate.web` 仍有失败日志，不计为页面刷新通过。
- 短信/SMTP 已提交 `542ec90`；运行中容器仍为 `9451922`，本组后续模块完成后统一更新。

## 国际短信与 SMTP 邮件（2026-11-02）

- 已实现阿里云国际站短信大陆模板/国际文本路由；SMTP 支持 DirectMail 并强制真实连接 TLS。接法、费用和投递维护见 [backend-aliyun-services.md](backend-aliyun-services.md)。无新 API/迁移，OpenAPI 导出无差异；本地配置仍 MOCK/Mailpit。
- 持久化投递领取与保守重试：明确临时拒绝最多四次，发送结果不明或进程中断不自动再次提交；服务商接受后数据库失败/丢失确认也不重复发送。`SENT` 仅表示服务商接受。
- 类型、lint、26 项相关单元及通知/账号 26 项真实 DB 流程通过。新增数据库提交丢确认及过期快照并发用例另单独通过（2 项，6 项未选择）；初版测试 mock 的 PrismaPromise 类型错误已修正。独立复核发现 Nodemailer 把 DATA 后的超时也标为 CONN，已从安全重试范围移除，并针对超时/断连增加断言，最终 SMTP 单测通过；过期处理也改为快照条件更新，避免旧 worker 覆盖新的 SENT 记录，相关数据库用例通过。证据 `server/.local/sms-*`、`smtp-unit-final.log`。没有真实云端或收件人验收。
- 北京测试候选：本机已有 beijing01 SSH 配置；跳转超时，直连关闭。外部三节点 TCP22 可达，但不足以证明 SSH/应用可用；尚未登录、上传或修改远端。此处不阻塞本地开发。支付商户未定，按负责人回复先完成不依赖商户信息的部分。

## 阿里云国际站翻译（2026-11-02）

- 新增 `ALIYUN` 翻译适配，使用官方通用版批量接口、新加坡端点；生产示例首选 ALIYUN，Azure 保留。实际开发配置未切换，未开户/付费/填入密钥。配置、官方国际站价格及前端/运营接法见 [backend-aliyun.md](backend-aliyun.md)。
- 处理长文本分批、响应 ID 对齐、术语和富文本保护、不可重试账户错误；后台任务仍按原人工译文保护及审核流程写入，无接口和数据库变更。
- `pnpm exec tsc --noEmit`、`pnpm lint`、15 项翻译相关单元、`pnpm test:e2e --runTestsByPath test/translation-e2e.spec.ts` 的 16 项真实数据库工作流均通过。`pnpm openapi:export` 通过且产物不变。证据 `.local/aliyun-{lint,translation-e2e,openapi}.log`；云端响应是 fixture，不是实连证据。
- 对凭据发送目标、HTML/术语写入及收费重试边界的独立静态复核未发现可证明问题，复核未调用云端/数据库。安装时官方 SDK 的 Node 10/12 专用编译器安装脚本被包管理器阻止；核对脚本后显式禁用，当前 Node 22+ 不需要它，后续安装成功。仅保留翻译所需依赖。
- 本机更新完成：代码 `94519227b321dccd16984f0ba2257fb45d663eac`，镜像 `xmarching-backend:9451922`，实际 image ID `sha256:dc633e619ee4686e3512885de636061e1ef3397e6f8fba71cccc4067d3d7a6dd`，linux/arm64。Git归档构建，仅替换3000的后端容器；未改.env、数据库结构或前端目录，未push/生产发布。
- 本次本地配置不变，兼容类别A、可直接回退到保留的d0b6f88镜像；未来开启ALIYUN后回退旧版须先恢复其支持的provider配置。切换前队列active/waiting均0，现健康四项ok，实时契约与文件一致（301路径/395操作/647 schema）。FX保持FRANKFURTER，翻译和人机验证保持MOCK。
- 初次构建因zsh变量后的冒号被解释为变量修饰，归档落在仓库根层，构建找不到Dockerfile而失败，未切换服务。核对归档后改用显式变量边界重新导出server子树，最终构建/更新/验收exit0。初次日志保留于 `.local/aliyun-image-build.log`；最终证据为 `aliyun-image-build-final.log`、`aliyun-local-update.log`、`aliyun-runtime.json`。

## 2026-11-02 范围与状态

负责人确认首发“全要”：保留自动翻译、自动汇率、三方登录与在线支付等完整需求，不采用关闭可选服务或人工替代的首发方案。先选择免费日更汇率、Turnstile和Azure F0，随后要求优先阿里云国际站；本轮新增机器翻译ALIYUN适配并作为生产模板首选，Azure保留。没有授权开户、购买、连接新账号或生产发布；现有生产拒绝MOCK校验保持。当前接法/费用/边界见 [backend-aliyun.md](backend-aliyun.md)，以下旧记录保留当时状态。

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
| 汇率 | [Frankfurter](https://frankfurter.dev/)免费、无需API key、自动日更；实测CNY基准覆盖项目另外12币种。负责人已确认日更口径；本轮已完成适配与本地真实入库，见下方记录。 |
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

## 模块：Azure Translator（2026-11-02）

- `TRANSLATE_PROVIDER=AZURE`、`TRANSLATE_API_KEY=<服务端key>`、`TRANSLATE_ENDPOINT=https://api.cognitive.microsofttranslator.com`（省略时采用此默认值）。区域资源还须填写`TRANSLATE_REGION`为Azure资源区域；global资源可以留空。只允许该官方HTTPS端点，不向任意URL转发key。`TRANSLATE_MODEL`不用于此标准翻译适配。
- 采用v3文本翻译，zh-CN/zh-TW映射zh-Hans/zh-Hant，其余现有语言直接使用代码。富文本保留标签/属性，术语仅替换文本节点，并用临时notranslate标签保护；输出结构或术语被上游更改则拒绝写入。纯文本会正确还原实体，不残留HTML包装。
- 每个请求最多50000字符/1000项；按组分批，请求组整体15秒上限，避免外层超时后继续发送。单字段连同包装超过50000字符时任务失败`AZURE_FIELD_TOO_LONG`，需要编辑拆分或缩短，不截断正文。总任务额度仍由现有i18n.config控制。
- 401/403和内容结构错误不会重复重试；429/5xx沿用现有有限重试。后台任务reason可见`AZURE_HTTP_401`（鉴权）、`AZURE_HTTP_403`（额度/权限）、`AZURE_HTTP_429`（频率）、`AZURE_FIELD_TOO_LONG`、`GLOSSARY_CHANGED`。失败保留既有内容，未覆盖人工译文；新增机器译文仍需要人工审核。
- 类型、指定ESLint/Prettier、13项适配/富文本/契约单元和15项真实数据库翻译流程通过。新增用例经过实际队列和写库流程，Azure HTTP响应由fixture提供；随后补充失败reason展示并针对该用例复验。OpenAPI已导出，原翻译接口不变。
- **未验证真实Azure账号调用**：目前没有资源key，不把本地fixture当云端验收。负责人创建Translator资源时选择F0；每月200万字符额度由Azure控制，多目标语言分别计量。项目dailyCharLimit是日额度，不能等同Azure月额度；建议按每月文章量设置日额度并查看Azure实际用量。不要自动升级到收费层。

参考：[Translate协议](https://learn.microsoft.com/en-us/azure/ai-services/translator/text-translation/reference/v3/translate)、[内容保护](https://learn.microsoft.com/en-us/azure/ai-services/translator/text-translation/how-to/prevent-translation)、[请求限制](https://learn.microsoft.com/en-us/azure/ai-services/translator/service-limits)。

## 本地启用准备

- 切换汇率供应商后，自动刷新不再因近期MOCK快照而跳过首次真实获取；之后按日间隔执行。此补充用例及原汇率流程共5项真实DB测试通过。
- e2e启动脚本固定SMS/CAPTCHA/FX/TRANSLATE/VOD为MOCK，与开发.env的真实供应商选择隔离。实际供应商协议通过独立适配测试/明确的实连探针验证，测试不会自动消耗真实短信或翻译额度。
- 全后端lint首次发现测试文件的一处排版差异，格式修正后全量lint通过；类型通过。Azure最终reason回归1项通过（其余14项本次跳过，之前整组15项已通过）。
- 本地更新属于配置切换，需要同步后端代码与FX_PROVIDER；不新增迁移，不改旧订单/报名报价。切回旧镜像前须把FX_PROVIDER还原MOCK并确认调度，不可直接用不识别FRANKFURTER的旧镜像。Turnstile/Azure本地保持MOCK，直至账号和前端准备完毕。

## 本地更新结果（2026-11-02）

- Execute目标仅本机3000。候选`d0b6f8854c21a0e8598aac8a8ec67536aae73fe2`从Git归档构建，未包含工作区前端变更；镜像`xmarching-backend:d0b6f88`，实际容器镜像ID `sha256:e02e086fd4ae6983495add7a2cf3f8e86e12b8662c93218a5ea968380041e862`，revision标签一致。
- 只修改本地.env的`FX_PROVIDER=FRANKFURTER`，无密钥改动、无开户付费、无push或生产发布。旧镜像仍保留。兼容类别C、guarded回退：旧版无法识别新provider配置，回退需还原配置并核对调度；本次无新迁移或历史订单数据改写。
- 真实BullMQ worker完成`fx.refresh`，快照来源FRANKFURTER，参考日期2026-11-02；自动周期86400000ms。数据库配置仍为10分钟，但此日更源实际下限1440分钟，建议运营在后台同步显示值为1440。
- 当前启用币种是CNY+7个外币，实际快照与已启用集合完全一致；全12外币覆盖由独立实连证明。首次运行检查错误地要求启用12个外币而退出1，随后只读核对实际币种配置并修正检查，最终exit0，没有擅自启用额外币种或重复写入汇率。
- 运行健康db/redis/search/storage均ok；公共汇率stale=false；`/site.captcha={provider:'MOCK',siteKey:null}`；实时Swagger paths/components与契约完全一致，301路径、395操作、647 schema。证据：`server/.local/providers-image-build.log`、`providers-local-update.log`、`providers-runtime{,-initial}.json`。
- Claude接续：重生成前端接口类型；按本文件action表接Turnstile组件。负责人准备自己的Turnstile站点和Azure F0资源，密钥仅配置到部署端，不发聊天记录。之后再验收真实挑战和真实翻译。短信、视频、OAuth/在线支付真实渠道、正式环境与全站前端仍有后续工作。

## 接续修正：工作台日更汇率（2026-11-02）

- 修复 dashboard.fx.stale 漏传 FX_PROVIDER、仍使用 MOCK 分钟周期的问题；与公共汇率接口共同按当前供应商判断。没有新接口、表、配置项或历史报价改写。
- 先在真实 HTTP/数据库用例中复现不同结果，再修复。最终汇率 5 项通过，覆盖两小时前的日更快照有效、四天前过期、人工锁定不报过期；工作台 3 项通过。首轮修复后的用例错误地把公共响应字段写成 asOf，按现有契约改回 updatedAt 后只重跑汇率套件，未修改业务契约迁就测试。
- tsc --noEmit、定向 ESLint/Prettier、OpenAPI 导出均通过；契约文件无变化。日志 server/.local/dashboard-fx-{before,after,final}.log。后续本地运行已更新，最终版本与验收见下一节和 backend-checkpoint.md。

## Claude 接续说明与本地整站交付（2026-11-02）

- 已读 Claude 实际会话并对照 Git/源码，负责人再次确认原分工。新增 backend-execution.md，覆盖后台全部业务模块的入口、状态动作、权限、数据边界和最小验收；明确培训/研学为内容加咨询、会员不同于注册账号，避免扩展未确认需求。更新旧交接的历史状态提示，FR-6 前端已由 Claude 的 0ccea98 接入，无需重复开发。
- deploy/frontend.Dockerfile、build-frontends.sh、docker-compose.frontends.yml 和 nginx/admin.conf 完成提交快照构建与同源代理；使用既有基础服务和 3000/3001/3002 端口。官网和后台镜像构建通过，管理员静态容器不接收后端密钥；官网仅额外接收缓存刷新密钥。
- Execute 目标仅本机：后端基于 cb8792a、两个前端基于 2f54476；完整 SHA、实际运行镜像 ID 和回退点记录在 backend-checkpoint.md。后端依赖/锁文件与旧 84d8c0b 一致，因重新下载慢而复用旧 Linux 镜像依赖，从 Git 快照重新生成 Prisma 并编译。没有带入 Claude 在途代码，没有新迁移或本地 .env 改动。
- 初次前端依赖下载超时，保留日志后调整并发和超时；两目标统一 host-gateway 参数后共用依赖缓存，最终构建 exit 0。Vite 大 chunk 为已有前端打包提醒，未为此扩大本轮范围。
- 本地真实 HTTP 最终 6 组检查全部通过：官网中英及后台 HTML/JS、用户会话、后台会话与日更汇率、MinIO 上传确认/读取、临时文章发布/修改/删除通过真实队列刷新官网、两端退出与旧会话拒绝。脚本初次包含账号备注、缺少 SEO 子字段，被 400 正确拒绝；修正验收输入后通过，没有修改产品校验。刷新端点正确密钥 200/错误 401；三容器 healthy，浏览器官网首页和后台登录页正常。
- 检查只留下两张 68 字节 PNG 和一篇已软删除测试文章，自身会话已退出；未改已有用户资料或正式内容。证据位于 server/.local/fullstack-*。这些是本地交付验收，不是所有后台页面或真实云服务均已完成；Claude 下一项为会员页面与后台审核，具体次序以 backend-execution.md 为准。

## 后台日期范围与审计资源查询（2026-11-02）

- 负责人要求继续执行后，核对 Claude 会话和 Git 均无新的前端提交。继续遵守后端分工，检查下一步会员后台接法时发现：同日 from/to 会缩成 UTC 零点，遗漏当天数据；文章、赛事、审计日志有同类写法，审计还按字符串比较带不同时区的时间戳。
- 四处复用已有 businessRange；会员列表/导出共享同一筛选。纯日期按 Asia/Shanghai 整日，精确时间戳按实际时刻且必须含时区，非法/反向范围拒绝。未改金额、会员状态、赛事时区或业务写入逻辑。审计 resourceId 上限一并由 26 修正为已有数据库字段的 64；没有新迁移。
- 先用真实 HTTP/数据库复现日期 7 项失败，以及长资源标识查询 400；修复后最终 8 项全部通过，覆盖四个列表、边界毫秒、单侧范围、精确时间、不同偏移、非法输入、真实 XLSX 和资源标识长度。仅使用 xmarching_test、Redis 15；本次业务测试记录清理，不改开发数据。日志 server/.local/admin-dates-before.log、admin-resource-filter-before.log、admin-filters-final.log。
- 最终 tsc --noEmit、定向 ESLint/Prettier、OpenAPI 导出通过；contracts/CHANGELOG.md 和 backend-execution.md 记录日期选择器接法。字段类型/响应结构不变，契约新增参数说明、resourceId 最大长度，赛事日期参数不再错误地仅声明 date-time。
- 本地 Execute 完成：运行候选 `a53c43d8b6842fb53c21d56bdf0246b97a7a9024`，实际镜像 `sha256:4c9bbffbcfd61755b385d4ca341144e6f09a6c7750dbdc41c352e519c5b51813`，revision 与提交一致。从 Git server 快照构建，已核对依赖/锁文件/迁移与前版 cb8792a 不变，复用其 Linux 依赖后重新生成和编译。A 类兼容改动，保留前版供直接回退；仅重建本机后端容器，无配置或数据格式变化。
- 更新后四项健康检查通过；管理后台 3002 代理上的登录、四种日期筛选/反向拒绝、跨偏移时间戳、64 位审计资源查询、退出后拒绝均通过；在线 OpenAPI paths/components 与导出完全相同（304 路径）。三个应用容器 healthy，前端仍为已验收 2f54476 快照。证据 admin-filters-{build,up,runtime}.log、admin-filters-runtime.json；未 push，未改 Claude 页面。
