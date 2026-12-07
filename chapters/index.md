# QuantumFerry SDK 概览

QuantumFerry 让你用同一套 Python 工具，把量子线路交给不同厂商的真机或云模拟器运行。先选择账号可用的设备，查看报价，再决定是否提交。

首次使用请先完成[安装与认证](setup.html)。

## 1. 按手头代码选择入口 {#entry}

| 你用什么 | 从哪开始 |
| --- | --- |
| OpenQASM 2 或 3 文本、文件 | [03 快速开始](quickstart.html) · [04 Core 完整示例](core-basics.html) |
| Qiskit | [08 使用 Qiskit](qiskit.html) · [09 采样与期望值](qiskit-primitives.html) |
| PennyLane | [11 使用 PennyLane](pennylane.html) · [12 测量与参数扫描](pennylane-measurements.html) |

## 2. 一次实验怎样完成 {#flow}

手册示例先展示报价。只有输入 `yes` 才会确认当前报价，直接回车会跳过。同一页有多份报价时，每份都要分别确认。

![准备阶段选择设备、查看报价，执行阶段确认提交、获取结果](experiment_flow.svg)

| 准备阶段 · 确认前核对什么（不扣费） | 执行阶段 · 等待超时怎么办（切勿重提） |
| --- | --- |
| 调用 `prepare` 只生成报价单，不会向设备派发任务。请核对**目标设备、采样次数、[结算钱包](submission.html#wallet)与金额**并保存打印出的**提交编号**；若需修改参数或更换设备，直接重新获取报价即可。 | 调用 `confirm()` 后任务进入云端排队或运行。若本地等待触发 `TimeoutError`，**原任务并未取消**——请用保存的提交编号[查询 Core 任务](results.html#resume)、[继续等待 Qiskit 任务](qiskit.html#recover)或[继续等待 PennyLane 任务](pennylane.html#recover)，不要重跑 `prepare + confirm`。 |

## 下一步

- [02 安装与认证](setup.html)　完成 Python `3.12` 环境安装与一次密钥配置。
- [03 快速开始](quickstart.html)　分四步跑通第一条 Bell 线路并读取计数或概率。
- [15 API 速查参考](api-reference.html)　按 Core、Qiskit、PennyLane 快速检索常用类、方法与默认参数。
- [下载本页 Notebook（.ipynb）](sdk_user_guide_index.ipynb)
