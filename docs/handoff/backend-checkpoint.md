# 后端执行检查点

- 目标：完成 05 文档 §1.2 的 P1 后端，并通过 §2.2 全部验收后交接；目前仍在开发。
- 授权/边界：仅修改 server/、deploy/ 后端文件、docs/handoff/、contracts/；每个完成模块可提交，不 push，不提交 .env，不修改前端和原始规格。Claude 同时在共享目录做前端，保留其改动。
- 基线：Claude 已提交 P0（4726db2）和规格答复（f161e7c）；此前等待 Git 的阻塞解除。
- 已完成：P0 响应 DTO/真实 OpenAPI 校验 e2ab8b9；P1 账号 4a66d3d；完整 SiteConfig/国家地区 90fcd84；文件 3fccfa7；会员 5063d4b。会员容器已更新，在线健康检查正常，69 个操作。详见 backend-P1-progress.md。
- 前一阶段证据：会员提交的类型检查、lint、40 项单元测试、56 项真实集成测试、OpenAPI 导出通过；56 项 Linux 集成测试通过。会员独立建议复核三项已修复。当前未提交的内容基础另有 43 项单元测试通过，尚未完成该模块集成验收。
- 已完成内容阶段 1：b494dc2，文章/分类/单页/预览/客服公开接口，96 个操作；48 单元、64 原生及 Linux 集成测试、类型检查、lint 通过，容器已更新。
- 已完成翻译阶段 cd4d433：105 个操作，50 单元、78 原生及 Linux 集成、lint、类型检查、OpenAPI 导出通过。独立复核的人工字段保护、恢复重复额度问题已闭合。开发容器已更新，第三个迁移已执行，在线健康四项正常。
- 当前模块：轮播/合作方/统计/基地/领导/专家/专业分类/客服后台及公开展示，预览扩 base/expert，模块验收完成准备提交；OpenAPI 174 个操作，50 单元、85 项真实集成、类型、lint、导出通过。独立复核的分类代码大小写引用绕过、轮播空图片 ID 与返回合同不符两项已修复并通过回归（server/.local/p1-catalog-e2e-3.log）。随后更新容器并做 Linux 验证。
- 下一模块：赛事/赛季/日程与附件，随后商品/搜索、后台用户/配置/汇率、聚合/演示数据、定时维护与完整验收。赛事和 SKU 的 priceOverrides 当前 Prisma 误为 Int，规格 Price 要求币种金额 JSON；接入相应模块时用增量迁移修复并留交接记录。不得把单模块完成当作全 P1 完成。
- 新约定：translationMeta[locale].fields 可选，持久化分字段人工/机器/过期状态；冻结翻译计划和额度同事务存于 task.result 内部键，API隐藏且完成后清除；Page翻译只改草稿，公开快照须再次publish。详见 contracts/CHANGELOG.md。
- 已确认决策：字段类型和管理员 DTO 获批；translation_tasks.entityId 本期增量扩至 VARCHAR(64)；event_results.divisionCode 的 NOT NULL DEFAULT '' 留到 P3；供应商先接口/MOCK；定时任务按期激活；限流阈值保持默认。
- 环境：Docker 已获授权并运行；API 3000，前端来源 3001/3002，MySQL 宿主端口 3307，测试库 xmarching_test、Redis DB15；e2e 使用 migrate deploy 和唯一测试数据，不重置 MySQL。
- 未完成：当前内容模块收尾、赛事与商品展示、搜索、后台用户/配置/汇率、聚合接口、演示数据及完整 A1-1…A1-40 尚未验收；完整交接单 backend-P1.md 待全部完成后编写。生产服务商及上线动作不在本轮范围。
