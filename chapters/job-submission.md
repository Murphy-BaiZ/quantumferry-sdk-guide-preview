# 任务提交与报价

QuantumFerry 将一次实验拆分为**准备报价（`prepare`）**、**确认执行（`confirm`）**和**等待并读取结果**三步。本页详细介绍如何选择组织与扣费钱包、配置 `JobSubmissionConfig` 参数，以及沿同一个提交编号完成报价核对、确认提交与结果追踪。

**读完这一页，你能够**：

- 分清任务归属组织与 `OPEN` / `FULL` 钱包的绑定规则，了解哪些改动需要重新获取报价。
- 掌握 `JobSubmissionConfig` 全部字段的用途，以及从字节串（`file_content`）或本地文件（`file_path`）上传 OpenQASM 2.0 / 3.0 程序的写法。
- 用同一个提交编号（`submission_id`）串起报价核对、确认回执、任务等待与常见报错判断。

**开始前**：已完成 [安装 SDK](install.html) 和 [连接与认证](connection.html)。

---

## 1. 选定组织账户与扣费钱包（`OPEN` / `FULL`）

提交实验前，先明确本次任务记在哪个组织名下、使用哪一个钱包结算：

| 维度 | 在哪里设置 | 规则说明 |
| --- | --- | --- |
| **操作人凭据** | 环境变量 `QUANTUM_SOURCE_SDK_KEY` 或 `creds` | 标识当前调用接口的成员身份与设备访问权限。 |
| **任务归属与扣费主体** | `JobSubmissionConfig(organization_id=...)` | 决定本次任务记在**哪个组织账户**名下（不是成员个人账户）；账号仅属于 1 个组织时可填 `None` 自动选用，属于多个组织时必须显式指定。 |
| **结算钱包类型** | `SchedulerClient(currency="OPEN" / "FULL")` | 选择该组织账户下的 `OPEN` 或 `FULL` 钱包（默认 `"OPEN"`，只读属性 `scheduler.currency` 可查看当前值；两个钱包余额独立，不合并也不自动互转）。 |

在当前会话建立客户端，并指定目标设备 `backend_id` 与组织 `organization_id`：

```python
import os
from quantum_source_sdk import SchedulerClient, JobSubmissionConfig

# Uses QUANTUM_SOURCE_API_URL and SDK key credentials from your environment
scheduler = SchedulerClient(
    currency="OPEN",  # Set currency="FULL" before preparing to use the FULL wallet
)
print("Selected wallet:", scheduler.currency)

backend_id = os.getenv("QUANTUM_SOURCE_BACKEND") or input("Backend short_code: ").strip()
organization_id = (
    os.getenv("QUANTUM_SOURCE_ORGANIZATION_ID")
    or input("Organization ID (optional if only one): ").strip()
    or None
)
```

- **切换钱包的时机**：金额和币种在调用 `prepare_submission` 生成报价时固定写入准备记录。中途想从 `OPEN` 换成 `FULL`，先创建 `SchedulerClient(currency="FULL")`，再用它重新调用 `prepare_submission` 生成新报价。

---

## 2. 配置任务参数：`JobSubmissionConfig` 与输入方式

### 2.1 分清顶层字段与 `configuration_data`

配置一次任务时，参数按职责放在两个位置：

- **`JobSubmissionConfig` 顶层字段**：管**平台调度与账单信息**——发往哪台设备、记在哪个组织、任务名称、采样次数 `shots`、语法版本与等待超时。
- **`configuration_data` 字典**：管**线路在目标设备上的编译与执行方式**——例如逻辑/物理比特路径（`"circuit_representation"`）、本源真机的 `mapping` / `optimization` / `amend_flag` / `use_cz_pattern`，或云模拟机的 `"simulator"` 配置（详见 [Core 设备配置](capabilities-core.html)）。

