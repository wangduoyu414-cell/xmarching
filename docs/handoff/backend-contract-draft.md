# 10 号计划全量契约交付

本报告记录 `8231fa5` 的首次草案基线；后续实现状态以 build-tracker 和 plan-10-routes 为准。WP1.1、WP1.2、WP1.12 核心已替换相应 501，详见 backend-identity-report、backend-policy-report、backend-operations-report。当前共 494 操作：62 implemented、22 existing、410 draft；下文 479/457 是首次发布时的历史基线。

2026-11-28。负责人确认 09 / 10 §1 后，按 next-steps 步骤 1 一次性发布附录 B 的公开和后台接口。

- **代码完成**：479 个计划操作（22 个已有实现、457 个明确的 501 草案）；DTO、鉴权、后台读写权限、CSRF、幂等头格式、错误码、OpenAPI 和前端类型已经定义。`contracts/plan-10-routes.json` 记录每个操作的实现状态。未实现的业务不返回假成功。
- **本地流程完成**：`pnpm test --runTestsByPath test/plan-contract.spec.ts` 4 项通过；`pnpm test:e2e --runTestsByPath test/plan-contract-e2e.spec.ts` 2 项通过，其中逐条请求全部 457 个草案操作，另验证未登录、错误受众、后台缺权限、CSRF、非法身份和未定义路由。使用专用 MySQL 测试库及 Redis 15，合成账号/角色/会话已清理。比价 format 最后收口为附录 B 的小写 xlsx/pdf，新增定向 HTTP 1 项通过（该次跳过其余 2 项；原整批结果保留）。TypeScript、OpenAPI 导出、定向 ESLint 通过。
- **前端契约**：`pnpm api:types` 生成 `schema.d.ts` 和 `ecosystem.ts`；后者导出模块开关、策略键、事件、通知。api-types 类型检查及 5 项既有测试通过，新增生成器和目录通过 ESLint、Prettier。策略值是按 kind 判别的联合结构；地区以 code 为路径键，修改使用响应中的 version；邀请码 GET/DELETE 共用 idOrCode 参数名。
- **默认值**：附录 C 全部 53 键，19 个独立模块开关全部关闭。附录 D 全部事件、15 类通知、周报及夜间免打扰规则已固定。客户端事件只开放三类浏览行为；涉及贡献、成交、学习完成等事实由业务端生成。
- **外部平台实测**：不涉及；本次没有新供应商请求、真实付款、消息发送或远端发布。适配实现与真实账号验收按模块继续。
- **尚未完成**：本次是全量契约交付，不是 10 号计划的业务完工。新数据表/迁移、业务规则、管理页面、演示数据和各模块流程测试按 next-steps §4 顺序继续，完成后逐项替换 501、更新清单和进度表。

证据在 `server/.local/full-plan/contract-{unit,http,types,lint}-final.log`、`contract-export.log`、`api-types-*.log`。首次 HTTP 检查发现邀请码同形路径的参数名冲突，已修复并保留失败日志。复核发现策略值形状及地区 version 缺口，修正后最终单元和整批 HTTP 重新通过；没有放宽测试。

独立定向复核：策略值必填/判别、原型键输入、地区版本号及新写接口幂等头均已修正并复核；其范围限契约和参数校验，不是尚未实现业务的权限或发布验收。
