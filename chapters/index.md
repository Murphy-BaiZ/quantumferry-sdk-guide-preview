# QuantumFerry SDK 概览

QuantumFerry Python SDK 用于在本地脚本或 Jupyter Notebook 中连接量子计算平台，将量子线路提交到**真实量子芯片**或**云端模拟器**执行并取回结果。首次在本机使用请先完成[安装与认证](setup.html)。

## 1. 按手头代码选择入口 {#entry}

无需从头通读整本手册——根据你正在编写的量子程序格式，直接进入对应的起步章节：

| 你现在写什么代码 | 起步页 | 核心调用主线 |
| --- | --- | --- |
| **OpenQASM 2.0 / 3.0**<br>文本或文件 | [03 快速开始](quickstart.html) · [04 Core 完整示例](core-basics.html) | 用 `SchedulerClient` 连接平台，调用 `prepare_submission()` 查看报价，`confirm()` 确认执行，`download_job_result()` 读取结果。 |
| **Qiskit**<br>`QuantumCircuit` 或观测量 | [08 使用 Qiskit](qiskit.html) · [09 采样与期望值](qiskit-primitives.html) | 用 `QuantumSourceService` 选择设备。运行线路用 `Backend`，采样用 `Sampler`，算期望值用 `Estimator`；统一经 `prepare()` 看报价、`confirm()` 执行、`job.result()` 取结果。 |
| **PennyLane**<br>`QNode` | [11 使用 PennyLane](pennylane.html) · [12 测量与参数扫描](pennylane-measurements.html) · [13 配置与选位](pennylane-config.html) | 用 `qml.device()` 创建设备，`dev.prepare()` 查看报价，`confirm()` 提交，`job.result()` 读取测量结果。 |

## 2. 一次实验怎样完成 {#flow}

手册示例先展示报价。只有输入 `yes` 才会确认当前报价，直接回车会跳过。同一页有多份报价时，每份都要分别确认。

![准备阶段选择设备、查看报价，执行阶段确认提交、获取结果](experiment_flow.svg)

| 准备阶段 · 确认前核对什么（不扣费） | 执行阶段 · 等待超时怎么办（切勿重提） |
| --- | --- |
| 调用 `prepare` 只生成报价单，不会向设备派发任务。请核对**目标设备、采样次数、[结算钱包](submission.html#wallet)与金额**并保存打印出的**提交编号**；若需修改参数或更换设备，直接重新获取报价即可。 | 调用 `confirm()` 后任务进入云端排队或运行。若本地等待触发 `TimeoutError`，**原任务并未取消**——请用保存的提交编号[查询 Core 任务](results.html#resume)、[继续等待 Qiskit 任务](qiskit.html#recover)或[继续等待 PennyLane 任务](pennylane.html#recover)，不要重跑 `prepare + confirm`。 |

## 下一步

- [02 安装与认证](setup.html)　完成 Python `3.12` 环境安装与一次密钥配置。
- [03 快速开始](quickstart.html)　分四步跑通第一条 Bell 线路并读取计数或概率。
- [下载本页 Notebook（.ipynb）](sdk_user_guide_index.ipynb)
