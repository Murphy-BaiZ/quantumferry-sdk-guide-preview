# 测量与参数扫描（PennyLane）

修改 QNode 的 `return` 语句即可获取计数、概率、样本或观测量期望值；也可以一次传入多组参数合并报价并按序读取结果。同一页的多份报价相互独立，需要分别输入 `yes` 确认。

先填入[在线真机短码](pennylane.html#device)运行下方共用连接代码（换用自己的线路时按需修改 `wires`）：

```python
import pennylane as qml
from pennylane import numpy as pnp
from quantum_source_sdk import SchedulerClient

scheduler = SchedulerClient(currency="OPEN")
organization_id = None  # 多组织账号请填入目标 org_id

dev = qml.device(
    "quantum_source.device",
    wires=2,                # 示例使用 2 个逻辑比特；按需改为你的比特数或标签列表
    backend="<hardware_short_code>",
    scheduler=scheduler,
    organization_id=organization_id,
    auto_approve_quote=False,
)
```

## 1. QNode 支持哪些测量结果 {#measurements}

下表中，`wires` 是要测量的逻辑比特列表，`n` 是该列表的长度，`shots` 是每条任务的采样次数，`obs` 是要测量的观测量。

| 你的目标 | QNode 的 `return` 语句 | 有限采样时 `job.result()` 的返回值 |
| --- | --- | --- |
| 统计各比特串出现的次数 | `return qml.counts(wires=wires)` | `dict[str, int]`，键为按 `wires` 顺序排列的比特串，值为整数次数 |
| 读取各比特串频率 | `return qml.probs(wires=wires)` | 长度为 2ⁿ 的频率数组，按比特串二进制值升序排列 |
| 读取统计样本 | `return qml.sample(wires=wires)` | 单比特形状为 `(shots,)`，多比特为 `(shots, n)`，每列对应一个比特 |
| 计算观测量期望值 | `return qml.expval(obs)` | 观测量的期望值（标量） |
| 计算观测量方差 | `return qml.var(obs)` | 观测量的方差（标量） |

- `wires` 决定比特串从左到右的顺序，只关心部分比特时传入对应标签列表即可。`qml.sample` 根据设备返回的整数计数重建样本，不代表硬件逐次采样的先后顺序。
- 本源真机开启[读出修正](qubit-picking.html#hardware-options)（`amend_flag=1` 或 `3`）时，**`qml.expval` 使用设备返回的修正分布加权计算**，而 `counts`、`probs` 和 `sample` 仍来自原始整数计数（因此同一次任务中由 `counts` 换算出的值不一定等于修正后的 `expval`）。修正模式下不支持 `qml.var`；需要计算方差时请传入 `configuration_data={"amend_flag": 0}`（见[第 13 章](pennylane-config.html#config)）。

## 2. 一次读取多种测量结果 {#multiple}

在 QNode 的 `return` 中用逗号分隔多个测量项，调用 `job.result()` 时按相同顺序解包接收。下例在同一条含参线路上同时读取比特 `0` 的计数、频率数组和 `Z` 期望值（三项共用同一计算基，只需 1 条底层任务）：

```python
@qml.set_shots(128)
@qml.qnode(dev, diff_method=None)
def multi_measure(theta):
    qml.RY(theta, wires=0)
    qml.CNOT(wires=[0, 1])
    return (
        qml.counts(wires=[0], all_outcomes=True),
        qml.probs(wires=[0]),
        qml.expval(qml.Z(0)),
    )

stats_tape = multi_measure.construct((0.42,), {})
prepared_stats = dev.prepare(stats_tape)
print("submission_ids:", prepared_stats.submission_ids)
print("task_count:", prepared_stats.task_count, "| total_shots:", prepared_stats.total_shots)
print("quote:", prepared_stats.quote.to_dict())
```

保存提交编号，核对本次报价后输入 `yes` 确认，直接回车跳过：

```python
if input("接受报价并提交？输入 yes 确认：").strip().lower() == "yes":
    stats_job = prepared_stats.confirm()
    counts, probs, expval_z = stats_job.result(timeout=300)
    print("Counts:", counts)
    print("Probs:", probs)
    print("Expval <Z0>:", float(expval_z))
else:
    print("未提交。")
```

## 3. 计算哈密顿量期望值与测量基分组 {#expval}

`qml.expval` 支持泡利算符、张量积（如 `qml.Z(0) @ qml.Z(1)`）、线性组合以及 `qml.Hamiltonian`。当观测量包含**不对易的测量项**时，PennyLane 会自动按对易关系拆分为多个测量基任务，每条任务各自执行设定的 `shots` 次采样，完成后再合成为一个标量期望值。

下例的哈密顿量中，`Z(0)` 与 `Z(0) @ Z(1)` 共用 Z 测量基，`X(0) @ X(1)` 使用 X 测量基，因此 `prepared_energy.task_count` 为 `2`、`total_shots` 为 `256`。确认前可查看这两个属性核对实际展开的任务量：

```python
hamiltonian = (
    0.3 * qml.Z(0)
    + 0.5 * (qml.Z(0) @ qml.Z(1))
    + 0.2 * (qml.X(0) @ qml.X(1))
)

@qml.set_shots(128)
@qml.qnode(dev, diff_method=None)
def energy_circuit(theta):
    qml.RY(theta, wires=0)
    qml.CNOT(wires=[0, 1])
    return qml.expval(hamiltonian)

energy_tape = energy_circuit.construct((0.5,), {})
prepared_energy = dev.prepare(energy_tape)
print("submission_ids:", prepared_energy.submission_ids)
print("task_count:", prepared_energy.task_count, "| total_shots:", prepared_energy.total_shots)
print("quote:", prepared_energy.quote.to_dict())
```

保存提交编号，核对本次报价后输入 `yes` 确认，直接回车跳过：

```python
if input("接受哈密顿量报价并提交？输入 yes 确认：").strip().lower() == "yes":
    energy_job = prepared_energy.confirm()
    energy = energy_job.result(timeout=300)
    print("Hamiltonian expectation:", float(energy))
else:
    print("未提交。")
```

## 4. 批量运行多组参数 {#sweep}

需要对同一个 QNode 扫描多组参数时，将每组位置参数写成一个元组（单参数如 `(0.1,)`，双参数如 `(0.1, 0.2)`），生成 `tape` 列表后一并交给 `dev.prepare(tapes)`（若只对单个旋转门扫描一维数组，也可直接把 `pnp.array([0.1, 0.5, 1.0], requires_grad=False)` 传入线路构造单条广播 `tape`）。

```python
param_sets = [(0.1,), (0.5,), (1.0,)]
sweep_tapes = [energy_circuit.construct(args, {}) for args in param_sets]

prepared_sweep = dev.prepare(sweep_tapes)
print("submission_ids:", prepared_sweep.submission_ids)
print("task_count:", prepared_sweep.task_count, "| total_shots:", prepared_sweep.total_shots)
print("quote:", prepared_sweep.quote.to_dict())
```

保存提交编号，核对整批任务数、总采样次数与总金额后输入 `yes` 确认整批，直接回车跳过：

```python
if input("接受整批参数扫描报价并提交？输入 yes 确认：").strip().lower() == "yes":
    sweep_job = prepared_sweep.confirm()
    results = sweep_job.result(timeout=300)
    for args, val in zip(param_sets, results):
        print(args, "->", float(val))
else:
    print("未提交。")
```

`results[i]` 对应第 `i` 组参数 `param_sets[i]`；若 QNode 返回多个测量项，先取出 `results[i]` 再按 `return` 顺序解包即可。

## 下一步

- [13 配置与选位](pennylane-config.html)　调整真机编译与读出修正选项、指定物理比特、连接云端模拟器，或了解参数移位求梯度。
- [15 常见问题](troubleshooting.html#pennylane-recover)　等待超时或确认中断时，凭保存的提交编号找回原任务。
- [下载本页 Notebook（.ipynb）](sdk_user_guide_pennylane_measurements.ipynb)
