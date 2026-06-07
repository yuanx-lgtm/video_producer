import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import path from "node:path";

export function codexHomeForAgent(root, envPrefix) {
  return (
    process.env[`${envPrefix}_CODEX_HOME`] ??
    process.env.LLM_AGENT_CODEX_HOME ??
    process.env.CODEX_HOME ??
    path.join(process.env.HOME ?? "", ".codex")
  );
}

export function codexCommandForAgent(envPrefix) {
  return process.env[`${envPrefix}_COMMAND`] ?? process.env.LLM_AGENT_COMMAND ?? "codex";
}

export function codexModelForAgent(envPrefix) {
  return process.env[`${envPrefix}_MODEL`] ?? process.env.LLM_AGENT_MODEL ?? "";
}

export function buildCodexExecArgs({ root, sandbox = "workspace-write", model = "", outputLastMessagePath = null }) {
  const args = [
    "exec",
    "--ephemeral",
    "--skip-git-repo-check",
    "-C",
    root,
    "-s",
    sandbox
  ];

  if (outputLastMessagePath) {
    args.push("-o", outputLastMessagePath);
  }

  if (model) {
    args.push("-m", model);
  }

  args.push("-");
  return args;
}

export function exitCodeFromError(error, fallback = 1) {
  return Number.isInteger(error?.code) ? error.code : fallback;
}

export function errorTextFromError(error) {
  return error?.stderr || error?.message || String(error);
}

export async function runCodexExec({ root, envPrefix, args, input, timeoutMs }) {
  const codexHome = codexHomeForAgent(root, envPrefix);
  const command = codexCommandForAgent(envPrefix);
  await mkdir(codexHome, { recursive: true });

  return await new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: root,
      env: {
        ...process.env,
        CODEX_HOME: codexHome
      },
      stdio: ["pipe", "pipe", "pipe"]
    });
    const stdout = [];
    const stderr = [];
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      reject(Object.assign(new Error("Codex exec timed out"), {
        stdout: Buffer.concat(stdout).toString("utf8"),
        stderr: Buffer.concat(stderr).toString("utf8"),
        code: 124
      }));
    }, timeoutMs);

    child.stdout.on("data", (chunk) => stdout.push(chunk));
    child.stderr.on("data", (chunk) => stderr.push(chunk));
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(Object.assign(new Error(`Failed to start Codex command "${command}": ${error.message}`), {
        code: error.code,
        cause: error,
        stdout: Buffer.concat(stdout).toString("utf8"),
        stderr: Buffer.concat(stderr).toString("utf8")
      }));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      const result = {
        stdout: Buffer.concat(stdout).toString("utf8"),
        stderr: Buffer.concat(stderr).toString("utf8"),
        code
      };
      if (code === 0) {
        resolve(result);
      } else {
        reject(Object.assign(new Error(`Codex exec exited with code ${code}`), result));
      }
    });

    child.stdin.end(input);
  });
}
