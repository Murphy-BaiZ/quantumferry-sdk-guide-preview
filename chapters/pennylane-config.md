# 配置与选位（PennyLane）

本页说明在 PennyLane 中如何查看真机可调配置（`configuration_data`）、在**自动选位**与**固定物理比特（`physical_qubits`）**之间选择、在云端模拟器上读取概率，以及进阶的参数移位求梯度用法。

## 1. 查看真机能力与可调配置项 {#config}

不同量子芯片开放的编译与误差缓解参数不同。切换设备前，可先通过 `scheduler.get_backend_class(...)` 查看 `configuration_schema` 中的可选字段与默认值，再通过 `dev.provider_capabilities` 查看芯片门集与连接关系：

```python
from pprint import pprint
import pennylane as qml
from pennylane import numpy as pnp
from quantum_source_sdk import SchedulerClient

scheduler = SchedulerClient(currency="OPEN")
backend_code = "<hardware_short_code>"
organization_id = None  # 多组织账号请填入目标 org_id

details = scheduler.get_backend_class(backend_code)
pprint(details.configuration_schema)

dev = qml.device(
    "quantum_source.device",
    wires=2,                # 示例使用 2 个逻辑比特；按需修改
    backend=backend_code,
    scheduler=scheduler,
    organization_id=organization_id,
    auto_approve_quote=False,
)
caps = dev.provider_capabilities
print("支持固定物理选位:", caps.supports_execution_path("physical"))
print("支持 reset 指令:", dev.allows_reset)
print("插件支持的量子门:", sorted(dev.capabilities.operations))
```

