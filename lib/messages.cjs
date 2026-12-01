"use strict";

function usage(project, session, prompt, threadId, extraArgs) {
  return [
    "  cd2c",
    "  cd2c --json",
    `  cd2c [--project "${project}"] --doctor [--json]`,
    `  cd2c --project "${project}" [-- ${extraArgs}]`,
    `  cd2c --project "${project}" -c`,
    `  cd2c --project "${project}" -r [${session}]`,
    `  cd2c --project "${project}" -p "${prompt}"`,
    `  cd2c --project "${project}" --exec -- --json "${prompt}"`,
    `  cd2c --project "${project}" --bind-thread ${threadId}`,
    "  cd2c --lang zh-CN --help",
  ].join("\n");
}

const en = {
  help: `Launch Codex CLI using a local project saved in Codex Desktop on Windows.
Commands: cd2c | codex-d2c | codex-desktop-to-cli

Usage
${usage("Project name, ID, or primary folder", "session", "prompt", "<thread-id>", "<codex args...>")}

Options
  --project <target>     Select a Desktop project by name, ID, or primary folder (aligned with agy --project).
  -p, --print <prompt>   Run a single prompt non-interactively via codex exec (aligned with agy -p/--print).
  -c, --continue         Continue the most recent session in this project (codex resume --last).
  -r, --resume [session] Open the resume picker or resume a session by ID or name.
  --exec [prompt]        Run Codex non-interactively (codex exec) for agents or scripts.
  --doctor               Read-only check for missing folders, cwd drift, and Android Remote group splits.
  --dir <folder>         Use a specific attached folder as -C; pass other folders via --add-dir.
  --prefer-named-dir     Prefer an attached folder whose name matches the project name as -C.
  --bind-project         With --exec/-p and -- --json, bind the new thread via official App Server RPC.
  --bind-thread <id>     Bind an existing thread ID to this project via official App Server RPC.
  -- <args...>           Pass extra native arguments directly to Codex CLI.
  --json                 Output project catalog or --doctor report as JSON.
  --lang en|zh-CN        Set this command's language. Default is English.
  -h, --help             Show this help.
  -V, --version          Print the version.`,
  argumentError: "Use --help for supported options and examples.",
  languageError: "Choose --lang en or --lang zh-CN.",
  bindProjectRequirement: "--bind-project requires --exec (or -p/--print) with -- --json, and cannot be used with --ephemeral.",
  windowsOnly: "The project launcher requires Windows.",
  desktopMissing: "Could not locate the installed Microsoft Store version of Codex Desktop.",
  cliMissing: "Could not locate Codex CLI on PATH. Install the official @openai/codex package or make codex.exe available.",
  catalogTimeout: "Reading projects from Codex Desktop timed out. Try again.",
  catalogEnded: "The Codex Desktop App Server exited before returning the project list.",
  catalogInvalid: "The App Server returned an unexpected response. Check the Codex Desktop version.",
  catalogRpcError: (code, message) => `The App Server rejected the request (${code} ${message}).`,
  catalogCursor: "The App Server returned a repeated project-list cursor.",
  noProjects: "No local projects are available in Codex Desktop.",
  extraFolder: "Additional folder",
  missingFolder: (dir) => `The project folder “${dir}” is unavailable. Check the folder in Codex Desktop.`,
  missingProject: (key) => `No current Codex Desktop project matches “${key}”. Run codex-desktop-to-cli to list the available projects.`,
  duplicateProject: "Multiple projects match. Use the project ID or full primary folder to select one.",
  missingProjectDir: (dir) => `No folder in this project matches “${dir}”. Available folders:`,
  duplicateProjectDir: "Multiple folders in this project share that name. Pass the full folder path:",
  missingProjectId: "The App Server did not return a project ID for this project.",
  bindUnexpected: "The App Server did not confirm the updated project binding.",
  bindMissingThread: "Could not read a thread_id from codex exec --json output to bind to this project.",
  bindSuccess: (threadId, projectName) => `Bound thread ${threadId} to project “${projectName}”.`,
  doctorSummary: (projects, threads) => `Checked ${projects} project(s) across ${threads} active session(s) (read-only).`,
  doctorOk: "OK",
  doctorWarn: (count) => `${count} notice(s)`,
  doctorPrimary: "Primary folder",
  doctorPhoneGroup: "Android Remote group",
  doctorNoActiveThreads: "Active sessions: 0",
  doctorActiveThreads: (count, groups) => `Active sessions: ${count} (Android Remote groups: ${groups})`,
  doctorCaseVariants: (variants) => `Mixed path casing detected: ${variants}`,
  doctorMissingFolder: (folder) => `Folder is missing on disk: ${folder}`,
  doctorNameMismatch: (group, name) => `Primary folder leaf “${group}” differs from desktop project name “${name}”; Android Remote groups by folder leaf name.`,
  doctorPreferNamedHint: (name, dir) => `Tip: launch with --prefer-named-dir to use “${dir}” as -C for “${name}”.`,
  doctorAndroidSplit: (groups) => `Active sessions span multiple Android Remote groups: ${groups}. Launch new sessions from one consistent folder.`,
  doctorMultiFolderHint: (name) => `Project has multiple attached folders; start new sessions via codex-desktop-to-cli "${name}" so Android Remote keeps them in one group.`,
  doctorUnattachedHeader: (count) => `Active session folders not attached to any current Desktop project (${count}, e.g. moved or standalone chats):`,
  doctorMoreUnattached: (more) => `...and ${more} more folder(s). Use --doctor --json for the full list.`,
};

