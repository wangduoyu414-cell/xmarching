# 本机运行官网、学堂、后台和 API

交付方在本机调试与验收，使用独立测试数据。日常内容编辑使用分配的后台账号，无需安装开发环境。以下命令从仓库根目录执行，容器镜像示例使用 Bash 和 Docker Compose v2。

[服务端初始化](../server/README.md#本机启动) · [本机展示库](beijing-acceptance/README.md#本机展示库) · [运维手册](OPERATIONS.md) · [发布检查](../docs/release.md)

## 四端联调

1. 按服务端说明启动后端，确认 [API 健康检查](http://localhost:3000/api/v1/health)成功。前后端使用同一套数据和服务地址。
2. 在根目录运行 `pnpm install --frozen-lockfile`。分别在三个终端运行 `pnpm dev:web`、`pnpm dev:learn` 和 `pnpm dev:admin`。
3. 用同一浏览器从 [官网](http://localhost:3001/zh-cn)进入[学堂](http://localhost:3001/learn)，另开[管理后台](http://localhost:3002)。默认配置下保留 `localhost` 主机名，播放、登录和提交都从官网进入。

**直接打开本地学堂。** 在 3081 调试播放器时，后端可显式设置 `LOCAL_LEARN_ORIGIN=http://localhost:3081` 并重启。若 `WEB_ORIGIN` 使用 `127.0.0.1`，则改为 `http://127.0.0.1:3081`。只允许 development 或 test，协议和回环主机必须与官网一致，端口固定为 3081。请求仍由学堂同源转发至 `/api/v1/`，不扩展后台权限和跨域访问。未配置时直连只能用于页面排查，播放授权等写请求仍需走官网。生产环境不要设置此项。

| 服务 | 默认端口 | 联调配置 |
|---|---:|---|
| API | 3000 | `WEB_ORIGIN` 和 `ADMIN_ORIGIN` 精确匹配访问来源。`REVALIDATE_URL` 指向官网 `/api/revalidate` |
| 官网 | 3001 | `API_ORIGIN` 指向 API，`LEARN_ORIGIN` 指向学堂。按[转发规则](../apps/web/next.config.ts)区分 `/learn` 与官网 `/learning` |
| 学堂 | 3081 | `API_ORIGIN` 指向 API，`SITE_ORIGIN` 指向官网。应用路径前缀固定为 `/learn` |
| 后台 | 3002 | [Vite](../apps/admin/vite.config.ts)用 `API_PROXY_TARGET` 转发同源 `/api` 请求 |

刷新缓存时，官网与后端需配置相同的 `REVALIDATE_SECRET`，只在服务端注入。容器访问宿主机官网用 `host.docker.internal`，Linux 环境需核实该名称和网关可达。浏览器访问本机对象存储用 `localhost:9000`，不要使用容器内部服务名。

## 从固定提交核验镜像

先用[本机 Compose](docker-compose.yml)运行后端。构建机必须能通过 Docker 的 `host-gateway` 访问宿主机 API。无法访问时使用源码联调，保持本机端口仅在受控网络可见。退出占用 3001、3002 的本项目开发服务。

```bash
REVISION=$(git rev-parse --verify HEAD)
bash deploy/build-frontends.sh local "$REVISION"
export LEARN_IMAGE="xmarching-learn:local-${REVISION:0:12}"
export WEB_IMAGE="xmarching-web:local-${REVISION:0:12}"
export ADMIN_IMAGE="xmarching-admin:local-${REVISION:0:12}"
local_ui() {
  docker compose --env-file server/.env -f deploy/docker-compose.yml \
    -f deploy/docker-compose.frontends.yml "$@"
}
local_ui config --quiet
local_ui up -d --no-build --no-deps server web learn admin
local_ui ps -a
```

[构建脚本](build-frontends.sh)从已提交的快照生成 `web`、`admin`、`learn` 三个镜像，工作区未提交修改不在内。镜像含本机地址与测试配置，只供本机使用。上面的命令复用已构建的后端镜像和现有数据卷，服务启动会执行本机迁移和基础种子。

生成官网静态页时，公开 GET 如果收到 429 和有效的秒数格式 `Retry-After`，会在[构建请求](../apps/web/src/lib/build-fetch.ts)内按限流窗口退避。单次生成最多重试 5 次，累计等待不超过 135 秒，普通页面访问不使用此重试。排查时核对限流响应和[复制响应流的回归测试](../apps/web/src/lib/build-fetch.test.ts)，不要为通过构建放开线上限制。

### 同源与权限验证

- [本机前端覆盖文件](docker-compose.frontends.yml)在内部启动学堂。用官网端口打开 `/learn`、`/learn/` 和学堂静态资源，确认 `/zh-cn/learning` 仍为官网课程介绍、培训研学和资讯页，登录后写操作保持同源。构建与运行时的 `LEARN_ORIGIN` 都应为 `http://learn:3081`。
- [后台镜像代理](nginx/admin.conf)只额外放行 `GET /api/v1/site` 与 `GET /api/v1/countries`。验证验证码、国家选项、后台登录，以及其他访客接口与这两个接口的写请求被拒。执行 `node --test deploy/routing.test.mjs` 检查模板规则，实际转发仍需容器实测。

### 切回源码

在保留上述变量和 `local_ui` 函数的同一终端执行，再按“四端联调”启动前端。恢复后端原有的宿主机缓存刷新地址。保留数据卷，不使用 `down -v`。

```bash
local_ui stop web learn admin
docker compose --env-file server/.env -f deploy/docker-compose.yml up -d --no-deps --no-build server
```

<a id="trial-data"></a>

## 隔离演练与定向清理

[演练脚本](../server/scripts/trial-data.ts)只接受回环地址的专用库，库名限 `xmarching_test`、`xmarching_trial` 或其加下划线及小写字母数字后缀的变体。先在专用库完成迁移与基础种子。运行前向当前进程提供 `TRIAL_DATABASE_URL`、`TRIAL_OUTBOUND=OFF` 和关闭或模拟的外部服务配置。脚本不自动加载应用配置。导入时通过 `TRIAL_PASSWORD` 提供至少 16 位的本机演练口令，不写入文件或命令行。试用口令只用于新建的合成身份，与展示账号分开。

在仓库根目录执行。以下示例库名为 `xmarching_test_review`。先核对预览中的目标库和标记，再执行写入。换到其他专用库须同步替换确认值。

```sh
pnpm --dir server exec tsx scripts/trial-data.ts --scenario teaching
pnpm --dir server exec tsx scripts/trial-data.ts --scenario event
pnpm --dir server exec tsx scripts/trial-data.ts --scenario teaching --apply --confirm-database xmarching_test_review --confirm-scenario teaching
pnpm --dir server exec tsx scripts/trial-data.ts --scenario event --apply --confirm-database xmarching_test_review --confirm-scenario event
```

教学场景含一团十二人和两次排练，赛事场景含两队和两次改期。重复导入应复用同一批编号。遇冲突先查样本归属，禁止批量覆盖。验收完保留脱敏结果，再按所选场景清理。只删除清单登记的基线记录，演练中新增的其他关联记录不自动删除。外键冲突会使事务回滚。

```sh
pnpm --dir server exec tsx scripts/trial-data.ts --scenario teaching --reset --confirm-database xmarching_test_review --confirm-scenario teaching
pnpm --dir server exec tsx scripts/trial-data.ts --scenario event --reset --confirm-database xmarching_test_review --confirm-scenario event
```

<a id="experience"></a>

## 本机浏览器检查

四端启动后从仓库根目录运行 [体验检查](../scripts/experience-check.mjs)。需要本机 Playwright 和 Chromium。模块未安装在项目内时，`PLAYWRIGHT_PATH` 指向本机已安装的 Playwright 模块，`CHROME_PATH` 可指定 Chrome 可执行文件。以下为 Bash 命令，默认站点与后台端口为 3001、3002。

```sh
EXPERIENCE_SITE=http://localhost:3001 EXPERIENCE_ADMIN=http://localhost:3002 \
  EXPERIENCE_REPORT=experience.json node scripts/experience-check.mjs
```

浏览器只访问回环服务，使用匿名会话。检查八语首页、320 至 1440 像素宽度、官网课程与学堂分流、社区、赛季、登录、后台、Tab 焦点、减弱动效、关闭 WebGL、断网后重新载入和限速。报告记录响应、首屏绘制、页面等待时间、传输量和脚本数量。根据站点实际设置指定 `EXPERIENCE_REGISTRATION`。用 `closed` 检查只读提示（兼容 `EXPERIENCE_READ_ONLY=1`），用 `unpublished` 检查协议未发布时的提示和登录返回，用 `open` 检查开放注册时的表单及提交入口。三种状态各覆盖八种语言。脚本不注册账号，也不修改站点配置。用相同设备和数据复测后再比较。微信授权、摄录、中断后提交、真实移动网络与多用户容量需单独验收。

### 跨页面联调

用启用注册、含当季赛事、行进课程和培训分类的本机演示环境运行[跨页面联调](../scripts/journey-check.mjs)。沿用上面的 Playwright 配置，官网和后台地址要与后台构建时的官网外链一致。

```sh
EXPERIENCE_SITE=http://localhost:3001 EXPERIENCE_ADMIN=http://localhost:3002 \
  JOURNEY_REPORT=journey.json node scripts/journey-check.mjs
```

脚本在 390 和 1440 像素宽度下点击真实入口。各会话的启动时间至少相隔 4 秒，单次会话内连续操作，页面和接口返回 429 或 5xx 会记为失败。官网导航默认点击时再请求页面，带查询条件的链接始终关闭预取。检查镜头复位、赛季到赛事、活动分类与登录回退、课程方向与详情返回、指定乐团直播到注册、社区提问及后台外链。筛选同时核对地址和页面选中项。未提供账号时只读，不提交报名、注册或提问。

本机展示库含乐团直播「铜管分部合排 · 八拍换位与呼吸」时，可设置 `EXPERIENCE_TEACHING=1`，通过 `EXPERIENCE_LOGIN` 和 `EXPERIENCE_PASSWORD` 注入该团老师的本机会员账号。脚本从指定场次进入官网登录，返回后检查直播标签和场次，刷新再核对一次，切换标签后检查旧定位已清除。额外查询参数不会传给登录页。脚本不修改排期或开播。

用 `supplement-local-views.mjs` 补齐知识卡和教练档案后，可同时启用 `EXPERIENCE_LOCAL_VIEWS=1`。使用上述本机账号从知识卡进入作者页，核对分享海报的登录返回路径，再检查冬季锦标赛报名时选择组别、修正超限人数后错误提示是否及时消失。在第二步填写模拟队名，切换到 844 × 390 横屏，用键盘返回第一步核对组别与人数。再向前确认队名仍在，停在第二步，不提交报名。

用官网端口转发学堂时，用学堂的 `start` 命令启动构建结果。学堂 HTTP 连接空闲时间设为 65 秒，降低官网代理复用已关闭连接的概率。联调报告记录加载失败的静态文件路径，省略查询参数。

另在八语下连续切换两次活动分类、后退并检查登录目标。若有公开的本地视频样课，将 `EXPERIENCE_SAMPLE_COURSE` 设为课程 slug，另有媒体端口时用 `EXPERIENCE_MEDIA` 指定回环源地址。此时允许匿名请求课时播放，并检查实际解码、时间前进和镜像时控件方向。

对本机公开四人队形样课，可将 `EXPERIENCE_DRILL_LESSON` 设为对应课时 ID。脚本验证第 17 拍切换镜头时位置不变、前后逐拍和走位表选席同步、末拍不再提示下一拍。测试样本需包含 P2 打击乐、P3 铜管和至少 18 拍。无 WebGL 时仍验逐拍与选席。

同源会话检查可在本机进程环境单独传入 `EXPERIENCE_LOGIN` 和 `EXPERIENCE_PASSWORD`，只使用专用演示会员。脚本将实际登录，检查活动分类、锚点、官网中英文版与学堂的「我的进度」、详情链接来源及同源会员状态。个人进度至少启用一个可见模块。不要将凭据写入脚本、报告或版本库。预览地址临时与后台构建地址不一致时可用 `EXPERIENCE_SKIP_ADMIN=1` 单独排查官网和学堂，最终联验须恢复后台检查。

## 资料预览与验收

现有 Windows 本地展示库 `xmarching_showcase` 可运行 [原始资料补录脚本](beijing-acceptance/supplement-local-archive.mjs)。在仓库根目录执行 `node deploy/beijing-acceptance/supplement-local-archive.mjs` 只核对本地配置、原图与已有记录。先备份展示库，确认目标后加 `--apply` 写入。脚本只支持本机展示环境的固定地址和演练课程，保留既有角色、课程教师与已编辑内容。不要在正式环境执行。独立资料版继续使用下面的隔离流程。

验收时打开「关于我们」查看主席履历及档案链接，从首页「全部资讯」打开人物报道并返回。核对津宝历史赛事的章程、日程和四张相册图，培训基地的入口照与四张图库照片，以及五个咨询场景中的企业微信原图。四个平台只有账号名，真机扫码和平台归属另验。

需要单独预览资料时，使用[资料版覆盖文件](docker-compose.public-preview.yml)。它以独立项目名隔离数据卷，启用 `SEED_PUBLIC_CONTENT` 并关闭开发演示种子。在另一个终端启动官网，访问 `http://127.0.0.1:3011`。使用支持 `!reset` 和 `!override` 的 Compose 版本。

```bash
docker compose --env-file server/.env -p xmarching-public-preview \
  -f deploy/docker-compose.yml -f deploy/docker-compose.public-preview.yml up -d --build
API_ORIGIN=http://127.0.0.1:3010 SITE_ORIGIN=http://127.0.0.1:3011 \
  SITE_NOINDEX=true SITE_DEMO=false XMARCHING_WEB_BUILD_DIR=.local/web-preview \
  pnpm --dir apps/web exec next dev --port 3011
```

验收时记录运行方式、版本和结果。依次验证首页和学堂跳转、后台登录与权限、刷新后会话、退出、私有资源拒绝越权、图片上传确认和文章从草稿到公开页的刷新。用无个人信息的样本，验证切换账号不串数据。本机测试邮件在 [Mailpit](http://localhost:8025)查看，真实服务和真机另按发布检查执行。
