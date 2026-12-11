# Agent 执行计划（2026-12）· 总则

> 2026-12-09 由 Claude 编写。依据有两份：Antigravity 会话 `cf5d0e35` 的评估，以及对 HEAD `fa7efbf` 源码的逐条核实。评估里说过头的地方已在各卡“现状”中更正。
> 这套文档写给执行的 agent（Claude、GPT、Antigravity 等），也写给负责人。**每张卡都能单独领取、单独验收；只要遵守本页 §3 协议并通过门禁，就不会把已有功能改坏。**

## 0. 怎么用

了解本轮改动、验收范围和待决事项，可先读[「反重力意见」会话总结（2026-12-11）](claude-antigravity-review-2026-12-11.md)。

1. **必读**：先读完本页。重点是 §3 执行协议、§4 门禁、§5 不变量。
2. **找卡**：到 §7 索引里找自己负责线上“待领”的卡，依赖都“完成”了才能领。
3. **读卡**：打开对应阶段文件，读完整张卡。

   | 阶段 | 内容 |
   |---|---|
   | [phase-a.md](phase-a.md) | 门禁变绿、验收痕迹、断链修复 |
   | [phase-b.md](phase-b.md) | 学堂按角色收敛、交互做实 |
   | [phase-c.md](phase-c.md) | 官网学堂页、后台运营、补测试 |
   | [phase-d.md](phase-d.md) | 数据、扩容、发布、真机与外部通道 |
   | [phase-e.md](phase-e.md) | 对外招生前的底线：注册入团、功能可用性、社区审核、内容门槛、开放闸门 |

4. **执行**：按 §3 逐步做。

每张卡都按同一结构写，执行时逐项对照：

| 栏目 | 写的是什么 |
|---|---|
| 现状（已核实） | 带文件和行号 |
| 复核命令 | 动手前先跑，确认现状没变 |
| 目标 | 要达到的结果 |
| 允许改 / 不许改 | 改动边界 |
| 步骤 | 具体做法 |
| 不得退化 | 必须保住的现有功能 |
| 验证 | 自动 + 手工 |
| 完成定义 | 验收清单 |
| 提交 | 提交方式 |
| 回滚 | 出问题怎么撤 |

**给 agent 的开工提示词**（负责人复制后改卡号）：

```text
你在 /Users/code/tingjie 仓库工作。先完整阅读 docs/handoff/agent-plan/README.md，再阅读 phase-a.md 里的 A1 卡。
严格按 README §3 的执行协议做：领卡 → 门禁 → 复核 → 只改允许的文件 → 自测 → 门禁 → 只 add 明确路径提交（不 push）→ 回写状态。
复核结果与卡片描述不一致、需要改允许范围以外的文件、门禁出现你修不掉的倒退、需要负责人拍板时，立即停下并报告，不要自行变通。
```

## 1. 背景与目标

- **结论**：业务状态机、接口契约和视觉骨架完成度高。真正的差距在三处：
  - 验收期遗留的痕迹：后台入口、`如 admin` 提示、弱口令脚本；
  - 几条看似可用实际断开的链路：直播同步课件、AI 伴学课时、云合奏成片；
  - 四个高光功能还是“壳”：姿态跟练、直播音视频、3D 动作表现、3D 时间轴生产工具。
- **本计划只做收敛、修复和做实，不新增业务模块**。P2 范围（新模块、新角色、新支付方式）冻结。新想法写进对应阶段文件末尾的“发现”，由负责人决定。
- **顺序**：
  - A：让门禁可信，去掉风险，修断链；
  - B：学堂体验；
  - C：官网与后台；
  - D：上线与真机；
  - E：对外招生前的底线。E1、E2 可与 B、C 并行，E5 通过之前不对外招生。

  同一阶段内无依赖的卡可以并行，注意 §7 的“文件冲突”。
- **2026-12-10 体验评审补充**（详见各卡里标了日期的段落）：
  - 新增 B0（设备自检，B5、B6、B9 开工前先在真机上摸底）、B13–B17、E1–E5；
  - 重写 B6、B8、B9 的实现原理，更正 A5、A7、A8、B3、B5、B11、D2、D3、D5、D6；
  - “3D 动作表现”这个壳，本计划不做真动作，由 B14 如实定位为“节拍与站位示意”；
  - 发现计划里还没有“正式环境”的发布卡，见 E5。

## 2. 分工与文件归属

以 `docs/handoff/next-steps-2026-12.md` 第 32 行为准。根目录 `README.md` 里的负责人表格是早期分工，`apps/admin` 与 `packages/api-types` 两行已过时。

| 负责线 | 目录 |
|---|---|
| GPT | `server/`、`contracts/`、`deploy/`、`apps/admin/`、`packages/api-types/`（随契约重新生成）、`docs/handoff/backend-*.md` |
| Claude | `apps/web/`、`apps/learn/`、`packages/community-ui/`、`packages/timeline/`、其他官网与学堂用的包；视觉规范、总计划和规格（`docs/` 下的编号文档、`docs/creative/` 等） |
| 负责人 | 账号开通、云控制台、真机测试、拍摄、所有决策（§6）、北京验收站的任何写操作授权 |

