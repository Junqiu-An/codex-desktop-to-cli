"use strict";

const assert = require("node:assert/strict");
const { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { parseArguments, formatDoctorReport } = require("../bin/codex-desktop-to-cli.cjs");
const { en, zhCN } = require("../lib/messages.cjs");
const {
  readProjectCatalog,
  readDoctorSnapshot,
  diagnoseProjects,
  bindThreadToProject,
  selectProject,
  resolveLaunchFolders,
} = require("../lib/projects.cjs");
const { launchArgs, launchProject, parseStartedThreadId } = require("../lib/windows.cjs");

test("English is the default and Simplified Chinese can be selected", () => {
  assert.equal(parseArguments(["--help"]).text, en);
  assert.equal(parseArguments(["--lang", "en", "--help"]).text, en);
  assert.equal(parseArguments(["--lang", "zh-CN", "--help"]).text, zhCN);
  assert.equal(parseArguments(["--exec", "--help"]).values.help, true);
  assert.throws(() => parseArguments(["--lang", "fr"]), /--lang en or --lang zh-CN/);
});

test("resume, exec, passthrough, and bind-thread argument validation", () => {
  const resumed = parseArguments(["Example App", "--resume", "Earlier session"]);
  assert.equal(resumed.mode, "resume");
  assert.equal(resumed.target, "Example App");
  assert.equal(resumed.targetArg, "Earlier session");

  const execPrompt = parseArguments(["Example App", "--exec", "Run checks"]);
  assert.equal(execPrompt.mode, "exec");
  assert.equal(execPrompt.targetArg, "Run checks");
  assert.deepEqual(execPrompt.extraArgs, []);

  const execPassthrough = parseArguments([
    "Example App", "--exec", "--prefer-named-dir", "--bind-project", "--", "--json", "-s", "read-only", "Run checks",
  ]);
  assert.equal(execPassthrough.mode, "exec");
  assert.equal(execPassthrough.values["prefer-named-dir"], true);
  assert.equal(execPassthrough.values["bind-project"], true);
  assert.deepEqual(execPassthrough.extraArgs, ["--json", "-s", "read-only", "Run checks"]);

  const bound = parseArguments(["Example App", "--bind-thread", "01a23144-1111-7000-8000-000000000001"]);
  assert.equal(bound.mode, "bind-thread");
  assert.equal(bound.values["bind-thread"], "01a23144-1111-7000-8000-000000000001");

  const doctorAll = parseArguments(["--doctor", "--json"]);
  assert.equal(doctorAll.mode, "doctor");
  assert.equal(doctorAll.values.json, true);
  assert.equal(doctorAll.target, undefined);

  const doctorOne = parseArguments(["Example App", "--doctor", "--json"]);
  assert.equal(doctorOne.mode, "doctor");
  assert.equal(doctorOne.target, "Example App");
  assert.equal(doctorOne.values.json, true);

  assert.throws(() => parseArguments(["--resume"]), /--help/);
  assert.throws(() => parseArguments(["--exec"]), /--help/);
  assert.throws(() => parseArguments(["Example App", "--json"]), /--help/);
  assert.throws(() => parseArguments(["Example App", "--doctor", "--exec"]), /--help/);
  assert.throws(() => parseArguments(["Example App", "--doctor", "--dir", "app"]), /--help/);
  assert.throws(() => parseArguments(["Example App", "--doctor", "--", "--json"]), /--help/);
  assert.throws(() => parseArguments(["Example App", "--resume", "--exec"]), /--help/);
  assert.throws(() => parseArguments(["Example App", "--dir", "app", "--prefer-named-dir"]), /--help/);
  assert.throws(() => parseArguments(["Example App", "--exec", "Prompt", "--", "--json"]), /--help/);
  assert.throws(() => parseArguments(["Example App", "--exec", "--bind-project", "Prompt"]), /-- --json/);
  assert.throws(
    () => parseArguments(["Example App", "--exec", "--bind-project", "--", "--json", "--ephemeral", "Prompt"]),
    /--ephemeral/,
  );
  assert.throws(() => parseArguments(["--", "--json"]), /--help/);
});

test("a fresh read sees renamed projects, IDs, and root changes, including across catalog pages", async (t) => {
  const home = "C:\\Users\\Example\\.codex";
  const directory = mkdtempSync(path.join(tmpdir(), "codex-desktop-to-cli-"));
  const snapshot = path.join(directory, "projects.json");
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const server = { file: process.execPath, args: [path.join(__dirname, "fixtures", "catalog-server.cjs"), snapshot] };
  const cloudCache = { id: "cloud-1", name: "Cloud cache", roots: [{ path: home + "\\.chatgpt-projects\\example" }] };
  const spare = { id: "proj-2", name: "Another Project", roots: [{ path: "C:\\Spare" }] };
  writeFileSync(snapshot, JSON.stringify([
    [{ id: "proj-1", name: "Old Name", roots: [{ path: "C:\\Old Folder" }] }, cloudCache],
    [spare],
  ]));
  const oldList = await readProjectCatalog(server, home, process.env, en);
  assert.deepEqual(oldList.map((project) => project.name), ["Old Name", "Another Project"]);
  assert.equal(oldList[0].id, "proj-1");

  writeFileSync(snapshot, JSON.stringify([
    [{
      id: "proj-1",
      name: "新项目",
      roots: [{ path: "D:\\Workspace & Docs" }, { path: "E:\\附加 目录" }],
    }],
  ]));
  const projects = await readProjectCatalog(server, home, process.env, en);
  assert.throws(() => selectProject(projects, "Old Name", en), /No current Codex Desktop project/);
  const project = selectProject(projects, "新项目", en);
  assert.deepEqual(launchArgs(project, { mode: "interactive" }), [
    "-C", "D:\\Workspace & Docs", "--add-dir", "E:\\附加 目录",
  ]);
  assert.deepEqual(launchArgs(project, { mode: "resume", targetArg: "Earlier session" }), [
    "resume", "-C", "D:\\Workspace & Docs", "--add-dir", "E:\\附加 目录", "--", "Earlier session",
  ]);
  assert.deepEqual(launchArgs(project, { mode: "exec", targetArg: "Inspect git status" }), [
    "exec", "-C", "D:\\Workspace & Docs", "--add-dir", "E:\\附加 目录", "--", "Inspect git status",
  ]);
  assert.deepEqual(launchArgs(project, { mode: "exec", extraArgs: ["--json", "-s", "read-only", "Inspect"] }), [
    "exec", "-C", "D:\\Workspace & Docs", "--add-dir", "E:\\附加 目录", "--json", "-s", "read-only", "Inspect",
  ]);
});

test("projects with duplicate names can be selected by the full primary folder", () => {
  const projects = [
    { name: "App", path: "C:\\Example\\App", additionalPaths: [] },
    { name: "App", path: "D:\\Example\\App", additionalPaths: [] },
  ];
  assert.throws(() => selectProject(projects, "app", en), /Multiple projects match/);
  assert.equal(selectProject(projects, "d:/example/app/", en), projects[1]);
});

test("multi-folder projects support --dir and --prefer-named-dir selection", () => {
  const project = {
    id: "proj-example",
    name: "示例项目",
    path: "D:\\Example\\src",
    additionalPaths: ["D:\\Example\\Work\\示例项目", "D:\\Example\\shared"],
  };

  const preferred = resolveLaunchFolders(project, { preferNamedDir: true }, en);
  assert.equal(preferred.path, "D:\\Example\\Work\\示例项目");
  assert.deepEqual(preferred.additionalPaths, ["D:\\Example\\src", "D:\\Example\\shared"]);

  const byName = resolveLaunchFolders(project, { dir: "shared" }, en);
  assert.equal(byName.path, "D:\\Example\\shared");
  assert.deepEqual(byName.additionalPaths, ["D:\\Example\\src", "D:\\Example\\Work\\示例项目"]);

  const byPath = resolveLaunchFolders(project, { dir: "d:/example/src/" }, en);
  assert.equal(byPath.path, "D:\\Example\\src");
  assert.deepEqual(byPath.additionalPaths, ["D:\\Example\\Work\\示例项目", "D:\\Example\\shared"]);

  assert.throws(() => resolveLaunchFolders(project, { dir: "nonexistent" }, en), /No folder in this project matches/);

  const duplicateNames = {
    name: "Demo",
    path: "C:\\One\\src",
    additionalPaths: ["D:\\Two\\src"],
  };
  assert.throws(() => resolveLaunchFolders(duplicateNames, { dir: "src" }, en), /Multiple folders in this project/);
  assert.equal(resolveLaunchFolders(duplicateNames, { preferNamedDir: true }, en).path, "C:\\One\\src");
});

test("exec --json thread capture and official RPC project binding work end-to-end", async (t) => {
  assert.equal(parseStartedThreadId('{"type":"thread.started","thread_id":"tid-123"}'), "tid-123");
  assert.equal(parseStartedThreadId('{"type":"turn.started"}'), null);
  assert.equal(parseStartedThreadId("not json"), null);

  const directory = mkdtempSync(path.join(tmpdir(), "codex-desktop-to-cli-bind-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const workDir = path.join(directory, "示例项目");
  const extraDir = path.join(directory, "src");
  const mockPkg = path.join(directory, "node_modules", "@openai", "codex");
  mkdirSync(workDir, { recursive: true });
  mkdirSync(extraDir, { recursive: true });
  mkdirSync(mockPkg, { recursive: true });

  const cliShim = path.join(directory, "codex.cmd");
  writeFileSync(cliShim, "");
  writeFileSync(path.join(mockPkg, "package.json"), JSON.stringify({ name: "@openai/codex", bin: { codex: "cli.cjs" } }));
  writeFileSync(
    path.join(mockPkg, "cli.cjs"),
    [
      'process.stdout.write(\'{"type":"thread.star\');',
      'setTimeout(() => {',
      '  process.stdout.write(\'ted","thread_id":"00000000-0000-7000-8000-000000000009"}\\n\');',
      '  process.stdout.write(\'{"type":"turn.completed"}\\n\');',
      '}, 20);',
    ].join("\n"),
  );

  const launched = await launchProject(
    [cliShim],
    { name: "示例项目", path: workDir, additionalPaths: [extraDir] },
    { mode: "exec", extraArgs: ["--json", "Inspect"], captureThreadId: true },
    process.env,
    en,
  );
  assert.equal(launched.exitCode, 0);
  assert.equal(launched.threadId, "00000000-0000-7000-8000-000000000009");

  const snapshot = path.join(directory, "projects.json");
  const bindings = path.join(directory, "bindings.json");
  writeFileSync(snapshot, JSON.stringify([[{ id: "proj-example", name: "示例项目", roots: [{ path: workDir }] }]]));
  const server = {
    file: process.execPath,
    args: [path.join(__dirname, "fixtures", "catalog-server.cjs"), snapshot, bindings],
  };
  const updated = await bindThreadToProject(server, "proj-example", launched.threadId, process.env, en);
  assert.equal(updated.projectId, "proj-example");
  assert.deepEqual(JSON.parse(readFileSync(bindings, "utf8")), {
    threadId: "00000000-0000-7000-8000-000000000009",
    projectId: "proj-example",
  });
});

test("doctor diagnoses missing folders, Android Remote splits, path casing, and moved folders", async (t) => {
  const home = "C:\\Users\\Example\\.codex";
  const directory = mkdtempSync(path.join(tmpdir(), "codex-desktop-to-cli-doctor-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const snapshot = path.join(directory, "projects.json");
  const threadsFile = path.join(directory, "threads.json");

  writeFileSync(snapshot, JSON.stringify([[
    {
      id: "proj-example",
      name: "示例项目",
      roots: [{ path: "D:\\Example\\src" }, { path: "D:\\Example\\Work\\示例项目" }],
    },
    {
      id: "proj-gone",
      name: "Moved Project",
      roots: [{ path: "D:\\missing\\Moved Project" }],
    },
  ]]));
  writeFileSync(threadsFile, JSON.stringify([
    [
      { id: "t1", cwd: "\\\\?\\D:\\Example\\src", projectId: null, source: "vscode" },
      { id: "t2", cwd: "d:\\Example\\src", projectId: null, source: "exec" },
      { id: "t3", cwd: "D:\\Example\\Work\\示例项目", projectId: "proj-example", source: "exec" },
    ],
    [
      { id: "t4", cwd: "C:\\Users\\Example\\Documents\\旧项目目录", projectId: null, source: "vscode" },
      { id: "t5", cwd: home + "\\.chatgpt-projects\\cloud-only", projectId: null, source: "vscode" },
    ],
  ]));

  const server = {
    file: process.execPath,
    args: [path.join(__dirname, "fixtures", "catalog-server.cjs"), snapshot, "", threadsFile],
  };
  const { projects, threads } = await readDoctorSnapshot(server, home, process.env, en);
  const existing = new Set(["D:\\Example\\src", "D:\\Example\\Work\\示例项目"]);
  const report = diagnoseProjects(projects, threads, {
    desktopHome: home,
    directoryExists: (dir) => existing.has(dir),
  });

  assert.equal(report.checkedProjects, 2);
  assert.equal(report.activeThreadsScanned, 5);
  const sample = report.projects[0];
  assert.equal(sample.primaryPhoneGroup, "src");
  assert.equal(sample.preferredNamedDir, "D:\\Example\\Work\\示例项目");
  assert.equal(sample.activeThreads, 3);
  assert.equal(sample.boundThreads, 1);
  assert.deepEqual(sample.phoneGroups, ["src", "示例项目"]);
  assert.deepEqual(sample.cwdGroups[0].pathVariants, ["D:\\Example\\src", "d:\\Example\\src"]);
  assert.ok(sample.warnings.includes("primary_name_mismatch"));
  assert.ok(sample.warnings.includes("android_split_groups"));
  assert.ok(sample.warnings.includes("cwd_case_variants"));

  const moved = report.projects[1];
  assert.deepEqual(moved.missingFolders, ["D:\\missing\\Moved Project"]);
  assert.ok(moved.warnings.includes("missing_folder"));

  assert.deepEqual(report.unattachedCwds, [
    { path: "C:\\Users\\Example\\Documents\\旧项目目录", phoneGroup: "旧项目目录", count: 1 },
  ]);

  const zhOut = formatDoctorReport(report, zhCN);
  assert.match(zhOut, /--prefer-named-dir/);
  assert.match(zhOut, /旧项目目录/);
  const enOut = formatDoctorReport(report, en);
  assert.match(enOut, /Mixed path casing detected/);
});

test("doctor honors known projectId over shared attached folders to avoid false split warnings", () => {
  const projects = [
    {
      id: "proj-a",
      name: "Project A",
      path: "D:\\work\\Project A",
      additionalPaths: ["D:\\work\\Project B"],
    },
    {
      id: "proj-b",
      name: "Project B",
      path: "D:\\work\\Project B",
      additionalPaths: [],
    },
  ];
  const threads = [
    { id: "t-a", cwd: "D:\\work\\Project A", projectId: "proj-a", source: "vscode" },
    { id: "t-b", cwd: "D:\\work\\Project B", projectId: "proj-b", source: "vscode" },
    { id: "t-unbound", cwd: "D:\\work\\Project A", projectId: null, source: "exec" },
  ];
  const directoryExists = () => true;

  const full = diagnoseProjects(projects, threads, { directoryExists });
  const projA = full.projects[0];
  const projB = full.projects[1];
  assert.equal(projA.activeThreads, 2);
  assert.equal(projA.boundThreads, 1);
  assert.deepEqual(projA.phoneGroups, ["Project A"]);
  assert.ok(!projA.warnings.includes("android_split_groups"));
  assert.ok(projA.warnings.includes("multi_folder_split_risk"));
  assert.equal(projB.activeThreads, 1);
  assert.equal(projB.boundThreads, 1);
  assert.deepEqual(projB.phoneGroups, ["Project B"]);

  // Single-project --doctor must also respect projectId belonging to another known project.
  const scopedA = diagnoseProjects(projects, threads, {
    targetProjects: [projects[0]],
    directoryExists,
    includeUnattached: false,
  });
  assert.equal(scopedA.projects[0].activeThreads, 2);
  assert.deepEqual(scopedA.projects[0].phoneGroups, ["Project A"]);
  assert.ok(!scopedA.projects[0].warnings.includes("android_split_groups"));
});

test("agy-aligned --project, -p/--print, -c/--continue, -r/--resume, and ID selection work", () => {
  const interactive = parseArguments(["--project", "Example App"]);
  assert.equal(interactive.mode, "interactive");
  assert.equal(interactive.target, "Example App");

  const printed = parseArguments([
    "--project", "Example App", "-p", "Summarize commits", "--bind-project", "--", "--json", "-s", "read-only",
  ]);
  assert.equal(printed.mode, "exec");
  assert.equal(printed.target, "Example App");
  assert.equal(printed.targetArg, "Summarize commits");
  assert.deepEqual(printed.extraArgs, ["--json", "-s", "read-only"]);

  const continued = parseArguments(["--project", "Example App", "-c"]);
  assert.equal(continued.mode, "continue");
  assert.equal(continued.target, "Example App");

  const resumed = parseArguments(["--project", "Example App", "-r", "Earlier session"]);
  assert.equal(resumed.mode, "resume");
  assert.equal(resumed.target, "Example App");
  assert.equal(resumed.targetArg, "Earlier session");

  const doctorByFlag = parseArguments(["--project", "Example App", "--doctor", "--json"]);
  assert.equal(doctorByFlag.mode, "doctor");
  assert.equal(doctorByFlag.target, "Example App");
  assert.equal(doctorByFlag.values.json, true);

  const project = {
    id: "00000000-0000-7000-8000-000000000001",
    name: "Example App",
    path: "D:\\Example\\src",
    additionalPaths: ["D:\\Example\\docs"],
  };
  assert.deepEqual(launchArgs(project, { mode: "continue" }), [
    "resume", "-C", "D:\\Example\\src", "--add-dir", "D:\\Example\\docs", "--last",
  ]);
  assert.deepEqual(launchArgs(project, {
    mode: "exec",
    targetArg: "Summarize commits",
    extraArgs: ["--json", "-s", "read-only"],
  }), [
    "exec", "-C", "D:\\Example\\src", "--add-dir", "D:\\Example\\docs", "--json", "-s", "read-only", "--", "Summarize commits",
  ]);

  const dupProjects = [
    { id: "proj-1", name: "App", path: "C:\\Example\\App", additionalPaths: [] },
    { id: "proj-2", name: "App", path: "D:\\Example\\App", additionalPaths: [] },
  ];
  assert.equal(selectProject(dupProjects, "PROJ-2", en), dupProjects[1]);

  assert.throws(() => parseArguments(["--project", ""]), /--help/);
  assert.throws(() => parseArguments(["--project", "Example App", "Unexpected"]), /--help/);
  assert.throws(() => parseArguments(["--project", "Example App", "-p", ""]), /--help/);
  assert.throws(() => parseArguments(["--project", "Example App", "-p", "Hi", "--exec"]), /--help/);
  assert.throws(() => parseArguments(["-c"]), /--help/);
  assert.throws(() => parseArguments(["--project", "Example App", "-c", "-r"]), /--help/);
  assert.throws(() => parseArguments(["--project", "Example App", "--json"]), /--help/);
});

test("package.json exposes cd2c, codex-d2c, and full bin aliases", () => {
  const manifest = require("../package.json");
  assert.deepEqual(manifest.bin, {
    "codex-desktop-to-cli": "bin/codex-desktop-to-cli.cjs",
    "codex-d2c": "bin/codex-desktop-to-cli.cjs",
    cd2c: "bin/codex-desktop-to-cli.cjs",
  });
});
