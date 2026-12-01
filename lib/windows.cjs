"use strict";

const { spawn, spawnSync } = require("node:child_process");
const { readFileSync, statSync } = require("node:fs");
const { homedir } = require("node:os");
const path = require("node:path");
const { terminalText } = require("./projects.cjs");

const locatePrograms = [
  "$ErrorActionPreference = 'Stop'",
  "[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)",
  "$packages = @(Get-AppxPackage -Name OpenAI.Codex | Sort-Object Version -Descending)",
  "$desktop = if ($packages.Count) { Join-Path $packages[0].InstallLocation 'app\\resources\\codex.exe' }",
  "$cli = @(Get-Command codex -All -CommandType Application,ExternalScript -ErrorAction SilentlyContinue | ForEach-Object Source)",
  "[ordered]@{desktop=$desktop;cli=$cli} | ConvertTo-Json -Compress",
].join("\n");

function findWindowsPrograms(text) {
  if (process.platform !== "win32") throw new Error(text.windowsOnly);
  const powershell = path.join(process.env.SystemRoot || "C:\\Windows",
    "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  const located = spawnSync(powershell, ["-NoProfile", "-NonInteractive", "-Command", locatePrograms], {
    encoding: "utf8",
    timeout: 8_000,
    windowsHide: true,
  });
  if (located.error || located.status !== 0) throw new Error(text.desktopMissing);

  const { desktop, cli } = JSON.parse(located.stdout);
  if (!desktop || !statSync(desktop, { throwIfNoEntry: false })?.isFile()) {
    throw new Error(text.desktopMissing);
  }
  return { desktop: { file: desktop, args: ["app-server", "--stdio"] }, cli };
}

function desktopEnvironment() {
  const desktopHome = path.join(homedir(), ".codex");
  const env = { ...process.env };
  for (const variable of Object.keys(env)) {
    if (/^CODEX_(HOME|SQLITE_HOME)$/i.test(variable)) delete env[variable];
  }
  env.CODEX_HOME = desktopHome;
  return { desktopHome, env };
}

function resolveCli(candidates, text) {
  for (const candidate of candidates) {
    if (!path.isAbsolute(candidate)) continue;
    if (path.extname(candidate).toLowerCase() === ".exe") return { file: candidate, args: [] };

    // Run the npm entry point directly so Windows shell quoting cannot alter project paths.
    const directory = path.join(path.dirname(candidate), "node_modules", "@openai", "codex");
    const manifestPath = path.join(directory, "package.json");
    if (!statSync(manifestPath, { throwIfNoEntry: false })?.isFile()) continue;
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    if (manifest.name !== "@openai/codex" || typeof manifest.bin?.codex !== "string") continue;
    const entry = path.resolve(directory, manifest.bin.codex);
    if (statSync(entry, { throwIfNoEntry: false })?.isFile()) {
      return { file: process.execPath, args: [entry] };
    }
  }
  throw new Error(text.cliMissing);
}

function launchArgs(project, resume, session) {
  const args = resume ? ["resume"] : [];
  args.push("-C", project.path);
  for (const dir of project.additionalPaths) args.push("--add-dir", dir);
  if (session) args.push("--", session);
  return args;
}

async function launchProject(candidates, project, resume, session, env, text) {
  for (const dir of [project.path, ...project.additionalPaths]) {
    if (!statSync(dir, { throwIfNoEntry: false })?.isDirectory()) {
      throw new Error(text.missingFolder(terminalText(dir)));
    }
  }
  const { file, args } = resolveCli(candidates, text);
  const cli = spawn(file, [...args, ...launchArgs(project, resume, session)], { env, stdio: "inherit" });

  // The Windows console delivers Ctrl+C to the CLI. Keep the wrapper alive until it exits.
  const waitForCli = () => {};
  process.on("SIGINT", waitForCli);
  try {
    return await new Promise((resolve, reject) => {
      cli.once("error", reject);
      cli.once("exit", (code, signal) => resolve(code ?? (signal === "SIGINT" ? 130 : 1)));
    });
  } finally {
    process.off("SIGINT", waitForCli);
  }
}

module.exports = { findWindowsPrograms, desktopEnvironment, launchProject, launchArgs };
