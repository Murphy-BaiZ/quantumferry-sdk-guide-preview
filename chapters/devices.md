# 设备与配置（Core SDK）

根据线路需要的比特数、测量指令和结果类型选择设备，再设置运行参数。

## 1. 查找设备并查看能力 {#list-devices}

### 1.1 列出在线设备

```python
from quantum_source_sdk import JobSubmissionConfig, SchedulerClient

scheduler = SchedulerClient()
page = scheduler.management.list_backend_classes(limit=50)
for item in page.backend_classes:
    if item.status.lower() == "online":
        print(item.short_code, item.name, item.is_hardware, item.supported_formats)
```

`short_code` 是提交时填写的设备短码。`is_hardware` 为 `True` 表示真机，为 `False` 表示模拟器。`supported_formats` 列出可提交的线路格式。

### 1.2 查看单台设备的可调参数

将下面的占位符替换为上一步查到的设备短码。本章后续配置示例共用这里定义的变量。

```python
from pprint import pprint
from quantum_source_sdk.execution_options import compiler_configuration_schema

backend_id = "<online_short_code>"
organization_id = None  # 多组织账号请填目标 org_id

resource = scheduler.get_backend_class(backend_id)
print(resource.short_code, resource.is_hardware, resource.num_qubits)
pprint(compiler_configuration_schema(resource, include_execution_paths=True))
```

模拟器的 `num_qubits` 有时为 `None`，表示目录没有给出比特数。按比特数筛选时请保留这类设备。

### 1.3 真机可以调整哪些选项

本源悟空系列真机可配置**比特映射、线路优化、读出误差修正和串扰噪声抑制**。本源光量子真机只提供前两项。请以当前设备返回的可用选项为准。