下面定义一段 2 比特 Bell 态 OpenQASM 2.0 线路，并创建 `JobSubmissionConfig`：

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
    name="bell-submission-demo",
    shots=128,
    input_format="openqasm2",
    configuration_data={"circuit_representation": "logical"},
)
```

`JobSubmissionConfig` 全部字段参考如下（日常实验填写前 6 项即可，其余保持默认）：

| 字段名 | 类型与默认值 | 作用与填写规则 |
| --- | --- | --- |
| `backend_class_id` | `str`（必填） | 目标设备的 `short_code`（如 `"origin:WK_C180_2"` 或 `"origin:full_amplitude"`）。 |
| `name` | `str`（必填） | 本次任务的显示名称，不能为空字符串，便于在网页任务列表中检索。 |
| `shots` | `int` 或 `None`（默认 `None`） | 采样测量次数，须为正整数（顶层与 `configuration_data["shots"]` 至少填一处；两处都填时数值必须一致）。 |
| `organization_id` | `str` 或 `None`（默认 `None`） | 任务归属的组织 ID；单组织账号留空自动解析，多组织账号必填。 |
| `input_format` | `str` 或 `None`（默认 `None`） | 线路语法格式：`"openqasm2"` 或 `"openqasm3"`；省略时平台按代码首行声明自动识别，建议显式填写。 |
| `configuration_data` | `Mapping` 或 `None`（通常传 `dict`，默认 `None`） | 传给目标设备的编译与运行选项字典；准备阶段会对照该设备的 `configuration_schema` 本地校验。 |
| `auto_approve_quote` | `bool`（默认 `True`） | 仅控制快捷方法 `submit_job` 是否自动批准报价；对分步 `prepare_submission` 无影响。 |
| `job_timeout_seconds` | `float`（默认 `86400.0`） | 调用 `prepared.confirm(wait=True)` 或 `submit_job` 时等待任务完成的总超时秒数上限。 |
| `verbose` | `bool`（默认 `False`） | 设为 `True` 时，报价准备完成会在终端打印一行 `job_prepared` JSON 事件摘要。 |
| `execution_plan` / `queue_priority` | `"public"` / `"stand"` | 当前平台执行方案与队列优先级通道，保持默认即可。 |
| `job_subcategory_id` | `str`（默认 `"oth:oth"`） | 任务分类标签。 |
| `submitted_with` | `str`（默认 `"sdk"`） | 提交来源标识。 |
| `provider` | `str` 或 `None`（默认 `None`） | 可选厂商前缀；`backend_class_id` 已写完整 `short_code`（含 `:`）时无需填写。 |

### 2.2 传入 OpenQASM 程序的两种方式（`file_content` 与 `file_path`）

`prepare_submission`（以及 `submit_job`）通过**关键字参数**接收线路源码，每次调用在 `file_content` 与 `file_path` 中**明确二选一**（同时传入或都不传会抛出 `ValueError`）：

| 传入方式 | 参数要求 | 代码写法示例 |
| --- | --- | --- |
| **内存字节串（`file_content`）** | 非空 UTF-8 `bytes`（手头是 `str` 字符串时先调 `.encode("utf-8")`） | `scheduler.prepare_submission(config, file_content=qasm)` |
| **本地文件路径（`file_path`）** | 本地 `.qasm` 文件路径（`str` 或 `Path`，文件不能为空） | `scheduler.prepare_submission(config, file_path="bell.qasm")` |

上传本地 `.qasm` 文件前，如果你想先在 Notebook 里看一眼文件内容并检查语法头与 `input_format` 是否一致，可以这样写：

```python
from pathlib import Path

