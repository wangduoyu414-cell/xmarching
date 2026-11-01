# 后端执行检查点

- 目标：完成 05 文档 §1.2 的 P1 后端，并通过 §2.2 全部验收后交接；目前仍在开发。
- 授权/边界：仅修改 server/、deploy/ 后端文件、docs/handoff/、contracts/；每个完成模块可提交，不 push，不提交 .env，不修改前端和原始规格。Claude 同时在共享目录做前端，保留其改动。
- 基线：Claude 已提交 P0（4726db2）和规格答复（f161e7c）；此前等待 Git 的阻塞解除。
- 已完成：P0 响应 DTO/真实 OpenAPI 校验已提交 e2ab8b9；P1 账号模块已提交 4a66d3d；完整 SiteConfig/国家地区已提交 90fcd84；文件模块已提交 3fccfa7，容器已更新并通过 46 项 Linux 集成测试；会员模块已通过本地验收，正在提交并更新容器。详见 backend-P1-progress.md。
- 当前证据：40 项单元测试、56 项真实集成测试、类型检查、lint、OpenAPI 导出通过（69 操作）。会员独立建议复核提出的 HMAC 摘要、审核幂等及等级锁顺序三项均修复；真实并发、权限、回滚和工作簿验证通过。会员新代码尚待更新容器；此前文件模块的 46 项 Linux 验证有效。
- 下一步：提交会员模块并更新容器，然后开发内容/翻译、展示、搜索与后台配置等 P1 模块。
- 已确认决策：字段类型和管理员 DTO 获批；translation_tasks.entityId 本期增量扩至 VARCHAR(64)；event_results.divisionCode 的 NOT NULL DEFAULT '' 留到 P3；供应商先接口/MOCK；定时任务按期激活；限流阈值保持默认。
- 环境：Docker 已获授权并运行；API 3000，前端来源 3001/3002，MySQL 宿主端口 3307，测试库 xmarching_test、Redis DB15；e2e 使用 migrate deploy 和唯一测试数据，不重置 MySQL。
- 未完成：内容/翻译、赛事与商品展示、搜索、后台用户/配置/汇率、聚合接口、演示数据及完整 A1-1…A1-40 尚未验收；完整交接单 backend-P1.md 待全部完成后编写。生产服务商及上线动作不在本轮范围。
