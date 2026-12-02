import { spawn } from "node:child_process";

const workspaces = ["server", "web"];
const npmCli = process.env.npm_execpath;

if (!npmCli) {
  console.error("Could not locate npm's CLI. Start both workspaces with: npm run dev");
  process.exit(1);
}

const children = new Map();
let stopping = false;
let exitCode = 0;
let remaining = workspaces.length;

function writePrefixed(workspace, stream, chunk) {
  const lines = chunk.toString().split(/(?<=\n)/);
  for (const line of lines) {
    if (line.length > 0) stream.write(`[${workspace}] ${line}`);
  }
}

function stopChildren(signal = "SIGTERM", except = null) {
  if (stopping) return;
  stopping = true;
  for (const [workspace, child] of children) {
    if (workspace !== except && child.exitCode === null && child.signalCode === null) {
      child.kill(signal);
    }
  }
}

function finishOne() {
  remaining -= 1;
  if (remaining === 0) process.exitCode = exitCode;
}

for (const workspace of workspaces) {
  const child = spawn(
    process.execPath,
    [npmCli, "run", "dev", "--workspace", workspace],
    {
      cwd: process.cwd(),
      env: process.env,
      stdio: ["inherit", "pipe", "pipe"],
    },
  );

  children.set(workspace, child);
  child.stdout.on("data", (chunk) => writePrefixed(workspace, process.stdout, chunk));
  child.stderr.on("data", (chunk) => writePrefixed(workspace, process.stderr, chunk));

  child.on("error", (error) => {
    console.error(`[${workspace}] Failed to start: ${error.message}`);
    exitCode = 1;
    stopChildren("SIGTERM", workspace);
  });

  child.on("close", (code, signal) => {
    if (!stopping) {
      if (code !== 0) exitCode = code ?? 1;
      console.error(
        `[${workspace}] exited (${signal ? `signal ${signal}` : `code ${code}`}); stopping the other workspace.`,
      );
      stopChildren("SIGTERM", workspace);
    }
    finishOne();
  });
}

for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(signal, () => {
    if (!stopping) {
      exitCode = signal === "SIGINT" ? 130 : signal === "SIGTERM" ? 143 : 129;
      console.error(`[dev] Received ${signal}; stopping both workspaces...`);
      stopChildren(signal);
    }
  });
}

console.log("[dev] Starting server and web workspaces. Press Ctrl+C to stop both.");
