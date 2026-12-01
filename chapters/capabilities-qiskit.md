# Qiskit 设备能力与编译配置

跑通第一条线路后，本页教你清晰、简单地配置所需的真机能力：按实验目标选择**逻辑比特路径（`logical`）**或**固定物理比特路径（`physical`）**，按结果需求选择算**测量计数（`counts`）**或**观测量期望值**，并配好对应的真机开关。

**读完这一页，你能够**：

- 查询在线设备列表，读取目标真机的支持路径、门集与 `configuration_schema` 可调字段。
- 快速决定走**逻辑线路（`logical`）**还是**固定物理布局（`physical`）**，以及选哪个接口算**测量计数**或**期望值**。
- 分清本地 `backend.transpile(..., optimization_level=...)` 与云端 `configuration_data["optimization"]` 的区别。
- 在固定物理布局前，按设备 `Target` 核对可用物理比特与原生双比特门连接。

**开始前**：已完成 [Qiskit 入门与示例](qiskit.html) 的环境安装与认证配置。

## 1. 查看在线设备与可调配置字段

连接 `QuantumSourceService` 后，先用 `service.backends(online=True)` 查看在线设备并筛出量子真机（`is_hardware` 为 `True`），再填入目标真机的 `short_code` 获取 `backend`，查看它支持的比特路径与可调配置项：

```python
import os
from pprint import pprint

from quantum_source_qiskit import QuantumSourceService

service = QuantumSourceService(currency="OPEN")
organization_id = os.getenv("QUANTUM_SOURCE_ORGANIZATION_ID") or None

# Display online directory and filter hardware short_codes
devices = service.backends(online=True)
print(devices)
print("Online hardware:", [item["short_code"] for item in devices if item.get("is_hardware")])

backend_code = os.getenv("QUANTUM_SOURCE_BACKEND") or input("Hardware short_code: ").strip()
backend = service.return_backend(
    backend_code,
    config={"auto_approve_quote": False},
)
if not backend.is_hardware:
    raise ValueError(f"{backend.name!r} is not a hardware backend; see capabilities-core.html for cloud simulators.")

print("Hardware:", backend.is_hardware, "| Max shots:", backend.max_shots)
print("Available qubits count:", len(backend.available_qubits))
print("Supports logical:", backend.capabilities.supports_execution_path("logical"))
print("Supports physical:", backend.capabilities.supports_execution_path("physical"))
pprint(backend.configuration_schema.get("properties", {}))
```

在 `origin:WK_C180` 真机上，`backend.configuration_schema.get("properties", {})` 返回如下四项可调开关：

```text
{'amend_flag': {'default': 1, 'enum': [0, 1, 3], 'type': 'integer'},
 'mapping': {'default': True, 'enum': [False, True], 'type': 'boolean'},
 'optimization': {'default': True, 'enum': [False, True], 'type': 'boolean'},
 'use_cz_pattern': {'default': False, 'enum': [False, True], 'type': 'boolean'}}
```

配置前记住两条基本规则：

1. **四个字段都平铺写在 `configuration_data` 字典里**（如 `{"mapping": True, "optimization": False, "amend_flag": 1, "use_cz_pattern": True}`），不要额外套一层子字典。
2. **先查声明再传参**：不同机器开放的开关不同（例如光量子真机或模拟器不声明 `amend_flag` / `use_cz_pattern`），只填写当前 `backend.configuration_schema["properties"]` 中列出的字段及 `enum` 允许值；未填写的字段会自动采用对应路径的默认值。

## 2. 按需求选择路径、结果类型与优化参数

提交前只需先做两个选择：**（1）走 `logical` 还是 `physical`？** **（2）要拿测量计数（`counts`）还是观测量期望值？**（要拿整数测量计数，给线路末尾加 `measure` 并使用 `Backend` 或 `Sampler`；要算泡利算符/哈密顿量期望值，不加 `measure` 并使用 `Estimator`，具体见下一章 [Qiskit Primitives](qiskit-primitives.html)。两种结果类型均支持下方 `logical` 与 `physical` 路径。）

### 2.1 逻辑线路与固定物理布局对照表

在真机上跑 Qiskit 线路有两种方式：**逻辑线路**把选位和路由交给本源云端编译器；**固定物理布局**则严格锁定在你指定的芯片物理比特上执行：

