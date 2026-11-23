import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { get } from "node:http";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { LOCAL_ASSISTANT_ORIGIN, LOCAL_ASSISTANT_PAGE } from "../lib/local-protocol.ts";

const root = fileURLToPath(new URL("../", import.meta.url));

function isRunning() {
  return new Promise(resolve => {
    const request = get(LOCAL_ASSISTANT_ORIGIN + "/health", { timeout: 800 }, response => {
      if (response.statusCode !== 200) { response.resume(); resolve(false); return; }
      let body = "";
      response.setEncoding("utf8");
      response.on("data", chunk => {
        body += chunk;
        if (body.length > 1000) request.destroy();
      });
      response.on("end", () => {
        try { resolve(JSON.parse(body).app === "qinglan-local-assistant"); } catch { resolve(false); }
      });
      response.on("error", () => resolve(false));
    });
    request.on("timeout", () => request.destroy());
    request.on("error", () => resolve(false));
  });
}

function openBrowser() {
  console.log(`本机版：${LOCAL_ASSISTANT_PAGE}`);
  const browser = spawn("explorer.exe", [LOCAL_ASSISTANT_PAGE], { detached: true, stdio: "ignore", windowsHide: true });
  browser.once("error", () => console.error("无法自动打开浏览器，请将本机地址复制到 Edge 或 Chrome。"));
  browser.unref();
}

function npm(command) {
  return new Promise((resolve, reject) => {
    const child = spawn("cmd.exe", ["/d", "/c", command], { cwd: root, stdio: "inherit" });
    child.once("error", reject);
    child.once("exit", code => code === 0 ? resolve() : reject(new Error(`${command} 失败，请查看上方日志。`)));
  });
}

async function main() {
  if (await isRunning() && existsSync(join(root, "dist", "index.html"))) { openBrowser(); return 0; }
  const npmReady = ["jose", "typescript", "vite"].every(dependency => existsSync(join(root, "node_modules", dependency, "package.json")));
  if (!npmReady) await npm("npm.cmd ci");
  await npm("npm.cmd run build");
  if (await isRunning()) { openBrowser(); return 0; }
  const assistant = spawn(process.execPath, ["--use-system-ca", "--use-env-proxy", "--experimental-strip-types", "local-assistant/server.mjs"], { cwd: root, stdio: "inherit" });
  let exited = false;
  const stopped = new Promise(resolve => {
    assistant.once("error", error => { exited = true; console.error(error.message); resolve(1); });
    assistant.once("exit", code => { exited = true; resolve(code ?? 1); });
  });
  const deadline = Date.now() + 20000;
  while (!exited && Date.now() < deadline) {
    if (await isRunning()) { openBrowser(); return stopped; }
    await wait(250);
  }
  if (await isRunning()) { openBrowser(); return 0; }
  if (!exited) assistant.kill();
  throw new Error("本机助手没有就绪，请查看上方启动提示。");
}

try { process.exitCode = await main(); }
catch (error) { console.error(error.message); process.exitCode = 1; }
