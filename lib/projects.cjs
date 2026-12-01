"use strict";

const { spawn } = require("node:child_process");
const { statSync } = require("node:fs");
const { win32 } = require("node:path");
const { createInterface } = require("node:readline");

const DOCTOR_SOURCE_KINDS = ["cli", "vscode", "exec", "appServer"];

function cleanWindowsPath(dir) {
  return dir.replace(/^\\\\\?\\UNC\\/i, "\\\\").replace(/^\\\\\?\\/, "");
}

function windowsPathKey(dir) {
  return win32.normalize(cleanWindowsPath(dir)).replace(/\\+$/, "").toLowerCase();
}

function folderDisplayName(dir) {
  const cleaned = cleanWindowsPath(dir).replace(/[\\/]+$/, "");
  return win32.basename(cleaned) || cleaned;
}

function terminalText(value) {
  return value.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ");
}

function selectProject(projects, target, text) {
  const label = target.toLowerCase();
  const byId = projects.find((project) => project.id && project.id.toLowerCase() === label);
  if (byId) return byId;
  const directory = win32.isAbsolute(target) ? windowsPathKey(target) : null;
  const matches = projects.filter(({ name, path }) =>
    name.toLowerCase() === label || (directory && windowsPathKey(path) === directory),
  );
  if (matches.length === 0) throw new Error(text.missingProject(terminalText(target)));
  if (matches.length === 1) return matches[0];
  const paths = matches.map((project) => terminalText(project.path)).join("\n");
  throw new Error(`${text.duplicateProject}\n${paths}`);
}

function folderBaseName(dir) {
  return folderDisplayName(dir).toLowerCase();
}

function resolveLaunchFolders(project, options, text) {
  const { dir, preferNamedDir } = options || {};
  const allDirs = [project.path, ...project.additionalPaths];
  if (dir) {
    const absoluteKey = win32.isAbsolute(dir) ? windowsPathKey(dir) : null;
    const bareName = !absoluteKey && !/[\\/]/.test(dir) ? dir.toLowerCase() : null;
    const matches = allDirs.filter((candidate) =>
      (absoluteKey && windowsPathKey(candidate) === absoluteKey) ||
      (bareName !== null && folderBaseName(candidate) === bareName),
    );
    if (matches.length === 0) {
      const list = allDirs.map((item) => terminalText(item)).join("\n");
      throw new Error(`${text.missingProjectDir(terminalText(dir))}\n${list}`);
    }
    if (matches.length > 1) {
      const list = matches.map((item) => terminalText(item)).join("\n");
      throw new Error(`${text.duplicateProjectDir}\n${list}`);
    }
    const [selected] = matches;
    return { ...project, path: selected, additionalPaths: allDirs.filter((item) => item !== selected) };
  }
  if (preferNamedDir) {
    const nameKey = project.name.toLowerCase();
    const matches = allDirs.filter((candidate) => folderBaseName(candidate) === nameKey);
    if (matches.length === 1) {
      const [selected] = matches;
      return { ...project, path: selected, additionalPaths: allDirs.filter((item) => item !== selected) };
    }
  }
  return project;
}

async function withAppServer(command, env, text, task) {
  const server = spawn(command.file, command.args, { env, windowsHide: true });
  const closed = new Promise((resolve) => server.once("close", resolve));
  const lines = createInterface({ input: server.stdout, crlfDelay: Infinity });
  const reader = lines[Symbol.asyncIterator]();
  server.stderr.resume();
  server.stdin.on("error", () => {}); // A closed pipe is reported by the reply reader.
  let spawnError;
  server.on("error", (error) => { spawnError = error; });
  let requestId = 0;
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    server.kill();
  }, 12_000);

  function send(message) {
    server.stdin.write(JSON.stringify(message) + "\n");
  }

  async function request(method, params) {
    const id = ++requestId;
    send({ id, method, params });
    for (;;) {
      const { value, done } = await reader.next();
      if (done) {
        if (timedOut) throw new Error(text.catalogTimeout);
        throw spawnError || new Error(text.catalogEnded);
      }
      let reply;
      try {
        reply = JSON.parse(value);
      } catch {
        throw new Error(text.catalogInvalid);
      }
      if (reply?.id !== id) continue;
      if (reply.error) {
        const detail = terminalText(String(reply.error.message)).slice(0, 300);
        throw new Error(text.catalogRpcError(reply.error.code, detail));
      }
      return reply.result;
    }
  }

  try {
    await request("initialize", {
      clientInfo: { name: "codex_desktop_to_cli", version: require("../package.json").version },
      capabilities: { experimentalApi: true },
    });
    send({ method: "initialized" });
    return await task(request);
  } finally {
    clearTimeout(timeout);
    server.stdin.end();
    lines.close();
    const shutdown = setTimeout(() => server.kill(), 1000);
    await closed;
    clearTimeout(shutdown);
  }
}

