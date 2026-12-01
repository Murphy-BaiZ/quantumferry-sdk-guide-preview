# Qiskit Primitives：Sampler 与 Estimator

在 Qiskit 2.x 中，除了直接调用 `backend.prepare(...)`，算法与变分实验通常使用 V2 Primitives 接口——**`QuantumSourceSampler`**（兼容 `SamplerV2`）与 **`QuantumSourceEstimator`**（兼容 `EstimatorV2`）。本页按**“先选接口，再从单线路学到多线路批量提交”**的顺序组织，分别把 `Sampler` 的基础与进阶、`Estimator` 的基础与进阶放在一起讲透。

**读完这一页，你能够**：

- 按实验目标快速选定 `Sampler`（统计位串计数）或 `Estimator`（估计观测量期望值）。
- 掌握 `Sampler` 的单线路采样与多 PUB 批量采样，按经典寄存器名读取计数、样本与本源修正分布，并理解样本展开顺序的含义。
- 掌握 `Estimator` 的单算符估计与多线路多项哈密顿量求和，读懂 `precision` 换算规则、`origin_corrected_distribution` 与 `stds=nan` 的含义。

**开始前**：已完成 [Qiskit 入门与示例](qiskit.html)，了解 `prepare()` 看报价与 `confirm()` 独立确认的两阶段流程。

## 1. 我该选 `Sampler` 还是 `Estimator`？

先看你的实验最终要回答哪一个问题：

| 对比维度 | `QuantumSourceSampler`（`SamplerV2`） | `QuantumSourceEstimator`（`EstimatorV2`） |
| --- | --- | --- |
| **它回答什么问题** | **“每个测量位串各出现了多少次？”** | **“某个泡利观测量 / 哈密顿量的期望值是多少？”** |
| **输入线路要求** | **必须包含**经典测量寄存器与 `measure` 指令 | **不加**终端 `measure`（由客户端按观测量自动附加测量基） |
| **每个 PUB 怎么写** | `qc` 或 `(qc, param_values, shots)` | `(qc_state, observable)` 或 `(qc_state, observable, param_values, precision)` |
| **采样控制与上限** | 传正整数 `shots`（受目标设备 `backend.max_shots` 上限约束） | 传目标精度 `precision`，按 `ceil(1 / precision**2)` 换算每测量组 `shots`（受 `backend.max_shots` 限制） |
| **从哪里读结果** | `result[i].data.<寄存器名>.get_counts()` | `result[i].data.evs.item()` 与 `result[i].data.stds.item()` |

下面先初始化本页共用的服务连接、筛出在线量子真机并获取目标 `backend`，同时构造**不带测量**的 `qc_state`（供第 3 节 `Estimator` 使用）和**带测量**的 `qc`（供第 2 节 `Sampler` 使用）。注意：本页后续 `configuration_data` 中的四项开关已在 `origin:WK_C180` 真机上验证；若你选用了其他型号真机，请先通过 `backend.configuration_schema` 核对该设备声明的可选字段：

```python
import os
from pprint import pprint

from qiskit import QuantumCircuit
from qiskit.quantum_info import SparsePauliOp
from quantum_source_qiskit import PreparedSubmissionReceipt, QuantumSourceService
from quantum_source_sdk import UnifiedResult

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
if not backend.is_hardware:
    raise ValueError(f"{backend.name!r} is not a hardware backend.")

# Unmeasured state-preparation circuit (for Estimator)
qc_state = QuantumCircuit(2)
qc_state.h(0)
qc_state.cx(0, 1)

# Measured circuit with classical register named "c" (for Sampler)
qc = QuantumCircuit(2, 2)
qc.compose(qc_state, inplace=True)
qc.measure([0, 1], [0, 1])
```

## 2. `Sampler`：统计每个位串出现了多少次

### 2.1 基础用法：单条线路采样并读取 `counts`

使用 `service.create_sampler(backend=backend, ...)` 创建采样器，传入带测量的 `[qc]` 获取报价单：