| 对比维度 | 逻辑线路（`logical`，常规默认） | 固定物理布局（`physical`，指定芯片位置） |
| --- | --- | --- |
| **设备前提** | `backend.capabilities.supports_execution_path("logical")` 为 `True` | `supports_execution_path("physical")` 为 `True`，且设备公布了客户端 `Target` |
| **怎么触发** | 直接传入普通 `QuantumCircuit`（不传 `physical_qubits` 或 `initial_layout`） | 在 `transpile` / `prepare` / `run` 中传入 `physical_qubits=(...)`（或等价的 `initial_layout=...`） |
| **比特与连接要求** | 使用连续逻辑编号 `0, 1, ...`；云端自动挑选可用物理比特并完成路由适配 | 比特须来自 `backend.available_qubits`，所有双比特门端点须在 `backend.target` 中直接连通（**SDK 绝不自动借用中间比特或插入 SWAP**） |
| **`mapping`（云端拓扑映射）** | **必须为 `True`** | **必须为 `False`**（单设 `mapping=False` 而不给物理位置会直接报错） |
| **`optimization`（云端线路优化）** | 可选 `True` 或 `False`（悟空默认 `True`） | **必须为 `False`**，防止云端改写已固定的物理门序列 |
| **`amend_flag`（本源读数修正）** | 悟空真机可选整数 `0`（不修正）、`1`（全局采样修正，默认）、`3`（局部实时修正） | 同样可选整数 `0`、`1`、`3` |
| **`use_cz_pattern`（本源串扰抑制）** | 悟空真机可选 `False`（默认）或 `True` | 同样可选 `False` 或 `True` |

### 2.2 分清本地 `optimization_level` 与云端 `optimization`

这两个名字很像，但作用阶段和传参位置完全独立，混写会立即触发参数校验异常：

| 参数名 | 写在哪里 | 谁来执行 & 取值规则 |
| --- | --- | --- |
| **`optimization_level`** | `backend.transpile(qc, optimization_level=...)` | **本地客户端 Qiskit 编译级别**。逻辑线路支持整数 `0`、`1`、`2`、`3`（只将逻辑门转换为设备支持的输入门集，编译后 `qc.layout` 仍为 `None`）；固定物理布局目前强制要求 `optimization_level=0` 且关闭自动路由。 |
| **`optimization`** | `backend.prepare(..., configuration_data={"optimization": ...})`（或 `backend.set_options`） | **本源云端编译器优化开关**。只接受 Python 布尔值 `True` 或 `False`；逻辑路径可自由开关，固定物理路径必须为 `False`。 |

**设备选项的生效优先级（从高到低）**：

1. 单次 `prepare(...)` / `run(...)` 的直接同名关键字参数；
2. 单次 `prepare(...)` / `run(...)` 中的 `configuration_data` 字典；
3. 创建 `Sampler` / `Estimator` 时直接传入的 `configuration_data={...}`；
4. 创建 `backend` 时在 `service.return_backend(..., config={"configuration_data": ...})` 中设置的默认配置；
5. 通过 `backend.set_options(...)` 显式设置过的默认项；
6. 当前执行路径（`logical` 或 `physical`）的设备默认值。

> [!TIP]
> 如果你先用 `backend.set_options(mapping=True, optimization=True)` 跑过逻辑实验，随后要在**同一个 `backend` 对象**上改跑固定物理实验，先调一次 `backend.set_options(mapping=None, optimization=None)` 即可清除显式覆盖、恢复按路径自动匹配默认值的行为。

## 3. 固定物理布局前：检查可用比特与 `Target` 上的双比特门

想把双比特线路固定在某两个物理比特上运行，不能随便挑两个编号——不同量子真机的原生双比特门不同（例如本源“悟空” `origin:WK_C180` 是 `'cz'`，其他硬件可能是 `'cx'`、`'ecr'` 等），且通用拓扑图里的边不一定在当次校准快照中开放了双比特门，**以 `backend.target` 公布的原生门与比特对为准最稳妥**。

先查看当前真机 `Target` 公布的原生指令名，再按三步检查目标物理比特对是否可用且直接支持该原生双比特门（下方以 `origin:WK_C180` 的 `'cz'` 门和物理位置 `(0, 9)` 为例；换用其他真机时替换为对应双比特门名与位置即可）：

```python
from qiskit import QuantumCircuit

print("Target operations:", sorted(backend.target.operation_names))

two_qubit_gate = "cz"  # Native two-qubit gate on origin:WK_C180; replace if your hardware uses e.g. "cx"
physical_qubits = (0, 9)

if not backend.capabilities.supports_execution_path("physical"):
    raise ValueError("Current backend does not advertise fixed physical layout support.")
if len(physical_qubits) != 2 or len(set(physical_qubits)) != 2:
    raise ValueError("Please select two distinct physical qubit indices.")
if not set(physical_qubits) <= set(backend.capabilities.available_qubits):
    raise ValueError(
        f"Physical qubits {physical_qubits} are not currently available; "
        "choose from backend.available_qubits."
    )
if not backend.target.instruction_supported(operation_name=two_qubit_gate, qargs=physical_qubits):
    raise ValueError(
        f"Current Target does not support {two_qubit_gate!r} on {physical_qubits}; "
        "pick a connected pair supported by backend.target."
    )

print(f"Verified physical qubits for {two_qubit_gate}:", physical_qubits)
```

