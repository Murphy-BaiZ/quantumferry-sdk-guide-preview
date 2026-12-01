# 任务查询与分页

提交实验后，你可以通过本页提供的查询、等待、分页与取消接口，随时查看平台派发进度、跟踪设备计算状态、翻页检索组织历史任务，或在排队阶段撤回尚未发出的任务。

**读完这一页，你能够**：

- 根据手头保存的信息（只有提交编号 `submission_id`、已有任务编号 `job_id`，或只记得所属组织）直接选对查询方法。
- 使用游标（`cursor` / `next_cursor`）翻页浏览组织任务列表与个人提交队列，并在等待超时或重启 Notebook 内核后无损找回原实验。
- 掌握取消排队任务的三种写法与严格时间边界，安全下载各类实验结果。

**开始前**：已完成 [安装 SDK](install.html) 和 [连接与认证](connection.html)。

---

## 准备查询客户端

在当前会话创建 `SchedulerClient`（若同一 Notebook 会话中已有 `scheduler`，直接沿用即可；重启内核后新建客户端同样可以查询此前提交的任何历史任务）：

```python
import os
from quantum_source_sdk import SchedulerClient

# Uses QUANTUM_SOURCE_API_URL and SDK key credentials from your environment
scheduler = SchedulerClient()
organization_id = (
    os.getenv("QUANTUM_SOURCE_ORGANIZATION_ID")
    or input("Organization ID (optional if only one): ").strip()
    or None
)
```

---

## 1. 按你手头的信息选查询入口

不需要从头试起，直接对照你手里保存的编号点击对应小节：

