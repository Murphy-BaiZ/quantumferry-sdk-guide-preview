# 使用 Qiskit

完成[安装与认证](setup.html#plugins)后，即可通过 `QuantumSourceService` 将手头的 `QuantumCircuit` 提交到在线量子真机并读取测量计数。

## 1. 选择 Qiskit 接口 {#choose-interface}

| 你的目标 | 使用接口 | 输入内容 | 结果读取 |
| --- | --- | --- | --- |
| **运行线路拿测量计数** | [**Backend**](qiskit.html#backend)（本页） | 带测量的 `QuantumCircuit` | `job.result().get_counts()` |
| **按标准 V2 接口采样计数** | [**Sampler**](qiskit-primitives.html#sampler) | 一条或多条带测量的线路 | `result[i].data.meas.get_counts()` |
| **计算观测量期望值** | [**Estimator**](qiskit-primitives.html#estimator) | 无测量态制备线路 + `SparsePauliOp` | `result[i].data.evs` 与 `stds` |

## 2. 连接服务并选择真机 {#devices}

下方代码默认读取[第 02 章配置的两个环境变量](setup.html#env-vars)：平台地址 `QUANTUM_SOURCE_API_URL` 与密钥文件路径 `QUANTUM_SOURCE_SDK_KEY`。若使用系统密码箱或手动传入密钥，先按[第 02 章第 4.4 节](setup.html#reuse-connection)复用已有连接。

先通过 `service.backends(online=True)` 列出当前在线的量子真机，选定目标真机的 `short_code`（若希望先在云端模拟器上验证 Qiskit 线路的理想概率，见 [10 映射与编译 · 在云模拟器上计算概率](qiskit-config.html#cloud-sim)）：

```python
from qiskit import QuantumCircuit
from quantum_source_qiskit import PreparedSubmissionReceipt, QuantumSourceService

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

保存打印出的 `submission_ids`，检查目标真机、钱包和金额。核对报价后输入 `yes` 才会提交，直接回车或输入其他内容会跳过这次提交。

```python
job = None
if input("接受报价并提交？输入 yes 确认：").strip().lower() == "yes":
    job = prepared.confirm()
else:
    print("未提交。")
```

### 3.2 读取测量次数

批量提交时，逐条检查线路状态。每条线路都已建单或处于 `queued`、`submitting` 状态时，SDK 就会返回任务对象，不必等厂商返回任务编号即可调用 `.result(timeout=300)` 等待（本地最多等待 300 秒）。若确认后只收到提交回执 `PreparedSubmissionReceipt`，先用 `prepared.recover()` 查询原提交。

```python
if isinstance(job, PreparedSubmissionReceipt):
    job = prepared.recover()

if isinstance(job, PreparedSubmissionReceipt):
    print("仍是提交回执，请保留原提交编号，稍后查询，不要重复提交。")
    print("submission_ids:", [item.preparation.id for item in prepared.submissions])
elif job is not None:
    result = job.result(timeout=300)
    print("Counts:", result.get_counts())
```

若 `recover()` 抛出平台异常，保留原提交编号并按[第 14 章](troubleshooting.html#12-qiskit-插件恢复与排队取消写法)处理，不要循环重试，也不要再次 `confirm()`。

以 `origin:WK_C180` 真机（`shots=128`）为例，典型输出形如：`Counts: {'00': 64, '01': 5, '10': 3, '11': 56}`。

`get_counts()` 始终返回原始整数计数；若所选真机开启了误差缓解（如读出修正），需同时查看修正分布时，见[第 13 章的 `job.provider_outputs()` 示例](qubit-picking.html#corrected-read)。

### 3.3 超时或只拿到回执怎么办 {#recover}

请用原任务或提交编号继续查询，不要重复提交。批次状态、查询异常和重启后的处理方法见[第 14 章](troubleshooting.html#12-qiskit-插件恢复与排队取消写法)。

## 下一步

- [09 采样与期望值](qiskit-primitives.html)　使用 `Sampler` 采样计数或使用 `Estimator` 计算期望值。
- [10 映射与编译](qiskit-config.html)　指定芯片物理比特、调整编译选项或在云模拟器上验证概率。
- [下载本页 Notebook（.ipynb）](sdk_user_guide_qiskit.ipynb)
