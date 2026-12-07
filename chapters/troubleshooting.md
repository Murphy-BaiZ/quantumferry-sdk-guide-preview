# 常见问题

本页集中汇总实验等待超时、提交回执恢复、常见异常排查，以及底层五步协议速查表。

## 1. 等待超时或中断后如何找回原任务（切勿重提）

等待超时仅表示本次等待结束。请先用原提交编号查询状态。重复准备并确认任务可能产生第二笔费用。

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
- **只拿到 `PreparedSubmissionReceipt`**　用 `prepared.recover()` 查询原提交。整批线路都已建单或进入 `queued`、`submitting` 后，就能用返回的任务对象等待结果，无需等厂商返回任务编号。如果仍是回执或查询报错，保留原提交编号，稍后再查。查询不会补发尚未提交的线路。
- **内核已重启、`job` 变量丢失**：通过 `service.scheduler` 按保存的 `submission_id` 或 `job_id` 拉回结果。
- **排队期撤回**：任务仍在平台 `"queued"` 阶段时可调 `job.cancel()` 取消并释放额度（已被设备受理则抛出 `JobNotCancelableError`）。

```python
from quantum_source_qiskit import PreparedSubmissionReceipt, QuantumSourceService

service = QuantumSourceService(currency="OPEN")

# 场景 A：Backend 确认后只有回执，仍在原会话中
# recovered = prepared.recover()
# if not isinstance(recovered, PreparedSubmissionReceipt):
#     print(recovered.result(timeout=300).get_counts())

# 场景 B：内核重启后凭保存的 submission_id 找回单条任务的计数
# record = service.scheduler.wait_for_submission("<saved_submission_id>", timeout_seconds=300)
# print(service.scheduler.download_job_result(record).get_counts())
```

Sampler 和 Estimator 分别用 `prepared_sampler.recover()` 和 `prepared_est.recover()` 恢复。拿到任务对象后，按[第 09 章](qiskit-primitives.html)读取采样计数或期望值。

### 1.3 PennyLane 插件恢复与排队取消写法 {#pennylane-recover}

- **同一会话已有 `job` 超时**：稍后直接对**同一个 `job`** 再次调用 `job.result(timeout=300)`。
- **确认过程中断**：用原有的 `prepared.recover()` 查询已尝试提交的任务（不会补发未提交的任务）；全部子任务就绪后调用 `.result(timeout=300)` 还原测量值。若仍有未提交的子任务，可能抛出 `BatchSubmissionPendingError`，可核对其中的 `attempted_preparation_ids` 与 `unsubmitted_preparation_ids`。
- **内核已重启、`job` 变量丢失**：新建已认证的 `SchedulerClient`，凭准备阶段保存的 `submission_ids`，对已尝试的原提交先用 `get_submission(sid)` 查状态，适合等待时用 `scheduler.wait_for_submission(sid, timeout_seconds=300)`，成功后再 `download_job_result(record)` 拉回底层结果。只保存了任务编号时用 `wait_for_job`。
- **排队期撤回**：任务仍在平台 `"queued"` 阶段时可调用 `dev.cancel_job(submission_id)` 申请取消。

扫描前请保留参数顺序和本次打印的提交编号。原对象仍在时，SDK 可以按原顺序还原测量结果。内核重启后，可以凭编号查回各条底层任务。一个参数可能拆成多条测量任务，请同时保留线路和测量设置，别把每个提交编号直接当成一个参数点。当前没有仅凭编号就能重建原始 PennyLane 批次的公开入口，也不要为恢复结果重新提交。

```python
# 场景 A：仍在原会话中，查询已尝试提交的批次并等待结果
# recovered_job = prepared.recover()
# print(recovered_job.submission_ids, recovered_job.platform_job_ids)
# print(recovered_job.result(timeout=300))

# 场景 B：内核重启后，用保存的单个 submission_id 找回底层结果
# from quantum_source_sdk import SchedulerClient
# scheduler = SchedulerClient()
# record = scheduler.wait_for_submission("<saved_submission_id>", timeout_seconds=300)
# print(scheduler.download_job_result(record).get_counts())
```

## 2. 常见报错与排查速查

