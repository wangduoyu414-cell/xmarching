# 后端执行检查点

- 目标：完成 05 文档 §1.2 的 P1 后端，并通过 §2.2 全部验收后交接；目前仍在开发。
- 授权/边界：仅修改 server/、deploy/ 后端文件、docs/handoff/、contracts/；每个完成模块可提交，不 push，不提交 .env，不修改前端和原始规格。Claude 同时在共享目录做前端，保留其改动。
- 基线：Claude 已提交 P0（4726db2）和规格答复（f161e7c）；此前等待 Git 的阻塞解除。
- 已完成：P0 响应从集中手写 schema 迁移至领域 DTO；通用 OpenAPI 文件仅维护响应包装、认证和错误。真实 HTTP 测试增加 OpenAPI 校验（包含额外字段检测），Swagger HTML 单独验证。
- 当前证据：35 项单元测试、12 项真实集成测试通过；类型检查、lint、OpenAPI 导出通过。中途私有 swagger 导入和 Swagger HTML 误校验已修复。开发容器仍为上一版 P0，尚未重建此改动。
- 下一步：提交接口契约模块；实现账号验证码、注册/登录、协议同意、/me、密码与联系方式、注销流程，再继续上传、会员、内容翻译、展示、搜索与后台配置等 P1 模块。
- 已确认决策：字段类型和管理员 DTO 获批；translation_tasks.entityId 本期增量扩至 VARCHAR(64)；event_results.divisionCode 的 NOT NULL DEFAULT '' 留到 P3；供应商先接口/MOCK；定时任务按期激活；限流阈值保持默认。
- 环境：Docker 已获授权并运行；API 3000，前端来源 3001/3002，MySQL 宿主端口 3307，测试库 xmarching_test、Redis DB15；e2e 使用 migrate deploy 和唯一测试数据，不重置 MySQL。
- 未完成：P1 业务模块和 A1-1…A1-40 尚未验收；完整交接单 backend-P1.md 待全部完成后编写。生产服务商及上线动作不在本轮范围。
