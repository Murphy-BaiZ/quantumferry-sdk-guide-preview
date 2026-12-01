# Core 设备配置

在《设备发现与选择》中选定目标设备的 `short_code` 后，本页介绍如何查看单台设备的硬件能力、区分真机与模拟机的配置规则和返回结果，以及按需求配置真机（逻辑/物理比特）与各类模拟机任务。

**读完这一页，你能够**：

- 一眼分清真机与云模拟机的支持能力、测量要求以及各自输出的结果数据。
- 使用 `BackendCapabilities` 和 `configuration_schema` 查看单台设备的门集、可用物理比特、连接拓扑与可调参数。
- 掌握**真机逻辑比特 / 固定物理比特**的配置方法，以及**模拟机（全振幅、含噪、部分/单振幅）**的操作与结果读取。

**开始前**：已完成 [连接与认证](connection.html)，并按 [设备发现与选择](backend-discovery.html) 拿到了目标设备的 `short_code`。

## 1. 真机与模拟机的能力及输出结果总览

真机与云模拟机在比特路径、线路是否带 `measure`、可配参数以及返回结果上完全不同，提交前可按下表快速核对：

| 设备类别 | 支持的比特路径 | 线路 `measure` 要求 | 专属配置项（写在 `configuration_data`） | 输出什么结果 & 如何读取 |
| --- | --- | --- | --- | --- |
| **本源超导真机**<br>（如 `origin:WK_C180_2`） | • `logical`（逻辑）<br>• `physical`（物理） | 末尾**必须有** `measure` | • `mapping`、`optimization`<br>• `amend_flag`（`0`/`1`/`3`）<br>• `use_cz_pattern` | • **整数测量计数**：调 `download_job_result(job).get_counts()`<br>• **误差修正权重**（设 `amend_flag=1/3` 时）：调 `result.get_corrected_distribution()` |
| **本源光量子真机**<br>（如 `origin:PQPUMESH8`） | 以设备能力声明为准 | 末尾**必须有** `measure` | • `mapping`、`optimization`<br>• 不支持 `amend_flag` 与 `use_cz_pattern` | • **整数测量计数**：调 `download_job_result(job).get_counts()` |
| **本源云模拟机**<br>（含全振幅、含噪、部分振幅、单振幅，详见第 4 节） | 仅 `logical`（逻辑） | • 全振幅 / 含噪：**必须有** `measure`<br>• 部分 / 单振幅：**不能有** `measure` | • 不能传真机编译/修正开关<br>• 按仿真类别填 `"simulator": {...}` | • **全振幅 / 含噪模拟**：均返回 `0~1` 概率字典，读 `download_job_result(job).primary_value`<br>• **部分 / 单振幅**：返回复数概率幅，调 `download_job_output(job)["result"]` |

## 2. 查询单台设备的硬件能力与可调参数

### 2.1 读取门集、可用物理比特与连接拓扑（`BackendCapabilities`）

用 `scheduler.get_backend_class(backend_id)` 获取设备目录模型 `resource`，再交给 `capabilities_from_backend(resource)` 解析出结构化的能力对象 `caps`（也可一步调用 `caps = get_capabilities(backend_id, scheduler=scheduler)`）：

```python
import os
from quantum_source_sdk import (
    SchedulerClient,
    JobSubmissionConfig,
    capabilities_from_backend,
    get_capabilities,
)

# Uses QUANTUM_SOURCE_API_URL and SDK key credentials from your environment
scheduler = SchedulerClient()
backend_id = os.getenv("QUANTUM_SOURCE_BACKEND") or input("Backend short_code: ").strip()
organization_id = (
    os.getenv("QUANTUM_SOURCE_ORGANIZATION_ID")
    or input("Organization ID (optional if only one): ").strip()
    or None
)

resource = scheduler.get_backend_class(backend_id)
caps = capabilities_from_backend(resource)

print("Device qubits:", caps.num_qubits)
print("Supported gates:", sorted(caps.supported_gate_names))
print("Native gates:", sorted(caps.native_gate_names))
print("Available physical qubits:", caps.available_qubits)
print("Coupling map edges:", caps.topology.coupling_map)
print("Directed coupling:", caps.topology.is_directed)
print("Supports logical path:", caps.supports_execution_path("logical"))
print("Supports physical path:", caps.supports_execution_path("physical"))
print("Allows reset:", caps.allows_reset)
```

