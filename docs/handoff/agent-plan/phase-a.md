# Phase A：门禁变绿、去掉验收痕迹、修已确认的断链

> 先读 [README](README.md) 的 §3 执行协议和 §5 全局不变量，再领卡。
> 所有“现状”均在 2026-12-09、HEAD `fa7efbf` 上逐行核实过。动手前先跑卡里的“复核命令”；行号对不上就按函数名找，行为对不上就停下记录。
> 本阶段**不加依赖、不改接口契约**（A8 例外，见卡内说明）。

本阶段 11 张卡：A0 是一切的前提，必须最先完成；A1–A7、A9 互不依赖，可以并行（注意“占用文件”不能重叠）；A8 有待拍板事项；A10 是收口。

---

## A0 · 门禁变绿与工作区准备

| 项 | 内容 |
|---|---|
| 负责线 | 分成 8 个小步，各自标了负责线 |
| 依赖 | 无（最先做） |
| 规模 | M（合计约半天） |
| 决策 | Q5 分支策略（默认在 `dev` 上做） |
| 守卫 | G13 从 0 升到 ≥ 2 |

**为什么先做**：现在根目录的 `pnpm lint` 和 `pnpm test` 本来就是红的，agent 改坏了东西也看不出来。门禁必须先绿，后面每张卡才能用“门禁没有倒退”作为完成条件。

**现状（已核实）**

| 检查 | 现状 | 原因 |
|---|---|---|
| `pnpm lint`（根目录） | 失败，约 1.7 万个错误 | 16,928 个来自 `apps/web/.local/`（`crop-dev/`、`social-dev/` 两个本机构建产物目录，共 370 MB）：该目录被 `.gitignore` 忽略，但 `eslint.config.mjs` 没忽略。排除后只剩 2 个真错误：`apps/admin/src/ecosystem/AlumniPage.tsx:36`、`apps/admin/src/ecosystem/OperationsPage.tsx:262`，规则都是 `react-hooks/set-state-in-effect` |
| `prettier --check apps packages` | 23 个文件未格式化 | 见 A0-3、A0-5 的文件清单 |
| `pnpm test`（根目录） | 失败 | `apps/learn` 一个测试文件都没有，vitest 报 “No test files found” 并以 1 退出 |
| `pnpm --dir server lint` | 失败 | 4 个文件未格式化（eslint 本身无错误） |
| `pnpm --dir server test` | 286 通过 / 5 失败 | 5 个都是“数量没跟着更新”的旧断言，见 A0-7。另有 `test/im-preview.spec.ts` 在机器高负载时会超时，单独跑通过（门禁会自动重跑一次） |
| `pnpm --dir server test:e2e`（8 组：live、cloud-band、companion、curriculum、market、assessments、checkins、homework） | 25 通过 / 4 失败 | 4 个都在 `test/curriculum-e2e.spec.ts`，首个报错为 `POST /api/admin/v1/lessons 201 violates OpenAPI: data/data must NOT have additional properties`，即后台课时接口返回了契约（`AdminLessonDto`）没声明的字段，见 A0-7 |
| `pnpm typecheck` | 通过 | — |

### A0-1 分支（负责人确认后由任一 agent 执行）

- `dev` 目前落后 `main` 4 个提交（`abc5d4b` `87617d5` `c467805` `fa7efbf`），README 约定“日常提交在 dev，验收后合并 main”。
- 执行：`git switch dev && git merge --ff-only main`。只允许快进；如果提示不能快进（说明 dev 上有 main 没有的提交），**停下问负责人**，不要 rebase、不要 reset。
- 之后所有卡都在 `dev` 上提交；不 push。

### A0-2 根配置与门禁脚本（Claude 线；改的是共享文件，提交说明里写清楚）

1. `eslint.config.mjs` 的 `ignores` 数组加一行 `'**/.local/**',`。
2. 根 `package.json` 的 `scripts` 加 `"gate": "node scripts/gate.mjs"`。
3. `scripts/gate.mjs` 与 `scripts/gate-baseline.json` 已由 Claude 在 2026-12-09 生成但**未提交**：先通读 `scripts/gate.mjs`，确认没有写文件以外的副作用，然后提交。提交前至少跑一次 `node scripts/gate.mjs --only=guards`，确认脚本能正常启动（2026-12-09 收尾时曾因 `GATE_PATH` 声明在文件末尾、而模块顶层先调用 `git()` 触发 `ReferenceError`，脚本完全无法运行，已修复）。**注意 `--contract` 会改写 `contracts/openapi.json` 与 `packages/api-types/src/`**（重新导出契约并重新生成类型），跑之前先确认这两处没有别人的未提交改动。
4. 验证：`pnpm exec eslint apps packages` 输出的 problems 应为 “2 errors, 9 warnings”。

### A0-3 前端格式（Claude 线，纯格式提交）

- 只对下面 17 个文件运行 `pnpm exec prettier --write <文件…>`，**不许夹带任何逻辑改动**，提交信息写 `style: prettier（无逻辑改动）`：
  - `apps/learn/src/components/GlobalHeader.tsx`、`apps/learn/src/components/lesson/AssessmentPanel.tsx`、`apps/learn/src/components/lesson/VideoPlayer.tsx`、`apps/learn/src/components/live/LiveRoomView.tsx`、`apps/learn/src/components/manage/TeamGearPanel.tsx`、`apps/learn/src/components/manage/TeamPanel.tsx`、`apps/learn/src/components/me/MeView.tsx`、`apps/learn/src/components/me/ParticipationCardsView.tsx`、`apps/learn/src/lib/session.ts`
  - `apps/web/src/app/[locale]/community/clinics/[id]/page.tsx`、`apps/web/src/app/[locale]/community/clinics/page.tsx`、`apps/web/src/app/[locale]/events/[slug]/page.tsx`、`apps/web/src/app/[locale]/seasons/[year]/inquiry-summary/page.tsx`、`apps/web/src/components/SceneCsButton.tsx`、`apps/web/src/components/archive/DisclosureBlock.tsx`、`apps/web/src/lib/admin-origin.ts`
  - `packages/community-ui/src/CritiquePlayer.tsx`
- 这批文件里有好几个是后面卡要改的（LiveRoomView、MeView、session.ts、AssessmentPanel），**必须先完成这一步再动那些卡**，否则格式改动和逻辑改动混在一起无法审查。
- 验证：`git diff --stat` 只有这 17 个文件；`git diff -w --ignore-blank-lines` 的变化只在换行和缩进上。

### A0-4 学堂首批单元测试（Claude 线）

