# xmarching 后端

赛事八语新闻复用百炼文本协议，单独配置 `CONTENT_PACK_AI_MODE=DASHSCOPE` 和 `COMPANION_API_KEY/BASE_URL/MODEL`；后台 `ai.drafts.news` 控制是否起草。生产默认 OFF（仍生成可人工编辑的内容包），演示种子固定 MOCK。仅发送已公开赛事、成绩/作品/照片标题，不传个人署名或媒体地址；完整八语稿和已知引用校验后只保存 DRAFT，由运营核对发布。不开自动付费重试，真实模型文案质量仍需账号验收。

运营摘要需单独设 `OPS_DIGEST_MODE=LIVE`，生产默认 OFF。邮件沿用 `EMAIL_PROVIDER=SMTP` 的 TLS 配置，收件地址取所选管理员的 email；企微配置 `OPS_DIGEST_WECOM_WEBHOOK`，后台选一位运营负责人（群内成员由负责人管理），避免按人向同一群重复发送。全局开关、发送时间和退订仍生效。企微 `errcode=0` 只代表平台接收，不代表群成员已读；不编造消息 ID。明确拒绝记 FAILED，超时记 UNCERTAIN；两者及进程中断遗留的 SENDING 均不自动重发。人工按摘要记录号查群消息，或按 `<ops-记录号@后台域名>` 查 SMTP 投递日志；供应商无查询接口时不得假称已送达。

P0～P5 后端本地交付。NestJS 12、Prisma 7、MySQL 8、Redis 7、BullMQ 6；TypeScript strict。官网和管理界面由前端实现。功能、使用方式和验证证据见 [全后端交接](../docs/handoff/backend-complete.md)；正式平台联调按商户及应用资料逐项办理。支付宝和微信支付适配见下文，当前默认线下收款。

## 本地运行

需要 Docker Engine / Docker Desktop，以及 Node.js 24.22.1 和 pnpm 11.25.0。Git 基线为 `4726db2`。依赖版本和 pnpm 构建脚本授权已固定；不要升级到 Prisma 8 的候选版。

```sh
cd /Users/code/tingjie/server
pnpm install --frozen-lockfile
pnpm exec prisma generate
node scripts/init-local.cjs
cd /Users/code/tingjie
docker compose --env-file server/.env -f deploy/docker-compose.yml up --build -d
```

Docker Desktop 的命令若尚未进入当前终端 PATH，可先执行 `export PATH="/Applications/Docker.app/Contents/Resources/bin:$PATH"`。

发布镜像编译后只保留生产依赖；Prisma CLI 和 tsx 属于运行依赖，供迁移和首次初始化使用。FFmpeg/ffprobe 使用镜像内系统工具，本机测试用的静态二进制不进入发布镜像。

初始化脚本只在 `.env` 不存在时生成随机开发密钥，权限 0600，不打印密钥。初始管理员用户名在 `ADMIN_BOOTSTRAP_USERNAME`，密码在本机 `.env` 的 `ADMIN_BOOTSTRAP_PASSWORD`；首次登录必须改密。不要提交 `.env`。

服务入口：API `http://localhost:3000/api/v1/health`；Swagger `http://localhost:3000/api/docs`；测试邮箱 `http://localhost:8025`。本地容器端口仅绑定 127.0.0.1，未向公网发布。MySQL 宿主机端口为 3307（容器内部 3306），避免占用本机已有实例。MinIO 仅用于本地开发，从固定的上游安全修复提交构建；首次启动需要下载 Go 工具链和编译，耗时较长。源码和许可证见 `deploy/minio/Dockerfile`，不作为生产部署方案。

宿主机开发：先只启动依赖服务（mysql、redis、meilisearch、minio、mailpit、storage-init），然后在 `server/` 执行 `pnpm db:migrate`、`pnpm db:seed`、`pnpm dev`。完整启动后的容器自动迁移并导入基础种子；演示内容需显式启用。

