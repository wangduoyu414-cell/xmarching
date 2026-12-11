# Phase B：学堂按角色收敛，核心交互做实

> 先读 [README](README.md) §3、§5。Phase A 的 A0 必须已完成（门禁是绿的）；其余 A 卡不阻塞本阶段，除非卡里写了依赖。
> 行号以 2026-12-09（HEAD `fa7efbf`、A0-3 格式化之前）为准；格式化后可能偏移几行，一律以“复核命令”的 grep 结果为准。
> 本阶段允许新增**有明确说明**的依赖（只有 B5 路线 B 会用到）；其他卡不加依赖。

| 卡 | 标题 | 负责线 | 依赖 | 规模 | 决策 |
|---|---|---|---|---|---|
| B0 | 设备自检与延迟校准（B5、B6、B9 的前置） | Claude | A0 | M | — |
| B1 | 统一确认弹层，替换 20 处原生确认框 | Claude | A0 | M | — |
| B2 | 学堂首页按身份分层 | Claude | A0 | M | — |
| B3 | “我的”页与赛事页减负 | Claude | A0、A2 | M | — |
| B4 | 课时页重排、上一节/下一节、课程与课时动态标题 | Claude | A0 | M | — |
| B5 | 摄像头跟练改为“跟练镜”，去掉假分数 | Claude（+GPT 后台文案、可选指标白名单） | A0、B0 摸底 | M | Q2 |
| B6 | 8 拍节奏评测做实（含“保存必定失败”的修复） | Claude | A0、B0 | M–L | — |
| B7 | 3D 时间轴作品可用 JSON 原生格式上架 | GPT → Claude | A0、A6 | L | Q7 |
| B8 | 3D 队形点位编辑器 v1 | Claude（+GPT 后台嵌入） | A0、B7 | XL | — |
| B9 | 云合奏带节拍器在线跟录，按“对齐拍”自动对齐 | GPT → Claude | A0、A8、B0 | L | — |
| B10 | 老师点评提效：慢放与“保存并批下一份” | Claude | A0 | S–M | — |
| B11 | 直播间诚实分级 | Claude | A0、A5 | S | Q4 |
| B12 | 命名与文案统一、教师工作台状态进地址栏、桌面对齐 | Claude | A0、A2 | M | — |
| B13 | 被规则挡住时说清原因 | Claude | A0 | S | — |
| B14 | 3D 示范员如实定位为“节拍与站位示意” | Claude（+GPT 后台说明） | A0；排在 B4、B5 之后 | S | — |
| B15 | 老师一键把通知发到班级群 | Claude | A0 | S–M | — |
| B16 | 学堂里的版主审核台 | GPT → Claude | A0 | M | Q10 |
| B17 | 老师在学堂排直播、指定助教 | Claude | A0（建议 A5、B11 之后） | M | — |

B0、B13–B17 是 2026-12-10 根据体验评审新增的；同日 B5、B6、B8、B9、B11、B3 也有更正，各卡内标了日期。

---

## B0 · 设备自检与延迟校准（B5、B6、B9 的前置，2026-12-10 新增）

| 项 | 内容 |
|---|---|
| 负责线 | Claude（`apps/learn`） |
| 依赖 | A0 |
| 规模 | M |
| 后续 | 负责人用两台手机跑一遍，结果写进 D5 的“摸底”一节；B5、B6、B9 等这份结果出来再开工 |

**为什么先做**：

- 跟练镜（B5）、8 拍评测（B6）、云合奏跟录（B9）都依赖摄像头、麦克风、`AudioContext`、`MediaRecorder`。
- 这些在 iOS 微信和安卓微信里的表现与桌面 Chrome 差别很大，而 D5 真机测试排在发布之后。
- 不先摸清，三张卡可能做完才发现在微信里用不了。

**现状（已核实）**：

- 学堂没有任何设备检测或延迟校准；节奏评测直接开麦（`AssessmentPanel.tsx:246`），云合奏只能上传现成文件。
- 学堂没有任何音频相关依赖（`apps/learn/package.json`）。

**目标**：新页面 `/learn/device-check`（`apps/learn/src/app/device-check/page.tsx`），课时页的“跟练工具”和云合奏面板里都有入口，也能单独打开。页面分 4 步，每步给出“通过 / 不通过 / 不支持”和一句人话说明。

1. **能力检测**（不需要授权）：
   - `navigator.mediaDevices.getUserMedia` 是否可用；
   - `MediaRecorder` 是否可用，以及 `isTypeSupported` 对 `audio/webm;codecs=opus`、`audio/mp4`、`video/webm`、`video/mp4` 的结果；
   - `AudioContext` 与 `audioWorklet` 是否可用；`AudioContext.baseLatency`、`outputLatency` 有值就显示；
   - WebGL 是否可用。
2. **摄像头与麦克风**：
   - 用户点按钮后才申请权限；摄像头显示镜像小画面，麦克风显示音量条；离开页面立刻释放。
   - 未成年人仍走现有的同意流程：复用 `AssessmentPanel` 读取 `/api/v1/me/assessment-consents` 的写法，不新造同意逻辑。
3. **延迟校准**：测“往返延迟”，即手机发出声音到麦克风收到声音的总时间。
   - **外放（默认）**：手机外放 8 声短促的“嗒”，同时录音；找出每声回声的起点，往返延迟 = 回声起点 − 发声时刻，取中位数。
   - **蓝牙耳机**：声音不经过外放，回声测不到。改用“跟拍点按”：放 8 拍节拍，用户跟着点屏幕，取点按时刻与拍点之差的中位数，作为输出延迟的估计。同时提示“蓝牙耳机延迟大，评测和跟录建议换有线耳机”。
   - **存储**：结果按“设备 + 输出方式（外放 / 有线 / 蓝牙）”存在本机 `localStorage`，键名 `xm.audioLatency.v1`，不上传。
4. **回环自测**：
   - 校准后再外放 8 声，把回声当成“击打”，用 B6 的同一套算法算偏差。
   - 扣掉校准值后，平均偏差应在 ±10 ms 内、标准差 ≤ 5 ms。
   - 页面给出结论：“本机评测精度：好 / 一般 / 不建议评测”。

**实现要点**

- **关掉浏览器对收音的处理**：`getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })`。
- **录音用 `AudioWorklet`**：
  - 处理器文件放 `apps/learn/public/worklets/capture-processor.js`；
  - 加载地址要带 basePath：`audioCtx.audioWorklet.addModule('/learn/worklets/capture-processor.js')`；
  - 不支持 `audioWorklet` 时退回 `ScriptProcessorNode`，并在结果里标出来。
- **发声排进时间线**：用 `osc.start(t)` 按 `AudioContext` 的时间排程，不要用定时器“到点再发”。
- **纯函数与测试**：
  - 找起点、算中位数放 `apps/learn/src/lib/rhythm.ts`（B6 接着用）。本卡先写 `detectOnsets` 与 `median`，配测试：合成信号（底噪加已知位置的短脉冲），检测误差 ≤ 3 ms。
  - 校准值的读写放 `apps/learn/src/lib/audio-calibration.ts`，配测试。
- **iOS 限制**：`AudioContext` 必须在用户点击里创建或 `resume()`，所以每一步都由按钮触发。
- **手机上测要用 HTTPS**：摄像头和麦克风只在 HTTPS 或 `localhost` 下可用，手机用 `http://<局域网 IP>` 打开会被浏览器直接拒绝。可选做法：
  - 本机开发服务开 HTTPS，并在手机上信任本机证书。先查 `apps/learn/node_modules/next/dist/docs/` 里 `next dev` 的 HTTPS 选项；
  - 负责人自备 HTTPS 地址转发到本机（属于外部服务，由负责人决定）；
  - 等 D4 之后在北京验收站（HTTPS）测。

**允许改**：上面列出的新页面、`lib` 文件、测试，以及 `public/worklets/` 下的处理器；在课时页“跟练工具”区和 `CloudBandPanel.tsx` 各加一个“设备自检”链接，只加链接，不动其他逻辑。
**不许改**：同意与授权流程；服务端。不新增依赖。

**不得退化**：现有跟练与评测照常可用（本卡不改它们的逻辑）；摄像头画面和麦克风声音不离开设备。

**验证**

- 自动：`rhythm.ts`、`audio-calibration.ts` 的测试；`pnpm --filter @xmarching/learn test`、`typecheck`。
- 手工：桌面 Chrome 用外放、有线耳机各跑一遍，回环自测显示“好”。
- 摸底（负责人）：iPhone 微信、安卓微信按上面的 HTTPS 做法打开自检页，把 4 步结果截图填进 `docs/handoff/agent-plan/device-test-2026-12.md` 的“摸底”一节。

---

## B1 · 统一确认弹层，替换 20 处原生确认框

| 项 | 内容 |
|---|---|
| 负责线 | Claude（`packages/community-ui`、`apps/learn`、`apps/web`） |
| 依赖 | A0；要改 `LiveRoomView.tsx`、`CloudBandPanel.tsx` 等，不能与 A5、A8-F、B9、B11 同时进行 |
| 守卫 | G01：20 → 0 |

**现状（已核实）**：`window.confirm(` 共 20 处。微信内置浏览器的原生确认框顶部会露出域名、样式无法控制，而且用在付款、结算、毕业、结束直播这类关键动作上。位置：

- `apps/learn/src/components/`：`records/ClaimView.tsx:194`、`matching/DealView.tsx:209/241/276`、`matching/RequestDetail.tsx:186/199`、`records/ResumeView.tsx:355`、`opportunities/OpportunitiesView.tsx:362`、`records/CreditsView.tsx:150`、`org/OrgCenterView.tsx:548/614`、`org/OrgAdmin.tsx:232/327`、`opportunities/Postings.tsx:104`、`camps/CloudBandPanel.tsx:352`、`live/LiveRoomView.tsx:574`、`teach/GraduationPanel.tsx:217`、`community/QuestionView.tsx:403`、`children/ChildDetail.tsx:270`
- `apps/web/src/components/registration/MyRegistrations.tsx:122`

**复核命令**：`grep -rn "window\.confirm(" apps/learn/src apps/web/src`

**目标**：一个共用的确认弹层，返回 `Promise<boolean>`，手机宽度下是底部抽屉、桌面是居中对话框；20 处全部替换，**每处的确认文案、确认后的动作、取消后的行为与原来完全一致**。

**做法**

1. 在 `packages/community-ui/src/` 新增 `ConfirmDialog.tsx` 与 `useConfirm.ts`（这个包官网和学堂都在用，属于 Claude 线）：
   - `const confirm = useConfirm(); const ok = await confirm({ title, body?, confirmText?, cancelText?, tone?: 'default' | 'danger' })`。
   - 需要一个挂在应用根部的 `ConfirmProvider`；学堂挂在 `apps/learn/src/app/layout.tsx` 的现有 Provider 链里，官网挂在 `apps/web` 根布局的客户端 Provider 里（先读现有 Provider 结构，不要新建并列的根）。
   - 无障碍：`role="alertdialog"`、`aria-modal`、打开时焦点落在“取消”、Esc 等于取消、焦点锁在弹层内、关闭后焦点回到触发按钮。
   - 样式只用两个应用已有的设计变量（颜色、圆角、字号），不新增颜色。
