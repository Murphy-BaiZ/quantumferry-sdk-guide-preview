# 映射与编译（Qiskit）

本页说明在 Qiskit 中如何查看真机可调配置、在**自动映射（`logical`）**与**固定物理比特（`physical_qubits`）**之间选择，以及如何导出线路交给云端模拟器运行。

## 1. 查看真机能力与可调配置项

不同量子芯片开放的编译与误差缓解参数不同，切换设备前可先查看 `backend.configuration_schema` 与芯片耦合拓扑：

```python
from pprint import pprint
from qiskit import QuantumCircuit
from quantum_source_qiskit import QuantumSourceService

service = QuantumSourceService(currency="OPEN")
backend = service.return_backend("<hardware_short_code>")
organization_id = None  # 多组织账号请填目标 org_id

# 检查该真机是否开放手动指定物理比特（physical_qubits）
print("allows_physical_qubits:", backend.capabilities.allows_physical_qubits)
# 检查该真机是否支持中途或测量后将量子比特重置回 |0⟩ 态（reset 指令）
print("allows_reset:", backend.allows_reset)
# 查看该真机在 configuration_data 中支持的全部编译与误差缓解参数及可选值
pprint(backend.configuration_schema)
```

以 `origin:WK_C180` 真机实测为例，常用 `configuration_data` 扩展项如下（换用其他真机时以 `backend.configuration_schema` 为准）：

| 字段名 | 常见取值 | 作用说明 |
| --- | --- | --- |
| `mapping` | `True` / `False` | 是否允许云端编译器重映射比特（逻辑路径常用 `True`，固定物理比特设 `False`） |
| `optimization` | `True` / `False` | 是否开启云端线路门融合与化简优化 |
| `amend_flag` | `0` / `1` / `3` | 本源真机读数误差修正模式（`0` 关闭，`1` / `3` 开启修正分布） |
| `use_cz_pattern` | `True` / `False` | 是否请求开启本源串扰噪声抑制 |

例如，想比较自动映射和固定选位的结果，先看[第 14 章的实测对照](qubit-picking.html)。如果还要开启读出修正或串扰抑制，先核对[四项设置的取值和组合限制](qubit-picking.html#hardware-options)。

## 2. 逻辑自动选位与固定物理比特

- **自动选位**　使用没有布局的逻辑线路，省略 `physical_qubits`，由平台分配物理比特。
- **固定选位**　要在同一对物理比特上重复实验时，显式传入 `physical_qubits`。列表的顺序对应线路中的逻辑比特顺序。

下面选取当前设备的第一对在线直连比特作为示例。先在本地预览，再用原线路和相同的比特顺序获取报价。

```python
# 先确认设备开放了物理选位，再查找支持双比特门的在线比特对。
caps = backend.capabilities
if not caps.allows_physical_qubits or not caps.supports_execution_path("physical"):
    raise ValueError("当前设备未开放固定物理比特，请检查设备能力。")

online = set(caps.available_qubits)
two_q_edges = [
    pair for _, pair in backend.target.instructions
    if pair is not None and len(pair) == 2 and set(pair).issubset(online)
]
if not two_q_edges:
    raise ValueError("当前设备没有可用的直连比特对，请换一台设备。")
q0, q1 = two_q_edges[0]
print("Selected physical qubit pair:", (q0, q1))

qc = QuantumCircuit(2, 2)
qc.h(0)
qc.cx(0, 1)
qc.measure([0, 1], [0, 1])

# 本地预览转译后的门数与深度（不联网、不扣费）
isa_qc = backend.transpile(qc, physical_qubits=[q0, q1])
print("Transpiled depth:", isa_qc.depth(), "| ops:", dict(isa_qc.count_ops()))

# 准备固定物理比特报价（关闭云端二次重映射）
prepared_phys = backend.prepare(
    qc,
    shots=128,
    organization_id=organization_id,
    physical_qubits=[q0, q1],
    configuration_data={"mapping": False, "optimization": False},
)
print("submission_ids:", [item.preparation.id for item in prepared_phys.submissions])
print("Physical quote:", prepared_phys.quote.to_dict())

if input("接受报价并提交？输入 yes 确认：").strip().lower() == "yes":
    job = prepared_phys.confirm()
else:
    print("未提交。")
```

## 3. 用 Qiskit 构造线路，在云模拟器上计算概率 {#cloud-sim}

完成[安装与认证](setup.html)后，可直接从这里开始。本例把 Bell 线路导出为 OpenQASM 2，再交给 Core SDK。目标设备支持的输入格式决定如何导出，使用其他格式时，导出代码和 `input_format` 也要一起调整。

```python
from qiskit import QuantumCircuit, qasm2
from quantum_source_sdk import JobSubmissionConfig, SchedulerClient

qc = QuantumCircuit(2, 2)
qc.h(0)
qc.cx(0, 1)
qc.measure([0, 1], [0, 1])

scheduler = SchedulerClient()
sim_config = JobSubmissionConfig(
    backend_class_id="origin:full_amplitude",
    organization_id=None,  # 多组织账号请填目标 org_id
    name="qiskit-to-cloud-sim",
    shots=128,
    input_format="openqasm2",
)
qasm_bytes = qasm2.dumps(qc).encode("utf-8")
sim_prepared = scheduler.prepare_submission(sim_config, file_content=qasm_bytes)
print("submission_id:", sim_prepared.preparation.id)
print("quote:", sim_prepared.quote.to_dict())
```

核对模拟器报价后输入 `yes`，直接回车跳过。理想情况下，`00` 和 `11` 的概率各为 0.5。若要加入噪声或查询振幅，请按[模拟器配置](devices.html#sim-config)调整任务类型和测量指令。

```python
if input("接受报价并提交？输入 yes 确认：").strip().lower() == "yes":
    sim_job = sim_prepared.confirm()
    print(scheduler.download_job_result(sim_job).primary_value)
else:
    print("未提交。")
```

## 下一步

- [14 真机选位与配置](qubit-picking.html)　查看如何根据拓扑耦合边挑选物理比特及真机四项配置实测对照。
- [15 常见问题](troubleshooting.html)　查看超时恢复、回执处理与常见报错速查表。
- [下载本页 Notebook（.ipynb）](sdk_user_guide_qiskit_config.ipynb)
