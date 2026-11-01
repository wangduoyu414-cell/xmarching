# 前端进度

由 Claude 维护。后端每完成一个模块，前端在这里记录接入情况。

## 2026-11-01：工作区、管理后台 P0、官网框架

### 管理后台（apps/admin，http://localhost:3002）

已接入真实接口，并在浏览器里逐项联调通过：

- 登录（含人机验证 MOCK 票据）、首次登录强制改密码、二次验证（开启、用动态码登录、关闭）、退出
- 管理员：列表筛选、新建、编辑、停用、重置密码（显示一次性临时密码）、重置二次验证、删除、回收站恢复
- 角色：列表、新建、编辑（63 个权限按模块分组勾选，超级管理员权限锁定）、删除
- 操作日志：按管理员、操作、对象、时间筛选，展开查看修改前后内容
- 中英文界面切换；菜单按权限显示；其他模块按 05 文档的期次显示“尚未接入”

### 官网（apps/web，http://localhost:3001）

- 8 种语言路由（`/zh-cn`、`/en`、`/zh-tw`、`/ja`、`/ko`、`/es`、`/fr`、`/de`），访问 `/` 按浏览器语言跳转；各语言互相声明 hreflang
- 页头（导航、搜索、语言、币种、登录）、手机菜单、页脚、客服浮窗
- 首页：轮播图、快捷入口、近期赛事（报名状态、倒计时、多币种报名费）、赛季回顾（节目、投票、人气榜）、最新资讯、关于联盟、合作方
- 币种：服务端按语言默认币种渲染，用户切换后记在 Cookie `xm_currency`，页面仍可整页静态缓存
- `POST /api/revalidate`：后端内容变化时调用，按标签刷新缓存（协作文档 §5.12）
- 其他栏目页先放标题条和“建设中”说明

### 数据来源

| 接口 | 状态 |
|---|---|
| `GET /site` | 已接真实接口（FR-2 后字段完整） |
| `GET /home`、`/customer-services` | 示例数据（`apps/web/src/lib/mock.ts`）。后端完成后在 `apps/web/.env.local` 的 `API_LIVE` 里加上 `home`、`customer-services` 即可切换 |

示例图片从设计稿裁出，放在 `apps/web/public/mock/`，上线前删除。

### 需要后端知道的事

1. **开发库管理员密码已修改**：联调时按“首次登录必须改密码”流程改了开发库 `admin` 的密码，新密码记在 `.local/dev-credentials.md`。`server/.env` 里的 `ADMIN_BOOTSTRAP_PASSWORD` 已经不能登录开发库，测试库不受影响。
2. **联调期间新建过测试管理员** `frontend_qa`，已删除（在回收站里）。
3. **缓存刷新**：官网的 `REVALIDATE_SECRET` 已在本地 `apps/web/.env.local` 配成与 `server/.env` 相同；后端容器的 `REVALIDATE_URL` 已指向 `http://host.docker.internal:3001/api/revalidate`，两边可以直接联调。
4. 待处理的契约问题见 [frontend-requests.md](frontend-requests.md)（FR-3、FR-4）。
