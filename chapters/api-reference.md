# API 速查参考

本页按 **Core SDK**、**Qiskit 插件**、**PennyLane 插件** 三大入口，汇总日常开发最常用的公开类、方法与默认参数（基于当前发布包 `0.4.16+20261116.pennylanealigned`）。点击右侧链接可直达对应操作教程。

## 1. Core SDK（`quantum_source_sdk`） {#core-api}

### 1.1 客户端、账号与钱包

| 类 / 方法 | 常用参数（含示例值） | 作用与对应章节 |
| --- | --- | --- |
| `SchedulerClient(...)` | `currency="OPEN"`（可选 `"FULL"`），默认读取环境变量 | 创建调度客户端，见[02 安装与认证](setup.html#env-vars) |
| `scheduler.management.list_backend_classes(...)` | `limit=50` | 列出账号可见的真机与云模拟器目录，见[05 设备与配置](devices.html#list-devices) |
| `scheduler.management.list_user_organizations(...)` | `limit=20` | 查看账号所属组织及 `org.id`，见[06 报价与提交](submission.html#wallet) |
| `scheduler.management.get_credit_balance(org_id)` | `organization_id: str` | 查询该组织 `OPEN` / `FULL` 钱包的 `available` 与 `reserved` 余额，见[06 报价与提交](submission.html#wallet) |

### 1.2 设备能力与配置

| 函数 / 方法 | 常用参数（含示例值） | 作用与对应章节 |
| --- | --- | --- |
| `scheduler.get_backend_class(backend_id)` | 设备短码字符串 | 获取单台设备的详情与 `configuration_schema`，见[05 设备与配置](devices.html#list-devices) |
| `get_capabilities(backend_id, scheduler=...)` | 来自 `quantum_source_sdk.backends` | 获取在线物理比特 `available_qubits`、拓扑 `topology.coupling_map` 与执行路径支持，见[05 设备与配置](devices.html#physical-qubits) |
| `compiler_configuration_schema(resource, ...)` | `include_execution_paths=True`（来自 `execution_options`） | 查看设备支持的编译与误差缓解配置项，见[05 设备与配置](devices.html#list-devices) |

### 1.3 报价、提交与取消

| 类 / 方法 | 常用参数（含示例值） | 作用与对应章节 |
| --- | --- | --- |
| `JobSubmissionConfig(...)` | `backend_class_id`、`name`、`shots`、`input_format`、`organization_id=None`、`configuration_data=None` | 定义单条任务配置，见[06 报价与提交](submission.html#wallet) |
| `scheduler.prepare_submission(config, ...)` | `file_content=bytes` 或 `file_path=str`（二选一） | 上传线路并获取报价（不扣费），返回 `prepared`，见[06 报价与提交](submission.html#confirm) |
| `scheduler.prepare_submissions(configs, ...)` | `file_contents=[...]` | 一次准备多条线路并获取整批报价，见[06 报价与提交](submission.html) |
| `prepared.confirm(...)` | `wait=True` | 确认接受报价并提交；`wait=False` 时异步返回，见[06 报价与提交](submission.html#confirm) |
| `scheduler.cancel_submission(submission_id)` | 准备阶段保存的 `submission_id` | 撤回仍处于 `"queued"` 状态的排队提交，见[07 查询与结果](results.html#resume) |

### 1.4 查询与结果读取

| 方法 / 属性 | 常用参数（含示例值） | 作用与对应章节 |
| --- | --- | --- |
| `scheduler.get_submission(submission_id)` | `preparation_id: str` | 单次查看提交派发状态与 `job_id`，见[07 查询与结果](results.html#resume) |
| `scheduler.wait_for_submission(submission_id, ...)` | `timeout_seconds=None, wait_for_completion=True` | 等待提交完成并返回 `JobRead`，见[07 查询与结果](results.html#resume) |
| `scheduler.list_submissions(...)` | `limit=50, cursor=None` | 列出待派发/排队提交记录（含未生成 `job_id` 的记录），支持 `pagination.next_cursor` 翻页，见[07 查询与结果](results.html) |
| `scheduler.get_job(job_id)` | `job_id: str` | 按 `job_id` 单次查询任务状态，见[07 查询与结果](results.html#resume) |
| `scheduler.wait_for_job(job_id, ...)` | `timeout_seconds=None`（如 `300`） | 按 `job_id` 等待任务进入最终状态，见[07 查询与结果](results.html#resume) |
| `scheduler.list_jobs(...)` | `organization_id=None, limit=20, cursor=None, status=None` | 按组织浏览历史任务列表，支持 `pagination.next_cursor` 翻页，见[07 查询与结果](results.html) |
| `scheduler.download_job_result(job)` | `JobRead` | 下载统一类型化结果对象 `UnifiedResult`，见[07 查询与结果](results.html#read-results) |
| `scheduler.download_job_output(job)` | `JobRead` | 下载原始输出 JSON（部分振幅/单振幅模拟器读取 `output["result"]`），见[07 查询与结果](results.html#amplitudes) |
| `result.get_counts()` / `result.primary_value` | `UnifiedResult` 方法/属性 | 读取原始整数计数或主通道结果（如模拟器概率），见[07 查询与结果](results.html#read-results) |
| `result.get_provider_distribution()` / `get_corrected_distribution()` | `UnifiedResult` 方法 | 读取设备分布或读出修正分布（视设备与配置而定），见[07 查询与结果](results.html#read-results) |

---

## 2. Qiskit 插件（`quantum_source_qiskit`） {#qiskit-api}

| 类 / 方法 / 属性 | 常用参数（含示例值） | 作用与对应章节 |
| --- | --- | --- |
| `QuantumSourceService(...)` | `currency="OPEN"`（可选 `"FULL"`） | 创建 Qiskit 服务入口，内部持有 `service.scheduler`，见[08 使用 Qiskit](qiskit.html#devices) |
| `service.backends(...)` | `online=True, name=None, device_type=None` | 列出可用设备字典列表，见[08 使用 Qiskit](qiskit.html#devices) |
| `service.return_backend(name, ...)` | 设备短码字符串 | 按短码获取 `Backend` 对象（云模拟器推荐走第 10 章 Core 方式），见[08 使用 Qiskit](qiskit.html#devices) |
| `backend.capabilities` / `backend.configuration_schema` | 只读属性 | 查看设备在线比特、拓扑、门集与可调配置能力，见[10 映射与编译](qiskit-config.html) |
| `backend.transpile(circuits, ...)` | `physical_qubits=[q0, q1]` | 本地转译并对比门深（不联网、不扣费），见[13 真机选位与配置](qubit-picking.html#qiskit-physical) |
| `backend.prepare(circuits, ...)` | `shots=..., organization_id=None, name=..., physical_qubits=None, configuration_data=None` | 准备单条或多条线路报价（不扣费），见[08 使用 Qiskit](qiskit.html#backend) |
| `service.create_sampler(...)` | `backend=..., organization_id=None` | 创建 V2 `Sampler`；调用 `sampler.prepare(pubs, shots=...)` 报价，见[09 采样与期望值](qiskit-primitives.html#sampler) |
| `service.create_estimator(...)` | `backend=..., organization_id=None` | 创建 V2 `Estimator`；调用 `estimator.prepare(pubs, precision=0.1)` 报价，见[09 采样与期望值](qiskit-primitives.html#estimator) |
| `prepared.confirm()` / `prepared.recover()` | 无必填参数 | `confirm()` 确认提交；仅收到 `PreparedSubmissionReceipt` 时用 `recover()` 只读查询原提交，见[08 使用 Qiskit](qiskit.html#recover) |
| `job.result(...)` / `job.provider_outputs(...)` | `timeout=300`（默认 `None`） | 等待并读取结果；Backend 任务另支持 `provider_outputs()` 解析厂商原始输出（Sampler/Estimator 无此方法），见[13 真机选位与配置](qubit-picking.html#corrected-read) |
| `job.cancel()` | 无参数 | 申请撤回仍处于排队阶段的任务，见[14 常见问题](troubleshooting.html) |

---

## 3. PennyLane 插件（`quantum_source_pennylane`） {#pennylane-api}

| 函数 / 方法 / 属性 | 常用参数（含示例值） | 作用与对应章节 |
| --- | --- | --- |
| `qml.device("quantum_source.device", ...)` | `wires=..., backend=..., scheduler=..., organization_id=None, auto_approve_quote=False, configuration_data=None` | 创建 PennyLane 设备；**手动核价需显式传 `auto_approve_quote=False`**（省略时直接调 QNode 默认自动批准），见[11 使用 PennyLane](pennylane.html#device) |
| `dev.provider_capabilities` | 只读属性 | 查询当前真机在线比特 `available_qubits` 与耦合边，见[13 真机选位与配置](qubit-picking.html#pennylane-physical) |
| `dev.prepare(tape_or_tapes, ...)` | `physical_qubits=None, initial_layout=None, configuration_data=None` | 为单条 QNode `tape` 或参数扫描列表生成报价（不扣费），见[11 使用 PennyLane](pennylane.html)、[12 测量与参数扫描](pennylane-measurements.html) |
| `prepared.confirm()` / `prepared.recover()` | 无必填参数 | 确认提交，或确认中断后只读恢复已尝试提交的批次，见[14 常见问题](troubleshooting.html#pennylane-recover) |
| `job.result(...)` / `job.platform_results(...)` | `timeout=300` | 按原测量定义与参数顺序还原结果，或返回按底层任务排列的 `tuple[UnifiedResult, ...]`，见[12 测量与参数扫描](pennylane-measurements.html)、[13 真机选位与配置](qubit-picking.html#corrected-read) |
| `dev.cancel_job(submission_id)` | `submission_id: str` | 申请撤回仍处于 `"queued"` 状态的提交，见[14 常见问题](troubleshooting.html#pennylane-recover) |

## 下一步

- [14 常见问题](troubleshooting.html)　查看超时恢复、回执排查与底层五步提交接口。
- [16 版本更新说明](release-notes.html)　查看当前 SDK 版本的接口变更与更新记录。
- [下载本页 Notebook（.ipynb）](sdk_user_guide_api_reference.ipynb)
