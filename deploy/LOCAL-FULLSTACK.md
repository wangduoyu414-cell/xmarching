# 本地整站镜像与启动

只用于本机开发验收，端口保持 API 3000、官网 3001、管理后台 3002。
官网使用 Next standalone，后台使用 Vite 构建产物及 Nginx。后台数据库、队列、搜索、存储和测试邮箱继续复用现有 Compose。
不新建第二套业务数据库，不包含 Claude 未提交的页面，不用于发布生产。

## 1. 构建

先按 `server/README.md` 初始化本地环境并启动后端。确认 `http://localhost:3000/api/v1/health` 正常。
Next 构建会读取公开内容进行预渲染，因此构建时后端必须可访问；不会在构建镜像中注入数据库密码或后端 `.env`。

在项目根目录执行，COMMIT 换成包含本文件和 Dockerfile 的实际提交：

```sh
deploy/build-frontends.sh local COMMIT
```

脚本从该提交导出 Git 快照、锁定依赖安装并构建两个镜像，最后输出 `WEB_IMAGE` 和 `ADMIN_IMAGE`。
构建期间 `server:3000` 通过 Docker 的 host-gateway 指向宿主机现有 API；运行期间同一名称指向 Compose 的 server 服务。
Mac/Windows Docker Desktop 可使用该路径；Linux 上若后端仅绑定宿主机回环地址，需先提供构建机可达的 API，不能为构建随意开放公网端口。
两镜像带完整 revision 标签。脚本不提交、不推送、不启动容器、不读取 `.env`，临时快照退出时清理。

本地镜像编译时显式设置 MOCK 人机验证及 `SITE_NOINDEX=true`。镜像名带 `local-`，不可用于生产。
`SITE_ORIGIN`、前端公开配置及 Vite 变量包含在构建产物中；修改公开站点地址或人机验证组件后必须重新构建，不能只改容器环境变量。

## 2. 启动

先停止当前占用 3001/3002 的开发服务（只停止已确认属于本项目的进程）。保留后端和所有数据卷。
把构建输出填入下面两个变量；无需把它们或任何密钥写入 Git：

```sh
export WEB_IMAGE=xmarching-web:local-COMMIT前12位
export ADMIN_IMAGE=xmarching-admin:local-COMMIT前12位
docker compose --env-file server/.env -f deploy/docker-compose.yml -f deploy/docker-compose.frontends.yml config --quiet
docker compose --env-file server/.env -f deploy/docker-compose.yml -f deploy/docker-compose.frontends.yml up -d --no-build --no-deps server web admin
```

不要添加 `--build`：前端使用上一步的不可变快照，后端沿用当前已构建的本地镜像。
这里的 `--no-deps` 以前述基础服务已启动为前提，避免为了切换应用容器重复启动初始化任务。
覆盖文件只把后端刷新地址切为 `http://web:3001/api/revalidate`，并注入同一个刷新密钥到官网。
仅官网获得 `REVALIDATE_SECRET`；管理员静态站点不获得后端密钥。
后端启动仍遵循原本地 Compose 的迁移与幂等 seed 行为；生产启动策略见 `OPERATIONS.md`。

入口：官网 `http://localhost:3001/zh-cn`；后台 `http://localhost:3002`；API 文档 `http://localhost:3000/api/docs/`；测试邮箱 `http://localhost:8025`。
官网浏览器 `/api` 由 Next 同源转发；官网 SSR 直连 `server:3000`；后台 `/api/admin/` 由容器 Nginx 转发。
MinIO 上传/图片地址仍为浏览器可访问的 localhost:9000，不得替换为浏览器无法解析的容器名称。

## 3. 最小验收

1. 三个容器健康，官网中文/英文首页、学习交流详情、后台登录页及其 JS/CSS 返回正常。
2. 已有本地测试账号登录；Cookie 经前端同源代理传递，刷新后 `/me` 仍可读，退出后不可读。后台同理验证 `/auth/me`。
3. 既有文章图片可下载；上传一个无个人信息的测试图片，完成文件确认后可访问；不为测试修改真实账号或正式内容。
4. 从后端容器向官网刷新接口请求：正确密钥 200，错误密钥 401；验证一次已存在页面的缓存更新。
5. 当前提交仍缺失的业务页面保持原状态，不能将“打包成功”记为这些页面已完成。

无需为了打包重跑全部业务套件。UI 交互验收使用当前已完成页面，业务数据检查使用已有接口。

## 4. 切回源码开发

在同一终端保留上面的 WEB_IMAGE/ADMIN_IMAGE；新终端先按当前运行版本重新设置这两个非秘密变量，再执行：

```sh
docker compose --env-file server/.env -f deploy/docker-compose.yml -f deploy/docker-compose.frontends.yml stop web admin
docker compose --env-file server/.env -f deploy/docker-compose.yml up -d --no-deps --no-build server
pnpm dev:web
# 另一个终端：pnpm dev:admin
```

第二条命令恢复原后端的 `host.docker.internal:3001` 刷新地址。数据库、Redis、搜索、存储卷和 `.env` 都保留。
不使用 `down -v`，不清理别人构建的镜像，不把源码工作区替换为构建快照。

## 5. 与生产的边界

同一个 Dockerfile 可构建正式优化产物，但本地脚本只产生 MOCK 验收镜像。
正式构建需要实际公开 URL、已实现的人机验证组件及正式 API 可达性，随后按 `OPERATIONS.md` 使用固定镜像引用、正式证书和配置。
前端页面依然由 Claude 开发；本次只补构建、反向代理和本地运行接法，不改变 `apps/`、`packages/`。