# Uncomment and replace with your own .qasm file path when uploading from disk:
# qasm_path = Path("experiment.qasm")
# print(qasm_path.read_text(encoding="utf-8"))
# prepared = scheduler.prepare_submission(config, file_path=qasm_path)
```

- 以 `OPENQASM 2.0;` 开头的程序，`input_format` 填 `"openqasm2"`；以 `OPENQASM 3.0;` 开头的程序，`input_format` 填 `"openqasm3"`。

---

## 3. 沿同一个提交编号完成报价、确认与结果追踪

### 3.1 准备线路并核对报价单（`prepare_submission`）

调用 `prepare_submission` 上传线路并获取 `PreparedSubmission` 对象。**这一步只生成报价，还没有创建设备执行任务**：

```python
prepared = scheduler.prepare_submission(config, file_content=qasm)
submission_id = prepared.preparation.id

print("submission_id:", submission_id)
print("quote:", prepared.quote.to_dict())
```

你拿到了两个关键对象：

- **`submission_id`（`prepared.preparation.id`）**：这条实验从准备报价到拿回结果的全程追踪编号，请立即保存。
- **`prepared.quote`**：`QuoteSummary` 报价摘要，包含目标设备 `backends`、任务条数 `task_count`、总采样数 `total_shots`、精确金额 `total_amount`、钱包币种 `currency` 以及报价有效截止时间 `expires_at_utc`。

> [!IMPORTANT]
> **重要提醒：分清“重新准备新报价”与“继续查原编号”**
> 在决定下一步操作时，请严格按下表区分，避免同一条实验重复提交扣费：

| 当前遇到的情况 | 正确做法 | 原因说明 |
| --- | --- | --- |
| 还没点 `confirm`，想**修改线路、改 `shots`、换设备或切换 `OPEN` / `FULL` 钱包** | 修改配置后重新调用 `prepare_submission` | 原准备记录未确认，不会派发或实扣额度；新参数必须绑定新报价单。 |
| 还没点 `confirm`，但当前已超过 `expires_at_utc` 报价有效期 | 重新调用 `prepare_submission` 获取新报价 | 过期报价在本地就会被拦截（抛出 `ValueError: 报价已过期...`），不会提交。 |
| 已经调用了 `confirm`，遇到**等待超时、网络波动或状态待核实（`PlatformSubmissionError`）** | **保留原 `submission_id` 调用 `get_submission(submission_id)` 查询** | **切勿重新 `prepare` + `confirm`**，否则会把同一条线路当成新任务再发一次、产生双倍扣费。 |

### 3.2 确认执行并区分阶段标识（`confirm`）

核对 `prepared.quote` 无误后，调用 `prepared.confirm(wait=False)` 接受报价并交由平台安排派发。

> [!WARNING]
> **计费与派发提醒**：选择真机时，调用 `confirm` 起开始预留组织钱包额度并安排向量子设备派发任务。

```python
submission = prepared.confirm(wait=False)

receipt = scheduler.get_submission(submission_id)
print("submission_status:", receipt.submission_status, "| job_id:", receipt.job_id)

job = scheduler.wait_for_submission(submission_id, timeout_seconds=300)
print("completed job.id:", job.id, "| status:", job.status)

