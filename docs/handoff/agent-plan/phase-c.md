# Phase C：官网学堂页转化、后台“一人可运营”、补测试

> 先读 [README](README.md) §3、§5。本阶段依赖 A0（门禁绿）；C3–C6 属于 GPT 线（`apps/admin`），C1、C2、C8 属于 Claude 线，C7 跨线且可选。
> 行号以 2026-12-09、HEAD `fa7efbf` 为准，动手前用 grep 复核。

| 卡 | 标题 | 负责线 | 依赖 | 规模 | 决策 |
|---|---|---|---|---|---|
| C1 | 官网 `/learning` 改为学堂展示与转化页 | Claude | A0；建议在 D2 之后截图验收 | M | — |
| C2 | 品牌写法统一、小字对比度达标 | Claude（web、learn）＋GPT（admin） | A0 | M | Q8 |
| C3 | 后台首页改为运营台，合并新旧待办 | GPT | A0 | M | — |
| C4 | 后台 17 个一级菜单重组为 7 个一级域，不丢任何页面 | GPT | A0、C3 | M | — |
| C5 | 课程工坊时间轴编辑旁加 3D 实时预览 | GPT | A0（建议在 B8 之后） | M | — |
| C6 | 后台主题色对齐前台、隐藏未完成的英文切换 | GPT | A0 | S | — |
| C7 | （可选）按服务端权限恢复“管理后台”快捷入口 | GPT → Claude | A1、A2 | S–M | Q1 |
| C8 | 学堂单元测试补齐到 ≥ 10 个文件 | Claude | A0 | M | — |

---

## C1 · 官网 `/learning` 改为学堂展示与转化页

| 项 | 内容 |
|---|---|
| 负责线 | Claude（`apps/web`） |
| 依赖 | A0 |

**现状（已核实）**

- `apps/web/src/app/[locale]/learning/page.tsx` 主体是课程表（第 91 行 `<CourseTable />`）、活动区（第 92 行起）和底部区（第 154 行起），没有展示学堂的核心体验。
- `apps/web/src/components/learning/CourseTable.tsx:18`：没有课程的格子显示“筹备中”（`coursePreparing`），数据少时满屏“筹备中”。
- `apps/web/src/components/learning/ArticleTile.tsx:59` 在日期后直接显示时区字符串 `· {activity.timezone ?? 'Asia/Shanghai'}`。
- 官网不依赖 `@xmarching/timeline` 或 three.js（`apps/web/package.json`）。
- 表里出现“第 5 批 · 八拍与队形（演示）”这类旧测试数据，是**数据问题**（D2），不是代码问题。

**目标**

1. 首屏：一句话价值主张 + 三张体验卡（① 3D 队形“我的位置”跟走；② 老师逐拍画圈 + 语音点评；③ 打卡印章册与参演卡）+ 主按钮“进入学堂免费试练”（跳学堂首页，地址用现有学堂入口的写法，不新写死域名）。三张卡用**静态图或短视频**（素材放 `apps/web/public/`，先用 `docs/showcase-videos/` 与日场素材里已有的），**不要**为此把 3D 包引进官网。
2. 课程目录只展示已上架课程的卡片；整行都没有课程的方向不显示；全部没有时显示一句“课程陆续上架中”和学堂入口。
3. 活动时间不再显示原始时区字符串：中文显示“北京时间”，其他语言用对应译法（新增文案键，8 种语言都要有）。

**允许改**：`learning/page.tsx`、`components/learning/*`、`apps/web/messages/*.json`（新增键）、`apps/web/public/` 素材。
**不许改**：活动报名表单（`EnrollmentForm.tsx`）的字段与提交流程、文章详情页、站点导航结构。

**不得退化**：8 种语言都能打开且无缺失文案（`messages.test.ts`）；页面 SEO 元数据；活动报名流程；手机 375 宽无横向滚动。

**验证**：`pnpm --filter @xmarching/web test`；8 种语言各打开一次 `/{locale}/learning` 截图（README 约定的“八语扫描”）；`ArticleTile` 的时间显示写一个测试（中文显示“北京时间”）。

---

## C2 · 品牌写法统一、小字对比度达标

| 项 | 内容 |
|---|---|
| 负责线 | Claude（`apps/web`、`apps/learn`）；GPT（`apps/admin` 中的同类文案） |
| 依赖 | A0 |
| 决策 | Q8（默认用户可见处统一写作 `XMarching`） |