共享文件（改动时在提交说明里写清楚原因）：

- `eslint.config.mjs`、根 `package.json`；
- `pnpm-lock.yaml`：谁加依赖，谁连同自己的 `package.json` 一起提交；
- `packages/image-editor`：官网和后台都在用，要改先在 frontend-requests 说；
- `scripts/gate.mjs`、`scripts/gate-baseline.json`：见 §4；
- 本目录的计划文件：各 agent 只改自己那一行状态；“发现”一节只追加、不删除。

**跨线需求**：

- Claude 需要后端改动：在 `docs/handoff/frontend-requests.md` 末尾追加 FR（编号接着最后一条往下排）；
- GPT 需要前端配合：写在 `backend-*` 进度文档里。

**不许直接改对方负责的目录**，即使看起来只差一行。

## 3. 每张卡的执行协议

按顺序执行，不跳步。

1. **领卡**：在 §7 索引里把状态改为 `进行中 · <agent> · <日期>`，并在“占用文件”栏写上本卡要改的文件。先检查有没有其他进行中的卡占用同一文件；有就换卡或等待。
2. **门禁基线**：
   - `git status` 确认要改的文件没有别人的未提交改动；
   - 在 `dev` 分支上（A0-1 之后），运行 `node scripts/gate.mjs`。前端卡可用 `--scope=front`，后端卡用 `--scope=server`；
   - 结果必须是“没有倒退”，否则**不要开工**，先报告。
3. **复核现状**：
   - 运行卡里的“复核命令”，对照“现状”；
   - 行号偏移几行没关系，按函数名或文本找；
   - 如果**行为**与描述不同（例如 bug 已被别人修了、代码结构变了），停下，把实际情况写进该阶段文件的“发现”，等负责人确认。
4. **实现**：
   - 只改“允许改”里列的文件；
   - 必须改其他文件时，停下说明原因；
   - 新写的纯函数配单元测试。
5. **自测**：逐条执行卡里的“验证”。手工核对的结果写进提交说明，例如“已在 375 宽核对，控制台无报错”。
6. **门禁复检**：
   - 运行 `node scripts/gate.mjs`；
   - 卡片涉及服务端行为时加 `--e2e="<卡里写的模式>"`；
   - 改了接口 DTO 时加 `--contract`；
   - 必须“没有倒退”；
   - 如果倒退出现在你没碰过的文件，先 `git status` 看是不是别人的未提交改动；是的话不要替别人改，记到“发现”。
7. **提交**：
   - `git add <明确的文件路径>`，**不用** `git add -A` / `git add .`，不 push；
   - 提交信息格式：`<类型>(<范围>): <说明>（<卡号>）`；正文写复核结论、验证结果和门禁摘要；
   - 纯格式改动与逻辑改动分开提交。
8. **收紧基线**：
   - 门禁报告里有“变好”，且 `git status --porcelain apps packages server` 只剩你自己的提交、没有别人的未提交改动时，运行 `node scripts/gate.mjs --write-baseline`（与刚才相同的参数）；
   - 然后单独提交 `scripts/gate-baseline.json`，信息为 `chore(gate): <卡号> 收紧基线`；
   - 有别人的未提交改动时跳过这一步，在状态栏注明“基线待收紧”，由阶段收口卡（A10 等）统一收紧。
9. **回写**：§7 状态改为 `完成 · <提交号>`。卡里有“完成定义”的，逐项打勾后才算完成。

**遇到以下情况必须停下，向负责人报告，不要自行变通：**

- 复核结果与卡片“现状”不一致；
- 需要改“允许改”以外的文件，或对方负责线的文件；
- 门禁倒退只能靠删测试、跳过测试（`.skip`/`.only`）、放宽断言、加 `eslint-disable`/`@ts-ignore` 才能消除；
- 卡片依赖的决策（§6）还没拍板；
- 需要加卡里没点名的依赖，需要改已有的数据库迁移文件；
- 任何涉及北京验收站、外部服务、密钥、口令、真实支付的操作。

## 4. 门禁与基线

### 4.1 命令

`scripts/gate.mjs` 是“只许变好、不许变坏”的棘轮门禁。已知问题记录在 `scripts/gate-baseline.json`，只允许减少；新出现的问题、测试通过数下降、守卫计数上升，都算倒退。