## 前端联调约定

- 后台前缀 `/api/admin/v1`；管理员登录 `POST /auth/login`，开发人机验证票据为 `dev-pass`。需要提供 `username`、`password`、`captchaTicket`。
- 所有写请求携带 `X-Requested-With: xmarching-admin`（官网为 `xmarching-web`）；Cookie 请求须带允许的 `Origin` 或 `Referer`。Bearer 只免除 Origin 校验。
- Cookie 在本地 HTTP 环境不设 Secure；生产环境必须 Secure。默认不信任代理提供的客户端 IP；部署时通过 TRUST_PROXY 指定实际反向代理 IP/CIDR，不接受 true 或跳数。
- `GET /auth/me` 返回角色、权限、`mustChangePassword`、`totpEnabled`。必须改密时仅 `/auth/me`、`/auth/password`、`/auth/logout` 可访问。
- 管理员创建使用 `{username,password,displayName,email?,phone?,roleIds}`；更新使用 `{displayName?,email?,phone?,status?,roleIds?}`。管理员和角色没有 `version`/`sort` 字段，不能使用内容资源的排序接口。实际请求和响应详见 `contracts/openapi.json`。
- `/api/v1/site` 返回完整 SiteConfig，名称按请求语言解析；`/home` 聚合首页。P1～P3 的账号、会员、内容、赛事、商品、搜索、订单、报名、站内通知、作品、投票及榜单均已提供；P4 三方登录与支付完成本地 MOCK，真实接入待资质与细则。
- 接口响应由各模块 DTO 的 `@ApiProperty` 生成，前端从 `contracts/openapi.json` 生成类型。集成测试逐次检查实际响应的字段、状态和类型符合 OpenAPI。
- 权限每次从数据库读取，修改下一次请求生效；暂不缓存权限，以避免遗漏缓存失效。

## 命令与验证

```sh
pnpm build
pnpm lint
pnpm test
pnpm openapi:export
pnpm test:e2e
```

`test` 是内存中的单元与 HTTP 契约测试；不替代真实数据库验收。`test:e2e` 仅允许本地 `xmarching_test` 或 `xmarching_test_*` 独立数据库、Redis DB 15。MySQL 只执行 `migrate deploy`，每轮生成唯一管理员和角色，不重置数据库；验收记录留在测试库，Redis DB 15 会清空。它检查真实 MySQL、Redis、Meilisearch、MinIO，以及管理员登录/MFA/刷新、即时权限、回收站、种子重复导入、幂等并发、公私存储访问、邮件队列和页面刷新回调。严禁将测试库与业务库混用。

Jest 使用 Node 24 的实验 VM 模块以兼容 NestJS 12 的 ESM 包。`pnpm openapi:export` 不连接数据库、不启动队列，输出 `../contracts/openapi.json`。CI 示例位于 `deploy/ci-backend.example.yml`，尚未安装到 GitHub 工作流。

`pnpm db:migrate` 应用已保存的迁移，不能替代实际数据库运行验证。`pnpm db:seed` 创建 14 种语言、13 个币种、249 个 ISO 国家/地区、7 个角色、23 个默认配置和初始管理员，重复执行保留已有编辑值。数据包中的 XK 非 ISO 正式分配项未导入。

## 官网资料版

`SEED_PUBLIC_CONTENT=true` 在独立库中导入素材总库有依据的资料，包括津宝 2026、刘新波、行进艺术培训基地、联盟简介、官方邮箱、企业微信和四个平台的账号名称。导入会保留后续编辑，刷新内容缓存并发起搜索重建。未审核的协议保留为草稿。资料版与 `SEED_DEMO=true` 互斥，检测到已知演示赛事或已发布的占位协议时会拒绝导入。现有订单、报名和测试账号继续留在原开发库。

从仓库根目录运行本地资料版后端，使用独立的数据库、Redis、搜索和对象存储卷。官网 API 在 3010，公开素材在 9010。本地演示后端仍使用 3000。

