# XMarching

XMarching 把行进艺术赛季、乐团档案和日常训练连在一起。访客通过八语官网发现活动和课程，学生、家长和老师在中文学堂完成入团与练习，运营团队使用独立后台。

**当前交付为本地验收版。** 从[工作流验收](docs/handoff/workflows-2026-12-11.md)查看官网、作业、排练、赛程和成绩修订，从[前一轮交付](docs/handoff/local-acceptance-2026-12-11.md)查基础回归，从[设计与体验计划](docs/14-设计与体验推进计划.md)看下一轮原型、试教和验收。正式开放前逐项核对[外部验收清单](docs/handoff/release-checklist.md)。

| 工作区 | 入口 | 用途 |
|---|---|---|
| [官网](apps/web/) | [3001](http://localhost:3001/zh-cn) | Next.js、八语内容、账号、活动与交易 |
| [学堂](apps/learn/) | [3081/learn](http://localhost:3081/learn) | Next.js、入团、课程、作业、社区与创作 |
| [后台](apps/admin/) | [3002](http://localhost:3002) | React、Vite、Ant Design，独立账号与角色授权 |
| [服务端](server/) | [3000/api/docs](http://localhost:3000/api/docs) | NestJS、Prisma、MySQL、Redis、搜索、对象存储和异步作业 |
| [共享包](packages/) | [接口规格](contracts/CHANGELOG.md) | API 类型、社区组件、图片编辑器、3D 时间轴 |
| [文档](docs/README.md) | [任务表](docs/handoff/agent-plan/README.md#7-卡片索引) | 设计依据、交接、当前任务和历史资料 |

## 本地启动

建议使用 Node.js 24 LTS 和仓库固定的 pnpm 11。根目录与 `server/` 分别有锁文件。以下命令从仓库根目录运行。

```sh
pnpm install --frozen-lockfile
pnpm --dir server install --frozen-lockfile
pnpm --dir server exec prisma generate
```

1. 按[服务端说明](server/README.md)初始化本机环境和依赖。已由 Compose 启动 API 时无需再启动宿主机 API。宿主机方式先运行 `pnpm --dir server db:migrate` 和 `pnpm --dir server db:seed`，再运行 `pnpm --dir server dev`。
2. 分别在三个终端运行 `pnpm dev:web`、`pnpm dev:learn`、`pnpm dev:admin`。浏览器使用同一主机名，避免混用 localhost 和 127.0.0.1 导致登录态不一致。
3. 官网和学堂的 `API_ORIGIN`、后台的 `API_PROXY_TARGET` 默认指向本机 3000。学堂的 `SITE_ORIGIN` 指向官网。正式环境由网关统一转发 `/learn`、`/api` 和官网路径。

开发种子、来源资料、客户展示和自动测试分别使用独立库。展示库的准备和检查见[本机展示库](deploy/beijing-acceptance/README.md#本机展示库)。演示账号和测试素材只用于本机。保留管理员首次登录改密，使用独立随机密码，不在浏览器脚本或仓库中记录明文。

## 改动与验证

- API 先改服务端 DTO 和实现。运行 `pnpm --dir server openapi:export`、`pnpm api:types`，同步[变更记录](contracts/CHANGELOG.md)。生成物随功能一起交付。
- `node scripts/gate.mjs` 检查类型、格式、静态规则和测试。涉及接口再加 `--contract`，涉及数据库可加 `--e2e=cloud-band` 等过滤条件。完整接口测试用 `pnpm --dir server test:e2e`，需要专用测试库和 Redis 15。
- `node --test deploy/beijing-acceptance/checks.test.mjs` 检查数据准入逻辑。三个前端分别运行 `pnpm --filter @xmarching/web build`、`pnpm --filter @xmarching/learn build`、`pnpm --filter @xmarching/admin build`。构建官网时需可访问的 API。
- 日常开发在 `dev`，验收后合并到 `main`。只暂存本次负责的文件，不提交 `.env`、`.local/`、测试数据、证件、手机号或访问凭证。
