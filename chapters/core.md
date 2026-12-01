# Core 入门与示例

使用 Core SDK 直接向平台提交 OpenQASM 2.0 / 3.0 量子线路，完成设备连接、报价核对、任务执行、状态查询与结果读取。

**读完这一页，你能够**：

- 了解 Core SDK 提供的核心对象，顺着 5 个步骤跑通一条完整的 OpenQASM 实验。
- 看懂报价单里的每一项信息，以及返回结果里整数计数、理论概率、误差修正权重各自代表的物理含义。
- 在跑通单条主线后，按需使用本地 `.qasm` 文件上传、脚本自动提交或批量多任务提交。

**开始前**：已完成 [安装 SDK](install.html) 和 [连接与认证](connection.html)。

## Core SDK 提供什么与如何开始

如果你手里已经是 OpenQASM 2.0 或 3.0 格式的量子线路（不需要依赖 Qiskit 或 PennyLane），就可以直接使用 Core SDK 与平台交互。本页代码会依次用到以下 5 个核心对象：

| 核心对象 | 它负责做什么 | 本页代码中的变量名 |
| --- | --- | --- |
| `SchedulerClient` | 连接平台，负责上传线路、准备报价、确认提交、查进度与下载结果。 | `scheduler` |
| `scheduler.management` | 读取平台上有哪些设备、所属厂商以及当前账号所在的组织。 | `scheduler.management` |
| `JobSubmissionConfig` | 填写一次任务的运行设置（发给哪台机器、跑多少次 `shots`、设备选项等）。 | `config` |
| `PreparedSubmission` | 保存已上传的线路和平台算出的报价单，供你核对无误后再确认执行。 | `prepared` |
| `UnifiedResult` | 保存下载回来的实验结果，供你按数据类型读取计数、概率或修正分布。 | `result` |

**如何开始一次完整实验**：
下面 **第 1 步 → 第 5 步** 按顺序组成一条完整实验：**建立客户端 → 定义 Bell 线路与配置 → 获取并核对报价单 → 确认提交执行 → 等待并读取结果**。第一次使用时顺着这 5 步往下运行即可；本地文件上传、自动提交与批量任务放在第 6 节按需查阅。

## 1. 建立客户端并指定设备与组织

创建 `SchedulerClient` 连接平台，并确定本次实验要使用的设备标识（`backend_id`）和组织 ID（`organization_id`）：

```python
import os
from quantum_source_sdk import SchedulerClient, JobSubmissionConfig, ResultKind

# Uses QUANTUM_SOURCE_API_URL and SDK key credentials from your environment
scheduler = SchedulerClient(
    currency="OPEN",  # Switch to "FULL" before preparing if using the FULL wallet
)

backend_id = os.getenv("QUANTUM_SOURCE_BACKEND") or input("Backend short_code: ").strip()
organization_id = (
    os.getenv("QUANTUM_SOURCE_ORGANIZATION_ID")
    or input("Organization ID (optional if only one): ").strip()
    or None
)
```

上面这段代码里各项的含义：

| 代码或变量 | 作用说明 |
| --- | --- |
| `SchedulerClient(currency="OPEN")` | 自动读取环境中配好的平台地址和密钥建立连接，默认选用 `OPEN` 钱包；需要使用 `FULL` 钱包时，在准备任务前改为 `currency="FULL"`（`scheduler.currency` 为只读属性）。 |
| `backend_id` | 目标真机或模拟器的 `short_code`（主线 Bell 示例带 `measure`，适用于真机、`origin:full_amplitude` 及含噪模拟；部分/单振幅模拟见 [Core 设备配置](capabilities-core.html)；还未选机器可查 [设备发现与选择](backend-discovery.html)）。 |
| `organization_id` | 本次任务归属的组织 ID，费用从**该组织账户**对应的 `OPEN` 或 `FULL` 钱包中扣除；账号只属于 1 个组织时留空（`None`）会自动选用。 |

## 2. 定义 Bell 线路与任务配置

