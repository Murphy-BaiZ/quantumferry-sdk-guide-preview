# 常见问题

本页集中汇总实验等待超时、提交回执恢复、常见异常排查，以及底层五步协议速查表。

## 1. 等待超时或中断后如何找回原任务（切勿重提）

无论在 Core 还是 Qiskit 中，遇到 `TimeoutError` **只代表本地停止了等待**，云端任务仍在排队或运行。**切勿重跑 `prepare + confirm`**（否则会新建重复任务并双倍扣费），请按手头持有的对象恢复：

### 1.1 Core SDK 恢复写法

按准备阶段保存的 `submission_id`（或设备已受理后的 `job_id`）只读等待任务完成，再按设备返回的数据类型读取结果（更多分布与复数振幅读法见[07 查询与结果](results.html#read-results)）：

```python
from quantum_source_sdk import ResultKind, SchedulerClient

scheduler = SchedulerClient()

# 传入准备阶段保存的 submission_id（若已有 job_id 也可换用 wait_for_job("<job_id>")）
# job = scheduler.wait_for_submission("<saved_submission_id>", timeout_seconds=300)
# result = scheduler.download_job_result(job)
# if result.result_kind == ResultKind.COUNTS:
#     print("Counts:", result.get_counts())          # 真机返回整数测量计数
# else:
#     print("Primary value:", result.primary_value)  # 全振幅/含噪模拟器返回概率
```

### 1.2 Qiskit 插件恢复与排队取消写法

- **同一会话已有 `job` 超时**：稍后直接对**同一个 `job`** 再次调用 `job.result(timeout=300)`。
- **确认时返回了回执 `PreparedSubmissionReceipt`**（多见于平台异步排队或批量部分派发）：调用只读方法 `prepared.recover()` 找回任务句柄，绝不会重复发任务。
- **内核已重启、`job` 变量丢失**：通过 `service.scheduler` 按保存的 `submission_id` 或 `job_id` 拉回结果。
- **排队期撤回**：任务仍在平台 `"queued"` 阶段时可调 `job.cancel()` 取消并释放额度（已被设备受理则抛出 `JobNotCancelableError`）。

```python
from quantum_source_qiskit import PreparedSubmissionReceipt, QuantumSourceService

service = QuantumSourceService(currency="OPEN")

# 场景 A：确认返回 PreparedSubmissionReceipt 时只读恢复（会话内）
# recovered = prepared.recover()
# if not isinstance(recovered, PreparedSubmissionReceipt):
#     print(recovered.result(timeout=300).get_counts())

# 场景 B：内核重启后凭保存的 submission_id 或 job_id 找回计数
# record = service.scheduler.wait_for_submission("<saved_submission_id>", timeout_seconds=300)
# print(service.scheduler.download_job_result(record).get_counts())
```

## 2. 常见报错与排查速查

| 遇到的报错或现象 | 原因 | 解决办法 |
| --- | --- | --- |
| `ResultChannelUnavailableError` | 对全振幅/含噪模拟器调了 `get_counts()`，或未开启 `amend_flag=1/3` 就调了 `get_corrected_distribution()` | 模拟器概率结果改读 `result.primary_value`；部分/单振幅改调 `download_job_output(job)["result"]` |
| `ValueError: Logical lowering requires an advertised supported input gate set` | 在 Qiskit `return_backend` 中误填了云模拟器短码（模拟器门集列表为空） | Qiskit `Backend` / Primitives 只选 `is_hardware=True` 的真机；跑云模拟器用 `qasm2.dumps(qc)` 交 Core（见 [映射与编译](qiskit-config.html)） |
| 提示需要指定 `organization_id` | 当前账号归属于多个组织，无法自动唯一推断扣费组织 | 先调 `scheduler.management.list_user_organizations()` 查看并显式传入 `organization_id` |
| `ValueError: 报价已过期...` | `prepare` 后未及时 `confirm`，超过了报价单的 `expires_at_utc` | 原准备记录未扣费，重新调用 `prepare_submission` / `.prepare(...)` 生成新报价即可 |
| 报错提示使用了 `optimization_level` 或 `execution_options` | 沿用了已废弃的旧版嵌套字段名 | 将设备支持的布尔/枚举开关直接平铺写入 `configuration_data`（见 [设备与配置](devices.html)） |
| `JobNotCancelableError` / `BatchCancellationError` | 调取消时任务已发往上游量子设备执行 | 无法撤回已派发任务，沿原编号等待结果即可 |

## 3. 参考：底层五步提交接口速查（`SchedulerClient`）

高层 `prepare_submission` + `confirm` 内部封装了以下 5 个底层网关方法；仅在自行对接调度系统或定制流水线时按序调用：

| 顺序 | `SchedulerClient` 方法 | 关键入参 | 返回与作用 |
| --- | --- | --- | --- |
| 1 | `upload_job_input(...)` | `file_content` 或 `file_path`、`execution_plan="public"` | 上传 QASM 源码，返回 `upload_endpoint_id` |
| 2 | `prepare_job(request)` | `JobPreparationCreate`（含设备、组织、`shots`、`upload_endpoint_id`、`currency`） | 发起计价请求，返回准备记录 `id` |
| 3 | `get_preparation_result(prep_id)` | 步骤 2 的 `id` | 轮询至状态为 `"ready"`，从 `result.quote` 取出 `quote_id` 与 `quote_hash` |
| 4 | `create_job(request)` | `JobCreate`（携带 `job_preparation_id`、`accepted_quote_id`、`accepted_quote_hash`） | 锁定报价正式提交，返回 `JobRead` 或 `SubmissionReceipt` |
| 5 | `wait_for_submission(prep_id)` | 步骤 2 的 `id` | 等待排队与计算完成，随后调 `download_job_result(job)` 取结果 |

## 下一步

- [15 版本更新说明](release-notes.html)　查看当前 SDK 版本的接口变更与更新记录。
- [下载本页 Notebook（.ipynb）](sdk_user_guide_troubleshooting.ipynb)