`caps` 常用属性与方法的说明：

| 属性或方法 | 返回内容 | 选机或写线路时怎么看 |
| --- | --- | --- |
| `caps.supported_gate_names` / `caps.native_gate_names` | 支持的量子门集合 / 芯片底层原生门集合 | 检查你线路里的门操作是否在该设备支持范围内。 |
| `caps.available_qubits` | 当前快照下允许放置的物理比特编号元组 | 写固定物理比特线路（`physical`）时，只能从这里面挑编号。 |
| `caps.topology.coupling_map` / `is_directed` | 物理比特连接边元组（如 `((0, 1), ...)`）及是否有向 | 查看哪两个物理比特直接相连；`is_directed=True` 时区分控制位与目标位方向。 |
| `caps.supports_execution_path("logical" / "physical")` | `True` 或 `False` | 确认该设备是否声明接收逻辑比特线路或固定物理比特线路。 |
| `caps.allows_reset` / `allows_mid_circuit_measure` / `allows_dynamic_circuits` | 只读布尔属性（不带括号） | 查看是否声明支持比特重置、中途测量或动态线路（按名称查询仍可用方法 `caps.supports_feature("reset")`）。 |
| `caps.timing` / `caps.noise` / `caps.limits` | 门时长、门误差估计与最大 `shots` 等限制字典 | 查看平台公布的硬件校准与执行上限信息；空字典表示该设备暂未公布对应项。 |

### 2.2 查看这台设备允许配置哪些开关（`configuration_schema`）

运行下面这段代码即可列出当前设备在 `configuration_data` 中支持的所有字段、数据类型、候选值（`enum`）与默认值（`default`）：

```python
schema = resource.configuration_schema
properties = schema.get("properties", {})

for name, definition in properties.items():
    print(
        name,
        "| type:", definition.get("type"),
        "| enum:", definition.get("enum"),
        "| default:", definition.get("default"),
    )
```

- 采用设备默认设置时，无需在 `configuration_data` 中重复填写该字段；需要修改时，按这里打印出的 `type` 和 `enum` 范围传入。

## 3. 真机配置：逻辑比特（`logical`）与固定物理比特（`physical`）

在真机上提交线路时，通过 `configuration_data["circuit_representation"]` 选择使用**逻辑比特**还是**固定物理比特**：

| 对比维度 | 逻辑比特路径（`"logical"`，常规默认） | 固定物理比特路径（`"physical"`，指定芯片位置） |
| --- | --- | --- |
| **适用范围** | 支持 `"logical"` 的真机（云模拟机也固定走此路径） | **仅限 `caps.supports_execution_path("physical")` 为 `True` 的真机** |
| **线路语法与比特写法** | OpenQASM 2.0 或 3.0；声明寄存器 `qreg q[2];`，用连续逻辑编号 `q[0], q[1]` 编写 | **OpenQASM 3.0（`input_format="openqasm3"`）**；使用 **`$数字`** 指定芯片物理比特（如 `h $0; cx $0, $1;`），编号须来自 `caps.available_qubits` |
| **编译映射行为** | 厂商云端编译器自动把逻辑比特映射到芯片可用物理比特并完成路由适配 | **保留你指定的物理比特编号不变**，关闭云端映射与云端线路优化 |
| **`configuration_data` 要求** | `{"circuit_representation": "logical"}`（本源真机要求 `mapping=True`） | `{"circuit_representation": "physical", "mapping": False, "optimization": False}` |
| **测量写法要求** | 常规测量语句 | 测量须放在线路末尾，且声明的经典寄存器每一位都必须恰好被测量写入一次（不能留空位或重复覆盖） |