2. 逐处替换：`if (!window.confirm('…')) return;` → `if (!(await confirm({ title: '…' }))) return;`。原调用在同步函数里的，把该处理函数改成 `async`，确认后的逻辑顺序不变。危险动作（删除、结束直播、毕业、退款、撤回）用 `tone: 'danger'`。
3. 给 `useConfirm` 写单元测试（`packages/community-ui/src/useConfirm.test.tsx`）：确认返回 true、取消/Esc 返回 false、连续两次调用按顺序处理。

**不得退化**：20 个动作各自的接口调用、成功提示、错误提示、列表刷新完全不变；取消时不发任何请求。

**验证**

- 自动：`pnpm --filter @xmarching/community-ui test`；门禁 G01 = 0。
- 手工：每处至少点一次“取消”和一次“确认”（提交说明里附 20 行的核对清单：文件 · 动作 · 取消 OK · 确认 OK）。必须在 375 宽度下看一次底部抽屉样式。

---

## B2 · 学堂首页按身份分层

| 项 | 内容 |
|---|---|
| 负责线 | Claude（`apps/learn`） |
| 依赖 | A0；与 A4 同改 `HomeView.tsx`，不要同时进行 |

**现状（已核实）**：`apps/learn/src/components/home/HomeView.tsx:234-236` 只为 `STUDENT`（`StudentToday`）、`PARENT`（`ParentToday`）和教学组（`TEACHING`，第 37–44 行：`TEACHER`、`COACH`、`CHOREOGRAPHER`、`ARRANGER`、`EXPERT`、`JUDGE`）渲染“今天”区块。身份共 11 种（`PersonaDto.persona`）：另外的 `PERFORMER`、`ORG_MEMBER`、`ENTHUSIAST` 只看到推荐课程。老师区块（`TeacherToday`，约第 465 行起）只显示待点评数量（`GET /api/v1/manage/homework-submissions`）。
注：原评估说“专家首页只有推荐课程”不对，`EXPERT` 已在教学组里。

**目标**：每种身份进首页先看到 1–3 件“今天要做的事”，其余收进“更多”。只用**现有接口**；某个区块需要的接口不存在，就不做该区块并在本卡“发现”里记一条 FR（写进 `docs/handoff/frontend-requests.md`），**不许造假数据或写死示例**。

| 身份 | 首屏区块 | 可用接口（已在契约中） |
|---|---|---|
| 教学组 | 待点评作业数（已有）＋待批请假＋学生转交提问 | `GET /api/v1/manage/homework-submissions`（待点评作业）；`GET /api/v1/me/leave-requests?scopeId=<teamId>&status=PENDING`（老师按乐团查待批请假，复用 `apps/learn/src/components/teach/LeaveInbox.tsx:13` 现有写法）；`GET /api/v1/me/companion-handoffs`（学生从 AI 伴学转交老师的待回复提问，复用 `apps/learn/src/components/teach/CompanionHandoffsPanel.tsx:26` 现有写法） |
| PERFORMER | 本季招募机会、我的参演卡 | `GET /api/v1/opportunities`、`GET /api/v1/me/participation-cards` |
| ORG_MEMBER | 机构需求收件箱新询单 | `GET /api/v1/org-center/{orgId}/requests`（机构 id 从“我的机构”取，先读 `apps/learn/src/components/org/` 现有写法） |
| ENTHUSIAST / 无乐团 | 接着学＋社区热门问答 | `GET /api/v1/me/learning`、`GET /api/v1/questions` |

**做法**：若 B3 已完成，先把 `HomeView.tsx` 的 `TEACHING` 换成从 `apps/learn/src/lib/persona-groups.ts` 导入。每个身份一个组件（`PerformerToday`、`OrgToday`、`EnthusiastToday`），沿用 `StudentToday` 的卡片样式与骨架屏、空状态、错误状态写法；在第 234–236 行旁按 `persona` 分派。区块各自独立请求、互不阻塞，单个失败只影响该区块。

**不得退化**：学生、家长、老师现有区块的内容与顺序；推荐课程区；未登录首页。

**验证**：用 4 个身份各看一次首页（演示库里没有的身份，用 `/start` 页给测试账号添加身份）；`pnpm --filter @xmarching/learn test`；新组件里的纯计算（如排序、截断）抽成函数并写测试。

---

## B3 · “我的”页与赛事页减负

| 项 | 内容 |
|---|---|
| 负责线 | Claude（`apps/learn`） |
| 依赖 | A0、A2（A2 改过 `MeView.tsx`） |

**现状（已核实）**

- `apps/learn/src/components/me/MeView.tsx` 共 8 组：身份（第 99 行）、工作台入口（144）、我的学习（166）、履历与档案（198）、伴学与共练（223）、对接与市场（246，**只有这一组**用 `!me.isMinor` 隐藏）、学堂设置（270）、账号与官网（292）。13 岁学员能看到 20 多个入口。
- 赛事页 `apps/learn/src/components/events/EventsHome.tsx:90` 对**所有已登录用户**渲染 `<InquiriesPanel />`（成绩问询）；问询按服务端规则只对“已认证领队”有效（`InquiriesPanel.tsx:31-32` 注释）。
- 同一文件的 `EventCard`（约第 107–170 行）对所有成员显示截止提醒（≤ 3 天时标红 `text-zhu` 并带闹钟图标）和赛季清单“下一项”，这些多是领队要办的事，学生看到的是别人的待办。
- “教学组”有两套定义：`HomeView.tsx:37-44` 的 `TEACHING`（6 种身份），`MeView.tsx:46` 只认 4 种（`TEACHER`、`COACH`、`EXPERT`、`JUDGE`）。

**目标**

- 未成年人（`me.isMinor`）首屏只保留 5 项：我的学习、打卡印章（`/checkin`）、参演卡（`/me/participation-cards`）、家长绑定（现有 `GuardianInvite` 组件）、隐私设置（`/me/privacy`）；其余收进默认折叠的“更多成长档案”。“对接与市场”继续对未成年人隐藏。
- 成年人按身份排序：教学组把“工作台入口”放第一；其他身份保持现有顺序。
- **档案类入口各加一行人话说明**（2026-12-10 补充：这几种“记录”名字相近，中学生分不清）：
  - 打卡与印章册：每天练习打卡攒的印章。
  - 参演卡：参加过的每场演出一张。
  - 认证与学时：考过的认证和累计学时。
  - 我的履历：可以导出给学校、乐团看的个人经历。
  - 年度回顾：每年自动生成的一页总结。
  - 署名确认：别人把你写进作品或成绩时，要你确认一下。
  - 说明文字集中放在一个常量里，并在测试里锁住；措辞负责人可以改。
- 赛事页：`InquiriesPanel` 只对教学组身份显示；非教学组身份的 `EventCard` 把截止提醒改为普通灰字（不标红、不带闹钟图标），不显示清单“下一项”，进度条保留；教学组照旧。
- 新建 `apps/learn/src/lib/persona-groups.ts`，导出 `TEACHING_PERSONAS`（以 `HomeView.tsx` 的 6 种为准）和 `isTeaching(persona)`，配测试；本卡在 `MeView.tsx`、`EventsHome.tsx` 里改用它。`HomeView.tsx` 留给 B2 切换，避免与 A4、B2 同时改一个文件。

**允许改**：`MeView.tsx`、`EventsHome.tsx`；新增 `persona-groups.ts` 及测试。**不许改**：`InquiriesPanel.tsx` 内部逻辑、赛事详情页、服务端。

**不得退化**：所有入口仍可从“更多”到达，链接地址不变；`GuardianInvite` 的显示条件（第 140 行）不变；退出登录、切换语言等账号操作不变。

**验证**：`minor@demo.example.test` 与 `approved@demo.example.test` 各截一张 375 宽首屏图放进提交说明；写一个测试锁住“未成年人首屏 5 项”的入口清单（把清单抽成常量导出再测）。

---

## B4 · 课时页重排、上一节/下一节、课程与课时动态标题

| 项 | 内容 |
|---|---|
| 负责线 | Claude（`apps/learn`） |
| 依赖 | A0；本卡之后 B5 还要改同一个 `LessonView.tsx`（见 README §7 文件冲突） |

**现状（已核实）**

- `apps/learn/src/components/lesson/LessonView.tsx`：主栏是播放器 → 标题 → `AssessmentPanel`（第 134 行，内含较长的隐私说明与自测面板）；“课程目录与要领”在侧栏（第 144 行起），要领/常见错误组件在第 257 行起。手机上要领被挤到自测面板下面。课程目录在侧栏里有，但没有显式的“上一节 / 下一节”按钮。
- `apps/learn/src/app/lessons/[id]/page.tsx`、`apps/learn/src/app/courses/[slug]/page.tsx` 都是薄的服务端组件，没有 `generateMetadata`；根布局 `apps/learn/src/app/layout.tsx:13` 的 `title` 是 `{ default: 'XMarching 学堂', template: '%s · XMarching 学堂' }`。所以分享到微信的卡片看不出是哪门课。
- 课时详情接口 `GET /api/v1/lessons/{id}` 在契约里是公开的（`security: []`），课程详情 `GET /api/v1/courses/{slug}` 返回 `lessons`（含顺序、`kind`、`accessAllowed`）。

**目标**

1. 课时页（手机与桌面同一顺序）：播放器 → 上一节/下一节条 → 要领与常见错误 → 折叠的“跟练工具”（跟练镜 / 8 拍评测 / 问 AI）。隐私说明保留在跟练工具展开后的第一屏。
2. 上一节/下一节按课程详情里的课时顺序；无权限的课时显示锁标识，点击进入现有的开通引导（不绕过权限）。第一节没有“上一节”，最后一节显示“回到课程”。
3. 课程页、课时页有自己的标题与描述：标题 `课时名 · 课程名`（课程页为课程名），描述取摘要前 80 字。

**复核命令**：`grep -n "AssessmentPanel\|generateMetadata" 'apps/learn/src/components/lesson/LessonView.tsx' 'apps/learn/src/app/lessons/[id]/page.tsx' 'apps/learn/src/app/courses/[slug]/page.tsx'`

