# 后端执行检查点

- 目标：完成 05 文档 §1.2 的 P1 后端，并通过 §2.2 全部验收后交接；目前仍在开发。
- 授权/边界：仅修改 server/、deploy/ 后端文件、docs/handoff/、contracts/；每个完成模块可提交，不 push，不提交 .env，不修改前端和原始规格。Claude 同时在共享目录做前端，保留其改动。
- 基线：Claude 已提交 P0（4726db2）和规格答复（f161e7c）；此前等待 Git 的阻塞解除。
- 已完成：P0 响应 DTO/真实 OpenAPI 校验已提交 e2ab8b9；P1 用户账号、验证码、协议同意、资料/密码/联系方式与注销流程完成源码和验证，容器已更新验证，待模块提交。详见 backend-P1-progress.md。
- 当前证据：36 项单元测试、32 项真实集成测试、类型检查、lint、OpenAPI 导出通过（43 操作）。独立安全建议复核的四项及旧快照风险均修复，真实交错/回滚验证通过；Docker 构建与在线健康检查通过；32 项 Linux 集成测试通过（修正测试初始化先清 Redis 再启动 worker）。
- 下一步：提交已验证的账号模块；补齐全量 SiteConfig 和文件上传，再继续会员、内容/翻译、展示、搜索与后台配置等 P1 模块。
- 已确认决策：字段类型和管理员 DTO 获批；translation_tasks.entityId 本期增量扩至 VARCHAR(64)；event_results.divisionCode 的 NOT NULL DEFAULT '' 留到 P3；供应商先接口/MOCK；定时任务按期激活；限流阈值保持默认。
- 环境：Docker 已获授权并运行；API 3000，前端来源 3001/3002，MySQL 宿主端口 3307，测试库 xmarching_test、Redis DB15；e2e 使用 migrate deploy 和唯一测试数据，不重置 MySQL。
- 未完成：账号之外的 P1 业务模块及完整 A1-1…A1-40 尚未验收；完整交接单 backend-P1.md 待全部完成后编写。生产服务商及上线动作不在本轮范围。
