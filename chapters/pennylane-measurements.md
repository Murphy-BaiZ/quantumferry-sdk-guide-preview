# 测量与参数扫描（PennyLane）

- **同一组参数，读取多种结果**　[在同一条线路上指定多个测量](#multiple)，按测量顺序读取结果。
- **同一条线路，运行多组参数**　[批量传入参数](#sweep)，按参数组的输入顺序读取结果。
- **使用云模拟器**　按[需要的结果类型](#simulator)选择模拟方式。

## 1. 选择测量结果 {#measurements}

在 QNode 的 `return` 中指定测量方式。下表中，`wires` 是要测量的逻辑比特列表，`n` 是列表长度，`shots` 是每条线路的采样次数，`obs` 是要测量的观测量。

| 你的目标 | QNode 的返回语句 | 真机采样时 `job.result()` 的返回值 |
| --- | --- | --- |
| 统计各比特串出现的次数 | `return qml.counts(wires=wires)` | 字典，键为比特串，值为整数次数 |
| 读取测量概率 | `return qml.probs(wires=wires)` | 长度为 2ⁿ 的频率数组，按比特串的二进制值升序排列 |
| 读取测量样本 | `return qml.sample(wires=wires)` | 单比特为 `(shots,)`，多比特为 `(shots, n)`，每列对应一个比特 |
| 计算期望值 | `return qml.expval(obs)` | 观测量的期望值，标量 |
| 计算方差 | `return qml.var(obs)` | 观测量的方差，标量 |

- `wires` 决定比特串从左到右的顺序。只关心部分比特时，传入相应的标签列表即可。插件根据计数重建 `sample`，无法还原真机采样的先后顺序。
- 本源真机开启[读出修正](qubit-picking.html#hardware-options)（`amend_flag=1` 或 `3`）时，`counts`、`probs` 和 `sample` 仍来自原始计数，`expval` 使用修正分布。计算 `var` 时，用 `dev.prepare(tape, configuration_data={"amend_flag": 0})` 关闭修正。

## 2. 一次读取多种测量结果 {#multiple}

在 QNode 的 `return` 中用逗号分隔多个测量项。读取结果时，按相同顺序接收各项返回值。

| 需要的结果 | QNode 的返回语句 | 如何接收结果 |
| --- | --- | --- |
| 只读计数 | `return qml.counts(wires=wires)` | `counts = job.result()` |
| 计数和概率 | `return qml.counts(wires=wires), qml.probs(wires=wires)` | `counts, probs = job.result()` |
| 两个观测量的期望值 | `return qml.expval(obs_a), qml.expval(obs_b)` | `value_a, value_b = job.result()` |

**准备线路并查看报价。** 已有[第 11 章的线路](pennylane.html#prepare) `tape` 时，可以直接替换测量项，保留原来的量子门、参数和采样次数。下例同时读取同一组比特的计数和概率。

```python
wires = list(dev.wires)  # 也可以只填要测量的比特标签
measured = tape.copy(measurements=[
    qml.counts(wires=wires),
    qml.probs(wires=wires),
])
stats = dev.prepare(measured)
print("submission_ids:", stats.submission_ids)
print("quote:", stats.quote.to_dict())
```

**确认执行并读取结果。** 保存提交编号。核对报价后输入 `yes` 才会提交，直接回车或输入其他内容会跳过这次提交。只想批量运行不同参数时，可直接跳到[第 3 节](#sweep)。

```python
if input("接受报价并提交？输入 yes 确认：").strip().lower() == "yes":
    stats_job = stats.confirm()
    counts, probs = stats_job.result(timeout=300)
    print("Counts:", counts)
    print("Probabilities:", probs)
else:
    print("未提交。")
```

## 3. 批量运行多组参数 {#sweep}

**准备参数并查看报价。** 对[已有的 QNode](pennylane.html#prepare) `circuit`，将每组位置参数写成一个元组。单参数用 `(theta,)`，双参数用 `(theta, phi)`。将 `param_sets` 换成你的参数列表即可。

```python
param_sets = [(0.1,), (0.5,)]
tapes = [circuit.construct(args, {}) for args in param_sets]
scan = dev.prepare(tapes)
print("submission_ids:", scan.submission_ids)
print("Tasks:", scan.task_count, "Total shots:", scan.total_shots)
print("quote:", scan.quote.to_dict())
```

每组参数都沿用 `circuit` 的 `return`。若测量基不同，一组参数可能拆成多个任务。确认前查看 `task_count` 和 `total_shots`，核对任务数与总采样次数。

**确认整批任务并读取结果。** 保存提交编号，核对整批报价。输入 `yes` 确认整批，直接回车跳过。

```python
if input("接受整批参数扫描报价并提交？输入 yes 确认：").strip().lower() == "yes":
    scan_job = scan.confirm()
    results = scan_job.result(timeout=300)
    for args, result in zip(param_sets, results):
        print(args, result)
else:
    print("未提交。")
```

`results[i]` 对应 `param_sets[i]`。如果 QNode 返回多个测量项，先按参数组取出 `results[i]`，再按 `return` 顺序解包。

## 4. 在云模拟器上读取结果 {#simulator}

| 你的目标 | 模拟方式 | 结果读取 |
| --- | --- | --- |
| 计算理想测量概率 | 全振幅 | 使用下方的 `qml.probs` 读取概率数组 |
| 查看噪声对概率的影响 | 含噪 | 通过 [Core SDK 配置噪声模型](devices.html#noise)，读取含噪概率 |
| 读取多个指定基态的复数振幅 | 部分振幅 | 通过 [Core SDK](devices.html#sim-config) 指定多个基态，读取 `amplitudes` |
| 读取一个指定基态的复数振幅 | 单振幅 | 通过 [Core SDK](devices.html#sim-config) 指定一个基态，读取 `amplitudes` |

**准备全振幅模拟任务。** 沿用[第 11 章](pennylane.html#device)的 `scheduler`、`organization_id` 和 `shots`。已有 PennyLane 线路时，可直接用它的 `tape`，无需先在真机上运行。

```python
wires = list(tape.wires)
sim = qml.device(
    "quantum_source.device",
    wires=wires, backend="origin:full_amplitude",
    scheduler=scheduler, organization_id=organization_id,
    provider_probability_shots=shots, auto_approve_quote=False,
)
prob_tape = tape.copy(measurements=[qml.probs(wires=wires)], shots=None)
prob_task = sim.prepare(prob_tape)
print("submission_ids:", prob_task.submission_ids)
print("quote:", prob_task.quote.to_dict())
```

设置 `shots=None` 并只保留一个 `qml.probs`，插件直接读取云端返回的概率。`provider_probability_shots` 指定云端执行和计费使用的采样次数。

**确认执行并读取概率。** 保存提交编号。核对报价后输入 `yes` 才会提交，直接回车或输入其他内容会跳过这次提交。

```python
if input("接受报价并提交？输入 yes 确认：").strip().lower() == "yes":
    prob_job = prob_task.confirm()
    print("Probabilities:", prob_job.result(timeout=300))
else:
    print("未提交。")
```

## 下一步

- [找回原任务](pennylane.html#recover)　等待超时或确认中断时，按原编号查询。
- [下载本页 Notebook（.ipynb）](sdk_user_guide_pennylane_measurements.ipynb)