**允许改**：`apps/learn/src/components/lesson/LessonView.tsx`、`apps/learn/src/app/lessons/[id]/page.tsx`、`apps/learn/src/app/courses/[slug]/page.tsx`；可在 `apps/learn/src/lib/` 新增纯函数文件（`neighborLessons`）及其测试。
**不许改**：`VideoPlayer.tsx`、`Timeline3DPlayer.tsx` 的播放器控制逻辑；`AssessmentPanel.tsx` 内部（属 B5、B6——本卡只在 `LessonView.tsx` 里调整它的位置与外层折叠，不改它内部）；服务端与契约。

**做法要点**

- **Next.js 16 规则**：本仓库的 Next 有破坏性变化，写 `generateMetadata` 前先读 `apps/learn/node_modules/next/dist/docs/` 里关于 metadata 的说明（见 `apps/web/AGENTS.md`）。
- 服务端取数用 `process.env.API_ORIGIN ?? 'http://localhost:3000'`（与 `apps/learn/next.config.ts:9` 一致），**不转发用户 Cookie**（元数据必须对所有人一致，不能因登录状态泄露信息）；注意 Next.js 16 的 `params` 是 `Promise`（需 `const { id } = await params`），且后端响应包了一层 `{ data: ... }`（如 `{ data: LessonDto }`、`{ data: CourseDetailDto }`）；请求失败时回退到根布局默认标题，不能让页面报错。
- 上一节/下一节的计算抽成纯函数 `neighborLessons(lessons, currentId)` 并写测试（首、中、尾、当前不在列表中）。

**不得退化**：播放器的镜像、±5 秒、A-B 循环、倍速、断点续播、15 秒进度上报；课时权限判断；`AssessmentPanel` 的同意与授权流程。

**验证**：手工在 375 宽看顺序；`curl -s http://localhost:3081/learn/lessons/<id> | grep -o "<title>[^<]*"` 能看到课时名（注意 `/learn` `basePath`）；无权限课时不可播放。

---

## B5 · 摄像头跟练改为“跟练镜”，去掉假分数

| 项 | 内容 |
|---|---|
| 负责线 | Claude（`apps/learn`）；后台文案一处由 GPT（`apps/admin`）；可选的指标白名单（B5-S）由 GPT（`server/`） |
| 依赖 | A0、B0 摸底结果（见 D5）；建议在 B4 之后做（与 B4 共改 `LessonView.tsx`） |
| 决策 | Q2（默认路线 A：跟练镜；路线 B：MediaPipe 真骨骼检测，见文末） |
| 守卫 | G06：1 → 0 |

**现状（已核实）**

- `apps/learn/src/components/lesson/AssessmentPanel.tsx:183-233`：画面缩到 `64×48`（第 184–185 行），比较相邻帧像素差，`avgDiff` 在 `[2, 38]` 记为稳定帧（第 204 行），分数 `max(60, min(98, round(62 + stabilityPct × 0.36)))`（第 221 行）。与人体动作无关。
- 上报（第 476–492 行）：`{ kind: 'POSE', score, completion, metrics: [durationSeconds=6, sampleCount] , consentId }`。
- 服务端 `server/src/domain/courses/assessments.ts:163-167`：`completion` 缺省时 POSE 用 `score`，并据此调用 `checkins.onAssessment(...)` 参与**打卡完成度**判定（打卡规则默认 `completionPercent: 80`）。也就是说假分数目前会直接帮学生“完成打卡”。
- 契约：`AssessmentInputDto` 的 `score`、`metrics` 必填，`completion` 可选（0–100）。

**路线 A 目标（默认）**

- 打开前置摄像头后，镜像画面与示范（视频或 3D）并排（桌面）或画中画（手机），有拍点提示；**不计算任何姿态分数**。
- 只记录“真实跟练时长”：摄像头开着**且**示范在播放的秒数。完成度 `completion = min(100, round(练习秒数 / 目标秒数 × 100))`。
- **目标秒数取示范的实际长度**（2026-12-10 更正，原写法只用课时的 `durationSec`）：
  - 视频课时：用播放器读到的视频时长（`duration`）；
  - 3D 课时：用 `totalBeats × 60 / bpm`；
  - 都拿不到时用课时的 `durationSec`，再没有就取 60 秒。
  - 原因：`durationSec` 不一定等于视频长度。展示库写的是 10 秒，`ingest-showcase.mjs` 写的是 6–8 分钟（见 D2、D3-S）。用 6–8 分钟做目标，10 秒的示范要反复播几十遍才能到 100%，打卡（默认要 80%）几乎不可能完成。
- **上报只能用白名单里的指标名**（2026-12-10 更正，原写法会被服务端拒绝）：
  - 服务端对指标名有白名单（`server/src/domain/courses/assessments.ts:18-27`），`POSE` 只认 `durationSeconds`、`sampleCount`；出现别的键，或值不是数字（如 `'MIRROR'`），整条请求都会返回 400。
  - 所以上报 `{ kind: 'POSE', score: completion, completion, metrics: [{ key: 'durationSeconds', value: 练习秒数 }], consentId }`。
  - **B5-S（GPT，可选）**：如果后台要区分“跟练镜”和旧数据，在 `metricLimits.POSE` 里加 `targetSeconds`（0–86400）和 `mirror`（0 或 1）两个键，并补单测。这只改服务端白名单，契约不变。合入后前端再一起上报。
- 界面一律称“跟练完成度”，不出现“得分/分”。历史列表第 636 行的“姿态跟练”改为“跟练镜”，数值后缀从“分”改为“%”。
- 后台（GPT 线）：`apps/admin/src/ecosystem/AssessmentsPage.tsx` 复用通用 `ResourceTable`（第 36 行已同时列出 `'score'` 与 `'completion'` 两列，不支持按行自定义单元格渲染），将第 21 行 `labels.score` 改为 `['分数 / 跟练完成度', 'Score / Follow-along']`，并在第 14 行顶部 `<Alert>` 说明中补充：新的 `POSE` 记录是“跟练镜”，完成度 = 真实跟练秒数 ÷ 示范时长，不采集图像、不做姿态打分；旧数据照常显示。

**允许改**：`AssessmentPanel.tsx`、`LessonView.tsx`、`VideoPlayer.tsx`、`Timeline3DPlayer.tsx`（后三者仅限透传示范播放状态 `isPlaying`、课时时长 `durationSec` 及跟练镜并排/画中画布局，不改播放器原有控制逻辑）；新增 `apps/learn/src/lib/practice.ts` 与测试；`AssessmentsPage.tsx`（GPT）。
**不许改**：摄像头授权与家长同意流程（`consentId` 的获取与传递）、8 拍评测部分（属于 B6）。

**不得退化**：未授权时不能开摄像头；**画面帧不离开设备**（不上传、不存储）；关闭面板或切走页面时释放摄像头；打卡判定仍由服务端完成。

**验证**

- 自动：`practice.ts` 的完成度计算测试（0 秒、超过目标、无课时时长）；`node scripts/gate.mjs --e2e="assessments checkins"`；门禁 G06 = 0。
- 手工：开摄像头不播放示范 → 时长不增长；播放 30 秒后上报 → 历史显示“跟练镜 · N%”；在开发者工具 Network 面板确认没有图像上传请求。

**路线 B（Q2 选 B 时替换上面的目标）**：按需动态加载 `@mediapipe/tasks-vision` 的 `PoseLandmarker`（WASM 与模型文件自托管或走允许的 CDN，需负责人确认），在本地计算双肩水平角、躯干竖直度、踏步节奏与拍点的同步率，给出 2–3 条具体纠偏提示；仍不上传画面。新增依赖须在提交说明写明体积与加载时机，并在中端安卓微信里实测帧率（D5）。

---

## B6 · 8 拍节奏评测做实

| 项 | 内容 |
|---|---|
| 负责线 | Claude（`apps/learn`） |
| 依赖 | A0、B0（复用它的收音、起点检测和延迟校准）；B0 摸底结果已出（见 D5）；与 B5 改同一文件，**不要并行** |
| 规模 | M–L |

**现状（已核实，2026-12-10 重新核对）**

- 速度固定 80 BPM（`AssessmentPanel.tsx:273` `beatIntervalMs = 750`）。
- **节拍器本身不稳**：节拍声和收音都挂在 `window.setInterval(…, 20)` 上（第 284 行），时间用 `performance.now()` 算（第 278、285 行）；每拍的声音是定时器回调里“现在立刻”发出的（第 264 行取 `audioCtx.currentTime`）。定时器会抖动，手机后台或低端机上更明显。
- **收音被浏览器处理过**：`getUserMedia({ audio: true, video: false })`（第 246 行）没有关闭回声消除、降噪、自动增益。这些处理会削弱甚至吞掉短促的击打声。
- **时间分辨率差**：每 20 ms 读一次 `AnalyserNode`（`fftSize = 1024`，约 21 ms 的窗口，第 255 行），`peak > 18` 且距上次命中 > 360 ms 记一次击打（第 307 行）。单次误差可达几十毫秒。
- **配对不是一拍对一个**：每次命中按“离它最近的拍”算偏差（第 309 行），两次命中可能算到同一拍。
- **没扣设备延迟**：用户听到节拍声晚一个“输出延迟”，击打声进到程序又晚一个“输入延迟”。两者之和在手机上常见几十毫秒，蓝牙耳机可到几百毫秒，现在全被算成“偏晚”。
- **外放回声分不开**：不戴耳机时，麦克风会收回节拍声，回声到达的时刻正好和“准时”的击打重合，按时间没法区分。原卡第 2 条“节拍声后 60 ms 内的峰值不计”会把最准的击打一起扔掉，**不可用**。
- **分数有保底**：`max(40, min(99, round((98 − 平均绝对偏差 × 0.28) × (0.65 + 0.35 × 命中率))))`（第 336–339 行），最低 40 分，和 B5 要去掉的假分数是同一类问题。
- **“保存结果”现在必定失败**：
  - 前端上报的指标是 `beatCount`、`hitCount`、`meanOffsetMs`（第 596–600 行）。
  - 服务端对指标名有白名单（`server/src/domain/courses/assessments.ts:20-27`）。`RHYTHM` 只认 `durationSeconds`、`beatCount`、`bpm`、`meanOffsetMs`、`meanAbsoluteErrorMs`、`maxErrorMs`；不在名单里的键会让整条请求返回 400 `VALIDATION_FAILED`（第 37–52 行）。
  - `hitCount` 不在名单里。另外 `meanOffsetMs` 传的其实是平均**绝对**偏差，应该用 `meanAbsoluteErrorMs`。

**复核命令**：`grep -n "setInterval\|getUserMedia\|fftSize\|peak > 18\|beatIntervalMs = \|hitCount" apps/learn/src/components/lesson/AssessmentPanel.tsx`，以及 `sed -n '18,52p' server/src/domain/courses/assessments.ts`

**原理（为什么这样改）**

