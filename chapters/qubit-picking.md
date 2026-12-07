# 真机选位与配置

默认自动选位时，可直接查看[四项真机配置](#hardware-options)。想了解如何评估制备出的量子态，可查看[量子态层析与保真度](#tomography)。前两节使用 Qiskit，Core 的写法见[设备与配置](devices.html)。

## 1. 固定物理比特前先检查哪三件事

在超导量子芯片上手动指定 `physical_qubits` 前，先查询芯片信息，再在本地比较编译结果。以下步骤不会提交计算任务。

1. **当前在线比特（`available_qubits`）**：剔除维护或离线比特。
2. **直连双比特耦合边（`backend.target`）**：两比特门优先使用直接相连的比特，减少为满足连接限制而插入的额外操作。
3. **本地转译门深对比（`backend.transpile`）**：对多组候选耦合边在本地预转译，优先选择转译后门深（`depth()`）更浅、双比特门数更少的组合。

```python
from qiskit import QuantumCircuit
from quantum_source_qiskit import PreparedSubmissionReceipt, QuantumSourceService

service = QuantumSourceService(currency="OPEN")
backend = service.return_backend("<hardware_short_code>")
organization_id = None  # 多组织账号请填入目标 org_id

online_qubits = set(backend.capabilities.available_qubits)
coupled_pairs = [
    qargs
    for inst, qargs in backend.target.instructions
    if qargs is not None and len(qargs) == 2 and set(qargs).issubset(online_qubits)
]
print("Available qubits count:", len(online_qubits))
print("Sample coupled pairs:", coupled_pairs[:5])

qc = QuantumCircuit(2)
qc.h(0)
qc.cx(0, 1)
qc.measure_all()

# 在本地对比前 3 对直连物理比特的转译门深（零费用）
for pair in coupled_pairs[:3]:
    isa_qc = backend.transpile(qc, physical_qubits=list(pair))
    print("Pair", pair, "-> depth:", isa_qc.depth(), "| ops:", dict(isa_qc.count_ops()))
```

## 2. 真机配置实测记录与现象解读

以下为同一条 2 比特 Bell 线路在 `origin:WK_C180` 超导真机（`shots=128`）上的实测记录，展示**自动选位**、**手动固定物理对**与**开启读数误差修正**三者的实际输出差异：

### 自动选位与固定选位

自动选位时启用映射，关闭优化，读出修正设为 1，开启串扰噪声抑制。固定比特 0 和 9 时关闭映射与优化，读出修正设为 0。

| 选位方式 | 00 | 01 | 10 | 11 |
| --- | --- | --- | --- | --- |
| 自动选位 | 64 | 5 | 3 | 56 |
| 固定比特 0 和 9 | 2 | 63 | 0 | 63 |

这两次实验的选位和修正设置都发生了变化。仅凭这组结果，无法判断差异是否由选位引起。若要比较两组物理比特，建议保持线路、采样次数和其他设置一致，重复运行后再比较。

### 同一次运行的计数与修正分布

下面这次实验启用自动映射、优化和串扰噪声抑制，读出修正设为 3。

| 结果 | 00 | 01 | 10 | 11 |
| --- | --- | --- | --- | --- |
| 原始计数 | 65 | 6 | 4 | 53 |
| 修正后权重 | 0.5358 | 0.0162 | 0.0093 | 0.4387 |

原始计数中，01 和 10 共出现 10 次，占 128 次采样的 7.8%。修正后这两项的权重之和约为 2.5%。这两个数字来自同一次任务的不同输出，不能据此推断其他线路上的修正效果。

需要同时读取原始整数计数与本源读数修正分布（`amend_flag=1` 或 `3`）时，调用 `job.provider_outputs(...)` 解析：

```python
from quantum_source_sdk import UnifiedResult

prepared = backend.prepare(
    qc,
    shots=128,
    organization_id=organization_id,
    configuration_data={
        "mapping": True,
        "optimization": True,
        "amend_flag": 3,
        "use_cz_pattern": True,
    },
)
print("提交编号", [item.preparation.id for item in prepared.submissions])
print("Quote:", prepared.quote.to_dict())

if input("接受报价并提交？输入 yes 确认：").strip().lower() == "yes":
    job = prepared.confirm()
    if isinstance(job, PreparedSubmissionReceipt):
        print("仅收到提交回执，请用 prepared.recover() 查询原提交。")
    else:
        print("Raw counts:", job.result(timeout=300).get_counts())
        payload = job.provider_outputs(timeout=300)[0]
        print("Corrected distribution:", UnifiedResult.from_payload(payload).get_corrected_distribution())
else:
    print("未提交。")
```

## 3. 真机的四项配置 {#hardware-options}

在 Core、Qiskit 和 PennyLane 中，这四项都写入 `configuration_data`。以下默认值适用于本源悟空系列的逻辑线路。换设备后请先核对[Core 设备能力](devices.html)、[Qiskit 设备能力](qiskit-config.html)或 [PennyLane 设备能力](pennylane-config.html#config)。

### 比特映射

`mapping` 决定是否由平台分配物理比特。逻辑线路使用 `True`。要固定物理比特，先选择物理布局，再将映射和优化都设为 `False`。只关闭映射不会自动切换布局。

### 线路优化

`optimization` 控制云端是否优化量子门，逻辑线路默认开启。对比编译结果时可设为 `False`。固定物理比特时必须关闭，以保留已编译的线路。

### 读出误差修正

`amend_flag` 填整数。`0` 关闭修正，`1` 使用全局采样修正（默认），`3` 使用局部实时修正。开启后可以分别读取原始计数和修正分布，见本页第 2 节。

### 串扰噪声抑制

`use_cz_pattern` 默认为 `False`，填 `True` 请求开启。它与读出误差修正可以分别设置。实际效果取决于线路和设备状态。

### 哪些开关可以一起用

当设备完整支持上述四项及其全部取值时，下表每行都可搭配 3 种读出修正设置和 2 种串扰抑制设置，共 18 种组合。本源光量子真机只提供映射与优化两项，不适用这套组合。

| 比特布局 | 比特映射 | 线路优化 | 组合数 |
| --- | --- | --- | --- |
| 自动选位 | 开 | 关 | 6 |
| 自动选位 | 开 | 开 | 6 |
| 固定位置 | 关 | 关 | 6 |

## 4. 量子态层析、密度矩阵与保真度 {#tomography}

第 2 节开启局部实时读出修正的那次实验中，Bell 线路共测量 128 次，`00` 和 `11` 共出现 118 次，占 92.2%。**仅凭这个比例无法确定量子态保真度。** 例如，理想 Bell 态 Φ⁺ 和 Φ⁻ 在 Z 基下测到 `00` 和 `11` 的概率均为 50%，但以 Φ⁺ 为目标时，两者的保真度分别是 1 和 0。

要了解制备出的量子态与目标态有多接近，可以在支持的设备上做**量子态层析**。它在多个测量基下采集数据，用这些数据重建量子态。

| 想了解什么 | 层析任务的结果 | 本源 pyQPanda3 读取方法 |
| --- | --- | --- |
| 制备出了怎样的量子态？ | 密度矩阵，包含各基态的概率及它们之间的相干信息 | `get_state_tomography_density()` |
| 与目标态有多接近？ | 量子态保真度，越接近 1 表示两者越接近 | `get_state_fidelity()` |

[本源官方教程第 10.3 节](https://qcloud.originqc.com.cn/document/pyqpanda3-docs/zh/tutorial/cloud-computing)以 `WK_C180_2` 为例，使用 `run_quantum_state_tomography()` 提交专门的层析任务。表中的方法属于本源 `QCloudResult`。QuantumFerry Core SDK 的普通线路任务不提供这两项层析结果。

## 下一步

- [05 设备与配置](devices.html)　查看 Core SDK 中的真机与云模拟器配置写法。
- [10 映射与编译](qiskit-config.html)　返回 Qiskit 日常选位与云模拟器衔接示例。
- [13 配置与选位（PennyLane）](pennylane-config.html)　查看 PennyLane 中的物理选位与云模拟器衔接示例。
- [15 常见问题](troubleshooting.html)　查看超时恢复与常见报错速查表。
- [下载本页 Notebook（.ipynb）](sdk_user_guide_qubit_picking.ipynb)