### 3.1 真机逻辑比特与本源四项配置（`logical`）

提交普通逻辑线路并使用默认行为时，只需传 `configuration_data={"circuit_representation": "logical"}`。当目标设备为声明了对应选项的**本源真机**（如悟空系列 `provider_id="origin"` 且 `is_hardware=True`）时，还可在 `configuration_data` 中组合以下四项开关：

| 本源真机选项 | Python 类型与默认值 | 作用与使用规则 |
| --- | --- | --- |
| `mapping` | `bool`（默认 `True`） | 云端拓扑映射开关。**逻辑路径必须为 `True`；固定物理路径必须为 `False`**（单把 `mapping` 设为 `False` 不会把逻辑线路变成物理线路）。 |
| `optimization` | `bool`（默认 `True`） | 云端线路优化开关。逻辑路径可设 `True` 或 `False`；**固定物理路径必须为 `False`** 以保留原物理线路。 |
| `amend_flag` | `int`（悟空默认 `1`） | 读数误差修正模式（仅悟空系列声明，填整数 `0`、`1`、`3`，不能填布尔值）：`0` 不请求修正，`1` 全局采样修正，`3` 局部实时修正。 |
| `use_cz_pattern` | `bool`（悟空默认 `False`） | 串扰噪声抑制开关（仅声明该项的真机可用）：`True` 开启，`False` 关闭，与 `amend_flag` 相互独立。 |

下面演示在准备报价前先用 `validate_execution_controls` 校验这组真机参数，再构造逻辑线路的 `JobSubmissionConfig`：

```python
from quantum_source_sdk.execution_options import (
    compiler_configuration_schema,
    validate_execution_controls,
)

# Example for an Origin hardware backend that declares all four controls
origin_controls = {
    "mapping": True,
    "optimization": True,
    "amend_flag": 1,
    "use_cz_pattern": True,
}

device_schema = compiler_configuration_schema(resource, include_execution_paths=True)
validate_execution_controls(origin_controls, device_schema, path="logical")

logical_config = JobSubmissionConfig(
    backend_class_id=resource.short_code,
    organization_id=organization_id,
    name="bell-logical-configured",
    shots=128,
    input_format="openqasm2",
    configuration_data={"circuit_representation": "logical", **origin_controls},
)
```

- **公开准备对象字段回显说明**：调用 `prepare_submission` 拿到 `prepared` 后，`prepared.preparation.configuration_data` 的公开视图只回显 `shots` 与 `circuit_representation` 等通用字段；已通过校验的厂商专属开关保存在服务端准备记录中并在发往设备时生效。

### 3.2 真机固定物理比特配置示例（`physical`）

希望自己指定芯片上的物理比特时，先检查 `caps.supports_execution_path("physical")`，再从 `caps.topology.coupling_map` 和 `caps.available_qubits` 中挑一对当前可用且直接相连的物理比特，使用 OpenQASM 3.0 的 `$数字` 语法编写线路：

```python
from quantum_source_sdk.execution_options import (
    compiler_configuration_schema,
    validate_execution_controls,
)

if not caps.supports_execution_path("physical"):
    raise RuntimeError(f"{resource.short_code} does not support fixed physical circuits.")

available_set = set(caps.available_qubits)
connected_pairs = [
    (u, v) for (u, v) in caps.topology.coupling_map
    if u in available_set and v in available_set
]
if not connected_pairs:
    raise RuntimeError("该设备未提供可用的相邻物理比特对；请更换设备或检查能力数据。")
q0, q1 = connected_pairs[0]
print("Selected connected physical qubits:", q0, q1)

# OpenQASM 3.0 fixed-physical Bell circuit using $<index> physical qubits
physical_qasm = f'''OPENQASM 3.0;
include "stdgates.inc";
bit[2] c;
h ${q0};
cx ${q0}, ${q1};
c[0] = measure ${q0};
c[1] = measure ${q1};
'''.encode("utf-8")

physical_controls = {
    "mapping": False,
    "optimization": False,
}
device_schema = compiler_configuration_schema(resource, include_execution_paths=True)
validate_execution_controls(physical_controls, device_schema, path="physical")

physical_config = JobSubmissionConfig(
    backend_class_id=resource.short_code,
    organization_id=organization_id,
    name="bell-physical",
    shots=128,
    input_format="openqasm3",
    configuration_data={"circuit_representation": "physical", **physical_controls},
)

# Prepare quote without executing immediately
# physical_prepared = scheduler.prepare_submission(physical_config, file_content=physical_qasm)
# print(physical_prepared.quote)
```

