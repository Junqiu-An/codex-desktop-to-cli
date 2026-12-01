#!/usr/bin/env node
"use strict";

const { parseArgs } = require("node:util");
const { version } = require("../package.json");
const { en, zhCN } = require("../lib/messages.cjs");
const {
  readProjectCatalog,
  readDoctorSnapshot,
  diagnoseProjects,
  bindThreadToProject,
  selectProject,
  resolveLaunchFolders,
  terminalText,
} = require("../lib/projects.cjs");
const { findWindowsPrograms, desktopEnvironment, launchProject } = require("../lib/windows.cjs");

function parseArguments(args) {
  const separator = args.indexOf("--");
  const ownArgs = separator === -1 ? args : args.slice(0, separator);
  const extraArgs = separator === -1 ? [] : args.slice(separator + 1);
  const { values, positionals } = parseArgs({
    args: ownArgs,
    allowPositionals: true,
    options: {
      help: { type: "boolean", short: "h" },
      version: { type: "boolean", short: "V" },
      project: { type: "string" },
      json: { type: "boolean" },
      doctor: { type: "boolean" },
      resume: { type: "boolean", short: "r" },
      continue: { type: "boolean", short: "c" },
      exec: { type: "boolean" },
      print: { type: "string", short: "p" },
      dir: { type: "string" },
      "prefer-named-dir": { type: "boolean" },
      "bind-project": { type: "boolean" },
      "bind-thread": { type: "string" },
      lang: { type: "string", default: "en" },
    },
  });
  if (values.lang !== "en" && values.lang !== "zh-CN") throw new Error(en.languageError);
  const text = values.lang === "zh-CN" ? zhCN : en;
  if (values.help || values.version) {
    return { values, mode: "interactive", target: undefined, targetArg: undefined, extraArgs: [], text };
  }
  const hasProjectFlag = values.project !== undefined;
  const target = hasProjectFlag ? values.project : positionals[0];
  const restPositionals = hasProjectFlag ? positionals : positionals.slice(1);
  const hasPrint = values.print !== undefined;
  const targetArg = hasPrint ? values.print : restPositionals[0];
  const bindThread = values["bind-thread"];
  const hasBindThread = bindThread !== undefined;
  const jsonOnly = Boolean(values.json && !values.doctor);
  const isExecMode = Boolean(values.exec || hasPrint);
  const modeCount = [
    jsonOnly,
    values.doctor,
    values.resume,
    values.continue,
    values.exec,
    hasPrint,
    hasBindThread,
  ].filter(Boolean).length;
  const hasFolderOption = values.dir !== undefined || values["prefer-named-dir"];
  const allowsRestPositional = Boolean(values.resume || values.exec);

  if (modeCount > 1 ||
      (hasProjectFlag && !values.project) ||
      (hasPrint && !values.print) ||
      (values.dir !== undefined && (!values.dir || values["prefer-named-dir"])) ||
      (values.doctor && (hasFolderOption || values["bind-project"] || extraArgs.length > 0)) ||
      (hasBindThread && (!bindThread || !target || hasFolderOption || values["bind-project"] || extraArgs.length > 0)) ||
      (jsonOnly && (target !== undefined || hasFolderOption || values["bind-project"] || extraArgs.length > 0)) ||
      ((values.resume || values.continue || isExecMode) && !target) ||
      (hasFolderOption && !target) ||
      (extraArgs.length > 0 && !target) ||
      (restPositionals.length > (allowsRestPositional ? 1 : 0)) ||
      (restPositionals.length > 0 && extraArgs.length > 0) ||
      positionals.some((item) => !item)) {
    throw new Error(text.argumentError);
  }
  if (values["bind-project"]) {
    if (!isExecMode || !extraArgs.includes("--json") || extraArgs.includes("--ephemeral")) {
      throw new Error(text.bindProjectRequirement);
    }
  }
  const mode = values.doctor
    ? "doctor"
    : values.resume
      ? "resume"
      : values.continue
        ? "continue"
        : isExecMode
          ? "exec"
          : hasBindThread
            ? "bind-thread"
            : "interactive";
  return { values, mode, target, targetArg, extraArgs, text };
}

