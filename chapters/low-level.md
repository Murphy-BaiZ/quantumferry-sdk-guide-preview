# 底层提交协议：分步上传、计价与确认

日常运行实验时，直接使用高层的 `prepare_submission` 与 `prepared.confirm` 即可自动完成上传、选方案与报价签名绑定（见 [Core 入门与示例](core.html)）。如果你正在开发自己的业务网关、自定义前端报价选择器或接入内部审批流，需要手动接管每一步的网络请求与中间标识，可以按本页的分步底层协议操作。

**读完这一页，你能够**：

- 看清高层提交背后对应的 5 个底层协议步骤，明确每一步产出什么标识、哪一步才会真正扣费和派发任务。
- 安全匹配平台返回的执行方案（`QuotePlan`）与队列优先级（`QueuePriority`），在渠道不匹配或报价过期时提前拦截。
- 使用 `JobPreparationCreate` 与 `JobCreate` 精确传递报价 ID 与 SHA-256 摘要完成确认，并在网络异常时沿原编号安全恢复。

**开始前**：已完成 [安装 SDK](install.html) 和 [连接与认证](connection.html)。

---

## 高层接口背后的五步底层协议

高层的 `prepare_submission` + `confirm` 实际上按顺序封装了下面 5 个底层调用。自己编排时，请重点留意最后一列**是否产生费用或派发任务**：

| 协议步骤 | 调用的底层方法 | 本步产出的标识或对象 | 是否扣费 / 派发任务 & 复用规则 |
| --- | --- | --- | --- |
| **1. 上传源码** | `scheduler.upload_job_input(...)` | `upload_id`（上传资源 ID 字符串） | **不扣费、不派发**；仅把 OpenQASM 字节串存入平台。 |
| **2. 发起准备** | `scheduler.prepare_job(JobPreparationCreate(...))` | `preparation.id`（即 `submission_id`） | **不扣费、不派发**；通知平台针对指定设备与钱包异步计算报价。 |
| **3. 轮询计价结果** | `scheduler.get_preparation_result(submission_id)` | `preparation_result`（含 `quote` 列表） | **不扣费、不派发**；超时可凭同一 `submission_id` 继续轮询。 |
| **4. 选定方案与校验** | 筛选 `QuotePlan` / `QueuePriority` 并构造 `PreparedSubmission` | `plan.quote_id`、`plan.quote_hash`、`quoted.quote` | **不扣费、不派发**；本地校验报价完整性与有效期。 |
| **5. 确认创建任务** | `scheduler.create_job(JobCreate(...))` | `SubmissionReceipt` 或 `JobRead` | **真机从这一步开始预留额度并派发任务**；同一 `submission_id` 只发一次确认，后续查进度一律用 `get_submission(submission_id)`。 |

---

## 1. 初始化客户端、设备信息与线路源码

创建 `SchedulerClient`（确认结算钱包 `currency`），通过 `get_backend_class` 拉取目标设备详情 `details`（后续需要用到规范设备 ID `details.id` 与硬件标记 `details.is_hardware`），并准备 OpenQASM 字节串：

```python
import os
from quantum_source_sdk import (
    SchedulerClient,
    JobPreparationCreate,
    JobCreate,
    PreparedSubmission,
    poll_for_status,
)

# Uses QUANTUM_SOURCE_API_URL and SDK key credentials from your environment
scheduler = SchedulerClient(currency="OPEN")

backend_code = os.getenv("QUANTUM_SOURCE_BACKEND") or input("Backend short_code: ").strip()
organization_id = (
    os.getenv("QUANTUM_SOURCE_ORGANIZATION_ID")
    or input("Organization ID (optional if only one): ").strip()
    or None
)

details = scheduler.get_backend_class(backend_code)
print("Backend ID:", details.id, "| is_hardware:", details.is_hardware)

qasm = b'''OPENQASM 2.0;
include "qelib1.inc";
qreg q[2];
creg c[2];
h q[0];
cx q[0],q[1];
measure q -> c;
'''
```

---