```python
sampler = service.create_sampler(
    backend=backend,
    organization_id=organization_id,
    name="bell-sampler",
)

sampler_prepared = sampler.prepare(
    [qc],
    shots=128,
    configuration_data={
        "mapping": True,
        "optimization": False,
        "amend_flag": 0,
        "use_cz_pattern": False,
    },
)

print("Submission IDs:", [item.preparation.id for item in sampler_prepared.submissions])
pprint(sampler_prepared.quote.to_dict())
```

> [!IMPORTANT]
> **运行下方确认格将正式提交 `Sampler` 真机任务并占用额度**；核对上方 `sampler_prepared.quote` 无误后再运行。

```python
sampler_job = sampler_prepared.confirm()
print("Platform job IDs:", sampler_job.platform_job_ids or "Pending dispatch")
```

确认后等待完成，并按**经典寄存器的名字**读取计数字典——上方 `QuantumCircuit(2, 2)` 默认创建的经典寄存器名为 `c`，因此通过 `sampler_result[0].data.c.get_counts()` 读取（若你用 `qc.measure_all()` 添加测量，默认寄存器名为 `meas`，届时改为 `.data.meas.get_counts()`）：

```python
if isinstance(sampler_job, PreparedSubmissionReceipt):
    sampler_job = sampler_prepared.recover()
    if isinstance(sampler_job, PreparedSubmissionReceipt):
        raise RuntimeError("Sampler submission is still dispatching; retry sampler_prepared.recover() later.")

sampler_result = sampler_job.result(timeout=300)
counts = sampler_result[0].data.c.get_counts()

print("Platform job IDs:", sampler_job.platform_job_ids)
print("Sampler counts:", counts)
print("Total shots:", sum(counts.values()))
```

`origin:WK_C180` 真机实测输出如下：

```text
Platform job IDs: ('<job_id>',)
Sampler counts: {'00': 59, '01': 5, '10': 1, '11': 63}
Total shots: 128
```

若遇到等待超时，保留原 `sampler_job` 稍后再次调用 `sampler_job.result(timeout=300)` 即可，切勿重新提交。

### 2.2 进阶用法：多条线路（多 PUB）分别指定 `shots`，读取样本与本源修正分布

`Sampler` 支持在一次 `prepare(...)` 中打包多个 PUB，并为每条线路单独指定不同的 `shots`。

下面在原有的 `Φ+` 线路 `qc` 旁再构造一条 `Ψ+ = (|01⟩ + |10⟩) / √2` 线路 `psi_qc`，并按 [Qiskit 设备能力与编译配置](capabilities-qiskit.html) 的方法检查、显式编译到固定物理位置（下方以 `origin:WK_C180` 的原生双比特门 `'cz'` 与位置 `(0, 9)` 为例）：

```python
two_qubit_gate = "cz"
physical_qubits = (0, 9)
if not (
    backend.capabilities.supports_execution_path("physical")
    and set(physical_qubits) <= set(backend.capabilities.available_qubits)
    and backend.target.instruction_supported(operation_name=two_qubit_gate, qargs=physical_qubits)
):
    raise ValueError(f"Physical pair {physical_qubits} does not currently support fixed {two_qubit_gate!r} execution.")

# Construct Psi+ state and its measured version
psi_state = qc_state.copy()
psi_state.x(1)

psi_qc = QuantumCircuit(2, 2)
psi_qc.compose(psi_state, inplace=True)
psi_qc.measure([0, 1], [0, 1])

# Explicitly lower both circuits onto physical qubits (0, 9)
phi_physical, psi_physical = backend.transpile(
    [qc, psi_qc],
    physical_qubits=physical_qubits,
    optimization_level=0,
)
print("Phi+ layout:", phi_physical.layout.final_index_layout())
print("Psi+ layout:", psi_physical.layout.final_index_layout())
```