```sh
docker compose --env-file server/.env -p xmarching-public-preview \
  -f deploy/docker-compose.yml -f deploy/docker-compose.public-preview.yml up -d --build
```

官网资料版使用 `API_ORIGIN=http://127.0.0.1:3010`、`SITE_ORIGIN=http://127.0.0.1:3011`、`SITE_NOINDEX=true` 和 `SITE_DEMO=false`。例如，在 `apps/web` 运行 `pnpm exec next dev --port 3011` 时传入这四个环境变量。独立构建与演示站各用新的输出目录，并为每个 standalone 构建使用新的运行目录。这样渲染缓存也随数据源隔离。完整操作和验收见 [官网完成度走查](../docs/handoff/public-web-completion-audit.md)。

## 开发演示内容

在项目根目录执行下列命令，将设计稿演示内容导入当前本地开发库：

```sh
docker compose --env-file server/.env -f deploy/docker-compose.yml exec -T \
  -e NODE_ENV=development -e SEED_DEMO=true server pnpm db:seed
```

宿主机可在 `server/` 执行 `NODE_ENV=development SEED_DEMO=true pnpm db:seed`。必须同时显式设置 development/test 和 SEED_DEMO=true，生产环境禁止导入；`.env` 默认保持关闭。重复导入保留后台已编辑的内容、库存、账号状态和当前赛季，不重置演示密码。

包含 2026 已发布/2027 草稿赛季、5 赛事、8 文章、3 基地、8 位领导、10 位专家、6 商品/12 SKU、2 轮播及 3 用户，另有 6 种状态报名、7 种状态订单、3 个虚构队伍、4 个测试视频作品、1 个投票活动和 3 条成绩。历史赛事按真实日期显示已结束，另有首次导入时未来 90 天的 ONLINE 演示赛事。文字、品牌图片与占位联系方式仅供开发，来源和限制见 `prisma/seed/assets/README.md`。

演示登录邮箱为 `approved@demo.example.test`、`pending@demo.example.test`、`minor@demo.example.test`，初始密码均为 `DemoPass1234!`；依次为通过审核的会员、待审会员、带监护人信息的 13 岁账号。种子会上传真实图片、失效缓存并异步重建搜索。素材保留公开用途前缀，如开发 `content_image/demo/v1/`、测试 `content_image/demo/test/v1/`，测试清理不会删除开发素材。

FR-12 日场演示配图已随种子提供（`daytime-*.webp`）。已有轮播、资讯、演示基地和商品只在仍使用该记录自己的原始种子配图时升级；人工换过的图片、真实资料、内容、库存均保留。新文件使用独立地址，不覆盖旧对象。只更新本机现有演示配图、无需重新导入其他种子时，在 `server/` 执行：

```sh
NODE_ENV=development SEED_DEMO=true pnpm exec tsx scripts/demo-daytime.ts --apply
```

该命令只接受本机开发数据库，更新后刷新缓存与搜索。北京验收站的照片由运营更换，不执行此开发命令。

开发演示种子保留津宝 2026 的组别、日程、赛场图集，以及刘新波的肖像和中英文简介。资料来自本项目素材库，整理后的内容在 `prisma/seed/jinbao-2026.json`。重建开发库时执行上面的演示导入命令。未经确认的合作方和会员规模不进入初始展示。

## 搜索与局部验证

`pnpm search:rebuild` 编译并执行全量搜索重建（连接当前 `.env` 指定的数据库和 Meilisearch）。每个启用语言使用 `content_<locale>`，测试环境使用独立的 `test_content_<locale>`。先构建临时索引，再整批交换，最后清理旧索引和已停用语言；失败以非零码退出并告警。后台 `/api/admin/v1/search/rebuild` 返回队列 jobId，每天业务时区 03:00 自动重建。内容、翻译和库存变更会异步同步；首次导入内容后可主动运行此命令。

