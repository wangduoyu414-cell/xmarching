# 后端执行检查点

- 目标：接续 Claude「行进乐团网站规划」，实现后端并按期验收；本轮完成 Docker 安装和 P0 本地验收。
- 范围：server/、deploy/ 后端文件、docs/handoff/、contracts/openapi.json；前端、原始规划未改；无 Git 提交或部署授权，未执行发布。
- 已完成：P0 工程、61 表与迁移、基础组件、管理员认证/权限/审计、最小站点、任务适配、种子程序、Compose/CI 示例、27 操作 OpenAPI。
- 证据：strict 类型检查、lint、34 项单元/进程内 HTTP 测试、Docker build、OpenAPI 导出通过；12 项真实集成测试在宿主机和 Linux 容器内分别全部通过。独立安全建议审查的五项已在前轮修复并复核。
- 状态：A0-1 至 A0-12 本地验收通过；真实开发库已核对 61 表/14 语言/249 国家/7 角色/1 管理员，健康接口四项依赖均 ok，Swagger 200。
- 当前：用户已授权安装并启动 Docker Desktop、执行本地验收。Docker Desktop 4.97.0 已安装，Engine 29.9.2 正常启动。本机 3306 已有 MySQL，项目独立数据库改用宿主机 3307，不操作现有实例。
- 运行：开发容器保持运行。API localhost:3000，Swagger /api/docs/，Mailpit localhost:8025；凭据在 server/.env（0600）。MinIO 已从固定安全修复提交构建，公私桶验收通过。
- 本轮修正：初始化管理员密码超长、回收站忽略 deleted 参数；已扩展真实权限/存储/队列验收。类型检查、lint 和 34 项原测试通过。
- 中途故障：原 MinIO 镜像 401 已改源码构建；pnpm 下载超时及 Docker Hub 临时 EOF 已解决。Prisma 阻止数据库重置，改为非破坏性迁移及每轮唯一测试数据，两轮均通过；没有清空 MySQL。
- 下一步：进入 P1（用户账号、多语言内容/翻译、会员、商品展示、搜索）；当前无 P0 本地验收阻塞。
- 后续：P1–P3 未实施；P4 需供应商资质和细则；P5 部署另需授权。生产适配器及规格歧义见 backend-questions.md。
- 恢复入口：backend-P0.md（结果）、backend-P0-evidence.json（文件哈希）、backend-questions.md（契约问题）。
