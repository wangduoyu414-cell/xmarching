# xmarching 官网与管理后台

xmarching 国际行进艺术联盟的官方网站（8 种语言，PC 与手机自适应）、管理后台和后端服务。

| 目录 | 内容 | 负责 |
|---|---|---|
| `docs/` | 项目规划、协作文档、后端执行计划；`docs/handoff/` 是双方的交接单和问题清单 | Claude |
| `contracts/` | `openapi.json`（后端导出的接口契约）、`CHANGELOG.md`（规格变更记录） | 后端导出 / Claude 记录 |
| `apps/web/` | 官网：Next.js 16 + next-intl + Tailwind CSS 4 | Claude |
| `apps/admin/` | 管理后台：React 19 + Vite + Ant Design ProComponents | Claude |
| `packages/api-types/` | 从 `contracts/openapi.json` 生成的接口类型和请求封装 | Claude |
| `server/`、`deploy/` | 后端：NestJS + Prisma + MySQL + Redis + Meilisearch，本地 Docker 环境 | GPT |

## 本地运行

需要 Node.js 22.12 以上、pnpm 11（`npm install -g pnpm@11`）和 Docker Desktop。跑门禁（`node scripts/gate.mjs`）要用 Node.js 24.9 以上，原因见 [docs/handoff/agent-plan/README.md](docs/handoff/agent-plan/README.md) §4.1。

1. **启动后端和依赖服务**：按 [server/README.md](server/README.md) 操作。启动后接口在 http://localhost:3000，接口文档在 http://localhost:3000/api/docs ，测试邮箱在 http://localhost:8025 。
2. **安装前端依赖**（在项目根目录）：

   ```bash
   pnpm install
   ```

3. **启动管理后台**（http://localhost:3002）：

   ```bash
   pnpm dev:admin
   ```

4. **启动官网**（http://localhost:3001，会自动跳到 `/zh-cn`）：

   ```bash
   pnpm dev:web
   ```

两个前端都把 `/api` 转发给 http://localhost:3000，浏览器看到的是同源请求，与生产环境的 Nginx 转发一致。环境变量见 `apps/web/.env.example`、`apps/admin/.env.example`。

本地管理员账号见 `.local/dev-credentials.md`（不进 Git）。

资料版官网使用独立数据与本地地址 [127.0.0.1:3011](http://127.0.0.1:3011/zh-cn)。[3001 演示站](http://localhost:3001/zh-cn) 连接开发库，可继续使用既有测试账号。开发库含演示内容时以 `SITE_DEMO=true` 运行官网。启动方法、已核实的页面和待补资料见[官网完成度走查](docs/handoff/public-web-completion-audit.md)。

## 检查

```bash
pnpm lint
```

```bash
pnpm typecheck
```

```bash
pnpm test
```

后端契约更新后，重新生成前端类型：

```bash
pnpm api:types
```

## Git 约定

- 日常提交在 `dev` 分支；每期验收后合并到 `main`。
- 两边在同一个目录工作，提交时只 `git add` 自己负责的目录，不用 `git add -A`。
- 不提交 `.env`、`.env.local`、`.local/`。