async function fetchProjectCatalog(request, desktopHome, text) {
  const projects = [];
  const cursors = new Set();
  const cloudCache = windowsPathKey(win32.join(desktopHome, ".chatgpt-projects"));
  let cursor = null;
  do {
    const page = await request("project/list", { limit: 100, cursor });
    if (!Array.isArray(page?.data)) throw new Error(text.catalogInvalid);
    for (const project of page.data) {
      if (typeof project?.name !== "string" || !Array.isArray(project.roots)) {
        throw new Error(text.catalogInvalid);
      }
      const [primary, ...additionalPaths] = project.roots.map((root) => {
        if (typeof root?.path !== "string" || !win32.isAbsolute(root.path)) {
          throw new Error(text.catalogInvalid);
        }
        return root.path;
      });
      if (!primary) continue;
      const pathKey = windowsPathKey(primary);
      if (pathKey === cloudCache || pathKey.startsWith(cloudCache + win32.sep)) continue;
      const entry = { name: project.name, path: primary, additionalPaths };
      if (typeof project.id === "string" && project.id) entry.id = project.id;
      projects.push(entry);
    }
    cursor = page.nextCursor ?? null;
    if (cursor !== null) {
      if (typeof cursor !== "string" || !cursor) throw new Error(text.catalogInvalid);
      if (cursors.has(cursor)) throw new Error(text.catalogCursor);
      cursors.add(cursor);
    }
  } while (cursor !== null);
  return projects;
}

async function readProjectCatalog(command, desktopHome, env, text) {
  return withAppServer(command, env, text, (request) => fetchProjectCatalog(request, desktopHome, text));
}

async function readDoctorSnapshot(command, desktopHome, env, text) {
  return withAppServer(command, env, text, async (request) => {
    const projects = await fetchProjectCatalog(request, desktopHome, text);
    const threads = [];
    const cursors = new Set();
    let cursor = null;
    do {
      const page = await request("thread/list", {
        archived: false,
        sourceKinds: DOCTOR_SOURCE_KINDS,
        useStateDbOnly: true,
        limit: 100,
        cursor,
      });
      if (!Array.isArray(page?.data)) throw new Error(text.catalogInvalid);
      for (const thread of page.data) {
        if (typeof thread?.id !== "string" || typeof thread?.cwd !== "string" || !thread.cwd) continue;
        threads.push({
          id: thread.id,
          cwd: cleanWindowsPath(thread.cwd),
          projectId: typeof thread.projectId === "string" && thread.projectId ? thread.projectId : null,
          source: typeof thread.source === "string" ? thread.source : "unknown",
        });
      }
      cursor = page.nextCursor ?? null;
      if (cursor !== null) {
        if (typeof cursor !== "string" || !cursor) throw new Error(text.catalogInvalid);
        if (cursors.has(cursor)) throw new Error(text.catalogCursor);
        cursors.add(cursor);
      }
    } while (cursor !== null);
    return { projects, threads };
  });
}

function defaultDirectoryExists(dir) {
  return Boolean(statSync(dir, { throwIfNoEntry: false })?.isDirectory());
}

