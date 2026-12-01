# Qiskit 入门与示例

本页面向已经会写基础 Qiskit 线路、第一次使用 QuantumFerry 的读者，带你一步步在量子真机上走通第一条 2 比特 Bell 态实验：**安装检查 → 选择真机 → 构造线路 → 准备并查看报价 → 单独确认执行 → 读取测量计数 → 等待超时后恢复原任务**。

**读完这一页，你能够**：

- 装好 Qiskit 插件并看懂 QuantumFerry 中 Qiskit 任务的四步执行路线图。
- 分清 `Backend`、`Sampler` 与 `Estimator` 三个运行接口的差异。
- 在独立代码格中分别完成**查看报价（不扣费）**与**确认执行（正式提交）**，清楚知道哪一步会真正占用额度。
- 读取真机返回的测量计数，并在本地等待超时或收到提交回执时安全找回原任务，避免重复提交扣费。

**开始前**：建议先按 [连接与认证](connection.html) 将平台地址 `QUANTUM_SOURCE_API_URL` 与密钥文件路径 `QUANTUM_SOURCE_SDK_KEY` 配入系统环境变量。

## 1. 安装 Qiskit 插件

QuantumFerry 的 Qiskit 支持基于 **Python 3.12** 与 **`qiskit >= 2.0, < 3`**。若你已按 [安装 SDK](install.html) 装过 `[all,secure]`，直接跳到本节末尾运行 3 行 Python 验证即可；尚未安装请先前往 [安装 SDK](install.html) 下载 `.whl` 安装包，并在存放该文件的目录下创建虚拟环境安装 `[qiskit,secure]`：

**Windows（PowerShell）**：

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install "./quantum_source_sdk-0.4.16+20261116.pennylanealigned-py3-none-any.whl[qiskit,secure]"
.\.venv\Scripts\python.exe -m pip install ipykernel
```

**macOS / Linux**：

```bash
python3.12 -m venv .venv
./.venv/bin/python -m pip install "./quantum_source_sdk-0.4.16+20261116.pennylanealigned-py3-none-any.whl[qiskit,secure]"
./.venv/bin/python -m pip install ipykernel
```

在 IDE 或 Jupyter Notebook 中切换到该 `.venv` 内核，运行下面三行确认版本与插件就绪：

```python
import qiskit
import quantum_source_qiskit
from quantum_source_sdk import __version__

