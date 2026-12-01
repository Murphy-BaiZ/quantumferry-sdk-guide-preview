# 设备发现与选择

提交实验前，你可以通过 Core SDK 查询平台设备目录，按在线状态、设备类型（真机或模拟器）与量子比特规模筛选候选设备，确定任务要使用的 `short_code`。

**读完这一页，你能够**：

- 获取平台设备目录，看懂在线状态、真机/模拟器标识、比特规模与未结束任务数等字段。
- 按厂商、跨页游标、在线状态、最小比特数或名称关键词筛选目标设备。
- 读取单台设备的基础详情（支持格式与可配置项定义），拿到可用于提交任务的 `short_code`。

**开始前**：已完成 [安装 SDK](install.html) 和 [连接与认证](connection.html)。

## 设备目录查询接口一览

Core SDK 通过 `scheduler.management` 和包级辅助函数提供厂商列表查询、设备目录分页查询与单台设备详情查询：

| 查询目的 | 调用的方法 | 返回结果 |
| --- | --- | --- |
| 查询平台接入的硬件/模拟器厂商列表 | `scheduler.management.list_providers(...)` | 分页厂商列表（`PaginatedProviders`），包含厂商 `id` 与名称。 |
| 分页查询设备目录与各台机器的当前状态 | `scheduler.management.list_backend_classes(...)` | 分页设备目录（`PaginatedBackendClasses`），每项为 `BackendClassRead`。 |
| 直接获取当前可见的全部设备 `short_code` | `list_backends(scheduler=scheduler)` | 去重排序后的设备短标识字符串列表（`list[str]`）。 |
| 读取某一台选定设备的基础详情与配置定义 | `scheduler.get_backend_class(backend_id)` | 单台设备的完整目录模型（`BackendClassRead`）。 |

## 1. 获取设备目录并看懂字段

创建 `SchedulerClient`（若当前会话已有 `scheduler` 可直接沿用），调用 `scheduler.management.list_backend_classes` 获取设备列表，并保存到 `devices` 变量中供后续筛选：

```python
from quantum_source_sdk import SchedulerClient, list_backends

# Uses QUANTUM_SOURCE_API_URL and SDK key credentials from your environment
scheduler = SchedulerClient()
provider_id = None  # Default to all providers; Section 2.1 can narrow this filter

page = scheduler.management.list_backend_classes(limit=100)
devices = list(page.backend_classes)
for item in devices:
    print(item.short_code, item.name, item.status)
```

*(如果只需要拿到所有可见设备的短标识字符串列表，可直接调用 `codes = list_backends(scheduler=scheduler)`。)*

### 1.1 `list_backend_classes` 的三个参数

服务端目录查询方法支持以下三个参数；按名称、在线状态、真机/模拟器或比特数的进一步筛选，在拿到 `devices` 后使用 Python 在本地完成（见 3. 在本地筛选在线状态、比特规模与类别）：

| 参数名 | 默认值与范围 | 作用说明 |
| --- | --- | --- |
| `provider_id` | `None`（全部厂商） | 按厂商 ID 在服务端过滤设备；省略时返回当前账号可见的全部厂商设备。 |
| `limit` | `20`（范围 `1`–`1000`） | 单次请求最多返回的设备条数。 |
| `cursor` | `None` | 分页游标；第一页省略，后续页原样传入上一页的 `page.pagination.next_cursor`（见 2.2 跨页读取全部目录）。 |

### 1.2 设备条目（`item`）的核心字段

`devices` 列表中的每个 `item` 均为 `BackendClassRead` 对象，挑选设备时重点关注以下属性：

| 属性名 | 含义说明 |
| --- | --- |
| `item.short_code` | **提交任务时填写的设备短标识**（例如 `'origin:WK_C180_2'` 或 `'origin:full_amplitude'`）。 |
| `item.is_hardware` / `item.type` | 区分真机与模拟器：`is_hardware` 为 `True` 表示量子真机，`False` 表示模拟器；`type` 为目录记录的具体类别名。 |
| `item.num_qubits` | 目录报告的设备总量子比特数（真机当前实际开放可用的物理比特编号见专章 [Core 设备配置](capabilities-core.html)）。 |
| `item.status` | 平台当前记录的设备运行状态（如 `'ONLINE'`、`'OFFLINE'`）。 |
| `item.accepting_jobs` | 当前是否接收任务：`False` 表示明确暂停接收，`True` 表示正常接收，`None` 表示未单独声明。 |
| `item.platform_active_tasks` | 该设备在本平台上的全用户未结束任务总数（含等待发送、发送中、运行中）；暂无统计时为 `None`。 |

## 2. 按厂商过滤与跨页读取

### 2.1 先查厂商列表，再按厂商筛选设备

需要只查看特定厂商的设备时，先调用 `list_providers` 获取厂商 `id`，再传入 `provider_id`：