`pnpm test:e2e --runTestsByPath test/products-e2e.spec.ts` 可仅运行指定集成文件，仍强制独立测试库和 Redis DB 15。全套验收使用不带参数的 `pnpm test:e2e`。已设置固定币种价格的 SKU 参与各币种最低价计算；库存初始为 0，只能通过库存调整接口修改，有库存流水或订单历史的 SKU 应停用而非删除。

## 环境与任务

变量完整列表在 `.env.example`。没有必需配置或非法生产 MOCK 配置时启动失败，只输出变量名称与规则。P0 短信、人机验证、汇率、翻译和点播提供本地 MOCK；邮件实际发到 Mailpit，存储通过 S3 协议访问 MinIO。短信、翻译、汇率和点播生产适配器尚未接入，生产模式拒绝静默使用 MOCK。

`STORAGE_ENDPOINT` 用于服务端访问，`STORAGE_PUBLIC_ENDPOINT` 用于生成浏览器可访问的上传和下载签名，`CDN_BASE_URL` 用于公开文件。P3 默认提供带签名的本地 4 秒测试 HLS，`VOD_MOCK_HLS_URL` 可覆盖示例流。MOCK 不上传/转码选取的源视频。

任务目录登记已实现的 P0～P4 任务，包括通知、前端刷新、汇率、定时发布、搜索、翻译、文件清理、注销、会员到期、订单/报名付款超时、订单完成、播放量批写、视频轮询、投票检测、支付过期/对账、保留清理和告警。通知重试间隔为 1、5、30 分钟，队列中负载加密，发送记录使用脱敏目标；SMTP 属于至少一次投递，服务商成功后而记录提交前发生故障仍可能重复投递。模板、已验证联系方式和语言选择均由 P1 业务层处理。

P0 的管理员、角色、密码、TOTP 有效状态写入与审计在同一 MySQL 事务中；审计只记录变化字段并脱敏。未授权用户不能通过 URL 大小写变体进入后台身份域。MFA 票据绑定密码和 TOTP 配置，发会话前再次核验锁定与账号状态。

## 规格差异与待续工作

[问题清单](../docs/handoff/backend-questions.md) 记录答复和增量调整；P1 已扩宽翻译任务主键并完成文章赛季关联。P3 空组别已完成第9个增量迁移，P4支付使用第10个迁移；真实生产服务商仍待账号和适配。当前是本地开发服务，不包含生产发布或远程推送。

## 使用与维护入口

- [全后端交接](../docs/handoff/backend-complete.md)：功能清单、运营使用顺序、前端分工和上线前缺口。
- [部署维护手册](../deploy/OPERATIONS.md)：生产Compose/Nginx模板、发布与回滚、每日备份、隔离恢复、日志告警、搜索、汇率和加密密钥轮换。
- `pnpm keys:reencrypt`只读检查密文；显式加`--apply`才用当前活动密钥分批更新。必须先部署包含新旧密钥的配置，不得提前删除旧密钥。
- 轮换覆盖会员证件、管理员 TOTP、通知载荷、第三方身份令牌及培训报名 `participants[].idCipher`。报名统计按含密文的报名行计数，同一行可以混用多个密钥版本；缺失／空证件不计数。损坏密文立即报错，报名数组用 MySQL 原生 JSON 相等比较防止覆盖并发重排或增补。若 `updated < outdated`，保留旧密钥并重新只读核对，不能据此退役旧密钥。预演与应用都不输出明文。

本机阶段 0 的海报、学堂网关及只读数据盘点脚本、运行方法与证据见 [阶段 0 后端报告](../docs/handoff/backend-phase0-report.md)。这些探针不注册正式业务接口、不建社区表。
- 生产模板为`.env.production.example`，不含真实凭据；未完成真实供应商适配前，生产模式会拒绝启动。

## 支付宝和微信支付