print("SDK version:", __version__)
print("Qiskit version:", qiskit.__version__)
```

## 2. Qiskit 执行任务路线图与三个接口

### 2.1 四步执行路线图

与本地模拟器不同，将 Qiskit 线路发往量子真机涉及平台排队与额度结算。推荐按下面**两阶段、四步骤**把“看报价”和“确认执行”分开运行：

![Qiskit 执行任务路线图](qiskit_flow.svg)

| 阶段与步骤 | 你调用的方法 | 返回什么对象 | 会产生费用吗？ |
| --- | --- | --- | --- |
| **01 连接并选设备** | `QuantumSourceService()` → `service.return_backend(...)` | `QuantumSourceBackend`（兼容 Qiskit `BackendV2`） | 不会 |
| **02 准备并看报价** | `prepared = backend.prepare(qc, shots=..., ...)` | `PreparedQuantumSourceJob`（含 `prepared.quote` 与准备号） | **不会**（未上机，可随时重改） |
| **03 单独确认执行** | `job = prepared.confirm()` | `QuantumSourceJob` / `QueuedQuantumSourceJob`（或回执 `PreparedSubmissionReceipt`） | **会**（进入平台提交流程并占用额度） |
| **04 等待并读结果** | `result = job.result(timeout=300)` → `result.get_counts()` | 标准 Qiskit `Result` 与测量计数字典 | 读取已有任务，不额外计费 |

### 2.2 三个 Qiskit 运行接口对比

QuantumFerry 的 Qiskit 插件同时提供 `Backend`、`Sampler` 和 `Estimator` 三种运行入口：

| 运行接口 | 获取方式 | 线路是否加 `measure` | 采样控制与上限 | 读取结果写法 |
| --- | --- | --- | --- | --- |
| **`Backend`**（本页主线） | `service.return_backend(...)` | **要加** `measure` | 传正整数 `shots`（不超过设备 `backend.max_shots` 上限） | `result.get_counts()` |
| **`Sampler`**（`SamplerV2`） | `service.create_sampler(backend=...)` | **要加**具名经典寄存器测量 | 传正整数 `shots`（不超过设备 `backend.max_shots` 上限） | `result[0].data.c.get_counts()` |
| **`Estimator`**（`EstimatorV2`） | `service.create_estimator(backend=...)` | **不加** `measure`（配 `SparsePauliOp`） | 传精度 `precision`（按 `ceil(1 / precision**2)` 换算每组 `shots`，受 `backend.max_shots` 限制） | `result[0].data.evs.item()` |

第一次上手不需要同时跑三套代码。**下面第 3 节 → 第 8 节只走一次 `Backend` 主线**，带你跑通第一条 Bell 线路；`Sampler` 与 `Estimator` 用法见 [Qiskit Primitives](qiskit-primitives.html)。

## 3. 连接服务并选择真机

连接 `QuantumSourceService` 后，先筛出当前账号可见的在线量子真机（`is_hardware` 为 `True`），选择一个支持逻辑线路的目标真机 `short_code` 获取 `backend`，并把 `auto_approve_quote` 设为 `False`：

```python
import os
from pprint import pprint

from qiskit import QuantumCircuit
from quantum_source_qiskit import PreparedSubmissionReceipt, QuantumSourceService

# Automatically reads QUANTUM_SOURCE_API_URL and QUANTUM_SOURCE_SDK_KEY from your environment
service = QuantumSourceService(currency="OPEN")
organization_id = os.getenv("QUANTUM_SOURCE_ORGANIZATION_ID") or None

hardware_devices = [
    item["short_code"] for item in service.backends(online=True)
    if item.get("is_hardware")
]
print("Online hardware backends:", hardware_devices)

backend_code = os.getenv("QUANTUM_SOURCE_BACKEND") or input("Hardware short_code: ").strip()
backend = service.return_backend(
    backend_code,
    config={"auto_approve_quote": False},
)
if not backend.is_hardware or not backend.capabilities.supports_execution_path("logical"):
    raise ValueError(f"{backend.name!r} is not a logical-capable hardware backend.")

print("Backend:", backend.name, "| Hardware:", backend.is_hardware, "| Max shots:", backend.max_shots)
```

单组织账号可将 `organization_id` 留 `None` 自动选用（多组织账号通过 `service.organizations()` 查看并填入）；设 `auto_approve_quote=False` 可防止误调用 `backend.run(...)` 时跳过看报价直接扣费。（未配置环境变量时的显式连接写法见 [连接与认证](connection.html)。）

## 4. 构造带测量的 Bell 线路

用 `QuantumCircuit(2, 2)` 构造 2 比特 Bell 态线路 `qc`，依次添加 `h(0)`、`cx(0, 1)` 并测量两个经典位：

```python
qc = QuantumCircuit(2, 2)
qc.h(0)
qc.cx(0, 1)
qc.measure([0, 1], [0, 1])

print(qc.draw("text"))
```

```text
     ┌───┐     ┌─┐   
q_0: ┤ H ├──■──┤M├───
     └───┘┌─┴─┐└╥┘┌─┐
q_1: ─────┤ X ├─╫─┤M├
          └───┘ ║ └╥┘
c: 2/═══════════╩══╩═
                0  1
