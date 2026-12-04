# 使用 Qiskit

完成[安装与认证](setup.html#plugins)后，即可通过 `QuantumSourceService` 将手头的 `QuantumCircuit` 提交到在线量子真机并读取测量计数。

## 1. 选择 Qiskit 接口 {#choose-interface}

| 你的目标 | 使用接口 | 输入内容 | 结果读取 |
| --- | --- | --- | --- |
| **运行线路拿测量计数** | [**Backend**](qiskit.html#backend)（本页） | 带测量的 `QuantumCircuit` | `job.result().get_counts()` |
| **按标准 V2 接口采样计数** | [**Sampler**](qiskit-primitives.html#sampler) | 一条或多条带测量的线路 | `result[i].data.meas.get_counts()` |
| **计算观测量期望值** | [**Estimator**](qiskit-primitives.html#estimator) | 无测量态制备线路 + `SparsePauliOp` | `result[i].data.evs` 与 `stds` |

## 2. 连接服务并选择真机 {#devices}

本页默认使用环境变量。使用其他认证方式时，先按[第 02 章第 4.4 节](setup.html#reuse-connection)复用已有连接。

先通过 `service.backends(online=True)` 列出当前在线的量子真机，选定目标真机的 `short_code`（若希望先在云端模拟器上验证 Qiskit 线路的理想概率，见 [10 映射与编译 · 在云模拟器上计算概率](qiskit-config.html#cloud-sim)）：

```python
from qiskit import QuantumCircuit
from quantum_source_qiskit import QuantumSourceService

# 自动读取环境变量；需用 FULL 钱包时改为 currency="FULL"
service = QuantumSourceService(currency="OPEN")

for item in service.backends(online=True):
    if item.get("is_hardware"):
        print(item["short_code"], "|", item.get("name"), "| qubits:", item.get("num_qubits"))
```

将下方 `<hardware_short_code>` 替换为你选中的在线真机短码：

```python
backend = service.return_backend("<hardware_short_code>")
organization_id = None  # 多组织账号请填入目标 org_id
```

## 3. 用 Backend 运行线路 {#backend}

### 3.1 准备线路并核对报价（不扣费）

构造一条带测量的双比特 Bell 线路调用 `backend.prepare(...)`。由于 `prepare` 支持一次传入单条或多条线路，返回的 `prepared.submissions` 统一以列表形式保存每条子任务的提交记录：

```python
qc = QuantumCircuit(2)
qc.h(0)
qc.cx(0, 1)
qc.measure_all()

prepared = backend.prepare(
    qc,
    shots=128,
    organization_id=organization_id,
    name="qiskit-bell",
)
print("submission_ids:", [item.preparation.id for item in prepared.submissions])
print("quote:", prepared.quote.to_dict())
```

保存打印出的 `submission_ids`，核对目标真机、钱包和报价金额无误后，单独运行下方代码确认提交：

```python
job = prepared.confirm()
```

### 3.2 读取测量次数

`job.result(timeout=300)` 最多在本地等待 300 秒；任务完成后调用 `get_counts()` 查看各比特串出现的整数次数：

```python
result = job.result(timeout=300)
print("Counts:", result.get_counts())
```

在 `origin:WK_C180` 真机（`shots=128`）上的典型输出形如：`Counts: {'00': 64, '01': 5, '10': 3, '11': 56}`。

本源真机开启[读出修正](qubit-picking.html#hardware-options)后，`get_counts()` 仍返回原始整数计数。如需读取同一任务的修正分布，见[第 13 章的 `job.provider_outputs()` 用法](qubit-picking.html)。

### 3.3 超时或只拿到回执怎么办 {#recover}

- **等待超时**：原任务仍在云端运行，稍后对**同一个 `job`** 再次调用 `job.result(timeout=300)` 即可。
- **只收到回执**：若 `confirm()` 返回 `PreparedSubmissionReceipt`，调用只读方法 `prepared.recover()` 查询原提交（完整恢复代码见 [14 常见问题](troubleshooting.html)）。

## 下一步

- [09 采样与期望值](qiskit-primitives.html)　使用 `Sampler` 采样计数或使用 `Estimator` 计算期望值。
- [10 映射与编译](qiskit-config.html)　指定芯片物理比特、调整编译选项或在云模拟器上验证概率。
- [下载本页 Notebook（.ipynb）](sdk_user_guide_qiskit.ipynb)