1. **一个时钟**：节拍声提前排进 `AudioContext` 的时间线（`osc.start(t)`，`t` 由 `audioCtx.currentTime` 推算，提前约 100 ms 排好下一拍）。屏幕上的拍点动画也按这个时钟推算。这样节拍器本身是准的，和页面卡不卡无关。
2. **录完整段再分析**：把麦克风的原始声音（关闭回声消除、降噪、自动增益）整段录进内存，录完再离线找击打起点。每个采样点都有准确时间，不受定时器影响。录音只在内存里，分析完立刻丢掉。
3. **找起点**：每 128 个采样（48 kHz 下约 2.7 ms）算一次能量。开始前先录 0.5 秒安静段估计底噪，能量突然超过底噪若干倍的位置记一次击打；两次击打至少间隔“半拍”和 150 ms 中较小的那个。
4. **一拍对一个**：每一拍只在“拍点前后各半拍”的窗口里取最近的一次击打。窗口里没有就是漏拍，多出来的记为“多余击打”。
5. **扣设备延迟**：偏差 = 击打时刻 − 拍点时刻 − 本机往返延迟（B0 的校准值）。没校准也出结果，但标明“未校准，偏差里含设备延迟”。
6. **不戴耳机就不比早晚，改测稳不稳**：预备 4 拍照常出声，正式 8 拍**不出声**，只在屏幕上闪拍点，这样麦克风只收到击打声。结果只给“稳定度”：相邻击打间隔的波动，以及整体比目标速度快了还是慢了；不给逐拍早晚，也不给分数。

**目标**

1. 速度取当前课时时间轴的 `bpm`（`GET /api/v1/lessons/{id}/timeline`，`parseTimelineV1` 解析后的 `bpm`）；取不到用 80，并在界面写明“按默认 80 BPM”。
2. 开始前让用户选“戴了耳机 / 没戴耳机”（浏览器无法可靠判断）。戴耳机走完整模式；没戴走“静音拍”模式（原理第 6 条）。
3. 完整模式的结果：
   - 每拍一个等级：准（≤ 30 ms）、稍早或稍晚（30–80 ms）、明显早或晚（> 80 ms）、漏拍。界面先说人话，例如“8 拍里 5 拍准，2 拍稍晚，1 拍漏了”。
   - 下面是逐拍偏差条（8 根，偏早向左、偏晚向右，标毫秒），以及平均偏差和多余击打数。
   - 未校准时显示提示和“去校准”链接（B0）。
4. 分数改成能解释的规则，去掉 40 分保底：
   - 每拍按等级给分：准 100，稍早或稍晚 60，明显早或晚 20，漏拍 0；总分 = 8 拍平均。
   - 界面上写一句评分规则。阈值和分值集中放在 `rhythm.ts` 的一个常量里，方便负责人以后调整。
5. 上报（接口不变，只改指标名）：
   - 完整模式：`{ kind: 'RHYTHM', score, completion: 命中拍数 ÷ 8 × 100, metrics: [bpm, beatCount, meanOffsetMs（带正负，正数表示偏晚）, meanAbsoluteErrorMs, maxErrorMs, durationSeconds] }`，全部用白名单里的键。
   - 静音拍模式：只在本机显示，不上报（白名单里没有“稳定度”）。需要上报时，在 `frontend-requests.md` 提 FR，请 GPT 在白名单里加 `intervalStdMs`。
6. 纯函数放 `apps/learn/src/lib/rhythm.ts`（B0 已建，继续加）：
   - 函数：`beatSchedule`、`detectOnsets`（B0）、`pairHits`、`gradeBeat`、`rhythmScore`、`stability`。
   - 测试：合成信号（底噪加上已知位置的短脉冲）检测误差 ≤ 3 ms；完美命中；全部偏早 50 ms；漏拍；多余击打；静音拍稳定度。

**精度验收**

- 算法：合成信号测试通过（误差 ≤ 3 ms）。
- 真机：B0 的回环自测在校准后，平均偏差在 ±10 ms 内、标准差 ≤ 5 ms。做不到的机型记进摸底表，评测页对这类机型只开放静音拍模式。这两个目标值可在摸底后由负责人调整。

**允许改**：`AssessmentPanel.tsx` 的 8 拍评测部分；`apps/learn/src/lib/rhythm.ts` 及测试；复用 B0 建的 `public/worklets/` 收音处理器，不另写一份。
**不许改**：跟练镜部分（B5）；麦克风授权与家长同意流程；服务端（指标白名单要改时提 FR）。

**不得退化**：麦克风授权流程；上报接口；结果保存后在历史里显示；不保存原始录音（结果文案里的“未保存原录音”继续成立）。

**验证**

- 自动：`rhythm.ts` 测试；`node scripts/gate.mjs --scope=front`。
- 手工：
  - 桌面 Chrome 戴有线耳机，跟着敲 8 拍，结果合理，点“保存”成功并出现在历史里（现在必定 400）。
  - 选“没戴耳机”，正式 8 拍不出声，只出稳定度。
- 真机：归 D5。

---

## B7 · 3D 时间轴作品可用 JSON 原生格式上架（跨线）

| 项 | 内容 |
|---|---|
| 负责线 | B7-S：GPT（`server/`、`contracts/`、`packages/api-types`）；B7-F：Claude（`apps/learn`） |
| 依赖 | A0、A6；**Q7**（是否允许 JSON 作为作品文件） |

**现状（已核实）**：`MARKET_ASSET` 上传只允许 `application/pdf`、`model/gltf-binary`，20 MB，私有桶（`server/prisma/seed/defaults.ts:193`）；下载水印只处理这两种（`server/src/domain/ecosystem/market-watermark.ts:15-60`），下载包内文件扩展名只在 pdf/glb 之间二选一（`market-download.ts:59`）。所以 `TIMELINE_3D` 作品现在无法携带原生时间轴数据。

**B7-S（GPT）**

1. `MARKET_ASSET` 增加 `application/json`：上传确认时服务端用现有时间轴校验（`server/src/domain/courses/timeline.ts` 的 `TIMELINE_SCHEMA`）验证必须是合法 `XM_TIMELINE_V1`，大小上限 2 MB；注意 `server/src/domain/files/files.ts:267` 目前对非 `model/gltf-binary` 只读前 65535 字节（64 KiB），`purpose === 'MARKET_ASSET'` 且为 `application/json` 时须放开读取完整 `head.size - 1`（校验 ≤ 2 MB）以防合法时间轴被截断，并在 `files.ts:280` 附近校验 `TIMELINE_SCHEMA`；文件嗅探与扩展名映射（`server/src/domain/files/sniff.ts` 的 `sniffMime` 与 `MIME_EXT`）支持 `application/json` → `json`。
2. 已有环境的上传限制存在设置里：新增迁移或幂等脚本把 `application/json` 加进现有设置值，**不覆盖**运营改过的其他字段。
3. 水印：JSON 在根对象写入 `"xmarchingLicense": { license, buyer, team, season }`，其余字段原样；`market-download.ts` 按 mime 取扩展名（pdf/glb/json）。
4. 测试：上传非法 JSON 被拒、合法 JSON 通过；购买后下载的 JSON 含许可证字段且其余内容不变；PDF/GLB 原有用例不变。`--contract` 同步契约与类型。

**B7-F（Claude，B7-S 合入后）**：预演框校验通过时出现“存为作品文件”按钮 → 用 `new File([json], '<作品名>.timeline.json', { type: 'application/json' })` 走 `EvidencePicker` 相同的上传函数（`purpose: 'MARKET_ASSET'`），成功后追加到 `files`；同一内容重复点击不重复上传。把 A6 加的“不会随作品保存”文案改成“校验通过后可存为作品文件”。

---

## B8 · 3D 队形点位编辑器 v1

| 项 | 内容 |
|---|---|
| 负责线 | Claude（`packages/timeline`、`apps/learn`）；后台嵌入由 GPT（`apps/admin`，见 C5） |
| 依赖 | A0、B7（创作者要能把结果存为作品文件） |
| 规模 | XL，拆 3 个提交：格式转换 → 编辑器 → 接入创作中心 |

**现状（已核实，2026-12-10 补充坐标与拍号）**

- 后台课程工坊只能粘贴或导入 JSON（`apps/admin/src/ecosystem/CurriculumPage.tsx:166-174`）；创作中心只有预演框。
- 时间轴结构（`packages/timeline/src/index.ts:191-252`）：`field {width, depth, unit}`、`sets [{id, count}]`、`performers [{id, section, positions: Record<setId, [x, y]>, actions}]`、`bpm`、`meter`、`totalBeats`。
- **坐标系**（以 3D 舞台的画法为准）：
  - 原点在场地正中，x 向右；第二个数 y 指向看台，在 3D 里是 z 轴。
  - 场地范围是 x ∈ [−width/2, width/2]、y ∈ [−depth/2, depth/2]（`packages/timeline/src/stage3d.ts:603-613` 按此画边线和网格）。
  - 看台机位在 +y 一侧（`stage3d.ts:565` 的 `stands` 机位 z 为正）。
- **单位实际按米**：`field.unit` 只被解析（默认 `'m'`，`index.ts:317`），3D 舞台没有用它（`stage3d.ts` 里没有任何 `unit` 引用）。默认场地 24 × 16 米（`index.ts:315-316`）。
- **`sets[].count` 是“到位时的绝对拍号”，不是“这一段走几拍”**：
  - 解析后按 `count` 排序（`index.ts:326`），播放时在相邻两个 set 的拍号之间按直线匀速插值（`index.ts:428-440`）。
  - 展示数据里 `A` 在第 0 拍、`B` 在第 32 拍（`deploy/beijing-acceptance/populate-showcase.mjs:1764-1767`）。
- **走位是直线**：两个 set 之间每人走直线，不会自动绕开别人，编辑器要自己提示“可能相撞”。
- 队员没写动作（`actions`）时，播放器默认原地踏步（`index.ts:407-410`）。

**原卡需要更正的两处**

1. CSV 的 `set_counts` 原写“该 set 的拍数”，和数据里的 `count`（绝对拍号）不是一回事。约定：CSV 写行业习惯的“本段拍数”，即从上一 set 走到本 set 用几拍，第一个 set 写 0；转换时累加成 `sets[].count`，导出时反过来。
2. 原卡写“码线”，但数据和 3D 都按米：
   - 编辑器网格默认按米画：每 1 米一条细线，每 5 米一条粗线。
   - 另给一个“码线叠加”开关，按 1 码 = 0.9144 米换算，画 5 码线。这只影响显示，存盘仍是米。
   - `field.unit` 保持 `'m'`。遇到别的值时，在编辑器里提示“本文件单位为 X，3D 播放按米显示”，不自动换算。

**目标与拆分**