```

## 5. 准备任务并查看报价（独立代码格 · 不扣费）

调用 `backend.prepare(qc, shots=128, ...)` 上传线路并生成报价单（本例取 `shots=128`；调整采样次数前可查看当前设备的最小与最大限制 `backend.limits` 与 `backend.max_shots`）。**这一步只生成报价，还没有创建设备执行任务**：

```python
prepared = backend.prepare(
    qc,
    shots=128,
    memory=False,
    name="first-qiskit-bell",
    organization_id=organization_id,
)

submission_ids = [item.preparation.id for item in prepared.submissions]
print("Submission IDs:", submission_ids)
pprint(prepared.quote.to_dict())
```

以 `origin:WK_C180` 真机实测报价输出为例：

```text
Submission IDs: ['prep_<submission_id>']
{'backends': ['origin:WK_C180'],
 'currency': 'OPEN',
 'expires_at_utc': '2026-11-12T02:50:58.137564Z',
 'task_count': 1,
 'total_amount': '6.324',
 'total_shots': 128}
```

确认前请保存好 `submission_ids`，并核对 `prepared.quote` 中的目标设备（`backends`）、总采样次数（`total_shots`）、预估额度与钱包类型（`total_amount` / `currency`）以及报价过期时间（`expires_at_utc`）。需要自定义芯片映射、优化或读数修正开关时，可在 `prepare(...)` 中传入 `configuration_data`（见下一章 [Qiskit 设备能力与编译配置](capabilities-qiskit.html)）。

## 6. 单独确认执行（独立代码格 · 正式提交）

> [!IMPORTANT]
> **计费与派发提醒**：选择真机时，调用 `prepared.confirm()` 起开始预留组织钱包额度，并交由平台安排向量子设备派发任务。请将“看报价”和“确认执行”保持在两个独立代码格中，核对无误后再运行本格。

```python
job = prepared.confirm()
print("Platform job IDs:", job.platform_job_ids or "Pending dispatch, keep submission_ids")
```

确认后请先按类型检查 `isinstance(job, PreparedSubmissionReceipt)`（`platform_job_ids` 仅用于记录当前已知的平台任务号）：

- **返回任务句柄**（`not isinstance(job, PreparedSubmissionReceipt)`）：已拿到可等待句柄（`QuantumSourceJob` 或 `QueuedQuantumSourceJob`），直接运行第 7 节调用 `job.result(timeout=300)`。
- **返回 `PreparedSubmissionReceipt` 回执**：批次派发尚未全部落定（回执对象没有 `.result()` 方法），**切勿重复提交**，先调原 `prepared.recover()` 恢复为任务句柄。

*(自动化脚本若无需人工看报价，设 `auto_approve_quote=True` 后调用 `backend.run(qc, shots=128)` 可一步合并准备与确认。)*

## 7. 等待完成并读取测量计数

调用 `job.result(timeout=300)` 等待终态并用 `result.get_counts()` 读取计数：

```python
if isinstance(job, PreparedSubmissionReceipt):
    job = prepared.recover()
    if isinstance(job, PreparedSubmissionReceipt):
        raise RuntimeError(f"Task is still dispatching; retry prepared.recover() shortly: {submission_ids}")

result = job.result(timeout=300)
counts = result.get_counts()