| 命令 | 用途 | 大约耗时 |
|---|---|---|
| `node scripts/gate.mjs` | 前端（类型、lint、格式、单测）＋守卫＋后端（lint、格式、单测） | 4–5 分钟 |
| `node scripts/gate.mjs --scope=front` | 只跑前端与守卫 | 1.5 分钟 |
| `node scripts/gate.mjs --scope=server` | 只跑后端与守卫 | 3 分钟 |
| `node scripts/gate.mjs --only=guards,front.tests` | 只跑指定检查项 | 视检查项 |
| `node scripts/gate.mjs --e2e="live cloud-band"` | 额外跑后端 e2e（需 Docker 依赖，见 §9）。模式与基线不同时只检查新失败 | 每组约 1 分钟 |
| `node scripts/gate.mjs --contract` | 重新导出契约并生成类型；若导出前后内容不一致则判为倒退（失步），已同步但尚未提交则提示一并提交 | 1 分钟 |
| `--write-baseline` | 把基线往更严的方向收紧（见 §3 第 8 步） | — |
| `--force-baseline` | 强制覆盖基线。**仅负责人可用**，须在提交说明里写原因 | — |
| `--json` | 输出机器可读结果 | — |

- 退出码：0 没有倒退；1 有倒退；2 门禁自身出错；3 要求跑 e2e 但环境不可用。
- **必须用 Node ≥ 24.9 启动门禁**（server 单测的 Jest 依赖 `require(esm)`）。版本不够时每个测试文件都会“无法运行”，报告里会显示成“通过用例数下降 286 → 2”这种误导性倒退，执行者容易误以为自己改坏了代码去动测试；脚本现在会直接报错退出（退出码 2）。本机用 `~/.local/bin/node`（v26.8.1）。
- Claude Code 等工具的命令默认 2 分钟超时：跑全量门禁要么放后台，要么把超时设到 10 分钟。
- 失败的测试文件会自动单独重跑一次，重跑通过的记为“不稳定”，只提示、不算倒退。

### 4.2 当前基线（2026-12-09 @ `fa7efbf`）

| 检查项 | 基线 | 由哪张卡消除 |
|---|---|---|
| `front.typecheck` | 通过 | — |
| `front.eslint` | 2 个错误（`AlumniPage.tsx`、`OperationsPage.tsx` 的 `react-hooks/set-state-in-effect`），9 个警告 | A0-6 |
| `front.prettier` | 23 个文件未格式化（学堂与官网 17 个，后台 6 个） | A0-3、A0-5 |
| `front.tests` | web 46 ✓、learn 0（没有测试文件）、admin 17 ✓、timeline 6 ✓、api-types 5 ✓、community-ui 4 ✓ | A0-4、C8 |
| `server.eslint` | 0 错误 | — |
| `server.prettier` | 4 个文件未格式化 | A0-5 |
| `server.unit` | 286 ✓、5 ✗（过期断言）；`im-preview.spec.ts` 高负载下偶发超时 | A0-7 |
| `server.e2e`（8 组模式，10 个文件） | 25 ✓、4 ✗（均在 `curriculum-e2e.spec.ts`：后台课时接口返回了契约外字段） | A0-7 |

**说明**：

- 根目录 `pnpm lint` 现在会报约 1.7 万个错误，绝大多数来自被 Git 忽略的构建产物 `apps/web/.local/`。A0-2 修正之前，以门禁结果为准（门禁已排除该目录）。
- `apps/learn` 没有测试文件，所以根目录 `pnpm test` 会失败（A0-4 修）。

### 4.3 守卫（源码计数，只许降不许升；G13 只许升）

| 守卫 | 数的是什么 | 基线 | 目标 | 卡 |
|---|---|---|---|---|
| G01 | 学堂与官网里的 `window.confirm(` | 20 | 0 | B1 |
| G02 | 三个前端源码里的 `wangduoyu`（写死的验收域名） | 7 | 0 | A1、A2 |
| G03 | 按昵称 `admin` 判断身份 | 2 | 0 | A1、A2 |
| G04 | 登录框占位符里的 `admin` 示例（8 种语言） | 8 | 0 | A3 |
| G05 | AI 伴学的“（本机演示）”写死课时 | 3 | 0 | A7 |
| G06 | 课时面板里的像素差（`getImageData(`）假分数 | 1 | 0 | B5 |
| G07 | 展示脚本里的弱口令 `argon2.hash('2026'` | 1 | 0 | A9 |
| G08 | 直播同步下拉框用全站课程 id（`value={c.id}`） | 1 | 0 | A5 |
| G09 | 官网公开的 `AdminPortalLink` | 4 | 0 | A1 |
| G10 | 测试里的 `.only` / `.skip` / `xit` / `xdescribe` | 0 | 0 | 全局 |
| G11 | `eslint-disable` | 90 | ≤ 90 | 全局 |
| G12 | `@ts-ignore` / `@ts-nocheck` | 0 | 0 | 全局 |
| G13 | 学堂测试文件数 | 0 | ≥ 10 | A0-4、C8 |

### 4.4 契约规则

服务端 DTO 有任何改动，按以下流程同步：

1. `pnpm --dir server openapi:export` 更新 `contracts/openapi.json`；
2. `pnpm api:types` 更新 `packages/api-types/src/schema.d.ts`；
3. 两个文件与服务端改动在**同一个提交**里，并在 `contracts/CHANGELOG.md` 记一笔；
4. `node scripts/gate.mjs --contract` 确认没有遗漏。

接口只做加法：

