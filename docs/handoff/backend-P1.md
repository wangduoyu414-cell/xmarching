# 后端交接单：P1

- 日期：2026-11-01。
- 对应代码：`607495e0d8a9dbd92ca7a889d57ff34cc6f3608c`（演示图片修正），完整回归基线为 `096c672d855294936f4a2d9f98dea9955315ee0b`；P0 Git 基线为 Claude 建立的 `4726db2`。
- 状态：P1 后端及 A1-1…40 本地验收完成；本地 3000 已运行最终代码并导入演示数据。按约定停止，等待下一期确认。

## 完成的内容

| 模块 | 已实现范围（03 文档） |
|---|---|
| 账号（§2.2–2.3） | 验证码、注册/登录、密码找回/修改、刷新与重放检测、换绑/验证联系方式、未成年规则、协议同意、注销冷静期与匿名化、P1 `/me` |
| 文件（§2.4、§3.4） | 按用途签名上传、类型/大小/真实内容核验、不可变完成、归属与业务引用、私有临时链接、素材库、待完成对象清理 |
| 会员（§2.8、§3.4） | 等级、登记、证件加密与唯一性、审核/驳回/撤销/撤回、编号、到期提醒与失效、受控查看明文、导出 |
| 内容（§2.6–2.8、§3.3） | 文章/分类、单页与协议版本、轮播、合作方、统计、基地、领导、专家/分类/地图、客服；预览、定时发布、回收站、乐观锁、富文本清洗 |
| 多语言（§3.4） | 语言/币种/国家维护、术语表、分字段翻译来源与过期状态、翻译工作清单、持久化任务与人工译文保护；MOCK 机器翻译 |
| 赛事（§2.5、§3.3） | 赛季/当前赛季、赛事、日程、照片/附件、阶段与报名窗口、当地季度分组、同赛季新闻；本期提供展示 |
| 商品（§2.9、§3.3） | 分类、商品、SKU 规格与固定币价、库存调整/流水、上下架与多币种详情；本期提供展示 |
| 搜索（§2.10、§3.4） | 真实 Meilisearch 多语言索引、关键词/过滤/facets、高亮转义、商品页搜索、异步同步、后台/CLI/每日全量重建 |
| 站点（§2.1、§3.4） | 完整本地化 SiteConfig、home、sitemap、汇率快照/刷新/手动/锁定/过期、23 项配置、语言币种国家字典 |
| 后台（§3.4） | 注册用户筛选/详情/状态/改绑/下线/导出/统计，P1 工作台，通知模板及测试发送；P0 管理员/角色/审计保持可用 |
| 通知与任务（04 §19、01 §20） | P1 EMAIL/SMS 模板与语言选择、持久化加密 outbox；P0/P1 全部对应任务启用，保留期清理和去重告警已接入 |
| 种子（05 §3） | 基础字典、协议占位版本、通知模板、术语、初始汇率，以及开发演示内容、图片和账号 |

P0 与 P1 响应结构均由模块 DTO + `@ApiProperty` 生成。`src/common/openapi.ts` 只保留通用响应包装及传输说明；导出含 **199 个路径、274 个操作、446 个 schema**。真实集成请求通过 AJV 检查 HTTP 状态、响应字段、类型、nullable 和多余字段；导出文件是前端生成类型的来源。

## 验证命令与结果

所有数据库/队列/搜索写验证由一个进程串行运行。真实依赖为本机 Docker 的 MySQL、Redis、Meilisearch、MinIO、Mailpit；独立测试库为 `xmarching_test`，Redis DB 15，搜索使用 `test_content_` 前缀，演示测试对象使用 `<purpose>/demo/test/v1/`。没有重置开发数据库。

