"use strict";

const { spawn } = require("node:child_process");
const { win32 } = require("node:path");
const { createInterface } = require("node:readline");

function windowsPathKey(dir) {
  const plain = dir.replace(/^\\\\\?\\UNC\\/i, "\\\\").replace(/^\\\\\?\\/, "");
  return win32.normalize(plain).replace(/\\+$/, "").toLowerCase();
}

function terminalText(value) {
  return value.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ");
}

function selectProject(projects, target, text) {
  const label = target.toLowerCase();
  const directory = win32.isAbsolute(target) ? windowsPathKey(target) : null;
  const matches = projects.filter(({ name, path }) =>
    name.toLowerCase() === label || (directory && windowsPathKey(path) === directory),
  );
  if (matches.length === 0) throw new Error(text.missingProject(terminalText(target)));
  if (matches.length === 1) return matches[0];
  const paths = matches.map((project) => terminalText(project.path)).join("\n");
  throw new Error(`${text.duplicateProject}\n${paths}`);
}

async function readProjectCatalog(command, desktopHome, env, text) {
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
        projects.push({ name: project.name, path: primary, additionalPaths });
      }
      cursor = page.nextCursor ?? null;
      if (cursor !== null) {
        if (typeof cursor !== "string" || !cursor) throw new Error(text.catalogInvalid);
        if (cursors.has(cursor)) throw new Error(text.catalogCursor);
        cursors.add(cursor);
      }
    } while (cursor !== null);
    return projects;
  } finally {
    clearTimeout(timeout);
    server.stdin.end();
    lines.close();
    const shutdown = setTimeout(() => server.kill(), 1000);
    await closed;
    clearTimeout(shutdown);
  }
}

module.exports = { readProjectCatalog, selectProject, terminalText };