如果你想直接从当前设备快照里列出可用且支持该双比特门的物理比特对，可调用 `backend.target.qargs_for_operation_name(two_qubit_gate)`：

```python
supported_pairs = [
    qargs for qargs in (backend.target.qargs_for_operation_name(two_qubit_gate) or ())
    if qargs is not None and set(qargs) <= set(backend.available_qubits)
]
print(f"Sample supported {two_qubit_gate} pairs:", supported_pairs[:5])
```

选好 `physical_qubits` 后，可先在本地调用 `backend.transpile` 预览降级后的原生门和物理布局（纯本地运行，不产生报价）：

```python
qc = QuantumCircuit(2, 2)
qc.h(0)
qc.cx(0, 1)
qc.measure([0, 1], [0, 1])

physical_preview = backend.transpile(
    qc,
    physical_qubits=physical_qubits,
    optimization_level=0,
)
print("Final physical layout:", physical_preview.layout.final_index_layout())
print(physical_preview.draw("text", idle_wires=False))
```

在 `origin:WK_C180` 上编译后，逻辑门 `cx(0, 1)` 会自动分解为单比特旋转门与 `(0, 9)` 上的原生 `cz` 门，且 `final_index_layout()` 精确保持为 `[0, 9]`，不会借用任何其他比特。准备报价时，既可直接传入已带布局的 `physical_preview`，也可把原始 `qc` 连同 `physical_qubits=physical_qubits` 交给 `backend.prepare(...)`。

## *4. 实测配置对照：最小差异（逻辑 vs 物理）与组合开关

### *4.1 最小差异对照：逻辑线路 vs 固定物理布局

为了让对比最直观，下面两组都关闭云端优化、读数修正和串扰抑制（`optimization=False, amend_flag=0, use_cz_pattern=False`）。此时两者**仅差两处**：是否传入 `physical_qubits`，以及 `mapping` 是 `True` 还是 `False`。

**（1）逻辑线路：准备报价与单独确认**

```python
from quantum_source_qiskit import PreparedSubmissionReceipt
from quantum_source_sdk import UnifiedResult

logical_prepared = backend.prepare(
    qc,
    shots=128,
    memory=False,
    name="bell-logical-minimal",
    organization_id=organization_id,
    configuration_data={
        "mapping": True,
        "optimization": False,
        "amend_flag": 0,
        "use_cz_pattern": False,
    },
)
print("Logical submission ID:", logical_prepared.submissions[0].preparation.id)
pprint(logical_prepared.quote.to_dict())
```

> [!IMPORTANT]
> **运行下方确认格将正式提交逻辑线路真机任务并占用额度**；若只需离线核对报价与参数写法，可跳过确认格。

```python
logical_job = logical_prepared.confirm()
print("Logical job IDs:", logical_job.platform_job_ids or "Pending dispatch")
```

```python
if isinstance(logical_job, PreparedSubmissionReceipt):
    logical_job = logical_prepared.recover()
    if isinstance(logical_job, PreparedSubmissionReceipt):
        raise RuntimeError("Logical task is still dispatching; retry logical_prepared.recover() later.")

logical_result = logical_job.result(timeout=300)
print("Logical counts:", logical_result.get_counts())
```

**（2）固定物理布局：准备报价与单独确认**

```python
physical_prepared = backend.prepare(
    qc,
    shots=128,
    memory=False,
    name="bell-physical-minimal",
    organization_id=organization_id,
    physical_qubits=physical_qubits,
    configuration_data={
        "mapping": False,
        "optimization": False,
        "amend_flag": 0,
        "use_cz_pattern": False,
    },
)
print("Physical submission ID:", physical_prepared.submissions[0].preparation.id)
pprint(physical_prepared.quote.to_dict())
```

> [!IMPORTANT]
> **运行下方确认格将正式提交固定物理布局真机任务并占用额度**。

```python
physical_job = physical_prepared.confirm()
print("Physical job IDs:", physical_job.platform_job_ids or "Pending dispatch")
```

