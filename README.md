# QuantumFerry SDK Core 手册审阅工作台

前 10 章 SDK Core 手册草稿的公开排版预览，基线日期为 2026-11-30。

**在线阅读：[打开手册审阅工作台](https://murphy-baiz.github.io/quantumferry-sdk-guide-preview/)**

**章节直达：[任务提交与报价](https://murphy-baiz.github.io/quantumferry-sdk-guide-preview/index.html?file=job-submission.md)**

## 阅读与试改

默认使用阅读视图，可通过顶部标签按顺序阅读 10 章。宽屏右侧提供小节目录；手机上可横向滑动章节标签。

选择「双栏编辑」即可修改 Markdown 并实时预览。修改按章节自动暂存在当前浏览器的 localStorage 中，不会修改 GitHub 仓库，也不会发送给其他人。需要交回修改时，请使用「下载 .md」或「复制全文」。清理浏览器数据会清除暂存；「恢复初始样稿」仅恢复当前章节。

本工作台用于审阅草稿。尚未完成的章节提供范围提示；SDK 安装包与内部发布资料不在公开仓库内。手册包含可提交任务的示例代码，网页本身只显示文本，不执行代码或连接量子平台。

## 章节

| 顺序 | 章节 | Markdown |
| --- | --- | --- |
| 01 | SDK 概览 | [index.md](chapters/index.md) |
| 02 | 安装 SDK | [install.md](chapters/install.md) |
| 03 | 连接与认证 | [connection.md](chapters/connection.md) |
| 04 | 快速开始 | [quickstart.md](chapters/quickstart.md) |
| 05 | Core 入门与示例 | [core.md](chapters/core.md) |
| 06 | 设备发现与选择 | [backend-discovery.md](chapters/backend-discovery.md) |
| 07 | Core 设备配置 | [capabilities-core.md](chapters/capabilities-core.md) |
| 08 | 任务提交与报价 | [job-submission.md](chapters/job-submission.md) |
| 09 | 任务查询与分页 | [job-query.md](chapters/job-query.md) |
| 10 | 底层提交协议 | [low-level.md](chapters/low-level.md) |

各章页面提供对应 Notebook 下载。代码单元格均无执行记录或输出；概览 Notebook 内嵌流程图。正文 Markdown 保留原始审阅样稿，网页渲染层适配了章节导航、安装资源提示和旧锚点。原始 Markdown 中的发布路径仍需在正式文档定稿时统一。

## 本地预览

本仓库是静态站点，无构建步骤、后端或 CDN 依赖。也可在仓库根目录运行 `python -m http.server 8080`，使用浏览器打开该服务。直接双击 HTML 文件可能因浏览器对本地文件的限制而无法加载章节。

GitHub Pages 使用 `main` 分支根目录；`.nojekyll` 保留所有静态资源。

## 第三方组件

Markdown 渲染使用 markdown-it，用户编辑内容经 DOMPurify 清理，标题锚点由 github-slugger 生成。对应发行文件与许可声明位于 `assets/vendor/`。三份手册样式与流程图作为站点静态资源随本仓库提供。
