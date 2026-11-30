# 安装 SDK

本页对应最新安装包 `0.4.16+20261116.pennylanealigned`。按照下方顺序检查 Python 版本、创建独立虚拟环境并完成安装，全过程两三分钟即可完成。

**读完这一页，你能够**：

- 确认本机 Python 与框架版本符合要求。
- 下载安装包并在独立的 `.venv` 虚拟环境中装好所需模块。
- 在 Jupyter Notebook 或 IDE 中验证当前内核已加载正确的 SDK 版本。

## 1. 使用环境要求

安装前请先确认本机已安装 **Python 3.12**（`3.11` 及更早版本，或 `3.13` 及更新版本均不支持）。其余依赖会在执行 `pip install` 时按你选择的扩展自动安装：

| 环境与依赖 | 版本范围 | 什么时候需要 |
| --- | --- | --- |
| **Python** | `>=3.12, <3.13`（即 Python 3.12.x） | **必须** |
| `requests` | `>=2.31, <3` | Core SDK 基础通信依赖（安装时自动装入） |
| `qiskit`、`numpy` | `qiskit >=2.0, <3`、`numpy >=1.26, <3` | 使用 **Qiskit 插件**时（安装选 `qiskit` 或 `all`） |
| `pennylane`、`numpy` | `pennylane >=0.45.1, <0.46`、`numpy >=1.26, <3` | 使用 **PennyLane 插件**时（安装选 `pennylane` 或 `all`） |
| `keyring` | `>=25, <26` | 需要把平台密钥存进系统密码箱时（安装选 `secure`，可选） |

## 2. 下载安装包

将安装包下载到你的项目文件夹中（安装完后直接通过第 4 步代码核验版本即可）：

- [下载 SDK 0.4.16+20261116.pennylanealigned 安装包（.whl）](../../sdk/quantum_source_sdk-0.4.16+20261116.pennylanealigned-py3-none-any.whl)
- [查看本版本更新说明](../../sdk/RELEASE_NOTES-0.4.16+20261116.pennylanealigned.txt)

## 3. 创建虚拟环境并安装

在存放该 `.whl` 文件的项目目录下打开终端，创建干净的 Python 3.12 虚拟环境并安装（以下默认安装全套组件与 Notebook 内核支持）：

**Windows（PowerShell）**：

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install "./quantum_source_sdk-0.4.16+20261116.pennylanealigned-py3-none-any.whl[all,secure]"
.\.venv\Scripts\python.exe -m pip install ipykernel
```

**macOS / Linux**：

```bash
python3.12 -m venv .venv
./.venv/bin/python -m pip install "./quantum_source_sdk-0.4.16+20261116.pennylanealigned-py3-none-any.whl[all,secure]"
./.venv/bin/python -m pip install ipykernel
```

如果你只需要其中某一个模块，把上面命令里的 `[all,secure]` 换成下表对应的写法即可（不需要保存账号到系统密码箱时，也可去掉 `secure`，不影响提交任务）：

| 你的使用方式 | 安装后缀写法 |
| --- | --- |
| 同时安装 Core + Qiskit + PennyLane（推荐） | `[all,secure]` |
| 只提交 OpenQASM 2.0 / 3.0（仅 Core SDK） | `[secure]`（或直接去掉方括号） |
| 只用 Qiskit | `[qiskit,secure]` |
| 只用 PennyLane | `[pennylane,secure]` |

## 4. 验证安装与核对版本

打开 VS Code、PyCharm 或 Jupyter，将项目解释器或 Notebook 右上角的内核切换为刚才新建的 `.venv`，然后运行下面这段代码核验环境与包版本：

```python
import sys
from quantum_source_sdk import __version__

print(sys.executable)
print(__version__)
```

核对输出满足两项即代表安装无误：

1. **Python 路径**指向你项目下的 `.venv` 目录。
2. **SDK 版本**精确显示为 `0.4.16+20261116.pennylanealigned`。

若你还安装了 Qiskit 或 PennyLane 插件，可取消对应一行的注释运行，不报错即代表插件已就绪：

```python
# import quantum_source_qiskit
# import quantum_source_pennylane
```

## 5. 旧版本升级与新旧写法对照

第一次安装的新用户可以直接跳到[下一步](#next)。如果你电脑里装过旧版 SDK，按下面两步升级并对照改动即可。

### 5.1 覆盖升级命令

下载第 2 步的新版 `.whl` 后，在原虚拟环境中加 `--upgrade` 执行覆盖安装，**安装完成后请重启一次 Notebook 内核**：

```powershell
.\.venv\Scripts\python.exe -m pip install --upgrade "./quantum_source_sdk-0.4.16+20261116.pennylanealigned-py3-none-any.whl[all,secure]"
```

### 5.2 旧版本 vs 当前版本写法对照

升级后如果运行以前的旧脚本，只需对照下表检查这 5 处变化：

| 改动点 | 旧版本写法 | 当前版本写法 | 变化说明 |
| --- | --- | --- | --- |
| **PennyLane 确认与取结果** | `res = prepared.confirm()` | `job = prepared.confirm()`<br>`res = job.result()` | 确认后现默认先返回任务句柄，方便记录任务号；想一步直接等到结果可传 `prepared.confirm(wait=True)`。 |
| **PennyLane 指定物理比特** | 仅支持逻辑线路 | `dev.prepare(..., physical_qubits=[...])` 或 `initial_layout={...}` | 在支持物理路径的真机上，新增固定物理比特选位支持。 |
| **读取设备布尔能力** | `caps.allows_reset()` | `caps.allows_reset` | 无参数的 `allows_*` 统一改为只读属性（去掉括号）；带参数的 `supports_feature("reset")` 仍带括号。 |
| **Core 读取测量结果** | 直接读属性并判断 `None` | `result.get_counts()`<br>`result.get_corrected_distribution()` | 按所需数据类型调用对应方法读取，详情见 [结果与常见问题](results.html)。 |
| **本源真机读数修正参数** | `{"amend": True}` | `{"amend_flag": 1}` | 由布尔开关改为整数模式（如 `0` 不修正、`1` 或 `3` 开启修正，以设备声明为准）。 |

## 下一步

- 环境已经核验通过：前往 [第 2 步 · 连接与认证](connection.html)，配置平台地址和密钥。