```python
if isinstance(physical_job, PreparedSubmissionReceipt):
    physical_job = physical_prepared.recover()
    if isinstance(physical_job, PreparedSubmissionReceipt):
        raise RuntimeError("Physical task is still dispatching; retry physical_prepared.recover() later.")

physical_result = physical_job.result(timeout=300)
print("Physical counts:", physical_result.get_counts())
```

**两组真机实测对照**（`origin:WK_C180`，`shots=128`）：

- **逻辑线路（`mapping=True`）**：该次 `Backend` 任务状态为 `Running`（记录时尚未取得最终结果；稍后对原 `logical_job` 继续调用 `result(timeout=300)` 即可读取计数，同组参数通过 `Sampler` 完成的实测计数见下一章第 2.1 节）。
- **固定物理布局（`physical_qubits=(0, 9), mapping=False`）**：该次 `Backend` 任务实测计数为 `{'00': 2, '01': 63, '11': 63}`。日常跑算法建议优先走逻辑路径交由云端编译器自动映射；需要固定在指定物理比特对上做标定或对比实验时再走固定物理路径。

### *4.2 组合配置与读取本源修正分布

在逻辑路径上，也可以同时开启云端优化（`optimization=True`）、局部实时读数修正（`amend_flag=3`）与串扰抑制（`use_cz_pattern=True`）。

当 `amend_flag` 设为 `1` 或 `3` 时，`result.get_counts()` 仍返回原始硬件整数计数；本源计算出的误差修正分布则可通过 `job.provider_outputs(timeout=300)` 配合 `UnifiedResult.from_payload(...)` 读取：

```python
combo_prepared = backend.prepare(
    qc,
    shots=128,
    memory=False,
    name="bell-logical-combo",
    organization_id=organization_id,
    configuration_data={
        "mapping": True,
        "optimization": True,
        "amend_flag": 3,
        "use_cz_pattern": True,
    },
)
print("Combo submission ID:", combo_prepared.submissions[0].preparation.id)
pprint(combo_prepared.quote.to_dict())
```

> [!IMPORTANT]
> **运行下方确认格将正式提交真机任务并占用额度**。

```python
combo_job = combo_prepared.confirm()
print("Combo job IDs:", combo_job.platform_job_ids or "Pending dispatch")
```

```python
if isinstance(combo_job, PreparedSubmissionReceipt):
    combo_job = combo_prepared.recover()
    if isinstance(combo_job, PreparedSubmissionReceipt):
        raise RuntimeError("Combo task is still dispatching; retry combo_prepared.recover() later.")

combo_result = combo_job.result(timeout=300)
print("Raw counts:", combo_result.get_counts())

combo_payload = combo_job.provider_outputs(timeout=300)[0]
combo_corrected = UnifiedResult.from_payload(combo_payload).get_corrected_distribution()
print("Origin corrected distribution:", combo_corrected)
```

`origin:WK_C180` 真机实测输出如下（`shots=128`）：

```text
Raw counts: {'00': 65, '01': 6, '10': 4, '11': 53}
Origin corrected distribution: {'00': 0.535794, '01': 0.016206, '10': 0.0092703, '11': 0.4387296}
```

### *4.3 附：本源超导真机四项开关合法组合速查

当目标本源超导真机完整声明上述四项字段时，全部合法组合（共 18 种）按下表规则排列：

| 路径类型 | `mapping` | `optimization` | `amend_flag` 可选值 | `use_cz_pattern` 可选值 | 组合数 |
| --- | --- | --- | --- | --- | --- |
| **逻辑线路（关闭云端优化）** | `True` | `False` | `0`、`1`、`3` | `False`、`True` | 6 种 |
| **逻辑线路（开启云端优化）** | `True` | `True` | `0`、`1`、`3` | `False`、`True` | 6 种 |
| **固定物理布局** | `False` | `False` | `0`、`1`、`3` | `False`、`True` | 6 种 |

实验结束后，关闭服务连接：

```python
service.close()
```

## 下一步

- 想按实验目标选用 `Sampler`（统计位串采样次数、一次跑多条不同 `shots` 的线路）或 `Estimator`（计算泡利观测量与多项哈密顿量的期望值）：前往 [Qiskit Primitives](qiskit-primitives.html)。
- 想在 OpenQASM 层面对照 Core SDK 的能力与模拟机配置：前往 [Core 设备配置](capabilities-core.html)。

## 下载本页 Jupyter Notebook

收录本页设备能力检查、物理比特选位验证与实测对照示例（代码格已清空输出，确认格均单独拆分）。

[下载《Qiskit 设备能力与编译配置》Notebook（.ipynb）](sdk_user_guide_capabilities_qiskit.ipynb)
