"use strict";

function usage(project, session) {
  return [
    "  codex-desktop-to-cli",
    "  codex-desktop-to-cli --json",
    `  codex-desktop-to-cli "${project}"`,
    `  codex-desktop-to-cli "${project}" --resume [${session}]`,
    "  codex-desktop-to-cli --lang zh-CN --help",
  ].join("\n");
}

const en = {
  help: `Launch Codex CLI using a local project saved in Codex Desktop on Windows.

Usage
${usage("Project name or primary folder", "session")}

Options
  --resume [session]   Open the resume picker or resume a session by ID or name.
  --json               List projects and their folders as JSON.
  --lang en|zh-CN      Set this command's language. Default is English.
  -h, --help           Show this help.
  -V, --version        Print the version.`,
  argumentError: "Use --help for supported options and examples.",
  languageError: "Choose --lang en or --lang zh-CN.",
  windowsOnly: "The project launcher requires Windows.",
  desktopMissing: "Could not locate the installed Microsoft Store version of Codex Desktop.",
  cliMissing: "Could not locate Codex CLI on PATH. Install the official @openai/codex package or make codex.exe available.",
  catalogTimeout: "Reading projects from Codex Desktop timed out. Try again.",
  catalogEnded: "The Codex Desktop App Server exited before returning the project list.",
  catalogInvalid: "The App Server returned an unexpected project list. Check the Codex Desktop version.",
  catalogRpcError: (code, message) => `The App Server rejected the project query (${code} ${message}).`,
  catalogCursor: "The App Server returned a repeated project-list cursor.",
  noProjects: "No local projects are available in Codex Desktop.",
  extraFolder: "Additional folder",
  missingFolder: (dir) => `The project folder “${dir}” is unavailable. Check the folder in Codex Desktop.`,
  missingProject: (key) => `No current Codex Desktop project matches “${key}”. Run codex-desktop-to-cli to list the available projects.`,
  duplicateProject: "Multiple projects match. Use the full primary folder to select one.",
};

const zhCN = {
  help: `使用 Windows 上 Codex 桌面端保存的本地项目启动 Codex CLI。

用法
${usage("项目名或主目录", "会话")}

选项
  --resume [会话]     打开会话恢复列表，或按 ID 或名称恢复指定会话。
  --json             以 JSON 输出项目及其目录。
  --lang en|zh-CN    选择本命令的语言，默认英文。
  -h, --help         查看帮助。
  -V, --version      查看版本。`,
  argumentError: "请运行 --help 查看支持的参数和示例。",
  languageError: "请选择 --lang en 或 --lang zh-CN。",
  windowsOnly: "此项目启动器需要在 Windows 上运行。",
  desktopMissing: "找不到通过 Microsoft Store 安装的 Codex 桌面端。",
  cliMissing: "在 PATH 中找不到 Codex CLI。请安装官方 @openai/codex 包，或将 codex.exe 加入 PATH。",
  catalogTimeout: "读取 Codex 桌面端项目超时，请重试。",
  catalogEnded: "Codex 桌面端 App Server 在返回项目清单前退出。",
  catalogInvalid: "App Server 返回的项目清单格式有误，请检查 Codex 桌面端版本。",
  catalogRpcError: (code, message) => `App Server 拒绝了项目查询（${code} ${message}）。`,
  catalogCursor: "App Server 返回了重复的项目分页游标。",
  noProjects: "Codex 桌面端当前没有可用的本地项目。",
  extraFolder: "附加目录",
  missingFolder: (dir) => `项目目录“${dir}”不可用，请在 Codex 桌面端检查该目录。`,
  missingProject: (key) => `未找到与“${key}”匹配的桌面端项目。请运行 codex-desktop-to-cli 查看当前清单。`,
  duplicateProject: "找到多个匹配项目，请用完整主目录指定项目。",
};

module.exports = { en, zhCN };
