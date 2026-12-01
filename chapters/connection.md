# 连接与认证

安装好 SDK 后，只需把平台地址和下载好的密钥文件配置一次到本机环境中，之后在任何脚本或 Jupyter Notebook 里都可以直接免输连接。

**读完这一页，你能够**：

- 分清平台地址与 SDK Key 文件的作用，完成**一次配置、长期免输**的本地环境设置。
- 一行代码创建 `SchedulerClient` 并列出可用设备，验证连接成功。
- 查看当前账号所属的组织 ID，并按需选择组织的 `OPEN` 或 `FULL` 钱包。

**开始前**：已完成 [安装 SDK](install.html)。

## 1. 准备连接凭证

登录平台网页端，打开左侧 **SDK Keys** 页面并点击 **创建 SDK Key**（每个账号最多保留 2 把有效密钥）。创建成功后，点击弹窗上的 **下载 JSON** 按钮保存密钥文件（文件名形如 `quant-source-xxx.json`）。

连接平台总共只需要两样东西：

1. **平台 API 地址（`QUANTUM_SOURCE_API_URL`）**：平台提供的 API 服务根地址（例如 `https://<your-platform-api-url>`，以平台页面说明或管理员提供的实际地址为准）。
2. **平台 SDK Key 文件（`QUANTUM_SOURCE_SDK_KEY`）**：刚才下载的 `.json` 密钥文件。

**说明**：

- **SDK Key `.json` 文件** 与 **`Client ID` + `Client Secret`** 是**同一把钥匙**：下载的 `.json` 文件内部装的就是这对 ID 和密码。特别**需要保管好这一个 `.json` 文件**。
- **Access Token（访问令牌）不用手动申请**：SDK 首次连接时会自动把密钥发往 `/oauth/token` 换取临时令牌，并在到期前自动刷新；直接打印客户端或凭据对象时也不会泄露密码。

## 2. 推荐做法：配置一次系统环境，以后所有代码免输直连（若需要临时配置请在本节后方查阅）

把平台地址和密钥文件路径写入当前系统用户的环境变量，**整台电脑只需要执行这一次**。配置完成后，无论以后在哪个文件夹新建脚本或 Notebook，也无论使用 **Core SDK、Qiskit 还是 PennyLane**，SDK 都会自动读取它们，不再需要反复粘贴密钥。

### 第 1 步：把密钥 `.json` 放到固定目录

建议在你的用户主目录下建一个专门的隐藏文件夹（例如 `.quantum_source`）存放下载好的 `.json` 文件——既避免放在“下载”临时夹里被误删，也避免放进代码仓库被误传到 Git。

### 第 2 步：运行一次永久环境变量命令

将下方 `<your-platform-api-url>` 和文件路径替换为你自己的实际值，在终端运行一次即可：

**Windows（打开 PowerShell 运行一次）**：

```powershell
# Save user-level environment variables permanently on Windows
[Environment]::SetEnvironmentVariable("QUANTUM_SOURCE_API_URL", "https://<your-platform-api-url>", "User")
[Environment]::SetEnvironmentVariable("QUANTUM_SOURCE_SDK_KEY", "C:\Users\<your-username>\.quantum_source\quant-source-key.json", "User")
```

**macOS / Linux（打开终端运行一次，若使用 bash 请将 `~/.zshrc` 改为 `~/.bashrc`）**：

```bash
# Save user-level environment variables permanently on macOS / Linux
echo 'export QUANTUM_SOURCE_API_URL="https://<your-platform-api-url>"' >> ~/.zshrc
echo 'export QUANTUM_SOURCE_SDK_KEY="$HOME/.quantum_source/quant-source-key.json"' >> ~/.zshrc
source ~/.zshrc
```

### 第 3 步：重启编辑器并验证连接

**完全关闭并重新打开一次 VS Code、PyCharm 或 Jupyter**（让新写入的系统环境变量生效），然后运行下面几行代码验证连接：

```python
from quantum_source_sdk import SchedulerClient

# Automatically loads QUANTUM_SOURCE_API_URL and QUANTUM_SOURCE_SDK_KEY
scheduler = SchedulerClient()

# Verify connectivity by listing up to 20 available backends
page = scheduler.management.list_backend_classes(limit=20)
for item in page.backend_classes:
    print(item.short_code, item.status)
```

看到终端打印出设备短标识（`short_code`）与在线状态，就说明全局环境已经配通。今后你在任何地方都可以直接零认证参数初始化：

- **Core SDK**：`scheduler = SchedulerClient()`
- **Qiskit**：`service = QuantumSourceService()`
- **PennyLane**：`dev = qml.device("quantum_source.device", wires=2, backend="...")`

### 附：环境变量对照说明

在后续的 [第 3 步 · 快速开始](quickstart.html)、[任务提交与报价](job-submission.html)、[Core 设备配置](capabilities-core.html)、[Qiskit 入门与示例](qiskit.html) 以及 [PennyLane 入门与示例](pennylane.html) 等章节的代码示例中，有时还会用到环境变量读取默认设备或组织 ID。下表帮你分清哪些由 SDK 自动读取、哪些仅供示例代码读取：