接下来用 `(线路, 参数值, shots)` 三元组把两条线路放进同一个列表准备报价——`Φ+` 请求 `128` shots，`Ψ+` 请求 `256` shots，并开启局部读数修正与串扰抑制（`mapping=False, optimization=False, amend_flag=3, use_cz_pattern=True`）：

```python
batch_sampler = service.create_sampler(
    backend=backend,
    organization_id=organization_id,
    name="two-circuits-sampler",
)

batch_sampler_prepared = batch_sampler.prepare(
    [
        (phi_physical, None, 128),
        (psi_physical, None, 256),
    ],
    configuration_data={
        "mapping": False,
        "optimization": False,
        "amend_flag": 3,
        "use_cz_pattern": True,
    },
)

print("Submission IDs:", [item.preparation.id for item in batch_sampler_prepared.submissions])
pprint(batch_sampler_prepared.quote.to_dict())
```

在 `origin:WK_C180` 上，报价单自动汇总两条采样任务：`task_count: 2`、`total_shots: 384`（`128 + 256`）、`total_amount: '18.792'`。

> [!IMPORTANT]
> **运行下方确认格将一次提交 2 条真机采样任务并占用相应额度**。

```python
batch_sampler_job = batch_sampler_prepared.confirm()
print("Platform job IDs:", batch_sampler_job.platform_job_ids or "Pending dispatch")
```

结果返回后，`batch_sampler_result[0]` 和 `batch_sampler_result[1]` 严格按输入顺序对应 `Φ+` 与 `Ψ+`；同时可通过 `batch_sampler_job.backend_job.provider_outputs(timeout=300)` 取出两条底层任务的原始载荷，读取各自的本源修正分布：

```python
if isinstance(batch_sampler_job, PreparedSubmissionReceipt):
    batch_sampler_job = batch_sampler_prepared.recover()
    if isinstance(batch_sampler_job, PreparedSubmissionReceipt):
        raise RuntimeError("Batch Sampler is still dispatching; retry batch_sampler_prepared.recover() later.")

batch_sampler_result = batch_sampler_job.result(timeout=300)
phi_samples = batch_sampler_result[0].data.c
psi_samples = batch_sampler_result[1].data.c

print("Phi+ job IDs:", batch_sampler_result[0].metadata["platform_job_ids"])
print("Phi+ counts:", phi_samples.get_counts())
print("Phi+ first 8 bitstrings:", phi_samples.get_bitstrings()[:8])

print("Psi+ job IDs:", batch_sampler_result[1].metadata["platform_job_ids"])
print("Psi+ counts:", psi_samples.get_counts())
print("Psi+ first 8 bitstrings:", psi_samples.get_bitstrings()[:8])

phi_output, psi_output = batch_sampler_job.backend_job.provider_outputs(timeout=300)
print("Phi+ corrected distribution:", UnifiedResult.from_payload(phi_output).get_corrected_distribution())
print("Psi+ corrected distribution:", UnifiedResult.from_payload(psi_output).get_corrected_distribution())
```

`origin:WK_C180` 真机实测输出如下：

```text
Phi+ job IDs: ['<phi_job_id>']
Phi+ counts: {'01': 65, '11': 63}
Phi+ first 8 bitstrings: ['01', '01', '01', '01', '01', '01', '01', '01']
Psi+ job IDs: ['<psi_job_id>']
Psi+ counts: {'01': 131, '10': 1, '11': 124}
Psi+ first 8 bitstrings: ['01', '01', '01', '01', '01', '01', '01', '01']
Phi+ corrected distribution: {'01': 0.5023696, '11': 0.4976304}
Psi+ corrected distribution: {'01': 0.494618, '10': 0.1535809, '11': 0.3518011}
```

