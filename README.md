# XMarching

XMarching 把行进艺术赛季、乐团档案和日常训练连在一起。访客通过八语官网发现活动和课程，学生、家长和老师在中文学堂完成入团与练习，运营团队使用独立后台。

[工作助手](docs/staff-assistance.md)按岗位整理日常工作，支持新闻与赛事改稿、批量新建草稿、教师评语及多业务复核。[个人作品云盘](docs/project-drive.md)按账号隔离工程文件。

在 Codex 打开项目后可用 `$xmarching-ops` 调用[运维技能](.agents/skills/xmarching-ops/SKILL.md)。交付源码时保留隐藏目录 `.agents/`。[香港验收站](.agents/skills/xmarching-ops/references/hk-preview.md)、[服务器登录与部署](.agents/skills/xmarching-ops/references/access-release.md)和[域名解析与备案切换](.agents/skills/xmarching-ops/references/aliyun.md)也可单独阅读。

**当前为本地验收版。** [前后台按钮对照](docs/button-map.md) · [现有功能与权限](docs/current.md) · [功能清单](docs/catalog.md) · [本轮实现与复验](docs/tasks.md) · [分批联测](docs/plan.md) · [对外验收](docs/release.md)

**[作品云盘](docs/project-drive.md)。** 官网和学堂的「我的」共用个人工程文件。后台「会员等级」配置容量和扩容包，「订单管理」查扩容流水。首次部署默认关闭上传与销售。

**从任务找入口。** 后台手机点「找功能」，电脑按 Ctrl 或 ⌘ 加 K。搜索「改稿回执」「补办清单」或「对账」，按权限进入对应栏目。原栏目和新名称见[按钮对照](docs/button-map.md)。

