# 版本更新说明

当前手册配套版本为 `0.4.16+20261116.pennylanealigned`。[下载安装包并验证版本](setup.html)

## 2026 年 11 月 16 日　PennyLane 任务与选位

`0.4.16+20261116.pennylanealigned`

- **确认后如何取结果**　PennyLane 的 `prepared.confirm()` 默认返回任务对象。用 `job.platform_job_ids` 查看任务编号，调用 `job.result()` 获取测量结果，或用 `job.provider_outputs()` 读取平台返回的原始数据。
- **旧代码怎么改**　如果原来直接用 `prepared.confirm()` 获取测量结果，改用 `prepared.confirm(wait=True)` 即可保留原来的行为。
- **固定物理比特**　设备支持物理布局时，可以用 `physical_qubits` 或 `initial_layout` 指定比特。提交的 OpenQASM 线路会保留选定的物理编号。

[下载本版原始说明](sdk/RELEASE_NOTES-0.4.16+20261116.pennylanealigned.txt)

## 2026 年 11 月 11 日　真机读出修正与结果读取

`0.4.16+20261110.originmitigation`

- **区分计数与分布**　用 `get_counts()` 读取原始计数，用 `get_provider_distribution()` 读取设备返回的分布，用 `get_corrected_distribution()` 读取修正分布。请求的结果不可用时，SDK 会报告对应错误。
- **检查设备能力**　原先不带参数的 `allows_*` 查询改为只读布尔属性，使用时去掉末尾的括号。读出修正可选值以当前真机声明的 `amend_flag` 为准。
- **使用修正结果**　只有支持相应模式的本源真机才能将修正分布用于 Qiskit Estimator 或 PennyLane 期望值计算。SDK 保留修正权重的正负号。修正模式下，Qiskit 不提供标准误，PennyLane 不支持方差计算。

[查看真机配置](qubit-picking.html#hardware-options) · [下载本版原始说明](sdk/RELEASE_NOTES-0.4.16+20261110.originmitigation.txt)

## 2026 年 10 月 27 日　Qiskit 线路兼容性

`0.4.14+20261027.simcompat`

- 由设备端编译逻辑线路时，Qiskit 的 `Target` 按平台声明的 QASM 输入能力构建。
- Qiskit Job 和 Sampler 会保留计数来源，便于区分设备提供的计数和平台生成的计数。
- Core SDK 调用入口与 PennyLane 实现保持不变。

[下载本版原始说明](sdk/RELEASE_NOTES-0.4.14+20261027.simcompat.txt)

## 下一步

- [02 安装与认证](setup.html)　下载配套 `.whl` 安装包并验证本地版本。
- [12 常见问题](troubleshooting.html)　查看超时恢复与常见报错排查速查。
- [下载本页 Notebook（.ipynb）](sdk_user_guide_release_notes.ipynb)
