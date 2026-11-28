# 课程框架、时间轴与技能树（WP1.9）

2026-11-28。代码完成；本地流程完成；学堂播放器由 Claude 接入，点播真实平台未实测，北京未部署。

- 复用课程、课时、观看进度，新增阶段、时间轴、技能节点/进度及手工解锁五表，迁移累计 32 项。旧视频课保持原流程，新课程受 learning 开关控制，默认关闭。
- 后台 `/learning/workshop` 可配置开通方式、阶段、课时类型、技能，导入/编辑/预览时间轴并发布。按 06/07 的拍点格式校验引用、时长、顺序；编辑后回到草稿，旧版本提交返回 409。AJV 8.20.0 从开发依赖移为运行依赖，版本不变。
- FREE、LOGIN、MEMBER 生效；阶段可按前阶段完成或有权老师手工解锁。PAID/GROUP 在开通模块接通前明确拒绝访问，不退回普通登录权限。旧课时编辑不允许迁入/迁出已配置课程，避免绕过收费或开关。
- 完成度使用服务端时长；技能进度由完成事实及先修关系归集，注销清理私有进度/解锁。新接口 17 项草案实现、补充 7 项；计划 579 操作（306 实现、22 沿用、251 草案），OpenAPI 783 路径、1024 操作、1421 schema，api-types 同步。
- 演示包含未发布的 51 秒关节活动片段及已发布的 MOCK 入门视频课；重复 seed 保留人工修改。前者仅格式示例，后者供 FR-15 页面联调，均非正式教学内容。

## 必要验证

证据位于忽略目录 `server/.local/full-plan/`。

| 命令/检查 | 结果与证据 |
|---|---|
| `pnpm --dir server test:e2e --runTestsByPath test/curriculum-e2e.spec.ts test/learning-season-e2e.spec.ts -t 'curriculum|a course is published'` | 5 通过，5 项无关测试有意排除；权限、阶段、计时、注销、迁课绕过及旧视频回归，curriculum-e2e-final.log |
| `pnpm --dir server test --runTestsByPath test/curriculum.spec.ts` | 2 通过：时间轴边界、技能环，curriculum-unit.log |
| `pnpm --dir server test --runTestsByPath test/plan-contract.spec.ts` | 5 通过，curriculum-contract.log |
| server tsc、变更文件 ESLint/Prettier；admin build；api-types 生成/typecheck；后台样式检查 | 通过，curriculum-build-verified.log、curriculum-lint-corrected.log、curriculum-admin-build-final.log、curriculum-types-check.log、curriculum-style-final.log |
| 后台浏览器与 seed | 课程/课时配置实际保存、时间轴滑块及技能页可用，0 控制台错误；seed 连跑两次；临时账号已删除、全部新开关仍关，curriculum-browser.txt、curriculum-seed.log、curriculum-ui-cleanup.log |

早期夹具编译和 const lint 失败已修正并保留日志；既有 revalidate.web 因前端未启动失败，不计为前端联调通过。独立定向静态复核确认迁课修复（catalog.ts SHA-256 d531d28702847163a5935533c34f849ad7f81a05ae72c86ebcbf1bc49106c959），不是发布门禁。

## 接入

课时详情/时间轴为 `/lessons/{id}`、`/lessons/{id}/timeline`；阶段 `/courses/{id}/stages`；个人技能 `/me/skills`。课程原接口新增可选 learning，原 access 保持兼容；播放新增 TIMELINE 模式。公开详情 no-store，受限时间轴和播放在每次读取时重新鉴权。

WP2.12 必须将 PAID/GROUP 接到真实开通记录；课程完整内容、3D 渲染与移动端验收归对应负责人。没有新增真实供应商调用或生产操作。