result = scheduler.download_job_result(job)
print("result_kind:", result.result_kind)
print("primary_value:", result.primary_value)
```

从确认提交到网页查到结果，不同阶段看到的标识含义如下：

| 标识或字段 | 什么时候有值 | 用来查什么 |
| --- | --- | --- |
| `submission_id`（即 `prepared.preparation.id`） | `prepare_submission` 完成后立即生成 | 全程可用：调 `scheduler.get_submission(submission_id)` 查派发状态，或调 `wait_for_submission(submission_id)` 等待完成。 |
| `receipt.submission_status` | 随时可通过 `get_submission` 查看 | 反映平台派发进度：`"not_started"`（未确认或确认前拦截）→ `"queued"` / `"submitting"`（平台队列待发）→ `"submitted"`（设备已受理）。 |
| `receipt.job_id` / `job.id` | `submission_status` 变为 `"submitted"` 后 | 计算任务记录编号：可用于 `scheduler.get_job(job.id)`、`download_job_result(job)`，并与平台网页「任务列表」中的记录一一对应。 |

- **重复确认保护**：对同一个 `prepared` 对象以相同确认参数再次调用 `prepared.confirm(...)` 时，SDK 会查询原提交记录，不会重新上传或重复发起扣费提交（`receipt.reused` 由服务端对应路径决定，不要用该布尔值作为是否重复计费的判断依据）。
- 请按 `result.result_kind` 选择读取方式：量子真机等返回 `ResultKind.COUNTS` 的任务可调用 `result.get_counts()` 读取整数计数；`origin:full_amplitude`（全振幅与含噪模拟）返回 `ResultKind.PROBABILITIES`，请读取 `result.primary_value`（部分/单振幅模拟读取方式见 [Core 设备配置](capabilities-core.html)）。

### 3.3 自动批准快捷入口（`submit_job`）与审批拦截

编写自动化脚本、不需要人工停下来核对报价单时，可以使用 `scheduler.submit_job(config, file_content=qasm)` 一步完成「准备报价 → 自动批准 → 等待跑完并返回 `JobRead`」。

如果你在配置中显式设了 `auto_approve_quote=False`，调用 `submit_job` 会在生成报价后主动停下并抛出 `QuoteApprovalRequired`（**任务未提交**），你可以从异常对象的 `.prepared` 属性取出报价单核对后再确认：

```python
from quantum_source_sdk import QuoteApprovalRequired

guarded_config = JobSubmissionConfig(
    backend_class_id=backend_id,
    organization_id=organization_id,
    name="bell-guarded",
    shots=128,
    input_format="openqasm2",
    auto_approve_quote=False,
)

try:
    scheduler.submit_job(guarded_config, file_content=qasm)
except QuoteApprovalRequired as err:
    print("Pending approval:", err.amount, err.currency)
    print("Quote summary:", err.prepared.quote.to_dict())
    # Uncomment after reviewing the quote to confirm execution:
    # job = err.prepared.confirm(wait=True)
```

---

## 4. 确认阶段的常见报错与账单说明

调用 `prepared.confirm(...)` 时如果抛出异常，可按下表快速判断**任务是否发出、是否扣费**以及下一步操作：

| 遇到的报错 | 任务与账单状态 | 下一步怎么做 |
| --- | --- | --- |
| `HTTP 402`（`insufficient_credits`） | **未发往设备，实扣额度为 `0`**（在余额检查阶段停止）。 | 为所属组织对应钱包充值，或切换有余额的钱包后重新调用 `prepare_submission`。 |
| `HTTP 422`（`unsupported_instruction` / `program_conversion_error`） | **未发往设备，实扣额度为 `0`**（在平台本地线路转换校验阶段拦截）。 | 直接根据终端报错提示的行列位置与原因自行排查并修改 OpenQASM 线路，再重新调用 `prepare_submission` 获取新报价。 |
| `TimeoutError` 或 `HTTP 503`（`PlatformSubmissionError`） | **确认请求已发出，可能正在排队或执行**。 | **不要重新准备或重复提交**；保留原 `submission_id` 调用 `scheduler.get_submission(submission_id)` 查询进度。 |

更多异常类型与状态码对照见 [结果与常见问题](results.html)。

---

## 5. 完成后关闭连接

全部查询与下载结束后，关闭客户端释放本地连接：

```python
scheduler.close()
```

## 下一步

- 按准备号或任务号恢复查询、翻页浏览历史任务与取消排队任务：前往 [任务查询与分页](job-query.html)。
- 查看本源真机逻辑/物理比特配置与各类模拟机任务设置：前往 [Core 设备配置](capabilities-core.html)。
- 查看结果读取通道详情与完整异常状态码处置表：前往 [结果与常见问题](results.html)。

## 下载本页 Jupyter Notebook

收录本页完整 Python 示例与说明，便于在 Jupyter Notebook 中运行学习。

[下载《任务提交与报价》Notebook（.ipynb）](sdk_user_guide_job_submission.ipynb)
