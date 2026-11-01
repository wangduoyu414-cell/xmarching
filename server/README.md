# xmarching 后端

P0 工程与基础模块。NestJS 12、Prisma 7、MySQL 8、Redis 7、BullMQ 6；TypeScript strict。官网和管理界面由前端实现。详细状态与实际验证证据见 [P0 交接单](../docs/handoff/backend-P0.md)，本文件不表示所有期次已完成。

## 本地运行

需要 Docker Engine / Docker Desktop，以及 Node.js 24.22.1 和 pnpm 11.25.0。仓库尚未初始化 Git。依赖版本和 pnpm 构建脚本授权已固定；不要升级到 Prisma 8 的候选版。

```sh
cd /Users/code/tingjie/server
pnpm install --frozen-lockfile
pnpm exec prisma generate
node scripts/init-local.cjs
cd /Users/code/tingjie
docker compose --env-file server/.env -f deploy/docker-compose.yml up --build -d
```

Docker Desktop 的命令若尚未进入当前终端 PATH，可先执行 `export PATH="/Applications/Docker.app/Contents/Resources/bin:$PATH"`。

初始化脚本只在 `.env` 不存在时生成随机开发密钥，权限 0600，不打印密钥。初始管理员用户名在 `ADMIN_BOOTSTRAP_USERNAME`，密码在本机 `.env` 的 `ADMIN_BOOTSTRAP_PASSWORD`；首次登录必须改密。不要提交 `.env`。

服务入口：API `http://localhost:3000/api/v1/health`；Swagger `http://localhost:3000/api/docs`；测试邮箱 `http://localhost:8025`。本地容器端口仅绑定 127.0.0.1，未向公网发布。MySQL 宿主机端口为 3307（容器内部 3306），避免占用本机已有实例。MinIO 仅用于本地开发，从固定的上游安全修复提交构建；首次启动需要下载 Go 工具链和编译，耗时较长。源码和许可证见 `deploy/minio/Dockerfile`，不作为生产部署方案。

宿主机开发：先只启动依赖服务（mysql、redis、meilisearch、minio、mailpit、storage-init），然后在 `server/` 执行 `pnpm db:migrate`、`pnpm db:seed`、`pnpm dev`。完整启动后的容器已自动迁移并导入 P0 种子，不需要再手动导入。

## 前端联调约定

- 后台前缀 `/api/admin/v1`；管理员登录 `POST /auth/login`，开发人机验证票据为 `dev-pass`。需要提供 `username`、`password`、`captchaTicket`。
- 所有写请求携带 `X-Requested-With: xmarching-admin`（官网为 `xmarching-web`）；Cookie 请求须带允许的 `Origin` 或 `Referer`。Bearer 只免除 Origin 校验。
- Cookie 在本地 HTTP 环境不设 Secure；生产环境必须 Secure。默认不信任代理提供的客户端 IP，P5 配置实际反向代理时再设置可信代理范围。
- `GET /auth/me` 返回角色、权限、`mustChangePassword`、`totpEnabled`。必须改密时仅 `/auth/me`、`/auth/password`、`/auth/logout` 可访问。
- 管理员创建使用 `{username,password,displayName,email?,phone?,roleIds}`；更新使用 `{displayName?,email?,phone?,status?,roleIds?}`。管理员和角色没有 `version`/`sort` 字段，不能使用内容资源的排序接口。实际请求和响应详见 `contracts/openapi.json`。
- P0 `/api/v1/site` 仅包含 `name/defaultLocale/locales/currencies/features/shop`。内容详情、账号注册、会员、商品等在 P1；不能依据功能开关认为这些接口已经实现。
- 用户 JWT 与会话骨架、刷新/退出已经提供，用户注册登录接口尚属 P1。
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

`pnpm search:rebuild` 编译并执行全量搜索重建（连接当前 `.env` 指定的数据库和 Meilisearch）。每个启用语言使用 `content_<locale>`，测试环境使用独立的 `test_content_<locale>`。先构建临时索引，再整批交换，最后清理旧索引和已停用语言；失败以非零码退出并告警。后台 `/api/admin/v1/search/rebuild` 返回队列 jobId，每天业务时区 03:00 自动重建。内容、翻译和库存变更会异步同步；首次导入内容后可主动运行此命令。

`pnpm test:e2e --runTestsByPath test/products-e2e.spec.ts` 可仅运行指定集成文件，仍强制独立测试库和 Redis DB 15。全套验收使用不带参数的 `pnpm test:e2e`。已设置固定币种价格的 SKU 参与各币种最低价计算；库存初始为 0，只能通过库存调整接口修改，有库存流水或订单历史的 SKU 应停用而非删除。

## 环境与任务

变量完整列表在 `.env.example`。没有必需配置或非法生产 MOCK 配置时启动失败，只输出变量名称与规则。P0 短信、人机验证、汇率、翻译和点播提供本地 MOCK；邮件实际发到 Mailpit，存储通过 S3 协议访问 MinIO。短信、翻译、汇率和点播生产适配器尚未接入，生产模式拒绝静默使用 MOCK。

`STORAGE_ENDPOINT` 用于服务端访问，`STORAGE_PUBLIC_ENDPOINT` 用于生成浏览器可访问的上传和下载签名，`CDN_BASE_URL` 用于公开文件。需要本地 HLS 样例时显式配置 `VOD_MOCK_HLS_URL`；P3 前不声称完成点播上传和播放流程。

任务目录登记全部后续任务；当前只激活 `notify.deliver`、`revalidate.web`。后续任务未开启调度，也不空跑返回成功。通知重试间隔为 1、5、30 分钟，队列中通知负载加密，发送记录使用脱敏目标；SMTP 属于至少一次投递，服务商成功后而记录提交前发生故障仍可能重复投递。P1 业务层负责通知模板、验证联系人、语言选择。

P0 的管理员、角色、密码、TOTP 有效状态写入与审计在同一 MySQL 事务中；审计只记录变化字段并脱敏。未授权用户不能通过 URL 大小写变体进入后台身份域。MFA 票据绑定密码和 TOTP 配置，发会话前再次核验锁定与账号状态。

## 规格差异与待续工作

[问题清单](../docs/handoff/backend-questions.md) 记录未定字段、待明确的生产供应商、P1 翻译主键长度、P3 空组别唯一性等。P0 尚未完成的验收与代码边界只以 [交接单](../docs/handoff/backend-P0.md) 为准。未提交、推送、创建 PR 或部署。
