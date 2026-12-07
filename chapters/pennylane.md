# 使用 PennyLane

完成[安装与认证](setup.html#plugins)后，即可通过 `qml.device("quantum_source.device", ...)` 将手头的 PennyLane `QNode` 提交到在线量子真机执行，并按 `return` 定义还原测量结果。

## 1. 选择运行方式 {#choose-mode}

| 你的目标 | 设备参数 | 调用方式 | 结果读取 |
| --- | --- | --- | --- |
| **先核对报价，再确认提交**（推荐交互使用） | `auto_approve_quote=False` | `tape = qnode.construct(args, kwargs)` → `prepared = dev.prepare(tape)` → `job = prepared.confirm()` | `job.result(timeout=300)` |
| **自动批准报价，直接调用**（自动化脚本或求梯度） | `auto_approve_quote=True`（默认） | 直接像普通函数一样调用，如 `circuit(theta)` | 直接返回测量结果 |

- `qnode.construct(args, kwargs)` 只在本地生成当次运行的线路对象 `tape`，不会联网或扣费；本手册交互示例统一使用先看报价、输入 `yes` 后再提交的流程。
- 若使用 `qml.grad` 计算参数移位梯度或运行变分优化循环，在创建设备时保留 `auto_approve_quote=True` 并在 `@qml.qnode` 中指定 `diff_method="parameter-shift"`，插件会自动批准各移位线路批次并返回梯度。

## 2. 连接服务并选择真机 {#device}

下方代码默认读取[第 02 章配置的两个环境变量](setup.html#env-vars)：平台地址 `QUANTUM_SOURCE_API_URL` 与密钥文件路径 `QUANTUM_SOURCE_SDK_KEY`。若使用系统密码箱或手动传入密钥，先按[第 02 章第 4.4 节](setup.html#reuse-connection)复用已有连接。

先列出当前在线的量子真机，选定目标真机的 `short_code`（若希望先在云端模拟器上验证线路概率，见 [12 测量与参数扫描 · 在云模拟器上读取概率](pennylane-measurements.html#simulator)）：

```python
import pennylane as qml
from quantum_source_sdk import SchedulerClient

# 自动读取环境变量 QUANTUM_SOURCE_API_URL 与 QUANTUM_SOURCE_SDK_KEY；需用 FULL 钱包时改为 currency="FULL"
scheduler = SchedulerClient(currency="OPEN")

for item in scheduler.management.list_backend_classes(limit=50).backend_classes:
    if item.is_hardware and str(item.status).lower() == "online" and item.accepting_jobs is not False:
        print(item.short_code, item.name, "| 格式", item.supported_formats, "| 比特数", item.num_qubits)
```

将下方 `<hardware_short_code>` 替换为你选中的在线真机短码。单组织账号保留 `organization_id = None`；多组织账号请先[查询目标组织的编号](submission.html#wallet)，填入对应的 `org_id`。

**下例以 2 个逻辑比特（`wires=2`，等价于 `wires=[0, 1]`）为例。** 换用自己的线路时，将 `wires` 改为实际使用的比特数或标签列表（如 `wires=["a", "b"]`）：

```python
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

## 3. 用 QNode 运行线路 {#prepare}

### 3.1 构造线路并核对报价（不扣费）

保留 PennyLane 原有的量子门与测量写法，将 `@qml.qnode` 绑定到 `dev`，并用 `@qml.set_shots` 指定每条线路的采样次数（**下例采样 128 次**，实际实验请按需修改）。下面构造一条双比特 Bell 线路并获取报价：

```python
@qml.set_shots(128)  # 示例采样次数，按需修改
@qml.qnode(dev, diff_method=None)
def bell():
    qml.Hadamard(wires=0)
    qml.CNOT(wires=[0, 1])
    return qml.counts(wires=[0, 1])

tape = bell.construct((), {})
prepared = dev.prepare(tape)
print("submission_ids:", prepared.submission_ids)
print("quote:", prepared.quote.to_dict())
```

若你的 QNode 带有输入参数（例如 `def circuit(theta, phi=0.2):`），把位置参数元组和关键字参数字典依次传给 `construct` 即可，如 `circuit.construct((0.5,), {"phi": 0.2})`。

保存打印出的 `submission_ids`，检查目标真机、采样次数、钱包和金额。核对报价后输入 `yes` 才会提交，直接回车或输入其他内容会跳过这次提交：

```python
job = None
if input("接受报价并提交？输入 yes 确认：").strip().lower() == "yes":
    job = prepared.confirm()
    print("platform_job_ids:", job.platform_job_ids)
else:
    print("未提交。")
```

`prepared.confirm()` 确认后立即返回任务句柄；平台尚未分配底层任务号时，`job.platform_job_ids` 可以暂时为空元组。若希望一步确认并等待结果，也可使用 `prepared.confirm(wait=True, timeout=300)`。

### 3.2 读取测量次数 {#counts}

`job.result(timeout=300)` 最多在本地等待 300 秒，计算完成后按 QNode 的 `return` 还原结果：

```python
if job is not None:
    counts = job.result(timeout=300)
    print("Counts:", counts)
    print("Total shots:", sum(counts.values()))
```

在 `origin:WK_C180` 真机（`shots=128`）上的典型输出形如 `{'00': 61, '01': 7, '10': 4, '11': 56}`，各项次数之和等于采样次数。

- 本源真机开启[读出修正](qubit-picking.html#hardware-options)后，`qml.counts` 仍返回真实整数计数；需要读取同一任务的修正分布时，见[第 13 章](qubit-picking.html#corrected-read)。
- 需要读取概率、样本或计算期望值时，见 [12 测量与参数扫描](pennylane-measurements.html)。

### 3.3 等待超时或确认中断怎么办 {#recover}

- **等待超时**：原任务仍在云端排队或运行，稍后对**同一个 `job`** 再次调用 `job.result(timeout=300)` 即可，切勿重跑 `prepare + confirm`。
- **确认中断**：调用只读方法 `prepared.recover()` 查询已尝试提交的任务；重启会话后可凭保存的 `submission_ids` 找回结果（见 [14 常见问题](troubleshooting.html#pennylane-recover)）。

## 下一步

- [12 测量与参数扫描](pennylane-measurements.html)　读取概率、计算期望值、批量扫描参数，或在云模拟器上运行。
- [13 真机选位与配置](qubit-picking.html)　指定芯片物理比特，或调整真机的编译与读出修正选项。
- [下载本页 Notebook（.ipynb）](sdk_user_guide_pennylane.ipynb)