- 目的：让 `apps/learn` 的 `vitest run` 有测试可跑，并先把评审标注这一核心功能锁住。写的是**特征测试**：先读函数，断言它现在的行为，**不改被测函数**。
- 新建 `apps/learn/src/lib/shapes.test.ts`：覆盖 `parseShape` / `formatShape` 往返一致（各形状类型至少一例）、非法输入返回 `null`、`anchorActive` 在 `startMs`、`endMs` 边界上的结果。函数在 `apps/learn/src/lib/shapes.ts:17`、`:35`、`:52`。
- 新建 `apps/learn/src/lib/checkin.test.ts`：覆盖 `beijingToday`（传入固定时间戳，测 UTC 15:59:59 与 16:00:00 这两个跨日边界）、`weekOf`、`daysBetween`。函数在 `apps/learn/src/lib/checkin.ts:20`、`:25`、`:34`。
- 测试里不得依赖本机时区：一律传入显式时间戳。
- 验证：`pnpm --filter @xmarching/learn test` 通过；门禁里 G13 ≥ 2。

### A0-5 后台与后端格式（GPT 线，纯格式提交）

- `pnpm exec prettier --write` 以下 6 个文件：`apps/admin/src/ecosystem/CampsPage.tsx`、`CloudBandPanel.tsx`、`ElectionsPage.tsx`、`HomeworkPage.tsx`、`IndustryReportsPage.tsx`、`TeachingReportsPanel.tsx`（都在 `apps/admin/src/ecosystem/` 下）。
- 在 `server/` 下运行 `pnpm exec prettier --write src/api/public/companion-stream.ts src/domain/ecosystem/commercial-retention.ts test/content-packs-e2e.spec.ts test/learning-commerce-e2e.spec.ts`。
- 同样不许夹带逻辑改动。

### A0-6 后台 2 个 lint 错误（GPT 线）

- `apps/admin/src/ecosystem/AlumniPage.tsx:35-37`：`useEffect(() => { setSelected([]); }, [team, state, page]);`
- `apps/admin/src/ecosystem/OperationsPage.tsx:261-263`：`useEffect(() => { setSelected([]); }, [page, source, status, q, query.data]);`
- 改法（两处同一思路）：把“勾选”存成带键的状态，键变了就视为空，不在 effect 里 setState。**注意**：回退空数组必须抽出模块顶层常量（不要在渲染里直接写字面量 `[]`，否则 `OperationsPage.tsx:285` 依赖 `selected` 的 `useEffect` 会报 `react-hooks/exhaustive-deps` 新警告，导致门禁 `front.eslint.warnings` 从 9 升到 10 触发倒退）：
  ```ts
  // 模块顶层常量（OperationsPage 用 Task[]，AlumniPage 用 Member[]）
  const EMPTY_TASKS: Task[] = [];

  // 组件内：OperationsPage 用 `${page}|${source}|${status}|${q}|${query.dataUpdatedAt}`；AlumniPage 用 `${team}|${state}|${page}`
  const selKey = `${page}|${source}|${status}|${q}|${query.dataUpdatedAt}`;
  const [sel, setSel] = useState<{ key: string; items: Task[] }>({ key: '', items: EMPTY_TASKS });
  const selected = sel.key === selKey ? sel.items : EMPTY_TASKS;
  const setSelected = (items: Task[]) => setSel({ key: selKey, items });
  ```
  然后删掉那两个清空勾选的 effect。`selected` 的元素类型保持两文件原样（`AlumniPage.tsx:29` 为 `Member[]`，`OperationsPage.tsx:238` 为 `Task[]`），不要改成 `string[]`。
- **不得退化**：切换团队/状态/页码/筛选、数据刷新后，勾选依然被清空；批量按钮在无勾选时依然禁用；勾选后执行批量操作的行为不变。
- 验证：`pnpm exec eslint apps/admin` 0 错误；`pnpm --filter @xmarching/admin test` 通过；在后台 `/ecosystem/operations` 和校友页手动勾选 → 翻页 → 勾选被清空。

### A0-7 后端 5 个过期单测（GPT 线）

| 测试 | 失败原因 | 正确的修法 |
|---|---|---|
| `test/plan-contract.spec.ts` “Appendix C defaults and Appendix D events are complete…” | 代码里多了 `cloudBand.limits` 策略键（来自 `a621c8a`），测试的期望清单没加 | 确认 `cloudBand.limits` 是有意新增，把它加进期望清单；若期望清单来自文档，同时补文档 |
| `test/operations.spec.ts` “P5-3 encryption rotation …” | `TypeError: db.$queryRaw is not a function`：测试替身缺 `$queryRaw` | 给替身补上 `$queryRaw`，保持对密文轮换的原有断言；**不许删用例** |
| `test/foundation.spec.ts` “seed configuration: all 23 settings …” | 实际 24 项（`homeHero`，来自 `3314371`） | 把期望改为 24，并在测试里显式断言包含 `homeHero` |
| `test/ecosystem-policies.spec.ts` “all 56 catalog defaults …” | 实际 69 项 | 期望改为 69，同时保留“每项默认值通过自身校验、畸形值失败”的循环断言 |
| `test/schema.spec.ts` “schema matches the P0 tables …” | 实际多出 160 张表（后续迁移） | 把期望表清单更新为当前迁移后的完整清单（从迁移目录生成，不手抄），保留“清单必须完全相等”的断言 |

| `test/curriculum-e2e.spec.ts` 4 个 e2e（需 Docker） | 第一个：`POST /api/admin/v1/lessons` 的 201 响应里有 `AdminLessonDto`（`server/src/domain/courses/course.dto.ts`）没声明的字段，契约校验（`test/support/openapi-contract.ts:68`）拒绝；后 3 个（如“expected 403, got 404”）很可能是第一个失败留下的连锁状态，修完第一个再看 | 找出多出的字段：要么在 DTO 补 `@ApiProperty` 并 `openapi:export` + `pnpm api:types` 一起提交，要么让服务不再返回它。**不许放宽契约校验**，不许改测试里的状态码期望来凑通过 |

- 原则：每个改动都要先找到让数字变化的那次提交，确认是有意的，再更新期望；提交说明里逐条写“期望从 X 改为 Y，因为提交 Z 新增了 …”。
- 验证：`pnpm --dir server test` 0 失败，通过数 ≥ 291；`node scripts/gate.mjs --scope=server --e2e=curriculum --contract` 无倒退、curriculum 0 失败。

### A0-8 收紧基线（A0 最后一步，由最后完成子步骤的 agent 做）

1. `node scripts/gate.mjs --e2e="live cloud-band companion curriculum market assessments checkins homework"`：必须“没有倒退”，并在“变好”里看到 lint 错误、未格式化文件、过期单测、curriculum e2e 被修掉。
2. 同一命令加 `--write-baseline`：只会把基线往更严的方向写。
3. 单独提交 `scripts/gate-baseline.json`，提交说明写 `chore(gate): A0 收紧基线`。

**A0 完成定义**