> [!NOTE]
> **位串顺序与样本展开说明**：
> - **位串与本次输出说明**：本次固定布局实测对 `Φ+` 得到 `{'01': 65, '11': 63}`，位串最右侧一位对应 `c[0]`。这是该次任务的输出记录；单次结果不足以定位与理想分布的偏差来源。
> - **`get_bitstrings()` 样本顺序**：上方前 8 个样本均为 `'01'`，是因为在 `Sampler` 路径下，`BitArray` 中的样本列表由插件根据整数计数直接展开生成（对应 `batch_sampler_result[0].metadata["sample_order"] == "counts_expansion"`），**不能据此还原真机逐次测量的真实时间顺序**。

## 3. `Estimator`：计算观测量的期望值

### 3.1 基础用法：单个泡利观测量与本源读数修正对照

现在计算双比特 Bell 态 `Φ+ = (|00⟩ + |11⟩) / √2` 在观测量 `ZZ`（即 `SparsePauliOp("ZZ")`）下的期望值（理想无噪理论值为 `+1.0`）。

把**未加测量**的 `qc_state` 和 `SparsePauliOp("ZZ")` 配成二元组传给 `estimator.prepare(...)`。在此版本 SDK 中，`precision` 按公式 `shots = ceil(1 / precision**2)` 换算为每个对易测量组的采样次数，例如下例中 **`precision=0.125` 对应每个测量组 `64` shots**：

```python
estimator = service.create_estimator(
    backend=backend,
    organization_id=organization_id,
    name="bell-estimator",
)

estimator_prepared = estimator.prepare(
    [(qc_state, SparsePauliOp("ZZ"))],
    precision=0.125,  # ceil(1 / 0.125**2) = 64 shots per measurement group
    configuration_data={
        "mapping": True,
        "optimization": False,
        "amend_flag": 0,
        "use_cz_pattern": False,
    },
)

print("Submission IDs:", [item.preparation.id for item in estimator_prepared.submissions])
pprint(estimator_prepared.quote.to_dict())
```

由于 `"ZZ"` 只需 1 个 Z 基测量组，在 `origin:WK_C180` 上报价单显示 `task_count: 1`、`total_shots: 64`、`total_amount: '3.252'`。

> [!IMPORTANT]
> **运行下方确认格将正式提交 `Estimator` 真机任务并占用额度**。

```python
estimator_job = estimator_prepared.confirm()
print("Platform job IDs:", estimator_job.platform_job_ids or "Pending dispatch")
```

从第 `0` 个 PUB 结果的 `pub.data.evs.item()` 读取标量期望值，并查看标准误 `pub.data.stds.item()` 与数据来源元数据：

```python
if isinstance(estimator_job, PreparedSubmissionReceipt):
    estimator_job = estimator_prepared.recover()
    if isinstance(estimator_job, PreparedSubmissionReceipt):
        raise RuntimeError("Estimator submission is still dispatching; retry estimator_prepared.recover() later.")

estimator_result = estimator_job.result(timeout=300)
pub = estimator_result[0]

print("Platform job IDs:", estimator_job.platform_job_ids)
print("ZZ expectation value:", pub.data.evs.item())
print("Result source:", pub.metadata.get("result_source", pub.metadata.get("counts_source")))
print("Standard error:", pub.data.stds.item())
```

**对照未开启修正（`amend_flag=0`）与开启本源修正（`amend_flag=1`）的输出差异**：

如果把上面 `configuration_data` 里的 `"amend_flag"` 从 `0` 改为 `1`（其余参数不变），返回字段会有两处关键变化。对照 `origin:WK_C180` 真机上的两组实测输出：

| 对比项 | 未开启修正（`amend_flag=0`） | 开启本源读数修正（`amend_flag=1`） |
| --- | --- | --- |
| **`pub.data.evs.item()`** | **`0.875`** | **约 `0.9971152`**（`0.9971152000000001`） |
| **结果来源字段** | `counts_source: 'provider'`（按原始整数计数归约） | `result_source: 'origin_corrected_distribution'`（按本源修正分布归约） |
| **`pub.data.stds.item()`** | `0.06051536478449089` | **`nan`** |