## 2. 上传 OpenQASM 源码（`upload_job_input`）

调用 `upload_job_input` 将 `bytes` 源码（或本地文件 `file_path="bell.qasm"`）上传到平台存储端点，取回 `upload_id`：

```python
upload_id = scheduler.upload_job_input(file_content=qasm)
print("upload_id:", upload_id)
```

- 这一步只做文件上传校验，不会发起报价或创建计算任务。

---

## 3. 提交准备计价请求（`prepare_job`）

将 `upload_id`、组织、设备、采样次数 `shots`、设备选项字典 `configuration_data` 以及结算钱包 `currency` 填入 `JobPreparationCreate`，调用 `prepare_job` 发起异步准备：

```python
preparation = scheduler.prepare_job(
    JobPreparationCreate(
        organization_id=organization_id,
        backend_class_id=details.id,
        name="low-level-bell",
        upload_endpoint_id=upload_id,
        job_subcategory_id="oth:oth",
        shots=128,
        input_format="openqasm2",
        configuration_data={"circuit_representation": "logical"},
        currency=scheduler.currency,
        execution_plan="public",
        queue_priority="stand",
    )
)

submission_id = preparation.id
print("submission_id:", submission_id)
```

- **`submission_id`（`preparation.id`）**：本次准备与后续确认、恢复查询的唯一主编号，请立即持久化保存。
- 如果 `organization_id` 为 `None` 且你的账号属于多个组织，请在调用前先用 `scheduler.management.list_user_organizations()` 选定具体组织 ID。

---

## 4. 轮询等待计价完成（`get_preparation_result`）

`prepare_job` 是异步接口（HTTP `202`）。使用 SDK 自带的工具函数 `poll_for_status` 配合 `get_preparation_result`，每隔 2 秒查询一次，直到准备状态进入 `"completed"` 或 `"failed"`：

```python
def read_preparation(prep_id: str):
    current = scheduler.get_preparation_result(prep_id)
    is_done = current.status.casefold() in {"completed", "failed"}
    return is_done, current

preparation_result = poll_for_status(
    read_preparation,
    submission_id,
    interval=2,
    timeout=300,
)

if preparation_result.status.casefold() != "completed":
    raise RuntimeError(
        f"Preparation did not succeed ({preparation_result.status}): {preparation_result.message}"
    )

print("Preparation completed; returned plans:", len(preparation_result.quote))
```

- `poll_for_status` 使用单调时钟计时（默认 `interval=5` 秒、`timeout=300` 秒）；若超时抛出 `TimeoutError`，可用同一个 `submission_id` 重新执行本段继续等待。

---

## 5. 安全匹配报价方案并校验有效期

`preparation_result.quote` 中包含平台返回的候选执行方案列表（`QuotePlan`）。当前平台标准通道为 `public` 方案配合 `stand` 队列优先级。

为了防止目标钱包或通道未开通时出现裸 `StopIteration` 异常，匹配时请使用带默认值的查找，并在未命中时打印平台实际返回的可用方案列表、直接终止在确认之前：

```python
plan = next(
    (
        item for item in preparation_result.quote
        if (
            item.name.casefold() == "public"
            or item.execution_plan_id.rsplit(":", 1)[-1].casefold() == "public"
        )
        and item.currency == scheduler.currency
    ),
    None,
)
if plan is None:
    available_plans = [
        (item.name, item.currency, item.execution_plan_id)
        for item in preparation_result.quote
    ]
    raise RuntimeError(
        f"No matching public plan for wallet {scheduler.currency!r}. Available plans: {available_plans}"
    )

priority = next(
    (
        p for p in plan.queue_priorities
        if p.name.casefold() == "stand"
        or p.queue_priority_id.rsplit(":", 1)[-1].casefold() == "stand"
    ),
    None,
)
if priority is None:
    available_queues = [(p.name, p.queue_priority_id) for p in plan.queue_priorities]
    raise RuntimeError(f"No matching 'stand' queue priority. Available queues: {available_queues}")

quoted = PreparedSubmission(preparation_result, plan, priority)
quoted.validate_quote()

print("Quote summary:", quoted.quote.to_dict())
print("quote_id:", plan.quote_id)
print("quote_hash:", plan.quote_hash)
```

