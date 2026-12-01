#!/usr/bin/env node
"use strict";

const { parseArgs } = require("node:util");
const { version } = require("../package.json");
const { en, zhCN } = require("../lib/messages.cjs");
const { readProjectCatalog, selectProject, terminalText } = require("../lib/projects.cjs");
const { findWindowsPrograms, desktopEnvironment, launchProject } = require("../lib/windows.cjs");

function parseArguments(args) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      help: { type: "boolean", short: "h" },
      version: { type: "boolean", short: "V" },
      json: { type: "boolean" },
      resume: { type: "boolean" },
      lang: { type: "string", default: "en" },
    },
  });
  if (values.lang !== "en" && values.lang !== "zh-CN") throw new Error(en.languageError);
  const text = values.lang === "zh-CN" ? zhCN : en;
  const [target, session] = positionals;
  if ((values.json && (target !== undefined || values.resume)) ||
      (values.resume && !target) ||
      positionals.length > (values.resume ? 2 : 1) ||
      positionals.some((item) => !item)) {
    throw new Error(text.argumentError);
  }
  return { values, target, session, text };
}

async function main(args) {
  const { values, target, session, text } = parseArguments(args);
  if (values.help) {
    console.log(text.help);
    return;
  }
  if (values.version) {
    console.log(version);
    return;
  }

  const { desktop, cli } = findWindowsPrograms(text);
  const { desktopHome, env } = desktopEnvironment();
  const projects = await readProjectCatalog(desktop, desktopHome, env, text);

  if (values.json) {
    console.log(JSON.stringify(projects, null, 2));
    return;
  }
  if (!target) {
    if (projects.length === 0) console.log(text.noProjects);
    for (const project of projects) {
      console.log(`${terminalText(project.name)}  ${terminalText(project.path)}`);
      for (const dir of project.additionalPaths) {
        console.log(`  ${text.extraFolder}  ${terminalText(dir)}`);
      }
    }
    return;
  }

  const project = selectProject(projects, target, text);
  process.exitCode = await launchProject(cli, project, values.resume, session, env, text);
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(`codex-desktop-to-cli  ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { parseArguments };
