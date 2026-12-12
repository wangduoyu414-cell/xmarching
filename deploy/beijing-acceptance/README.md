# 北京验收站

> 2026-11-30（经负责人明确授权清理无容器旧镜像释放空间至 5.38 GiB 后）：已完成四应用全量联合部署 `7ccc5ada98f6af6d7af47d2e159ada66e5216abc`（含前端 Phase 1–5 全部改版与后端至迁移 83 全部适配）。当前 `/srv/xmarching/current` 指向 `/srv/xmarching/releases/7ccc5ada98f6`；上线前已备份校验 `xmarching-20261130T151811Z-1699956.sql.gz` 并完成 `70→83` 隔离迁移演练（235 表、0 未完成）；生产迁移后 83 项完成 / 0 未完成、原 5 篇文章与 1 个用户保留、21 项开关全关、未 seed；Nginx 校验重载并 25/25 项公网 HTTPS 验收通过，当前磁盘仍余 3.4 GiB（保留 `d295f3895510` 回退目录与镜像）。外部真机与正式外部账号仍待验收。

官网使用 `xmarching.wangduoyu.online`，后台使用 `xmarching-admin.wangduoyu.online`。两条 A 记录指向北京主机 `49.232.229.239`。端口 80 仅处理证书验证和 HTTPS 跳转，官网和后台登录页可直接通过 HTTPS 打开。管理操作使用后台账号，个人中心使用官网账号。证书由该机现有 Certbot 定时任务续期。配置和业务数据均在 XMarching 自己的目录及 Compose 工程内。

## 当前发布与凭据

- 当前四应用统一为 `d295f38955100365a00cb637713fad6d77ec9855`，current 指向 `/srv/xmarching/releases/d295f3895510`；源码清单 SHA-256 为 `7af9dbdd058fd4337b1845c7dbd8a09dff0ed7b6e85f6fd9265925cdb713f59e`。Linux amd64 镜像摘要见 `RELEASE.json`，运行核验见 `RECEIPT.json`、`HTTP-CHECKS.json`；compose + upgrade 禁用安装 seed。
- 2026-11-29（纽约；北京 11-30）第 4 批联合更新机会与投递、需求单与成交、机构中心、作品市场与创作中心、家长购买同意，以及 FR-45～47。70 项迁移、0 未完成，原 5 篇文章、1 个用户保留，课程/课时 0，19 个新开关全关；未导入演示数据。
- 更新前备份 `xmarching-20261130T033423Z-3670755.sql.gz` 并核对 SHA/gzip；另保留 `xmarching-20261129T205129Z-2400186.sql.gz`、`xmarching-20261129T154154Z-1421321.sql.gz`，共最近 3 份数据库快照及唯一媒体备份。本批没有迁移，未重复隔离恢复；沿用第 2 批 69→70 的恢复演练（`beijing-batch2-restore-resumed.log`、`MIGRATION-CHECK.log`），临时库/账号当时已清理。
- 第 4 批当时为兼容应用更新（A），未更改依赖、数据库结构或运行配置。11 月 30 日准备改版时，已按保留策略清理第 3 批及更早版本，保留当前 `d295f38` 供下一版回退。新候选为 C 类受限回退，尚未迁移；不能再将第 3 批写成可用回退。
- `/srv/xmarching/shared/acceptance.env` 和 `access.txt` 仅 root 可读。前者是运行配置，后者只含验收人员需要的入口与账号。验收时已完成管理员首次改密，交接卡中为可登录的当前密码。前台验收账号使用测试邮箱，与注册协议及真实用户资料分开。交接卡只列官网测试账号和后台管理账号。
- 宿主 Nginx 的专属站点为 `/etc/nginx/sites-available/xmarching-acceptance`，共用片段为 `/etc/nginx/snippets/xmarching-acceptance.conf`。两个域名都关闭 HTTP Basic 验证。曾通过浏览器验证的访客再次打开页面时，响应会清除旧的 `xm_qa` Cookie。上传由应用发放签名，私有文件由对象存储验证访问权限。
- `init-credentials.py` 仅用于首次创建全套凭据，拒绝覆盖已有配置。`create-member.cjs` 在明确的北京验收环境内创建一个合成访客，只从标准输入读密码。密码卡、数据库导出和密钥保存在受限目录。
- 源码、依赖清单与操作配置各自校验。数据库、Redis、搜索和拦截邮件服务没有对外发布的监听端口。官网、后台、API、文件服务只经宿主回环地址接入 Nginx。这里的测试提供方仅用于验收。正式生产启动继续使用项目的生产校验和真实服务。

## 维护操作

