"use strict";

const assert = require("node:assert/strict");
const { mkdtempSync, rmSync, rmdirSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { parseArguments } = require("../bin/codex-desktop-to-cli.cjs");
const { en, zhCN } = require("../lib/messages.cjs");
const { readProjectCatalog, selectProject } = require("../lib/projects.cjs");
const { launchArgs } = require("../lib/windows.cjs");

test("English is the default and Simplified Chinese can be selected", () => {
  assert.equal(parseArguments(["--help"]).text, en);
  assert.equal(parseArguments(["--lang", "en", "--help"]).text, en);
  assert.equal(parseArguments(["--lang", "zh-CN", "--help"]).text, zhCN);
  assert.throws(() => parseArguments(["--lang", "fr"]), /--lang en or --lang zh-CN/);
});

test("resume accepts an optional session while JSON listing accepts no project", () => {
  const parsed = parseArguments(["Example App", "--resume", "Earlier session"]);
  assert.equal(parsed.target, "Example App");
  assert.equal(parsed.session, "Earlier session");
  assert.equal(parsed.values.resume, true);
  assert.throws(() => parseArguments(["--resume"]), /--help/);
  assert.throws(() => parseArguments(["Example App", "--json"]), /--help/);
});

test("a fresh read sees renamed projects and root changes, including across catalog pages", async (t) => {
  const home = "C:\\Users\\Example\\.codex";
  const directory = mkdtempSync(path.join(tmpdir(), "codex-desktop-to-cli-"));
  const snapshot = path.join(directory, "projects.json");
  t.after(() => {
    rmSync(snapshot, { force: true });
    rmdirSync(directory);
  });
  const server = { file: process.execPath, args: [path.join(__dirname, "fixtures", "catalog-server.cjs"), snapshot] };
  const cloudCache = { name: "Cloud cache", roots: [{ path: home + "\\.chatgpt-projects\\example" }] };
  const spare = { name: "Another Project", roots: [{ path: "C:\\Spare" }] };
  writeFileSync(snapshot, JSON.stringify([
    [{ name: "Old Name", roots: [{ path: "C:\\Old Folder" }] }, cloudCache],
    [spare],
  ]));
  const oldList = await readProjectCatalog(server, home, process.env, en);
  assert.deepEqual(oldList.map((project) => project.name), ["Old Name", "Another Project"]);

  writeFileSync(snapshot, JSON.stringify([
    [{
      name: "新项目",
      roots: [{ path: "D:\\Workspace & Docs" }, { path: "E:\\附加 目录" }],
    }],
  ]));
  const projects = await readProjectCatalog(server, home, process.env, en);
  assert.throws(() => selectProject(projects, "Old Name", en), /No current Codex Desktop project/);
  const project = selectProject(projects, "新项目", en);
  assert.deepEqual(launchArgs(project, false), ["-C", "D:\\Workspace & Docs", "--add-dir", "E:\\附加 目录"]);
  assert.deepEqual(launchArgs(project, true, "Earlier session"), [
    "resume", "-C", "D:\\Workspace & Docs", "--add-dir", "E:\\附加 目录", "--", "Earlier session",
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
