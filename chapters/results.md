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

如果等待超时或提交回执不明确，请继续用同一编号查询，不要重新运行报价和确认代码。若任务已失败或被取消，`wait_for_submission()` 会直接抛出异常，可先用 `get_submission()` 查看状态与原因。

### 2.2 已有任务编号

只查一次可用 `scheduler.get_job(job_id)`。需要等待任务进入最终状态时，用以下代码替代第 2.1 节的查询；任务失败或取消时可查看 `job.status` 和 `job.message`。

```python
# job = scheduler.wait_for_job("<saved_job_id>", timeout_seconds=300)
# print(job.status, job.message)
```

### 2.3 取消仍在排队的任务

撤回前请先用 `get_submission(submission_id)` 确认 `submission_status` 仍为 `"queued"`，此时可调用 `scheduler.cancel_submission(submission_id)` 申请撤回；设备已受理的任务无法通过该方法取消。

## 3. 按想读取的数据选方法 {#read-results}

先确认 `job.status.lower() == "completed"`。如果要读取**部分振幅或单振幅**，直接跳到[读取复数振幅](#amplitudes)。其他任务先下载一次结果，查看返回类型。

```python
result = scheduler.download_job_result(job)
print(result.result_kind)
```

按需选择下表中的一种读法。设备分布和读出修正分布是否可用，取决于任务配置和设备实际返回的数据。

| 想读取的数据 | 读取方法 | 使用条件 |
| --- | --- | --- |
| 测量计数 | `result.get_counts()` | 结果包含计数 |
| 设备返回分布 | `result.get_provider_distribution()` | 设备返回有效分布，无需事先开启读出修正 |
| 读出修正分布 | `result.get_corrected_distribution()` | 修正分布入口（当前仅本源悟空系列真机已验证接入，需开启读出修正且返回有效修正分布） |
| 模拟器测量概率 | `result.primary_value` | `result.result_kind` 为 `probabilities` |

当前 SDK 的 `get_corrected_distribution()` 按本源格式解析修正分布。后续接入天衍等其他厂商时，是否提供误差修正或专属结果通道，以接入后的设备能力与实际返回为准；通用场景优先使用 `get_counts()` 或 `primary_value` 读取。修正权重可能略小于零，[查看实测对比](qubit-picking.html#corrected-read)。

遇到 `ResultChannelUnavailableError` 时，改用当前结果支持的读法即可。例如，全振幅或含噪模拟器返回概率时，直接读 `result.primary_value`，无需调用 `get_counts()`。

### 3.1 读取复数振幅 {#amplitudes}

部分振幅或单振幅模拟器返回 `amplitudes` 时，直接从原始输出读取指定基态的复数振幅，跳过上面的 `download_job_result(job)`。

```python
output = scheduler.download_job_output(job)
print(output["result"])
```

## 4. 浏览近期任务列表

任务按提交时的组织查询。单组织账号保留 `None`；多组织账号请填入[原任务所属组织](submission.html#wallet)的 `org_id`。若第一页没找到目标任务，可用 `page.pagination.next_cursor` 翻查下一页；若提交尚未建单（只有 `submission_id`、还没有 `job_id`），改用 `list_submissions()` 查看。

```python
organization_id = None  # 多组织账号改为原任务所属组织的 org_id
page = scheduler.list_jobs(organization_id=organization_id, limit=10)
for item in page.jobs:
    print(item.id, "|", item.name, "|", item.status, "|", item.submitted_at)

# 需要查更早的任务时，传下一页游标继续查询：
# if page.pagination.next_cursor:
#     next_page = scheduler.list_jobs(organization_id=organization_id, limit=10, cursor=page.pagination.next_cursor)

# 尚未生成 job_id 的待派发/排队提交，用 list_submissions 查看：
for sub in scheduler.list_submissions(limit=10).submissions:
    print(sub.submission_id, "|", sub.submission_status, "| job_id:", sub.job_id)
```

## 下一步

- [08 使用 Qiskit](qiskit.html)　使用 Qiskit 构造线路、批量采样或计算期望值。
- [13 真机选位与配置](qubit-picking.html#corrected-read)　查看同一次任务的原始计数与读出修正分布实测对比。
- [14 常见问题](troubleshooting.html)　排查常见报错与查看底层五步提交接口参考。
- [下载本页 Notebook（.ipynb）](sdk_user_guide_results.ipynb)