阅读这两组输出时请注意两点：

1. **为什么开启修正后 `stds` 是 `nan`？** 开启 `amend_flag=1` 或 `3` 后，`Estimator` 直接基于本源返回的误差修正分布（可能含带符号修正权重）计算期望值；在硬件未提供修正后协方差模型的情况下，无法严谨计算采样标准误，因此 SDK 如实填入 `nan`（`metadata["standard_error_status"] == "unavailable_for_corrected_distribution"`），表示**此次没有可用标准误**。
2. **客观评估修正效果**：单测量组仅 `64` shots 时统计涨落较大；**仅凭两次单次实测结果，不足以得出“开启读数修正总能改善精度”的普遍结论**，实际科研中应结合多次重复实验与物理比特校准状态综合评估。

### 3.2 进阶用法：多线路多项 Pauli 哈密顿量求和

在变分算法或多态能量对比中，常常需要给不同量子态分别绑定一个包含多项泡利算符的哈密顿量。

下面对未加测量的 `qc_state`（`Φ+`）与 `psi_state`（`Ψ+`）做一次本地逻辑门级编译（`optimization_level=1` 是本地 Qiskit 参数），再分别为它们定义多项加权哈密顿量 `h_phi` 与 `h_psi`：

- 对 `Φ+`：`h_phi = 0.5 ZZ + 0.25 XX + 0.25 XZ + 0.125 IZ`，理想无噪理论期望值 `⟨H_Φ⟩ = 0.75`。
- 对 `Ψ+`：`h_psi = 0.3 ZZ + 0.2 XX - 0.1 ZI`，理想无噪理论期望值 `⟨H_Ψ⟩ = -0.10`。
- 两条线路期望值的**理论和为 `0.75 + (-0.10) = 0.65`**。

```python
psi_state = qc_state.copy()
psi_state.x(1)

phi_logical, psi_logical = backend.transpile(
    [qc_state, psi_state],
    optimization_level=1,
)

h_phi = (
    0.5 * SparsePauliOp("ZZ")
    + 0.25 * SparsePauliOp("XX")
    + 0.25 * SparsePauliOp("XZ")
    + 0.125 * SparsePauliOp("IZ")
)
h_psi = (
    0.3 * SparsePauliOp("ZZ")
    + 0.2 * SparsePauliOp("XX")
    - 0.1 * SparsePauliOp("ZI")
)

batch_estimator = service.create_estimator(
    backend=backend,
    organization_id=organization_id,
    name="two-hamiltonians-estimator",
)

batch_estimator_prepared = batch_estimator.prepare(
    [
        (phi_logical, h_phi),
        (psi_logical, h_psi),
    ],
    precision=0.125,  # 64 shots per commuting measurement group
    configuration_data={
        "mapping": True,
        "optimization": True,
        "amend_flag": 1,
        "use_cz_pattern": False,
    },
)

print("Submission IDs:", [item.preparation.id for item in batch_estimator_prepared.submissions])
pprint(batch_estimator_prepared.quote.to_dict())
```

在 `origin:WK_C180` 上，报价单汇总为 `task_count: 5`、`total_shots: 320`、`total_amount: '16.260'`：这是因为 Qiskit 自动按逐比特对易关系把 `h_phi` 拆成 `3` 个测量组、把 `h_psi` 拆成 `2` 个测量组，共 `5` 条测量线路，每条 `64` shots。

> [!IMPORTANT]
> **运行下方确认格将一次确认全部 5 个测量组任务并占用相应额度**。

```python
batch_estimator_job = batch_estimator_prepared.confirm()
print("Platform job IDs:", batch_estimator_job.platform_job_ids or "Pending dispatch")
```

读取结果时注意：**每个 PUB 的 `evs` 已经是本条线路内各项 Pauli 期望值乘上系数后的加权总和**，最后只需把两个 PUB 的标量结果直接相加：