- 新增字段可以；
- 删除、改名、改类型属于破坏性变更，要先在 frontend-requests 或 backend 进度文档里约定，前后端同批合入。

### 4.5 常见坑

- **zsh 下路径要加引号**：带 `[id]`、`[locale]`、`[slug]` 的路径，以及 `--include=*.tsx` 这类通配参数，不加引号会报 `no matches found`。例如 `cat 'apps/learn/src/app/lessons/[id]/page.tsx'`。
- **Next.js 16 有破坏性变化**：使用任何 Next API（metadata、路由、缓存等）之前，先读对应应用 `node_modules/next/dist/docs/` 里的说明（`apps/web/AGENTS.md`）。
- **e2e 只能连测试库**：`TEST_DATABASE_URL` 必须指向 `xmarching_test*` 库，Redis 用 15 号库。绝不能把 e2e 指向开发库或任何远程库。
- **工作区里有不该提交的大文件**：`docs/showcase-videos/*.mp4`（约 131 MB）、`marching-band-assets.zip`（约 20 MB），以及 `.local/`、`.env*`。不要 add。
- **`.local/dev-credentials.md` 可能过时**：A9 之后后台口令以环境变量为准。任何口令都不得写进仓库文档、提交信息或日志；演示账号口令只写“见 `server/prisma/seed/demo.ts` 的 `seedUsers`”。
- **门禁不跑 `next build`**：服务端页面里用 `next/dynamic` 的 `ssr: false` 这类构建期错误，门禁查不出来（B8 曾因此让学堂开发服务器整站返回 500）。改了页面入口或动态加载，要自己跑一次 `pnpm --filter @xmarching/learn build`（官网同理）。
- **新加工作区依赖后要重新链接**：C5 给后台加了 `@xmarching/timeline`。拉到这个改动后在根目录跑 `pnpm install`（锁文件改过，离线时供应链检查会失败，需要联网），并重启后台开发服务器，否则测试和页面会报找不到包。

## 5. 全局不变量（每张卡都必须保持）

**未成年人与隐私**

- 未成年人看不到商业、对接、市场、品牌内容入口；家长同意、隐私设置流程不变。
- 摄像头画面和麦克风声音只在本机处理，不上传、不存储（用户主动提交的作业除外）。
- 私有媒体（作业、云合奏、作品文件、点评语音）只能经鉴权接口访问，不生成公开链接。

**权限与数据**

- 服务端是权限的唯一裁决者。前端隐藏入口不等于做了权限；前端也**不得**根据“接口报错”反推用户身份（A8 就是这个问题）。
- 功能开关默认关闭；不接真实支付；不改已有的数据库迁移文件（只能新增）。
- 接口只做加法（§4.4）。

**前端**

- 8 种语言文案键完全一致（`apps/web/src/lib/messages.test.ts`）。
- 手机 375 宽无横向滚动；桌面布局不错位。
- 不新增依赖，除非卡里点名。

**测试**

- 不删测试，不跳过测试，不放宽断言。确需改期望值时，提交说明写清“从 X 改为 Y，因为提交 Z”。
- 不新增 `eslint-disable`、`@ts-ignore`。

**环境**

- 不碰北京验收站和任何外部服务，D 阶段按负责人逐步授权执行。

## 6. 待负责人拍板的决策

没有拍板时，按“默认”执行的卡可以开工；标了“必须先定”的卡不能开工。

| 编号 | 问题 | 默认 | 影响的卡 |
|---|---|---|---|
| Q1 | 官网/学堂要不要保留“管理后台”快捷入口？ | 消费端全部移除；以后需要时按服务端权限恢复（C7） | A1、A2、C7 |
| Q2 | 摄像头跟练走哪条路线？ | 路线 A“跟练镜”（不打分，只记跟练时长）；路线 B 用 MediaPipe 做真骨骼检测，需新增依赖并实测帧率 | B5 |
| Q3 | 云合奏成片谁能看？**（必须先定，涉及未成年人肖像与声音）** | ① 只有成片里有自己音轨的团员可在线观看、不可下载 | A8、B9 |
| Q4 | 直播间在接入 TRTC 前怎么定位？ | “无音视频的同步课堂”：保留签到、弹幕、随堂测、同步课件，隐藏连麦 | B11 |
| Q5 | 在哪个分支上做？ | 在 `dev` 上做，先快进到 `main` | A0-1 |
| Q6 | 北京主机怎么扩容，什么时候发布？ | 系统盘扩到 ≥ 40 GiB；Phase A 收口后发布 | D1、D4 |
| Q7 | 市场作品文件允许 JSON 吗？ | 允许，但只限合法的 XM_TIMELINE_V1，≤ 2 MB，下载时写入许可证字段 | B7、B8 |
| Q8 | 品牌对外统一写法？ | 用户可见处统一为 `XMarching`；包名、域名、代码标识不动 | C2 |
| Q9 | 学生注册收哪些信息、监护人怎么同意？**（必须先定，涉及未成年人个人信息）** | ① 未满 18 岁只填昵称、出生年月、登录名、密码；不满 14 岁要输入发到家长手机的验证码（详见 E1） | E1 |
| Q10 | 社区内容谁来审、多久处理？ | 各分区由认证老师兼任版主（每区 ≥ 2 位），48 小时内处理；平台运营只管申诉和上报 | B16、E3 |
| Q11 | 买家下载的时间轴 JSON（带 `xmarchingLicense`）能不能再作为作品上架？ | 现状能上架，再卖时许可证被覆写；没定之前不拦。建议：上传作品文件时拒收已带许可证的 JSON，挂到自己课时仍放行（另开卡） | B7、B8 |