这里产出的三项关键对账字段必须原样留给下一步确认使用：

- `quoted.quote`：供展示给操作人核对的公开报价单（含设备、`shots`、精确金额 `total_amount`、币种 `currency` 与过期时间 `expires_at_utc`）。
- `plan.quote_id` 与 `plan.quote_hash`（64 位十六进制 SHA-256 摘要）：服务端锁定的精确计费签名；`quoted.validate_quote()` 会提前检查签名完整性以及当前是否已过有效期。

---

## 6. 接受报价并确认创建任务（`create_job`）

核对 `quoted.quote` 展示的设备与金额无误后，将上一步取得的 `submission_id`、方案 ID、队列 ID 以及**同一份报价的 `quote_id` 和 `quote_hash`** 填入 `JobCreate` 发起确认。

> [!WARNING]
> **计费与派发提醒**：选择真机时，调用 `create_job` 起开始预留组织钱包额度并安排向量子设备派发任务。

```python
receipt_or_job = scheduler.create_job(
    JobCreate(
        job_preparation_id=submission_id,
        execution_plan_id=plan.execution_plan_id,
        queue_priority_id=priority.queue_priority_id,
        organization_id=preparation_result.organization_id or organization_id,
        accepted_quote_id=plan.quote_id,
        accepted_quote_hash=plan.quote_hash,
        confirm_hardware=bool(details.is_hardware),
    )
)
print("Create response:", type(receipt_or_job).__name__)
```

使用底层 `create_job` 时有两条安全铁律：

1. **禁止篡改或混用报价标识**：`accepted_quote_id` 和 `accepted_quote_hash` 必须与第 5 步所选 `plan` 完全一致，否则平台会拒绝提交。
2. **网络异常时绝不重复调用 `create_job`**：`create_job` 底层发送的是 `POST /v1/jobs`。如果调用期间遇到客户端网络超时或返回 `PlatformSubmissionError`（`HTTP 503`），请求可能已经到达服务端入队——此时请改用只读接口 `scheduler.get_submission(submission_id)` 核实状态，不要再次 `POST`。

---

## 7. 沿原提交编号等待并读取结果

确认受理后，后续等待与结果读取与高层流程完全相同——直接沿用第 3 步保存的 `submission_id`：

```python
job = scheduler.wait_for_submission(submission_id, timeout_seconds=300)
result = scheduler.download_job_result(job)

print("Completed job.id:", job.id)
print("result_kind:", result.result_kind)
print("primary_value:", result.primary_value)
```

---

## 8. 可选：查询平台任务分类目录

第 3 步中的 `job_subcategory_id="oth:oth"` 是平台默认的通用任务分类。如果你的业务系统需要展示完整的实验学科或算法分类下拉框，可调用以下两个只读目录方法：

```python
category_page = scheduler.get_job_categories(limit=20)
for category in category_page.categories:
    print(category.id, "|", category.short_code, "|", category.name)

if category_page.categories:
    first_cat_id = category_page.categories[0].id
    sub_page = scheduler.get_job_subcategories(first_cat_id, limit=20)
    for sub in sub_page.categories:
        print("  subcategory:", sub.id, "|", sub.name)
```

全部操作完成后关闭客户端释放连接：

```python
scheduler.close()
```

## 下一步

- 日常实验推荐使用更精简的高层封装：前往 [Core 入门与示例](core.html) 与 [任务提交与报价](job-submission.html)。
- 查看按编号恢复、分页查询与排队取消规则：前往 [任务查询与分页](job-query.html)。
- 查看结果读取通道详情与完整异常处置表：前往 [结果与常见问题](results.html)。

## 下载本页 Jupyter Notebook

收录本页完整 Python 示例与说明，便于在 Jupyter Notebook 中运行学习。

[下载《底层提交协议》Notebook（.ipynb）](sdk_user_guide_low_level.ipynb)
