# Codex Desktop to CLI

[English](README.md) · **简体中文**

在 Windows 上，按 Codex 桌面端保存的本地项目名称或 ID 启动官方 Codex CLI。

## 背景

在多 Agent 协作场景下，开发者经常需要通过其他 Agent 或自动化脚本来调用 Codex，此时直接调用 **Codex CLI**（`codex` / `codex exec`）比操作桌面界面更易编排。但原生 Codex CLI 目前只接收裸目录路径（`-C` / `--add-dir`），并不感知 Codex 桌面端的项目名称与多目录关联；一旦项目在桌面端改名、搬家或挂了多个文件夹，直接调用 CLI 很容易出现路径不同步、会话退化成裸文件夹名，甚至在桌面端或 Android Remote 中被拆成多组。

本工具在桌面端与 CLI 之间架了一层轻量的项目查询与启动桥接，让每次 CLI 调用都自动对齐最新的桌面项目定义。在命令设计上，它参考并对齐了 **Google Antigravity（`agy` CLI）** 官方按桌面项目名称或 ID 选项目的交互习惯（`--project`、`-p/--print`、`-c/--continue`、`-r/--resume`），在官方 Codex CLI 原生补齐该能力前先行提供一致体验。

## 安装

需要 Windows、Microsoft Store 版 Codex 桌面端、Node.js 20 及以上版本，以及已加入 `PATH` 的官方 Codex CLI。

```powershell
npm install -g https://github.com/Junqiu-An/codex-desktop-to-cli/archive/refs/heads/main.tar.gz
```

安装后会自动注册三个完全等价的命令：

- `cd2c` — 最短缩写（**C**odex **D**esktop **to** **C**LI），下文示例默认使用
- `codex-d2c` — 保留 `codex-` 前缀，方便终端 Tab 补全
- `codex-desktop-to-cli` — 完整包命令名

## 快速上手

### 1. 查看与启动桌面项目（对齐 `agy` 风格）

```powershell
# 查看桌面项目及关联目录（加 --json 可输出官方项目 ID）
cd2c
cd2c --json

# 按项目名、官方项目 ID 或主目录启动交互式 Codex CLI
cd2c --project "示例项目"
cd2c --project "<项目ID>"

# 继续该项目最近一次会话，或打开/指定恢复历史会话
cd2c --project "示例项目" -c
cd2c --project "示例项目" -r
cd2c --project "示例项目" -r "会话名称或 ID"
```

> 仍完全兼容位置参数简写（如 `cd2c "示例项目"`），方便手工快速输入。

### 2. 给其他 Agent 或脚本调用（非交互模式）

```powershell
# 单次非交互执行（最简写法，对齐 agy -p）
cd2c --project "示例项目" -p "总结最近一次提交"

# 在 `--` 之后透传任意原生 Codex CLI 参数
cd2c --project "示例项目" -p "检查本次改动" -- --json -s read-only

# 完整 codex exec 模式（适合从 stdin 读取提示词，或调用 `resume --last` 等子命令）
cd2c --project "示例项目" --exec -- --json -s read-only "检查测试"
```

### 3. 多目录项目与 Android Remote 防拆组

目前 Android Remote 按会话工作目录（`cwd`）的末级文件夹名分组，而非桌面项目身份，因此挂了多个目录的项目在手机上容易被拆成多组。

```powershell
# 只读诊断：检查缺失目录、目录名与项目名不一致、路径大小写混用、手机拆组与搬家旧目录
cd2c --doctor --lang zh-CN
cd2c --project "示例项目" --doctor --json

# 优先选用与项目同名的关联目录作 `-C`（其余关联目录自动走 `--add-dir`）
cd2c --project "示例项目" --prefer-named-dir -p "总结最近一次提交"

# 或显式指定项目下的某个关联目录作 `-C`
cd2c --project "示例项目" --dir "子目录名"
```

统一从固定工作目录启动新会话，既能减少手机端拆组，又能通过 `--add-dir` 保持对其余关联目录的完整访问。

## 参数速查

| 参数 | 说明 |
| :--- | :--- |
| `--project <名称\|ID\|主目录>` | 按桌面项目名、官方项目 ID 或主目录选择项目（对齐 `agy --project`）。 |
| `-p, --print <提示词>` | 通过 `codex exec` 执行单次非交互提示词（对齐 `agy -p/--print`）。 |
| `-c, --continue` | 继续该项目最近一次会话（`codex resume --last`，对齐 `agy -c/--continue`）。 |
| `-r, --resume [会话]` | 打开会话恢复列表，或按名称/ID 恢复指定会话（对齐 `agy -r/--resume`）。 |
| `--exec [提示词]` | 直接运行 `codex exec`（适合配合 stdin 输入或在 `--` 后传入 `exec` 子命令）。 |
| `--dir <目录>` | 指定该项目下某个关联目录作 `-C`，其余关联目录自动传入 `--add-dir`。 |
| `--prefer-named-dir` | 当项目下存在与项目同名的关联目录时，自动优先用它作 `-C`。 |
| `--doctor` | 通过官方 App Server 只读接口（`project/list`、`thread/list`）做诊断，可搭配 `--json`。 |
| `--bind-project` | 配合 `--exec` 或 `-p` 以及 `-- --json`，执行后通过官方 RPC 绑定线程 `projectId`。 |
| `--bind-thread <ID>` | 通过官方 App Server RPC（`thread/metadata/update`）为已有线程绑定项目 ID。 |
| `-- <参数...>` | 将后续参数原样透传给底层 `codex` CLI。 |
| `--json` | 以 JSON 输出项目清单（含官方 ID）或 `--doctor` 诊断结果。 |
| `--lang en\|zh-CN` | 切换提示信息与 `--help` 语言（默认 `en`）。 |
| `-h, --help` / `-V, --version` | 查看帮助或版本号。 |

## 工作原理与边界

- **每次启动实时查询**：运行命令时通过桌面端自带的 App Server（读取 `%USERPROFILE%\.codex`）实时查询 `project/list`，再拉起官方 `codex` CLI 并自动注入 `-C` 与 `--add-dir`。桌面端改名或增删目录后，下次启动立即生效。
- **绝不直接改写本地状态文件**：本工具不直接读写本地 SQLite 数据库或 `.codex-global-state.*` 私有状态文件；即便是可选的 `--bind-project` / `--bind-thread`，也仅调用官方实验性 App Server RPC（`thread/metadata/update`）。
- **定位为外层启动器与诊断工具**：不修改原生 `codex` CLI 界面，也无法在已打开的会话运行期间热更新目录。
- **桌面端与手机端展示现状**：在 Codex 桌面端 `26.1120.6357.0` 中，侧边栏分组仍主要依赖内部界面状态而非 `threads.project_id`，Android Remote 也仍按 `cwd` 末级名分组。当前最稳妥、零风险的做法是使用 `--prefer-named-dir` / `--dir` 保持启动目录一致；旧目录下保存的历史会话可通过 `codex resume --all` 查找。

## 环境与开发

已在 Windows 11、Codex 桌面端 `26.1120.6357.0`、npm 版 `@openai/codex` `0.170.0` 与 Node.js 24 上测试验证。底层依赖的 App Server RPC 目前为实验性接口（[Codex CLI 参考](https://learn.chatgpt.com/docs/cli/reference#command-overview)）。

```powershell
npm test
```

本项目采用 [MIT 许可证](LICENSE)。