1. **格式转换（`packages/timeline`，新增 `src/csv.ts`）**：
   - 两个函数：`csvToTimeline(csv, meta)` 与 `timelineToCsv(timeline)`。
   - CSV 列固定为 `performer_id,section,set_id,set_counts,x,y`：
     - `set_counts` 是本段拍数，同一 set 的各行必须一致，第一个 set 为 0；
     - `x,y` 单位为米，原点在场地中心，`y` 正方向指向看台。
   - 转换结果必须能被现有 `parseTimelineV1` 解析，并且 `positionAt` 在每个 set 的拍号上正好落在给定点位。
   - 测试：往返一致；以下情况给出带行号的错误：缺列、坐标出界（超出 `field`）、同一 set 拍数不一致、set 顺序与累计拍号矛盾。
2. **编辑器（`apps/learn`，桌面优先）**：
   - **路由与权限**：`/learn/studio/drill`，只有创作者身份能进（复用 `/studio` 现有的身份判断，不新造）。宽度 < 1024 px 时只显示 3D 预览和“请在电脑上编辑”。
   - **布局**：左边是 2D 俯视场地（SVG 或 Canvas 均可），看台在下方，网格按上面的约定；右边是实时 3D 预览，复用 `Timeline3DPlayer`，动态加载。
   - **set 条**：新增 set（默认复制上一 set 的点位、本段 16 拍）、改拍数、删除、拖动排序。
   - **点位操作**：单选、框选、拖动；方向键微调；按声部批量选择；吸附开关，可选 0.5 米或“8 步 5 码”的一步（0.5715 米）。
   - **提示（只提示，不阻止）**：
     - 两个 set 之间，任意时刻两人距离小于 0.6 米，标“可能相撞”；
     - 某一段步幅超过每拍 1.2 米，标“步子太大”。
     - 两个阈值集中放在一个常量里。
   - **撤销与导入导出**：撤销/重做至少 50 步；导入 CSV，导出 JSON/CSV。
   - **自动保存**：草稿存在本机（`localStorage` 或 IndexedDB，键里带作品 id），刷新不丢；不往服务器写。
   - **动作**：v1 不编辑 `actions`，原样保留；新加的队员不写动作，由播放器默认原地踏步。
   - **性能**：按 200 人、30 个 set 自测，拖动不卡顿；提交说明里写清测试机型。
3. **接入创作中心**：编辑结果一键“存为作品文件”（依赖 B7-F 的上传函数）；`StudioView.tsx` 加一个“打开队形编辑器”入口。

**允许改**：`packages/timeline/src/csv.ts` 及测试（不改 `parseTimelineV1`、`positionAt` 的现有行为）；新建 `apps/learn/src/app/studio/drill/`、`apps/learn/src/components/studio/drill/`；`StudioView.tsx` 只加入口。
**不许改**：3D 播放器与“我的位置”第一视角的逻辑；服务端。不新增依赖（2D 画布用原生 SVG 或 Canvas）。

**不得退化**：`parseTimelineV1` 对现有 JSON 的解析结果（现有 timeline 测试必须全部通过）；现有 3D 播放器与“我的位置”第一视角。

**验证**

- 自动：`csv.ts` 测试与 `positionAt` 落点测试；`pnpm --filter @xmarching/timeline test`。
- 手工：导入展示数据实验室课程的时间轴 → 编辑 → 导出 JSON → 在创作中心预演框里校验通过，3D 播放与编辑器里的点位一致。

---

## B9 · 云合奏带节拍器在线跟录，按“对齐拍”自动对齐

| 项 | 内容 |
|---|---|
| 负责线 | B9-S：GPT（`server/`、`contracts/`、`packages/api-types`）；B9-F：Claude（`apps/learn`） |
| 依赖 | A0、A8（A8 改了同一面板）、B0（收音与起点检测）；B0 摸底结果已出（见 D5） |
| 规模 | L |

**现状（已核实，2026-12-10 补充渲染规则）**

- 学员只能上传现成文件（`CloudBandPanel.tsx` 的上传流程）。音轨创建接口 `CloudTrackCreateDto` 只有 `challengeId、fileId、rightsConfirmed、note`；偏移 `offsetMs` 和增益只能由负责人事后用 `PATCH` 调（`CloudTrackPatchDto`），靠手填毫秒对齐。
- 渲染器怎么用偏移（`server/src/infra/cloud-band-renderer.ts:81-82`）：
  - `offsetMs` 为正，在这一轨前面补静音（往后推）；为负，剪掉这一轨的开头。
  - 限制：偏移绝对值 ≤ 5000（第 37–38 行）、最多 8 轨（第 28 行）、时长 ≤ 120 秒（第 31 行）、单个文件 ≤ 30 MB（第 36 行）。
- 允许上传的类型（`server/prisma/seed/defaults.ts:178-190`）已包含 `audio/webm`、`audio/mp4`、`audio/wav`、`video/mp4`、`video/webm` 等，30 MB，私有桶。手机浏览器录出来的格式（安卓多为 `audio/webm`，iPhone 多为 `audio/mp4`）都在名单里。

**原卡需要更正**：原卡说“每条都从同一预备拍开始录，各轨天然对齐”，不成立。

- 每个人听到节拍声要晚一个“输出延迟”，声音进到录音又晚一个“输入延迟”。两者因手机和耳机而异：有线耳机几十毫秒，蓝牙可达几百毫秒。
- `MediaRecorder.start()` 真正开始录的时刻也不精确。
- 所以各轨会差几十到几百毫秒，负责人仍得逐轨手调。

**原理：用“对齐拍”自动对齐**

1. 预备 4 拍时，请录制者在第 4 拍拍一下手（或敲一下鼓边）。这一声和后面的演奏一样，都是“跟着他自己听到的节拍”做出来的，所以带着和演奏相同的延迟。
2. 录完后在本机找出这一声在录音里的位置 `c`（秒）。录音从第 1 个预备拍开始，所以它本该在 `R = 3 × 每拍秒数` 处。
3. 建议偏移 `offsetMs = round((R − c) × 1000)`。拍手晚了就是负数，渲染时剪掉开头，正好对上。
4. 每一轨都以同一个音乐拍为基准，输出延迟、输入延迟和录音启动误差一起抵消；剩下的只是拍手本身的误差（一般在几十毫秒内），负责人可再微调。
5. 找不到拍手声（太轻，或离第 4 拍超过半拍）时不给建议值，提示“没听到对齐拍，可以重录，或交给负责人手动对齐”。

**B9-S（GPT）**

0. **挑战增加可选的速度字段**（2026-12-10 补充）：
   - 现状：`Challenge` 表只有 `rules` 文本，没有 BPM（`server/prisma/schema.prisma:3670-3687`），前端拿不到统一的预备拍速度。各人速度不一致，就谈不上对齐。
   - 做法：加可空列 `bpm`（整数 40–240，迁移只加这一列）；`ChallengeInputDto`、`ChallengeDto` 带上它，越界返回 400。
   - 后台「学习营与挑战」（`apps/admin/src/ecosystem/CampsPage.tsx`）的挑战表单加“速度（BPM）”输入，可不填。
1. `CloudTrackCreateDto` 增加可选的 `suggestedOffsetMs`（整数，−5000 到 5000）；音轨返回的 DTO 带上它。服务端只存储和返回，不自动生效。
2. 负责人在音轨列表里可以“一键采用建议偏移”：前端用已有的 `PATCH` 写入 `offsetMs`，服务端不需要新接口。
3. 测试：创建时带或不带该字段；越界返回 400；学员仍不能 `PATCH`（现有规则不变）。按 README §4.4 同步契约与类型。

**B9-F（Claude）**：B9-S 合入后做完整版；未合入时，先做除“上报建议值”以外的部分。

1. **跟录流程**：面板里新增“在线跟录”。
   - 选声部 → 确认“戴了耳机”。**必须戴**：不戴耳机，节拍声会录进音轨，这种情况只能走原来的上传文件。
   - 播放 4 拍预备加节拍器：BPM 取挑战的 `bpm`（B9-S 第 0 步）；没有就用 80，并在面板上注明“按默认 80 BPM”。发声按 B0 的方式排进 `AudioContext` 时间线。
   - 提示“第 4 拍拍一下手”，从第 1 个预备拍开始录。
2. **录音格式**：按 `MediaRecorder.isTypeSupported` 依次试 `audio/webm;codecs=opus`、`audio/mp4`；都不支持时退回文件上传。收音关闭回声消除、降噪、自动增益（同 B0）。
3. **长度上限**：时长 ≤ 120 秒，到点自动停；文件超过 30 MB 时不让上传，并提示原因。
4. **录完以后**：
   - 本机解码（`decodeAudioData`），用 `rhythm.ts` 的 `detectOnsets` 在第 4 拍前后半拍内找对齐拍，算出建议偏移。
   - 可以试听，也可以和节拍器一起回放核对。
   - 勾选权利声明，走原上传流程，带上 `suggestedOffsetMs`。
5. **中途切走页面**：立刻停止录音，并提示重录。
6. **测试**：对齐计算抽成纯函数 `alignmentOffset(onsets, beatSec, countIn)`，覆盖准时、晚 200 ms、没拍手、拍了两下。

**不得退化**：原有上传文件流程；负责人的偏移与增益调节、合成排队与重试、撤回音轨、权利确认；私有媒体的访问规则。

**验证**

- 自动：纯函数测试；B9-S 跑 `node scripts/gate.mjs --scope=server --e2e=cloud-band --contract`。
- 手工：桌面 Chrome 戴有线耳机录两轨，其中一轨故意晚 200 ms 拍手和演奏；采用建议偏移后合成，两轨的拍点听不出错位。
- 真机：iPhone 微信、安卓微信各录一条（D5）。

---

## B10 · 老师点评提效：慢放与“保存并批下一份”

| 项 | 内容 |
|---|---|
| 负责线 | Claude（`apps/learn`） |
| 依赖 | A0 |

**现状（已核实）**：`apps/learn/src/components/teach/ReviewEditor.tsx` 的播放器（第 204 行起的 `<video>`）没有倍速控制；保存后没有跳到下一份的流程。待点评列表来自 `GET /api/v1/manage/homework-submissions`。

**目标**：播放器旁加 `0.5× / 0.75× / 1×` 三个按钮（设置 `playbackRate`，标注时间按媒体时间计，不受倍速影响）；保存评分后出现“保存并批下一份”，按同一作业的待点评列表顺序跳到下一份，没有下一份时回到列表并提示“本作业已全部批完”。

**不得退化**：画圈/箭头/直线标注、拍号与 SET、技能标签、语音点评、评分与退回重交；学生端按时间戳显示标注的位置不偏（倍速下标注时间要换算正确——写测试）。

---

## B11 · 直播间诚实分级

| 项 | 内容 |
|---|---|
| 负责线 | Claude（`apps/learn`） |
| 依赖 | A0、A5（同文件） |
| 决策 | Q4（默认：在接入 TRTC 前定位为“无音视频的团内同步课堂”） |

