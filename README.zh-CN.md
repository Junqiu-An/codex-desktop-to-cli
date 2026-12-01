# 从 Codex 桌面项目启动 CLI

[English](README.md) · **简体中文**

在 Windows 上，按 Codex 桌面端保存的本地项目名称启动官方 Codex CLI。

命令每次运行都会读取桌面端的项目清单。在桌面端更改项目名称或目录后，下次启动就会使用新设置。主目录作为 CLI 的工作目录，其他关联目录作为附加目录传入。

## 安装

需要 Windows、Microsoft Store 版 Codex 桌面端、Node.js 20 或更高版本，以及已加入 PATH 的官方 Codex CLI。

```powershell
npm install -g https://github.com/Junqiu-An/codex-desktop-to-cli/archive/refs/tags/v0.1.0.tar.gz
```

## 使用

```powershell
codex-desktop-to-cli
codex-desktop-to-cli "示例项目"
codex-desktop-to-cli "示例项目" --resume
codex-desktop-to-cli "示例项目" --resume "会话名称或 ID"
codex-desktop-to-cli --json
```

直接运行命令即可列出项目及关联目录。遇到同名项目时，可用完整主目录选择项目。`--resume` 打开所选工作目录的原生会话恢复列表。指定会话名称或 ID 时，CLI 会使用项目当前的主目录打开该会话。

命令默认使用英文。加 `--lang zh-CN` 可切换为简体中文提示和帮助。

```powershell
codex-desktop-to-cli --lang zh-CN --help
```

## 兼容性

这是一个社区工具，通过 Windows 桌面端自带的 App Server 查询本地项目。它使用桌面端默认的 `%USERPROFILE%\.codex` 配置目录读取项目并启动 CLI。旧会话若保存在其他目录下，可以使用 `codex resume --all` 查找。

初版已在 Windows 11、Codex 桌面端 `26.1120.6357.0`、npm 版 Codex CLI `0.170.0` 和 Node.js 24 上测试。App Server 接口目前为实验性。 [Codex CLI 参考](https://learn.chatgpt.com/docs/cli/reference#command-overview)

## 开发

```powershell
npm test
```

本项目采用 [MIT 许可证](LICENSE)。
