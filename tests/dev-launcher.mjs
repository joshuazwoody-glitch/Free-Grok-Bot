import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const launcher = path.join(root, "scripts", "dev.mjs");
const tempDir = await mkdtemp(path.join(os.tmpdir(), "dev-launcher-test-"));
const fakeNpm = path.join(tempDir, "fake-npm.mjs");

try {
  await writeFile(
    fakeNpm,
    `const workspace = process.argv.at(-1);
console.log(workspace + " started");
if (workspace === "web") {
  setTimeout(() => process.exit(7), 250);
} else {
  process.on("SIGTERM", () => process.exit(0));
  setInterval(() => {}, 1000);
}
`,
  );

  const result = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [launcher], {
      cwd: root,
      env: { ...process.env, npm_execpath: fakeNpm },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", (chunk) => (stdout += chunk));
    child.stderr.setEncoding("utf8").on("data", (chunk) => (stderr += chunk));
    child.on("error", reject);
    child.on("close", (code, signal) => resolve({ code, signal, stdout, stderr }));
  });

  assert.equal(result.code, 7, `Expected web's exit code to propagate. stderr: ${result.stderr}`);
  assert.match(result.stdout, /\[server\] server started/);
  assert.match(result.stdout, /\[web\] web started/);
  assert.match(result.stderr, /stopping the other workspace/);
  console.log("PASS: both workspaces start concurrently, output is labeled, and a child exit stops its sibling.");
} finally {
  await rm(tempDir, { recursive: true, force: true });
}
