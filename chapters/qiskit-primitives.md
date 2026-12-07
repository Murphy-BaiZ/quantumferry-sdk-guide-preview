# 采样与期望值（Qiskit Primitives） {#connect}

- **Sampler**：输入带测量的线路，统计每种比特串出现的次数（`counts`）。
- **Estimator**：输入不含测量的态制备线路与观测量，计算期望值（`evs`）和标准误差（`stds`）。

Sampler 和 Estimator 各有一份报价，需要分别输入 `yes`。如果返回 `PreparedSubmissionReceipt`，先查询原提交。拿到任务对象后才能调用 `.result()`。详见[第 08 章](qiskit.html#recover)。

先填入[在线真机短码](qiskit.html#devices)运行下方共用代码，定义一条标准的无测量 2 比特 Bell 态线路 `circuit`（换用自己的线路时直接替换最后三行即可）：

```python
from qiskit import QuantumCircuit
from qiskit.quantum_info import SparsePauliOp
from quantum_source_qiskit import PreparedSubmissionReceipt, QuantumSourceService

service = QuantumSourceService(currency="OPEN")
backend = service.return_backend("<hardware_short_code>")
organization_id = None  # 多组织账号请填入目标 org_id

circuit = QuantumCircuit(2)
circuit.h(0)
circuit.cx(0, 1)
```

## 1. 用 Sampler 读取测量次数 {#sampler}

**准备线路并查看报价。** 用 `measure_all(inplace=False)` 生成一份带测量的副本传给 `sampler.prepare(...)`（若你的线路本身已含测量，直接传 `[circuit]`；需要批量运行多条线路或传入参数值时，按 `[qc1, qc2]` 或 `[(qc_param, [[0.0], [1.57]])]` 组织列表即可）：

```python
sampler = service.create_sampler(backend=backend, organization_id=organization_id)
measured = circuit.measure_all(inplace=False)

prepared_sampler = sampler.prepare([measured], shots=128)
print("submission_ids:", [item.preparation.id for item in prepared_sampler.submissions])
print("quote:", prepared_sampler.quote.to_dict())
```

**确认执行并读取计数。** 保存提交编号，核对本次报价后输入 `yes`，直接回车跳过。

```python
if input("接受 Sampler 报价并提交？输入 yes 确认：").strip().lower() == "yes":
    sampler_job = prepared_sampler.confirm()
    if isinstance(sampler_job, PreparedSubmissionReceipt):
        print("仅收到提交回执，请用 prepared_sampler.recover() 查询原提交。")
    else:
        sampler_result = sampler_job.result(timeout=300)
        counts = sampler_result[0].data.meas.get_counts()
        print("Counts:", counts)
else:
    print("未提交。")
```

- `meas` 是 `measure_all()` 默认创建的经典寄存器名；若你的线路使用自定义寄存器（如 `ClassicalRegister(2, "c")`），改为 `.data.c.get_counts()`。
- **多参数点逐点读取**：单个 PUB 传入多组参数值（如 `[(qc_param, [[0.0], [1.57]])]`）时，直接调用无索引的 `get_counts()` 会把所有参数点的采样次数合并在一起；请先取 `bits = sampler_result[0].data.meas`，再用 `bits.get_counts(0)`、`bits.get_counts(1)` 分别读取每个参数点的计数。传入多个 PUB 时，先用 `sampler_result[i]` 选择对应线路。
- 本源真机开启[读出修正](qubit-picking.html#hardware-options)后，Sampler 的 `get_counts()` 仍返回原始整数计数。

## 2. 用 Estimator 计算期望值 {#estimator}

**指定观测量并查看报价。** 直接复用[上方无测量 Bell 线路](#connect) `circuit`，搭配双比特观测量 `ZZ`（理想 Bell 态在 `ZZ` 下的理论期望值为 `1.0`；观测量的比特数须与线路一致）：

```python
estimator = service.create_estimator(backend=backend, organization_id=organization_id)
observable = SparsePauliOp("ZZ")

prepared_est = estimator.prepare([(circuit, [observable])], precision=0.1)
print("submission_ids:", [item.preparation.id for item in prepared_est.submissions])
print("quote:", prepared_est.quote.to_dict())
```

**确认执行并读取期望值。** 保存提交编号，核对本次报价后输入 `yes`，直接回车跳过。

```python
if input("接受 Estimator 报价并提交？输入 yes 确认：").strip().lower() == "yes":
    est_job = prepared_est.confirm()
    if isinstance(est_job, PreparedSubmissionReceipt):
        print("仅收到提交回执，请用 prepared_est.recover() 查询原提交。")
    else:
        est_result = est_job.result(timeout=300)
        data = est_result[0].data
        print("Expectation values:", data.evs)
        print("Standard errors:", data.stds)
else:
    print("未提交。")
```

- 一次传入多个观测量时，`data.evs` 和 `data.stds` 按观测量的输入顺序排列。
- **`precision` 与采样预算**：每组观测量的采样次数按 `ceil(1 / precision²)` 估算（例如 `precision=0.1` 约每组 100 次，`precision=0.05` 约每组 400 次）。实际拆分的任务数还取决于参数点与测量分组，确认前请以 `prepared_est.quote` 为准，采样数不能直接等价换算为收费金额。
- 本源真机开启[读出修正](qubit-picking.html#hardware-options)（`amend_flag=1` 或 `3`）时，Estimator 用修正分布计算 `data.evs`。此时通常无法从修正分布估计标准误差，`data.stds` 显示为 `NaN`。纯恒等观测量的标准误差为 `0`。

## 下一步

- [10 映射与编译](qiskit-config.html)　指定芯片物理比特，或调整真机编译与读出修正选项。
- [14 常见问题](troubleshooting.html)　遇到等待超时或收到回执时，凭已保存的 `submission_ids` 找回原任务。
- [下载本页 Notebook（.ipynb）](sdk_user_guide_qiskit_primitives.ipynb)