| 你手头有什么信息 | 该调哪个方法 | 能拿到什么 | 对应小节 |
| --- | --- | --- | --- |
| **提交 / 准备号**（`submission_id`，形如 `prep_...`） | `scheduler.get_submission(submission_id)`<br>或 `scheduler.wait_for_submission(submission_id)` | 查看平台排队与派发进度（`SubmissionReceipt`），或一路等到设备算完返回 `JobRead` | [第 2 节](#2-只有提交号submission_id查派发进度与等待完成) |
| **任务号**（`job_id`） | `scheduler.get_job(job_id)`<br>或 `scheduler.wait_for_job(job_id)` | 查看设备上的计算状态（`JobRead`），与平台网页「任务列表」记录一一对应 | [第 3 节](#3-已有任务号job_id查计算状态与轮询进度) |
| **忘了编号，只知道所属组织或状态** | `scheduler.list_jobs(organization_id=...)`<br>或 `scheduler.list_submissions()` | 分页列出组织名下的历史计算任务，或列出自己仍在平台队列中的提交记录 | [第 4 节](#4-分页浏览组织任务列表与个人提交队列) |

---

## 2. 只有提交号（`submission_id`）：查派发进度与等待完成

刚调用完 `prepare_submission` 或 `confirm(wait=False)` 时，先用保存的 `submission_id`（即 `prepared.preparation.id`）调用 `get_submission` 查看当前派发回执：

```python
submission_id = input("Existing submission_id (prep_...): ").strip()
receipt = scheduler.get_submission(submission_id)

print("submission_status:", receipt.submission_status)
print("job_id:", receipt.job_id)
```

`receipt`（`SubmissionReceipt`）中的状态与字段含义如下：

| `receipt.submission_status` 取值 | 代表当前处于什么阶段 | `receipt.job_id` 是否有值 |
| --- | --- | --- |
| `"not_started"` | 仅生成了报价，尚未确认提交（或确认在本地校验阶段被拦截，未入队）。 | `None` |
| `"queued"` | 平台已受理确认，正在平台队列中等待派发器发往量子设备（此时可取消）。 | `None`（继续用 `submission_id` 跟踪派发进度） |
| `"submitting"` | 平台正在向目标设备发送该任务。 | `None` |
| `"submitted"` | 目标设备已正式受理，生成了计算任务记录。 | **已有任务号字符串**，可接着查计算状态 |
| `"failed"` / `"cancelled"` | 本次平台派发流程失败或已在排队期取消（预留额度会自动释放）。 | `None` |

希望直接等到“平台派发成功 + 设备计算完成”一步到位时，调用 `wait_for_submission`（**它只做只读轮询，不会重新上传或重复确认**）：

```python
job = scheduler.wait_for_submission(submission_id, timeout_seconds=300)
print("Completed job.id:", job.id, "| status:", job.status)
```

- **默认行为（`wait_for_completion=True`）**：一直等到设备计算进入完成态并返回 `JobRead`；若任务最终失败或被取消，会直接抛出 `RuntimeError` 提示原因。
- **只等拿到任务号就返回（`wait_for_completion=False`）**：一旦 `submission_status` 变为 `"submitted"` 并拿到 `job.id` 就立刻返回 `JobRead`（此时设备可能仍在排队或运行中）。

---

## 3. 已有任务号（`job_id`）：查计算状态与轮询进度

当你已经从回执、日志或网页任务列表中拿到了 `job_id`，调用 `get_job` 即可单次刷新并查看最新计算状态：

```python
job_id = input("Existing job_id: ").strip()
job = scheduler.get_job(job_id)
print("job.id:", job.id, "| status:", job.status, "| shots:", job.shots)
```

需要持续等待任务跑完并实时看到状态变化时，使用 `wait_for_job`：

```python
job = scheduler.wait_for_job(
    job_id,
    timeout=300,
    interval=2,
    verbose=True,
)
print("Terminal status:", job.status)
if job.message:
    print("Message:", job.message)
```

> [!IMPORTANT]
> **重点区分：`wait_for_job` 与 `wait_for_submission` 的两个行为差异**
> 1. **终态返回方式不同**：`wait_for_job(job_id)` 在任务到达任何终态（`Completed`、`Failed` 或 `Cancelled`）时都会**正常返回 `JobRead` 对象**，方便你在代码里通过 `job.status` 和 `job.message` 自行分支处理；而 `wait_for_submission(submission_id)` 在遇到 `Failed` 或 `Cancelled` 时会**直接抛出 `RuntimeError`**。
> 2. **默认等待参数**：省略 `timeout`（或同义参数 `timeout_seconds`）时默认等待 `1800` 秒（`scheduler.wait_timeout_seconds`），省略 `interval` 时默认每 `2` 秒查询一次（`scheduler.poll_interval_seconds`）；`verbose=True` 仅在状态发生变化时打印一行简短状态名。

---

## 4. 分页浏览组织任务列表与个人提交队列

### 4.1 查询组织名下的任务列表（`list_jobs`）

调用 `list_jobs` 查看指定组织下的计算任务（对应平台网页端「任务列表」）：

```python
page = scheduler.list_jobs(
    organization_id=organization_id,
    limit=20,
    status=None,  # Optional server-side filter, e.g. "Completed" or "Running"
)
for item in page.jobs:
    print(item.id, "|", item.name, "|", item.status, "|", item.submitted_at)
```

- `limit` 控制单页条数（`1 ~ 1000`，默认 `20`），`status` 可按状态名（如 `"Completed"`）由服务端筛选；返回的 `page.jobs` 为轻量摘要 `JobList`，需要查看 `shots` 或下载结果时传入 `scheduler.get_job(item.id)` 获取完整 `JobRead`。

### 4.2 使用 `next_cursor` 自动翻完所有页

当任务总数超过单页 `limit` 时，循环读取 `page.pagination.next_cursor` 直到它变为 `None`：

```python
all_jobs = []
cursor = None

while True:
    page = scheduler.list_jobs(
        organization_id=organization_id,
        limit=100,
        cursor=cursor,
    )
    all_jobs.extend(page.jobs)
    cursor = page.pagination.next_cursor
    if not cursor:
        break

print("Total fetched jobs:", len(all_jobs))
```

- 每次更换 `organization_id` 或 `status` 筛选条件时，必须把 `cursor` 重置为 `None` 从第一页重新开始。

### 4.3 找回自己的平台提交队列（`list_submissions`）

如果某次实验刚点完确认、还没生成 `job_id`，而你又忘了保存 `submission_id`，可以调用 `list_submissions` 查看当前账号在平台调度队列中的记录：

```python
sub_page = scheduler.list_submissions(limit=20)
for rec in sub_page.submissions:
    print(rec.submission_id, "|", rec.submission_status, "| job_id:", rec.job_id)
```

- `list_submissions` 也支持相同的 `limit`（默认 `50`）与 `cursor=sub_page.pagination.next_cursor` 翻页方式。
- 若单独查询某条历史记录时抛出 `PlatformSubmissionError`（`HTTP 503 platform_submission_unconfirmed`），说明该条提交的上游受理结果仍在核实中，保留该 `submission_id` 稍后重查即可，不要重复发送。

---

## 5. 超时恢复、跨内核找回与取消排队任务

### 5.1 等待超时或重启 Notebook 后如何恢复

> [!WARNING]
> **恢复提醒：超时或重启内核后切勿重新提交**
> 本地 `TimeoutError`、确认阶段网络抖动或重启 Jupyter 内核都**不会取消远端任务**。新建 `SchedulerClient()` 后直接查询原 `submission_id` 或 `job_id` 即可找回同一条实验；切勿重新运行 `prepare_submission` 新建第二份报价并确认，否则会产生重复扣费。

```python
# Safe recovery in a fresh Python process or restarted Notebook kernel:
receipt = scheduler.get_submission(submission_id)
print("Recovered status:", receipt.submission_status, "| job_id:", receipt.job_id)

if receipt.job_id is not None:
    recovered_job = scheduler.get_job(receipt.job_id)
    print("Recovered job status:", recovered_job.status)
```

### 5.2 取消尚未派发的排队任务（严格时间窗口）

当你确认提交后发现参数填错、想撤回任务时，SDK 提供三种取消写法：

| 取消入口 | 传入什么 | 成功时的返回值 | 适用场景 |
| --- | --- | --- | --- |
| `scheduler.cancel_job(submission_id)` | `submission_id`（或未派发的任务标识） | `None` | 最通用：已知编号直接取消（对已取消的记录重复调用也幂等返回 `None`）。 |
| `scheduler.cancel_submission(submission_id)` | `submission_id` | 更新后的 `SubmissionReceipt`（状态为 `"cancelled"`） | 取消的同时想立刻拿到最新提交回执核对状态。 |
| `queued_handle.cancel()` | 无（在 `confirm(wait=False)` 返回的 `QueuedSubmission` 上调用） | 更新后的 `SubmissionReceipt`（并在 `.cancellation_report` 留存报告） | 当前会话手里正好拿着排队句柄 `QueuedSubmission` 时直接调用。 |

**取消能否成功的唯一分界线**：

- **仍在平台待发队列（`submission_status == "queued"`）**：取消成功，回执变为 `"cancelled"`，确认时预留的 `OPEN` / `FULL` 额度全额释放，上游发送次数为 `0`。
- **已开始发送或本源设备已受理（`submitting` / `submitted`）**：本源设备不支持远端撤回（`supports_job_cancel=False`），此时调用上述任一取消接口都会抛出 `JobNotCancelableError`（`HTTP 409 job_not_cancelable`）。原任务不会受影响，等它运行结束后按原编号读取结果即可。

```python
from quantum_source_sdk import JobNotCancelableError

# Uncomment only when you actually want to cancel a pending queued submission:
# try:
#     cancelled_receipt = scheduler.cancel_submission(submission_id)
#     print("Cancelled:", cancelled_receipt.submission_status)
# except JobNotCancelableError as err:
#     print("Already claimed or dispatched; wait for completion instead:", err)
```

---

## 6. 按任务状态处理终态并下载结果

拿到 `job`（`JobRead`）后，按 `Completed`、`Failed` / `Cancelled` 以及仍在排队或运行三类状态分支处理（不要把修正分布读取硬写进未开启修正的任务代码里）：

```python
state = job.status.strip().casefold()

if state == "completed":
    output = scheduler.download_job_output(job)
    print("Output result_kind:", output.get("result_kind"))

    if output.get("result_kind") == "amplitudes":
        # Partial / single-amplitude simulator complex amplitudes
        print("Amplitudes:", output.get("result"))
    else:
        # QPU integer counts or full_amplitude probabilities
        result = scheduler.download_job_result(job)
        if result.result_kind.value == "counts":
            print("Integer counts:", result.get_counts())
        else:
            print("Primary value:", result.primary_value)
elif state in {"failed", "cancelled", "canceled"}:
    print("Terminal status:", job.status)
    if job.message:
        print("Message:", job.message)
else:
    print("Task is still queued or running; check again later. Current status:", job.status)
```

- **读取本源误差修正分布**：仅当目标本源真机声明支持、提交时请求了 `amend_flag=1` 或 `3` 且原响应实际返回了修正分布通道时，再单独对 `result` 调用 `result.get_corrected_distribution()`（保留可能出现的负权重与总和微小偏差；`amend_flag=0` 或缺少该通道时调用会抛 `ResultChannelUnavailableError`）。
- **设备校准信息说明**：单任务对象上的 `job.calibration_data_url` 在当前配套平台后端为 `None`（调用 `scheduler.download_job_calibration(job)` 会返回 `HTTP 501 calibration_download_not_supported`）；需要查看设备门误差、退相干时间与拓扑时，请按 [Core 设备配置](capabilities-core.html) 调用 `get_capabilities(backend_id, scheduler=scheduler)`。

全部查询完成后关闭连接：

```python
scheduler.close()
```

## 下一步

- 查看各结果通道的数据结构与完整异常状态码处置指南：前往 [结果与常见问题](results.html)。
- 查看单条任务配置与报价规则：前往 [任务提交与报价](job-submission.html)。
- 需要自定义上传、报价选择与分步创建请求时：前往 [底层提交协议](low-level.html)。

## 下载本页 Jupyter Notebook

收录本页完整 Python 示例与说明，便于在 Jupyter Notebook 中运行学习。

[下载《任务查询与分页》Notebook（.ipynb）](sdk_user_guide_job_query.ipynb)
