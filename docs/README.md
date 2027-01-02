# XMarching 文档

[项目与本地启动](../README.md) · [现有功能](current.md) · [118 项功能清单](catalog.md) · [本轮实现与复验](tasks.md) · [分批联测](plan.md) · [发布与外部验收](release.md)

## 按工作查阅

| 要完成的事 | 从哪里开始 | 交付结果 |
|---|---|---|
| 了解网站、学堂与后台 | [现有功能与角色](current.md) | 确认公开信息、个人操作和编辑权限 |
| 从前台找后台 | [按可见按钮查维护位置](button-map.md) | 依官网、学堂和后台菜单顺序查看同一功能的入口 |
| 交给桌面助手处理 | [协作范围与操作](current.md#本机-agent-与工作人员分工) | 选择[工作助手](staff-assistance.md)、新闻授权、官网改稿或教师备课流程，核对预览和提交人 |
| 存取个人工程文件 | [作品云盘](project-drive.md) | 核对会员额度、上传预留、容量包和超额处理 |
| 选择交付范围 | [按业务查功能](catalog.md)或[按需求查编号](catalog.md#requirements) | 每项都有现状、责任、下一步、验收与页面落点 |
| 复核本轮改动 | [实现与复验](tasks.md) | 查代码、正反例和外验范围 |
| 组织场景联测 | [首版](plan.md#first)、[按需](plan.md#optional)、[补强](plan.md#improve)、[专项](plan.md#special) | 按前置关系选工作包，逐项核代码、测试和停用办法 |
| 维护独立功能 | [模块边界](current.md#boundaries)与[接口兼容](../contracts/CHANGELOG.md) | 保持单一业务写入口，更新契约与调用端 |
| 准备运行环境 | [服务端](../server/README.md)、[本地联调](../deploy/LOCAL-FULLSTACK.md)与[独立展示库](../deploy/beijing-acceptance/README.md#本机展示库) | 开发、展示、测试、生产数据分离 |
| 接收和审核素材 | [授权清单](release.md#assets)、[演示文件现状](../deploy/beijing-acceptance/README.md#本机展示库)、[原拍摄清单](showcase-videos/README.md)、[种子来源](../server/prisma/seed/assets/README.md) | 逐份确认用途、期限、可见范围与撤回人 |
| 发布与值守 | [北京站](../deploy/beijing-acceptance/README.md)、[运维](../deploy/OPERATIONS.md)、[发布清单](release.md) | 逐入口签收，记录故障恢复与复开条件 |
| 客户运维交接 | [项目技能](../.agents/skills/xmarching-ops/SKILL.md)、[服务器访问与发布](../.agents/skills/xmarching-ops/references/access-release.md)、[域名切换](../.agents/skills/xmarching-ops/references/aliyun.md)、[维护开发与文档同步](../.agents/skills/xmarching-ops/references/change-control.md) | 保留源码中的技能目录，交接账号权限、配置版本与回退方法，凭据由客户受控保管 |

## 历史原件

当前行为、实施顺序和外部验收以本页顶部五份业务文档为准。旧交接记录、研究、演示和素材清单保留原目录。历史交接中的本机路径、私有会话及旧版本链接按原文留存，不能作为现行操作入口。

[原件清单](originals.sha256)记录官网和学堂素材、[种子图片与来源](../server/prisma/seed/assets/README.md)、[人物和赛季介绍](../server/prisma/seed/jinbao-2026.json)、[原文档案](../server/prisma/seed/editorial-archive.ts)及历史资料。两分支同名的 15 张图片保留 `fb0607c` 的原网址，`2a84f70` 版本在 [版本目录](../apps/web/public/editions/2a84f70)，现行页面仍引用对应的日场版本。演示视频同时保留[原说明](showcase-videos/original-fb0607c.md)与[核对版](showcase-videos/README.md)。

运行 `pnpm check:docs` 时同时[逐项校验](../scripts/check-originals.mjs)原件。图片按字节核对，文本仅统一换行后核对。更新资料请另存新版本，再按授权切换引用。保留文件不代表获准公开。

## 更新规则

现有行为只写在功能介绍，单项范围和状态只改功能清单。任务卡只收本轮需要改代码的问题。同一业务结果合并为一张卡，关联功能和场景。复验、外部条件和未确定的需求不单独派卡。外部条件统一在发布清单复验，运行命令分别放在对应服务手册。更新后从仓库根目录运行 `pnpm check:docs`。
