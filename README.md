# YiJingChouQian · 抽签算命（六十甲子易经灵签）

基于 **Three.js + Rapier3D + Blender + Vite** 打造的古朴写实 3D 交互式动态壁纸与网页应用，同时支持 **Wallpaper Engine 网页壁纸** 与纯静态网站托管（如腾讯云 EdgeOne Pages）。

## 核心特性

- **六十甲子易经灵签**：完整 60 支签文，签面刻有「签号 + 天干地支 + 卦符卦名 + 五行」，搭配现代白话一屏免滚动三段解签（初 / 中 / 末）。
- **真实物理急抖出签**：采用 Rapier3D 物理引擎；左右拖动仅在筒内摇匀签子，**向上加速急抖**才会将签子甩出；支持摇少补摇与摇多手动精选 3 支。
- **双视角自由切换**：10° 书房正视摇签视角与 60° 俯视选签视角顺滑切换，并保留屏幕左侧 25% 图标安全区，兼顾全分辨率等比例缩放。
- **今日所求与掷筊问神**：支持摇前选择「综合 / 事业 / 财运 / 感情 / 健康」五类所求方向；内置可选「掷筊（博杯）」民俗交互与科普解读。
- **宣德铜香炉与燃香仪式**：内嵌 LED 数字时钟与阴阳历天干地支镇纸；香炉初始空炉无烟，点击确认今日运势后才会插香、引燃火柴并持续燃香 2 小时。
- **实录竹木音效**：精选 6 条竹签摇动、落桌、点选、翻卷与禅钟音效，针对触发密度与音量进行了独立调校。

## 本地开发与打包

```bash
# 安装依赖
npm install

# 启动本地开发服务器
npm run dev

# 构建生产产物到 dist/
npm run build

# 打包精简版 Wallpaper Engine / 静态部署发行目录与 ZIP
python scripts/package_release.py V1_release
```

## 腾讯云 EdgeOne Pages 部署

在「创建项目 → 通过导入 Git 仓库创建」中选择公开仓库 `gggaokevin/YiJingChouQian`：

### 方式一：免构建零等待（推荐）
直接部署精简后的 `releases/V1_release`（已移除开发用试音链接，仅保留 6 条线上音效，秒级上线）：
- **构建命令**：留空
- **输出目录**：`releases/V1_release`

### 方式二：标准 Vite 构建
- **框架预设**：Vite
- **安装命令**：`npm install`
- **构建命令**：`npm run build`
- **输出目录**：`dist`

## Wallpaper Engine 导入

1. 打开 Wallpaper Engine 壁纸编辑器，选择 **新建壁纸 → 网页**。
2. 选择 `releases/V1_release/index.html`（或直接导入含 `project.json` 的 `releases/V1_release/` 目录）。
3. 应用后可在桌面直接交互摇签、掷筊与燃香。

## 许可证

本项目采用 [MIT License](./LICENSE) 开源。