- [ ] `pnpm lint`、`pnpm typecheck`、`pnpm test`、`pnpm --dir server lint`、`pnpm --dir server test` 全部退出码 0
- [ ] 基线文件里 `front.eslint.errors` 为空、两个 prettier 清单为空、`server.unit.failures` 与 `server.e2e.failures` 为空、`guards.counts.G13` ≥ 2
- [ ] README §7 索引里 A0 标为“完成”并写上提交号

**回滚**：都是独立的小提交，`git revert <sha>` 即可；不涉及数据。

---

## A1 · 官网：去掉公开的“管理后台”入口，消除水合报错

| 项 | 内容 |
|---|---|
| 负责线 | Claude（`apps/web`） |
| 依赖 | A0 |
| 规模 | S（约 1 小时） |
| 决策 | Q1（默认：消费端全部移除；以后需要再按 C7 正确恢复） |
| 守卫 | G09 → 0；G02、G03 中属于 `apps/web` 的部分 → 0 |

**现状（已核实）**

- `apps/web/src/components/layout/SiteFooter.tsx:195` 对**所有访客**渲染 `<AdminPortalLink label={t('adminConsole')} />`（第 9 行 import）。
- `AdminPortalLink`（`apps/web/src/components/layout/AdminPortalLink.tsx`）在渲染时直接调用 `adminOrigin()`。`apps/web/src/lib/admin-origin.ts:2-13` 的 `adminOrigin()` 在服务端返回写死的 `https://xmarching-admin.wangduoyu.online`，在浏览器里本机返回 `http://localhost:3002` → 服务端和浏览器渲染的 `href` 不一致，本机每个页面都报水合（hydration）错误。在验收站域名上两边一致，不报。
- `apps/web/src/lib/admin-origin.ts:16-26` 的 `canSeeAdminEntry` 按 `nickname === 'admin'`、邮箱 `admin@xmarching.local`、邮箱以 `ad` 开头且以 `@xmarching.local` 结尾来判断是否显示入口；在 `apps/web/src/components/layout/MobileMenu.tsx:131-137` 和 `apps/web/src/components/account/UserMenu.tsx:95-103` 使用。
- 注意：这只是**是否显示链接**，后台登录与权限是服务端校验的，不是越权漏洞；但它向公众暴露了后台地址，并且是验收期的临时做法。

**复核命令**：`grep -rn "AdminPortalLink\|admin-origin\|canSeeAdminEntry\|adminConsole" apps/web/src apps/web/messages`

**目标**：官网任何页面、任何登录状态下都不出现“管理后台”入口；本机打开首页控制台没有 hydration 报错。

**允许改**：`apps/web/src/components/layout/SiteFooter.tsx`、`MobileMenu.tsx`、`apps/web/src/components/account/UserMenu.tsx`；删除 `apps/web/src/components/layout/AdminPortalLink.tsx`、`apps/web/src/lib/admin-origin.ts`；`apps/web/messages/*.json` 里的 `adminConsole` 键。
**不许改**：其他页脚链接、登录/退出流程、`LoginForm`。

**步骤**

1. 删除 `SiteFooter.tsx` 第 9 行 import 和第 195 行的 `<AdminPortalLink … />`。
2. 删除 `MobileMenu.tsx` 第 9 行 import 和第 131–137 行的 `{canSeeAdminEntry(me) && (…)}` 整块；删除 `UserMenu.tsx` 第 16 行 import 和第 95–103 行的整块。删除后检查这两个文件里是否还有因此不再使用的变量（如 `ta`、某个图标 import），一并删掉。
3. 删除 `AdminPortalLink.tsx` 和 `admin-origin.ts` 两个文件。
4. `grep -rn "adminConsole" apps/web/src` 为空后，从 **8 个**语言文件里删除 `adminConsole` 键（`zh-CN.json` 里在两个命名空间各有一个，第 66 行和第 297 行；其他语言同位置）。`apps/web/src/lib/messages.test.ts` 会检查 8 种语言键集合一致，漏删一个就会失败。

**不得退化**

- 页脚其余链接（用户协议、社区公约、利益关系说明、法律声明）照常显示与跳转。
- 登录后的用户菜单其余项、移动端菜单其余项不变。
- 8 种语言文案键集合仍一致（`messages.test.ts`）。

**验证**

- 自动：`pnpm --filter @xmarching/web test`、`pnpm --filter @xmarching/web typecheck`；门禁 G09 = 0。
- 手工（后端与 `pnpm dev:web` 已启动）：
  1. 打开 `http://localhost:3001/zh-cn`、`/zh-cn/learning`、`/zh-cn/community`，打开开发者工具控制台，刷新，**不应出现** `Hydration`、`did not match`、`hydration mismatch` 字样。
  2. 页脚没有“管理后台”。
  3. 用 `approved@demo.example.test` 登录（演示库密码见 `server/prisma/seed/demo.ts` 的 `seedUsers`），用户菜单没有“管理后台”；把窗口缩到 375 宽，移动菜单里也没有。

**完成定义**

- [ ] 上述 3 个文件不再引用后台入口，2 个文件已删除
- [ ] 8 个语言文件同时删掉 `adminConsole`，`messages.test.ts` 通过
- [ ] 本机三个页面控制台无 hydration 报错（在提交说明里写“已手工核对”）
- [ ] 门禁无倒退，G09 = 0

**提交**：`git add apps/web/src/components/layout/SiteFooter.tsx apps/web/src/components/layout/MobileMenu.tsx apps/web/src/components/layout/AdminPortalLink.tsx apps/web/src/components/account/UserMenu.tsx apps/web/src/lib/admin-origin.ts apps/web/messages/*.json`（已删除的文件同样用 `git add <路径>` 记录删除）；信息 `fix(web): 移除公开的管理后台入口，消除 hydration 报错（A1）`。
**回滚**：`git revert`；无数据影响。

---

## A2 · 学堂：去掉按昵称判断的后台入口和写死的域名

| 项 | 内容 |
|---|---|
| 负责线 | Claude（`apps/learn`） |
| 依赖 | A0（A0-3 已格式化 `session.ts`、`MeView.tsx`、`GlobalHeader.tsx`） |
| 规模 | S |
| 决策 | Q1（同 A1） |
| 守卫 | G02、G03 → 0（与 A1 一起） |

**现状（已核实）**

- `apps/learn/src/lib/session.ts:88-120`：`canSeeAdminEntry`（同 A1 的昵称/邮箱判断）、`adminHref()`（写死 `xmarching.wangduoyu.online` 与 `xmarching-admin.wangduoyu.online`）、`useAdminHref()`（用 `useSyncExternalStore`，这里**没有** hydration 问题）。
- 使用处：`apps/learn/src/components/GlobalHeader.tsx:20-23`（import）、`:49-51`（`adminUrl`、`showAdmin`）及其渲染块；`apps/learn/src/components/me/MeView.tsx:13-15`、`:40-42` 及其渲染块。

