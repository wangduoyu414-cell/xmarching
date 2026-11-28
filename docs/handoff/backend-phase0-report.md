# 后端接续与阶段 0 本机实测

2026-11-28。承接 Claude“社区生态设计与用户留存”及 `next-steps-2026-12.md` §4 的四项可立即执行工作。代码基线为 `97b8115`，以下证据针对本轮未提交工作区。未修改官网、学堂、后台页面、共享锁文件或 Claude 的在途交接文档；无新迁移、正式接口或远端写入。

## 已补完的代码与本地流程

| 项目 | 代码完成 | 本地流程完成 | 外部平台实测 |
|---|---|---|---|
| 培训报名密钥轮换 | `server/scripts/reencrypt.ts` 新增第五类 `enrollment`；100 行分页、混合版本、空证件、完整性校验、精确 JSON 并发保护 | 隔离 MySQL 回归验证预演不写、旧密文换钥、其他字段不变、再次执行无修改、并发重排／重复项拒写；开发库只读预演通过 | 未更改真实密钥，未对远端执行轮换 |
| FR-12 日场种子 | 后端自带 5 张 WebP；新种子使用新图，旧记录有条件升级；新增本机定向升级命令 | 本机更新 8 篇文章、3 个演示基地、2 条轮播的 4 个图片字段、6 个商品；第二次执行全部为 0 | 北京验收站内容未改，运营换图仍独立进行 |
| 海报渲染 | 本机 Sharp/SVG 探针，1080×1440 PNG、中文与插画，检查图幅与插画存在 | 3 次冷启动与 20 次连续渲染均小于 1 秒；样张人工目视核对通过 | 非生产 Linux、并发负载或云上传性能证据 |
| `/learn` 分区与登录 | 本机 Nginx 配置、隔离测试 API、学堂占位页、7 项 HTTP 探针 | 真浏览器验证学堂登录→官网识别→返回学堂账号与文字保留→刷新→官网退出→学堂 401 | 非正式学堂或微信／HTTPS 真机验收 |
| WP0.3 只读盘点 | `server/scripts/phase0-inventory.ts` 仅 SELECT，显式筛选字段、重复读快照、确定性输出 | 现有实体数量与查重报告；连续两次输出逐字节一致 | 只查本机 `xmarching`，未盘点北京或生产库 |

### 密文轮换的边界

统计按含密文的报名行计数，不按学员人数计。当前开发库预演：会员 6 行，其他四类为 0 行，全部 `outdated=0`、`updated=0`。因此没有对开发业务库执行密钥更新；旧密文及并发场景由隔离测试库的合成记录验证，事务结束后回滚。

独立只读审查发现 Prisma 的 MySQL JSON `equals` 实际使用双向 `JSON_CONTAINS`，不能区分名单重排或重复项。本轮改用参数化 `participants = CAST(? AS JSON)`；真实 MySQL 用例在读取名单后重排／增补重复学员，更新数量为 0，编辑后的名单保留。产品图片数组也用原生 JSON 等号，避免把人工保留的重复图片缩减成一张。

独立审查的两项发现（JSON 并发比较、误替换人工选用的另一张旧图）均修复后复核，未发现遗留问题。审查为当前工作区咨询审查，不是发布批准。

### FR-12 现有数据与文件

图片来自用户已接受的日场素材，后端保存原样副本，来源见 `server/prisma/seed/assets/README.md`。升级只匹配固定种子记录及该记录自己的原始图片；保留人工换图、真实津宝资料、刘新波肖像、真实基地照片、商品库存和所有文字。旧对象不覆盖，新文件使用 `daytime-*.webp` 地址。

本机前后快照确认只有上述图片字段变化，所有 SKU 的库存、价格、启用状态一致；源文件、API 与官网输出核验确认 5 张图片的 Content-Type 为 `image/webp`，字节与后端文件一致，2 条轮播 API 和官网 HTML 使用新地址。重复执行无更新。

```sh
cd /Users/code/tingjie/server
NODE_ENV=development SEED_DEMO=true pnpm exec tsx scripts/demo-daytime.ts --apply
```