**现状（已核实）**

- 用户可见文案里三种写法并存（粗略统计 `apps/web/messages`、`apps/web/src`、`apps/learn/src`、`apps/admin/src`，排除包名与域名）：`xmarching` 约 42 处、`Xmarching` 约 41 处、`XMarching` 约 24 处。学堂根布局标题是 `XMarching 学堂`。
- 藤黄深 `#c48a16`：`apps/web/src/app/globals.css:15`（`--color-brass`）、`:36`（`--color-teng-deep`），`apps/learn/src/app/globals.css:23`（`--color-teng-deep`）。它在白底上的对比度只有 **3.0:1**，12 px 小字要求 ≥ 4.5:1。两个应用里引用这两个变量的地方约 92 处（含装饰用途）。

**做法**

1. 品牌：只改**用户能看到的文字**（文案 JSON、页面上的字符串、`<title>`、alt 文本）。**不改**：包名 `@xmarching/*`、域名、Cookie 名、存储键、API 路径、代码标识符、`X-Requested-With` 头的值。先列清单（文件 · 原文 · 新文）写进提交说明，再改。
2. 对比度：新增文字专用变量 `--color-teng-text: #8a5f0b`（白底 5.64:1），只把**用作 14 px 以下文字颜色**的地方换成它；装饰线、大号标题、图标、背景保持 `#c48a16` 不变。逐处判断，不要全局替换。
3. 在两个应用的 `globals.css` 里给新变量加注释说明用途。

**验证**：改动处截图前后对比；用浏览器开发者工具的对比度检查抽查 10 处小字；8 语扫描。

---

## C3 · 后台首页改为运营台，合并新旧待办

| 项 | 内容 |
|---|---|
| 负责线 | GPT（`apps/admin`，如需接口则含 `server/`） |
| 依赖 | A0 |

**现状（已核实）**：`apps/admin/src/App.tsx:93` 把 `'/'` 指向 `DashboardPage`（只统计旧模块）；新生态的认证、举报、问询、AI 转交等待办在 `'/ecosystem/operations'`（`App.tsx:97`，`OperationsPage`），菜单里埋得深。

**目标**：登录后台默认进入运营台；运营台的待办来源加上旧模块（报名、订单、留言）的待处理计数；原仪表盘移到 `/dashboard` 并在菜单保留入口；`/ecosystem/operations` 旧地址继续可用（重定向或同页）。

**不得退化**：运营台的权限判断（`ecosystem_operations:read/write`）、快捷键、批量操作（A0-6 改过的勾选逻辑）；`FunctionGuide.test.ts`（每个菜单目的地恰好一个说明）。

**验证**：`pnpm --filter @xmarching/admin test`；无运营权限的账号登录后不报错、看到自己有权限的首页。

---

## C4 · 后台 17 个一级菜单重组为 7 个一级域，不丢任何页面

| 项 | 内容 |
|---|---|
| 负责线 | GPT（`apps/admin`） |
| 依赖 | A0、C3 |

**现状（已核实）**：`apps/admin/src/menu.tsx` 共 17 个一级菜单、81 个叶子页面（用 `menuLeaves()` 实测；评估里的“97 项”把分组节点也算进去了）。第一个一级菜单“社区生态”（第 35 行）下有 4 个二级分组共 31 页，其中“学堂与直播”（第 40 行）6 页；下方另有旧的“学习交流”（第 266 行）8 页。`menu.tsx` 导出了 `menuLeaves()`，`apps/admin/src/pages/FunctionGuide.test.ts` 用它断言每个菜单目的地都有且只有一个说明。

**目标**：7 个一级域（建议：运营台 / 官网与内容 / 赛事与成绩 / 学堂与直播 / 社区与档案 / 交易与财务 / 系统与权限），“学习交流”并入“学堂与直播”。只改分组和显示名，**叶子路径一个都不改**。

**先写守卫测试再动菜单**：新增 `apps/admin/src/menu.test.ts`，把当前 81 个 `menuLeaves()` 路径冻结成常量数组，断言重组后集合完全相等（顺序可变）。这个测试先在旧菜单上跑通并提交，再改菜单。

