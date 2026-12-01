# Codex Desktop to CLI

**English** · [简体中文](README.zh-CN.md)

Launch the official Codex CLI by the name of a local project saved in Codex Desktop on Windows.

The command reads the desktop project catalog on every run. If you rename a project or change its folders in Codex Desktop, the next launch uses the new settings. The primary folder becomes the CLI working directory, and other attached folders are passed through as additional directories.

## Install

Requires Windows, the Microsoft Store version of Codex Desktop, Node.js 20 or later, and the official Codex CLI on PATH.

```powershell
npm install -g https://github.com/Junqiu-An/codex-desktop-to-cli/archive/refs/tags/v0.1.0.tar.gz
```

## Use it

```powershell
codex-desktop-to-cli
codex-desktop-to-cli "Example App"
codex-desktop-to-cli "Example App" --resume
codex-desktop-to-cli "Example App" --resume "Session name or ID"
codex-desktop-to-cli --json
```

Run the command by itself to list projects and folders. Use the full primary folder if several projects have the same name. `--resume` opens the native resume picker for the selected working directory. With a session name or ID, it opens that session using the project's current primary folder.

The command defaults to English. For Simplified Chinese messages and help, add `--lang zh-CN`.

```powershell
codex-desktop-to-cli --lang zh-CN --help
```

## Compatibility

This community utility uses the Windows desktop app's bundled App Server to query local projects. It expects the standard desktop profile at `%USERPROFILE%\.codex` and uses that profile for the CLI it launches. For old chats saved under another folder, use `codex resume --all` to look up the session.

The initial release was tested with Windows 11, Codex Desktop `26.1120.6357.0`, npm Codex CLI `0.170.0`, and Node.js 24. The App Server interface is experimental. [Codex CLI reference](https://learn.chatgpt.com/docs/cli/reference#command-overview)

## Development

```powershell
npm test
```

Licensed under the [MIT License](LICENSE).