**复核命令**：`grep -rn "canSeeAdminEntry\|useAdminHref\|adminHref\|showAdmin\|adminUrl\|wangduoyu" apps/learn/src`

**目标**：学堂顶栏和“我的”页对任何账号都不显示“管理后台”；学堂源码里没有 `wangduoyu`。

**允许改**：上述 3 个文件。**不许改**：`session.ts` 里其他导出（`useMe`、`useLogout`、`learnPath`、`siteHref`、`loginHref` 等）。

**步骤**

1. 删除 `session.ts` 中的 `canSeeAdminEntry`、`adminHref`、`noopSubscribe`、`defaultAdminHref`、`useAdminHref`；如果 `useSyncExternalStore` 因此不再使用，删掉它的 import。
2. 删除 `GlobalHeader.tsx`、`MeView.tsx` 中对应 import、变量和渲染块（用 `grep -n "showAdmin\|adminUrl"` 找渲染块）。
3. 复核命令应无输出。

**不得退化**：学堂顶栏其余入口（消息、搜索、头像菜单等）、“我的”页其余分组与链接不变；未登录、学生、老师、家长四种状态下页面都能正常渲染。

**验证**

- 自动：`pnpm --filter @xmarching/learn typecheck`、`pnpm --filter @xmarching/learn test`；门禁 G02 = 0、G03 = 0（A1 也完成时）。
- 手工：`pnpm dev:learn` 打开 `http://localhost:3081/learn`（注意 `apps/learn/next.config.ts:13` 配置了 `basePath: '/learn'`），分别以未登录、`minor@demo.example.test`、`approved@demo.example.test` 查看顶栏与 `/learn/me`，均无“管理后台”，控制台无报错。

**提交**：`fix(learn): 移除按昵称判断的后台入口与写死域名（A2）`。**回滚**：`git revert`。

---

## A3 · 登录框去掉“如 admin”提示

| 项 | 内容 |
|---|---|
| 负责线 | Claude（`apps/web/messages`） |
| 依赖 | A0；与 A1 同改 8 个语言文件，不要同时进行 |
| 规模 | XS |
| 守卫 | G04 → 0 |

**现状（已核实）**：8 个语言文件第 300 行的 `accountPlaceholder` 都带 admin 示例，例如 `zh-CN.json:300` 为 `"输入用户名（如 admin）或邮箱"`，等于公开了管理员用户名。

**目标与改法**：只改这 8 个值，键名不变：

| 文件 | 新值 |
|---|---|
| `zh-CN.json` | `输入用户名或邮箱` |
| `zh-TW.json` | `輸入使用者名稱或電子郵件` |
| `en.json` | `Enter your username or email` |
| `ja.json` | `ユーザー名またはメールを入力` |
| `ko.json` | `아이디 또는 이메일 입력` |
| `fr.json` | `Saisissez votre identifiant ou e-mail` |
| `es.json` | `Ingresa tu usuario o correo` |
| `de.json` | `Benutzername oder E-Mail eingeben` |

**验证**：`pnpm --filter @xmarching/web test`（`messages.test.ts`）；门禁 G04 = 0；手工打开 `http://localhost:3001/zh-cn/login`（或站内登录入口）看占位符。
**提交**：`fix(web): 登录框不再提示管理员用户名（A3）`。

---

## A4 · 学堂问候语：服务端与浏览器一致

| 项 | 内容 |
|---|---|
| 负责线 | Claude（`apps/learn`） |
| 依赖 | A0 |
| 规模 | S |

**现状（已核实）**：`apps/learn/src/lib/learn.ts:141-148` 的 `greeting(now = new Date())` 用 `now.getHours()`，即运行环境的本地时区。`apps/learn/src/components/home/HomeView.tsx:67`、`:175` 直接渲染 `{greeting()}`。服务端（容器常为 UTC）和浏览器（用户时区）算出的问候不同时，会出现 hydration 不一致。

**目标**：服务端渲染一个与时间无关的中性问候（`你好`），浏览器挂载后显示按用户本地时间计算的问候；问候规则本身有单元测试。

**允许改**：`apps/learn/src/lib/learn.ts`、`apps/learn/src/components/home/HomeView.tsx`；新增 `apps/learn/src/lib/greeting.test.ts`。

**步骤**

1. 在 `learn.ts` 里把规则抽成纯函数 `greetingForHour(hour: number): string`，分段与现在完全一致：`<5 夜深了`、`<11 早上好`、`<13 中午好`、`<18 下午好`、其余 `晚上好`。保留 `greeting(now)` 作为 `greetingForHour(now.getHours())` 的包装，避免其他调用方受影响（先 `grep -rn "greeting(" apps/learn/src` 确认只有 HomeView 用）。
2. 新增 hook `useGreeting()`：`useSyncExternalStore(noop订阅, () => greetingForHour(new Date().getHours()), () => '你好')`。
3. `HomeView.tsx` 两处改为使用 `useGreeting()` 的返回值。
4. `greeting.test.ts`：断言 0、4、5、10、11、12、13、17、18、23 点的结果。

**不得退化**：首页其余内容与布局不变；问候分段规则不变。

**验证**：`pnpm --filter @xmarching/learn test`；手工以任意账号打开学堂首页，控制台无 hydration 报错，问候语正确。
**提交**：`fix(learn): 问候语改为挂载后计算，消除 SSR 时区不一致（A4）`。

---

## A5 · 直播间“同步课件”修复（比原评估说的更严重）

| 项 | 内容 |
|---|---|
| 负责线 | Claude（`apps/learn`）；服务端不改 |
| 依赖 | A0（A0-3 已格式化 `LiveRoomView.tsx`） |
| 规模 | M（约半天） |
| 守卫 | G08 → 0 |

**现状（已核实）**

- 老师端下拉框（`apps/learn/src/components/live/LiveRoomView.tsx:714-731`）的选项是：一个写死的 `DEMO_DRILL_TIMELINE_ID = '000000000028F1D2EF8A4CA504'`（第 51 行；这个 id 不存在于任何种子或脚本里），加上**全站所有课程**的 `c.id`（第 727 行 `value={c.id}`）。“同步播放”按钮（约第 735–742 行）发送 `PATCH /api/v1/live/{id}/presentation`，body 为 `{ kind: 'TIMELINE', resourceId: <所选值> }`。
- 服务端规则（`server/src/domain/ecosystem/live.ts:613-631`）：
  - `kind: 'TIMELINE'` 时，`resourceId` 必须是**已发布的时间轴 id**（`lessonTimeline.id`，`status: 'PUBLISHED'`）；
  - `kind: 'LESSON'` 时，`resourceId` 必须是**课时 id**；
  - 两种情况都要求该课时属于**本场直播绑定的课程**（`lesson.courseId === 直播.courseId`），否则返回 `NOT_FOUND`；
  - `kind: 'NONE'` 不校验资源。
  - 服务端 e2e（`server/test/live-e2e.spec.ts:411-417`）用的就是 `{ kind: 'LESSON', resourceId: <课时 id> }`。