**不得退化**：权限过滤（`permissions.test.ts`）、`FunctionGuide.test.ts`、所有书签地址可打开。

---

## C5 · 课程工坊时间轴编辑旁加 3D 实时预览

| 项 | 内容 |
|---|---|
| 负责线 | GPT（`apps/admin`）；如需改 `packages/timeline` 的导出，先在 `frontend-requests.md` 与 Claude 约定 |
| 依赖 | A0；建议在 B8 之后 |

**现状（已核实）**：`apps/admin/src/ecosystem/CurriculumPage.tsx:166-174` 只有 JSON 文本框和“JSON 格式有误”提示；后台目前不依赖 `@xmarching/timeline`。

**目标**：JSON 合法时，右侧（窄屏在下方）显示 3D 队形预览，可播放/暂停/拖动进度；JSON 不合法时预览区显示错误原因而不是空白。three.js 相关代码**按需加载**（动态 import），不能让后台首屏包体积明显变大（提交说明写构建前后主包体积）。

**要点**：在 `apps/admin/package.json` 加 `"@xmarching/timeline": "workspace:*"`，连同 `pnpm-lock.yaml` 一起提交（README 约定谁加依赖谁提交锁文件）。

---

## C6 · 后台主题色对齐前台、隐藏未完成的英文切换

| 项 | 内容 |
|---|---|
| 负责线 | GPT（`apps/admin`） |
| 依赖 | A0 |

**现状（已核实）**：`apps/admin/src/App.tsx:208` `colorPrimary: '#1F4B6E'`，与前台日场色板不是同一套；`apps/admin/src/AdminLayout.tsx:66-69` 有中英切换按钮，但英文约一半未翻译。

**目标**：主色与前台日场色板的藏青（`apps/web/src/app/globals.css:10` 中 `--color-navy: #1a3a5c`；强调色如需引用可对齐 `:13` `--color-accent: #d6402e`，同值另见 `:33` `--color-zhu`）一致，按钮、链接、选中态随之统一；英文切换按钮默认隐藏，仅当 `VITE_ADMIN_ENABLE_EN=true` 时显示（`apps/admin/.env.example` 补说明）。

**不得退化**：已存的语言偏好（如果之前选了英文，隐藏后应回到中文且不报错）。

---

## C7 · （可选）按服务端权限恢复“管理后台”快捷入口

| 项 | 内容 |
|---|---|
| 负责线 | C7-S：GPT（`server/`、契约、类型）；C7-F：Claude（`apps/web`、`apps/learn`） |
| 依赖 | A1、A2；只有 Q1 选“需要快捷入口”时才做 |

**做法**：服务端在 `GET /api/v1/me` 返回新字段 `adminPortal: boolean`——当该用户已验证的邮箱对应一个**启用中**的后台管理员时为 true（规则由 GPT 定并写进契约说明）。前端仅当 `me.adminPortal === true` **且**配置了 `NEXT_PUBLIC_ADMIN_ORIGIN` 时，在用户菜单（不是页脚）显示入口；地址只取环境变量，不做任何域名推导。未成年人永远不显示。

**验证**：服务端 e2e 覆盖 true/false/未成年三种；前端手工三种账号核对；门禁 G02、G03、G09 仍为 0。

---

## C8 · 学堂单元测试补齐到 ≥ 10 个文件

| 项 | 内容 |
|---|---|
| 负责线 | Claude（`apps/learn`） |
| 依赖 | A0（A0-4 已有 2 个） |
| 守卫 | G13 ≥ 10 |

**目标**：优先覆盖纯函数（不需要渲染组件）：`lib/homework.ts`（`isPastDue`、`dueText`）、`lib/teach.ts`（`beijingInputToIso`、`beijingInputAfter`）、`lib/pay.ts`（`yuan`）、`lib/matching.ts`（`money`）、`lib/events.ts`（`deadlineText`、`daysFrom`、`calendarDaysLeft`）、`lib/records.ts`（`allowed`）、`lib/region.ts`（`regionName`），以及 A/B 阶段新增的 `live-presentation`、`companion-options`、`practice`、`rhythm`、`greeting`。全部用显式时间戳，不依赖本机时区；只写特征测试，发现疑似 Bug 记到“发现”里，不在本卡修。

---

## 发现（执行中追加，不要删）

- （格式：日期 · 卡号 · agent · 发现内容 · 建议）
