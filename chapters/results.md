# 查询与结果（Core SDK）

已经确认提交的任务，可以随时按原编号查询。重启 Python 或 Notebook 后，先重新创建客户端即可。

## 1. 选择查询编号

| 已有信息 | 从哪里获得 | 查询方法 |
| --- | --- | --- |
| 提交编号 `submission_id` | 查看报价时的 `prepared.preparation.id` | `get_submission()` / `wait_for_submission()` |
| 任务编号 `job_id` | 设备受理后的 `job.id` | `get_job()` / `wait_for_job()` |
| 编号未保存 | 从账户记录中按名称或时间查找 | `list_jobs()` 或 `list_submissions()` |

如果确认后尚未拿到任务编号，先用提交编号查派发状态。

```python
from quantum_source_sdk import SchedulerClient

scheduler = SchedulerClient()
```

## 2. 找回任务与取消排队 {#resume}

### 2.1 已有提交编号

把下面的占位符换成[完整示例](core-basics.html)或[确认提交](submission.html#confirm)时保存的编号。`get_submission()` 只查一次，`wait_for_submission()` 等到任务完成或本地等待超时。

```python
submission_id = "<saved_submission_id>"

# 单次查看派发状态（可选）：
receipt = scheduler.get_submission(submission_id)
print("submission_status:", receipt.submission_status, "| job_id:", receipt.job_id)

# 阻塞等待直到计算完成（等待超时仅停止本地轮询，稍后再跑此行即可）：
job = scheduler.wait_for_submission(submission_id, timeout_seconds=300)
print("Completed job_id:", job.id, "| status:", job.status)
```

如果等待超时或提交回执不明确，请继续用同一编号查询，不要重新运行报价和确认代码。

### 2.2 已有任务编号

只查一次可用 `scheduler.get_job(job_id)`。需要等待任务进入最终状态时，用以下代码替代第 2.1 节的查询；任务失败或取消时可查看 `job.status` 和 `job.message`。

```python
# job = scheduler.wait_for_job("<saved_job_id>", timeout_seconds=300)
# print(job.status, job.message)
```

### 2.3 取消仍在排队的任务

当 `receipt.submission_status` 仍为 `"queued"` 时，可以调用 `scheduler.cancel_submission(submission_id)` 申请撤回；设备已受理的任务无法通过该方法取消。

## 3. 按想读取的数据选方法 {#read-results}

确认 `job` 已进入完成态（`job.status.lower() == "completed"`）后，按你想获取的数据直接调用对应方法：

| 想读取的数据 | Core SDK 读取方法 | 使用条件 |
| --- | --- | --- |
| 原始测量计数 | `result.get_counts()` | 任务包含计数结果 |
| 设备返回分布 | `result.get_provider_distribution()` | 设备提供了有效分布 |
| 读出修正分布 | `result.get_corrected_distribution()` | 已请求修正且对应分布可用 |
| 模拟器测量概率 | `result.primary_value` | 结果类型为 `probabilities` |
| 指定基态的复数振幅 | `output["result"]` | 原始结果类型为 `amplitudes` |

### 3.1 读取真机测量计数

```python
result = scheduler.download_job_result(job)
print(result.get_counts())
```

### 3.2 读取设备返回的分布

```python
print(result.get_provider_distribution())
```

### 3.3 读取开启误差修正后的分布

```python
print(result.get_corrected_distribution())
```

### 3.4 读取模拟器概率或指定基态振幅

- **全振幅 / 含噪模拟器概率**（`result.result_kind` 为 `probabilities`）：

```python
result = scheduler.download_job_result(job)
print(result.primary_value)
```

- **部分振幅 / 单振幅模拟器复数振幅**（原始输出 `result_kind == "amplitudes"`，不封装在 `UnifiedResult` 中）：

```python
output = scheduler.download_job_output(job)
print(output["result"])
```

### 3.5 分布通道使用条件与异常说明

- **`get_provider_distribution()`**：读取设备额外返回的有效分布数据，不要求提交时开启读出修正（`amend_flag=0` 时若回包带有有效分布也可读取）。
- **`get_corrected_distribution()`**：要求提交任务时已显式开启读出误差修正（如本源超导真机设置 `amend_flag=1` 或 `3`）且回包中对应分布可用；返回的修正权重保留数学去噪后的原始正负号（个别项可能略小于零，实测对比见[第 11 章](qubit-picking.html)）。
- **`ResultChannelUnavailableError`**：当当前任务不包含所请求的数据通道（例如对仅返回概率的模拟器调用 `get_counts()`、设备未返回分布，或未开启修正却调用 `get_corrected_distribution()`）时，SDK 会抛出 `ResultChannelUnavailableError`（这不影响继续读取该任务实际存在的其他通道）。

## 4. 浏览近期任务列表

```python
for item in scheduler.list_jobs(organization_id=None, limit=10).jobs:
    print(item.id, "|", item.name, "|", item.status, "|", item.submitted_at)
```

## 下一步

- [08 使用 Qiskit](qiskit.html)　使用 Qiskit 构造线路、批量采样或计算期望值。
- [11 量子态层析与保真度](qubit-picking.html#tomography)　了解测量计数与量子态保真度的区别。
- [12 常见问题](troubleshooting.html)　排查常见报错与查看底层五步提交接口参考。
- [下载本页 Notebook（.ipynb）](sdk_user_guide_results.ipynb)