**现状（已核实）**：学堂没有任何音视频 SDK（`apps/learn/package.json` 无 trtc/webrtc 相关依赖）。`LiveRoomView.tsx:476` 在票据 `provider !== 'MOCK'` 时显示“实时音视频”，连麦状态文案见第 140–143、596–616 行；第 642 行在 MOCK 时已有“未接入外部商用音视频流”的说明。

**目标（Q4 默认）**：只要前端没有音视频能力，无论服务端票据是什么，都显示“同步课堂（无音视频）”，隐藏“举手连麦/上麦”按钮与老师端连麦控场；保留签到、弹幕、随堂测、同步课件。把“是否具备音视频能力”做成一个常量（`LIVE_AV_ENABLED = false`），将来接入 TRTC 时只改这一处并补实现。

**补充（2026-12-10）**

1. **说清适合的用法**：直播间顶部用一行字说明——“老师在现场上课，或另开视频会议时，用它同步 3D 队形、签到、弹幕和小测；这里听不到老师的声音。”学员没有这层说明，只会看到画面在动、听不到老师，以为直播坏了。
2. **助教帮忙审弹幕**：
   - 弹幕默认先审后发（政策“直播互动”的先审字段默认开启），主讲讲课时顾不上审。
   - 服务端已支持助教：本场 `assistantIds` 里的成年人与主讲有同样的管理权限（`server/src/domain/ecosystem/live.ts:109-116`），学堂也已把助教当作管理方（`apps/learn/src/lib/live.ts:60`）。
   - 本卡在直播间信息里显示主讲和助教名单，让学员知道谁在审。
   - 学堂目前不能创建直播，也不能设助教，只有后台的直播页能设（`apps/admin/src/ecosystem/LivePage.tsx`）；在学堂里排课、设助教见 B17。

**不得退化**：签到计时、弹幕审核、随堂测、课后汇总、同步课件（A5）。

---

## B12 · 命名与文案统一、教师工作台状态进地址栏、桌面对齐

| 项 | 内容 |
|---|---|
| 负责线 | Claude（`apps/learn`） |
| 依赖 | A0、A2 |

**目标**

1. 同一功能只用一个名字：统一为“学习营”（不再混用“集训营”）、“请老师答疑”（替代“伴学转交 / 真人接力 / AI 转老师”）。先 `grep -rn "集训营\|真人接力\|伴学转交\|AI 转老师" apps/learn/src` 列出全部位置，逐处替换；面向学生的技术词改成中学生能懂的说法，改前后对照表写进提交说明。
2. 教师工作台（`/teach`）当前乐团与标签页写进地址栏查询参数（如 `?team=…&tab=…`），刷新与分享后保持；非法参数回退到默认值。
3. 桌面端 `GlobalHeader` 与左侧栏对齐、底部装饰线不被截断（截图前后对比）。

**不得退化**：所有路由地址不变（只改显示文案）；工作台各标签的数据请求不变。

---

## B13 · 被规则挡住时说清原因（2026-12-10 新增）

| 项 | 内容 |
|---|---|
| 负责线 | Claude（`apps/learn`）；需要的接口补充提 FR 给 GPT |
| 依赖 | A0 |
| 规模 | S |

**现状（已核实）**

- 学堂的错误说明都走 `errorText`（`apps/learn/src/lib/client.ts:107-118`），全学堂约 99 处调用。
  - 除了“平台开关没开”（`FEATURE_DISABLED`）以外，**任何 403 都显示“暂时没有权限查看。”**（第 113 行），服务端给的具体原因被丢掉了。
- 服务端其实给了具体原因（`server/src/common/errors/messages.zh-CN.ts`）：
  - `POLICY_DENIED` = “当前生效的范围设置限制了这项操作”（第 51 行）；
  - `GUARDIAN_CONSENT_REQUIRED` = “需要监护人同意后继续”（第 64 行）；
  - `CONSENT_REQUIRED` = “需要先同意最新版本的协议”（第 15 行）；
  - `UPSTREAM_UNAVAILABLE`（503）= “第三方服务不可用”（第 66 行）。
- `POLICY_DENIED` 在服务端有 60 处抛出：
  - 其中 25 处带 `details`，例如 `reason: 'GUARDIAN_CONSENT_REQUIRED' / 'QUIET_HOURS' / 'ORG_CONTACT_MINOR' / 'CREATOR_VERIFICATION_REQUIRED'`，或 `key: <规则键>`；
  - 另外 35 处什么都不带，例如 `server/src/domain/ecosystem/community-access.ts:111`。
- 学堂只有 5 处单独处理了 `POLICY_DENIED`，例如 `ResumeView.tsx:139`、`ChildDetail.tsx:225`。
- 受影响最大的是未成年人：他们被规则挡住的次数最多，却只看到“没有权限”。

**复核命令**：`sed -n '95,120p' apps/learn/src/lib/client.ts`；`grep -rn "BizException('POLICY_DENIED'" server/src/domain | wc -l`

**目标**

1. `errorText` 的判断顺序：
   - 平台开关（现有逻辑不变）；
   - 已知错误码：
     - `POLICY_DENIED` 按 `details.reason` 给专门说明，例如 `QUIET_HOURS` →“现在是休息时段，晚点再发”；`GUARDIAN_CONSENT_REQUIRED` →“需要家长同意”；
     - 没有 `reason` 时说：“这项操作被当前的范围设置限制了，可能来自平台、学校或乐团的设置。有疑问可以问老师。”；
     - `CONSENT_REQUIRED`、`MINOR_CONSENT_REQUIRED`、`UPSTREAM_UNAVAILABLE` 各给一句人话；
   - 其他 403 仍是“暂时没有权限查看”。
2. 新增 `errorAction(error)`，返回可选的下一步链接，只链到已有页面：
   - 需要家长同意 → `/me`（家长绑定区）；
   - 范围设置 → `/me/privacy`。
3. 在 `frontend-requests.md` 提 FR：35 处不带详情的 `POLICY_DENIED`，请 GPT 补上 `details.key`（规则键）。前端拿到规则键后，显示规则的中文名。
4. 把原因码到中文的对照表抽成常量，配测试 `apps/learn/src/lib/client.test.ts`。

**允许改**：`apps/learn/src/lib/client.ts` 及新测试；5 处已有特殊处理改用新函数时，只改那几行。
**不许改**：服务端；`FEATURE_DISABLED` 的现有文案。

**不得退化**：401、404、501 和网络错误的文案；`disabledFeature()` 的行为；那 5 处原有的特殊提示。

**验证**：单测覆盖每个原因码；手工用 `minor@demo.example.test` 在公共分区发帖，看到新的说明而不是“没有权限”。

---

## B14 · 3D 示范员如实定位为“节拍与站位示意”（2026-12-10 新增）

| 项 | 内容 |
|---|---|
| 负责线 | Claude（`apps/learn`）；后台课程工坊的一处说明由 GPT（`apps/admin`） |
| 依赖 | A0；改 `LessonView.tsx`，排在 B4、B5 之后 |
| 规模 | S |

**为什么**：README §1 把“3D 动作表现”列为四个“壳”之一，但原计划没有一张卡处理它。真做动作捕捉属于新模块（P2 已冻结），本卡只做“如实定位”，不让学员和内容方误以为 3D 小人能教技术动作。

**现状（已核实）**

- 3D 小人的动作只有几种通用片段：没写动作时默认原地踏步（`packages/timeline/src/index.ts:407-410`）。
- 它能准确表达的是**节拍、步伐、站位和走位**（见 B8 的坐标说明），表达不了持号角度、鼓棒高度、旗的抛接、指挥图形这类技术细节。
- 设计文档（`docs/09-最终站点说明-v4.md` §4）却写它能教热身、站姿、口令和乐器动作，期望与能力不符。

**目标**

1. 学堂里 `AVATAR_3D`、`DRILL_3D` 课时的标题旁加灰色标签“节拍与站位示意”。播放器下方加一行：“3D 小人只演示节拍、步伐和站位；乐器、旗、指挥的技术动作请看真人视频课时。”
2. 后台（GPT）：课程工坊选课时类型 `AVATAR_3D` 时显示同样的说明，提醒内容方“技术动作请用视频课时”。
3. `docs/12-…可编辑范围.md` 的内容规范里同步写明（Claude）。

**允许改**：`LessonView.tsx` 中标题区与播放器下方的说明文字；`CurriculumPage.tsx` 的类型说明（GPT）。
**不许改**：3D 播放器内部逻辑。

**不得退化**：3D 课时的播放、拍点、“我的位置”。

**验证**：打开一节 3D 课时和一节视频课时，标签和说明只出现在 3D 课时上。

---

## B15 · 老师一键把通知发到班级群（2026-12-10 新增）

| 项 | 内容 |
|---|---|
| 负责线 | Claude（`apps/learn`） |
| 依赖 | A0 |
| 规模 | S–M |

**为什么**：

- 学生不打开学堂，就收不到“布置了作业”“直播要开始了”这类提醒。
- 推到微信的订阅消息要等服务号开通（D6 第三批）。在那之前，老师最常用的办法是发到班级微信群。

**现状（已核实）**

- 通知的发送渠道只有短信、邮件两种（`server/prisma/schema.prisma:772` 的 `NotificationDeliveryChannel`），加上站内通知。
- 微信订阅消息的代码已有（`server/src/domain/notifications/wechat-notifications.ts`），但默认关闭（`WECHAT_NOTIFY_MODE=OFF`，`server/src/config/wechat-notify.ts:2`），要服务号资质。
- 学堂已依赖 `qrcode`（`apps/learn/package.json`），生成二维码不需要新增依赖。

**目标**

1. 在以下位置加“发到班级群”按钮：布置作业成功后、教师端作业详情页（`/teach/homework/[id]`）、直播课表里自己主讲或担任助教的场次。
2. 点开是一个底部抽屉，里面有两样东西：
   - **一段文字**：标题、截止时间或开课时间（写“北京时间”）、链接，加一个“复制文字”按钮；
   - **一张海报**：用 Canvas 画标题、时间和链接的二维码，加一个“保存图片”按钮。微信里长按保存；电脑上直接下载。
3. 链接用 `window.location.origin` 拼出来，**不许写死域名**（守卫 G02）。
4. 复制优先用 `navigator.clipboard.writeText`。微信内置浏览器常常不给权限，失败时退回“选中文本框 + `document.execCommand('copy')`”；再失败就提示“长按文字手动复制”。
5. 文字里不出现任何学生的名字。
6. 文案生成抽成纯函数 `classNotice(kind, data)`（`apps/learn/src/lib/class-notice.ts`），配测试。

**允许改**：教师端作业相关页面与组件、直播课表组件（不含 `LiveRoomView.tsx`）；新增 `components/teach/ClassNoticeSheet.tsx`、`lib/class-notice.ts` 与测试。
**不许改**：服务端；作业布置的逻辑。

**不得退化**：布置作业、作业详情、直播课表原有功能。

