# Core 完整示例

[03 快速开始](quickstart.html)采用分步代码格，适合在 Jupyter Notebook 中逐格交互运行；本章则提供一份**可直接保存为 `.py` 文件在命令行独立运行的单脚本模板**——通过终端输入 `yes` 进行人工核价确认，并演示异步确认（`wait=False`）加凭编号轮询取回真机计数的完整写法。

## 1. 运行完整脚本 {#run-core}

未配置环境变量时，按[第 02 章第 4.4 节](setup.html#reuse-connection)替换脚本中的客户端创建代码。

完成[安装与认证](setup.html)后，复制整个代码块运行。客户端默认使用组织账户的 `"OPEN"` 钱包；单组织账号保留 `organization_id = None`，多组织账号先填入[组织编号](submission.html#wallet)。从输出中选择支持 OpenQASM 2 的真机，输入设备短码。

**只有输入 `yes` 才会提交并可能产生费用。** 直接回车即可停在报价阶段。

```python
from quantum_source_sdk import JobSubmissionConfig, SchedulerClient

# 1. 选择设备
scheduler = SchedulerClient(currency="OPEN")
organization_id = None
page = scheduler.management.list_backend_classes(limit=50)
for device in page.backend_classes:
    if device.is_hardware and str(device.status).lower() == "online" and device.accepting_jobs is not False:
        print(device.short_code, device.name, "| 格式", device.supported_formats, "| 比特数", device.num_qubits)
backend_id = input("输入在线真机短码：").strip()

# 2. 准备线路并查看报价
qasm = b"""OPENQASM 2.0;
include "qelib1.inc";
qreg q[1];
creg c[1];
h q[0];
measure q -> c;
"""
config = JobSubmissionConfig(
    backend_class_id=backend_id,
    organization_id=organization_id,
    name="single-qubit",
    shots=128,
    input_format="openqasm2",
)
prepared = scheduler.prepare_submission(config, file_content=qasm)
submission_id = prepared.preparation.id
print("submission_id:", submission_id)
print("设备、采样次数和钱包:", backend_id, config.shots, scheduler.currency)
print("报价:", prepared.quote.to_dict())

# 3. 核对报价后确认提交
if input("接受报价并提交？输入 yes 确认：").strip().lower() == "yes":
    prepared.confirm(wait=False)

    # 4. 用原编号等待完成并读取测量次数
    job = scheduler.wait_for_submission(submission_id, timeout_seconds=300)
    print("job_id:", job.id)
    result = scheduler.download_job_result(job)
    print("counts:", result.get_counts())
```

## 2. 核对运行结果

输出中的 `counts` 可能是 `{'0': 61, '1': 67}`。两个数字表示测到 `0` 和 `1` 的次数，合计应为 `128`。每次运行的分布可能不同。

本例读取真机的原始测量计数。如果需要获取设备返回的概率分布、读出修正分布或模拟器的振幅结果，请参阅[第 07 章《查询与结果》](results.html#read-results)。

`confirm(wait=False)` 确认后立即返回，后面的 `wait_for_submission()` 只查询这一次提交。**如果等待超时，保存好已打印的 `submission_id`，按[第 07 章](results.html#resume)继续查询，避免重跑整段脚本。**

## 3. 换成自己的任务 {#wallet}

- **换设备**　按[第 05 章](devices.html)检查设备支持的线路格式、比特数和结果类型。
- **换线路**　将 `qasm` 替换为自己的线路字节串。已有文件时可将 `file_content=qasm` 改为 `file_path="my_circuit.qasm"`，并核对 `input_format`。
- **换组织或钱包**　在获取报价前修改 `organization_id` 或 `currency`。取值和批量提交写法见[第 06 章](submission.html#wallet)。

## 下一步

- [05 设备与配置](devices.html)　查看不同设备支持的计算结果与运行配置。
- [07 查询与结果](results.html#read-results)　按需读取测量计数、设备分布、读出修正分布或模拟器结果。
- [下载本页 Notebook（.ipynb）](sdk_user_guide_core_basics.ipynb)