| 检查 | 结果 | 本机日志（server/.local/） |
|---|---|---|
| `pnpm --dir server exec tsc --noEmit` | 退出 0 | p1-final-assets-types.log |
| `pnpm --dir server lint` | 退出 0 | p1-final-assets-lint.log |
| `pnpm --dir server test` | 16 套、74 项通过，0 跳过 | p1-final-unit.log |
| `pnpm --dir server openapi:export` | 退出 0，274 操作 | p1-final-openapi-1.log |
| `pnpm --dir server test:e2e` | 17 套、137 项通过，0 跳过 | p1-final-native-e2e-1.log |
| 最后存储隔离修改后的 `test:e2e --runTestsByPath test/demo-e2e.spec.ts` | 2 项通过 | p1-final-demo-e2e-2.log |
| 不可变提交 `096c672` 的 Docker 构建 | 退出 0 | p1-final-linux-build.log |
| `096c672` 镜像内完整 Linux 集成 | 17 套、137 项通过，0 跳过 | p1-final-linux-e2e.log |
| 最终图片用途路径修正的原生 demo 集成 | 2 项通过，含真实匿名图片 GET | p1-final-assets-e2e.log |
| 最终 `607495e` 不可变镜像构建及受影响 Linux demo 集成 | 构建退出 0；2 项通过，0 跳过 | p1-final-assets-build.log、p1-final-assets-linux-e2e.log |
| 本地 3000 服务、契约及演示数据 | 健康四项 ok；Swagger 与导出一致；种子及实测通过 | p1-final-live.json、p1-final-live-contract.json、p1-final-demo-import.log |

Linux 完整验收命令（项目根目录；镜像已由对应提交的 `git archive <commit>:server | docker build` 构建）：

```sh
docker compose --env-file server/.env -f deploy/docker-compose.yml exec -T server node - <<'JS'
process.env.TEST_DATABASE_URL = process.env.DATABASE_URL.replace(/\/xmarching$/, '/xmarching_test');
const redis = new URL(process.env.REDIS_URL);
redis.pathname = '/15';
process.env.TEST_REDIS_URL = redis.toString();
process.env.STORAGE_PUBLIC_ENDPOINT = process.env.STORAGE_ENDPOINT;
require('./scripts/e2e.cjs');
JS
```

最后仅复验演示套件时，在 require 前增加 `process.argv.push('--runTestsByPath', 'test/demo-e2e.spec.ts')`。不要并行启动多套使用这些共享测试服务的进程。

原生全套后补充演示对象的测试/开发隔离及验收编号，受影响 demo 套件另行通过；`096c672` 的 Linux 全套通过后，最终 `607495e` 仅将演示素材移到公有桶允许的用途路径，并增加匿名下载断言。其他生产代码、契约和 A1-1…40 用例未改，完整验收证据继续适用；该小修复单独进行原生与 Linux demo 复验。开发期发现与修复记录保留在 `backend-P1-progress.md`，早期失败不计入上述通过。独立只读安全复核是辅助证据，不是生产发布门禁。

本地实际访问结果：6 件商品、9 位专家、3 个基地、8 位领导、2 张轮播、7 个合作方；29 个不同图片 URL 均匿名 HTTP 200，中文“纪念”能检索到演示商品，3 个演示账号均登录成功，会员/未成年状态正确。开发导入退出 0，后台编辑值与原管理员密码未被重置。

## A1-1 至 A1-40 对照

以下路径均相对 `server/test/`。同一自动化用例可能覆盖多条验收；所有编号均可从测试标题定位。P1 验收中的第三方业务调用采用约定的 MOCK，存储、搜索与数据库检查使用真实本地服务。