```python
if isinstance(batch_estimator_job, PreparedSubmissionReceipt):
    batch_estimator_job = batch_estimator_prepared.recover()
    if isinstance(batch_estimator_job, PreparedSubmissionReceipt):
        raise RuntimeError("Batch Estimator is still dispatching; retry batch_estimator_prepared.recover() later.")

batch_estimator_result = batch_estimator_job.result(timeout=300)
phi_pub, psi_pub = batch_estimator_result

phi_energy = phi_pub.data.evs.item()
psi_energy = psi_pub.data.evs.item()

print("Phi+ <H_Phi>:", phi_energy, "| Job IDs:", phi_pub.metadata["platform_job_ids"])
print("Psi+ <H_Psi>:", psi_energy, "| Job IDs:", psi_pub.metadata["platform_job_ids"])
print("Measured sum:", phi_energy + psi_energy, "| Ideal theoretical sum: 0.65")
print("Result sources:", phi_pub.metadata["result_source"], psi_pub.metadata["result_source"])
```

`origin:WK_C180` 真机实测输出如下：

```text
Phi+ <H_Phi>: 0.7551572125 | Job IDs: ['<phi_job_id_1>', '<phi_job_id_2>', '<phi_job_id_3>']
Psi+ <H_Psi>: -0.10368131999999994 | Job IDs: ['<psi_job_id_1>', '<psi_job_id_2>']
Measured sum: 0.6514758925 | Ideal theoretical sum: 0.65
Result sources: origin_corrected_distribution origin_corrected_distribution
```

- 第一个 PUB 实测 `⟨H_Φ⟩ = 0.7551572125`（理论值 `0.75`）；第二个 PUB 实测 `⟨H_Ψ⟩ ≈ -0.10368132`（理论值 `-0.10`）；
- **两个标量相加的实测和为 `0.6514758925`，理论和为 `0.65`**。

> [!TIP]
> **等待、取消与跨会话恢复提醒**：`PrimitiveJob` 在本机后台等待平台结果并归约 `BitArray` 或 `evs/stds`，读取期间请保持 Notebook 内核与 `service` 开启。单次 `result(timeout=300)` 超时后直接再次调用原 `job.result(timeout=300)` 即可（待发阶段同样支持调用 `job.cancel()` 申请取消）；若内核已关闭，无法自动重建完整 `PrimitiveResult`，但仍可凭保存的 `platform_job_ids` 或 `submission_ids` 通过 Core 接口下载各底层测量任务的原始结果（见 [任务查询与分页](job-query.html)）。

*(衔接本源云模拟器提示：若在关闭连接前还想把上述线路发往本源云模拟器，导入 `from qiskit import qasm2` 后——**全振幅与含噪模拟导出带测量的 `qasm2.dumps(qc).encode("utf-8")`**，**部分振幅与单振幅模拟导出不带测量的 `qasm2.dumps(qc_state).encode("utf-8")`**，即可通过 `service.scheduler` 按 [Core 设备配置](capabilities-core.html) 的模拟机流程提交；若已关闭 `service`，新建 `SchedulerClient()` 即可。)*

实验全部完成后，关闭服务连接：

```python
service.close()
```

## 下一步

- 查看本源四类云模拟器的 `configuration_data["simulator"]` 参数与结果读取方法：前往 [Core 设备配置](capabilities-core.html)。
- 回看逻辑线路与固定物理布局的门集/选位检查：前往 [Qiskit 设备能力与编译配置](capabilities-qiskit.html)。
- 等待超时或跨会话按编号找回历史任务：前往 [任务查询与分页](job-query.html)。

## 下载本页 Jupyter Notebook

收录本页 `Sampler`（基础与多 PUB 进阶）和 `Estimator`（基础与多哈密顿量进阶）完整示例（所有代码格已清空输出，确认格均单独拆分）。

[下载《Qiskit Primitives》Notebook（.ipynb）](sdk_user_guide_qiskit_primitives.ipynb)
