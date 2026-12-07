# 映射与编译（Qiskit）

本页说明在 Qiskit 中如何查看真机可调配置、在**自动映射（`logical`）**与**固定物理比特（`physical_qubits`）**之间选择，以及如何导出线路交给云端模拟器运行。

## 1. 连接服务并查看真机能力

先运行本章共用的连接单元。钱包和组织只在这里设置一次，后面的真机和云模拟器示例都沿用。

```python
from quantum_source_qiskit import QuantumSourceService

service = QuantumSourceService(currency="OPEN")  # 使用 FULL 钱包时，在这里改为 "FULL"
organization_id = None  # 多组织账号请填目标组织 id（字符串）
```

不同量子芯片开放的编译与误差缓解参数不同，切换设备前可先查看 `backend.configuration_schema` 与芯片耦合拓扑。以下仅用于真机，只跑云模拟器的读者可跳到[第 3 节](#cloud-sim)：

```python
from pprint import pprint
from qiskit import QuantumCircuit

backend = service.return_backend("<hardware_short_code>")

# 检查该真机是否开放手动指定物理比特（physical_qubits）
print("allows_physical_qubits:", backend.capabilities.allows_physical_qubits)
# 检查该真机是否支持中途或测量后将量子比特重置回 |0⟩ 态（reset 指令）
print("allows_reset:", backend.allows_reset)
# 查看该真机在 configuration_data 中支持的全部编译与误差缓解参数及可选值
pprint(backend.configuration_schema)
```

不同设备支持的选项不同，先用 `backend.configuration_schema` 查看当前设备可调参数，配置方法与真机示例见[第 13 章](qubit-picking.html#hardware-options)。

## 2. 逻辑自动选位与固定物理比特

- **自动选位**　使用没有布局的逻辑线路，省略 `physical_qubits`，由平台分配物理比特。
- **固定选位**　要在同一对物理比特上重复实验时，显式传入 `physical_qubits`。列表的顺序对应线路中的逻辑比特顺序。

按[第 13 章](qubit-picking.html#check-qubits)选好两个可用的物理比特。先在本地编译，再用编译好的线路获取报价。线路已有布局，无需再次指定 `physical_qubits`。

```python
q0, q1 = map(int, input("输入已核对的两个物理编号，用逗号分隔：").split(","))

qc = QuantumCircuit(2, 2)
qc.h(0)
qc.cx(0, 1)
qc.measure([0, 1], [0, 1])

# 本地预览转译后的门数与深度（不联网、不扣费）
isa_qc = backend.transpile(qc, physical_qubits=[q0, q1])
print("Transpiled depth:", isa_qc.depth(), "| ops:", dict(isa_qc.count_ops()))

# 直接为已编译的线路获取报价
prepared_phys = backend.prepare(isa_qc, shots=128, organization_id=organization_id)
print("submission_ids:", [item.preparation.id for item in prepared_phys.submissions])
print("Physical quote:", prepared_phys.quote.to_dict())

if input("接受报价并提交？输入 yes 确认：").strip().lower() == "yes":
    job = prepared_phys.confirm()
else:
    print("未提交。")
```

## 3. 用 Qiskit 构造线路，在云模拟器上计算概率 {#cloud-sim}

完成[安装与认证](setup.html)和上面的共用连接单元后，只跑模拟器时可以直接从这里开始，无需选择真机。模拟器沿用 `service.scheduler`，钱包和组织与上一节保持一致。本例把 Bell 线路导出为 OpenQASM 2，再交给 Core SDK。目标设备支持的输入格式决定如何导出，使用其他格式时，导出代码和 `input_format` 也要一起调整。

```python
from qiskit import QuantumCircuit, qasm2
from quantum_source_sdk import JobSubmissionConfig

qc = QuantumCircuit(2, 2)
qc.h(0)
qc.cx(0, 1)
qc.measure([0, 1], [0, 1])

qasm_bytes = qasm2.dumps(qc).encode("utf-8")
sim_scheduler = service.scheduler
sim_config = JobSubmissionConfig(
    backend_class_id="origin:full_amplitude",  # 本源示例，使用账号可见的设备短码
    organization_id=organization_id,
    name="qiskit-to-cloud-sim",
    shots=128,
    input_format="openqasm2",
)
sim_prepared = sim_scheduler.prepare_submission(sim_config, file_content=qasm_bytes)
print("submission_id:", sim_prepared.preparation.id)
print("quote:", sim_prepared.quote.to_dict())
```

核对模拟器报价后输入 `yes`，直接回车跳过。理想情况下，`00` 和 `11` 的概率各为 0.5。若要加入噪声或查询振幅，请按[模拟器配置](devices.html#sim-config)调整任务类型和测量指令。

```python
if input("接受报价并提交？输入 yes 确认：").strip().lower() == "yes":
    sim_job = sim_prepared.confirm()
    print(sim_scheduler.download_job_result(sim_job).primary_value)
else:
    print("未提交。")
```

## 下一步

- [13 真机选位与配置](qubit-picking.html)　查看选位方法和本源悟空的实测示例。
- [14 常见问题](troubleshooting.html)　查看超时恢复、回执处理与常见报错速查表。
- [下载本页 Notebook（.ipynb）](sdk_user_guide_qiskit_config.ipynb)