## 7. 卡片索引

规模：XS < 30 分钟；S 约 1–2 小时；M 约半天；L 约 1–2 天；XL 3 天以上。状态写法见 §3。“依赖”是逻辑上必须先完成的卡；改同一批文件的卡另见下方“文件冲突”。

| 卡 | 标题 | 线 | 依赖 | 规模 | 决策 | 状态 | 占用文件 |
|---|---|---|---|---|---|---|---|
| A0 | 门禁变绿与工作区准备（8 个子步骤） | Claude＋GPT | — | M | Q5 | 完成 · `e04721c` `470e349` `a723b40` `e8bcef1` `07bacde` `813ecbb` `40c54d3` `ff08e72` `beadffa`（server.e2e 待有 Docker 时复验） | |
| A1 | 官网去掉公开后台入口、消除 hydration 报错 | Claude | A0 | S | Q1 | 完成 · `7639092`（浏览器冒烟待 A10） | |
| A2 | 学堂去掉按昵称判断的后台入口 | Claude | A0 | S | Q1 | 完成 · `9929059` | |
| A3 | 登录框去掉 `如 admin` 提示 | Claude | A0 | XS | — | 完成 · `e5c0e9b` | |
| A4 | 学堂问候语 SSR 一致 | Claude | A0 | S | — | 完成 · `c9aa697` | |
| A5 | 直播同步课件修复 | Claude | A0 | M | — | 完成 · `b657ddc`（FR-58 待后端） | |
| A6 | 创作中心预演框标明不随作品保存 | Claude | A0 | XS | — | 完成 · `5663a62` | |
| A7 | AI 伴学课时改为真实在学课时 | Claude | A0 | S–M | — | 完成 · `1af5a66` | |
| A8 | 云合奏成片可见范围与画质（S：GPT，F：Claude） | GPT → Claude | A0 | M–L | **Q3** | 阻塞 · 待负责人定 Q3 | |
| A9 | 展示脚本去掉弱口令超级管理员 | GPT | A0 | S | — | 完成 · `ef26d85`（本地库登录与强制改密待有 Docker 时验证） | |
| A10 | Phase A 收口验收 | 任一 | A0–A9 | S | — | 进行中 · Claude · 2026-12-10（e2e 与浏览器冒烟待 Docker） | |
| B0 | 设备自检与延迟校准（B5、B6、B9 的前置） | Claude | A0 | M | — | 完成 · `6314162` `c50cd46` `4e9deb3`（dsh 的初稿被上游限流打断，由 pi 接手做完；真机摸底还没做，B5、B6、B14 等摸底结果） | |
| B1 | 统一确认弹层，替换 20 处原生确认框 | Claude | A0 | M | — | 完成 · `0c0349f`（20 处为代码层核对，真实数据逐处点按待 Docker） | |
| B2 | 学堂首页按身份分层 | Claude | A0 | M | — | 完成 · `eb30f60`（爱好者用社区推荐流而不是 `/questions`，见发现；声部长工作台另修 `9bc762c`；demo 账号截图待 Docker） | |
| B3 | “我的”页与赛事页减负 | Claude | A0、A2 | M | — | 完成 · `4700e1e`（成绩问询和标红截止也给乐团管理员，见发现；demo 账号截图待 Docker） | |
| B4 | 课时页重排、上一节/下一节、动态标题 | Claude | A0 | M | — | 完成 · `2814e88`（锁住的课时页加了去课程页的入口；跟练工具展开才加载自测面板，B5、B6 注意，见发现） | |
| B5 | 跟练镜，去掉假分数（含后台一处文案、可选指标白名单） | Claude＋GPT | A0、B0 摸底 | M | Q2 | 待领 | |
| B6 | 8 拍节奏评测做实（含“保存必定失败”的修复） | Claude | A0、B0 | M–L | — | 待领 | |
| B7 | JSON 时间轴作品上架（S：GPT，F：Claude） | GPT → Claude | A0、A6 | L | Q7 | 完成 · S `874e220`（pi 接手 dsh 初稿）· F `8314e05`（另加“从文件载入”；买家下载的文件能否再上架见 Q11） | |
| B8 | 3D 队形点位编辑器 v1 | Claude | A0、B7 | XL | — | 完成 · `dcb61cb` `14b59be` `b54750f` `06a878b` `e740eb8` `62cfeae` `897b93d` `31ca9bc`（从作品进入编辑器时，存的文件直接挂到该作品；门禁不跑 `next build`，见 4.5） | |
| B9 | 云合奏节拍器在线跟录，按“对齐拍”自动对齐（S：GPT，F：Claude） | GPT → Claude | A0、A8、B0 | L | — | 待领 | |
| B10 | 老师点评慢放与“保存并批下一份” | Claude | A0 | S–M | — | 完成 · `aafed9c`（学堂预览里用临时假接口实测） | |
| B11 | 直播间诚实分级 | Claude | A0、A5 | S | Q4 | 完成 · `1ed5e89` `75bb93b`（按 Q4 默认；主讲、助教和在线成员名字已接 FR-60 `38ca203`） | |
| B12 | 命名统一、工作台状态进地址栏、桌面对齐 | Claude | A0、A2 | M | — | 完成 · `56401a6`（另修：“请老师答疑”页学员和老师分开显示） | |
| B13 | 被规则挡住时说清原因 | Claude | A0 | S | — | 完成 · `9b0a6ba`（FR-59 待后端；未成年账号实测待 Docker） | |
| B14 | 3D 示范员如实定位为“节拍与站位示意” | Claude＋GPT | A0（排在 B4、B5 之后） | S | — | 待领 | |
| B15 | 老师一键把通知发到班级群 | Claude | A0 | S–M | — | 完成 · `f9a867a`（布置成功后、作业详情、直播课表、工作台直播标签都能发；文字加二维码海报；学堂预览里用假接口走通，二维码用浏览器解码核对过；手机微信里复制、长按保存、扫码待真机验） | |
| B16 | 学堂里的版主审核台（S：GPT，F：Claude） | GPT → Claude | A0 | M | Q10 | 完成 · S `02fa7e5` `7062a69`，F `e005d77` `e758a72`（发布人、举报数、已等多久已接 FR-61 `d33bbf8`；e2e 待 Docker） | |
| B17 | 老师在学堂排直播、指定助教 | Claude | A0（建议 A5、B11 之后） | M | — | 完成 · `e4c5a5a`（学堂预览里用假接口走通排、改、撞版本、取消；真实账号验收待 Docker；按范围取列表已接 FR-62：S `bb8427a`，F `f9a867a`） | |
| C1 | 官网 `/learning` 改为展示与转化页 | Claude | A0 | M | — | 完成 · `b36ce72`（未在浏览器里看：官网要真后端的站点与首页数据） | |
| C2 | 品牌写法统一、小字对比度达标 | Claude＋GPT | A0 | M | Q8 | 完成 · `7cc16c7` `d0a8c03` `f72f3df`（按 Q8 默认；品牌写法改 86 处；新增 `--color-teng-text`，只用于 14 px 以下文字；官网未在浏览器里看） | |
| C3 | 后台首页改为运营台 | GPT | A0 | M | — | 完成 · `3ebfd9d` `8bad014` | |
| C4 | 后台菜单重组为 7 个一级域 | GPT | A0、C3 | M | — | 完成 · `f5ffc5f` `b8cbd8a`（实测原有 18 个一级、82 个页面，全部保留并由 `menu.test.ts` 冻结；与首页重复的“生态运营台”只保留路由、不在菜单显示） | |
| C5 | 课程工坊加 3D 实时预览 | GPT | A0（建议 B8 后） | M | — | 完成 · `92b2a4f`（后台新增依赖 `@xmarching/timeline`，拉到后要重新安装或链接，见 4.5） | |
| C6 | 后台主题色对齐、隐藏英文切换 | GPT | A0 | S | — | 完成 · `7736c1a` `3fef977`（英文切换由 `VITE_ADMIN_ENABLE_EN` 控制，默认隐藏） | |
| C7 | （可选）按服务端权限恢复后台入口 | GPT → Claude | A1、A2 | S–M | Q1 | 待领 | |
| C8 | 学堂单元测试补到 ≥ 10 个文件 | Claude | A0 | M | — | 完成 · `2046cce` `5ede9f4`（顺带修了带秒的时间输入、不足一天的剩余时间文案、-0 天） | |
| D1 | 北京主机扩容或接对象存储 | 负责人 | — | — | Q6 | 待领 | |
| D2 | 本机展示库与演示种子分离 | GPT | A9 | M | — | 待领 | |
| D3 | 真教练示范课替换 V08、V11、V15（含 D3-S 时长写法：GPT） | 负责人＋GPT＋Claude | D2 | — | — | 待领 | |
| D4 | 发布到北京验收站 | GPT（逐步授权） | A10、D1、D2 | M | Q6 | 待领 | |
| D5 | 微信真机第一批 | 负责人＋Claude | D4 | — | — | 待领 | |
| D6 | 外部通道第二、三批（短信、微信登录最先办） | 负责人＋GPT | D4 | — | 逐项 | 待领 | |
| E1 | 学生注册与入团最短路径（S：GPT，F：Claude） | GPT → Claude | A0；正式环境需短信（D6） | L | **Q9** | 待领 | |
| E2 | 功能可用性：开关与外部服务联动（S：GPT，F：Claude） | GPT → Claude | A0（建议 D4 前合入） | M | — | 完成 · S `8df3f5c` · F `110fc72` `6f11371` · 后台 `08c191f` `f84b0e2` | |
| E3 | 社区冷启动与审核分工 | 负责人 | B16 | — | Q10 | 待领 | |
| E4 | 课程内容上线门槛（含只读检查脚本：GPT） | 负责人＋GPT | D3 | — | — | 待领 | |
| E5 | 对外开放闸门 | 负责人 | E1–E4、D4、D5、D6 | S | — | 待领 | |

