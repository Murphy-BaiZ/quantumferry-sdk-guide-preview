# 测量与参数扫描（PennyLane）

修改 QNode 的 `return` 即可切换返回结果类型，也可以对同一含参线路一次扫描多组参数，或在云端模拟器上验证概率。同一页的多份报价相互独立，需要分别输入 `yes` 确认。

先填入[在线真机短码](pennylane.html#device)运行下方共用连接代码（只想跑云模拟器时直接跳到[第 4 节](#simulator)）：

```python
import pennylane as qml
from quantum_source_sdk import SchedulerClient

scheduler = SchedulerClient(currency="OPEN")
organization_id = None  # 多组织账号请填入目标 org_id

dev = qml.device(
    "quantum_source.device",
    wires=2,                # 示例使用 2 个逻辑比特；按需修改
    backend="<hardware_short_code>",
    scheduler=scheduler,
    organization_id=organization_id,
    auto_approve_quote=False,
)
```

## 1. 选择测量结果 {#measurements}

在 QNode 的 `return` 中指定想获取的数据（下表以 `wires=[0, 1]` 为例，换用自己的线路时填入要测量的比特列表）：

| 你想获取什么 | QNode 的 `return` 写法 | `job.result()` 返回什么 |
| --- | --- | --- |
| 各比特串出现次数 | `return qml.counts(wires=[0, 1])` | 计数字典，如 `{'00': 61, '11': 67}` |
| 各比特串测量频率 | `return qml.probs(wires=[0, 1])` | 按比特串二进制升序排列的频率数组 |
| 统计样本 | `return qml.sample(wires=[0, 1])` | 按计数频数重建的样本数组（不代表真机采样先后顺序） |
| 观测量期望值 | `return qml.expval(qml.Z(0) @ qml.Z(1))` | 标量期望值 |
| 观测量方差 | `return qml.var(qml.Z(0))` | 标量方差 |

- **一次读取多种结果**：在 `return` 中用逗号隔开多个测量项，例如 `return qml.counts(wires=[0, 1]), qml.probs(wires=[0, 1])`，接收时按相同顺序写 `counts, probs = job.result(timeout=300)` 即可。
- **读出修正的影响**：本源真机开启[读出修正](qubit-picking.html#hardware-options)（`amend_flag=1` 或 `3`）时，`expval` 使用修正分布计算，`counts`、`probs` 和 `sample` 仍来自原始整数计数；计算 `var` 时需关闭修正（传入 `configuration_data={"amend_flag": 0}`）。

## 2. 计算观测量期望值 {#expval}

将 QNode 的 `return` 设为 `qml.expval(...)`，即可计算单个泡利算符、张量积或哈密顿量的期望值：

```python
@qml.set_shots(128)
@qml.qnode(dev, diff_method=None)
def circuit(theta):
    qml.RY(theta, wires=0)
    qml.CNOT(wires=[0, 1])
    return qml.expval(qml.Z(0) @ qml.Z(1))

tape = circuit.construct((0.5,), {})
prepared = dev.prepare(tape)
print("submission_ids:", prepared.submission_ids)
print("quote:", prepared.quote.to_dict())
```

核对报价后输入 `yes` 确认，直接回车跳过：

```python
if input("接受报价并提交？输入 yes 确认：").strip().lower() == "yes":
    job = prepared.confirm()
    print("Expectation value:", float(job.result(timeout=300)))
else:
    print("未提交。")
```

若观测量包含多个不对易项（例如 `0.5 * qml.Z(0) + 0.5 * qml.X(1)`），插件会自动拆成多条底层任务，确认前可通过 `prepared.task_count` 和 `prepared.total_shots` 查看实际任务数与总采样次数。

## 3. 批量运行多组参数 {#sweep}

需要对同一个含参 QNode 扫描多组参数时，生成对应的 `tape` 列表后一并交给 `dev.prepare(tapes)`，整批只生成一份报价，结果按参数顺序返回：

```python
angles = [0.0, 0.5, 1.0]
# 多参数线路将 (theta,) 改为对应的参数元组，如 (theta, phi)
tapes = [circuit.construct((theta,), {}) for theta in angles]

scan = dev.prepare(tapes)
print("submission_ids:", scan.submission_ids)
print("Tasks:", scan.task_count, "| Total shots:", scan.total_shots)
print("quote:", scan.quote.to_dict())
```

核对整批报价后输入 `yes` 确认，直接回车跳过：

```python
if input("接受整批参数扫描报价并提交？输入 yes 确认：").strip().lower() == "yes":
    scan_job = scan.confirm()
    for theta, val in zip(angles, scan_job.result(timeout=300)):
        print(theta, "->", float(val))
else:
    print("未提交。")
```

## 4. 在云模拟器上读取概率 {#simulator}

| 模拟方式 | 适用目标 | 如何使用 |
| --- | --- | --- |
| 全振幅（`origin:full_amplitude`） | 计算理想测量概率 | 使用下方 `qml.probs` 示例读取概率数组 |
| 含噪（`origin:full_amplitude`） | 查看噪声对概率的影响 | 在下方 `sim` 设备上增加 [Core 含噪 `configuration_data`](devices.html#noise) |
| 部分振幅 / 单振幅 | 读取指定基态的复数振幅 | 按 [Core 模拟器配置](devices.html#sim-config)提交无测量线路读取 `amplitudes` |

在全振幅云模拟器上读取概率时，QNode **不加 `@qml.set_shots`** 并返回单个 `qml.probs`，同时通过 `provider_probability_shots` 指定云端执行与计费预算：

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

sim_prepared = sim.prepare(sim_bell.construct((), {}))
print("submission_ids:", sim_prepared.submission_ids)
print("quote:", sim_prepared.quote.to_dict())

if input("接受模拟器报价并提交？输入 yes 确认：").strip().lower() == "yes":
    sim_job = sim_prepared.confirm()
    print("Probabilities:", sim_job.result(timeout=300))
else:
    print("未提交。")
```

## 下一步

- [13 真机选位与配置](qubit-picking.html)　在 Core、Qiskit 或 PennyLane 中指定物理比特并调整真机配置。
- [14 常见问题](troubleshooting.html#pennylane-recover)　等待超时或确认中断时，凭保存的提交编号找回原任务。
- [下载本页 Notebook（.ipynb）](sdk_user_guide_pennylane_measurements.ipynb)