未配置商户时使用线下收款。在后台「站点设置 → 功能开关」可以查看渠道、主体和结算币种的待配置状态。生产密钥只由部署端读取，各字段见 [.env.example](.env.example)。应用私钥和平台验签公钥可由密钥管理系统注入 PEM 文本，保留换行或使用字面量 \n。开发和生产分别使用各自的域名、数据库与密钥。

| 渠道 | 商户配置 | 开放条件 |
|---|---|---|
| 支付宝 | `ALIPAY_ENV` 选 `SANDBOX` 或 `LIVE`，配置应用 ID、收款方 seller ID、应用 RSA 私钥、支付宝 RSA 公钥。此适配使用普通公钥 RSA2 模式 | `ALIPAY_METHODS` 填已签约的 `PC,WAP` 子集，`ALIPAY_BUSINESSES` 填允许该商户收款的 `ORDER,REGISTRATION` 子集。支付宝沙箱使用独立的 `*_sandbox` 或 `*_test` 数据库 |
| 微信支付 | 直连商户 API v3 微信支付公钥模式，配置绑定的 AppID、商户号、商户证书序列号、商户私钥、微信支付公钥 ID、公钥和 API v3 密钥 | `WX_PAY_METHODS` 填实际开通的 `NATIVE,H5,JSAPI` 子集，`WX_PAY_BUSINESSES` 按相同业务类型配置。JSAPI 需要同 AppID 的公众号网页授权和已验证登录会话 |
| 渠道展示 | 两个前缀下的 `PAYEE_NAME`、`SETTLEMENT_CURRENCY` 仅呈现经确认的商户签约信息，空值显示待确认 | 程序使用人民币作为直连商户实收币种，显示页选用的其他币种仍保留原报价。商家结算币种由合同确定 |

允许新付款还需要部署环境选 `PAYMENT_MODE=GATEWAY`、设置公网 HTTPS 的 `APP_BASE_URL`、打开站点 `features.onlinePayment`。商城另须设置 `order.config.mode=ONLINE_PAYMENT`。商户只获准收取其中一类费用时只配置对应业务。证书模式的支付宝、微信服务商/分账模式需要各自的适配与签约。

- 支付宝异步通知使用 `/api/v1/payments/notify/alipay`，微信支付与退款通知使用 `/api/v1/payments/notify/wechat`。回跳只查询状态。收到正确签名后核对应用、商户、商户单号和金额；微信另验证平台公钥 ID、时间戳并解密通知。
- 订单与报名使用现有支付单号。超时、取消或其他已处理业务收到真实成功回执时，财务在支付流水里查看迟到款并按原流水退款。微信关单或支付宝收银台关闭未获确认时继续保留该笔尝试，直至原支付期限及关闭确认条件满足。
- 「营收统计 → 支付对账」使用支付宝交易明细或微信 v3 交易账单。每天上海时间 11:15 核对前一日，运营也可手工指定日期。缺少账单或不能识别明细时报告账单不可用；金额或交易号不匹配的流水列入差异。微信退款异常可在商户平台处理后重新查单；网关已确认关闭的退款可在原流水下明确重试。
- 暂停新收款用站点功能开关或移除相应业务类型。保留原商户凭据以完成在途通知、退款和历史账单核对。模拟支付仅可在隔离的开发或测试环境显式使用 `MOCK`，不能与网关凭据混用。
- 本机验收使用临时生成的签名密钥、加密通知和隔离数据库，没有连接真实商户或发生资金流动。平台签约、正式域名、微信真机、真实账单及实收退款均须由商户提供资料后验收。[支付宝官方 SDK](https://github.com/alipay/alipay-sdk-nodejs-all) · [微信支付 Native 接入](https://pay.wechatpay.cn/doc/v3/merchant/4012791891) · [微信支付 JSAPI 接入](https://pay.wechatpay.cn/doc/v3/merchant/4012791870) · [微信退款](https://pay.wechatpay.cn/doc/v3/merchant/4013071031)
