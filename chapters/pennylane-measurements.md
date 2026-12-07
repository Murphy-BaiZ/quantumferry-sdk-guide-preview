# 测量与参数扫描（PennyLane）

修改 QNode 的 `return` 即可切换返回结果类型，也可以对同一含参线路一次扫描多组参数，或在云端模拟器上验证概率。同一页的多份报价相互独立，需要分别输入 `yes` 确认。

**只用云模拟器**可直接运行[第 4 节](#simulator)。使用真机时，先填入[在线真机短码](pennylane.html#device)，运行下面的连接代码。第 2、3 节共用这台设备。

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

使用本源悟空系列真机时，计算 `qml.var()` 前请先关闭读出修正，具体设置见[第 13 章](qubit-picking.html#wukong-options)。

## 2. 计算观测量期望值 {#expval}

将 QNode 的 `return` 设为 `qml.expval(...)`，即可计算单个泡利算符、张量积或哈密顿量的期望值：

```python
@qml.set_shots(128)
@qml.qnode(dev, diff_method=None)
def circuit(theta):
    qml.RY(theta, wires=0)
    qml.CNOT(wires=[0, 1])
    return qml.expval(qml.Z(0) @ qml.Z(1))

```

只做参数扫描时，定义好上面的 `circuit` 后直接运行[第 3 节](#sweep)，可以跳过下面这次单独报价。

```python
tape = circuit.construct((0.5,), {})
prepared = dev.prepare(tape)
print("submission_ids:", prepared.submission_ids)
print("任务数:", prepared.task_count, "总采样次数:", prepared.total_shots)
print("quote:", prepared.quote.to_dict())
```

**一次调用会产生几条任务？** 把上面 `qml.expval(...)` 中的观测量换成下表任意一项，重新构造线路并查看报价即可。下表按每条线路采样 128 次计算。

| 观测量 | 如何测量 | 任务数 | 总采样次数 |
| --- | --- | --- | --- |
| `0.5 * qml.Z(0) + 0.5 * qml.X(1)` | 在比特 0 上测 Z，在比特 1 上测 X，可以一起测 | 1 | 128 |
| `0.5 * qml.Z(0) + 0.5 * qml.X(0)` | 同一个比特上的 Z 和 X 不对易，需要分开测 | 2 | 256 |

换用自己的线路后，确认前请查看 `prepared.task_count`、`prepared.total_shots` 和本次报价。

核对报价后输入 `yes` 确认，直接回车跳过。

```python
if input("接受报价并提交？输入 yes 确认：").strip().lower() == "yes":
    job = prepared.confirm()
    print("Expectation value:", float(job.result(timeout=300)))
else:
    print("未提交。")
```

## 3. 批量运行多组参数 {#sweep}

先运行本页的真机连接代码和[第 2 节的线路定义](#expval)，无需确认单点报价。将每组参数对应的 `tape` 组成列表交给 `dev.prepare(tapes)`。下面的三个角度各测一次 ZZ，每个角度采样 128 次，共 3 条任务、384 次采样。结果与角度顺序一致。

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
import pennylane as qml
from quantum_source_sdk import SchedulerClient

# 本例独立选择钱包和组织。复用已有连接时，将 sim_scheduler 设为已有的 scheduler。
sim_scheduler = SchedulerClient(currency="OPEN")  # 使用 FULL 钱包时改为 "FULL"
sim_org_id = None  # 多组织账号请填入目标组织编号

sim = qml.device(
    "quantum_source.device",
    wires=2,
    backend="origin:full_amplitude",
    scheduler=sim_scheduler,
    organization_id=sim_org_id,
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