**文件冲突（下列卡改同一批文件：不能同时进行，建议按列出的顺序做；顺序不是硬依赖）**

| 共同文件 | 卡的顺序 |
|---|---|
| `apps/web/messages/*.json` | A1 → A3 → C1 → E1-F |
| `apps/learn/src/lib/session.ts`、`GlobalHeader.tsx`、`MeView.tsx` | A2 → B3 → B12 → E2-F |
| `apps/learn/src/components/home/HomeView.tsx` | A4 → B2 → E2-F |
| `apps/learn/src/components/live/LiveRoomView.tsx` | A5 → B11 → B1 |
| `apps/learn/src/components/camps/CloudBandPanel.tsx` | B0（只加链接）→ A8-F → B9 → B1 |
| `apps/learn/src/components/lesson/AssessmentPanel.tsx` | B5 → B6 |
| `apps/learn/src/components/lesson/LessonView.tsx` | B0（只加链接）→ B4 → B5 → B14 → E2-F（B6 不改它） |
| `apps/learn/src/lib/rhythm.ts` | B0 → B6 → B9 |
| `apps/learn/src/lib/client.ts` | B13 → E2-F |
| `apps/learn/src/components/TabBar.tsx`、`Shell.tsx` | E2-F 排在所有改它们的卡之后 |
| `apps/learn/src/components/teach/` | B10、B15、B17 改的是不同文件，可以并行；都要改工作台标签时按 B15 → B17 |
| `apps/web/src/components/account/RegisterForm.tsx` | E1-F |
| `apps/learn/src/components/market/StudioView.tsx` | A6 → B7-F → B8 |
| `apps/admin/src/App.tsx`、`menu.tsx` | C3 → C4 → C6 |
| `apps/admin/src/ecosystem/*.tsx` | A0-5 → A0-6 → 其他后台卡 |