下面编写一段标准的 **2 量子比特 Bell 态 OpenQASM 2.0 线路**（先对 `q[0]` 施加 `H` 门产生叠加态，再用 `CX` 门将 `q[0]` 与 `q[1]` 纠缠，最后将两个量子比特测量到经典寄存器 `c`），并用 `JobSubmissionConfig` 配置运行参数：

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
    name="bell-core",
    shots=128,
    input_format="openqasm2",
    configuration_data={"circuit_representation": "logical"},
)
```

这段代码里每个参数的含义：

| 代码或配置字段 | 本例取值 | 含义说明 |
| --- | --- | --- |
| `qasm = b'''...'''` | 带 `b` 前缀的字节串 | 上传内容 `file_content` 要求是 `bytes` 类型；如果你手里已有普通字符串变量 `text`，传入 `text.encode("utf-8")` 即可。 |
| `backend_class_id` | `backend_id` | 指定接收这条线路的目标设备 `short_code` 或设备 ID。 |
| `organization_id` | `organization_id` | 指定本次任务记在哪个组织名下（单组织可为 `None`）。 |
| `name` | `"bell-core"` | 给这条任务起一个显示名称，方便之后在网页任务列表里查找。 |
| `shots` | `128` | 这条线路重复运行并采样测量的次数。 |
| `input_format` | `"openqasm2"` | 对应线路文件头的语法版本（`OPENQASM 2.0` 填 `"openqasm2"`，`OPENQASM 3.0` 填 `"openqasm3"`）。 |
| `configuration_data` | `{"circuit_representation": "logical"}` | 声明线路里写的是逻辑比特编号（`0`、`1`），由平台和厂商自动映射到芯片上的可用物理比特。本源真机的映射、优化、读数修正等附加选项也写在这个字典里（见 [Core 设备配置](capabilities-core.html)）。 |

`JobSubmissionConfig` 的完整可选字段参考见下一章 [任务提交与报价](job-submission.html)。

## 3. 准备线路并看懂报价单

把配置 `config` 和线路 `qasm` 交给 `prepare_submission` 获取待执行对象 `prepared`。**这一步只上传线路和计算报价，还没有创建设备执行任务**：

```python
prepared = scheduler.prepare_submission(config, file_content=qasm)
submission_id = prepared.preparation.id
print(submission_id)
prepared.quote
```

- **`submission_id`**：本次准备记录的唯一编号，后续查提交进度、等结果或断线恢复都靠它，请先保存好。
- **`prepared.quote`**：在 Notebook 中直接输出（或调用 `prepared.quote.to_dict()`）会展示 `QuoteSummary` 报价单对象，里面包含下面 6 项内容供你确认前核对：

| `prepared.quote` 中的字段 | 示例样式 | 代表什么意思 |
| --- | --- | --- |
| `backends` | `('origin:WK_C180_2',)` | 本次任务将发往的目标设备标识。 |
| `task_count` | `1` | 本份报价包含的执行任务条数（单条为 `1`，批量准备时为总条数）。 |
| `total_shots` | `128` | 本份报价汇总的总采样次数。 |
| `total_amount` | `Decimal('6.324')` | 本次执行所需的精确费用额度（平台已识别的模拟器报价为 `0`，真机按平台计价规则返回）。 |
| `currency` | `'OPEN'` | 本次将从所属组织账户扣除的钱包类型（`'OPEN'` 或 `'FULL'`）。 |
| `expires_at_utc` | `'2026-11-30T12:00:00Z'` | 报价单的有效截止时间（UTC）；若超过该时间未确认，重新调用 `prepare_submission` 拿一份新报价即可。 |

## 4. 确认执行

核对 `prepared.quote` 的设备与金额无误后，运行下面的代码正式提交任务（**选择真机时，从这一步开始占用设备资源与组织额度**）：

```python
submission = prepared.confirm(wait=False)
```

这里 `confirm` 有两种常用调法，按你的习惯二选一：

- **`submission = prepared.confirm(wait=False)`（本例写法，提交后立即返回）**：不阻塞当前代码窗口，平台接收后立刻返回排队句柄（`QueuedSubmission`）、提交回执（`SubmissionReceipt`）或任务记录（`JobRead`），接着在第 5 步用 `submission_id` 等待结果。
- **`job = prepared.confirm()`（默认 `wait=True`，直接等到跑完）**：一行代码阻塞等待，直到实验执行完毕后直接返回 `JobRead` 任务对象，随后直接调 `scheduler.download_job_result(job)` 即可。

## 5. 等待完成并读懂返回结果

凭第 3 步保存的 `submission_id` 等待任务完成，再调用 `download_job_result(job)` 把结果下载回本地：

```python
job = scheduler.wait_for_submission(submission_id, timeout_seconds=300)
result = scheduler.download_job_result(job)

