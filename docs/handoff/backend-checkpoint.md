# 后端执行检查点

- 目标：完成 05 文档 §1.2 的 P1 后端，并通过 §2.2 全部验收后交接；目前仍在开发。
- 授权/边界：仅修改 server/、deploy/ 后端文件、docs/handoff/、contracts/；每个完成模块可提交，不 push，不提交 .env，不修改前端和原始规格。Claude 同时在共享目录做前端，保留其改动。
- 基线：Claude 已提交 P0（4726db2）和规格答复（f161e7c）；此前等待 Git 的阻塞解除。
- 已完成：P0 响应 DTO/真实 OpenAPI 校验 e2ab8b9；P1 账号 4a66d3d；完整 SiteConfig/国家地区 90fcd84；文件 3fccfa7；会员 5063d4b。会员容器已更新，在线健康检查正常，69 个操作。详见 backend-P1-progress.md。
- 前一阶段证据：会员提交的类型检查、lint、40 项单元测试、56 项真实集成测试、OpenAPI 导出通过；56 项 Linux 集成测试通过。会员独立建议复核三项已修复。当前未提交的内容基础另有 43 项单元测试通过，尚未完成该模块集成验收。
- 当前内容阶段 1：文章/分类/单页/预览/客服公开接口已实现，导出共 96 个操作；48 单元、64 真实集成、类型检查、lint 均通过，复核两项问题已修复。正在提交并更新容器，随后翻译模块。
- 下一步：实现机器翻译异步任务/校对/总览/术语表、自动翻译发布联动；再补其余内容、赛事商品、搜索与后台配置。注意 01 §3.6 要求所有可翻译表有 translationMeta，但 ArticleCategory/ExpertSpecialty/Currency/Country 的明细表遗漏，需在 contracts/CHANGELOG 记录补充字段后做增量迁移。不可用任务结果臆造人工状态。
- 已确认决策：字段类型和管理员 DTO 获批；translation_tasks.entityId 本期增量扩至 VARCHAR(64)；event_results.divisionCode 的 NOT NULL DEFAULT '' 留到 P3；供应商先接口/MOCK；定时任务按期激活；限流阈值保持默认。
- 环境：Docker 已获授权并运行；API 3000，前端来源 3001/3002，MySQL 宿主端口 3307，测试库 xmarching_test、Redis DB15；e2e 使用 migrate deploy 和唯一测试数据，不重置 MySQL。
- 未完成：内容/翻译、赛事与商品展示、搜索、后台用户/配置/汇率、聚合接口、演示数据及完整 A1-1…A1-40 尚未验收；完整交接单 backend-P1.md 待全部完成后编写。生产服务商及上线动作不在本轮范围。
