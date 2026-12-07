# 真机选位与配置

本章介绍如何选择物理比特以及[查询当前设备的配置](#hardware-options)。[第 2 节](#hardware-records)的实测记录和[第 3.2 节](#wukong-options)的四项配置以本源悟空系列真机为例（目前平台只接入本源系列，其他厂商的配置接入后会及时更新，详情可关注[第 16 章](release-notes.html)）。

## 1. 固定物理比特前先检查什么 {#check-qubits}

手动选位前，先核对以下四项。查询设备、预览线路和获取报价都不会提交计算任务。[第 1.2 节](#pennylane-physical)和[第 2 节](#hardware-records)各有一次独立确认，输入 `yes` 后才会提交对应任务并可能产生费用。

1. **当前在线比特（`available_qubits`）**：所选物理编号必须都在当前在线列表中，避开维护或离线比特。
2. **连接关系与门方向（`coupling_map`）**：双比特门应落在直接相连的物理比特对上；仅凭拓扑直连不保证任意方向都能执行该门，选位前请确认设备支持所需门及方向（并结合比特质量挑对，不盲选第一对）。
3. **Qiskit 自动门分解**：可先调 `backend.transpile(...)` 在本地自动拆解门并对比门深。
4. **Core 与 PennyLane 固定选位限制**：固定选位时会关闭云端映射与优化（`mapping=False, optimization=False`），**不会自动跨非相邻比特插入路由**；若线路包含三比特门（如 `Toffoli`）或跨非相邻比特操作，请直接使用默认的自动选位（Core 物理写法见[第 05 章](devices.html#physical-qubits)）。

**Core SDK 快速核对**（沿用[第 05 章](devices.html#list-devices)的 `scheduler` 和 `backend_id`）：

```python
from quantum_source_sdk.backends import get_capabilities

caps = get_capabilities(backend_id, scheduler=scheduler)
print("支持固定选位:", caps.supports_execution_path("physical"), "| 声明格式:", caps.supported_formats)
print("可用比特:", caps.available_qubits, "| 直连示例:", caps.topology.coupling_map[:10])
for gate in caps.client_instructions:
    if gate.name.lower() in {"h", "cx", "measure"}:
        print(gate.name, "可用位置示例:", (gate.qargs or ())[:10])
```

第 05 章的物理线路需要设备开放 `physical` 路径并明确支持 OpenQASM 3（若 `supported_formats` 只写了 `openqasm2` 或通用 `qasm`，不要仅凭 `supports_format("openqasm3")` 判断，请先查设备说明，无法确认时回到[自动选位](devices.html#logical-qubits)）。

### 1.1 Qiskit：筛选直连比特对并本地对比门深 {#qiskit-physical}

本段只在本地对比候选物理比特对的转译门深，**还没有选定提交**；挑出门深更小的一对后，再按[第 10 章](qiskit-config.html)将选定的 `physical_qubits=[q0, q1]` 传给 `backend.prepare(...)` 即可完成固定选位。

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

# 示例：Bell 线路
qc = QuantumCircuit(2)
qc.h(0)
qc.cx(0, 1)
qc.measure_all()

# 在本地对比前 3 对直连物理比特的转译门深（零费用）
for pair in coupled_pairs[:3]:
    isa_qc = backend.transpile(qc, physical_qubits=list(pair))
    print("Pair", pair, "-> depth:", isa_qc.depth(), "| ops:", dict(isa_qc.count_ops()))
```

### 1.2 PennyLane：查询在线直连比特并固定选位 {#pennylane-physical}

本节可独立运行：填入[在线真机短码](pennylane.html#device)后，查出在线直连比特对，并在 `pl_dev.prepare(...)` 中传入 `physical_qubits=[q0, q1]`（或按标签传 `initial_layout={0: q0, 1: q1}`）完成固定选位与报价。

```python
import pennylane as qml
from quantum_source_sdk import SchedulerClient

scheduler = SchedulerClient(currency="OPEN")  # 使用 FULL 钱包时改为 "FULL"
pl_org_id = None  # 多组织账号请填入目标组织编号
pl_dev = qml.device(
    "quantum_source.device",
    wires=2,
    backend="<hardware_short_code>",
    scheduler=scheduler,
    organization_id=pl_org_id,
    auto_approve_quote=False,
)

caps = pl_dev.provider_capabilities
online = set(caps.available_qubits)
cz_pairs = sorted({
    pair for gate in caps.client_instructions if gate.name.lower() == "cz"
    for pair in (gate.qargs or ()) if set(pair).issubset(online)
})
if not (caps.supports_execution_path("physical") and cz_pairs):
    raise ValueError("当前设备未开放固定物理选位或无明确可用的 CZ 比特对，请改用自动选位。")

print("可用 CZ 比特对示例:", cz_pairs[:10])
q0, q1 = map(int, input("从上方挑一对物理编号（逗号分隔，如 0,9）：").split(","))
if (q0, q1) not in cz_pairs:
    raise ValueError("所选编号不在设备声明的可用 CZ 位置中，请重新选择。")

@qml.set_shots(128)
@qml.qnode(pl_dev, diff_method=None)
def phys_circuit():
    qml.Hadamard(wires=0)
    qml.CZ(wires=[0, 1])
    return qml.counts(wires=[0, 1])

phys_prepared = pl_dev.prepare(phys_circuit.construct((), {}), physical_qubits=[q0, q1])
print("submission_ids:", phys_prepared.submission_ids)
print("quote:", phys_prepared.quote.to_dict())

if input("接受 PennyLane 固定选位报价并提交？输入 yes 确认：").strip().lower() == "yes":
    phys_job = phys_prepared.confirm()
    print("Counts:", phys_job.result(timeout=300))
else:
    print("未提交。")
```

## 2. 真机配置实测记录与现象解读 {#hardware-records}

以下为同一条 2 比特 Bell 线路在 `origin:WK_C180` 超导真机（`shots=128`）上的实测记录，展示**自动选位**、**手动固定物理对**与**开启读数误差修正**三者的实际输出差异：

### 自动选位与固定选位

自动选位时启用映射，关闭优化，读出修正设为 1，开启串扰噪声抑制。固定比特 0 和 9 时关闭映射与优化，读出修正设为 0。

| 选位方式 | 00 | 01 | 10 | 11 |
| --- | --- | --- | --- | --- |
| 自动选位 | 64 | 5 | 3 | 56 |
| 固定比特 0 和 9 | 2 | 63 | 0 | 63 |

这两次实验的选位和修正设置都发生了变化。仅凭这组结果，无法判断差异是否由选位引起。若要比较两组物理比特，建议保持线路、采样次数和其他设置一致，重复运行后再比较。

### 同一次运行的计数与修正分布 {#corrected-read}

下面这次实验启用自动映射、优化和串扰噪声抑制，读出修正设为 3。

| 结果 | 00 | 01 | 10 | 11 |
| --- | --- | --- | --- | --- |
| 原始计数 | 65 | 6 | 4 | 53 |
| 修正后权重 | 0.5358 | 0.0162 | 0.0093 | 0.4387 |

原始计数中，01 和 10 共出现 10 次，占 128 次采样的 7.8%。修正后这两项的权重之和约为 2.5%。这两个数字来自同一次任务的不同输出，不能据此推断其他线路上的修正效果。

下方 Qiskit 示例依赖[第 1.1 节](#qiskit-physical)创建的 `backend`、`qc` 和 `organization_id`，请先运行第 1.1 节。

需要同时读取原始整数计数与本源悟空读出修正分布（`amend_flag=1` 或 `3`）时，在 Qiskit 中调用 `job.provider_outputs(...)` 解析（PennyLane 中可直接调 `job.platform_results(timeout=300)[0].get_corrected_distribution()`，Core 中见[第 07 章](results.html#read-results)）：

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

## 3. 真机配置 {#hardware-options}

### 3.1 查询当前设备支持的配置能力 {#device-options}

不同设备支持的配置能力、取值和默认值可能不同。换设备后，先查 `configuration_schema` 确认支持哪些配置项，再把需要调整的配置项以 `configuration_data` 字典传给对应的类或方法：

表中的 `backend_id` 填所选设备的短码。

| 使用入口 | 查看当前真机支持哪些配置能力 | 在哪个类 / 方法里传入配置（`configuration_data`） |
| --- | --- | --- |
| **Core SDK** | `scheduler.get_backend_class(backend_id).configuration_schema` | `JobSubmissionConfig(..., configuration_data={...})` |
| **Qiskit** | `backend.configuration_schema` | `backend.prepare(..., configuration_data={...})`（或 `sampler` / `estimator`） |
| **PennyLane** | `scheduler.get_backend_class(backend_id).configuration_schema` | `qml.device(..., configuration_data={...})` 或单批 `dev.prepare(tape, configuration_data={...})` |

### 3.2 本源悟空系列真机的四项配置 {#wukong-options}

以下字段和默认值以本源悟空系列真机的逻辑线路为例。其他设备请按[第 3.1 节](#device-options)查询。

#### 比特映射

`mapping` 默认为 `True`，由平台分配物理比特。固定选位时，先指定物理布局。Qiskit 和 PennyLane 在默认配置下会自动关闭映射和优化，Core 物理线路需显式关闭这两项。

#### 线路优化

`optimization` 控制云端是否优化量子门，逻辑线路默认开启。对比编译结果时可设为 `False`。固定物理比特时必须关闭，以保留已编译的线路。

#### 读出误差修正

`amend_flag` 取整数。`0` 关闭修正，`1` 请求全局采样修正（默认），`3` 请求局部实时修正。可用值以设备声明为准。[查看同一次运行的计数与修正分布](#corrected-read)。

**PennyLane 测量**　开启修正后，`qml.expval()` 使用修正分布，`qml.counts()`、`qml.probs()` 和 `qml.sample()` 仍来自原始计数。

测量 `qml.var()` 时需关闭修正。沿用[第 12 章](pennylane-measurements.html#expval)的设备和线路，将 QNode 的返回值改为 `return qml.var(qml.Z(0))`，重新运行线路定义并构造 `tape = circuit.construct((0.5,), {})`。使用本源悟空系列真机时，调用 `prepared = dev.prepare(tape, configuration_data={"amend_flag": 0})` 关闭本次读出修正并查看报价。

#### 串扰噪声抑制

`use_cz_pattern` 默认为 `False`，填 `True` 请求开启。它与读出误差修正可以分别设置。实际效果取决于线路和设备状态。

#### 哪些开关可以一起用

当所选悟空真机支持全部取值时，下表每行可搭配 3 种读出修正设置和 2 种串扰抑制设置，共 18 种设备配置。具体测量还需满足相应限制，例如 PennyLane 方差测量只能选择关闭修正。

| 比特布局 | 比特映射 | 线路优化 | 组合数 |
| --- | --- | --- | --- |
| 自动选位 | 开 | 关 | 6 |
| 自动选位 | 开 | 开 | 6 |
| 固定位置 | 关 | 关 | 6 |

## 下一步

- [05 设备与配置](devices.html)　查看 Core SDK 中的真机与云模拟器配置写法。
- [10 映射与编译](qiskit-config.html)　返回 Qiskit 日常选位与云模拟器衔接示例。
- [12 测量与参数扫描](pennylane-measurements.html)　返回 PennyLane 期望值、参数扫描与云模拟器示例。
- [14 常见问题](troubleshooting.html)　查看超时恢复与常见报错速查表。
- [下载本页 Notebook（.ipynb）](sdk_user_guide_qubit_picking.ipynb)