官网/学堂联合更新时，使用同一提交构建 frontend.Dockerfile 的 web、learn、admin 三个目标；后端小补丁可沿用已核验的前台镜像，在发布目录的 compose 与 RELEASE.json 中明确固定各自版本。学堂进程 3081 只映射宿主回环 18314。新网关只将 `/learn` 与 `/learn/` 转给学堂，`/learning` 保留官网。联合更新不叠加 backend-only.override.yml；先确认四个应用健康，再执行 Nginx 配置检查/重载与 current 切换。当前网关已生效，实际版本以上方发布记录为准。

从 23 项迁移的旧 API 升级时，先完成备份与目标库核验，再停止旧 server（同进程含 worker），执行迁移并立即启动新 API。赛事收藏会搬到 follows 并收窄原字段，旧进程不能在此期间继续写入；迁移后按前滚修复处理，不直接回切旧 API。新增任务调度也不兼容旧 worker。课程 JSON null 由迁移 43 归一为空数组，已有技能数组保留。共享 Nginx 上限 210 MiB 为 200 MiB 作业上传预留 multipart 开销；实际文件用途、大小与私有访问仍由后端限制。

以下命令在北京主机的受限管理会话中运行，按实际发布目录设置版本，不要将读取到的密钥输出到终端日志。

```sh
release=d295f3895510
base=/srv/xmarching/releases/$release
dc() {
  sudo -n env RELEASE_ID="$release" docker compose \
    --env-file /srv/xmarching/shared/acceptance.env -f "$base/ops/compose.yml" -f "$base/ops/upgrade.override.yml" "$@"
}
dc ps -a
sudo -n sh -c 'cd "$1/source" && sha256sum --quiet -c SOURCE.sha256' sh "$base"
dc logs --tail 40 init
```

更新时先生成不可变提交的源码清单和 Linux amd64 镜像，核对标签、平台、摘要和磁盘容量。先用仓库工具备份数据库并验证，自有文件桶和密钥环也进入受限备份；判断迁移是否要求停止旧写入进程。验收环境叠加 `upgrade.override.yml` 禁用默认 seed，有新增迁移时显式执行 `dc run --rm --no-deps -T init pnpm db:migrate < /dev/null`（本批无迁移，跳过），然后 `dc up -d --no-deps --pull never server web learn admin < /dev/null`。应用健康、Nginx 检查和公网验收通过后原子切换 `current`。仅复用旧官网的发布才使用 backend-only，不能用于本次联合版本。

```sh
sudo -n env RELEASE_ID="$release" bash "$base/source/deploy/backup-mysql.sh" \
  /srv/xmarching/shared/acceptance.env "$base/ops/compose.yml" /srv/xmarching/backups
```

**不能回切迁移 70 以前的 API。** 装备品类名称已改成 JSON；本批保留第 3 批 `a985a78` 作为应用回退版本，保留镜像不等于完成在线回切演练。

本次经负责人授权清理 18 个无容器使用的旧应用镜像引用、4 个旧源码传输包、第 2 批源码及最旧数据库快照，合计约 1.25 GiB；保留当前/第 3 批、最近 3 份数据库及唯一媒体备份。升级后根卷余 **1.81 GiB（1,945,018,368 字节）**，未扩盘。第 4 批新增压缩层约 87 MiB、展开约 232 MiB、源码约 40 MiB，容量核算含 600 MiB 运行余量。普通更新预留 0.5–1 GiB，依赖大改预留 1.5–2.5 GiB；下次重新核算。清理时 Docker 自动移除了同图像的别名，脚本一次收到已不存在提示；核实镜像已删除后仅续删源码，未盲目重跑。证据 `beijing-batch4-{cleanup,post-cleanup,cleanup-reconcile,cleanup-final}.log`；长期容量建议见[账号与空间清单](../../docs/handoff/backend-accounts-checklist.md)。

邮件验证流转至隔离 Mailpit，管理员可经 SSH 查看验收收件箱；短信测试不向运营商发信。线上支付关闭，后台打开配置页即可核对当前状态。正式放开前的业务、资质与供应商验收见[甲方清单](../../docs/handoff/client-launch-checklist.md)。

## 当前访问实测

第 4 批 53 项 HTTPS 检查通过：官网/社区、学堂第 4 批入口及 JS/CSS，后台入口与资源，API 健康、19 开关关闭、地区接口、未登录私有接口拒绝、管理员登录读取/退出。未授权 401、关闭接口 403、关闭页面 404 为预期。切换期间 03:37:30 UTC 官网两次请求 API 遇连接拒绝；03:37:37 健康就绪后，53 项检查通过，四应用无新增 error/5xx；不宣称全程无中断。证据 `beijing-batch4-{cutover,http,startup-window,runtime-ready,receipt}.log` 及 `beijing-batch4-http.json`。临时 registry/SSH 通道已关闭。关闭功能的业务、真实供应商、微信真机与媒体负载仍待验收。