| 遇到的报错或现象 | 原因 | 解决办法 |
| --- | --- | --- |
| `ResultChannelUnavailableError` | 对全振幅/含噪模拟器调了 `get_counts()`，或未开启 `amend_flag=1/3` 就调了 `get_corrected_distribution()` | 模拟器概率结果改读 `result.primary_value`；部分/单振幅改调 `download_job_output(job)["result"]` |
| `ValueError: Logical lowering requires an advertised supported input gate set.` | 当前设备没有声明 Qiskit 可识别的输入门 | 核对设备类型和 `backend.capabilities.supported_gates`。使用云模拟器时，参阅[第 10 章的 Core 提交方法](qiskit-config.html#cloud-sim)。 |
| 提示需要指定 `organization_id` | 当前账号归属于多个组织，无法自动唯一推断扣费组织 | 先调 `scheduler.management.list_user_organizations()` 查看并显式传入 `organization_id` |
| `ValueError: 报价已过期...` | `prepare` 后未及时 `confirm`，超过了报价单的 `expires_at_utc` | 原准备记录未扣费，重新调用 `prepare_submission` / `.prepare(...)` 生成新报价即可。已经尝试确认的提交，先按原编号查询 |
| `backend capability snapshot ... expired` | Notebook 之前查到的设备能力清单已超过有效期（`valid_until_utc`）。例如早上取得的 Backend 记录了可用比特、支持的门和有效时间，下午再用时可能已到期，即使设备没有变化也可能触发 | 重新获取设备信息，再准备尚未提交的线路。Qiskit 用 `backend = service.return_backend("<hardware_short_code>")`，沿用原设备短码和必要的自定义配置，重新检查布局。这不是账号、密钥或设备本身失效，也不同于上一行的报价过期 |
| 报错提示使用了 `optimization_level` 或 `execution_options` | 沿用了已废弃的旧版嵌套字段名 | 将设备支持的布尔/枚举开关直接平铺写入 `configuration_data`（见 [设备与配置](devices.html)） |
| `JobNotCancelableError` / `BatchCancellationError` | 单条任务已发往上游量子设备，或批量撤回中部分项无法取消 / 请求超时 | 单条已派发任务沿原编号等待结果；批量报 `BatchCancellationError` 时先看 `cancelled_ids` 和 `failures`，再按原编号核实未确认项 |

## 3. 参考：底层五步提交接口速查（`SchedulerClient`）

一般使用 [`prepare_submission()` 和 `confirm()`](submission.html#confirm) 即可。自行对接调度系统时，按下面五步调用。第 1 至 3 步只准备报价，第 4 步才确认提交。

| 步骤 | `SchedulerClient` 方法 | 操作与返回值 |
| --- | --- | --- |
| 1. 上传线路 | `upload_job_input(...)` | 传入 `file_content`（字节）或 `file_path`，二选一。返回 `upload_endpoint_id`。 |
| 2. 请求报价 | `prepare_job(request)` | 用 `JobPreparationCreate` 传入 `organization_id`、`backend_class_id`、`name`、`upload_endpoint_id`、`job_subcategory_id` 和 `shots`。按需设置 `currency`。本版新任务使用 `execution_plan="public"` 和 `queue_priority="stand"`。保存返回对象的 `id`，记为 `prep_id`。 |
| 3. 查询报价 | `get_preparation_result(prep_id)` | 每次只查一次。检查 `result.status.casefold()`，为 `"completed"` 时选择报价，为 `"failed"` 时查看 `result.message` 并停止。其他状态间隔一段时间再查，并设置等待上限。 |
| 4. 确认提交 | `create_job(request)` | 核对金额、钱包和有效期后，按下方字段构造 `JobCreate`，只提交一次。返回 `JobRead` 或 `SubmissionReceipt`。 |
| 5. 等待结果 | `wait_for_submission(prep_id, timeout_seconds=300)` | 沿用第 2 步的编号。任务完成后按[第 07 章](results.html#read-results)读取结果。超时或受理状态不明时，保留编号继续查询，切勿重复提交。 |

**第 3 步如何选报价**　`result.quote` 是列表。按执行方案和钱包选出 `plan`，再从 `plan.queue_priorities` 中选出对应的队列 `priority`。找不到匹配项时先停止，避免默认使用第一项。

**第 4 步如何填写 `JobCreate`**　仅在接受该报价后使用以下字段。

| 字段 | 取值 |
| --- | --- |
| `job_preparation_id`、`organization_id` | `prep_id`、`result.organization_id` |
| `execution_plan_id`、`queue_priority_id` | `plan.execution_plan_id`、`priority.queue_priority_id` |
| `accepted_quote_id`、`accepted_quote_hash` | 同一份报价的 `plan.quote_id`、`plan.quote_hash` |
| `confirm_hardware` | 确认提交时设为 `True` |

## 下一步

- [15 API 速查参考](api-reference.html)　按 Core、Qiskit、PennyLane 快速检索常用类、方法与默认参数。
- [16 版本更新说明](release-notes.html)　查看当前 SDK 版本的接口变更与更新记录。
- [下载本页 Notebook（.ipynb）](sdk_user_guide_troubleshooting.ipynb)
