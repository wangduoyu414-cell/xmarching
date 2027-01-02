# 北京验收站与本机展示数据

北京站用于受控验收。交付方负责准备版本、核对服务、部署、备份、演练和回退。甲方用[受限编辑账号](../../docs/plan.md#p03)试编、预览和发布验收内容。未隔离的字段由交付方代录。站点入口和凭据经受控渠道交付。

[项目说明](../../docs/README.md) · [发布检查](../../docs/release.md) · [备份与恢复](../OPERATIONS.md#数据保护恢复和回退) · [本机联调](../LOCAL-FULLSTACK.md)

## 先确认环境

| 用途 | 数据与运行边界 |
|---|---|
| 本机开发 | 开发库可按需导入 `SEED_DEMO`。资料预览使用独立项目和 `SEED_PUBLIC_CONTENT` |
| 自动化测试 | `xmarching_test` 或符合[测试入口](../../server/scripts/e2e.cjs)要求的专库，专用 Redis 15 号库。测试可能清空该库 |
| 本机展示 | 仅 `xmarching_showcase`，独立账号、Redis、索引和存储桶。仅使用本机模拟服务及获准公开的展示素材 |
| 北京验收 | 独立 Compose 项目、MySQL、Redis、搜索、MinIO 和 Mailpit。逐项核对外部通道设置，未批准的真实外发和支付保持关闭 |
| 正式服务 | 独立配置和数据，按[生产维护手册](../OPERATIONS.md)部署。禁止导入演练账号、展示视频、模拟授权或占位协议 |

[验收配置](compose.yml)在主机回环地址映射 API 18310、官网 18311、后台 18312、对象存储 18313 和学堂 18314。[网关](nginx.conf)按域名区分官网与后台，`/learn` 和 `/learn/` 下面的请求进入学堂，`/learning` 保留官网。实际地址、端口、运行版本和可用容量均从目标环境核实。[共享配置](nginx-shared.conf)包含禁止索引响应头，仍需独立控制访问范围。

## 已有验收站升级

首次安装用 [init-credentials.py](init-credentials.py) 生成只读配置。旧站不要重跑初始化。先在受限环境核对 `acceptance.env`，必须明确设置 `USER_WRITE_MODE` 和 `COMMUNITY_READ_ONLY`。未核准写入时分别使用 `READ_ONLY` 和 `true`。已批准的显式范围保持不变。指定试用采用 `INVITED` 和 `USER_WRITE_IDS`，截止时间用 `USER_WRITE_UNTIL`。社区另行批准后才可解除停写。

### 核对中转文件和可用空间

用 Python 3.11 或更高版本运行[旧版中转包核验工具](verify-incoming.py)。在北京验收站以可读取站点和镜像的账号执行 `python3 verify-incoming.py <旧版本的12位编号> ...`。工具只读，逐项核对非当前版本的切换记录、传输清单和压缩包、源码和部署配置文件摘要、四个应用的镜像编号与架构。任一项不符时保留文件并核查原因。

清理前另行确认版本和文件范围，在发布锁内重复核验。只处理获准清单中对应版本 `/srv/xmarching/incoming/<编号>/` 顶层的中转压缩包，保留清单、历史发布目录、镜像、嵌套目录、备份和业务数据。以清理后的实际可用空间核算预算。复用未变更前端时，核对原应用、共享依赖、构建配置、运行参数及镜像摘要，记录原始构建版本和新标签的对应关系。按传输、解包、镜像构建、隔离恢复、切换逐项估算峰值并持续采样。余量低于本次批准下限时停止升级。

### 确认版本与备份

1. 在批准范围内核对目标主机、运行中的应用摘要、数据卷、迁移记录、任务状态和可用容量。空间预算包括镜像展开、源码、数据库备份、媒体和临时文件。容量或恢复条件不足时停止升级。
2. 将受审查提交、`SOURCE.sha256`、镜像摘要和配置清单放在独立发布目录。示例采用 `/srv/xmarching/releases/<发布编号>/source` 和同级 `ops`。镜像名称参照 [Compose](compose.yml)，检查目标 CPU 架构、标签与摘要，预先加载候选镜像。保留当前版本和可回退版本。
3. 在主机受限 Bash 会话设置 `RELEASE_ID` 为经核验的发布编号。已有站点始终叠加 [upgrade.override.yml](upgrade.override.yml)，关闭自动初始化。以下命令按联合发布执行。仅复用已固定官网镜像时，另设 `WEB_RELEASE_ID` 并叠加 [backend-only.override.yml](backend-only.override.yml)。该覆盖文件只替换官网镜像，其他镜像引用仍需独立核对。

```bash
: "${RELEASE_ID:?Set the approved release ID}"
BASE="/srv/xmarching/releases/$RELEASE_ID"
ACCEPTANCE_ENV=/srv/xmarching/shared/acceptance.env
acceptance_stack() {
  sudo -n env RELEASE_ID="$RELEASE_ID" docker compose \
    --env-file "$ACCEPTANCE_ENV" -f "$BASE/ops/compose.yml" \
    -f "$BASE/ops/upgrade.override.yml" "$@"
}
acceptance_stack config --quiet
acceptance_stack run --rm --no-deps -T init < /dev/null || exit 1
acceptance_stack ps -a
sudo -n sh -c 'cd "$1/source" && sha256sum --quiet -c SOURCE.sha256' sh "$BASE"
sudo -n env RELEASE_ID="$RELEASE_ID" bash "$BASE/source/deploy/backup-mysql.sh" \
  "$ACCEPTANCE_ENV" "$BASE/ops/compose.yml" /srv/xmarching/backups
```

检查数据库备份及摘要，同时备份媒体、网关配置与密钥环。按[隔离恢复步骤](../OPERATIONS.md#数据保护恢复和回退)验证恢复能力。不要将完整环境、Cookie、密钥或包含个人信息的日志放入验收记录。

### 迁移、切换与回退

本验收站按已获授权的范围开放[新闻助手](../../.agents/skills/xmarching-news/SKILL.md)。只允许已有新闻编辑权限的人员主动授权指定桌面客户端。只处理选中的已发布新闻及其改稿，发布在网站完成。核对[后台网关](nginx.conf)两条 OAuth 发现路径与 API 代理、本人撤销及不带授权时的拒绝结果。关闭时以 `NEWS_AGENT_ENABLED=false` 覆盖验收站 Compose 参数并重建 API，持续在同一部署配置中保留覆盖值。核对其他站点的配置保持原状。

本机工作区和网站设计分别核对后台构建参数 `VITE_AGENT_WORKSPACE`、学堂构建参数 `NEXT_PUBLIC_AGENT_WORKSPACE` 和 API 的 `WEBSITE_DESIGN_ENABLED`。[工作助手](../../docs/staff-assistance.md)还需 API 开关 `ASSISTANCE_ENABLED`。以上四项默认关闭，按批准范围逐项核验。保留新闻授权时也需分别检查。

本次授权范围包括上述工作区和设计开关。[云盘试用](../../docs/project-drive.md#验收站试用)仅限本次批准的三个既有账号，每人 16 MiB。在受控环境中写入固定的 `DRIVE_TRIAL_IDS`，不随新增用户自动变化。核对普通用户仍只读、社区只读、支付关闭、销售关闭。保留原账号、权限、会员和历史业务记录。后续发布先核对授权范围。

首次应用[作品云盘迁移](../../server/prisma/migrations/20270102031000_work_drive/migration.sql)时，在恢复副本上核对旧表、支付业务枚举和迁移记录。未批准启用时，不写入容量配置，核对三个新表均为空、上传和销售关闭、队列无新增云盘调度。后续升级保留已有配置和文件，按[云盘回退条件](../../docs/project-drive.md#部署与验收)复核。

更新仅运行增量迁移。逐场清单默认关闭，升级不补建旧报名清单。保留原账号、角色、记录和媒体。回退前核查学习营展示选择、同步待办和报名审批，旧程序运行期间暂停受影响的新增写入。

升级覆盖文件的 `init` 只用候选镜像校验实际生效配置。缺项、非法值或输出的写入范围与批准记录不一致时停止升级。配置有变动时重新预检。先暂停受影响入口并处理在途任务。现有站点先核对迁移差异。需要迁移时在批准窗口执行下列命令，逐条检查结果。停止 `server` 会同时停止 API 与任务处理。无新增迁移时跳过停机迁移步骤。

```bash
acceptance_stack stop server
acceptance_stack run --rm --no-deps -T init pnpm db:migrate < /dev/null
acceptance_stack run --rm --no-deps -T init pnpm exec prisma migrate status < /dev/null
```

迁移失败时保留现场，核对迁移记录和备份后决定修复路径。不要重跑安装种子。**只有首次安装空环境**才使用基础 Compose 的 `init` 初始化存储、迁移和基础种子。已有库需补通知模板或配置时，单独核对缺项并执行已审查的增量变更。

```bash
acceptance_stack up -d --no-deps --pull never server web learn admin < /dev/null
acceptance_stack ps -a
curl -fsS http://127.0.0.1:18310/api/v1/health
curl -fsS -o /dev/null http://127.0.0.1:18311/zh-cn
curl -fsS -o /dev/null http://127.0.0.1:18312/healthz
curl -fsS -o /dev/null http://127.0.0.1:18314/learn
```

等待服务就绪，核对实际运行镜像。比对并安装经审查的主机网关配置后执行 `sudo -n nginx -t && sudo -n nginx -s reload`。从外部浏览器逐项检查以下 25 个访问点，按[发布检查](../../docs/release.md)留存脱敏结果。未开放功能须核对关闭行为。

| 范围 | 每项单独记录结果 |
|---|---|
| 网关 | HTTPS 跳转、证书链、API 健康、禁止索引、官网域拒绝后台 API |
| 官网 | 中文首页、其他语言首页、资讯详情、图片、`/learning` 介绍页 |
| 学堂 | `/learn` 首页、静态资源、登录回跳、课时权限、私有媒体越权拒绝 |
| 后台 | 站点接口、国家接口、验证码与登录、编辑账号权限、未授权直链拒绝 |
| 内容与通知 | 上传确认、草稿预览、发布刷新、撤下后公开页失效、站内通知回跳 |

通过后再原子更新 `current` 发布标记。固定端口上的应用在容器替换时已切换，单改标记不会恢复运行版本。

若检查失败，暂停受影响入口。确认旧版本兼容现有数据、迁移、任务与密钥后，重设发布编号和目录，恢复对应配置与镜像，重新启动应用并复测。无法兼容时优先向前修复。涉及数据恢复须另行确认切换范围，不直接覆盖在用库。

首次启用新版文件服务前，先应用 [作业媒体绑定迁移](../../server/prisma/migrations/20261213140000_homework_media_binding/migration.sql)。保留空值和已有收件，不回填历史授权。旧客户端升级后，未绑定作业的暂存须重新上传。

回退前核对上述迁移及 `20261212090000_homework_recording_withdrawal` 和 `20261212091000_homework_expired_consent`。保留新增列。回退目标不校验作业绑定时先关闭录制入口并验证拒绝上传和提交。禁止切回忽略 `recordingRevokedAt` 的旧程序。用已撤权样本验证原件、点评和新签名均被拒，重新授权只作用于新收件。

只读验收允许已获授权的课时申请短期播放凭证。保留原有课程、直播受众、协议和会话校验，只读用户不记录学习进度或开课活动。验收时同时检查免费视频、互动课、未获权回放以及进度写入拒绝。

### 追加可编辑的演示内容

核对备份恢复结果和站点容量后，先在隔离副本上演练迁移与导入。已有北京站只使用 [增量脚本](append-content.mjs) 和 [双语内容](acceptance-content.json)，保持用户写入、社区写入和支付关闭。禁止在已有站点运行本机整库造数脚本。

在上文的升级环境里完成迁移后，使用候选镜像并将增量脚本、双语内容与 `scenario-records.mjs` 所在目录只读挂载到 `/kit`。在服务工作目录运行 `node /kit/append-content.mjs` 预览，核对目标、栏目、图片和新增数量，确认后加 `--apply` 一次性写入，再用 `--verify` 读取状态。首次新增 1 场明确关闭报名的虚构排练、3 个场次、3 张相册图片和 2 篇文章，并记录文章初始版本。短链接冲突、资料不齐或仅部分存在时中止。再次执行保留人工编辑与下架状态。

学习营示例须单独授权。使用同一脚本加 `--camp` 预览，仅在已核准时运行 `--camp --apply`，再运行 `--camp --verify`。首次只追加一篇带「学习营示例」标签的资讯和初始版本，复用原有封面。只改标题、正文、摘要或封面时保留该标签，去标签或撤稿可将其移出学堂。不建营期、不分配教师账号或权限、不生成报名订单。

真实验收站和独立本机展示库在 `--apply` 的数据库事务提交后，按最新可见状态逐条同步本批赛事和文章到启用语言的索引，刷新缓存并核验中文标题。重复执行不会覆盖改稿。隔离恢复库仅验数据，禁止连接在用搜索和缓存。索引阶段失败时保留已提交的记录，排查服务状态后只运行 `node /kit/append-content.mjs --sync-search`，含学习营时加 `--camp`。核对 `synced` 与 `visible`，后者仅统计当前可见条目。通过官网 `/zh-cn/search?q=八拍&type=ARTICLE` 和两篇文章的当前完整标题核验命中，核对空分类与全部数。再从 `/learn/camps` 打开训练安排。下架演练只在独立本机完成。

北京验收站每个 API 进程的 `JOB_CONCURRENCY` 固定为 1。发版时逐个构建、检查和切换服务，记录磁盘、可用内存、实际换页和队列等待。仓库的常规容量要求保持有效，单次授权例外仅在当次记录。不要在共享主机并发运行转码和恢复演练。

从后台赛事列表的「日程与资料」修改场次和相册，从文章列表编辑正文、封面和发布状态。页面通过原有接口读取内容。此次授权提交的 19 段 MP4 位于 `docs/showcase-videos/`，其中 V16 有两条分轨。每段 10 秒，合计 136,826,165 字节，约 130.5 MiB。该目录的 README 是历史拍摄清单，归档和使用范围以本手册为准。已存在的媒体逐段核对后复用，保留网站原有访问范围。部署包不需要再次携带视频源文件。

## 本机展示库

在专用本机 MySQL 中创建新库，授予仅限该库的权限。已建库时先核对用途与已有内容。

沿用旧版本机展示数据时，可在仓库根目录执行 `node deploy/beijing-acceptance/patch-local-showcase.mjs` 预览差异。脚本使用已构建的服务端和 `.local/qa/qa.env` 中的本机测试连接，只访问 `127.0.0.1:43307/xmarching_showcase`。确认后在命令末尾追加 `--apply`。仅修正仍匹配旧示例值的文案和关联，保留自编内容、原始文件、账号和赛程。

```sql
CREATE DATABASE xmarching_showcase CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
```

按[服务端说明](../../server/README.md)安装依赖。另开独立终端，在进程环境中注入完整展示配置，防止回落到开发库。启动依赖后，先检查以下条件，再执行写入命令。

- `DATABASE_URL` 指向本机展示库。使用专用 Redis 和搜索服务，公私桶分开并预先建好。`NODE_ENV=development`，`SEED_DEMO=false`、`SEED_PUBLIC_CONTENT=false`，`STORAGE_PROVIDER=MOCK`、`VOD_PROVIDER=MOCK`，存储地址指向本机。
- `SHOWCASE_ADMIN_PASSWORD` 与 `SHOWCASE_MEMBER_PASSWORD` 需在启动进程前注入，至少 16 位、非弱口令且互不相同，另设基础种子的 `ADMIN_BOOTSTRAP_PASSWORD`。不要在命令行明文传递。已有后台管理员默认保留口令，仅明确重置时使用 `--reset-admin-password`，首次登录按提示改密。展示脚本即使保留原密码也会给固定后台账号补授 SUPER_ADMIN。该账号不得交给甲方或用于最小权限验收。
- `VIDEO_DIR` 指向获准展示的 MP4 目录。文件命名见[导入脚本](populate-showcase.mjs)，重点核对 V08、V11、V15 和 V17。**V15 会生成公开副本，禁止使用真实学生作业。** 准备 FFmpeg 和 ffprobe，缺少文件时对应视频可能不可播放。
- 单独补图或换片时只更新对应记录，先备份并核对目标版本。不要重跑整库展示脚本。该脚本会初始化其他演示数据及角色，不能用于现有站点的日常更新。

从仓库根目录执行。导入会更新展示用户、内容、功能开关和模拟存储桶策略。已有受控桶策略时核对公开路径后可传 `--keep-bucket-policy`。不得把本机命令直接用于远程库，验收站样本导入另行核准目标、备份和影响范围。

```bash
: "${VIDEO_DIR:?Set the approved local video directory}"
pnpm --dir server build
pnpm --dir server db:migrate
pnpm --dir server db:seed
node deploy/beijing-acceptance/populate-showcase.mjs --video-dir "$VIDEO_DIR"
```

使用同一展示配置运行 `pnpm --dir server dev`，再按[本机联调](../LOCAL-FULLSTACK.md#四端联调)启动前端。检查视频的探测时长、课时、课程合计和实际播放。无正式协议时保持注册限制。

<a id="local-scenarios"></a>

### 补充本机业务场景

在独立端口环境，使用同一套本机展示配置运行 `node deploy/beijing-acceptance/supplement-local-archive.mjs --isolated` 预览归档内容，核对后追加 `--apply`。此模式只读取进程环境，限定回环地址的展示库 53307、Redis 56379 的 0 号库、存储 39170 和搜索 57700，要求模拟存储与点播，关闭基础展示种子和公开内容种子。省略 `--isolated` 时沿用原本机 QA 配置和端口。

新初始化的本机展示库另含一场本团合排直播，方便核对[教师登录回到指定场次](../LOCAL-FULLSTACK.md#跨页面联调)。已有人工编辑的展示库请从工作台手动安排场次，保留原有记录。

在完成基础展示数据、对象存储及历届资料导入的独立环境执行。使用 Node.js 24，把 `LAB_ENV` 指向本机开发模式的独立展示配置。脚本只接受本机 `xmarching_showcase`，先查连接、必要来源与已存在的样本。不要向正式服务或普通开发库导入。

```sh
node --env-file="$LAB_ENV" deploy/beijing-acceptance/seed-scenarios.mjs
node --env-file="$LAB_ENV" deploy/beijing-acceptance/seed-scenarios.mjs --apply
node --env-file="$LAB_ENV" deploy/beijing-acceptance/seed-scenarios.mjs --verify
node --test deploy/beijing-acceptance/seed-scenarios.test.mjs
```

默认预览各类记录的现有数量和缺项。确认目标为本机展示库后用 `--apply` 事务写入，使用 `--verify` 只读核对。已有样本被人工处理后遇到差异会停止补写。样本覆盖分组练习、提交与点评、排练、免收费报名、订单、对话、招募和协作。以实际核验输出为准。完成演练后保留独立库，重新开始时另建隔离环境。

在同一隔离展示库中还可按需补充本季赛程、相册、知识卡和双语正文。先用上面的脚本准备冬训数据。补充脚本单独创建无登录凭据的虚构复核人、模拟认证记录和作者，保留未通过复核的历史样本。仅在免签署的 `LEGAL_NOTICE` 为空白且无历史版本时初始化本机练习说明。原有账号、隐私政策、注册协议和签署要求保持不变。已有赛事场次或附件时停止补写，避免混用人工记录。请在启动网站前完成导入，运行中的页面可能需要等待缓存失效。

```sh
node --env-file="$LAB_ENV" deploy/beijing-acceptance/supplement-local-views.mjs
node --env-file="$LAB_ENV" deploy/beijing-acceptance/supplement-local-views.mjs --apply
node --env-file="$LAB_ENV" deploy/beijing-acceptance/supplement-local-views.mjs --verify
```

从官网进入本季赛事、`/zh-cn/community/cards/brass-eight-count-spacing` 和 `/zh-cn/legal/legal-notice`。核对场次顺序、相册、作者与复核时间、关联课程与装备，以及中英文段落和列表。未公布的隐私政策仍应显示未找到。

检查专题中的公开课与作品，核对已公开机构、带多个规格和图片的器材、无图片商品、公开招募和仅成人可见的教练招募。未通过专家复核的知识卡、未公开的档案和未发布的协议保留访问限制。媒体准备可使用[本机视频处理](../../.agents/skills/xmarching-media/SKILL.md)，不覆盖原件。

用访客和有完整成人资料的展示账号分别打开同一条成人限定招募。只有后者可见。旧版合作需求允许读取历史标题和说明，查看报价或成交不修改原表。复查报名修改时以原报名号重新获取报价，在核对页核对人数、材料和费用。仅查看时停在确认前。

工作目录演练使用一次性专用目录。分别测试空目录、同批建议、不同批次及过期文件，记录浏览器是否能调用系统目录选择器。不支持目录授权时手动导出并载入建议。

### 只读检查

服务端构建完成后，在具备只读数据库权限的环境运行。以下脚本均支持 `--env-file` 和 `--server-dir`。已有进程变量优先于文件，切库前核对 `DATABASE_URL`。

```sh
node deploy/beijing-acceptance/check-demo-markers.mjs
node deploy/beijing-acceptance/check-content-readiness.mjs
```

退出码 0 表示本项通过，1 表示发现公开演示标记或课程不足，2 表示配置或执行失败。展示内容应无公开演示标记。课程检查读取实际点播配置、时长、教学要领、常见错误和已发布的 3D 示意等信息。真人示范、权利凭证和真机播放仍按[发布检查](../../docs/release.md)单独验收。

<a id="photo-audit"></a>

### 报名旧图与队徽核对

用[只读检查](check-registration-photos.mjs)列出报名图片的内部编号、用途、存储桶类型、归属检查及队徽引用。可在迁移前运行。只需读取登记和文件关联，切勿在验收记录里保存联系人或签名地址。

```sh
node deploy/beijing-acceptance/check-registration-photos.mjs --server-dir server --env-file /secure/xmarching-readonly.env
```

退出码 0 表示未检出待核记录，1 表示发现历史公开对象、异常或队徽引用，2 表示执行失败。引用相同文件只能说明存在关联，无法定位另存的副本及 CDN 缓存。逐项核实公开依据后再决定是否下架、替换或清理缓存。迁移不会移动历史对象或改动已公开队伍。回退版本须继续支持私有附件和公开许可。