## 首次部署时的验收记录

首次部署使用过一层浏览器访问密码，下表记录的是当时的结果。北京时间 2026 年 11 月 9 日凌晨，`255f0e077691` 通过以下检查。官网、后台和 API 的 Linux amd64 镜像均带这次源码清单的版本标签。两个域名的证书 SAN 均已核对，本次证书有效期至 2027 年 2 月 6 日 UTC。

| 检查 | 实测结果 |
| --- | --- |
| 外网入口 | 两个域名的 A 记录均为北京 IP。HTTP 返回 308，HTTPS 匿名访问返回 401。持有入口密码后，两站首页、JS 和 CSS 从外网取回成功，页面带 noindex。官网拒绝管理 API，后台只放行管理接口及所需的公开配置和国家列表。不存在的官网页面返回 404。 |
| 内容 | 官网有两张轮播，三篇资讯和两篇学习资料。五篇中英文详情、图片、文章至赛事和基地的三条 CMS 关联及人物正文至名人堂的链接均可打开。“巡游”可以搜到当届报道。 |
| 账号和存储 | 合成访客可登录并读取概览、地址、通知、订单、报名、收藏和留言。管理账号已改掉初始密码并重新登录，可读取文章列表和上传一张独立测试图片。上传需验收会话及有效签名，文件由后端完成校验，匿名请求无法取回网站图片。 |
| 支付与服务 | 报名和订单接口均返回 `OFF` 且方式列表为空。邮件仅投递至项目内部 Mailpit；数据库、搜索、Redis 和邮箱管理界面均未发布宿主端口。 |
| 备份 | 数据库快照 `xmarching-20261108T182724Z-1390523.sql.gz` 已在独立库还原，核对 16 项成功迁移、68 张表、5 篇已发布文章、3 条启用关联和 1 个合成用户。媒体归档 `xmarching-media-20261108T182812Z.tar.gz` 中的 14 个对象逐一通过长度和 SHA-256 校验。当时两份归档均位于北京机 `/srv/xmarching/backups`；11 月 29 日旧数据库快照已由最近 3 份替代，媒体归档保留。异机容灾由正式运营方落实。 |

首次部署曾保留旧镜像压缩包 `1212720981e0-images.tar.gz`；它已于 2026-11-29 清理，不能再作为恢复来源。现有恢复资料和容量以上方维护记录为准。

## 展示数据脚本（populate-showcase.mjs）

`populate-showcase.mjs` 为一键幂等灌入脚本，不内置任何口令。运行前须分别设置两个环境变量（本文不记录口令值）：

- `SHOWCASE_ADMIN_PASSWORD`：后台管理员口令；
- `SHOWCASE_MEMBER_PASSWORD`：公开站演示用户口令（与后台管理员彼此独立）。

口令必须从 shell 环境传入：校验发生在加载 `server/.env` 之前，写在 `server/.env` 里的同名变量不会被采用。建议用 `read -rs SHOWCASE_ADMIN_PASSWORD; export SHOWCASE_ADMIN_PASSWORD` 输入管理员口令（会员口令同理，把变量名换成 `SHOWCASE_MEMBER_PASSWORD`），避免口令留在 shell 历史里。

校验规则：两个变量都必须设置，长度至少 16 位，不得使用常见弱口令，也不得是「常见弱口令重复拼接」而成的值（如同一弱口令连写多遍），且两者不得相同。启动时先校验，任一缺失或不合规即拒绝运行并以非零码退出，不连接数据库、不写入任何数据，提示中不回显口令值。

已有后台管理员 `admin` 的处置：默认不重置口令，只更新展示名，不动两步验证、登录锁定、账号状态与删除标记；新建管理员则用 `SHOWCASE_ADMIN_PASSWORD` 并要求首次登录改密。只有显式传入 `--reset-admin-password` 时，才会用 `SHOWCASE_ADMIN_PASSWORD` 重置已存在管理员的口令、清零连续登录失败次数、解除锁定并要求首次登录改密；该开关仍不动两步验证、账号状态与删除标记。脚本输出只报告管理员是新建、已存在未重置或已按开关重置，不打印口令。

```sh
SHOWCASE_ADMIN_PASSWORD='…' SHOWCASE_MEMBER_PASSWORD='…' \
  node deploy/beijing-acceptance/populate-showcase.mjs \
    --art-dir /tmp/showcase-art --video-dir /tmp/showcase-videos
# 需要重置已有后台管理员口令时，在上面命令末尾追加：--reset-admin-password
# 非本机库另须负责人明确授权后显式追加：--allow-acceptance
```

## 本机展示库