function formatDoctorReport(report, text) {
  const lines = [text.doctorSummary(report.checkedProjects, report.activeThreadsScanned)];
  if (report.projects.length === 0) {
    lines.push(text.noProjects);
  }
  for (const project of report.projects) {
    lines.push("");
    const status = project.warnings.length === 0 ? text.doctorOk : text.doctorWarn(project.warnings.length);
    lines.push(`${terminalText(project.name)}  [${status}]`);
    lines.push(`  ${text.doctorPrimary}: ${terminalText(project.path)}  (${text.doctorPhoneGroup}: ${terminalText(project.primaryPhoneGroup)})`);
    for (const dir of project.additionalPaths) {
      lines.push(`  ${text.extraFolder}: ${terminalText(dir)}`);
    }
    if (project.cwdGroups.length === 0) {
      lines.push(`  ${text.doctorNoActiveThreads}`);
    } else {
      lines.push(`  ${text.doctorActiveThreads(project.activeThreads, project.phoneGroups.length)}`);
      for (const group of project.cwdGroups) {
        lines.push(`    - ${terminalText(group.phoneGroup)} (${group.count})  ${terminalText(group.path)}`);
        if (group.pathVariants.length > 1) {
          lines.push(`      ! ${text.doctorCaseVariants(group.pathVariants.map(terminalText).join(" | "))}`);
        }
      }
    }
    for (const folder of project.missingFolders) {
      lines.push(`  ! ${text.doctorMissingFolder(terminalText(folder))}`);
    }
    if (project.warnings.includes("primary_name_mismatch")) {
      lines.push(`  ! ${text.doctorNameMismatch(terminalText(project.primaryPhoneGroup), terminalText(project.name))}`);
      if (project.preferredNamedDir) {
        lines.push(`    -> ${text.doctorPreferNamedHint(terminalText(project.name), terminalText(project.preferredNamedDir))}`);
      }
    }
    if (project.warnings.includes("android_split_groups")) {
      lines.push(`  ! ${text.doctorAndroidSplit(project.phoneGroups.map(terminalText).join(", "))}`);
    } else if (project.warnings.includes("multi_folder_split_risk")) {
      lines.push(`  ! ${text.doctorMultiFolderHint(terminalText(project.name))}`);
    }
  }
  if (report.unattachedCwds.length > 0) {
    lines.push("");
    lines.push(text.doctorUnattachedHeader(report.unattachedCwds.length));
    for (const item of report.unattachedCwds.slice(0, 15)) {
      lines.push(`  - ${terminalText(item.phoneGroup)} (${item.count})  ${terminalText(item.path)}`);
    }
    if (report.unattachedCwds.length > 15) {
      lines.push(`  ${text.doctorMoreUnattached(report.unattachedCwds.length - 15)}`);
    }
  }
  return lines.join("\n");
}

async function main(args) {
  const { values, mode, target, targetArg, extraArgs, text } = parseArguments(args);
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
  if (mode === "doctor") {
    const { projects, threads } = await readDoctorSnapshot(desktop, desktopHome, env, text);
    const targetProjects = target ? [selectProject(projects, target, text)] : projects;
    const report = diagnoseProjects(projects, threads, {
      targetProjects,
      desktopHome,
      includeUnattached: !target,
    });
    if (values.json) {
      console.log(JSON.stringify(report, null, 2));
      return;
    }
    console.log(formatDoctorReport(report, text));
    return;
  }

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

  const matched = selectProject(projects, target, text);
  if (mode === "bind-thread") {
    await bindThreadToProject(desktop, matched.id, values["bind-thread"], env, text);
    console.log(text.bindSuccess(terminalText(values["bind-thread"]), terminalText(matched.name)));
    return;
  }

  const project = resolveLaunchFolders(matched, {
    dir: values.dir,
    preferNamedDir: values["prefer-named-dir"],
  }, text);
  const { exitCode, threadId } = await launchProject(cli, project, {
    mode,
    targetArg,
    extraArgs,
    captureThreadId: Boolean(values["bind-project"]),
  }, env, text);

  if (values["bind-project"]) {
    if (threadId) {
      try {
        await bindThreadToProject(desktop, matched.id, threadId, env, text);
      } catch (error) {
        console.error(`codex-desktop-to-cli  ${error.message}`);
        process.exitCode = exitCode || 1;
        return;
      }
    } else if (exitCode === 0) {
      console.error(`codex-desktop-to-cli  ${text.bindMissingThread}`);
      process.exitCode = 1;
      return;
    }
  }
  process.exitCode = exitCode;
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(`codex-desktop-to-cli  ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { parseArguments, formatDoctorReport };
