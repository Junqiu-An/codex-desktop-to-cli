"use strict";

const { readFileSync } = require("node:fs");
const { createInterface } = require("node:readline");

const pages = JSON.parse(readFileSync(process.argv[2], "utf8"));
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
  console.log(JSON.stringify({ id, error: { code: -32601, message: "Unexpected test method" } }));
});
