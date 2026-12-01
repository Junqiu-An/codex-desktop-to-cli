"use strict";

const { spawn, spawnSync } = require("node:child_process");
const { readFileSync, statSync } = require("node:fs");
const { homedir } = require("node:os");
const path = require("node:path");
const { StringDecoder } = require("node:string_decoder");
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

function launchArgs(project, options = {}) {
  const { mode = "interactive", targetArg, extraArgs = [] } = options;
  const args = mode === "resume" || mode === "continue"
    ? ["resume"]
    : mode === "exec"
      ? ["exec"]
      : [];
  args.push("-C", project.path);
  for (const dir of project.additionalPaths) args.push("--add-dir", dir);
  if (mode === "continue") args.push("--last");
  if (extraArgs.length > 0) args.push(...extraArgs);
  if (targetArg) args.push("--", targetArg);
  return args;
}

function parseStartedThreadId(line) {
  if (!line.startsWith("{")) return null;
  try {
    const event = JSON.parse(line);
    if (event?.type === "thread.started" && typeof event.thread_id === "string" && event.thread_id) {
      return event.thread_id;
    }
  } catch {}
  return null;
}

async function launchProject(candidates, project, options, env, text) {
  for (const dir of [project.path, ...project.additionalPaths]) {
    if (!statSync(dir, { throwIfNoEntry: false })?.isDirectory()) {
      throw new Error(text.missingFolder(terminalText(dir)));
    }
  }
  const { file, args } = resolveCli(candidates, text);
  const captureThreadId = Boolean(options?.captureThreadId);
  const cli = spawn(file, [...args, ...launchArgs(project, options)], {
    env,
    stdio: captureThreadId ? ["inherit", "pipe", "inherit"] : "inherit",
  });

  let threadId = null;
  let stdoutDone = Promise.resolve();
  if (captureThreadId) {
    const decoder = new StringDecoder("utf8");
    let remainder = "";
    const inspect = (chunkText) => {
      remainder += chunkText;
      const parts = remainder.split(/\r?\n/);
      remainder = parts.pop();
      for (const line of parts) {
        if (!threadId) threadId = parseStartedThreadId(line.trim());
      }
    };
    stdoutDone = new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      cli.stdout.on("data", (chunk) => {
        process.stdout.write(chunk);
        if (!threadId) inspect(decoder.write(chunk));
      });
      cli.stdout.on("end", () => {
        if (!threadId) {
          inspect(decoder.end());
          if (remainder.trim()) threadId = parseStartedThreadId(remainder.trim());
        }
        done();
      });
      cli.stdout.once("close", done);
    });
  }

  // The Windows console delivers Ctrl+C to the CLI. Keep the wrapper alive until it exits.
  const waitForCli = () => {};
  process.on("SIGINT", waitForCli);
  try {
    const exitCode = await new Promise((resolve, reject) => {
      cli.once("error", reject);
      cli.once("exit", (code, signal) => resolve(code ?? (signal === "SIGINT" ? 130 : 1)));
    });
    await stdoutDone;
    return { exitCode, threadId };
  } finally {
    process.off("SIGINT", waitForCli);
  }
}

module.exports = { findWindowsPrograms, desktopEnvironment, launchProject, launchArgs, parseStartedThreadId };