- 若该真机同时声明支持 `amend_flag` 或 `use_cz_pattern`，也可以一并加入 `physical_controls` 中组合使用。

## *4. 模拟机配置：全振幅、含噪与部分/单振幅任务

以下内容仅适用于**云模拟机**（`is_hardware=False`）。模拟机统一使用逻辑比特路径（`"logical"`），不支持第 3 节真机的 `mapping`、`optimization`、`amend_flag`、`use_cz_pattern` 和 `physical` 路径。

### 4.1 全振幅模拟（默认无噪声概率）

- **使用机器**：`backend_class_id="origin:full_amplitude"`
- **怎么操作**：编写末尾带 `measure` 的常规线路，`configuration_data` 填 `{"circuit_representation": "logical"}` 即可（无需额外 `simulator` 参数）。
- **得到什么结果**：返回各测量比特串在 `0~1` 之间的**理论概率字典**（`ResultKind.PROBABILITIES`，如 `{'00': 0.5, '11': 0.5}`），调用 `scheduler.download_job_result(job).primary_value` 读取。
- **特别注意**：该模式直接由波函数计算理论概率，未做随机抽样，因此**没有整数测量计数**（对它调用 `get_counts()` 会报通道不可用错误）。

```python
sim_prob_config = JobSubmissionConfig(
    backend_class_id="origin:full_amplitude",
    organization_id=organization_id,
    name="sim-probabilities",
    shots=128,
    input_format="openqasm2",
    configuration_data={"circuit_representation": "logical"},
)

# After confirm() and wait_for_submission(...) complete as `job`:
# result = scheduler.download_job_result(job)
# probabilities = result.primary_value
```

### 4.2 含噪模拟（概率输出）

- **使用机器**：同样使用 `backend_class_id="origin:full_amplitude"`（通过配置切换为含噪任务）。
- **怎么操作**：编写末尾带 `measure` 的线路；在 `configuration_data["simulator"]` 中设置 `"task_type": "noise"`，并在 `"noise"` 字典中填入噪声模型 `model`、单比特门参数 `single_params` 和双比特门参数 `double_params`。
- **得到什么结果**：尽管提交时指定了采样次数 `shots`，本源 `origin:full_amplitude` 含噪任务返回的仍是归一化**概率字典**（`ResultKind.PROBABILITIES`，如 `{'00': 0.484375, '11': 0.515625}`），请调用 `scheduler.download_job_result(job).primary_value` 读取（无整数 `counts` 通道，调用 `get_counts()` 会抛出 `ResultChannelUnavailableError`）。
- **特别注意**：
  - 6 种概率型噪声模型（`BITFLIP_KRAUS_OPERATOR`、`BIT_PHASE_FLIP_OPERATOR`、`DAMPING_KRAUS_OPERATOR`、`DEPHASING_KRAUS_OPERATOR`、`DEPOLARIZING_KRAUS_OPERATOR`、`PHASE_DAMPING_OPERATOR`）：`single_params` 与 `double_params` 各传 **1 个** `0~1` 之间的概率值，如 `[0.01]`。
  - 退相干噪声模型（`DECOHERENCE_KRAUS_OPERATOR`）：`single_params` 与 `double_params` 各传 **3 个**正数 `[T1, T2, gate_time]`（采用相同时间单位，且须满足 `T2 <= 2 * T1`）。