function diagnoseProjects(allProjects, threads, options = {}) {
  const {
    targetProjects = allProjects,
    desktopHome = "",
    directoryExists = defaultDirectoryExists,
    includeUnattached = targetProjects === allProjects,
  } = options;
  const cloudCache = desktopHome ? windowsPathKey(win32.join(desktopHome, ".chatgpt-projects")) : null;
  const knownRootKeys = new Set();
  const knownProjectIds = new Set();
  for (const project of allProjects) {
    if (project.id) knownProjectIds.add(project.id);
    for (const dir of [project.path, ...project.additionalPaths]) {
      knownRootKeys.add(windowsPathKey(dir));
    }
  }

  const projectReports = targetProjects.map((project) => {
    const allDirs = [project.path, ...project.additionalPaths];
    const rootByKey = new Map(allDirs.map((dir) => [windowsPathKey(dir), dir]));
    const missingFolders = allDirs.filter((dir) => !directoryExists(dir));
    const primaryPhoneGroup = folderDisplayName(project.path);
    const nameKey = project.name.toLowerCase();
    const namedMatches = allDirs.filter((dir) => folderBaseName(dir) === nameKey);
    const preferredNamedDir = namedMatches.length === 1 && namedMatches[0] !== project.path
      ? namedMatches[0]
      : null;

    const groupsByKey = new Map();
    let activeThreads = 0;
    let boundThreads = 0;
    for (const thread of threads) {
      const key = windowsPathKey(thread.cwd);
      const boundToKnownProject = Boolean(thread.projectId && knownProjectIds.has(thread.projectId));
      const matched = boundToKnownProject
        ? thread.projectId === project.id
        : rootByKey.has(key);
      if (!matched) continue;
      activeThreads += 1;
      if (boundToKnownProject) boundThreads += 1;
      let group = groupsByKey.get(key);
      if (!group) {
        const displayPath = rootByKey.get(key) || thread.cwd;
        group = {
          path: displayPath,
          phoneGroup: folderDisplayName(displayPath),
          count: 0,
          variants: new Set(),
        };
        groupsByKey.set(key, group);
      }
      group.count += 1;
      group.variants.add(thread.cwd.replace(/[\\/]+$/, ""));
    }

    const cwdGroups = [...groupsByKey.values()]
      .map(({ path: dirPath, phoneGroup, count, variants }) => ({
        path: dirPath,
        phoneGroup,
        count,
        pathVariants: variants.size > 1 ? [...variants].sort() : [],
      }))
      .sort((a, b) => b.count - a.count || a.path.localeCompare(b.path));

    const phoneGroups = [...new Set(cwdGroups.map((group) => group.phoneGroup.toLowerCase()))]
      .map((lower) => cwdGroups.find((group) => group.phoneGroup.toLowerCase() === lower).phoneGroup);
    const attachedPhoneGroups = [...new Set(allDirs.map((dir) => folderBaseName(dir)))];

    const warnings = [];
    if (missingFolders.length > 0) warnings.push("missing_folder");
    if (primaryPhoneGroup.toLowerCase() !== nameKey) warnings.push("primary_name_mismatch");
    if (phoneGroups.length > 1) warnings.push("android_split_groups");
    else if (attachedPhoneGroups.length > 1) warnings.push("multi_folder_split_risk");
    if (cwdGroups.some((group) => group.pathVariants.length > 1)) warnings.push("cwd_case_variants");

    const entry = {
      name: project.name,
      path: project.path,
      additionalPaths: project.additionalPaths,
      primaryPhoneGroup,
      preferredNamedDir,
      missingFolders,
      activeThreads,
      boundThreads,
      phoneGroups,
      cwdGroups,
      warnings,
    };
    if (project.id) entry.id = project.id;
    return entry;
  });

  const unattachedCwds = [];
  if (includeUnattached) {
    const orphanMap = new Map();
    for (const thread of threads) {
      const key = windowsPathKey(thread.cwd);
      if (cloudCache && (key === cloudCache || key.startsWith(cloudCache + win32.sep))) continue;
      if (knownRootKeys.has(key) || (thread.projectId && knownProjectIds.has(thread.projectId))) continue;
      let item = orphanMap.get(key);
      if (!item) {
        item = { path: thread.cwd, phoneGroup: folderDisplayName(thread.cwd), count: 0 };
        orphanMap.set(key, item);
      }
      item.count += 1;
    }
    unattachedCwds.push(
      ...[...orphanMap.values()].sort((a, b) => b.count - a.count || a.path.localeCompare(b.path)),
    );
  }

  return {
    checkedProjects: projectReports.length,
    activeThreadsScanned: threads.length,
    projects: projectReports,
    unattachedCwds,
  };
}

async function bindThreadToProject(command, projectId, threadId, env, text) {
  if (!projectId) throw new Error(text.missingProjectId);
  return withAppServer(command, env, text, async (request) => {
    const result = await request("thread/metadata/update", { threadId, projectId });
    if (!result?.thread || result.thread.projectId !== projectId) {
      throw new Error(text.bindUnexpected);
    }
    return result.thread;
  });
}

module.exports = {
  readProjectCatalog,
  readDoctorSnapshot,
  diagnoseProjects,
  bindThreadToProject,
  selectProject,
  resolveLaunchFolders,
  terminalText,
};