- 所以：老师选演示项或任何课程，**PATCH 都会被服务端拒绝**（`NOT_FOUND`），按钮下方显示错误（第 779–780 行）。“暂停同步”（第 751–760 行）默认也发 `kind: 'TIMELINE'`。
- 学员端（第 180–208 行）只要 `presentation.kind !== 'NONE'` 就请求 `GET /api/v1/lessons/{resourceId}/timeline`——这个接口要的是**课时 id**；任何失败（404、无权限 403）都**静默**退回写死的 `LIVE_SYNC_DRILL_PRESET`，学员看不出课件没同步上。

**复核**：先在本地复现，确认上面的判断（服务端规则是从代码推断的，必须实测）：

1. 启动后端（`server/README.md`）和 `pnpm dev:learn`；本地库需有展示数据中的“3D 互动跟练实验室”课程（slug `interactive-drill-3d-lab`，含 `AVATAR_3D`、`DRILL_3D` 课时和已发布时间轴，见 `deploy/beijing-acceptance/populate-showcase.mjs:1699` 起）。没有就先完成 A9 后按 A9 的方式灌入本地库（**只灌本地库**）。
2. 学堂目前**没有创建直播的界面**（学堂只调 `GET /api/v1/live`，见 `apps/learn/src/lib/live.ts:66`），所以要先在后台新建：
   - 进「社区生态 › 学堂与直播 › 直播」（`/ecosystem/live`）新建一场；
   - 主讲选一个有老师身份的账号，课程选该实验室课程；
   - 再用这个老师账号在学堂 `/live` 进入直播间开播。
   - （2026-12-10 更正：原写“在学堂 `/live` 新建”；在学堂排直播见 B17。）
3. 在“同步课件控制”里分别选演示项和任一课程，点“同步播放”，记录是否报错；用学员账号进入同一直播间，看 3D 画面是否随之变化。
4. 把复现结果写进提交说明。若实测与上面判断不同，**停下**，把实测结果写到本卡末尾“发现”里，等负责人看。

**目标**

- 老师端下拉框只列**本场直播绑定课程**里带时间轴的课时（`LessonItemDto.timelineId` 非空，通常是 `AVATAR_3D` / `DRILL_3D`），外加一项“演示队形（不绑定课件）”。
- 选课时 → 发送 `{ kind: 'LESSON', resourceId: <课时 id>, positionSeconds, playing }`；选演示 → 发送 `{ kind: 'NONE', positionSeconds, playing }`。
- 区分“演示队形同步中”与“关闭课件”（服务端不改）：
  - 舞台激活条件统一为 `isPresActive = Boolean(pres && (pres.kind !== 'NONE' || pres.playing || pres.positionSeconds > 0))`（替换 `LiveRoomView.tsx:435` 与 `:490` 原有的 `pres && pres.kind !== 'NONE'`）。
  - 选“演示队形”点“同步播放” → 发 `{ kind: 'NONE', positionSeconds: syncedSeconds, playing: true }`；点“暂停同步” → 发 `{ kind: 'NONE', positionSeconds: Math.max(1, syncedSeconds), playing: false }`（保留 `positionSeconds >= 1`，避免在 0 秒暂停时与关闭课件混淆）；点“关闭课件” → 发 `{ kind: 'NONE', positionSeconds: 0, playing: false }`（使 `isPresActive === false`，照旧收起 3D 舞台）。
- 学员端：`kind === 'LESSON'` 时请求 `/lessons/{resourceId}/timeline`；拿不到（403/404）时**明确提示**“老师同步的课件你暂时无法查看（未开通或已下架），当前显示演示队形”；`kind === 'TIMELINE'`（旧数据）时不请求，同样显示提示。
- 直播没绑课程、或课程里没有带时间轴的课时：下拉只有演示项，并提示“本场直播未绑定含 3D 时间轴的课程”。

**已知取舍（2026-12-10 补充）**

- “演示队形”和“关闭课件”都用 `kind: 'NONE'`，只靠 `positionSeconds` 和 `playing` 区分。服务端不改的前提下，只能这么做。
- 但这个约定很脆：任何客户端发一个 `{ kind: 'NONE', positionSeconds: 5 }`，学员端都会亮起演示舞台。
- 所以：
  - `isPresActive` 只在 `live-presentation.ts` 里实现一次，并写测试；老师端、学员端两个调用点都用它，不许各写一份。
  - 在 `docs/handoff/frontend-requests.md` 提一条 FR：`presentation` 增加 `kind: 'DEMO'`。合入后改用它，去掉这个约定。

**允许改**：`apps/learn/src/components/live/LiveRoomView.tsx`；新增 `apps/learn/src/lib/live-presentation.ts`、`apps/learn/src/lib/live-presentation.test.ts`。
**不许改**：服务端；弹幕、签到、连麦、随堂测等其他直播功能的代码路径。

**步骤**

1. 新建 `live-presentation.ts`，放三个纯函数（便于测试）：
   - `courseSlugForSession(courses, courseId)`：从 `useCourses()`（`apps/learn/src/lib/learn.ts:77`，pageSize 100）的结果里按 id 找 slug，找不到返回 `null`。
   - `presentationOptions(lessons)`：输入 `GET /api/v1/courses/{slug}` 返回的 `lessons`，输出 `[{ value: 'demo', label: '演示队形（不绑定课件）', kind: 'NONE' }, …带 timelineId 的课时 → { value: lesson.id, label: lesson.title, kind: 'LESSON' }]`。
   - `studentTimelineSource(presentation)`：返回 `{ fetchLessonId: string | null, notice: string | null }`。
2. `LiveRoomView.tsx`：用 `useQuery` 请求本场直播课程的详情（`enabled: staff && Boolean(slug)`）；下拉框改用 `presentationOptions`；删除 `value={c.id}` 的课程列表和对 `DEMO_DRILL_TIMELINE_ID` 的 PATCH 用法（常量若只剩预设显示用途可保留）。
3. “同步播放”“暂停同步”两个按钮按所选项的 `kind` 发送 body（选演示项暂停时 `positionSeconds` 取 `Math.max(1, syncedSeconds)`）；“关闭课件”保持 `{ kind: 'NONE', positionSeconds: 0, playing: false }` 不变；老师端与学员端统一用 `isPresActive` 控制 3D 舞台显隐与秒数推算。`updatePresentation` 的 `mutationFn`（约第 367–381 行）已自动附带 `version` 和 `Idempotency-Key`，只改调用处传入的 body，不改 `mutationFn`。
4. 学员端的 `shouldFetchLessonTimeline` 与 `useQuery` 改用 `studentTimelineSource`，失败时显示提示（提示样式用页面已有的说明文字样式，不新造组件）。
5. `live-presentation.test.ts`：覆盖无课程、课程无 3D 课时、有 2 个 3D 课时三种选项；三种 `kind` 下的学员端来源与提示。