| 环境变量名 | SDK 会自动读取吗？ | 用途说明 |
| --- | --- | --- |
| `QUANTUM_SOURCE_API_URL` | **会自动读取** | 平台提供的 API 根地址；未在代码中显式传入 `base_url` 参数时自动读取。 |
| `QUANTUM_SOURCE_SDK_KEY` | **会自动读取**（优先级最高） | 密钥 `.json` 文件路径；配置后优先于下方单独的 ID / Secret 变量。 |
| `QUANTUM_SOURCE_CLIENT_ID` / `QUANTUM_SOURCE_CLIENT_SECRET` | **会自动读取** | 不想存放 `.json` 文件时，也可成对配置这两项字符串作为登录凭据。 |
| `QUANTUM_SOURCE_CONFIG_DIR` | **会自动读取** | 第 3.1 节“系统密码箱”方式存放本地账号元数据的目录（默认在 `~/.quantum_source`）。 |
| `QUANTUM_SOURCE_BACKEND` / `QUANTUM_SOURCE_ORGANIZATION_ID` | **不会自动读取** | 仅上述教程章节的示例代码通过 `os.getenv(...)` 读取（未设置时提示输入或按单组织规则自动处理）；你也可以按第 2 步同样方法把常用设备名和组织号写入环境变量方便跑示例，但单靠设置它们不会让 SDK 自动选机器。 |

## 3. 其他连接方式（按需选用）

如果你已经按第 2 节配好环境变量并验证通过，**请直接跳到第 4 节**。只有在不想保留本地 `.json` 明文文件，或在公共电脑上临时试跑时，才需要从下面挑一种使用：

### 3.1 存入系统密码箱

安装 SDK 时若包含了 `[secure]` 扩展，可以运行一次 `save_account` 把密钥加密存进操作系统的凭据保险箱（Windows 凭据管理器 / macOS 钥匙串）。请将下方 `./quant-source-key.json` 替换为你下载密钥文件的实际路径（若之前配过 `QUANTUM_SOURCE_SDK_KEY`，也可直接复用该路径）：

```python
from quantum_source_sdk import load_credentials_from_file
from quantum_source_sdk.accounts import save_account

# Run once: store credentials into the OS credential vault
creds = load_credentials_from_file("./quant-source-key.json")
save_account(
    name="default",
    base_url="https://<your-platform-api-url>",
    creds=creds,
)
```

保存过一次后，之后在任何新脚本中通过 `load_account` 显式传入 `base_url` 和 `creds` 加载连接：

```python
from quantum_source_sdk import SchedulerClient
from quantum_source_sdk.accounts import load_account

# Load saved credentials from the OS credential vault
account = load_account(name="default")
scheduler = SchedulerClient(base_url=account.base_url, creds=account.creds)
```

- **关于删除本地 `.json` 文件的前提**：只有当你后续统一采用上方 `load_account` + `SchedulerClient(base_url=..., creds=...)` 写法（并清理掉指向原文件的 `QUANTUM_SOURCE_SDK_KEY` 环境变量）时，才可以删除磁盘上的 `.json` 文件；若后续仍希望使用无参 `SchedulerClient()`，请保留环境变量指向的 `.json` 文件。

### 3.2 单次隐藏输入（适合在公共电脑或单个 Notebook 临时试跑）

不在本地写入任何文件或系统变量，运行时按提示输入地址、ID 与隐藏密码（仅在当前 Notebook 内核关闭前有效）：

```python
from getpass import getpass
from quantum_source_sdk import ClientCredentials, SchedulerClient

# Prompt interactively in the current session without saving to disk
api_url = input("Platform API URL: ").strip()
creds = ClientCredentials(
    client_id=input("Platform Client ID: ").strip(),
    client_secret=getpass("Platform Client Secret: "),
)

scheduler = SchedulerClient(base_url=api_url, creds=creds)
```

## 4. 查看所属组织与选择钱包（OPEN / FULL）

平台上的设备权限、并发限额和费用结算都归属于**组织（团队）**。运行下面几行代码查看你当前账号所属的组织：

```python
# List organizations accessible to the current SDK key
org_page = scheduler.management.list_user_organizations(limit=100)
for org in org_page.organizations:
    print(org.id, org.name)
```

- **只打印出 1 个组织**：后续提交任务时可以省略 `organization_id`，SDK 会自动选用这唯一的一个组织。
- **打印出多个组织**：记下本次实验要使用的 `org.id`，提交任务时显式传入 `organization_id`，费用将从**该组织账户**对应的钱包中扣除。

**切换 `OPEN` 或 `FULL` 钱包**：

每个组织拥有独立的 `OPEN` 和 `FULL` 两个额度钱包，客户端默认使用 `OPEN`。需要使用该组织的 `FULL` 钱包时，在创建客户端时传入 `currency="FULL"`（Qiskit 的 `QuantumSourceService(currency="FULL")` 和 PennyLane 的 `qml.device(..., currency="FULL")` 用法相同）：

```python
# Switch to the organization's FULL wallet (defaults to "OPEN")
full_scheduler = SchedulerClient(currency="FULL")
print("Active wallet:", full_scheduler.currency)
```

*(若你使用的是第 3 节的系统密码箱或单次输入连接，在括号内一并传入对应的 `base_url` 和 `creds` 即可。)*

`scheduler.currency` 是只读属性，报价单使用的钱包在准备报价（`prepare`）时固定；中途需要换另一个钱包扣费时，使用对应 `currency` 的客户端重新准备新报价即可。

## 下一步

- 手里是 OpenQASM 2.0 / 3.0 线路：前往 [第 3 步 · 快速开始](quickstart.html) 跑通第一条 Bell 实验。
- 手里是 Qiskit 或 PennyLane 代码：直接前往 [Qiskit 入门与示例](qiskit.html) 或 [PennyLane 入门与示例](pennylane.html)。

## 下载本页 Jupyter Notebook

收录本页完整连接验证与组织查询示例，便于在 Jupyter Notebook 中对照运行。

[下载《连接与认证》Notebook（.ipynb）](sdk_user_guide_connection.ipynb)