**验证**：单测；手工在 375 宽打开抽屉，复制文字、保存海报；用手机扫海报上的二维码能打开对应页面。

---

## B16 · 学堂里的版主审核台（2026-12-10 新增）

| 项 | 内容 |
|---|---|
| 负责线 | B16-S：GPT（`server/`、契约、类型）；B16-F：Claude（`apps/learn`） |
| 依赖 | A0；Q10（审核分工与时限） |
| 规模 | M |

**为什么**：

- 未成年人的公开内容默认先审：只能在自己所在的分区发，而且必须先审（`server/src/domain/ecosystem/community-access.ts:105-111`，以及“信任等级先审”规则）。
- 设计上由各分区的认证老师当版主来审（`docs/08-行业社区生态方案-v1.md` §4.5）。但学堂没有版主审核的界面，所有待审内容只能堆到后台，由目前唯一的运营处理。

**现状（已核实）**

- 服务端接口已实现（契约标注 `x-implementation: implemented`）：
  - `GET /api/v1/spaces/{spaceId}/moderation-cases`：分区待审列表；
  - `POST /api/v1/spaces/{spaceId}/moderation-cases/{id}/decide`：处理，请求体 `ModerationDecisionInputDto`，`decision` 可选 `APPROVE`、`HIDE`、`REMOVE`、`WARN`、`MUTE`、`BAN`、`ESCALATE`，并带 `reason`、`until`、`version`。
- 学堂没有调用这两个接口。只有 `/me/moderation`（`ModerationView.tsx:68`）查看**自己的**处理记录和申诉。
- 版主是分区范围的 `MODERATOR` 角色，在后台授予，并且只能授给已认证的社区用户（`server/src/domain/ecosystem/identity.ts:430-433`）。
- `SpaceDto` 只有 `moderatorCount`，没有“我是不是这个分区的版主”。按 README §5，前端不能靠接口报错去反推身份。

**B16-S（GPT）**：`SpaceDto` 增加 `canModerate: boolean`：当前用户在该分区有有效的 `MODERATOR` 角色时为 true。按 §4.4 同步契约；e2e 覆盖版主、普通成员、未成年人三种情况。

**B16-F（Claude）**

1. 社区首页和分区页：`canModerate` 为真的分区显示“待审 N”。N 取待审列表的总数。
2. 新页面 `/learn/community/s/[code]/review`，手机优先（版主多是用手机的老师）：
   - 每条显示内容预览、发布人（未成年人加标记）、被举报次数、等待时长；
   - 操作：通过、隐藏、删除、警告、禁言（选时长）、上报平台；
   - 每个操作都要填理由（`reason` 必填），带 `version` 防止两个人同时处理同一条。
3. 等待超过 Q10 约定时限的条目标红，排在最前。

**允许改**：社区相关组件（`apps/learn/src/components/community/`）、新页面及其组件、`lib` 新纯函数与测试。
**不许改**：`/me/moderation` 的现有行为；后台审核页。

**不得退化**：社区浏览、提问、回答；个人的审核记录与申诉。

**验证**：用后台给测试老师账号授某分区的版主；未成年测试账号在该分区发帖 → 老师在学堂看到“待审 1”→ 通过后帖子公开。另用一个非版主账号确认看不到审核入口。

---

## B17 · 老师在学堂排直播、指定助教（2026-12-10 新增）

| 项 | 内容 |
|---|---|
| 负责线 | Claude（`apps/learn`） |
| 依赖 | A0；建议在 A5、B11 之后（同属直播，但不改 `LiveRoomView.tsx`） |
| 规模 | M |

**为什么**：现在每一场直播都要由后台运营建，老师自己排不了课，也设不了帮忙审弹幕的助教。

**现状（已核实）**

- 学堂只读直播列表（`apps/learn/src/lib/live.ts:66`、`TeamHome.tsx:249`），没有创建界面。
- 服务端的会员接口 `POST /api/v1/live` 已实现（`server/src/api/public/plan-live.controller.ts:75`），按“能不能管理这个乐团、学习营或学校”判断权限（`server/src/domain/ecosystem/live.ts:90-100`）。
- 请求体 `LiveSessionInputDto` 的必填项：`title`、`hostUserId`、`assistantIds`、`audienceScope`、`startAt`、`endAt`、`allowBulletComments`、`inviteOnlyMic`、`replayDownload`；`courseId`、`quizzes` 可选。
- 后台的直播页能设助教（`apps/admin/src/management/model.ts:454`）。

**目标**

1. 教师工作台 `/teach` 加“直播”标签，列出自己管理范围内的直播。
2. “安排直播”表单：
   - 标题；开始、结束时间（按北京时间输入，复用 `lib/teach.ts` 的 `beijingInputToIso`）；
   - 面向哪个乐团或学习营：从 `workScopes` 里选；
   - 绑定课程（可选；要用 3D 同步课件就必须绑，见 A5）；
   - 助教：从本团成年老师里选；
   - 是否允许弹幕；连麦固定为“仅邀请”（B11 之前没有音视频）；回放不允许下载。
3. 已排的场次可以编辑和取消（`POST /api/v1/live/{id}/cancel`）。
4. 表单默认值和前端校验（结束晚于开始等）抽成纯函数并写测试；校验规则以服务端为准，动手前先读 `live.ts` 的保存逻辑（如第 285 行“结束时间必须晚于现在”）。

**允许改**：`apps/learn/src/components/teach/` 下新增直播相关组件、`lib/live.ts` 增加函数与测试。
**不许改**：`LiveRoomView.tsx`；服务端；后台直播页。

**不得退化**：工作台现有标签；直播课表与直播间。

**验证**：用老师测试账号排一场 → 出现在学堂直播课表 → 助教账号进入直播间能审弹幕；用无管理权限的账号确认看不到“安排直播”。

---

## 发现（执行中追加，不要删）