**不得退化**：直播间入场、心跳与签到、弹幕审核、连麦状态流转、随堂测、老师结束直播、课后汇总全部照旧；“关闭课件”照旧收起 3D 舞台；激活演示队形或课时回退时学员端正常显示对应 3D 队形。

**验证**

- 自动：`pnpm --filter @xmarching/learn test`、`typecheck`；`node scripts/gate.mjs --e2e=live`（服务端没改，用来确认规则没被误动）；门禁 G08 = 0。
- 手工：重复“复核”第 2–3 步：选课时后老师端不报错，学员端 3D 画面切到该课时的时间轴，“同步播放/暂停”在学员端生效；用一个**没开通该课程**的账号进入，看到上面的提示文案；选演示项，学员端显示演示队形且随播放/暂停同步。

**提交**：`fix(learn): 直播同步课件改为本课程的 3D 课时，失败时明确提示（A5）`。**回滚**：`git revert`；服务端数据中已保存的 `presentation` 不受影响。

---

## A6 · 创作中心“3D 时间轴预演”：消除“已随作品保存”的误解（过渡修复）

| 项 | 内容 |
|---|---|
| 负责线 | Claude（`apps/learn`） |
| 依赖 | A0 |
| 规模 | XS |
| 后续 | 真正支持 JSON 作品文件见 B7（跨线、需 Q7） |

**现状（已核实，原评估的“提交即丢 Bug”说法不准）**

- `apps/learn/src/components/market/StudioView.tsx:501-586` 的 `TimelinePreviewBox` 是本地预演框，文案是“粘贴时间轴 JSON 或载入示例，上架前可先校验拍点与队形走位”（第 525–527 行），本来就不保存；作品文件走上方的 `EvidencePicker`（第 466–472 行，`purpose="MARKET_ASSET"`），没有文件不能提交（第 416–417 行）。
- 更深的问题：服务端 `MARKET_ASSET` 只允许 `application/pdf` 和 `model/gltf-binary`（`server/prisma/seed/defaults.ts:193`），下载水印也只处理这两种（`server/src/domain/ecosystem/market-watermark.ts`、`market-download.ts:59`）。也就是说**目前“3D 时间轴”这类作品无法以 JSON 原生格式上架**——这是 B7 要解决的。

**目标**：创作者不会以为预演框里的 JSON 会随作品保存。

**步骤**：把预演框说明文案改为“这里只做上架前的本地校验与预览，**不会随作品保存**。作品文件请在上方上传（目前支持 PDF 拍点表、GLB 模型）。”；预演框标题旁加一个灰色小标签“仅预览”。不改任何逻辑。

**验证**：手工打开 `http://localhost:3081/learn/studio`（需创作者身份；没有就只做代码审查与截图说明）；`typecheck` 通过。
**提交**：`fix(learn): 创作中心时间轴预演标明不随作品保存（A6）`。

---

## A7 · AI 伴学：课时下拉改为用户真实在学的课时

| 项 | 内容 |
|---|---|
| 负责线 | Claude（`apps/learn`） |
| 依赖 | A0 |
| 规模 | S–M |
| 守卫 | G05 → 0 |

**现状（已核实）**

- `apps/learn/src/components/companion/CompanionView.tsx:35-39` 写死 `DEFAULT_DEMO_LESSONS`（3 个“（本机演示）”课时 id）；第 48 行默认 `lessonId = initialLessonId || DEFAULT_DEMO_LESSONS[0].id`；第 219–233 行下拉框只列这 3 个（外加从课时页带来的 `initialLessonId`）。
- 从课时页进入时带 `?lessonId=`（`apps/learn/src/components/lesson/LessonView.tsx:126`，`apps/learn/src/app/companion/page.tsx:12`）。直接打开 `/companion` 的用户会带着一个不存在的演示课时 id 发问。
- 服务端路由与契约（**两个独立接口，切勿混调**）：
  - **课时模式**：`POST /api/v1/companion/messages`（及流式 `POST /api/v1/companion/messages?stream=1`，见 `server/src/api/public/plan-live.controller.ts:351`、`server/src/api/public/companion-stream.ts:5`）绑定 `CompanionMessageInputDto`，其中 **`lessonId` 为必填字段**（不传或传空字符串均会触发 400 `VALIDATION_FAILED`），并校验用户对该课时的访问权限（`companion-sources.ts`）。
  - **通用知识模式**：虽然领域层 `server/src/domain/ecosystem/companion.ts:117` 按 `'lessonId' in input` 分支，但对外的 HTTP 入口是 **`POST /api/v1/knowledge/ask`**（`server/src/api/public/plan-companion.controller.ts:37`，绑定 `KnowledgeAskDto`：`{ message, ...(sessionId ? { sessionId } : {}) }`，`message` 最长 2000 字），返回普通 JSON `{ data: CompanionTurnDto }`（`{ id, sessionId, answer, citations, canHandoff, status }`），**不走 SSE**。
  - **转交老师限制**：`POST /api/v1/companion/handoff`（`companion.ts:358`）要求 `s.mode === 'LESSON'`，通用知识会话调用会报 `INVALID_STATE_TRANSITION`（409）。
- **正式环境的行为（2026-12-10 补充）**：
  - 正式环境默认 `COMPANION_MODE=OFF`，并且禁止 `MOCK`（`server/src/config/companion.ts:3、12`）。
  - `OFF` 时，生成回答会抛 `UPSTREAM_UNAVAILABLE`（`server/src/infra/companion-provider.ts:38-47`）。
  - 本卡在本机用 `MOCK` 验证，只能证明“流程通”，不能证明回答质量；回答质量等 D6 接通百炼后再验。

**目标**