const zhCN = {
  help: `使用 Windows 上 Codex 桌面端保存的本地项目启动 Codex CLI。
命令别名：cd2c | codex-d2c | codex-desktop-to-cli

用法
${usage("项目名、ID 或主目录", "会话", "提示词", "<线程ID>", "<codex 参数...>")}

选项
  --project <目标>       按桌面项目名、项目 ID 或主目录选择项目（对齐 agy --project）。
  -p, --print <提示词>   以非交互模式执行单次提示词（codex exec，对齐 agy -p/--print）。
  -c, --continue         继续该项目最近一次会话（codex resume --last，对齐 agy -c/--continue）。
  -r, --resume [会话]    打开会话恢复列表，或按 ID 或名称恢复指定会话。
  --exec [提示词]        以非交互模式运行 codex exec（适合其他 Agent 或脚本调用）。
  --doctor               只读诊断：检查缺失目录、路径漂移与 Android Remote 手机拆组风险。
  --dir <目录>           指定该项目下某个关联目录作为 -C 工作目录，其余目录自动走 --add-dir。
  --prefer-named-dir     优先选用与项目同名的关联目录作为 -C 工作目录。
  --bind-project         配合 --exec/-p 与 -- --json 使用，执行后通过官方 App Server RPC 绑定项目 ID。
  --bind-thread <ID>     通过官方 App Server RPC 将已有线程 ID 绑定到该项目。
  -- <参数...>           将后续原生参数直接透传给 Codex CLI。
  --json                 以 JSON 输出项目清单或 --doctor 诊断报告。
  --lang en|zh-CN        选择本命令的语言，默认英文。
  -h, --help             查看帮助。
  -V, --version          查看版本。`,
  argumentError: "请运行 --help 查看支持的参数和示例。",
  languageError: "请选择 --lang en 或 --lang zh-CN。",
  bindProjectRequirement: "--bind-project 需要配合 --exec（或 -p/--print）以及 -- --json 使用，且不能与 --ephemeral 同时使用。",
  windowsOnly: "此项目启动器需要在 Windows 上运行。",
  desktopMissing: "找不到通过 Microsoft Store 安装的 Codex 桌面端。",
  cliMissing: "在 PATH 中找不到 Codex CLI。请安装官方 @openai/codex 包，或将 codex.exe 加入 PATH。",
  catalogTimeout: "读取 Codex 桌面端项目超时，请重试。",
  catalogEnded: "Codex 桌面端 App Server 在返回结果前退出。",
  catalogInvalid: "App Server 返回了异常响应，请检查 Codex 桌面端版本。",
  catalogRpcError: (code, message) => `App Server 拒绝了请求（${code} ${message}）。`,
  catalogCursor: "App Server 返回了重复的项目分页游标。",
  noProjects: "Codex 桌面端当前没有可用的本地项目。",
  extraFolder: "附加目录",
  missingFolder: (dir) => `项目目录“${dir}”不可用，请在 Codex 桌面端检查该目录。`,
  missingProject: (key) => `未找到与“${key}”匹配的桌面端项目。请运行 codex-desktop-to-cli 查看当前清单。`,
  duplicateProject: "找到多个匹配项目，请用项目 ID 或完整主目录指定项目。",
  missingProjectDir: (dir) => `该项目下没有匹配“${dir}”的关联目录，可选目录如下：`,
  duplicateProjectDir: "该项目下有多个同名目录，请传入完整路径：",
  missingProjectId: "App Server 未返回该项目的 ID，无法绑定。",
  bindUnexpected: "App Server 未确认线程的项目绑定结果。",
  bindMissingThread: "未从 codex exec --json 输出中读取到 thread_id，无法绑定项目。",
  bindSuccess: (threadId, projectName) => `已将线程 ${threadId} 绑定到项目“${projectName}”。`,
  doctorSummary: (projects, threads) => `已只读检查 ${projects} 个项目、共 ${threads} 条活跃会话。`,
  doctorOk: "正常",
  doctorWarn: (count) => `${count} 项提示`,
  doctorPrimary: "主目录",
  doctorPhoneGroup: "手机端分组名",
  doctorNoActiveThreads: "活跃会话：0",
  doctorActiveThreads: (count, groups) => `活跃会话：${count} 条（预计在 Android Remote 中落入 ${groups} 个分组）`,
  doctorCaseVariants: (variants) => `检测到同一路径存在不同大小写写法：${variants}`,
  doctorMissingFolder: (folder) => `关联目录在磁盘上不存在：${folder}`,
  doctorNameMismatch: (group, name) => `主目录末级文件夹名“${group}”与桌面项目名“${name}”不一致；Android Remote 会按目录末级名分组。`,
  doctorPreferNamedHint: (name, dir) => `建议：启动“${name}”时加 --prefer-named-dir，改用“${dir}”作为 -C 主工作目录。`,
  doctorAndroidSplit: (groups) => `该项目下活跃会话分布在多个手机分组：${groups}。建议后续统一用同一目录启动新会话。`,
  doctorMultiFolderHint: (name) => `该项目挂了多个不同名目录；建议统一通过 codex-desktop-to-cli "${name}" 启动，避免在手机端拆组。`,
  doctorUnattachedHeader: (count) => `未归属到任何当前桌面项目的活跃会话目录（共 ${count} 个，常见于项目搬家后的旧目录或独立对话）：`,
  doctorMoreUnattached: (more) => `……其余还有 ${more} 个目录，可加 --doctor --json 查看完整清单。`,
};

module.exports = { en, zhCN };
