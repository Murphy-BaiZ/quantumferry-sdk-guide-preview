# 快速开始：运行第一个 Bell 实验

本页使用 Core SDK 提交一段 2 量子比特的 OpenQASM 2.0 Bell 线路，带你完整走通一次实验：**查看在线设备 → 准备报价单 → 确认提交并保存追踪编号 → 等待运行完成并下载测量计数**。

**读完这一页，你能够**：

- 创建客户端并选择一台在线设备（`short_code`）。
- 拿到报价单并保存好准备编号（`submission_id`），核对金额后再确认提交。
- 在确认后查看提交回执、等待任务完成，并核验读回的测量计数总和等于设定的 `shots` 数。
- 了解本地等待超时后的恢复方法，避免重复提交扣费。

**开始前**：已完成 [第 1 步 · 安装 SDK](install.html) 和 [第 2 步 · 连接与认证](connection.html)（若你直接用 Qiskit 或 PennyLane 写线路，可直接前往 [Qiskit 入门与示例](qiskit.html) 或 [PennyLane 入门与示例](pennylane.html)）。

## 1. 连接平台并列出设备

按《连接与认证》配好系统环境变量后，创建 `SchedulerClient` 并列出可用设备（若仍在同一会话沿用上一页已创建的 `scheduler`，保留导入语句、跳过 `scheduler = ...` 一行即可）：

```python
from quantum_source_sdk import SchedulerClient, JobSubmissionConfig, ResultKind

# Uses QUANTUM_SOURCE_API_URL and QUANTUM_SOURCE_SDK_KEY from your environment
scheduler = SchedulerClient()

page = scheduler.management.list_backend_classes(limit=100)
for item in page.backend_classes:
    print(item.short_code, item.name, item.status)
```

从输出的设备列表中记下目标在线设备的 `short_code`。客户端默认使用组织账户的 `OPEN` 钱包；需要使用 `FULL` 钱包时，将创建行改为 `SchedulerClient(currency="FULL")`。

## 2. 选择设备和组织

查询当前账号可用的组织，并按提示填入目标设备的 `short_code` 与组织 ID（本页 Bell 线路末尾带 `measure`，适用于量子真机、全振幅模拟机 `origin:full_amplitude` 及含噪模拟；部分振幅与单振幅模拟要求不含 `measure`，见 [Core 设备配置](capabilities-core.html)）：

```python
org_page = scheduler.management.list_user_organizations(limit=100)
for org in org_page.organizations:
    print(org.id, org.name)

backend_id = input("Backend short_code: ").strip()
organization_id = input("Organization ID (optional if only one): ").strip() or None
```

## 3. 编写 Bell 程序与任务配置

下面定义一段 2 比特 Bell 态 OpenQASM 2.0 程序，并在 `JobSubmissionConfig` 中设置采样次数 `shots`（本例设为 `128`）：

```python
qasm = b'''OPENQASM 2.0;
include "qelib1.inc";
qreg q[2];
creg c[2];
h q[0];
cx q[0],q[1];
measure q -> c;
'''

config = JobSubmissionConfig(
    backend_class_id=backend_id,
    organization_id=organization_id,
    name="first-bell",
    shots=128,
    input_format="openqasm2",
    configuration_data={"circuit_representation": "logical"},
)
```

- `file_content` 要求传入 `bytes` 字节串：直接像上面一样加 `b` 前缀，或对已有的普通字符串调用 `text.encode("utf-8")`（直接上传本地 `.qasm` 文件时改传 `file_path="my_circuit.qasm"`，见 [Core 入门与示例](core.html)）。
- `"circuit_representation": "logical"` 表示使用逻辑比特编号，由平台与上游编译器自动映射物理比特（手动指定物理比特见 [Core 设备配置](capabilities-core.html)）。

## 4. 准备并查看报价（不扣费）

调用 `prepare_submission` 上传线路并请求平台报价。**这一步不会向设备发送任务，也不会实扣额度**：

