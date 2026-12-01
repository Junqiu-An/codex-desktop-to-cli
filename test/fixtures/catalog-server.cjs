"use strict";

const { readFileSync, writeFileSync } = require("node:fs");
const { createInterface } = require("node:readline");

const snapshotPath = process.argv[2];
const bindingsPath = process.argv[3];
const threadsPath = process.argv[4];
const pages = JSON.parse(readFileSync(snapshotPath, "utf8"));
const threadPages = threadsPath ? JSON.parse(readFileSync(threadsPath, "utf8")) : [[]];
const lines = createInterface({ input: process.stdin });
lines.on("line", (line) => {
  const { id, method, params } = JSON.parse(line);
  if (method === "initialized") return;

  if (method === "initialize" && params.capabilities.experimentalApi === true) {
    console.log(JSON.stringify({ id, result: {} }));
    return;
  }
  if (method === "project/list") {
    const index = params.cursor === null ? 0 : Number(params.cursor);
    const nextCursor = index + 1 < pages.length ? String(index + 1) : null;
    console.log(JSON.stringify({ id, result: { data: pages[index], nextCursor } }));
    return;
  }
  if (method === "thread/list") {
    const index = params.cursor === null ? 0 : Number(params.cursor);
    const nextCursor = index + 1 < threadPages.length ? String(index + 1) : null;
    console.log(JSON.stringify({ id, result: { data: threadPages[index], nextCursor } }));
    return;
  }
  if (method === "thread/metadata/update") {
    if (!params?.threadId || !params?.projectId) {
      console.log(JSON.stringify({ id, error: { code: -32602, message: "Missing threadId or projectId" } }));
      return;
    }
    if (bindingsPath) {
      writeFileSync(bindingsPath, JSON.stringify({ threadId: params.threadId, projectId: params.projectId }));
    }
    console.log(JSON.stringify({ id, result: { thread: { id: params.threadId, projectId: params.projectId } } }));
    return;
  }
  console.log(JSON.stringify({ id, error: { code: -32601, message: "Unexpected test method" } }));
});
