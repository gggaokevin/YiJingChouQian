# YiJingChouQian（抽签算命）项目开发硬性规则

## 1. 香炉初始空炉红线（绝对禁止违背）
- 页面或壁纸**每次初始化 / 刷新加载时**，香炉必须 **100% 空炉**（`0` 签子、`0` 火焰、`0` 炭头、`0` 烟雾）。
- **严禁**在启动时从 `localStorage`、`sessionStorage`、IndexedDB 或任何持久化存储自动恢复燃烧中的签子。
- 燃签动画与焖燃状态**仅**在用户于当前会话主动点击「确认今日运势 · 插香点燃」后触发，并在当前运行会话内以**纯内存计时**持续焖燃 2 小时，不得写入持久化自动回填。
- 启动时可顺手清理旧版遗留存储键（`qiantong_burning_v1`、`qiantong_burning_v2`、`qiantong_burning_v3`），确保任何历史缓存都不会污染空炉状态。

## 2. 已锁定的项目基线
- **项目名称**：`易经抽签算命`（Wallpaper Engine `type: "web"`）。
- **Steam Workshop ID**：`3866682961`（`steam://url/CommunityFilePage/3866682961`）。
- **Wallpaper Engine 本地项目目录**：`F:\SteamLibrary\steamapps\common\wallpaper_engine\projects\myprojects\抽签算命`。
- **专属阿里云 ECS 服务器**：`120.25.192.117`（`i-wz9g22n1e0tigawffxqq`，深圳 `cn-shenzhen`，完整部署要点见 [aliyun-ecs-server.md](file:///E:/Gemini_WorkSpace/.agents/rules/aliyun-ecs-server.md)），站点目录 `/var/www/yijingchouqian`，配置 `/etc/nginx/conf.d/yijingchouqian.conf`（已开 `gzip_static on`）。
- **桌面安全区**：画面与中央 UI 严格避开左侧 `0–25%` 桌面图标区域，底部按钮与提示条抬高避开 Windows 任务栏。
- **博杯（掷筊）提示卡**：默认收起，位于右侧空档且与右侧三枚按钮（视角切换 + 重抽 + 确认签运）宽度严丝合缝齐平，底部标签与按钮保持单行不换行，不遮挡 3D 博杯。
- **音效锁定**：仅打包并启用 6 条锁定音效（`01@50%`、`07`、`10`、`12`、`17@70%`、`19@70%`）。
- **燃烧质感**：短暂点燃明火（`~2.0s`）后自然熄灭为真实焖燃香灰炭头（酥松灰白香灰 + 呼吸暗红炭火 + 锯齿焦边 + 层流丝缕青烟）。
- **发布验收**：每次改动模型/代码后必须执行 `npm run build` 与 `python scripts/package_release.py V3_release`，并在浏览器中实测确认 **0 报错、0 穿模、刷新后空炉无烟**。