```python
provider_page = scheduler.management.list_providers(limit=100)
for provider in provider_page.providers:
    print(provider.id, provider.name)

provider_id = input("Provider ID (leave blank for all): ").strip() or None
page = scheduler.management.list_backend_classes(
    limit=100,
    provider_id=provider_id,
)
devices = list(page.backend_classes)
for item in devices:
    print(item.short_code, item.provider_id, item.type)
```

### 2.2 可选：设备超过一页时跨页读取全部目录

当 `page.pagination.next_cursor` 不为 `None` 时，表示目录还有下一页。运行下面的循环可将全部页面的设备累加到 `devices` 中（单页已读完时可跳过本小节，直接进入 第 3 节）：

```python
cursor = None
devices = []
while True:
    page = scheduler.management.list_backend_classes(
        limit=100,
        cursor=cursor,
        provider_id=provider_id,
    )
    devices.extend(page.backend_classes)
    cursor = page.pagination.next_cursor
    if not cursor:
        break
```

- 每次循环将上一页返回的 `page.pagination.next_cursor` 传给下一次请求，直到 `cursor` 为空结束；更换 `provider_id` 时需重新从 `cursor = None` 开始。

## 3. 在本地筛选在线状态、比特规模与类别

拿到 `devices` 列表后，可在本地筛选当前在线、未暂停收单且满足最小量子比特数的设备（你也可以在条件中加上 `item.is_hardware is True` 只看真机，或 `item.is_hardware is False` 只看模拟器）：

```python
minimum_qubits = 2
selected_devices = [
    item for item in devices
    if (item.status or "").strip().casefold() == "online"
    and item.accepting_jobs is not False
    and (item.num_qubits is None or item.num_qubits >= minimum_qubits)
]

for item in selected_devices:
    print(item.short_code, item.type, item.is_hardware, item.num_qubits, item.platform_active_tasks)
```

上述筛选条件的作用：

- `(item.status or "").strip().casefold() == "online"`：统一转为小写比较，筛出当前在线的设备。
- `item.accepting_jobs is not False`：排除明确声明暂停收单的设备，同时保留未单独声明该项（`None`）的设备。
- `item.num_qubits is None or item.num_qubits >= minimum_qubits`：云模拟器不声明固定硬件比特上限（`num_qubits` 为 `None`），保留 `None` 可防止筛模拟器时被误过滤为空列表；若只想筛选达到指定比特数的量子真机，再加上 `and item.is_hardware is True and item.num_qubits is not None` 即可。

若还需按名称关键词或具体类别（`type`）进一步缩小范围，可继续执行（直接回车留空代表不限制该条件）：

```python
name_query = input("Name or short_code keyword (blank for any): ").strip().casefold()
device_type = input("Device type (blank for any): ").strip().casefold()

selected_devices = [
    item for item in selected_devices
    if (not name_query or name_query in item.name.casefold() or name_query in item.short_code.casefold())
    and (not device_type or item.type.casefold() == device_type)
]

for item in selected_devices:
    print(item.short_code, item.name, item.status)
```

## 4. 读取选定设备的基础详情

从筛选结果中确定目标设备的 `short_code` 后，调用 `scheduler.get_backend_class(backend_id)` 可查看这台设备的真机属性、支持的线路格式（如 `openqasm2`、`openqasm3`）以及公开的配置定义（`configuration_schema`）：

```python
backend_id = input("Backend short_code: ").strip()
details = scheduler.get_backend_class(backend_id)

print("Name:", details.name)
print("Is hardware:", details.is_hardware)
print("Supported formats:", details.supported_formats)
print("Configuration schema:", details.configuration_schema)
```

- 确认 `details.supported_formats` 支持你的 OpenQASM 版本后，即可将 `backend_id` 填入 `JobSubmissionConfig(backend_class_id=backend_id, ...)` 提交任务。
- **目录状态与账号权限边界**：目录中显示 `ONLINE` 仅代表设备当前在线；当前组织账户是否具备该真机的提交权限以及钱包余额是否充足，会在调用 `prepare_submission` 和 `confirm` 时由平台核验。
- **真机/模拟器专属选项与逻辑/物理比特配置**：如果你需要查看该设备的量子门集、芯片耦合拓扑，或需要配置真机编译/修正参数、选择逻辑比特（`logical`）与固定物理比特（`physical`）路径，请直接进入专章 [Core 设备配置](capabilities-core.html)。

## 下一步

- 配置真机与模拟器选项、查看芯片拓扑、选择逻辑比特或固定物理比特线路：前往 [Core 设备配置](capabilities-core.html)。
- 查看 `JobSubmissionConfig` 完整字段说明与线路提交校验：前往 [任务提交与报价](job-submission.html)。

## 下载本页 Jupyter Notebook

收录本页完整设备发现与本地筛选示例，便于在 Jupyter Notebook 中运行学习。

[下载《设备发现与选择》Notebook（.ipynb）](sdk_user_guide_backend_discovery.ipynb)