if result.result_kind == ResultKind.COUNTS:
    counts = result.get_counts()
    print("Counts:", counts)
elif result.result_kind == ResultKind.PROBABILITIES:
    print("Probabilities:", result.primary_value)
else:
    print("Result kind:", result.result_kind, "| Value:", result.primary_value)
```

- `wait_for_submission`：持续等待该 `submission_id` 完成排队和运行（`timeout_seconds=300` 表示本次在本地最多等 300 秒），完成后返回 `JobRead` 任务对象 `job`。
- `download_job_result(job)`：下载并解析这份任务的实验数据，返回 `UnifiedResult` 对象 `result`。

### 如何读懂 `result` 里的不同数据并选对方法

不同类型的设备跑完实验后，产出的原始数据本质不同——**量子真机给出的是“每个比特串实际测到了几次”，本源全振幅与含噪模拟器给出的是“每个比特串在 0~1 之间的概率”，而开启了读数误差修正的本源真机还会额外附带一份“数学去噪后的小数权重”**。

SDK 严格保留这些数据的真实物理含义（不会偷偷把小数概率抽样成假整数，也不会把去噪算出的负数抹成 0），请按下表对照调用：

| 调用的方法或属性 | 返回什么数据 | 什么时候用它 |
| --- | --- | --- |
| `result.get_counts()` | 各测量位串实际出现的**整数次数**字典（如 `{'00': 65, '11': 63}`，总和等于 `shots`）。 | 运行返回 `ResultKind.COUNTS` 的**量子真机**（或原生返回整数计数的后端），需要统计各结果出现次数时。 |
| `result.primary_value`<br>（配合 `result.result_kind`） | 当前任务的主结果（如 **0~1 概率**字典 `{'00': 0.5, '11': 0.5}`）。 | 运行 `origin:full_amplitude`（含默认全振幅与含噪模拟，`ResultKind.PROBABILITIES`）时读取（此类结果无计数通道，调 `get_counts()` 会报 `ResultChannelUnavailableError`）。 |
| `result.get_corrected_distribution()` | 本源真机读数去噪后的**小数权重**字典（个别项可能为微小负数，总和不一定严格等于 `1`）。 | **仅限本源真机且提交时开启了读数修正（`amend_flag=1` 或 `3`）**；未开启修正（`amend_flag=0`）时调用会报错。 |
| `result.get_provider_distribution()` | 厂商额外附带的**原始分布权重**字典。 | 厂商返回了附加分布数据、但未开启修正（如 `amend_flag=0`）也想查看该分布时。 |

如果调用了当前任务没有的数据方法，SDK 会抛出 `ResultChannelUnavailableError`（这只代表当前任务没有所请求的数据通道，其他实际存在的通道仍可读取；只有返回了整数计数的任务才能调用 `get_counts()`，全振幅默认概率结果请读取 `primary_value`，详见 [结果与常见问题](results.html)）。

## 6. 更多提交方式（按你的场景选用）

跑通上面的单条主线后，如果你遇到下面三种常见场景，只需把提交那一步换成对应写法即可：

| 你的实际场景 | 改用什么写法 | 与前面第 2–4 步的区别 |
| --- | --- | --- |
| 线路已经存成了本地 `.qasm` 文件 | `prepare_submission(file_config, file_path="...")` | 用文件路径 `file_path` 代替字节串 `file_content`，其余看报价与确认步骤完全一样。 |
| 写自动化脚本，不想每次停下来看报价 | `submit_job(automatic_config, file_content=...)` | 自动完成“准备报价 → 批准执行 → 等待跑完”，一步返回完成的 `JobRead`。 |
| 有多条独立线路想打包一起看总价、一起跑 | `prepare_submissions(configs, file_contents=[...])` | 先拿整批汇总报价 `batch.quote`，再统一确认并按顺序收回全部结果。 |

### 6.1 直接提交本地 `.qasm` 文件（`file_path`）

把 `.qasm` 文件放在当前目录或填写完整路径，用关键字参数 `file_path` 上传（OpenQASM 3 文件记得把 `input_format` 设为 `"openqasm3"`）：

```python
file_config = JobSubmissionConfig(
    backend_class_id=backend_id,
    organization_id=organization_id,
    name="my-qasm-experiment",
    shots=128,
    input_format="openqasm2",
)