| 编号 | 结果 | 自动化证据 |
|---|---|---|
| A1-1 | 通过（原生/Linux） | auth-e2e：人机票据必填与 dev-pass |
| A1-2 | 通过（原生/Linux） | auth-e2e：60 秒/小时限频和 Retry-After |
| A1-3 | 通过（原生/Linux） | auth-e2e：五次错误耗尽及并发消费 |
| A1-4 | 通过（原生/Linux） | auth-e2e：注册票据、完整字段及已验证手机 |
| A1-5 | 通过（原生/Linux） | auth-e2e：旧协议版本拒绝 |
| A1-6 | 通过（原生/Linux） | auth-e2e：13 岁监护人与 BLOCK 策略 |
| A1-7 | 通过（原生/Linux） | auth-e2e：验证联系清除未验证副本并通知 |
| A1-8 | 通过（原生/Linux） | auth-e2e：未验证身份与密码失败阈值 |
| A1-9 | 通过（原生/Linux） | auth-e2e A1-4/9：刷新重放撤销整个 family |
| A1-10 | 通过（原生/Linux） | auth-e2e：旧联系证明、换绑与会话失效 |
| A1-11 | 通过（原生/Linux） | auth-e2e：未注册找回不泄露身份、重置撤销会话 |
| A1-12 | 通过（原生/Linux） | auth-e2e：冷静期限制/取消/匿名化及会员清理 |
| A1-13 | 通过（原生/Linux） | auth-e2e、membership-e2e：当前协议重新同意 |
| A1-14 | 通过（原生/Linux） | content-e2e：日文缺失时返回中文和 fallback 元信息 |
| A1-15 | 通过（原生/Linux） | content-e2e：繁体→简体→英文回落 |
| A1-16 | 通过（原生/Linux） | content-e2e：源文变更标记译文 OUTDATED |
| A1-17 | 通过（原生/Linux） | translation-e2e：ja/ko 填充、人工保护和字符预算失败 |
| A1-18 | 通过（原生/Linux） | content-e2e：非法语言及默认语言必填 |
| A1-19 | 通过（原生/Linux） | content-e2e：草稿/预览/no-store/到点发布，实际 HTTP MOCK 回调 |
| A1-20 | 通过（原生/Linux） | content-e2e：旧 version 返回 409 和最新版本 |
| A1-21 | 通过（原生/Linux） | content-e2e：软删、slug 保留和恢复 |
| A1-22 | 通过（原生/Linux） | content-e2e：脚本、事件属性及非 CDN 图片清洗 |
| A1-23 | 通过（原生/Linux） | events-e2e、event-state：当地季度、全部报名边界与人工覆盖 |
| A1-24 | 通过（原生/Linux） | products-e2e：启用币种、固定价与取整 |
| A1-25 | 通过（原生/Linux） | fx-e2e、fx：手动锁定、上游失败保留、过期与去重告警 |
| A1-26 | 通过（原生/Linux） | catalog-e2e：国家城市聚合及国家中心点 |
| A1-27 | 通过（原生/Linux） | products-e2e：实际中日文索引、过滤/facets、下线、分类页内搜索 |
| A1-28 | 通过（原生/Linux） | catalog-e2e：客服场景回落及变量替换 |
| A1-29 | 通过（原生/Linux） | e2e：zh-CN/en/zh-TW 的 TW/HK/MO 名称 |
| A1-30 | 通过（原生/Linux） | membership-e2e：证件校验、数据库密文/哈希/脱敏及审计 |
| A1-31 | 通过（原生/Linux） | membership-e2e：重复证件/用户及真实并发唯一性 |
| A1-32 | 通过（原生/Linux） | membership-e2e：编号、有效期、驳回原因及重新登记 |
| A1-33 | 通过（原生/Linux） | membership-e2e：查看权限和审计原因，不记录证件明文 |
| A1-34 | 通过（原生/Linux） | membership-e2e：一次提醒、到期与释放重新登记 |
| A1-35 | 通过（原生/Linux） | files-e2e：类型/大小策略、伪装 JPG、实际对象删除 |
| A1-36 | 通过（原生/Linux） | files-e2e：他人文件引用拒绝 |
| A1-37 | 通过（原生/Linux） | files-e2e：私有访问权限、300 秒 URL 及实际 MinIO 过期拒绝 |
| A1-38 | 通过（原生/Linux） | e2e、files-e2e：角色修改下一请求立即生效 |
| A1-39 | 通过（原生/Linux） | e2e 及各模块集成：事务审计、密码/证件等脱敏 |
| A1-40 | 通过（原生/Linux） | admin-users-e2e：脱敏/完整导出权限，真实 50,001 行返回 422 |

A1-37 用相同 300 秒策略生成签发时间已过去 301 秒的链接，实际请求 MinIO 返回 403 `Request has expired`，并验证当前链接可下载；不是仅断言 URL 参数，也不是等待五分钟的浏览器手动测试。

## 数据迁移和规格差异

7 个迁移目录含 P0 初始迁移和 6 个 P1 增量，不重写已有迁移。