```python
prepared = scheduler.prepare_submission(config, file_content=qasm)
submission_id = prepared.preparation.id
print(submission_id)
print(prepared.quote)
```

- `submission_id`（即准备编号 `prepared.preparation.id`）用于全程追踪这一次提交，请保留该变量。
- `prepared.quote` 展示本次实验的目标设备、任务数、总 `shots`、所需金额、币种（`OPEN` / `FULL`）和报价有效期。
- 若在此阶段或后续确认阶段遇到权限、余额或线路校验等报错，任务尚未发往设备，可前往 [结果与常见问题](results.html) 对照报错与状态码总览表排查。

## 5. 确认本次实验

核对报价无误后，运行下面的代码确认提交（真机任务从确认提交起占用资源与额度）。`wait=False` 让调用在进入平台提交流程后立即返回，便于先查看回执状态：

```python
submission = prepared.confirm(wait=False)

# Inspect the current submission receipt via submission_id
receipt = scheduler.get_submission(submission_id)
print(receipt.submission_status, receipt.job_id)
```

此时你会看到以下两种正常状态之一：

- `receipt.submission_status` 为 `"queued"` 或 `"submitting"`，且 `receipt.job_id` 为 `None`：平台已接受确认并正在排队发往上游设备，尚未分配最终 `job_id`。
- `receipt.submission_status` 为 `"submitted"`，且 `receipt.job_id` 已有值：上游设备已正式受理该任务。

## 6. 等待结果并读取数据

凭保存的 `submission_id` 等待任务完成，再调用 `download_job_result` 下载并按返回通道类型读取结果：

```python
job = scheduler.wait_for_submission(submission_id, timeout_seconds=300)
result = scheduler.download_job_result(job)
print("result_kind:", result.result_kind)

if result.result_kind == ResultKind.COUNTS:
    counts = result.get_counts()
    print("Counts:", counts)
elif result.result_kind == ResultKind.PROBABILITIES:
    print("Probabilities:", result.primary_value)
else:
    print("Primary value:", result.primary_value)
```

- **量子真机（`ResultKind.COUNTS`）**：`counts` 字典的键是测量到的经典位串（如 `'00'`、`'11'` 等），值是该位串出现的整数次数，所有位串次数之和严格等于本次设定的 `shots` 数。
- **全振幅与含噪模拟器（`ResultKind.PROBABILITIES`）**：如 `origin:full_amplitude`（包括默认全振幅模式与配置了 `"task_type": "noise"` 的含噪模式）均返回 `0~1` 之间的概率字典，无整数计数通道，统一通过 `result.primary_value` 读取（不能单凭请求中传了 `shots` 就调用 `get_counts()`，详见 [Core 设备配置](capabilities-core.html)）。

## 7. 等待超时或中断后如何继续读取

如果排队时间较长，`wait_for_submission` 超过 `timeout_seconds` 会抛出 `TimeoutError`。请注意：

- **原任务不会被取消**：只是本地停止了等待，任务仍在平台后台继续排队或执行。
- **不要重新提交**：**切勿重新运行 `prepare_submission` 和 `confirm`**（否则会新建一条重复任务并再次计费）。稍后直接再次运行第 6 步代码，即可凭同一个 `submission_id` 继续等待并读取原任务结果（详见 [任务查询与分页](job-query.html)）。

## 下一步

- 想提交本地 `.qasm` 文件、使用 `submit_job` 自动提交或批量提交多条任务：前往 [Core 入门与示例](core.html)。
- 想了解每个提交参数与线路校验规则：前往 [任务提交与报价](job-submission.html)。
- 想筛选设备拓扑、开启读数修正或指定物理比特：前往 [设备发现与选择](backend-discovery.html) 与 [Core 设备配置](capabilities-core.html)。
- 遇到报错需要对照 HTTP 状态码与异常总览表：前往 [结果与常见问题](results.html)。

## 下载本页 Jupyter Notebook

收录本页完整分步代码与说明，便于在 Jupyter Notebook 中运行学习。

[下载《快速开始》Notebook（.ipynb）](sdk_user_guide_quickstart.ipynb)