以本源悟空系列真机为例，常用 `configuration_data` 选项如下（换用其他真机时以 `details.configuration_schema` 为准，组合限制见[第 14 章](qubit-picking.html#hardware-options)）：

| 字段名 | 常见取值 | 作用说明 |
| --- | --- | --- |
| `mapping` | `True` / `False` | 是否由云端自动映射逻辑比特（逻辑路径默认 `True`，固定物理比特时自动设为 `False`） |
| `optimization` | `True` / `False` | 是否开启云端门融合与线路化简（固定物理比特时自动设为 `False`） |
| `amend_flag` | `0` / `1` / `3` | 本源真机读出误差修正模式（`0` 关闭，`1` / `3` 开启修正分布计算 `expval`） |
| `use_cz_pattern` | `True` / `False` | 是否请求开启本源串扰噪声抑制 |

既可以在创建设备时传入 `qml.device(..., configuration_data={"amend_flag": 1})`，也可以在单次准备时通过 `dev.prepare(tape, configuration_data={"amend_flag": 0})` 仅覆盖当前批次（不影响之前已生成的 `prepared` 报价）。

## 2. 逻辑自动选位与固定物理比特 {#physical}

- **自动选位（默认）**　`dev.wires` 仅作为逻辑标签，省略 `physical_qubits` 时由云端编译器自动完成门分解、跨比特路由和物理比特分配。
- **固定物理比特**　需要在指定物理比特上重复实验时，向 `dev.prepare(...)` 或 `qml.device(...)` 传入 `physical_qubits`（按 `dev.wires` 顺序排列的物理编号列表，如 `[3, 7]`）或等价的 `initial_layout`（按标签映射的字典，如 `{0: 3, 1: 7}`）。固定选位时，插件会将 `mapping` 和 `optimization` 设为 `False`，**不会自动跨非相邻比特插入路由**。

**固定物理比特前如何核对线路中的门？**

1. **单比特门与测量**：映射到的每个物理编号都必须在当前在线列表 `caps.available_qubits` 中，且互不重复。
2. **双比特门**：将门 `wires` 中的两个逻辑标签换成对应的物理编号 `(q0, q1)` 后，该物理对必须在芯片直连耦合边 `caps.topology.coupling_map`（或 `caps.client_instructions` 对应门的 `qargs`）中，并优先使用芯片支持的原生双比特门（查看 `caps.native_gate_names`，如超导真机常用的 `cz`）。
3. **三比特门（如 `Toffoli`、`CSWAP`）或非相邻比特上的操作**：超导真机底层通常没有原生三比特物理指令，固定选位也不会自动插入跨比特路由。线路包含此类操作时，**请直接使用默认的自动选位**（或先自行分解为直连物理比特上的原生单/双比特门）。

下例从当前真机选出第一对在线直连物理比特，准备一条物理 `CZ` 线路的报价：

```python
available = set(caps.available_qubits)
coupled_edges = [
    edge for edge in caps.topology.coupling_map if set(edge).issubset(available)
]
if not (details.is_hardware and caps.supports_execution_path("physical") and coupled_edges):
    raise ValueError("当前设备未开放固定物理选位或无可用直连比特对。")

q0, q1 = coupled_edges[0]
print("Selected physical qubit pair:", (q0, q1))

@qml.set_shots(128)
@qml.qnode(dev, diff_method=None)
def phys_circuit():
    qml.Hadamard(wires=0)
    qml.CZ(wires=[0, 1])
    return qml.counts(wires=[0, 1])

phys_tape = phys_circuit.construct((), {})
prepared_phys = dev.prepare(phys_tape, physical_qubits=[q0, q1])
print("submission_ids:", prepared_phys.submission_ids)
print("quote:", prepared_phys.quote.to_dict())

if input("接受固定选位报价并提交？输入 yes 确认：").strip().lower() == "yes":
    phys_job = prepared_phys.confirm()
    print("Counts:", phys_job.result(timeout=300))
else:
    print("未提交。")
```

## 3. 在云模拟器上读取结果 {#simulator}

完成[安装与认证](setup.html#plugins)后，也可直接在云端模拟器上验证线路。四种云模拟方式的适配关系如下：

| 你的目标 | 模拟方式 | 在 PennyLane 中如何运行 |
| --- | --- | --- |
| 计算理想测量概率 | 全振幅（`origin:full_amplitude`） | QNode 不加 `@qml.set_shots`，返回单个 `qml.probs`，并在设备上显式指定 `provider_probability_shots` |
| 查看噪声对测量概率的影响 | 含噪（`origin:full_amplitude`） | 同上，并在 `configuration_data` 中按[含噪模拟配置](devices.html#noise)传入 `simulator` 噪声模型 |
| 读取多个指定基态的复数振幅 | 部分振幅（`origin:partial_amplitude`） | 按 [Core SDK 部分振幅配置](devices.html#sim-config)提交无测量 OpenQASM 线路并读取 `amplitudes` |
| 读取单个指定基态的复数振幅 | 单振幅（`origin:single_amplitude`） | 按 [Core SDK 单振幅配置](devices.html#sim-config)提交无测量 OpenQASM 线路并读取 `amplitudes` |

下例在全振幅云模拟器上读取双比特 Bell 线路的测量概率（`provider_probability_shots` 用于指定云端执行与计费预算，QNode 不设置 `@qml.set_shots` 以启用原生概率读取）：

```python
sim = qml.device(
    "quantum_source.device",
    wires=2,
    backend="origin:full_amplitude",
    scheduler=scheduler,
    organization_id=organization_id,
    provider_probability_shots=128,
    auto_approve_quote=False,
)

@qml.qnode(sim)
def sim_bell():
    qml.Hadamard(wires=0)
    qml.CNOT(wires=[0, 1])
    return qml.probs(wires=[0, 1])

sim_tape = sim_bell.construct((), {})
sim_prepared = sim.prepare(sim_tape)
print("submission_ids:", sim_prepared.submission_ids)
print("quote:", sim_prepared.quote.to_dict())

if input("接受模拟器报价并提交？输入 yes 确认：").strip().lower() == "yes":
    sim_job = sim_prepared.confirm()
    print("Probabilities:", sim_job.result(timeout=300))
else:
    print("未提交。")
```

## 4. 进阶选读：参数移位梯度与自动批准（`qml.grad`） {#gradient}

使用 PennyLane 的 `parameter-shift` 计算梯度或运行变分优化循环时，一次求导会自动构造并连续执行多条参数移位线路。将设备的 `auto_approve_quote` 设为 `True`，插件会自动批准每个具体批次的报价并返回组合后的梯度；结束后可通过 `job_ids` 与 `total_credits_used` 查看已执行的任务编号与已统计的额度消耗：

```python
gradient_dev = qml.device(
    "quantum_source.device",
    wires=1,
    backend=backend_code,
    scheduler=scheduler,
    organization_id=organization_id,
    auto_approve_quote=True,
)

@qml.set_shots(32)
@qml.qnode(gradient_dev, interface="autograd", diff_method="parameter-shift")
def loss(theta):
    qml.RY(theta[0], wires=0)
    qml.RZ(theta[1], wires=0)
    return qml.expval(qml.X(0))

theta = pnp.array([0.2, 0.3], requires_grad=True)

if input("自动批准移位批次报价并计算梯度？输入 yes 确认：").strip().lower() == "yes":
    gradient = qml.grad(loss)(theta)
    print("Gradient:", gradient)
    print("Executed job_ids:", gradient_dev.job_ids)
    print("Reported credits used:", gradient_dev.total_credits_used)
else:
    print("未提交。")
```

## 下一步

- [14 真机选位与配置](qubit-picking.html)　查看真机四项配置实测对照与量子态层析说明。
- [15 常见问题](troubleshooting.html#pennylane-recover)　查看超时恢复、排队取消与常见报错速查表。
- [下载本页 Notebook（.ipynb）](sdk_user_guide_pennylane_config.ipynb)