**新闻与备课。** 在「日常内容编辑 → 文章」预览批量替换、保存改稿并查询回执。指定工作电脑可用 [xmarching-news](.agents/skills/xmarching-news/SKILL.md) 发起授权。网站保留正式发布操作。老师在学堂新作业页整理备课稿、预览、回填及撤销。具体使用见[操作说明](docs/current.md#本机-agent-与工作人员分工)。

**可选的站内协作。** 开启[本机工作区](.agents/skills/xmarching-workspace/SKILL.md)后，管理员可在「官网图文」选择多个位置，老师可在「布置作业」选择当前练习。Agent 通过本机 MCP 或清单文件交回建议，按项复核后保存草稿或回填。另可为有站点设置权限的管理员启用「网站设计」，独立调整当前语言的主色、圆角和首页栏目顺序。三个开关默认关闭。见[使用与授权范围](docs/current.md#本机-agent-与工作人员分工)。

**本机批量处理。** 工作人员从运营台把选中的待办写入本机专用文件夹或手动导出，用 [xmarching-inbox](.agents/skills/xmarching-inbox/SKILL.md) 生成勾选建议，回到原页查看自动读取的结果或手动载入，复核后应用。老师和素材人员用 [xmarching-media](.agents/skills/xmarching-media/SKILL.md) 检查并另存适合上传的演出、课件和作业视频。网站保留登录、授权、提交与回执。[隔离演练数据和复验](deploy/beijing-acceptance/README.md#local-scenarios)。

**课件与数据读取。** 教师从[布置作业与点评](docs/current.md)开始，上传前核对名单与素材用途。后台课程工坊按需加载课时视频，学堂在开始练习后连接视频。赛事和资讯列表按页读取封面、类别、价格与报名人数，社区列表按当前访问人的权限汇总回答。装备库按页批量读取图片、模型和公开机构，排行先按全部匹配结果排序。小规格设备可按[服务端说明](server/README.md)限制每个进程的后台任务并发数。

交付方负责开发、运维与技术支持。甲方可在授权范围内自行编辑和发布日常内容。后台「[日常内容编辑](docs/button-map.md#daily)」按待我处理、官网页面、稿件与资料、联系与扫码分组。首版范围按入口分别验收，外部通道、授权素材、真机和生产部署均需另行验证。

| 工作区 | 入口 | 用途 |
|---|---|---|
| [官网](apps/web/) | [3001](http://localhost:3001/zh-cn) | Next.js、八语内容、账号、活动与交易 |
| [学堂](apps/learn/) | [3001/learn](http://localhost:3001/learn) | Next.js、入团、课程、作业、社区与创作 |
| [后台](apps/admin/) | [3002](http://localhost:3002) | React、Vite、Ant Design，独立账号与角色授权 |
| [服务端](server/) | [3000/api/docs](http://localhost:3000/api/docs) | NestJS、Prisma、MySQL、Redis、搜索、对象存储和异步作业 |
| [共享包](packages/) | [接口规格](contracts/CHANGELOG.md) | API 类型、社区组件、图片编辑器、3D 时间轴 |
| [文档](docs/README.md) | [模块边界](docs/current.md#boundaries) | 业务归属、开发落点、验证和运维 |

## 本地启动

建议使用 Node.js 24 LTS 和仓库固定的 pnpm 11。根目录与 `server/` 分别有锁文件。以下命令从仓库根目录运行。

```sh
pnpm install --frozen-lockfile
pnpm --dir server install --frozen-lockfile
pnpm --dir server exec prisma generate
```

1. 按[服务端说明](server/README.md)初始化本机环境和依赖。已由 Compose 启动 API 时无需再启动宿主机 API。宿主机方式先运行 `pnpm --dir server db:migrate` 和 `pnpm --dir server db:seed`，再运行 `pnpm --dir server dev`。
2. 分别在三个终端运行 `pnpm dev:web`、`pnpm dev:learn`、`pnpm dev:admin`。浏览器使用同一主机名，避免混用 localhost 和 127.0.0.1 导致登录态不一致。
3. 官网和学堂的 `API_ORIGIN`、后台的 `API_PROXY_TARGET` 默认指向本机 3000。学堂的 `SITE_ORIGIN` 指向官网。浏览器从官网同源 `/learn` 进入学堂，3081 仅用于排查渲染，直接使用该端口发起登录态写请求可能被拒。正式环境由网关统一转发 `/learn`、`/api` 和官网路径。

开发种子、来源资料、客户展示和自动测试分别使用独立库。展示库的准备和检查见[本机展示库](deploy/beijing-acceptance/README.md#本机展示库)。演示账号和测试素材只用于本机。保留管理员首次登录改密，使用独立随机密码，不在浏览器脚本或仓库中记录明文。

<a id="checks"></a>

## 改动与验证

- `pnpm check:docs` 逐项核对[历史原件](docs/originals.sha256)，检查现行链接、功能归属、本轮任务与外验关联、工作包依赖和实际页面，同时检查八语原稿和权限表是否同步。修改服务端权限后用 `node scripts/generate-admin-permissions.mjs` 更新后台常量。
- `pnpm check:boundaries` 单独检查模块依赖和规则样例。新增公共能力先核对[模块归属](docs/current.md#boundaries)，避免在多个端重复计算权限或状态。
- API 先改服务端 DTO 和实现。运行 `pnpm --dir server openapi:export`、`pnpm api:types`，同步[契约说明](contracts/CHANGELOG.md)。生成物随功能一起交付。
- `node scripts/gate.mjs` 检查类型、格式、静态规则和测试。后端使用项目的 TypeScript 配置统一检查类型并编译至临时目录，再分四组串行运行单元测试，逐组释放内存并汇总结果。涉及接口再加 `--contract`，涉及数据库可加 `--e2e=cloud-band` 等过滤条件。完整接口测试用 `pnpm --dir server test:e2e`，需要专用测试库和 Redis 15。
- `node --test deploy/beijing-acceptance/checks.test.mjs` 检查数据准入逻辑。三个前端分别运行 `pnpm --filter @xmarching/web build`、`pnpm --filter @xmarching/learn build`、`pnpm --filter @xmarching/admin build`。构建官网时需可访问的 API。
- 日常开发使用 `dev`。验收通过后将 `main` 与 `dev` 同步至同一提交，按[发布清单](docs/release.md)标记版本。[合并检查](.github/workflows/quality.yml)在提交到这两条分支的拉取请求或手动运行时串行检查文档、模块边界、接口契约、媒体工具和九组业务流程。直接推送前在本机执行检查，全部通过后可用 `node scripts/gate.mjs --contract --write-baseline` 收紧检查基线。
- 仅提交获准的可编辑示例数据、造数脚本和演示素材。历史交接记录中不提交视频的说明已由本次素材授权更新，19 段源文件归档在 `docs/showcase-videos/`。不提交本机数据库、`.env`、`.local/`、证件、手机号或访问凭证。