另外，A0-3 的格式化必须先于所有改动这些文件的学堂卡。

## 8. 依赖关系

```mermaid
graph LR
  A0 --> A1 & A2 & A3 & A4 & A5 & A6 & A7 & A8 & A9
  A1 & A2 & A3 & A4 & A5 & A6 & A7 & A8 & A9 --> A10
  A2 --> B3 & B12
  A5 --> B11
  A6 --> B7 --> B8 -.建议.-> C5
  A8 --> B9
  A0 --> B0 & B1 & B2 & B4 & B10 & B13 & B15 & B16 & B17 & C1 & C2 & C3 & C5 & C6 & C8
  B0 --> B5 & B6 & B9
  B4 --> B14
  C3 --> C4
  A1 & A2 --> C7
  A9 --> D2 --> D3
  A10 & D1 & D2 --> D4 --> D5 & D6
  A0 --> E1 & E2
  B16 --> E3
  D3 --> E4
  E1 & E2 & E3 & E4 & D4 & D5 & D6 --> E5
```

`B0 → B5` 的意思是：B0 合入，并且负责人在真机上摸底以后，再开工 B5。

## 9. 本机环境

| 服务 | 地址 | 启动 |
|---|---|---|
| 后端接口与文档 | http://localhost:3000 、http://localhost:3000/api/docs | 见 `server/README.md` |
| 官网 | http://localhost:3001（自动跳到 `/zh-cn`） | `pnpm dev:web` |
| 学堂 | http://localhost:3081/learn（或经官网网关 http://localhost:3001/learn） | `pnpm dev:learn` |
| 后台 | http://localhost:3002 | `pnpm dev:admin` |
| 测试邮箱 | http://localhost:8025 | 随 Docker 依赖启动 |

**Docker 依赖**（e2e 与本机联调需要）：

```bash
docker compose --env-file server/.env -f deploy/docker-compose.yml up -d mysql redis meilisearch minio mailpit storage-init
```

`server/.env` 里必须有 `TEST_DATABASE_URL`（`xmarching_test` 库）和 `TEST_REDIS_URL`（Redis 15 号库），见 `server/.env.example`。

**演示账号**：开发库的演示种子只在 `SEED_DEMO=true` 且 `NODE_ENV` 为 development/test 时写入。

| 账号 | 用途 |
|---|---|
| `approved@demo.example.test` | 已审核成人 |
| `pending@demo.example.test` | 待审核 |
| `minor@demo.example.test` | 13 岁未成年人 |

