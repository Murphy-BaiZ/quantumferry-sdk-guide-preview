# 安装与认证

本手册使用 **QuantumFerry SDK `0.4.16+20261116.pennylanealigned`**。请先确认 Python 版本，再按需要安装插件。下表列出该安装包声明的版本范围，pip 会自动安装所选组件的依赖。

| 组件 | 兼容版本 | 何时需要 |
| --- | --- | --- |
| Python | `3.12.x` | 所有用户 |
| requests | `>=2.31, <3` | Core 基础依赖 |
| Qiskit | `>=2.0, <3` | 使用 Qiskit |
| PennyLane | `>=0.45.1, <0.46` | 使用 PennyLane |
| NumPy | `>=1.26, <3` | 两个插件均需要 |
| keyring | `>=25, <26` | 使用系统密码箱 |

## 1. 下载并安装 SDK

在安装包所在目录打开终端。以下命令安装 Core、两个插件和系统密码箱支持，并额外安装 JupyterLab 与 ipykernel，方便运行示例 Notebook。

- [下载 SDK `0.4.16+20261116.pennylanealigned` 安装包（.whl）](sdk/quantum_source_sdk-0.4.16+20261116.pennylanealigned-py3-none-any.whl) · [16 版本更新说明](release-notes.html)

**Windows（PowerShell）**：

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -U pip
python -m pip install ".\quantum_source_sdk-0.4.16+20261116.pennylanealigned-py3-none-any.whl[all,secure]" jupyterlab ipykernel
```

**macOS / Linux**：

```bash
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -U pip
python -m pip install "./quantum_source_sdk-0.4.16+20261116.pennylanealigned-py3-none-any.whl[all,secure]" jupyterlab ipykernel
```

### 1.1 按需安装插件 {#plugins}

在上方安装命令中，按需替换文件名后的 `[all,secure]`。

- **Core SDK**　删除整个方括号及其中的内容。
- **Qiskit**　改为 `[qiskit]`，安装后见[使用 Qiskit](qiskit.html)。
- **PennyLane**　改为 `[pennylane]`，见 [11 使用 PennyLane](pennylane.html)。

使用系统密码箱时加上 `secure`，例如 `[pennylane,secure]` 或 `[secure]`。不用 Notebook 可以省略命令末尾的 `jupyterlab ipykernel`。

## 2. 获取密钥并配置环境变量 {#env-vars}

1. 登录平台网页端，进入左侧 **SDK Keys** 页面点击 **创建 SDK Key**，下载密钥文件 `quant-source-<client_id>.json`（每个账号最多保留 2 把有效密钥）。将文件存到用户主目录下的 `.quantum_source` 文件夹。下文示例将它重命名为 `quant-source-key.json`，保留原名时请把路径中的文件名换成实际下载的文件名。
2. 将平台 API 地址 `QUANTUM_SOURCE_API_URL` 与密钥文件路径 `QUANTUM_SOURCE_SDK_KEY` 写入当前用户环境变量：

**Windows（PowerShell 运行一次）**：

```powershell
[Environment]::SetEnvironmentVariable("QUANTUM_SOURCE_API_URL", "https://<your-platform-api-url>", "User")
[Environment]::SetEnvironmentVariable("QUANTUM_SOURCE_SDK_KEY", "C:\Users\<your-username>\.quantum_source\quant-source-key.json", "User")
```

**macOS / Linux（终端运行一次，bash 用户将 `~/.zshrc` 改为 `~/.bashrc`）**：

```bash
echo 'export QUANTUM_SOURCE_API_URL="https://<your-platform-api-url>"' >> ~/.zshrc
echo 'export QUANTUM_SOURCE_SDK_KEY="$HOME/.quantum_source/quant-source-key.json"' >> ~/.zshrc
source ~/.zshrc
```

## 3. 验证安装和连接

重新打开终端或编辑器，选择刚创建的 `.venv` 解释器或 Notebook 内核。先检查版本，再查询设备。使用其他连接方式时，请先看[第 4 节的备选连接方式](#other-auth)，再用已有的 `scheduler` 运行下方设备查询。

```python
import sys
import quantum_source_sdk
from quantum_source_sdk import SchedulerClient