print("Platform job IDs:", job.platform_job_ids)
print("Counts:", counts)
print("Total shots:", sum(counts.values()))
```

以 `origin:WK_C180` 真机完成任务后的实测输出为例（`shots=128`，配置为 `{"mapping": True, "optimization": False, "amend_flag": 1, "use_cz_pattern": True}`）：

```text
Platform job IDs: ('<job_id>',)
Counts: {'00': 64, '01': 5, '10': 3, '11': 56}
Total shots: 128
```

## 8. 等待超时或返回回执后怎样接着查原任务

若真机排队时间超过设定的 `timeout=300` 秒，`job.result(timeout=300)` 会抛出如下 `TimeoutError` 示例：

```text
TimeoutError: Timed out waiting for the job result (wait limit: 300 seconds).
This call has stopped waiting, but the job has not been cancelled. A timeout does not mean the job failed.
Check this job again later; you do not need to submit it again.
Job ID: <job_id>
Last known status: Running
```

> [!WARNING]
> **等待超时后切勿重新提交**：`TimeoutError` 仅代表当前调用停止了本地等待，云端任务仍在排队或运行（`Running`），**既未失败也未取消**。切勿重跑 `backend.prepare(...)` 和 `prepared.confirm()`，否则会新建重复任务并再次扣费。

> [!IMPORTANT]
> **按你手头持有的对象恢复同一个原任务**：
> - **情况一（已经拿到 `job`，遇到等待超时）**：保留原 `job` 变量，稍后直接对**同一个 `job`** 再次调用 `job.status()` 或 `job.result(timeout=300)`。
> - **情况二（确认时返回了 `PreparedSubmissionReceipt`）**：对**原 `prepared`** 调用 `prepared.recover()`（只查询原提交记录，绝不重发新任务），拿到任务句柄后再调 `job.result(timeout=300)`。

### 情况一：已经拿到 `job` —— 继续读取同一个 `job`

```python
# Check live cloud status and resume waiting on the exact same job
print("Current status:", job.status())

result = job.result(timeout=300)
print("Counts:", result.get_counts())
```

若 Notebook 内核已关闭或重启、内存里的 `job` 变量已丢失，重新创建 `service` 后，传入之前保存的任务号（或把 `wait_for_job` 换成 `wait_for_submission(submission_id, timeout_seconds=300)`），注意它返回的是 Core 的 `JobRead` 记录，请接着调用 `service.scheduler.download_job_result(...)` 读取计数（更多查询方式见 [任务查询与分页](job-query.html)）：

```python
# Uncomment after a kernel restart to fetch an existing task by its saved ID:
# from quantum_source_qiskit import QuantumSourceService
# service = QuantumSourceService(currency="OPEN")
# job_record = service.scheduler.wait_for_job("<saved_job_id>", timeout_seconds=300)
# print("Recovered counts:", service.scheduler.download_job_result(job_record).get_counts())
```

### 情况二：确认返回 `PreparedSubmissionReceipt` —— 用 `prepared.recover()` 恢复

```python
# Read-only recovery of the original submission; never creates a duplicate job
recovered = prepared.recover()
print("Recovered object:", type(recovered).__name__, recovered.platform_job_ids)

if not isinstance(recovered, PreparedSubmissionReceipt):
    job = recovered
    result = job.result(timeout=300)
    print("Counts:", result.get_counts())
```

若 `recovered` 仍为 `PreparedSubmissionReceipt`，稍后再次运行上面这段即可。

- **排队期撤回（`job.cancel()`）**：确认提交后若发现参数填错，趁任务仍在平台待发队列（`queued`）阶段可调用 `job.cancel()`——服务端确认取消后返回 `True`（详情保存在 `job.cancellation_report`）并释放预留额度；若单条任务已被设备受理则抛出 `JobNotCancelableError`，多任务批次部分取消失败则抛出 `BatchCancellationError`（仍处于运行中的子任务继续沿原句柄查询即可）。

实验结束后关闭连接：

```python
service.close()
```

## 下一步

- 查设备支持的量子门、指定固定物理比特、配置本源真机的四项编译/修正开关：前往 [Qiskit 设备能力与编译配置](capabilities-qiskit.html)。
- 用 `Sampler` 批量采样多条线路，或用 `Estimator` 计算泡利哈密顿量期望值：前往 [Qiskit Primitives](qiskit-primitives.html)。
- 跨会话按任务号找回历史任务或排查报错：前往 [任务查询与分页](job-query.html) 与 [结果与常见问题](results.html)。

## 下载本页 Jupyter Notebook

收录本页完整分步代码与实测输出说明（所有代码格已清空历史输出，便于核对报价后再运行）。

[下载《Qiskit 入门与示例》Notebook（.ipynb）](sdk_user_guide_qiskit.ipynb)