- `translation_tasks.entity_id` 已按答复扩为 VARCHAR(64)。邮箱唯一键采用精确排序规则；通知投递增加加密 `payload_cipher` 支持事务 outbox 及恢复。
- 通用多语言要求补齐 article_categories、expert_specialties、currencies、countries 的 `translation_meta`；分字段来源保留人工翻译，语言级状态仍保留。
- `events.price_overrides`、`product_skus.price_overrides` 从旧整数改为 JSON 币价映射。迁移遇到无法解释的非零旧整数会停止，避免静默丢数据；本地两库已经过实际迁移。
- 用户已批准文章可空 `seasonId`，旧记录保持 NULL；后台可筛选/清空，赛事详情取同赛季最新 3 篇可见新闻。
- `page_versions.translation_meta` 保存发布快照，防止草稿影响工作台统计；旧版本仅在正文相同时可靠回填，无法重建的历史不伪造翻译过期状态。
- `audit_logs.resource_id` 扩至 VARCHAR(64)，容纳合法单页 key 和分类 code，避免写审计导致业务事务 500。
- 演示历史赛事按当前日期显示 ENDED，保留设计的历史日期；另建未来 ONLINE 演示赛事。专家城市、文章正文、库存等没有完整来源的部分明确标为开发数据。

以上增量请 Claude 同步原规格；后台字段与前端类型以导出的 OpenAPI 为准。`event_results.divisionCode` 的 NOT NULL DEFAULT '' 仍按已批准安排在 P3 实施。原始规划文件本轮没有修改。

## 前端联调

- API 保持 `http://localhost:3000`；Swagger `http://localhost:3000/api/docs/`，测试邮箱 `http://localhost:8025`。允许来源仍为官网 3001、后台 3002。
- 从 `contracts/openapi.json` 重新生成类型；按 `backend-P1-progress.md` 的模块记录联调。Cookie 请求须启用 credentials，写入须发送对应 `X-Requested-With` 和允许的 Origin；响应错误仍为统一 envelope。
- 内容 PATCH 带 version；LText 按语言合并，数组/图片映射通常整体替换。文章编辑增加可清空的赛季选择。settings.value 按 key 选择对应 DTO。
- 私有文件必须通过权限接口取短期 URL；公共图片使用响应 FileRef。上传完成必须调用 complete，不能仅依据对象存储上传成功就引用。
- 搜索异步更新；下线内容会在响应前过滤，但 total/facets 可能短暂滞后。需要立即全量同步时运行 `pnpm search:rebuild`。前端刷新回调的重试失败只写日志，不触发告警邮件。
- 新增运行开关使用既有 `SEED_DEMO`，默认 false。显式导入方法见 server/README.md，重复导入保留后台编辑。
- 演示登录：`approved@demo.example.test`、`pending@demo.example.test`、`minor@demo.example.test`，初始密码均 `DemoPass1234!`。管理员沿用本机 `.env` 的账号及当前密码，未重置。
- 演示包含 6 件商品（199/899/79/359/129/499 元）、4 场赛事、8 篇文章、9 位专家、3 个基地与真实可读取的本地图片。演示二维码、人物/品牌素材和联系方式不得直接作为正式运营内容。

## 未完成范围与下一期前置条件

P1 业务代码不包含 P2 下单/报名提交/营收/留言/订阅/站内通知、P3 视频/队伍/投票/榜单；相关聚合字段按约定返回空或零。前端完整页面联调仍由 Claude 继续，此后端验收不等于前端验收。

短信、人机验证、机器翻译、汇率和点播保持开发 MOCK；邮件使用 Mailpit、文件使用本地 MinIO。生产服务商选择与适配、真实账号资质、法务协议审核、品牌素材授权、ICP/域名/服务器和 P5 部署尚未完成。SMTP 为至少一次投递；供应商已成功而数据库确认失败时仍可能重复发送。

本次仅本地提交和本地 Docker 验证，没有 push、PR、远程发布，也未修改 apps/、packages/ 或 docs/handoff 之外的规划。P1 完成交接后暂停，待负责人确认再进入 P2。
