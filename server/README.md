# XMarching 服务端

[工作助手](../docs/staff-assistance.md)及[云盘试用](../docs/project-drive.md#验收站试用)分别通过 `ASSISTANCE_ENABLED`、`DRIVE_TRIAL_IDS` 配置，默认关闭。两项均复用现有身份检查。

交付方维护 NestJS API、Prisma 数据模型、异步任务和第三方服务。官网与学堂共用用户身份，管理后台使用独立身份和权限。甲方内容人员通过后台编写、预览和发布日常内容，日常操作无需接触服务器、数据库或密钥。

[项目说明](../docs/README.md) · [本机联调](../deploy/LOCAL-FULLSTACK.md) · [接口契约](../contracts/CHANGELOG.md) · [部署维护](../deploy/OPERATIONS.md) · [发布检查](../docs/release.md)

## 文创支付

[收款与运费设置](../docs/current.md#文创收款和运费)由后台管理。[接口升级](../contracts/CHANGELOG.md#文创付款和运费)前先执行数据库迁移。正式通道使用 `PAYMENT_MODE=GATEWAY`，按商户实际开通的能力配置 `WX_PAY_METHODS`、`ALIPAY_METHODS`，相应 `*_BUSINESSES` 需包含 `ORDER`。商户密钥留在服务端。上线按[发布检查](../docs/release.md)核验 HTTPS 通知、支付、查单、原路退款和对账。

## 本机启动

以下命令从仓库根目录执行。使用 Node.js 24、pnpm 11.25.0、Docker Compose v2。服务端与前端工作区各有锁文件。首次准备服务端时执行以下命令。

```sh
pnpm --dir server install --frozen-lockfile
pnpm --dir server exec prisma generate
node server/scripts/init-local.cjs
```

[初始化脚本](scripts/init-local.cjs)从[开发模板](.env.example)生成本机随机密钥。已有 `server/.env` 时跳过最后一步，保留与数据卷配套的凭据。不要提交环境文件。选择以下一种运行方式，同一环境只运行一套 API 和任务进程。

**容器运行**。本机 Compose 启动依赖、初始化对象存储，自动执行迁移和基础种子，再启动 API。

```sh
docker compose --env-file server/.env -f deploy/docker-compose.yml up -d --build
docker compose --env-file server/.env -f deploy/docker-compose.yml ps -a
```

**源码调试**。如容器版 API 在运行，先停止对应项目的 `server` 服务。启动依赖后，等待 MySQL、Redis 健康和 `storage-init` 正常退出，再在宿主机启动后端。

```sh
docker compose --env-file server/.env -f deploy/docker-compose.yml up -d --build mysql redis meilisearch minio mailpit storage-init
docker compose --env-file server/.env -f deploy/docker-compose.yml ps -a
pnpm --dir server db:migrate
pnpm --dir server db:seed
pnpm --dir server dev
```

访问 [健康检查](http://localhost:3000/api/v1/health)、[本机接口文档](http://localhost:3000/api/docs/)和 [Mailpit](http://localhost:8025)。MySQL 宿主端口为 3307，容器内为 3306。服务端通过 `STORAGE_ENDPOINT` 访问存储，浏览器使用 `STORAGE_PUBLIC_ENDPOINT` 和 `CDN_BASE_URL`，后两者要能从浏览器访问。

首次安装从受限配置取 `ADMIN_BOOTSTRAP_USERNAME` 和 `ADMIN_BOOTSTRAP_PASSWORD`。管理员按提示改密，启用双因素验证，为内容人员另建按职责授权的账号。缺少已发布协议时，注册流程会受限。

## 代码与数据

- `WEBSITE_DESIGN_ENABLED` 默认关闭。开启后将三个受限位置 `design.palette`、`design.corners`、`design.homeOrder` 加入官网图文目录。沿用现有 `setting:write`、语言、版本、历史、审计及发布流程，文本值只接受[对应位置的选项](src/domain/site/website-catalog.ts)。关闭时保留库中记录。桌面协作清单不增加服务器接口、令牌或角色。
- 新闻正文、批量改稿与助手统一调用[改稿服务](src/domain/content/news-revisions.ts)。服务端 `NEWS_AGENT_ENABLED` 默认 `false`。获准站点开启后只接受预登记的 `xmarching-news-desktop` 公开客户端。网站登录用于本人确认，桌面端通过回环地址、一次性授权码与 PKCE S256 换取限时访问。客户端标识用于限制协议和回调范围，识别码须由本人核对。操作流程和命令见[新闻助手](../.agents/skills/xmarching-news/SKILL.md)。授权码 90 秒有效，授权与预览各 30 分钟，无刷新令牌。标准协议入口独立于网站 OpenAPI，参考[实现](src/api/news-mcp.ts)。
- [文章同步](src/domain/content/article-dispatch.ts)按文章和版本登记，领取保留两分钟，每分钟最多补交 12 条。连续五次未入队进入运营待办。按原版本补交时从数据库重查可见状态，已入队的工作按现有队列策略重试。[赛期清单](src/domain/registrations/checklist-tasks.ts)与审批分开提交，既有超时任务每十分钟检查最多十条中断记录。失败或版本变化由原报名详情确认补办。
- 账号注销由原事务依次调用教学、成绩问询、身份、文件模块。保留原先清理范围和存储失败重试。教师列表批量读取任职团队、学校和学习营，单条读写仍复核当时的资格。知识卡和引用入口复用[公开条件](src/domain/ecosystem/knowledge-eligibility.ts)。

| 入口 | 维护范围 |
|---|---|
| [API](src/api) 与 [公共处理](src/common) | 路由、鉴权、上传下载、校验、错误与响应格式 |
| [业务模块](src/domain) | 账号与组织、内容、学堂、赛事、作品、交易和运营规则 |
| [基础设施](src/infra) 与 [配置检查](src/config/env.ts) | 数据库、缓存、文件、媒体、邮件和外部通道 |
| [后台任务](src/jobs) | 通知、定时发布、索引、媒体处理、清理、对账与告警。与 API 同进程运行 |
| [模型](prisma/schema.prisma)、[迁移](prisma/migrations)和[种子](prisma/seed) | MySQL 保存业务与审计记录。Redis 保存任务、短期票据及缓存。Meilisearch 索引可重建 |

集成测试在迁移后、初始化测试数据前运行 `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code`。模型与已部署结构不一致时先核查历史 SQL、实际列和读写方。[兼容性测试](test/schema-compatibility-e2e.spec.ts)覆盖 `marketing_visits` 和 `marketing_signals` 的来源外键、`notification_templates` 的通知渠道顺序以及 `status_logs.entity_id` 的 26 位编号。这四张表沿用原结构。迁移 `20270102031000_work_drive` 只新增三张云盘表并在支付业务枚举末尾增加 `DRIVE_ORDER`。

`db:migrate` 执行已保存的迁移。结构变更新增迁移，并验证空库安装、已有数据升级和兼容回退。基础种子只用于本机或新环境初始化。开发样本另设 `SEED_DEMO=true`，资料预览使用 `SEED_PUBLIC_CONTENT=true`，两者互斥。[本机展示库](../deploy/beijing-acceptance/README.md#本机展示库)另行隔离。

本机模拟服务用于验证业务流程。Mailpit 收取测试邮件，MinIO 保存本机文件。生产模式按[生产模板](.env.production.example)配置真实基础服务，禁用开发验证码、Swagger 和模拟提供方。支付、即时通信、直播音视频和伴学等能力还要检查各自的开关、资格与通道。启用条件和故障处理见[运维手册](../deploy/OPERATIONS.md)。

**后台任务资源。** `JOB_CONCURRENCY` 控制每个 API 进程同时执行的队列任务数，默认 2，允许 1 至 4。在共用设备或小规格演示环境中可设为 1。多个 API 实例共享队列，总并发上限为各实例配置之和。调整时同时看接口响应、队列最老等待时长和通知延迟。任务锁有效期为 120 秒，每 30 秒尝试续期。工作进程停止后，锁失效再由队列检查和恢复，日志中的 `Job stalled` 可用于定位。

**直播并发。** [入场和出勤](src/domain/ecosystem/live.ts)在每个 API 进程内共用[先到先处理的队列](src/domain/ecosystem/live-participants.ts)。同时最多执行 6 项，另外最多等待 250 项，等待上限 25 秒。等待期间不占用事务连接。队列满或等待超时按 `RATE_LIMITED` 响应，客户端可稍后重试。队列只控制单进程数据库负载，不能用于统计或预留课堂名额。入场后端仍按当前账号、权限、课堂状态和数据库记录处理。生产容量需按实例数、连接池、入场峰值、签到频率和音视频供应商限制单独验证。

## 修改后的验证

在仓库根目录对上次实际发布的提交执行 `node scripts/check-compatible-api.mjs <提交或标签>`，检查已有路径、字段、必填项、参数、状态码、枚举、可空性和契约中声明的安全要求。角色授权与业务语义另用真实入口复验。`pnpm check:boundaries` 检查试点文件对受控模型的直接写入，手工复核原生 SQL、嵌套写和间接调用。

```sh
pnpm --dir server lint
pnpm --dir server build
pnpm --dir server test
```

构建会重新生成 Prisma 客户端。接口变化还要[导出契约与前端类型](../contracts/CHANGELOG.md)。可用 `pnpm --dir server search:rebuild` 对当前配置的数据库重建搜索，操作前核对目标索引。

**集成测试会写库、执行迁移和基础种子，并可能清空 Redis 15 号库。** 先检查 `TEST_DATABASE_URL` 指向专用的 `xmarching_test` 或 `xmarching_test_` 加小写字母数字后缀的数据库，`TEST_REDIS_URL` 使用专用 Redis 的 15 号库。检查搜索、对象存储和邮箱均为本机测试资源，避免与展示或正式环境共用。按需要选定测试文件或全套运行。

```sh
pnpm --dir server test:e2e --runTestsByPath test/schedule-changes-e2e.spec.ts test/results-e2e.spec.ts
pnpm --dir server test:e2e
```

[测试入口](scripts/e2e.cjs)限制目标地址和库名。同一测试库与 Redis 区只跑一组集成进程。[目录用例](test/catalog-e2e.spec.ts)验证专家地理聚合和找不到场景客服时的回退，请用全新专用测试库执行，预存专家或 SHOP 客服会改变结果。[文件用例](test/files-e2e.spec.ts)需验证未签名拒绝、链接过期和有条件复制，使用本机 MinIO 及分离的公私桶。

模拟回调、单测与健康检查各自记录，真实短信、支付、播放及真机验收按[发布检查](../docs/release.md)独立执行。