口令见 `server/prisma/seed/demo.ts` 的 `seedUsers`，不要抄进任何文档。

**展示数据**：`deploy/beijing-acceptance/populate-showcase.mjs`。A9 之后必须用环境变量提供口令；D2 之后用独立的展示库。

## 10. 变更记录

- 2026-12-09：首版。Claude 编写；门禁脚本与基线同日生成，尚未提交（A0-2 提交）。
- 2026-12-09：反重力（Antigravity）逐卡复核源码与 OpenAPI 契约后收尾定稿：修补 `scripts/gate.mjs`（`--scope=server` 纳入守卫、`--contract` 检出契约失步倒退、子进程 `PATH` 稳健性），并修正 A0-6、A2、A5、A6、A7、B2、B4、B5、B7-S、C6 中的接口与边界细节。
- 2026-12-10：Claude 按学堂与社区的体验评审补充计划，结论逐条对照源码核实过（各卡内标注日期）。
  - **新增卡**：B0 设备自检与延迟校准、B13 被规则挡住时说清原因、B14 3D 示范员如实定位、B15 班级群通知、B16 学堂版主审核台、B17 老师在学堂排直播；新阶段 E（E1 学生注册入团、E2 功能可用性、E3 社区冷启动与审核、E4 课程内容门槛、E5 对外开放闸门）；新决策 Q9、Q10。
  - **重写**：
    - B6：原方案的“节拍后 60 ms 屏蔽”会把准时的击打一起扔掉；另外发现前端上报的 `hitCount` 不在服务端白名单里，“保存结果”必定 400。
    - B8：坐标单位实为米；`sets[].count` 是绝对拍号。
    - B9：各轨不会“天然对齐”，改用“对齐拍”算建议偏移；挑战补一个可选的速度（BPM）字段，否则各人预备拍速度不一致。
  - **更正**：
    - A5：学堂不能建直播，要在后台建；补“已知取舍”。
    - A7：正式环境 AI 默认关闭。
    - A8：渲染器最多 8 路，删去“≥10 路”。
    - B5：目标时长、指标白名单。
    - B3、B11：说明文字与助教。
    - D2、D3：视频要用 `populate-showcase.mjs --video-dir` 灌入，样片实测都是 10 秒。
    - D5：先做摸底。
    - D6：补上邮件、文件存储、视频点播、人机验证、翻译、汇率、腾讯云 IM、短信、微信登录与订阅消息；写明正式环境不许模拟通道。
    - 根目录 `README.md`：补充门禁需要 Node 24.9。
- 2026-12-09：WorkBuddy 接手 Antigravity 中断的收尾（其 4 步待办只做到第 3 步一半）。**修复门禁此前完全无法运行**：模块顶层的检查循环会直接调用 `serverUnit()` / `git()`，而 `JEST_UNIT`（Claude 原版）与 `GATE_PATH`（Antigravity 加的）都声明在文件末尾的工具区，触发 TDZ `ReferenceError`——任何 scope 启动后立刻崩溃，Antigravity 只跑过 `--only=guards` 所以没暴露。两个常量已移到顶部。修复后用 Node v26.8.1 跑全量：8 项检查与基线逐项一致（front.eslint 2 错 9 警、front.prettier 23、server.unit 286✓5✗、13 项守卫不变），**没有倒退**，耗时约 3.5 分钟。另加 Node ≥ 24.9 前置校验（低于该版本时 Jest 无法 `require(esm)`，会报出“通过用例数下降 286 → 2”这种误导性倒退，现在直接以退出码 2 拦下）；`--contract` 加异常兜底；`buildPath()` 去掉写死的个人目录（改用 `homedir()`）。文档修正：B4 依赖栏自指（“建议在 B4 之后做”写在了 B4 自己卡里）、B10 依赖栏误称与 B4 共改 `LessonView.tsx`（`ReviewEditor` 只被 `teach/submissions/[id]/page.tsx` 使用，与 `LessonView` 无关）、C6 的 `--color-zhu` 行号 `:9` → `:33`；为 B4 补齐“复核命令 / 允许改 / 不许改”（README §3 第 4 步要求按“允许改”划边界）。
- 2026-12-11：Claude 总控，执行交给 pi（meta/muse-ember-1.1，thinking max）与 dsh（kimi k3.1pro，max）。完成 E2、C8、C1、B8、C3、B0、C4、C6、C2、C5，状态见第 7 节。发现：
    - dsh 的沙箱不能写主仓库的 git 元数据，改为只改文件、由总控审查后代为提交（提交里注明）；kimi 上游当天多次限流与超时，B0、C4、C6 改由 pi 完成。
    - pi 用的免费模型三路并行时容易被限流（C5 一次重试 8 次失败），并行以两路为宜。
    - Next.js 16.4.3 构建时提示有安全公告、建议升级（学堂与官网），待负责人决定，未处理。
    - Q11 仍未定；后台课程工坊预览在 JSON 不合法时直接显示浏览器的英文解析错误，待改成中文说明。
