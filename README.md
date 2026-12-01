# Codex Desktop to CLI

**English** · [简体中文](README.zh-CN.md)

Launch the official Codex CLI by the name or ID of a local project saved in Codex Desktop on Windows.

## Why

In multi-agent workflows, developers increasingly invoke Codex from other AI agents or automation scripts, where **Codex CLI** (`codex` / `codex exec`) is far easier to compose than clicking through the desktop UI. However, official Codex CLI only accepts raw directory paths (`-C` / `--add-dir`) and does not read Codex Desktop's saved project names or multi-folder attachments. When a desktop project is renamed, moved, or attached to multiple folders, calling Codex CLI directly leads to stale paths, unclear folder labels, or split session groups in Desktop and Android Remote.

This tool bridges Codex Desktop and Codex CLI so every launch uses your latest desktop project definitions. Its project and session flags (`--project`, `-p/--print`, `-c/--continue`, `-r/--resume`) mirror **Google Antigravity (`agy` CLI)**—which already lets terminal users target desktop-saved projects by name or ID—until official Codex CLI adds native support.

## Install

Requires Windows, the Microsoft Store version of Codex Desktop, Node.js 20+, and the official Codex CLI on `PATH`.

```powershell
npm install -g https://github.com/Junqiu-An/codex-desktop-to-cli/archive/refs/heads/main.tar.gz
```

Installing registers three equivalent commands:

- `cd2c` — shortest alias (**C**odex **D**esktop **to** **C**LI), used in the examples below
- `codex-d2c` — keeps the `codex-` prefix for tab completion
- `codex-desktop-to-cli` — full package command name

## Quick Start

### 1. List & Launch Desktop Projects (`agy`-aligned)

```powershell
# List local desktop projects and attached folders (or JSON with project IDs)
cd2c
cd2c --json

# Open interactive Codex CLI by project name, ID, or primary folder
cd2c --project "Example Project"
cd2c --project "<project-id>"

# Continue the latest session or open/select from resume history
cd2c --project "Example Project" -c
cd2c --project "Example Project" -r
cd2c --project "Example Project" -r "Session name or ID"
```

> Positional shorthand (`cd2c "Example Project"`) is also supported for quick manual use.

### 2. Invoke from Other Agents or Scripts (Non-Interactive)

```powershell
# Single-turn headless run via codex exec (shortest form, aligned with agy -p)
cd2c --project "Example Project" -p "Summarize the latest commit"

# Pass extra native Codex CLI flags after `--`
cd2c --project "Example Project" -p "Review changes" -- --json -s read-only

# Full codex exec mode (supports reading prompt from stdin or subcommands like `resume --last`)
cd2c --project "Example Project" --exec -- --json -s read-only "Audit tests"
```

### 3. Multi-Folder Projects & Android Remote Grouping

Android Remote currently groups sessions by each session's working directory (`cwd`) leaf folder name rather than Desktop project identity, which can split a multi-folder desktop project into multiple groups on mobile.

```powershell
# Read-only check: missing folders, folder/name mismatches, path casing drift, and mobile split groups
cd2c --doctor
cd2c --project "Example Project" --doctor --json

# Prefer an attached folder matching the project name as `-C` (other folders stay in `--add-dir`)
cd2c --project "Example Project" --prefer-named-dir -p "Summarize the latest commit"

# Or explicitly pick one attached folder as `-C`
cd2c --project "Example Project" --dir "Subfolder Name"
```

Starting new sessions from one consistent directory via `cd2c` keeps mobile sessions grouped together while giving Codex access to all other attached folders via `--add-dir`.

## CLI Reference

| Option | Description |
| :--- | :--- |
| `--project <name\|id\|folder>` | Select a Desktop project by name, official ID, or primary folder (aligned with `agy --project`). |
| `-p, --print <prompt>` | Run a single non-interactive prompt via `codex exec` (aligned with `agy -p/--print`). |
| `-c, --continue` | Continue the most recent session in the project (`codex resume --last`, aligned with `agy -c/--continue`). |
| `-r, --resume [session]` | Open the resume picker or resume a session by name/ID (aligned with `agy -r/--resume`). |
| `--exec [prompt]` | Run `codex exec` directly (useful for stdin prompts or `codex exec` subcommands after `--`). |
| `--dir <folder>` | Use a specific attached folder of the project as `-C`; pass remaining folders via `--add-dir`. |
| `--prefer-named-dir` | Automatically choose an attached folder matching the project name as `-C` when present. |
| `--doctor` | Read-only diagnostic via official App Server RPCs (`project/list`, `thread/list`). Combine with `--json` for scripts. |
| `--bind-project` | With `--exec` or `-p` plus `-- --json`, bind the new thread's `projectId` via official App Server RPC. |
| `--bind-thread <id>` | Bind an existing thread ID to the project via official App Server RPC (`thread/metadata/update`). |
| `-- <args...>` | Forward all following arguments verbatim to the underlying `codex` CLI. |
| `--json` | Output the project catalog (with IDs) or `--doctor` report as JSON. |
| `--lang en\|zh-CN` | Switch CLI output and `--help` language (defaults to `en`). |
| `-h, --help` / `-V, --version` | Show help or print the package version. |

## How It Works & Limitations

- **Fresh lookup on every run**: Queries Codex Desktop's bundled App Server (`project/list`) on each invocation using `%USERPROFILE%\.codex`, then launches the official `codex` CLI with `-C <primary>` and `--add-dir <extra>`. Renames and folder changes in Codex Desktop take effect on the next launch.
- **Zero direct state mutation**: This tool never reads or writes local SQLite databases or `.codex-global-state.*` files directly. Even `--bind-project` and `--bind-thread` go exclusively through Codex's official experimental App Server RPC (`thread/metadata/update`).
- **Launcher, not a live CLI patch**: It does not alter native `codex` TUI rendering or hot-reload directories inside an already running CLI session.
- **Desktop & mobile sidebar parity**: In Codex Desktop `26.1120.6357.0`, sidebar grouping still relies primarily on internal UI state rather than `threads.project_id`, and Android Remote groups by `cwd` leaf name. Use `--prefer-named-dir` / `--dir` for immediate, risk-free naming consistency, and `codex resume --all` to find older chats saved under previous paths.

## Environment & Development

Tested on Windows 11 with Codex Desktop `26.1120.6357.0`, npm `@openai/codex` `0.170.0`, and Node.js 24. The App Server RPCs used by this tool are experimental ([Codex CLI reference](https://learn.chatgpt.com/docs/cli/reference#command-overview)).

```powershell
npm test
```

Licensed under the [MIT License](LICENSE).
