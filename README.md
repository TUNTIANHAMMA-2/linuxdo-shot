<p align="center">
  <img src="assets/banner.svg" alt="LINUX DO Shot" width="100%" />
</p>

<p align="center">
  <a href="https://github.com/TUNTIANHAMMA-2/linuxdo-shot/releases"><img src="https://img.shields.io/github/v/release/TUNTIANHAMMA-2/linuxdo-shot?style=flat-square&color=ffb003&label=Release" alt="Release" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-1c1c1e?style=flat-square" alt="License: MIT" /></a>
  <img src="https://img.shields.io/badge/Chrome%20%2F%20Edge-MV3-4285F4?style=flat-square" alt="Chrome & Edge" />
  <img src="https://img.shields.io/badge/Firefox-MV3-FF7139?style=flat-square" alt="Firefox" />
  <a href="https://github.com/TUNTIANHAMMA-2/linuxdo-shot/stargazers"><img src="https://img.shields.io/github/stars/TUNTIANHAMMA-2/linuxdo-shot?style=flat-square&color=0088cc" alt="GitHub Stars" /></a>
</p>

<p align="center">
  专为 <strong><a href="https://linux.do/">LINUX DO</a></strong> 打造的帖子截图导出插件 —— 像阅读原帖一样自然，导出干净、体面的纯白长图。
</p>

---

## 为什么做这个插件？

在社区遇到含金量极高的长文或神回复，想保存或分享给朋友时，系统自带截屏往往很别扭：

- **干扰太多**：左右侧边栏、顶栏、输入框全被截了进去，裁剪费时费力。
- **信息残缺**：普通滚动截屏经常把楼层截断，或者漏掉 **Boost 弹幕**、**表情回应**、**已解决卡片**、**引用外链** 和 **帖子统计**。
- **长帖失真**：网页一旦向下滚动，前面看过的楼层内容容易被回收变成空白；暗色模式下也不方便直接导出打印友好的白底图片。
- **隐私与水印顾虑**：截图前想一键匿名打码，或担心网页里藏着不可见的排版/零宽字符追踪水印。

**LINUX DO Shot** 只做一件事：**帮你把想留存的那几楼，原汁原味地变成一张干净的纯白图片。**

---

## 设计思路

<p align="center">
  <img src="assets/preview-card.svg" alt="工作流演示" width="100%" />
</p>

### 1. 克制、不打扰的页面融合
- **平时看帖零存在感**：不在每一楼底下塞满重复按钮，只在右侧时间轴底部与「回复」「通知」并排，放一个尺寸、边框、风格完全统一的相机图标。
- **需要时随时进出**：点一下相机图标进入选择模式，再次点击或按 `Esc` 随时退出。

### 2. 顺手的勾选体验
- **点空白处就能选楼**：进入选择模式后，点击楼层内文字和交互按钮之外的任意空白处（头像旁、时间旁、段落间隙）即可勾选或取消，同时完全不影响正常划词复制文字。
- **柔和的视觉反馈**：选中的楼层会以恰到好处的浅灰底色高亮并留出左侧呼吸感，没有花哨的边框和多余文字。
- **滚多远都不丢内容**：选中楼层的瞬间即完整留存该楼所有内容，你可以放心上下翻几十楼继续挑选问答合集。

### 3. 纯白原生质感与完整还原
- **对齐官方视觉**：采用纯白底色与原站一致的字重、行距和留白，顶栏搭配标志性的三色圆形 Logo（可随时勾选隐藏）。
- **社区特色元素全保留**：分类/标签图标、帖子表情回应、全量 **Boost 气泡**、**已解决**绿色卡片、引用外链、底部统计栏（浏览量/赞/链接/用户）一并忠实呈现。
- **灵活的导出选项**：支持 `560 / 680 / 800` 三种宽度、`1x / 2x / 3x` 清晰度、一键**匿名打码**（隐藏昵称与模糊头像），以及适合移动端分享的**长图自动分段导出**。

### 4. 隐私与纯净保障
- **全部本地处理**：所有图片合成均在浏览器本地完成，不经过任何第三方服务器。
- **主动清理隐形追踪**：自动过滤页面全局浮层水印，剥离文本中的零宽字符（保留正常复合 Emoji）与透明/零字号隐藏标签。

---

## 安装使用

### 方式一：直接下载安装包（推荐）

前往 **[Releases 页面](https://github.com/TUNTIANHAMMA-2/linuxdo-shot/releases)** 下载对应浏览器的压缩包并解压：

- **Chrome / Edge / Brave**（`linuxdo-shot-chrome-v1.0.0.zip`）
  1. 打开 `chrome://extensions`（Edge 为 `edge://extensions`）。
  2. 开启右上角 **开发者模式**。
  3. 点击 **加载已解压的扩展程序**，选择解压后的文件夹即可。

- **Firefox**（`linuxdo-shot-firefox-v1.0.0.zip`）
  1. 打开 `about:debugging#/runtime/this-firefox`。
  2. 点击 **临时载入附加组件**。
  3. 选择解压文件夹中的 `manifest.json` 即可。

### 方式二：从源码构建

```bash
git clone https://github.com/TUNTIANHAMMA-2/linuxdo-shot.git
cd linuxdo-shot
npm run build
```

构建完成后，分别在 `dist/chrome/` 与 `dist/firefox/` 生成对应浏览器的可加载目录。

---

## 快捷键

在预览导出窗口中支持：
- `Ctrl / Cmd + C`：复制高清 PNG 到剪贴板
- `Ctrl / Cmd + S`：下载 PNG 图片
- `Esc`：返回继续选楼 / 退出截图模式

---

## Star 趋势

<a href="https://www.star-history.com/#TUNTIANHAMMA-2/linuxdo-shot&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=TUNTIANHAMMA-2/linuxdo-shot&type=Date&theme=dark" />
    <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=TUNTIANHAMMA-2/linuxdo-shot&type=Date" />
    <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=TUNTIANHAMMA-2/linuxdo-shot&type=Date" />
  </picture>
</a>

---

## License

[MIT License](LICENSE) © 2026 TUNTIANHAMMA-2
