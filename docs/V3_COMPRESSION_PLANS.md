# YiJingChouQian V3 压缩与性能优化方案档案

基于 `V2_release`（总体积 **19.16 MB**，ZIP **14.81 MB**）的逐字节实测结果制定。

## 一、`V2_release` 体积拆解（实测）

| 模块 | 大小 | 占比 | 主要原因 |
| :--- | :---: | :---: | :--- |
| `models/table_env.glb` | 7,145.4 KB | 36.4% | 42 张 JPEG 贴图（5,869.9 KB）+ 30,094 面几何（1,275.4 KB） |
| `models/bagua_weight.glb` | 2,976.7 KB | 15.2% | 几何仅 21.5 KB（410 面），但内嵌 3 张 1024×1024 无损 PNG（2,955.3 KB） |
| `assets/index-*.js` | 2,896.8 KB | 14.8% | 其中 1.92 MB 为 `@dimforge/rapier3d-compat` 内联 Base64 WASM |
| `models/qiantong.glb` | 2,610.3 KB | 13.3% | 12 张 JPEG 贴图（1,818.2 KB）+ 30,908 面几何（792.1 KB） |
| `env/studio.hdr` | 1,609.5 KB | 8.2% | 环境光 HDRI 贴图 |
| `models/jiaobei.glb` | 906.1 KB | 4.6% | 6 张 1024×1024 JPEG 贴图（862.8 KB）+ 1,662 面几何 |
| `models/stick.glb` | 439.9 KB | 2.2% | 几何仅 7.8 KB（136 面），3 张竹签贴图（432.1 KB）与外置目录重复 |
| `audio/audition/*` + `textures/*` + 其他 | 1,033.2 KB | 5.3% | 6 条实录音效、4 张竹签贴图、`preview.jpg`、CSS/HTML |

---

## 二、4 套候选方案

### 方案 A：无损级精品瘦身
- **预估体积**：`19.16 MB` → **`5.5 ~ 6.5 MB`**（约 -68%）
- **手段**：GLB 贴图转 WebP（`bagua_weight` PNG → WebP）、远景/roughness 贴图智能降分辨率、`studio.hdr` 降采样、Vite 引擎分包、清理重复外置贴图。
- **特点**：画质几乎零损失、100% 兼容 Wallpaper Engine 与所有浏览器、无需额外解码器。

### 方案 B：工程化黄金平衡（A + Draco/Meshopt + 共享贴图 + WASM 外置）
- **预估体积**：`19.16 MB` → **`3.5 ~ 4.2 MB`**（约 -80%）
- **手段**：在方案 A 基础上增加 Draco/Meshopt 几何压缩、跨 GLB 贴图去重、Rapier3D WASM 外置与延迟初始化、音效重压、`gzip_static` 预压缩。
- **特点**：首屏快、帧率高、兼容性极佳，完整保留原物理引擎。

### 方案 C：极限瘦身版（**当前 `v3` 分支实测方案**）
- **预估体积**：`19.16 MB` → **`2.0 ~ 2.8 MB`**（约 -85% ~ -89%）
- **手段**：
  1. **Blender 智能减面 + Draco 几何压缩**（前景主体 0.65，远景道具 0.45，显示平面与竹签/八卦镇纸不减面）。
  2. **按视觉权重 WebP 贴图压缩 + 剥离 `stick.glb` 重复内嵌贴图**（外置竹签贴图也转 WebP）。
  3. **移除 1.92 MB `rapier3d-compat` WASM**，改用纯 JS 3D 刚体解析积分物理（保留完全相同的落签、弹跳、墙面反弹、铺平与选签体验）。
  4. **升级程序化暖调书斋 PMREM 环境光**，移除 1.61 MB `studio.hdr`。
  5. **静态环境矩阵冻结 + 移动端动态阴影/DPR 限幅 + Three.js 独立分包**。
  6. **离线打包 `public/draco/`**（兼容 Wallpaper Engine 无网环境）。

### 方案 D：KTX2 Basis Universal GPU 压缩贴图极限流
- **预估体积**：`19.16 MB` → **`1.8 ~ 2.5 MB`**（GPU 显存直降 ~75%）
- **手段**：在方案 B 基础上将所有贴图转为 KTX2（UASTC/ETC1S），显存内原生压缩采样。
- **代价**：需额外引入 `basis_transcoder.wasm`（~250 KB）与 `toktx` 工具链，极少数老旧核显/WebView 需回退。