- 下拉选项 = “不关联课时（通用问答）” + 用户在学课程的最近课时（来自 `useMyLearning(me)`，`apps/learn/src/lib/learn.ts:86`，即 `GET /api/v1/me/learning` 的 `lastLessonId` / `lastLessonTitle`，标签写成“课程名 · 课时名”）+ 从课时页带来的 `initialLessonId`（标签用该课时标题；取不到就写“当前课时”）。
- 默认：有 `initialLessonId` 用它；否则有在学课时用第一个；否则用“通用问答”（`lessonId = ''`）。
- 选中具体课时（`lessonId !== ''`）时，保持原有 `POST /api/v1/companion/messages?stream=1` SSE 流式问答与“一键转交老师”不变；选中“通用问答”（`lessonId === ''`）时，改调 `POST /api/v1/knowledge/ask`（请求体为 `{ message, ...(sessionId ? { sessionId } : {}) }`，不传 `lessonId`），底部隐藏“一键转交老师”按钮（或显示灰字说明“选择具体课时后可将对话转交本课老师”）。
- 切换下拉选项（课时 ↔ 通用问答，或课时 A ↔ 课时 B）时，必须将 `sessionId` 重置为 `null` 并清空上一会话对话轮次，避免把课时会话与通用会话的 `sessionId` 混发。
- 收到 `UPSTREAM_UNAVAILABLE`（503）时，输入框上方显示“AI 伴学暂时没有接通，可以先在课时页向老师提问”，并禁用发送按钮，不要显示成笼统的“出了点问题”。入口在没接通时整个隐藏，属于 E2。

**允许改**：`CompanionView.tsx`；可在 `apps/learn/src/lib/` 新增纯函数文件及其测试（如 `companion-options.ts`）。**不许改**：服务端；课时模式原有的 SSE 流式解析、引用展示、转交老师与配额显示逻辑。

**步骤**

1. 删除 `DEFAULT_DEMO_LESSONS`；新增纯函数 `companionLessonOptions(myLearning, initial)` 并写测试（无在学、多门课、带 initial 且不在列表中三种情况）。
2. `lessonId` 状态允许为 `''` 表示通用问答；在 `sendQuestion`（约第 69 行起）按 `lessonId` 分流：有 `lessonId` 走原 SSE 分支；`lessonId === ''` 时用 `api.post<CompanionTurnDto>('/api/v1/knowledge/ask', { message: trimmed, ...(sessionId ? { sessionId } : {}) })` 写入回答、引用与 `sessionId`，并刷新 `companion-quota` 查询。
3. 修复下拉 `onChange`（原第 221 行只调了 `setLessonId`，未重置会话）：切换选项时同步重置 `sessionId`、`turns`、`handoffResult` 与错误提示；在 `!lessonId` 时隐藏底部“一键转交老师”操作区。

**不得退化**：课时模式下的流式输出、引用来源、“一键转交老师”、用量显示；从课时页进入时自动选中该课时。

**验证**

- 自动：新测试通过；`node scripts/gate.mjs --e2e=companion`；门禁 G05 = 0。
- 手工：`minor@demo.example.test` 直接打开 `/learn/companion`，下拉只有通用问答和自己在学的课时；从任一课时页点“问 AI”，该课时被选中且流式回复、转交老师正常；切换到“通用问答”发一条消息，请求发往 `/api/v1/knowledge/ask` 并正常返回回答与引用，无 400 报错，且不显示转交老师按钮。

**提交**：`fix(learn): AI 伴学课时改为真实在学课时，支持通用问答（A7）`。

---

## A8 · 云合奏：成片可见范围与画质（跨线，含待拍板事项）

| 项 | 内容 |
|---|---|
| 负责线 | A8-S：GPT（`server/`、`contracts/`、`packages/api-types`）；A8-F：Claude（`apps/learn`） |
| 依赖 | A0；**Q3 必须先由负责人拍板**（涉及未成年人肖像与声音的可见范围） |
| 规模 | M–L |
| 顺序 | A8-S 合入并重新生成类型后，才能做 A8-F |

**现状（已核实）**

- 服务端：成片列表、详情、媒体都只给“负责人”（`server/src/domain/courses/cloud-band.ts:93-98` 的 `access(…, manage)`，列表在第 146 行对 `mixes` 传 `manage = true`）。服务端 e2e 明确断言学员取成片媒体为 403（`server/test/cloud-band-e2e.spec.ts:279`）——**这是现行规则，不是 Bug**，改它就是改规则。
- 前端：`apps/learn/src/components/camps/CloudBandPanel.tsx:71` 用 `const isLeader = mixes.isSuccess` 推断是否负责人（接口 403 就当不是），并据此隐藏成片区（第 225、278、376 行）。规则一变，这种推断就会失效。
- 画质：`server/src/infra/cloud-band-renderer.ts:84-85` 每路固定缩放到 `320×180`，第 130 行按 320/180 拼网格；单测 `server/test/cloud-band-renderer.spec.ts:74` 断言 2 路时输出 `640×180`。

**Q3 选项（默认按 ①）**：① 只有该成片里有自己音轨的团员可在线观看（不可下载），负责人照旧；② 本挑战所有团员可看；③ 维持只有负责人可看（本卡只做画质部分）。

**A8-S 步骤（GPT）**

1. 按 Q3 修改成片列表/详情/媒体的访问判断：新增“参与者”判断（该成片使用了该用户未撤回的音轨），只读；渲染（`POST cloud-band-mixes`）仍只给负责人。下载（如有）仍只给负责人。
2. 给前端一个**显式**的权限信号，不再让前端靠 403 推断。建议在挑战维度返回 `{ canManage: boolean, canViewMixes: boolean }`（具体放在哪个 DTO 由 GPT 定），走正常契约流程：`pnpm --dir server openapi:export` → `pnpm api:types` → 两者一起提交，并在 `contracts/CHANGELOG.md` 记录。
3. 画质：`cloud-band-renderer.ts` 每格尺寸按路数取：≤4 路 `640×360`（最多 2×2，整幅 1280×720），5–8 路 `426×240`（3 列，整幅 1278×720）。渲染器最多只收 8 路（第 28 行 `inputs.length > 8` 直接拒绝），所以不需要更小的档位。列数沿用第 129 行的 `Math.ceil(Math.sqrt(n))`，网格坐标（第 130 行）改用该尺寸。保持 `/tmp` 空间校验（第 45 行）不变。
4. 更新测试（这是**有意的规则变化**，提交说明写清）：
   - `cloud-band-e2e.spec.ts`：
     - 第 279 行现在断言学员取成片媒体为 403。按 Q3 ①，若该学员的音轨在这份成片里，期望改为与负责人相同（带 `Range` 时 206，见第 280–285 行）。
     - 新增两条：未参与的团员 403、非团员 403。
     - 负责人照旧可取。
     - 第 288–292 行“老师角色被撤销后发起合成 403”不变。
     - 另补一条“学员发起合成 403”。
   - `cloud-band-renderer.spec.ts:74`：2 路时期望改为 `1280×360`。
5. 验证：`node scripts/gate.mjs --scope=server --e2e=cloud-band --contract`。

**A8-F 步骤（Claude，A8-S 合入后）**

1. 删除 `const isLeader = mixes.isSuccess` 推断，改用新接口字段：`canManage` 控制合成控台，`canViewMixes` 控制“合奏成片”区。
2. 普通团员看到“全团合奏成片”只读区：只列 `READY` 的成片，播放走原有私有媒体接口；没有成片时显示“负责人合成后会出现在这里”。
3. 负责人界面保持原样。