2026-12-11 更新。本文前面的主机状态属于历史发布记录。本节只用于本机，不连接北京。正式发布另见[外部验收与发布卡](../../docs/handoff/release-checklist.md)。

### 分开数据和账号

| 用途 | 数据库 | 规则 |
|---|---|---|
| 开发 | 本机开发库 | 需要时单独启用 `SEED_DEMO=true`。不要清除已有数据 |
| 测试 | `xmarching_test` 或带测试后缀的专库 | 配合 `TEST_REDIS_URL` 的 15 号库，使用独立对象存储与索引 |
| 展示 | `xmarching_showcase` | 基础种子和本脚本。专用 Redis、搜索、两只本地对象存储桶。保留管理账号强制改密 |
| 发布 | 另建正式库 | 不运行展示脚本，不复制合成用户、测试协议或演示授权 |

在本机 MySQL 管理客户端执行下列建库语句，再给专用本机账号授予该库所需的权限。不要给展示账号开发库和生产库权限。

```sql
CREATE DATABASE xmarching_showcase CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
```

按[服务端本机说明](../../server/README.md)启动依赖，沿用配置示例的变量名，把展示配置放在忽略目录或以当前进程环境变量提供。不要在已连接开发库的终端直接运行导入。重点检查以下项目。

- `DATABASE_URL` 形如 `mysql://USER:PASSWORD@127.0.0.1:3307/xmarching_showcase`。替换占位符并对账号、口令做 URL 编码。脚本仅允许本机专库，拒绝测试库、正式环境和混用其他种子。
- `NODE_ENV=development`、`SEED_DEMO=false`、`SEED_PUBLIC_CONTENT=false`、`STORAGE_PROVIDER=MOCK`、`VOD_PROVIDER=MOCK`。存储地址指向本机。展示桶专用，公开资源与私有媒体分开。不要在本机展示环境配置真实服务凭据。
- 使用独立的 `ADMIN_BOOTSTRAP_PASSWORD`、`SHOWCASE_ADMIN_PASSWORD` 和 `SHOWCASE_MEMBER_PASSWORD`。后两项必须通过当前终端环境提供，至少 16 位且不相同，脚本在读 dotenv 前校验。已有管理员不会自动重置口令，首次登录应按提示改密。
- 示例采用本机 3000 端口。并行展示时为 API 改端口，并对应调整 `APP_BASE_URL`、`WEB_ORIGIN`、`ADMIN_ORIGIN`、回调和前端代理。隔离所有会执行任务的服务。

从仓库根目录运行，遇错先停下检查目标库。这里不使用旧的 `ingest-showcase.mjs`。

```sh
pnpm --dir server exec prisma generate
pnpm --dir server db:migrate
pnpm --dir server db:seed
pnpm --dir server build
node deploy/beijing-acceptance/populate-showcase.mjs --video-dir ./docs/showcase-videos
node deploy/beijing-acceptance/check-demo-markers.mjs
node deploy/beijing-acceptance/check-content-readiness.mjs
```

`--video-dir` 可指向另一份经许可的 MP4 目录。省略时仍按默认目录寻找文件。素材清单见[视频说明](../../docs/showcase-videos/README.md)。没有文件时不会生成视频内容，不能假定所有条目可播。脚本会更新同名展示数据和展示用户，选择正确的媒体目录后再导入。V15 作为展示视频存在公开副本，只能使用已同意公开的表演示范。真实学员作业禁止进入该目录。

脚本为模拟存储设置展示桶的公开资源路径。已配置好桶策略或本机兼容服务不支持该操作时，可传 `--keep-bucket-policy` 保留现有策略，再单独核验读权限。视频时长由 ffprobe 实测，缺失 V17 时不发布可播放回放。无声或无画面的错误素材应退回制作方。通过一条已知时长的视频，核对源文件、课时、课程接口和播放器四处。

### 启动和只读检查

使用相同的展示配置启动 `pnpm --dir server dev`。另开三个终端分别运行 `pnpm dev:web`、`pnpm dev:learn`、`pnpm dev:admin`。官网和学堂使用 `API_ORIGIN`，后台使用 `API_PROXY_TARGET`，都指向展示 API。学堂的 `SITE_ORIGIN` 指向官网。检查官网 3001、学堂 3081/learn、后台 3002。展示数据不含最终协议时，注册会提示暂不可用。

两只检查脚本只读，建议使用仅有 SELECT 权限的账号。支持 `--env-file` 和 `--server-dir`，传参前可单独运行 `--help`。退出 0 表示本项达标，1 表示命中演示标记或内容不足，2 表示运行或配置问题。开发演示库应能检出标记，展示库必须为零。内容检查比较数据库时间与点播元数据，无法替代原始文件、授权、教练身份和真机播放复核。
