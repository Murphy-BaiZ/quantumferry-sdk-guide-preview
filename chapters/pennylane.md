# 使用 PennyLane

完成[安装与认证](setup.html#plugins)后，即可通过 `qml.device("quantum_source.device", ...)` 将已有的 PennyLane 线路提交到在线量子真机，并按 QNode 的 `return` 读取测量结果。

## 1. 连接服务并选择真机 {#device}

本页默认使用环境变量。使用其他认证方式时，先按[第 02 章第 4.4 节](setup.html#reuse-connection)复用已有连接。

列出在线真机，根据线路需要的比特数选择设备，记下设备短码 `short_code`。

```python
import pennylane as qml
from quantum_source_sdk import SchedulerClient

scheduler = SchedulerClient(currency="OPEN")
page = scheduler.management.list_backend_classes(limit=50)
for item in page.backend_classes:
    if item.is_hardware and item.status.lower() == "online":
        print(item.short_code, "|", item.name, "| qubits:", item.num_qubits)
```

将 `<hardware_short_code>` 换成选中的真机短码。单组织账号保留 `None`，多组织账号先[查询目标组织的编号](submission.html#wallet)，将 `organization_id` 设为查询到的 `org.id`。

**下例使用两个逻辑比特，每条线路采样 128 次。** 换用自己的线路时，按需修改比特标签 `wires` 和采样次数 `shots`。

```python
organization_id = None  # 多组织账号请填入目标 org_id
wires = [0, 1]          # 示例中的逻辑比特标签
shots = 128             # 示例中的采样次数

dev = qml.device(
    "quantum_source.device",
    wires=wires,
    backend="<hardware_short_code>",
    scheduler=scheduler,
    organization_id=organization_id,
    auto_approve_quote=False,
)
```

如果逻辑比特从 `0` 连续编号，也可以直接填写比特数。例如，`wires=2` 与 `wires=[0, 1]` 等价。

## 2. 用 QNode 运行线路 {#prepare}

### 2.1 准备线路并核对报价（不扣费）

已有 QNode 时，保留原来的量子门和测量语句，将 `@qml.qnode` 绑定到 `dev`，用 `@qml.set_shots` 设置采样次数。下面的含参线路返回各比特串的测量次数。

```python
@qml.set_shots(shots)
@qml.qnode(dev, diff_method=None)
def circuit(theta):
    for wire in dev.wires:
        qml.RY(theta, wires=wire)
    return qml.counts(wires=dev.wires)
```

用 `circuit.construct(args, kwargs)` 将参数代入线路，生成本次运行的 `tape`。

| 调用方式 | 构造线路 |
| --- | --- |
| 无参数 `circuit()` | `circuit.construct((), {})` |
| 一个位置参数 `circuit(theta)` | `circuit.construct((theta,), {})` |
| 多个位置参数 `circuit(theta, phi)` | `circuit.construct((theta, phi), {})` |
| 关键字参数 `circuit(theta=theta)` | `circuit.construct((), {"theta": theta})` |

```python
theta = 0.5
tape = circuit.construct((theta,), {})
prepared = dev.prepare(tape)
print("submission_ids:", prepared.submission_ids)
print("quote:", prepared.quote.to_dict())
```

保存 `submission_ids`，核对设备、钱包和金额。核对报价后输入 `yes` 才会提交，直接回车或输入其他内容会跳过这次提交。

```python
job = None
if input("接受报价并提交？输入 yes 确认：").strip().lower() == "yes":
    job = prepared.confirm()
else:
    print("未提交。")
```

### 2.2 读取测量次数 {#counts}

`job.result(timeout=300)` 最多在本地等待 300 秒。使用 `qml.counts` 时，返回字典的键是按 `qml.counts(wires=...)` 中的比特顺序排列的比特串，值是该比特串出现的次数。

```python
if job is not None:
    counts = job.result(timeout=300)
    print("Counts:", counts)
    print("Total shots:", sum(counts.values()))
```

各项计数之和应等于 `shots`。需要概率、样本或期望值时，按[第 12 章的测量表](pennylane-measurements.html#measurements)更换 `return`，并用对应的变量接收结果。

### 2.3 等待超时或确认中断怎么办 {#recover}

- **等待超时**　稍后对同一个 `job` 再次调用 `job.result(timeout=300)`，无需重新提交。
- **确认中断**　用 `prepared.recover()` 查询已尝试提交的任务。重启会话后，可凭保存的 `submission_ids` [逐个找回原始结果](results.html#resume)。

## 3. 指定物理比特（可选） {#options}

默认由平台自动选位。需要固定位置时，用 `physical_qubits` 为 `dev.wires` 中的每个逻辑比特指定一个不同的可用物理比特。**整条线路共用一份映射，逐条核对指令的作用位置。**

**查看真机支持的指令和位置。** 如果真机不支持固定选位，沿用[第 2 节的自动选位](#prepare)即可。

```python
caps = dev.provider_capabilities
print("支持固定选位", caps.supports_execution_path("physical"))
print("可用物理比特", caps.available_qubits)
positions = {gate.name: gate.qargs for gate in caps.client_instructions}
print("可查询的指令", list(positions))
```

**如何判断一组位置能不能用？** 按门的 `wires` 顺序，把每个逻辑标签换成对应的物理编号，再查这条指令的 `qargs` 是否包含这组完整编号。门作用于几个比特，就一起核对几个编号。

以三比特门 `qml.Toffoli(wires=[2, 0, 1])` 为例。假设映射为 `{0: 3, 1: 7, 2: 5}`，按这个门的输入顺序查表。

| 比特编号 | 控制比特 1 | 控制比特 2 | 目标比特 |
| --- | --- | --- | --- |
| 线路中的逻辑标签 | `2` | `0` | `1` |
| 映射后的物理编号 | `5` | `3` | `7` |

若真机列出了对应指令 `ccx`，用 `(5, 3, 7) in positions["ccx"]` 核对。仅凭这三个比特两两相连，无法判断真机是否支持在这里直接执行该门。

如果一个门需要分解，就按分解后的每条指令核对位置。设备未列出相关指令或无法确认分解结果时，建议使用自动选位。

**按选定的位置查看报价。** 回到[第 2 节](#prepare)的双比特线路，假设物理比特 `3` 和 `7` 均支持所需的 `ry` 和测量指令，用下方代码替换原来的报价步骤。

```python
# 示例编号，请根据目标真机的查询结果替换
physical_qubits = {0: 3, 1: 7}
prepared = dev.prepare(tape, physical_qubits=physical_qubits)
print("submission_ids:", prepared.submission_ids)
print("quote:", prepared.quote.to_dict())
```

## 下一步

- [12 测量与参数扫描](pennylane-measurements.html)　一次读取多种结果，或批量运行多组参数。
- [云模拟器与结果类型](pennylane-measurements.html#simulator)　选择全振幅、含噪、部分振幅或单振幅模拟。
- [下载本页 Notebook（.ipynb）](sdk_user_guide_pennylane.ipynb)
