# 快速开始：运行第一条 Bell 线路

> [!NOTE]
> 本章使用 Core SDK。使用框架插件时，可直接查看 [08 使用 Qiskit](qiskit.html) 或 [11 使用 PennyLane](pennylane.html)。

完成[安装与认证](setup.html)后，按以下四步运行一条 Bell 线路，验证设备连接和结果读取。需要一份能直接改用的完整脚本，见 [04 Core 完整示例](core-basics.html)。

## 1. 查看在线设备并选择目标

下方代码默认读取[第 02 章配置的两个环境变量](setup.html#env-vars)：平台地址 `QUANTUM_SOURCE_API_URL` 与密钥文件路径 `QUANTUM_SOURCE_SDK_KEY`。若使用系统密码箱或手动传入密钥，先按[第 02 章第 4.4 节](setup.html#reuse-connection)复用已有连接。

选择一台支持 OpenQASM 2 和测量、至少有两个可用比特的设备，将它的 `short_code` 填入下一步的 `backend_id`。如果列表中的信息不全，请先看[第 05 章的设备详情](devices.html#list-devices)。

单组织账号保留 `organization_id = None`。多组织账号请从下方列表中选择本次使用的组织，把对应的 `org.id` 填入 `organization_id`。

```python
from quantum_source_sdk import JobSubmissionConfig, ResultKind, SchedulerClient

scheduler = SchedulerClient()

for item in scheduler.management.list_backend_classes(limit=50).backend_classes:
    if str(item.status).lower() == "online" and item.accepting_jobs is not False:
        print(item.short_code, item.name, "| 格式", item.supported_formats, "| 比特数", item.num_qubits, "| 真机", item.is_hardware)

for org in scheduler.management.list_user_organizations(limit=20).organizations:
    print("org_id:", org.id, "|", org.name)
```

## 2. 准备线路并查看报价（不扣费）

把上一步选定的设备短码填入 `backend_id`，多组织账号再填入目标组织的 `org.id`。运行下方代码会为这条 Bell 线路生成报价并取得 `submission_id`，确认前不扣费。选用模拟器时，可先看[哪些模式支持测量](devices.html#sim-modes)。

```python
backend_id = "<online_short_code>"
organization_id = None  # 多组织账号填入上一步打印的 org.id

qasm = b"""OPENQASM 2.0;
include "qelib1.inc";
qreg q[2];
creg c[2];
h q[0];
cx q[0],q[1];
measure q -> c;
"""

config = JobSubmissionConfig(
    backend_class_id=backend_id,
    organization_id=organization_id,
    name="first-bell",
    shots=128,
    input_format="openqasm2",
)

prepared = scheduler.prepare_submission(config, file_content=qasm)
submission_id = prepared.preparation.id
print("submission_id:", submission_id)
print("quote:", prepared.quote.to_dict())
```

保存 `submission_id`，核对设备、采样次数、金额和[结算钱包](submission.html#wallet)。本例可用真机或全振幅模拟器。部分振幅和单振幅任务要求线路中没有测量指令。

## 3. 确认提交 {#confirm}

核对报价后输入 `yes` 才会提交，直接回车或输入其他内容会跳过这次提交。 提交后默认等待任务完成。

```python
job = None
if input("接受报价并提交？输入 yes 确认：").strip().lower() == "yes":
    job = prepared.confirm()
    print("Completed job_id:", job.id, "| status:", job.status)
else:
    print("未提交。")
```

## 4. 下载并读取结果

已提交并取得 `job` 时，按设备返回的数据类型读取结果。

```python
if job is not None:
    result = scheduler.download_job_result(job)
    print("result_kind:", result.result_kind)

    if result.result_kind == ResultKind.COUNTS:
        print("Counts:", result.get_counts())
    else:
        print("Probabilities / Primary value:", result.primary_value)
```

真机返回测量次数，例如 `{'00': 65, '11': 63}`，各项之和为 128。理想全振幅模拟返回概率，`00` 与 `11` 各占 0.5。

> [!WARNING]
> **排队超时切勿重复提交**：若真机排队较久触发 `TimeoutError`，本地停止等待，原任务可能仍在排队或运行。**不要重跑 `prepare_submission` 和 `confirm`**，直接前往 [查询与结果](results.html) 用刚才保存的 `submission_id` 接回即可。

## 下一步

- [04 Core 完整示例](core-basics.html)　复制一份完整脚本，运行真机任务并按编号读取计数。
- [05 设备与配置](devices.html)　查看真机能力，或选择适合线路的模拟器。
- [下载本页 Notebook（.ipynb）](sdk_user_guide_quickstart.ipynb)