print(sys.executable, quantum_source_sdk.__version__)
scheduler = SchedulerClient()
```

查询当前账号能看到的设备。

```python
for item in scheduler.management.list_backend_classes(limit=20).backend_classes:
    print(item.short_code, item.status)
```

解释器路径应指向 `.venv`，版本号应与页首一致。设备查询成功说明认证可用，这一步不会创建计算任务。

## 4. 不方便设置环境变量时怎么连接 {#other-auth}

已配置环境变量的用户可以跳过本节。以下方式任选一种。后续示例中直接沿用已创建的 `scheduler`。第 4.1、4.3 节中的 `./quant-source-key.json` 指当前工作目录下的文件，请换成实际保存路径。请勿把密钥内容写入代码或分享的 Notebook。

### 4.1 在本机长期使用系统密码箱

安装 `[secure]` 并确认系统密码箱可用。首次运行时将下方地址和文件路径换成实际值，保存一次即可。

```python
from quantum_source_sdk import load_credentials_from_file
from quantum_source_sdk.accounts import save_account

save_account(
    name="default",
    base_url="https://<your-platform-api-url>",
    creds=load_credentials_from_file("./quant-source-key.json"),
)
```

下次使用时直接读取已保存的账号。

```python
from quantum_source_sdk import SchedulerClient
from quantum_source_sdk.accounts import load_account

account = load_account(name="default")
scheduler = SchedulerClient(base_url=account.base_url, creds=account.creds)
```

### 4.2 只在当前会话输入一次

在支持隐藏输入的终端或 Notebook 中，按提示输入平台地址，以及下载的密钥 JSON 文件内的 `client_id` 与 `client_secret` 字段值。结束会话后，下次连接需要重新输入。

```python
from getpass import getpass
from quantum_source_sdk import ClientCredentials, SchedulerClient

scheduler = SchedulerClient(
    base_url=input("平台 API 地址：").strip(),
    creds=ClientCredentials(
        client_id=input("Client ID：").strip(),
        client_secret=getpass("Client Secret："),
    ),
)
```

### 4.3 已有密钥文件时直接读取

如果运行环境可以访问下载的 JSON 文件，可在创建客户端时指定路径。

```python
from quantum_source_sdk import SchedulerClient, load_credentials_from_file

scheduler = SchedulerClient(
    base_url="https://<your-platform-api-url>",
    creds=load_credentials_from_file("./quant-source-key.json"),
)
```

### 4.4 如何在后续示例中复用已有连接 {#reuse-connection}

后续示例默认使用环境变量。已按上面任一方式创建 `scheduler` 时，在同一 Python 会话中按下表替换连接代码。换了内核或另开脚本时，先在新环境中重新创建 `scheduler`。

| 使用方式 | 需要改哪一行 |
| --- | --- |
| Core SDK | 跳过 `scheduler = SchedulerClient(...)`，直接使用已有的 `scheduler`。 |
| PennyLane | 同样跳过创建客户端的那一行，保留 `qml.device(...)` 中的 `scheduler=scheduler`。 |
| Qiskit | 将 `service = QuantumSourceService(...)` 替换为下方代码，沿用已有客户端的钱包。 |

```python
from quantum_source_qiskit import QuantumSourceService

service = QuantumSourceService(
    base_url=scheduler.base_url,
    management_client=scheduler.management,
    scheduler_client=scheduler,
)
```

## 下一步

- 提交第一条 OpenQASM 线路：前往 [03 快速开始](quickstart.html)
- 提交第一条 Qiskit 线路：前往 [08 使用 Qiskit](qiskit.html)
- 提交第一条 PennyLane 线路：前往 [11 使用 PennyLane](pennylane.html)
- [下载本页 Notebook（.ipynb）](sdk_user_guide_setup.ipynb)