**不得退化**：负责人上传、偏移与增益调节、合成排队与重试、撤回音轨、权利确认勾选；私有媒体仍需登录且按权限访问；未成年人相关限制（若有）不受影响。

**完成定义**：服务端 e2e、单测、契约同步、学堂手工三种身份（负责人 / 参与团员 / 未参与团员）各走一遍并在提交说明里记录结果。

---

## A9 · 展示数据脚本去掉弱口令超级管理员

| 项 | 内容 |
|---|---|
| 负责线 | GPT（`deploy/`） |
| 依赖 | A0 |
| 规模 | S |
| 守卫 | G07 → 0 |
| 风险 | **高**：该脚本设计上要在北京验收站（公网）运行 |

**现状（已核实）**

- `deploy/beijing-acceptance/populate-showcase.mjs:3` 注释与第 118–206 行：用 `argon2.hash('2026')` 给后台用户名 `admin` 设密码并赋 `SUPER_ADMIN` 角色（第 123–152 行），同时把公开站用户 `admin`（邮箱 `admin@xmarching.local`、手机号 `13800002026`）设成同一密码（第 156 行起）。
- 文件头写明用法是在北京验收站 api 容器内加 `--allow-acceptance` 运行。结合官网页脚的后台入口（A1）和登录框“如 admin”（A3），一旦在公网验收站执行，等于把超级管理员交出去。

**目标**

- 脚本不再内置任何口令。后台管理员口令取自环境变量 `SHOWCASE_ADMIN_PASSWORD`，公开站演示用户口令取自 `SHOWCASE_MEMBER_PASSWORD`；任一缺失则**拒绝运行**并提示。
- 口令校验：长度 ≥ 16，不能是 `2026`、`admin`、`password`、`12345678` 这类常见值；两个口令不能相同。
- 新建的后台管理员要求首次登录改密（使用服务端已有的“必须改密”机制，字段名以 `server/prisma/schema.prisma` 中 Admin 模型为准；`/auth/me` 返回 `mustChangePassword`）。已存在的 `admin` 管理员**不重置口令**，除非显式传 `--reset-admin-password`。
- 脚本任何输出都不打印口令。

**允许改**：`deploy/beijing-acceptance/populate-showcase.mjs`、`deploy/beijing-acceptance/README.md`（补用法）。**不许改**：脚本里素材、课程、视频、作品、门诊等灌入逻辑。

**验证**

- 只在**本地开发库**验证（`--allow-acceptance` 不要传）：不设环境变量运行 → 拒绝并提示；设合规口令运行 → 后台用新口令登录成功、被要求改密，`2026` 登录失败；重复运行幂等，且不会重置已有管理员口令。
- 门禁 G07 = 0。
- 把本地使用的新口令写进 `.local/dev-credentials.md`（不进 Git），并删除其中已失效的旧后台口令。

**提交**：`fix(deploy): 展示数据脚本改用环境变量口令并强制改密（A9）`。
**严禁**：在北京验收站运行此脚本或任何数据写入，除非负责人明确授权（见 D 阶段）。

---

## A10 · Phase A 收口验收

| 项 | 内容 |
|---|---|
| 负责线 | 最后一个完成 A 卡的 agent（Claude 或 GPT 均可） |
| 依赖 | A0–A9 全部完成（A8 若因 Q3 未定可暂缓，须在 README 索引注明） |
| 规模 | S |

**步骤**

1. 全量门禁：`node scripts/gate.mjs --e2e="live cloud-band companion curriculum market assessments checkins homework"`（需 Docker）。必须“没有倒退”。
2. 收紧基线：`node scripts/gate.mjs --write-baseline`，单独提交基线。期望守卫：G02、G03、G04、G05、G07、G08、G09 = 0。
3. 浏览器冒烟（375 宽与桌面宽各一遍）：官网首页、学堂首页、`/courses`、任一课时页、`/companion`、`/live`、`/me`；后台登录页与运营台。控制台无报错。
4. 更新：README §7 索引、`docs/handoff/build-tracker.md` 对应行（只写事实和提交号）。
5. 在 README §7 末尾写一句 Phase A 结论：做了什么、还剩什么（如 A8 待 Q3）。

---

## 发现（执行中追加，不要删）

- （格式：日期 · 卡号 · agent · 发现内容 · 建议）
- 2026-12-10 · A0-6 · Claude · 没有用卡里建议的 keyed state：它会让翻回原页时旧勾选重新出现，而且 `setSelected` 不是稳定引用，会多出一条 exhaustive-deps 警告（9 → 10）。改用 React 文档推荐的“渲染期比较前值后清空”（`e8bcef1`）。
- 2026-12-10 · A2 · Claude · `session.ts` 里的 `noopSubscribe` 与 `useSyncExternalStore` 仍被 `useSiteLocale()` 使用，所以保留，没有按卡删除（`9929059`）。
- 2026-12-10 · A5 · Claude · “暂停”改为暂停**当前**课件，没有按卡切回 `NONE`，否则老师一暂停，学生画面就跳回演示队形。演示队形目前以 `NONE` 加播放状态表达，已提 FR-58，请后端加 `kind: 'DEMO'`（`b657ddc`）。
- 2026-12-10 · A0-7 · pi · 后台课时接口多返回的 `liveSessionId` 选择“服务端不返回”，没有补进 DTO。总控核对过：后台 `Fields.tsx`、`CommunityPage.tsx`、`EventOperationsPage.tsx` 和学堂 `ClinicSubmitView.tsx` 用的是活动、门诊的同名字段，与课时无关，没有消费者受影响（`ff08e72`）。
- 2026-12-10 · A0-4 · dsh＋Claude · dsh 写特征测试时发现，`formatShape` 的抽稀会留下 25 个点，三位数坐标时正好 204 字，超过后端每条 200 字的限制，老师画一笔稍长的线，整条点评就存不上。已修（`3a4507d`），并补了 5 个测试。
- 2026-12-10 · A9 · pi · `populate-showcase.mjs` 的门诊灌入循环引用了未声明的 `cs`（`fa7efbf` 引入），脚本跑到这里就会抛 ReferenceError，展示数据只灌一半。已派追加修复，**D2 开工前必须合入**。另外，口令校验发生在加载 `server/.env` 之前，两个口令只能从 shell 环境传入。
- 2026-12-10 · A0-8/A10 · Claude · 本机 Docker 未运行，磁盘只剩约 1.8 GiB，所以 server.e2e、A9 本地库验证、浏览器冒烟都没做。基线只收紧了能跑的部分（`beadffa`），e2e 一项仍沿用 12-09 的结果。