# Uncomment and replace with your own .qasm file path:
# file_prepared = scheduler.prepare_submission(
#     file_config,
#     file_path="my_circuit.qasm",
# )
# print(file_prepared.quote)
```

拿到 `file_prepared` 后，同样调用 `file_prepared.confirm()` 确认执行，再用 `scheduler.download_job_result(...)` 读取结果。

### 6.2 脚本一步自动批准并等待（`submit_job`）

当程序明确决定直接执行任务、无需人工审阅报价时，调用 `submit_job`（**注意：一旦取消注释运行，会直接批准报价并提交任务**）：

```python
automatic_config = JobSubmissionConfig(
    backend_class_id=backend_id,
    organization_id=organization_id,
    name="bell-core-automatic",
    shots=128,
    input_format="openqasm2",
    auto_approve_quote=True,
    job_timeout_seconds=300,
    verbose=True,
)

# Uncomment to automatically approve the quote and run a new job:
# finished = scheduler.submit_job(automatic_config, file_content=qasm)
# value = scheduler.download_job_result(finished).primary_value
```

这里新增的三个配置项含义：

- `auto_approve_quote=True`：允许 `submit_job` 自动接受平台返回的报价并直接执行（若设为 `False`，则会停在报价阶段抛出 `QuoteApprovalRequired`）。
- `job_timeout_seconds=300`：设置本次任务默认等待结果的超时秒数（默认值为 `86400.0` 秒）。
- `verbose=True`：报价准备就绪时在终端输出一条 `job_prepared` JSON 摘要，方便在脚本日志里核对准备号、设备、`shots` 和金额。

### 6.3 一次打包准备与提交多条线路（`prepare_submissions`）

把多个 `JobSubmissionConfig` 放进 `configs` 列表，把对应的 `bytes` 线路按相同顺序放进 `file_contents` 列表，调用 `prepare_submissions` 获取整批对象 `batch`（`PreparedBatch`）：

```python
configs = [
    JobSubmissionConfig(
        backend_class_id=backend_id,
        organization_id=organization_id,
        name=name,
        shots=128,
        input_format="openqasm2",
    )
    for name in ("bell-a", "bell-b")
]

