# 选择入口并开始使用 SDK

通过 Python 把你的量子线路提交到 QuantumFerry 平台，在量子真机或模拟器上运行并取回测量数据。这一页帮你按正在使用的语言或框架选定入口，快速看懂完成一次实验的全过程。

**读完这一页，你能够**：

- 按你使用的语言或框架（OpenQASM 2.0 / 3.0、Qiskit、PennyLane）进入第一个实验。
- 了解我们的 SDK 能帮你完成哪些工作。
- 看懂一次完整实验从准备报价、确认提交到等待并下载结果的每一步。

**开始前**：第一次在本机使用时，先依次完成 [安装 SDK](install.html) 和 [连接与认证](connection.html)，再进入下方对应的第一个实验。

## 1. 按你手中的代码选入口

看你现在用什么写量子线路，直接走对应那一行即可，不需要同时学三套接口。

| 你使用的语言或框架 | 对应的 SDK 入口 | 第一个实验去哪里 |
| --- | --- | --- |
| **OpenQASM 2.0 / 3.0** | Core SDK | [快速开始](quickstart.html) |
| **Qiskit** | Qiskit 插件 | [Qiskit 入门与示例](qiskit.html) |
| **PennyLane** | PennyLane 插件 | [PennyLane 入门与示例](pennylane.html) |

Qiskit 插件和 PennyLane 插件底层都基于 Core SDK 与平台通信。日常做实验只看你所选框架的章节就够了；需要按编号找回历史任务或查看平台原始输出时，再翻阅 Core 的查询与结果章节。

## 2. SDK 能帮你做什么

我们的 SDK 可以完成：

1. **连接平台并自动续期认证**：配置好平台密钥后，SDK 会自动使用凭据完成认证，并在后续请求发现访问令牌快到期时按需刷新，不需要你手动反复登录。
2. **查看有哪些量子真机和模拟器可用**：你可以用代码列出平台上当前在线的真机与模拟器，查看量子比特数、平台提供的未结束任务数，以及设备支持的量子门等能力详情，挑出适合你实验的机器。
3. **先拿报价单，确认后再提交执行**：上传量子线路后，平台会先返回一份报价单（写明机器、采样次数和所需额度），这时还不会真正上机扣费；等你核对无误确认提交后，才进入平台提交流程。
4. **随时查进度并下载测量结果**：确认提交后哪怕关掉代码窗口或本地等待超时，任务依然会在平台上继续排队和运行；你随时能凭原编号查询进度、等待完成，再把测量结果（如各比特串出现的测量计数或概率分布，以设备与框架实际返回的通道为准）下载回 Python。

## 3. 一次完整实验的流程

整个过程分为**准备报价**和**确认执行**两个阶段——拿到报价单（`prepare`）之前不会上真机扣费，确认提交（`confirm`）之后才进入平台排队与执行流程：

![一次完整实验的流程](experiment_flow.png)

四步主流程：**01 连接并选机器 → 02 上传拿报价单 → 03 确认提交任务 → 04 等待完成并下载结果**（详见 [结果与常见问题](results.html)）。

全流程只需保存好两个编号：拿到报价单后先保存准备编号 **`prepared.preparation.id`**（确认提交后，回执中的 `submission_id` 与它相同，用来跟踪同一次提交与排队进度）；等上游设备正式接收任务后，还会提供任务号 **`job_id`**（对应 `job.id`），用来查运行状态和下载结果。第一次上手建议按 `01 → 04` 分步执行，每一步返回了什么都能看清。

## 4. 认识五个常用对象

阅读后续代码示例时，你会遇到下面五个核心名字：

| 代码里的名字 | 它是干什么的 | 你什么时候会用到它 |
| --- | --- | --- |
| `SchedulerClient` | Core 任务客户端 | 提交 OpenQASM 线路，或凭编号查询提交、等待任务、下载结果时。 |
| `ManagementClient` / `scheduler.management` | 目录查询客户端 | 查看平台上有哪些设备、厂商和所属团队（组织）时。 |
| `QuantumSourceService` | Qiskit 服务入口 | 在 Qiskit 里查找平台设备并获取 `backend` 时。 |
| `quantum_source.device` | PennyLane 设备入口 | 在 PennyLane 里创建平台设备来运行 `QNode` 时。 |
| `prepared` | 准备好的待执行单 | 查看报价 `prepared.quote`、确认提交 `prepared.confirm()`；确认后也可查询原提交回执。 |

## 5. 按你现在要做的事查章节

跑通第一次实验后，遇到具体需求可以直接跳到对应章节：

| 你现在要做什么 | 去看哪一页 |
| --- | --- |
| 用 Core 提交 `.qasm` 文件、设置超时或批量提交多条任务 | [Core 入门与示例](core.html) → [任务提交与报价](job-submission.html) |
| 筛选在线设备、查量子比特连接拓扑、设置编译或读数修正开关 | [设备发现与选择](backend-discovery.html) → [Core 设备配置](capabilities-core.html)（插件见 [Qiskit](capabilities-qiskit.html) / [PennyLane](capabilities-pennylane.html)） |
| 自己指定芯片上的物理比特编号 | [Core 设备配置](capabilities-core.html) 或 [编译与物理布局](compilation.html) |
| 用 Qiskit `Sampler` / `Estimator` 采样或算期望值 | [Qiskit 入门与示例](qiskit.html) → [Sampler 与 Estimator](qiskit-primitives.html) |
| 用 PennyLane 算概率、期望值或参数梯度 | [PennyLane 入门与示例](pennylane.html) → [测量、shots 与梯度](pennylane-measurements.html) |
| 等待超时找回原任务、排查报错、读取计数或修正分布 | [任务查询与分页](job-query.html) → [结果与常见问题](results.html) |
| 下载配套 Notebook、查函数参数签名与已验证版本 | [Notebook 下载](testing.html) · [API 参考](api.html) · [版本与验证范围](versions.html) |

## 下一步

- 还没有安装 Python 3.12 环境与 SDK：前往 [第 1 步 · 安装 SDK](install.html)。
- 已经装好 SDK，准备连接平台：前往 [第 2 步 · 连接与认证](connection.html)。
- 已经配好连接凭据：按第 1 节表格进入 [快速开始](quickstart.html)、[Qiskit 入门与示例](qiskit.html) 或 [PennyLane 入门与示例](pennylane.html)。
