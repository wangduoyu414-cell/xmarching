# 学堂课时与同步课堂

## 课件与课堂入场

[课时页](src/components/lesson/LessonView.tsx)只读取已发布的时间轴。课程工坊保存改稿时，原版、拍点和时长保持可读。审核发布后再次读取才切换版本。

[课堂](src/components/live/LiveRoomView.tsx)默认关闭音视频。登录后以 `mode=COURSEWARE` 入场，服务端返回 `provider=OFF`，无需音视频凭据。用师生账号检查课件同步、心跳、签到和小测。即使服务端配置了 TRTC，课件模式也不加载音视频客户端。

显式请求 `mode=RTC` 时，媒体服务关闭、签名失败或凭据不全都应拒绝入场。真实连麦与录制按 [S04](../../docs/plan.md#s04) 单独验收。

## 阿里云私有加密课时

[课时页](src/components/lesson/LessonView.tsx)按服务端返回的播放模式选择播放器。只有 `ALIYUN_PLAYAUTH` 加载[阿里云 Web SDK](src/lib/aliyun-player.ts)。普通 HLS、MP4 和三维课件不需要网页 License。

### 开通前

1. 用学堂网页所在域名申请 [Web 播放器 License](https://help.aliyun.com/zh/vod/developer-reference/access-to-license)。在构建学堂前提供 `NEXT_PUBLIC_ALIPLAYER_LICENSE_DOMAIN` 和 `NEXT_PUBLIC_ALIPLAYER_LICENSE_KEY`。两者会出现在浏览器中，只能填写 Web SDK 的授权域名及对应的 License Key。点播 RAM 凭证、URL 鉴权密钥、回调密钥均只留在服务端。
2. 确认课程模板输出[阿里云私有加密 HLS](https://help.aliyun.com/zh/vod/developer-reference/play-an-encrypted-video/)，使用 VidAuth，筛选 `AliyunVoDEncryption`。本实现没有启用普通流或标准加密流回退。核对授权域名、播放域名的 HTTPS、跨域和防盗链配置。
3. 若网关有 CSP，按实际部署检查 `script-src` 中的 `https://g.alicdn.com` 和 WebAssembly 执行权限、`connect-src` 中的点播 API、License 服务与实际媒体域名，以及 `media-src` 和 `worker-src` 的 `blob:` 支持。只放行本次使用的来源。入口脚本使用页面已有的 nonce 和固定 SHA-384 校验值，升级 [SDK 版本](https://help.aliyun.com/zh/vod/developer-reference/release-notes-for-apsaravideo-player-sdk-for-web)时需一并核验脚本内容并更新摘要。
4. 按[浏览器兼容表](https://help.aliyun.com/zh/vod/developer-reference/video-player-sdk-for-web-overview/)选择验收设备。当前未部署 iOS 17.1 以下所需的额外插件。部分内置浏览器可能接管媒体播放，需要提示用户升级系统或更换浏览器。

### 验收

从仓库根目录运行 `pnpm --filter @xmarching/learn exec vitest run src/lib/aliyun-player.test.ts src/lib/lesson-cues.test.ts src/lib/session.test.ts`，覆盖模拟 SDK、会话和权限错误处理。

实际启用前，用获准的加密课时在已授权网页上验证解密、镜像、倍速、字幕、A-B 循环、动态水印及续播。再让同一账号从另一台设备播放，或撤销课程权益，确认原页面收到拒绝后停止视频和跟练。匿名免费课只复核课时读取权限。播放中每 15 秒复核一次，网络延迟或后台标签页计时限制会影响实际时长。

到达服务端 `expiresAt` 时本页停止并释放播放器。点击重新获取播放权限才签发新凭证，同一视频可从本页保留的位置继续。验收还应遮断 SDK 请求、删除网页授权配置、禁用课程权益，确认不会切到明文地址。模拟测试无法验证云端模板、域名授权、CSP 或真机解密。
