# 报价与提交（Core SDK）

先用[第 05 章](devices.html#list-devices)查到的设备短码配置任务，再选择线路输入方式。完整运行脚本见[第 04 章](core-basics.html)。

## 1. 配置任务、组织和钱包 {#wallet}

**组织决定费用记在哪个账户。** 单组织账号保留 `None`。多组织账号可先运行下面的查询，找到目标组织的 `id`。

```python
from quantum_source_sdk import SchedulerClient

scheduler = SchedulerClient(currency="OPEN")
for org in scheduler.management.list_user_organizations(limit=20).organizations:
    print(org.id, org.name)
```

**钱包决定使用哪笔余额。** 每个组织的 `OPEN` 和 `FULL` 钱包独立结算，余额不自动互转。默认使用 `OPEN`。使用 `FULL` 时，将上面的 `currency` 改成 `"FULL"`，重新创建客户端后再获取报价。

确认报价前，也可以先用代码查询指定组织的可用余额与预占余额（余额不足时确认提交会返回 `HTTP 402`）：

```python
# 将 <org_id> 替换为上一步查到的组织 id
balance = scheduler.management.get_credit_balance("<org_id>")
for w in balance.wallets:
    print(w.currency, "| 可用:", w.available, "| 预占:", w.reserved)
```

若接续[第 05 章](devices.html)已构造的物理选位或模拟器配置，跳过下方默认 `config` 与 `qasm`，直接将对应配置和线路变量传给 `prepare_submission` 即可。

```python
from quantum_source_sdk import JobSubmissionConfig

config = JobSubmissionConfig(
    backend_class_id="<online_short_code>",
    organization_id=None,  # 多组织账号改为目标组织的 id
    name="first-bell",
    shots=128,
    input_format="openqasm2",
)
```

| 想设置什么 | 参数 | 怎么填 |
| --- | --- | --- |
| 运行设备 | `backend_class_id` | 必填，使用设备短码 |
| 任务名称 | `name` | 必填，方便在平台查找 |
| 采样次数 | `shots` | 填正整数，本例为 128 |
| 付费组织 | `organization_id` | 只有一个组织时可省略 |
| 线路格式 | `input_format` | 按文件内容选 `openqasm2` 或 `openqasm3` |
| 设备选项 | `configuration_data` | 按需填写，见[设备与配置](devices.html) |

## 2. 线路写在代码里，还是保存在文件里

**下面两种方式只运行一种。** 每次调用只能传入 `file_content` 或 `file_path` 其中之一，都会返回一份待确认的报价。

### 2.1 线路写在 Python 里

用 `file_content` 传入字节串。已有字符串可以先调用 `.encode("utf-8")`。

```python
qasm = b"""OPENQASM 2.0;
include "qelib1.inc";
qreg q[2];
creg c[2];
h q[0];
cx q[0],q[1];
measure q -> c;
"""
prepared = scheduler.prepare_submission(config, file_content=qasm)
```

### 2.2 已有本地文件

用 `file_path` 指定文件路径。示例假设当前工作目录下有一份 OpenQASM 2.0 文件 `bell.qasm`。

```python
prepared = scheduler.prepare_submission(config, file_path="bell.qasm")
```

## 3. 查看报价并确认提交 {#confirm}

运行上面任一示例后，先保存提交编号并查看报价。此时尚未向设备提交任务。

```python
submission_id = prepared.preparation.id
print("提交编号", submission_id)
print(prepared.quote.to_dict())
```

先核对设备、采样次数、钱包和金额。核对报价后输入 `yes` 才会提交，直接回车或输入其他内容会跳过这次提交。

```python
if input("接受报价并提交？输入 yes 确认：").strip().lower() == "yes":
    job = prepared.confirm()
    print(job.id, job.status)
else:
    print("未提交。")
```

默认会等待任务完成。需要异步提交时，将上面的 `prepared.confirm()` 换成 `prepared.confirm(wait=False)` 并跳过紧接着的任务编号输出。确认后请[凭原编号查询](results.html#resume)，不要再次确认。

## 4. 自动接受报价

`scheduler.submit_job(...)` 默认自动接受报价，适用于已获授权的自动化程序。交互示例统一使用上面的先报价、再输入 `yes` 的流程。同一个任务不要再用自动接口提交一次。

## 5. 一次提交多条线路

以下示例读取两份本地文件。每条线路对应一份配置，两个列表按顺序一一配对。先看整批报价，再决定是否确认。

```python
from dataclasses import replace
from pathlib import Path

files = [Path("bell.qasm"), Path("second.qasm")]
configs = [replace(config, name=f.stem) for f in files]
batch = scheduler.prepare_submissions(
    configs, file_contents=[f.read_bytes() for f in files]
)
print([item.preparation.id for item in batch.submissions])
print(batch.quote.to_dict())
```

```python
if input("接受整批报价并提交？输入 yes 确认：").strip().lower() == "yes":
    jobs = batch.confirm()
else:
    print("未提交。")
```

## 下一步

- [07 查询与结果](results.html)　查看排队状态，取消尚未派发的任务，或读取运行结果。
- [下载本页 Notebook（.ipynb）](sdk_user_guide_submission.ipynb)