batch = scheduler.prepare_submissions(
    configs,
    file_contents=[qasm, qasm],
)
batch.quote
```

`batch.quote` 会汇总整批任务的总条数（本例 `2` 条）、总采样次数（`256` 次）和总金额。核对无误后调用 `batch.confirm` 提交，并用 `batch.recover` 按批次顺序取回每条任务（**确认执行会按批次提交多条任务**）：

```python
submissions = batch.confirm(wait=False)
jobs = batch.recover(wait=True, timeout=300)
values = [scheduler.download_job_result(item).primary_value for item in jobs]
print(values)
```

- `batch.recover(wait=True, timeout=300)`：等待整批里已提交的任务全部跑完，按原先 `configs` 的顺序返回 `JobRead` 元组。
- **部分成功的安全边界**：如果整批确认中途因余额不足或组织并发名额满而中断，前面已经提交成功的任务仍会正常在平台运行。此时可用 `batch.job_ids` 查看已建立的任务号，用 `batch.unsubmitted_preparation_ids` 查看尚未发出的准备号；`batch.recover()` **只负责查询已尝试提交的任务，不会暗中重复发送剩余未提交项**。

## 7. 查询进度、超时恢复、取消与关闭连接

### 7.1 显示轮询进度与超时后查回原任务

如果你手里已经拿到了 `job.id`，想在等待时每隔几秒刷新并打印状态变化，可以使用 `wait_for_job`：

```python
task = scheduler.wait_for_job(
    job.id,
    timeout=300,
    interval=2,
    verbose=True,
)
print(task.status)
```

| 参数 | 省略时的默认值 | 作用说明 |
| --- | --- | --- |
| `timeout`（或 `timeout_seconds`） | `scheduler.wait_timeout_seconds`（默认 `1800` 秒） | 本次在本地等待任务结束的最长秒数；超时不会取消远端任务。 |
| `interval` | `scheduler.poll_interval_seconds`（默认 `2` 秒） | 两次向平台查询状态之间的间隔秒数。 |
| `verbose` | `False` | 设为 `True` 时，每当任务状态发生变化就在终端打印一行简短英文状态。 |

如果等待超时或中途重启了 Notebook，**不要重新运行 `prepare_submission` + `confirm`**。用之前保存的 `submission_id` 即可随时查看最新进度：

```python
receipt = scheduler.get_submission(submission_id)
print(receipt.submission_status, receipt.job_id)

if receipt.job_id is not None:
    task = scheduler.get_job(receipt.job_id)
    print(task.id, task.status)
```

- `receipt.submission_status` 为 `"queued"`（排队待发）或 `"submitting"`（发送中）时，任务还在平台队列里；变为 `"submitted"` 后，`receipt.job_id` 就会给出上游计算任务编号，也可继续调用 `scheduler.wait_for_submission(submission_id, timeout_seconds=300)` 等到完成。

### 7.2 取消排队任务与组织并发配额

- **取消任务（`scheduler.cancel_job(submission_id)`）**：仅当任务仍在平台队列等待发送（尚未被领取派发给设备）时可以取消，成功后返回 `None` 并释放预留额度。一旦任务已开始发往设备或正在运行，调用取消会抛出 `JobNotCancelableError`，此时等它跑完读取结果即可（若任务最终执行失败 `Failed`，系统会按原支付钱包自动退回有效额度）。
- **组织并发配额**：平台按组织账户限制同时处于“未结束”状态的任务数量（部署默认上限为 `10`，具体上限以平台配置及报错返回为准），组织内所有成员与密钥共享这一配额。已有任务完成、失败或取消后会自动腾出名额。
- 常见异常与 HTTP 状态码的完整对照表见 [结果与常见问题](results.html)。

### 7.3 完成后关闭本地连接

实验全部查询完毕后，调用 `close()` 释放本机客户端占用的网络连接（不会影响平台上仍在后台运行的任务）：

```python
scheduler.close()
```

## 下一步

- 查看 `JobSubmissionConfig` 完整字段与 OpenQASM 转换校验说明：[任务提交与报价](job-submission.html)
- 按编号找回历史任务、分页查询列表与取消边界：[任务查询与分页](job-query.html)
- 配置本源真机映射、优化、读数修正、串扰抑制与物理比特选位：[Core 设备配置](capabilities-core.html)
- 查看结果读取细节与完整报错状态码总览表：[结果与常见问题](results.html)

## 下载本页 Jupyter Notebook

收录本页完整 Python 示例与说明，便于在 Jupyter Notebook 中运行学习。

[下载《Core 入门与示例》Notebook（.ipynb）](sdk_user_guide_core.ipynb)