- （格式：日期 · 卡号 · agent · 发现内容 · 建议）
- 2026-12-10 · B1 · Claude · 原生确认框只有一句话，统一弹层要“问句标题＋说明”。20 处都是把原句拆开，措辞不变；本来没有说明的只留标题。替换后的接口调用、提示、刷新逐处在代码层核对，真实数据逐个点按要等有后端和 Docker。· 建议：A10 收口冒烟时按提交说明里的 20 行清单点一遍。
- 2026-12-10 · B13 · Claude · 服务端 62 处抛 `POLICY_DENIED`，只有 24 处带 `details.key` / `reason`，其余 38 处学堂只能显示兜底说明。· 已提 FR-59（`docs/handoff/frontend-requests.md`，附逐处位置）。
- 2026-12-10 · B13 · Claude · `GUARDIAN_CONSENT_REQUIRED` 在 `server/src/common/errors/codes.ts` 里登记为 422，但 `opportunity-rules.ts` 三处按 403 抛出。学堂按错误码判断，两种状态码都能显示正确说明。· 建议：负责人定一个状态码后统一；改状态码属于行为变化，要走契约流程。
- 2026-12-10 · B10 · Claude · `GET /api/v1/manage/homework-submissions` 固定按交上来的时间倒序（`courses/homework.ts` 里写死 `orderBy`），传 `sort` 不生效。作业页不加筛选、只取前 100 份，超过 100 份时最早交的看不到（作业页的老问题）。B10 的“下一份”已改为只取待点评的，不受影响。· 建议：后端让 `sort` 生效，或作业页做分页。
- 2026-12-10 · B10 · Claude · 学堂 `AppBar` 的返回键是“有历史就后退”，所以“保存并批下一份”用替换跳转，连批多份后返回键仍回到原处。没有下一份时也是替换到作业页；如果是从作业页进来的，历史里会有两条作业页，返回要按两次。· 建议：先这样；以后如果改成“返回到上级页面”，这里不用改。
- 2026-12-10 · B11 · Claude · **直播间自 `87617d5`（12-01）起一打开就 500**：组件在模块加载时解析内置演示队形，四个分段都没写 `type`，解析器直接抛错；Set 还写成 `{ id, beat }`（解析器只认 `count`），就算不崩队员也不会走位。A5 当时没有后端、没能实际打开页面，所以没发现。· 已修 `59d8ff7`：预设挪到 `lib/live-presentation.ts` 并加用例兜底。建议：A10 收口冒烟必须真正打开直播间（学员、老师各一次）。
- 2026-12-10 · B11 · Claude · 直播数据只有 `hostUserId` / `assistantIds`，学堂没有按用户 id 查昵称的接口，“主讲和助教名单”只能先写“主讲老师和 N 位助教”；老师端在线成员也只显示 id 尾号。· 已提 FR-60，排给 pi。
- 2026-12-10 · B16-S · Claude（验收 pi）· pi 把版主判定抽成共用函数时漏了原 `spaceMembership` 里“已被移出分区（SpaceMember REMOVED）不算”这一条，等于放宽了审核权限；验收时发现，pi 已补（`7062a69`，含单测与 e2e 断言）。另：pi 重新导出契约时一并补上了 dev 上滞后的 username 登录字段（`contracts/openapi.json` 此前落后于 `schema.d.ts`，自 `abc5d4b` 起），无行为变化。· 建议：抽共用权限函数的卡，验收时逐条对照原判定的每个分支。
- 2026-12-10 · 环境 · Claude · 磁盘只剩 100–200 MiB（460 GiB 已满）。`cloud-band-renderer` 的渲染用例要求剩余空间不少于输入加 768 MiB，会报 `CLOUD_RENDER_DISK_LOW`，门禁因此记 server.unit 1 项倒退，与代码无关。· 需要负责人清出空间（建议 ≥ 10 GB）后复跑。
- 2026-12-10 · B16-F · Claude · 卡片写版主可以“删除、警告、禁言、限流、上报、通过”，但服务端 `moderatorDecide` 只允许分区版主做 APPROVE / HIDE / ESCALATE，其余一律 FORBIDDEN，处罚由平台运营在后台做。学堂只放“通过、隐藏、上报平台”三个按钮，页面上写明“警告、禁言等处罚由平台运营决定”。· 若要给版主处罚权，另开卡改服务端权限，并在 Q10 里一起定。
- 2026-12-10 · B16-F · Claude · 处理时限 `slaDueAt` 来自运营队列：建单时给 24 小时，之后换成队列任务的时限；Q10 写的是 48 小时。学堂只按接口给的时间显示和标红，不自己算。· 负责人拍 Q10 时把时限一起定下，服务端按定下的改。
- 2026-12-10 · B16-F · Claude · 版主“上报平台”后，这条仍是 OPEN（只多了 `requiresHuman` 和理由），所以分页总数和首页“待审 N”都把已上报的算在内；学堂只能用“OPEN 且写了理由”推断已上报。审核卡要的发布人（未成年标记）、被举报次数、等待时长，接口也没有。· 已提 FR-61。
- 2026-12-10 · FR-60 · Claude（验收 pi）· 名字用 `memberDisplayName`，它把没填出生日期的账号当未成年人打码；老师账号没填时，直播课表会显示“主讲 王**”。· 老师认证时要求填出生日期，或服务端对已认证老师不打码；口径请负责人定。
- 2026-12-10 · B17 · Claude · `GET /api/v1/live` 只能按关键词、状态查，不能按乐团或学习营筛。工作台取最近 100 场（按开始时间倒序）再在前端按范围分组；一个人跨很多团、排课又多时，较早的场次会漏掉。已登记 FR-62。（已解决：服务端 `bb8427a`，学堂 `f9a867a` 改为按范围请求。）
- 2026-12-10 · B17 · Claude · 服务端开播、结束、取消都走 `staff()`，助教（本范围的成年成员）也能取消场次，而取消不能恢复。学堂只给主讲显示“修改”“取消这场”。建议服务端把“取消”收紧到主讲和范围管理员，要改再开 FR。
- 2026-12-10 · B17 · Claude · 主讲失去管理身份后（不再是管理员、教练或营负责人，或被判为未成年），服务端连他自己的场次也不让改、取消、开播：`staff()` 对主讲还要再过 `manager()`。学堂按同一条件隐藏按钮，并写明原因。
- 2026-12-10 · B17 · Claude · 学习营的助教暂时不能在学堂里选：学堂没有“列出营里成年成员”的接口。表单里提示请运营在后台直播页设置（`apps/admin/src/ecosystem/LivePage.tsx` 能设）。
- 2026-12-10 · B17 · Claude · 卡片“允许改”只列了 `components/teach/` 和 `lib/live.ts`。排课、改课需要自己的页面，所以另加了 `app/teach/live/new`、`app/teach/live/[id]/edit` 两个路由，`app/teach/page.tsx` 也改为读 `tab`、`live` 参数，以便保存后回到“直播”标签。
- 2026-12-10 · FR-61 · Claude · 学堂已接上（`e758a72`）。“已上报平台”改看 `escalatedAt`；首页“待审 N”的查询带 `escalated=false`，已上报的不再算进去（上面 B16-F 第三条解决）。迁移把旧的“待审且写了理由”回填为已上报，上报时间取 `updated_at`，是近似值。
- 2026-12-11 · FR-62 · Claude（验收 pi）· 范围检查放在后台和学堂共用的列表函数里：后台如果只传 `scopeType` 或只传 `scopeId` 会回 400，两个都传会被收窄。后台直播页现在只传关键词和状态，不受影响。另：`PlanListQueryDto` 本来就有 `scopeType`、`scopeId` 两个字段，考勤、消息等用它的接口也会收下这两个参数，这次没动。· 先这样；后台以后要按范围筛时直接用这两个参数。
- 2026-12-11 · B15 · Claude · 卡片“不许改作业布置的逻辑”。布置成功后要接着提示发群，所以 `HomeworkNew.tsx` 只改了成功后的跳转：带上 `?created=1` 回到作业页，作业页顶部提示“作业已布置”并给“发到班级群”；布置本身的请求和校验没动。工作台“直播”标签（`LivePanel.tsx`）也加了按钮，和直播课表一样只对主讲、助教且还没结束的场次显示。
- 2026-12-11 · B15 · Claude · 链接用 `window.location.origin` 拼：在测试站生成的海报指向测试站，换域名后自动跟着变。微信内置浏览器不支持 `<a download>`，所以在微信里“保存图片”改为提示“长按海报保存或转发”；电脑和其他浏览器直接下载 PNG。· 真机上（安卓、苹果的微信）复制文字、长按保存、扫码打开，等有真机时补验。
- 2026-12-11 · B3 · Claude · 卡片写“成绩问询只对教学组显示”。服务端问询只认“已认证的乐团管理员”（`server/src/domain/ecosystem/inquiries.ts` 的 `leaderTeams`），乐团管理员的主身份可能是家长或机构成员，只看教学组会让真正能提问询的人看不到。学堂改为“教学组或乐团管理员，且不是未成年人”（`lib/persona-groups.ts` 的 `eventsLeaderView`），截止提醒标红和清单“下一项”用同一条件。· 先这样；负责人如果只想给教学组，改这一个函数即可。
- 2026-12-11 · B3 · Claude · 未成年人如果有工作台（比如学生声部长），“工作台入口”仍放在“我的”最上面，不收进“更多成长档案”，所以这类学生首屏是 6 项。入口清单和说明抽到新文件 `lib/me-menu.ts`（卡片“允许改”没列），测试锁住首屏 5 项、说明原文和链接地址。验收截图要 demo 账号，等 Docker 起来后补。
- 2026-12-11 · B12 · Claude · “我的 → 真人接力答疑”进去的是老师收件箱：返回键回工作台，学员看到自己的提问底下有“回复指导意见”和“提交回复”，点了只会被服务端拒（只有被指派的老师、且状态是待回复才能回复）。`GET /me/companion-handoffs` 同时返回“我问老师的”和“指派给我的”，学堂按 `teacherUserId` 是不是自己分开：学员只看状态和老师的回复，被指派的老师才有回复框；工作台标签只列学员问我的。接口没给提问人的 id，只能这样推断。
- 2026-12-11 · B12 · Claude · 桌面页头原来按官网的居中 1200px 排，字标离左边 150px 左右，和贴边的左侧栏对不上；页头连 2px 码线和底边框共 67px，比侧栏和正文预留的 64px 多 3px，压住了侧栏顶部。改为字标格和侧栏同宽、同样左边距，码线的藏青段盖住侧栏宽度、藤黄段接在后面，页头正好 64px。字标图 `/brand/logo.png` 来自官网，本地只开学堂时显示成替代文字，线上同域名下正常。
- 2026-12-11 · B2 · Claude · 爱好者的“社区热门问答”：卡片写 `GET /questions`，但它只按发布时间倒序（`server/src/domain/ecosystem/community.ts` 的 `list()` 固定 `orderBy id desc`，`sort` 参数收下不用），没有“热门”。改用已在契约里的 `GET /community/feed?tab=recommended&type=QUESTION`，就是社区首页“推荐 · 问答”那一份，取前 3 条，卡片也用社区首页的 `FeedCard`。不需要新 FR。
- 2026-12-11 · B2 · Claude · 机构收件箱 `GET /org-center/{orgId}/requests` 只对机构所有者、管理员开放（`org-billing.ts` 的 `authorize` 默认按管理权限查），机构还要有有效会员（`entitlement`，否则 403 `MEMBERSHIP_REQUIRED`）；卡片只写了“机构 id 从我的机构取”。首页按 `role` 和 `membershipStatus` 分三种（`lib/home-today.ts` 的 `orgTarget`）：能看收件箱的看最快截止报价的 2 条；管理员但会员没开通或到期，给“开通会员”；普通成员给机构中心入口，不发收件箱请求。
- 2026-12-11 · B2 · Claude · 待批请假 `GET /me/leave-requests?scopeId=` 只对乐团管理员、教练开放（`graph-access.ts` 的 `teamAllowed`），声部长会被拒，首页只查这两种角色的乐团。顺带发现工作台“出勤与作业”对声部长也放了“待批请假”，打开必然报错；规则挪到 `lib/teach.ts` 的 `leaveTeams`，工作台和首页共用，已另修（`9bc762c`）。
- 2026-12-11 · B2 · Claude · 演员的招募机会：`GET /opportunities` 只按发布时间倒序，不能按截止时间排。首页取最新 30 条，在前端挑演出和乐团类、没过截止的，按截止时间取 3 条（`performerPicks`）。招募很多时，发布得早、截止也早的可能不在这 30 条里；要准就得接口支持按截止时间排。先不提 FR，等有真实数据量再看。
- 2026-12-11 · B4 · Claude · 跟练工具默认收起，`AssessmentPanel` 第一次展开才挂载，之后收起只隐藏、不卸载（摄像头只在 6 秒采样时开）。同意状态和自测记录也改为展开后才请求。B5、B6 改面板内部时注意它不再随页面一起加载。
- 2026-12-11 · B4 · Claude · 锁住的课时页原来只写原因、没有入口。上一节/下一节里锁住或准备中的课时链到课程页，用课程页顶部现成的开通引导（登录、开通会员、购买、阶段解锁）；课时页的“还没解锁”卡也加了“去课程页看看怎么解锁”。服务端取标题的函数放在 `lib/page-meta.ts`（卡片只说新增纯函数文件；这个要发请求，不纯，带测试）。
- 2026-12-11 · B4 · Claude · 标题走 Next 16 的流式元数据：普通浏览器和微信 UA 拿到的 `<title>` 在 `<body>` 里，浏览器标签页显示正确；Next 内置名单里的爬虫（百度、搜狗、Slack、WhatsApp 等，见 `next/dist/shared/lib/router/utils/html-bots.js`）拿到的在 `<head>` 里，已用 curl 核对。不在名单里、只读 `<head>` 的链接预览可能看不到课名；要全部改成阻塞输出，就在 `next.config.ts` 设 `htmlLimitedBots`，代价是页面要等标题接口（最多 3 秒）。先不改。
- 2026-12-11 · B4 · Claude · 内嵌预览浏览器里 CSS 过渡和平滑滚动不会动，量出来停在起点。验收时先关掉过渡再量（镜像的 `scale: -1 1` 就是这样核对的）。展开跟练工具时的滚动改用直接跳转，和学堂其他 `scrollIntoView` 一致。
- 2026-12-11 · B7-S · Claude（验收 pi）· dsh 两次被上游限流、超时打断，留下未提交的初稿；转给 pi 审查补齐后提交，验收后合入 dev（`874e220`），dsh 工作区的初稿收进了 `git stash`。`MIME_EXT` 是所有上传用途共用的，加了 `application/json` 之后，运营如果在设置里给别的用途也加上 JSON，那些用途只做“能解析”检查（只读前 64 KiB），没有时间轴校验。默认设置里只有 MARKET_ASSET 带 JSON。
- 2026-12-11 · B7-S · Claude（pi 提出）· 买家下载的 JSON 带 `xmarchingLicense`。时间轴校验为了让买家能挂到自己的课时而放行这个字段，结果买家也能把它当作自己的作品再上架，再卖时许可证被覆写。要拦得先定口径，记为 Q11。
- 2026-12-11 · B7-F · Claude · 预演框用前端的 `parseTimelineV1`，它只挑认识的字段、多的忽略；服务端 `TIMELINE_SCHEMA` 更严，多余字段会拒。所以预演通过的文件仍可能在上传确认时被拒，界面会提示“服务器校验没通过”。预演框自带的示例已用服务端 schema 校验，能通过。要彻底对齐，得把 schema 放进 `packages/timeline` 前后端共用，先不做。卡片没要求，但加了“从文件载入”，否则大文件只能粘贴。