```python
sim_noise_config = JobSubmissionConfig(
    backend_class_id="origin:full_amplitude",
    organization_id=organization_id,
    name="sim-depolarizing-noise",
    shots=128,
    input_format="openqasm2",
    configuration_data={
        "circuit_representation": "logical",
        "simulator": {
            "task_type": "noise",
            "noise": {
                "model": "DEPOLARIZING_KRAUS_OPERATOR",
                "single_params": [0.01],
                "double_params": [0.02],
            },
        },
    },
)

# After confirm() and wait_for_submission(...) complete as `job`:
# result = scheduler.download_job_result(job)
# probabilities = result.primary_value
```

### 4.3 部分振幅与单振幅模拟

- **使用机器**：部分振幅填 `backend_class_id="origin:partial_amplitude"`；单振幅填 `backend_class_id="origin:single_amplitude"`。
- **怎么操作**：编写**不含 `measure` 指令**的线路；在 `configuration_data["simulator"]` 中填写对应的 `"task_type"`，并在 `"targets"` 列表中传入要查询的目标基态十进制编号字符串（例如 2 比特线路中，`"0"` 对应 `|00⟩`，`"3"` 对应 `|11⟩`）。
- **得到什么结果**：返回所选基态的**复数概率幅**（包含实部 `real` 与虚部 `imag`），调用 `output = scheduler.download_job_output(job)` 后从 `output["result"]` 读取。
- **特别注意**：
  - **线路不能写 `measure`**：振幅查询读取的是测量前的量子态，保留 `measure` 会在准备阶段报错提示移除。
  - **目标数量限制**：`partial_amplitude` 一次可传 `1~256` 个不重复的目标编号；`single_amplitude` 一次只能传 `1` 个编号（如 `["0"]`），且编号不能超出线路比特数表示范围。
  - **读取方法**：必须使用 `download_job_output(job)` 读取完整响应字典，不能调用 `download_job_result(job)`（`UnifiedResult` 不封装复数振幅）。

```python
state_qasm = b'''OPENQASM 2.0;
include "qelib1.inc";
qreg q[2];
h q[0];
cx q[0],q[1];
'''

sim_amp_config = JobSubmissionConfig(
    backend_class_id="origin:partial_amplitude",
    organization_id=organization_id,
    name="sim-partial-amplitude",
    shots=128,
    input_format="openqasm2",
    configuration_data={
        "circuit_representation": "logical",
        "simulator": {
            "task_type": "partial_amplitude",
            "targets": ["0", "3"],
        },
    },
)

# After confirm() and wait_for_submission(...) complete as `job`:
# output = scheduler.download_job_output(job)
# print(output["result_kind"])  # "amplitudes"
# print(output["result"])       # {'0': {'real': 0.7071..., 'imag': 0.0}, '3': {'real': 0.7071..., 'imag': 0.0}}
```

## 5. 刷新能力快照与关闭连接

需要重新拉取平台最新的可用比特或校准快照时，再次调用 `get_capabilities(backend_id, scheduler=scheduler)` 即可；全部操作完成后关闭客户端释放本地连接：

```python
caps = get_capabilities(backend_id, scheduler=scheduler)
scheduler.close()
```

## 下一步

- 查看 `JobSubmissionConfig` 全部字段、输入方式与报价确认规则：前往 [任务提交与报价](job-submission.html)。
- 按提交编号或任务编号恢复查询、翻页浏览任务与取消边界：前往 [任务查询与分页](job-query.html)。
- 查看各结果通道详情与完整异常状态码总览表：前往 [结果与常见问题](results.html)。

## 下载本页 Jupyter Notebook

收录本页完整设备能力查询、真机逻辑/物理线路配置与模拟机示例，便于在 Jupyter Notebook 中运行学习。

[下载《Core 设备配置》Notebook（.ipynb）](sdk_user_guide_capabilities_core.ipynb)