证据：`server/.local/phase0-art-{before,after,apply,rerun,verification,http}.json`。本机更新会刷新内容缓存并排入搜索重建任务；未对外发送消息或修改远端内容。

## WP0.2 技术实测

### 海报

环境：Apple M1 Pro / macOS arm64，Node 24.22.1，Sharp 0.35.5，libvips 8.18.7。复用官网已经锁定的 Sharp，不新增包或改锁文件。

| 指标 | 结果 |
|---|---:|
| 冷启动 3 次，含 Node 和模块启动，最大值 | 484.24 ms |
| 连续 20 次，P50 | 179.62 ms |
| 连续 20 次，P95 | 210.29 ms |
| 连续 20 次，最大值 | 212.15 ms |

计时包含读插画、解码缩放、中文 SVG 排版、合成、PNG 编码、文件写入及结果检查。初版 SVG 内嵌 WebP 在本机没有显示，目视检查发现后改为 Sharp 显式合成，并增加插画区域非空检查；上表只引用修正后的结果。初版记录保留在 `server/.local/phase0-poster/initial-missing-image.json`，不计为通过。

```sh
cd /Users/code/tingjie/server
pnpm exec node scripts/phase0-poster.cjs
```

样张：`server/.local/phase0-poster/sample.png`；明细：同目录 `results.json`。这证明本机渲染可行，未计入生产排队、远程素材、二维码生成、上传或并发压力。正式上线还要在 Linux 镜像提供中文字体并复测。实现接法参考 [Sharp 输出文档](https://sharp.pixelplumbing.com/api-output/)。

### 网关与共用登录

使用 `deploy/phase0/learn-gateway.conf`：本机 `3080` 为单一入口，官网转现有 `3001`，`/learn` 和 `/learn/` 转占位页 `3081`，`/api/` 转当前源码编译出的隔离测试 API `3100`。`/learning` 不被误匹配，管理 API 在公共网关返回 404。测试 API 使用 `xmarching_test` 和 Redis DB 15；未改当前开发 API 或官网的环境变量。

7 项 HTTP 检查全部通过：精确和嵌套学堂路径及查询参数保留、官网路由隔离、管理 API 隔离、Cookie 属性、真实账号认证与刷新、错误 Origin 拒绝、退出后失效。访问 Cookie 为 `Path=/`，刷新 Cookie 为 `Path=/api/v1/auth`，均 host-only、HttpOnly、SameSite=Lax；没有扩大 Cookie Domain 或改写 Origin 绕过校验。

**前端接续必须保留的约定**：官网 `apps/web/src/lib/session.ts` 使用 `localStorage.xm_signed_in` 决定是否请求 `/me`。只有 Cookie 而不设置标记，页面会显示未登录。占位页在真实 `/me` 成功后设置 `1`，401 后删除；正式学堂要复用同一约定。认证仍由服务端判断，此标记不授予任何权限。两端的登录、刷新、退出都请求根路径 `/api/v1/auth/*`，不能放到 `/learn/api/*`。

真实浏览器观察：学堂登录 200；官网成功识别账号并显示既有“协议已更新”登录后界面；返回学堂，账号 ID 与测试文字相同；刷新 200 后身份不变；点击官网的“退出登录”，再回学堂为 401，文字仍保留。未勾选或代替用户接受协议。

复现（不同终端运行服务与验证；不要同时运行其他使用测试库／Redis 15 的集成测试）：

```sh
cd /Users/code/tingjie/server
pnpm exec tsc -p tsconfig.build.json --outDir .local/phase0-build
pnpm exec node .local/phase0-build/scripts/phase0-learn-probe.js
```

```sh
docker run --rm --name xmarching-phase0-learn -p 127.0.0.1:3080:80 \
  -v /Users/code/tingjie/deploy/phase0/learn-gateway.conf:/etc/nginx/nginx.conf:ro nginx:stable-alpine
```

```sh
cd /Users/code/tingjie/server
pnpm exec node scripts/phase0-learn-http.cjs
```

浏览器打开 `http://localhost:3080/learn`，使用“登录测试账号”；凭据只用于临时合成账号，不输出到报告。结束后停止探针和网关，探针清理自身账号、会话与本机凭据文件。最初直接用 tsx 启动会被项目的 Meilisearch 类型路径映射阻断，故按现有后端编译后启动；无需改依赖。探针的退出处理也已避免与 Nest 自动关闭数据库的钩子竞争。

证据：`server/.local/phase0-learn/http-results.json`、`phase0-learn-runtime.log`、`phase0-learn/reconciled-cleanup.json` 和 `phase0-learn/cleanup.json`。首次退出被 Nest 信号处理抢先终止，遗留的两个合成账号已核对后定向清理；修复后单独启动／停止自检，账号、会话和凭据文件清理成功。临时网关已停止并移除。真实学堂 Next.js 的 basePath、静态资源及跨应用跳转还要随 `apps/learn` 实现验收；本轮只验证已约定的占位页和共用会话。转发保留 URI 的规则参考 [Nginx proxy_pass](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_pass)。

## WP0.3 只读盘点

| 来源 | 总数 | 已知演示 ID 数 | 软删除数 |
|---|---:|---:|---:|
| Team 队伍 | 3 | 3 | 0 |
| Registration 报名 | 8 | 6 | 不适用 |
| Expert 人物 | 10 | 9 | 0 |
| Partner 合作方 | 7 | 7 | 0 |
| Base 基地 | 4 | 3 | 0 |
| Work 作品 | 4 | 4 | 0 |
| EventResult 成绩 | 3 | 3 | 不适用 |

报名里有节目名的记录仅 1 条：“星河行进”，队伍文字为“晨星行进管乐团”；已取消，`teamId=null`，不能凭名称与成绩自动合并或当作已核验演出发布。全部 8 条报名均无 `teamId`；4 个作品都有队伍和赛事关联。Partner 中的演示关系不因本报告变成真实合作。

查重以全部多语言姓名／名称逐对比较：NFKC、忽略大小写、标点和空白；规范化全等直接列为候选，4 字以上另用双字片段 Dice ≥ 0.82。队伍、未关联报名队名、人物、合作方／基地之间均未产生候选。结果不代表现实中绝无重复：没有推断简称、曾用名、拼音或跨语言音译，也不会自动合并。人物与乐团分开比较；不同国家的候选会额外标注冲突。

```sh
cd /Users/code/tingjie/server
pnpm exec tsx scripts/phase0-inventory.ts > .local/phase0-inventory.json
```

两次原始输出逐字节一致，内容指纹：`e7a4d5726bd4bb5b8b79f454f86693b79ab233e9985a6ebd9f95ad382c8ccc10`。证据为 `server/.local/phase0-inventory-{first,second}.json`。脚本不读取联系人、证件、密钥或账号密码，不建表、不写实体草稿；没有将非演示 ID 自动视为已经核实的真实资料。

## 最终检查与后续边界

- `pnpm test --runTestsByPath test/reencrypt.spec.ts test/demo.spec.ts`：2 套件，9 项通过。
- `pnpm test:e2e --runTestsByPath test/operations-e2e.spec.ts test/demo-e2e.spec.ts`：2 套件，4 项通过（含真实 MySQL、对象存储、API 和重复种子边界）；测试库无待执行迁移。
- `pnpm exec tsc --noEmit`、隔离输出目录的生产编译、改动文件 ESLint、Prettier 检查、`git diff --check`：通过。
- 早期测试新增变量名与旧变量冲突，修正后又暴露原测试仍引用旧商品文件名；两者均已修正，未放宽业务校验。一次 lint 报未使用 import，已删除。相关失败与修正记录保留在工具输出及 `server/.local/phase0-demo-before-expectation-fix.log`；最终结果见 `phase0-{unit,data-e2e,typecheck,build,lint,format}.log`。
- 未重跑全站所有测试，不将本轮定向结果当作整个系统上线验收。代码留在本机，未提交、push 或部署北京。
- WP0.1 和实体草稿入库仍等负责人确认 09 与 10 §1；年鉴接口仍等产品决定；北京更新仍等前端完成并提交及明确的部署执行。真实供应商与微信设备的实测仍按原计划办理。