同时调整多个选项时，请先查看[第 13 章的取值和组合限制](qubit-picking.html#hardware-options)。

## 2. 不同设备支持哪些计算结果 {#sim-modes}

| 设备或任务 | 线路测量指令 | 主要结果 | 其他可读取结果 |
| --- | --- | --- | --- |
| 悟空系列超导真机 | 需要 | 测量计数 `counts` | 设备返回分布、修正分布（视配置和回包而定） |
| 光量子真机 | 需要 | 测量计数 `counts` | 以实际返回数据为准 |
| 全振幅模拟 | 需要 | 测量概率 `probabilities` | — |
| 含噪模拟 | 需要 | 含噪测量概率 `probabilities` | — |
| 部分振幅模拟 | 不允许 | 多个指定基态的复数振幅 `amplitudes` | — |
| 单振幅模拟 | 不允许 | 单个指定基态的复数振幅 `amplitudes` | — |

上表列出 QuantumFerry Core SDK 当前普通线路任务支持的结果类型。真机任务以测量计数为主要结果，部分设备还会返回测量分布。开启读出误差修正后，可进一步读取修正分布。具体读取方法见[第 07 章](results.html#read-results)（模拟器的设备短码与配置见本页[第 4 节](#sim-config)）。

## 3. 真机如何分配比特

### 3.1 由平台自动选择逻辑比特

一般使用逻辑比特即可。以下示例在支持读出误差修正的本源真机上开启修正。如果设备没有提供 `amend_flag`，请删去这一项。

```python
logical_config = JobSubmissionConfig(
    backend_class_id=backend_id,
    organization_id=organization_id,
    name="hw-logical",
    shots=128,
    input_format="openqasm2",
    configuration_data={
        "circuit_representation": "logical",
        "mapping": True,
        "optimization": True,
        "amend_flag": 1,
    },
)
```

### 3.2 自己指定物理比特 {#physical-qubits}

先通过 `get_capabilities(backend_id, scheduler=scheduler)` 查看芯片当前在线的物理比特与直连耦合边（选位思路见[第 13 章](qubit-picking.html)），再挑一对在线直连比特，使用 OpenQASM 3 的 `$0`、`$1` 语法编写线路，并关闭重映射和优化：

```python
from quantum_source_sdk.backends import get_capabilities

caps = get_capabilities(backend_id, scheduler=scheduler)
print("可用物理比特:", caps.available_qubits)
print("直连耦合边示例:", caps.topology.coupling_map[:10])
```

```python
physical_qasm = b"""OPENQASM 3.0;
include "stdgates.inc";
bit[2] c;
h $0;
cx $0, $1;
c[0] = measure $0;
c[1] = measure $1;
"""

physical_config = JobSubmissionConfig(
    backend_class_id=backend_id,
    organization_id=organization_id,
    name="hw-physical",
    shots=128,
    input_format="openqasm3",
    configuration_data={
        "circuit_representation": "physical",
        "mapping": False,
        "optimization": False,
    },
)
```

## 4. 云模拟器怎么配置 {#sim-config}

[本源量子云](https://qcloud.originqc.com.cn/zh/services)列出了四种模拟机。写代码时要区分两个字段。`backend_class_id` 选择设备，`configuration_data["simulator"]["task_type"]` 指定这次要执行的模拟任务。

| 模拟任务 | 设备短码 | 任务类型 |
| --- | --- | --- |
| 全振幅 | `origin:full_amplitude` | `full_amplitude` |
| 含噪 | `origin:full_amplitude` | `noise` |
| 部分振幅 | `origin:partial_amplitude` | `partial_amplitude` |
| 单振幅 | `origin:single_amplitude` | `single_amplitude` |

短码中的 `origin:` 是 QuantumFerry 的平台前缀，后半段是[本源后端名称](https://qcloud.originqc.com.cn/document/pyqpanda3-docs/zh/tutorial/quantum-cloud-user-guide)。实际可用设备以账号查到的在线列表为准。

### 4.1 全振幅模拟

沿用[快速开始](quickstart.html)的带测量线路，将 `backend_id` 设为 `"origin:full_amplitude"`。省略 `simulator` 配置即可计算理想概率。

### 4.2 含噪模拟 {#noise}

本源的[噪声模型接口](https://qcloud.originqc.com.cn/document/pyqpanda3-docs/zh/api/qcloud/noise-model)在 `full_amplitude` 后端加载噪声模型。在 QuantumFerry 中，用 `task_type="noise"` 区分含噪任务，还要传入 `noise`。仅填设备短码会得到理想概率。

下例为单比特门和双比特门分别设置 1% 和 2% 的去极化噪声。概率型模型各传一个 0 到 1 之间的数。使用 `DECOHERENCE_KRAUS_OPERATOR` 时，两个参数列表都要改为 `[T1, T2, gate_time]`，并满足 `T2 <= 2 * T1`。

```python
noise_config = JobSubmissionConfig(
    backend_class_id="origin:full_amplitude",
    organization_id=organization_id,
    name="sim-noise",
    shots=128,
    input_format="openqasm2",
    configuration_data={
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
```

### 4.3 部分振幅模拟

从不含 `measure` 的线路中查询 1 至 256 个不重复的基态。`targets` 使用十进制字符串。下例同时查询 Bell 态中 `00` 和 `11` 的振幅。

```python
state_qasm = b'OPENQASM 2.0;\ninclude "qelib1.inc";\nqreg q[2];\nh q[0];\ncx q[0],q[1];\n'

amp_config = JobSubmissionConfig(
    backend_class_id="origin:partial_amplitude",
    organization_id=organization_id,
    name="sim-partial-amp",
    shots=128,
    input_format="openqasm2",
    configuration_data={
        "simulator": {
            "task_type": "partial_amplitude",
            "targets": ["0", "3"],  # 十进制基态编号，"0" 对应 |00⟩，"3" 对应 |11⟩
        },
    },
)
```

### 4.4 单振幅模拟

沿用上面的无测量线路 `state_qasm`，本例只查询 `00` 的振幅。单振幅任务的 `targets` 必须恰好包含一个基态编号。

```python
single_config = JobSubmissionConfig(
    backend_class_id="origin:single_amplitude",
    organization_id=organization_id,
    name="sim-single-amp",
    shots=128,
    input_format="openqasm2",
    configuration_data={
        "simulator": {"task_type": "single_amplitude", "targets": ["0"]}
    },
)
```

## 下一步

- [06 报价与提交](submission.html)　把选好的配置和对应线路传给 `prepare_submission` 获取报价，核对后再确认。
- [07 查询与结果](results.html)　按提交编号或任务编号查询进度并读取计数、概率或复数振幅。
- [13 真机选位与配置](qubit-picking.html#hardware-options)　查看真机四项配置的详细作用、组合限制与实测对比。
- [下载本页 Notebook（.ipynb）](sdk_user_guide_devices.ipynb)
