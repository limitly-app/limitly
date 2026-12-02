#!/usr/bin/env node
/**
 * claude-usage — CLI for the Claude usage tracker.
 *
 * Commands:
 *   statusline   Print one line: "5h 62% · resets 14:32 · wk 41%"
 *               (meant for Claude Code's statusLine setting).
 *   login       Run the OAuth PKCE flow locally and cache tokens in
 *               ~/.claude-usage.json for direct API access.
 *   me          Print the full current snapshot as JSON.
 *
 * Auth, in order: CLAUDE_USAGE_KEY + CLAUDE_USAGE_SERVER (the web app),
 * or a local login cache (~/.claude-usage.json).
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import http from "node:http";
import {
  buildAuthorizeUrl,
  exchangeCode,
  generatePkce,
  fetchUsage,
  parseUsage,
  statusline,
} from "@claude-usage/core";
import type { RawUsage } from "@claude-usage/core";

const CONFIG_PATH = path.join(os.homedir(), ".claude-usage.json");

interface LocalCache {
  access_token: string;
  refresh_token: string;
}

function loadCache(): LocalCache | null {
  if (!existsSync(CONFIG_PATH)) return null;
  try {
    return JSON.parse(readFileSync(CONFIG_PATH, "utf8")) as LocalCache;
  } catch {
    return null;
  }
}

/** Print one line from the web app's /api/statusline endpoint. */
async function cmdStatuslineServer(): Promise<boolean> {
  const server = process.env.CLAUDE_USAGE_SERVER;
  const key = process.env.CLAUDE_USAGE_KEY;
  if (!server || !key) return false;
  const res = await fetch(`${server.replace(/\/$/, "")}/api/statusline?key=${encodeURIComponent(key)}`);
  if (!res.ok) {
    console.error(`claude-usage: server responded ${res.status}`);
    process.exit(1);
  }
  process.stdout.write(await res.text());
  return true;
}

/** Print one line using the locally cached token (direct API). */
async function cmdStatuslineLocal(): Promise<void> {
  const cache = loadCache();
  if (!cache) {
    console.error("claude-usage: no local login and no CLAUDE_USAGE_SERVER/KEY set. Run `claude-usage login`.");
    process.exit(1);
  }
  const raw: RawUsage = await fetchUsage({ access_token: cache.access_token });
  const snapshot = parseUsage(raw);
  console.log(statusline(snapshot));
}

async function cmdLogin(): Promise<void> {
  // Local loopback OAuth: claude.com shows the code; we run a tiny server on
  // localhost:5331 and ask the user to paste the redirect (or auto-open).
  const port = 5331;
  const redirectUri = `http://localhost:${port}/callback`;
  const pkce = generatePkce();
  const state = Math.random().toString(36).slice(2);
  const url = buildAuthorizeUrl({
    code_challenge: pkce.code_challenge,
    state,
    redirect_uri: redirectUri,
  });
  console.error(`Open this URL in your browser to connect Claude:\n\n${url}\n`);
  console.error(`Waiting for callback on ${redirectUri} …`);

  const tokens = await new Promise<{ code: string } & Record<string, string>>((resolve, reject) => {
    const srv = http.createServer((req, res) => {
      const u = new URL(req.url ?? "/", `http://localhost:${port}`);
      const code = u.searchParams.get("code");
      const st = u.searchParams.get("state");
      if (u.pathname === "/callback" && code && st === state) {
        res.end("Connected! You can close this tab.");
        srv.close();
        resolve(Object.fromEntries(u.searchParams) as { code: string } & Record<string, string>);
      } else {
        res.end("waiting…");
      }
    });
    srv.listen(port);
    srv.on("error", reject);
    setTimeout(() => {
      srv.close();
      reject(new Error("timed out after 5 minutes"));
    }, 5 * 60_000).unref();
  });

  const exchanged = await exchangeCode({
    code: tokens.code,
    code_verifier: pkce.code_verifier,
    redirect_uri: redirectUri,
  });
  mkdirSync(path.dirname(CONFIG_PATH), { recursive: true });
  writeFileSync(
    CONFIG_PATH,
    JSON.stringify({ access_token: exchanged.access_token, refresh_token: exchanged.refresh_token }, null, 2),
    { mode: 0o600 }
  );
  console.error(`Tokens cached in ${CONFIG_PATH}`);
}

async function cmdMe(): Promise<void> {
  const cache = loadCache();
  if (!cache) {
    console.error("claude-usage: run `claude-usage login` first.");
    process.exit(1);
  }
  const raw = await fetchUsage({ access_token: cache.access_token });
  console.log(JSON.stringify(parseUsage(raw), null, 2));
}

async function main(): Promise<void> {
  const cmd = process.argv[2] ?? "statusline";
  switch (cmd) {
    case "statusline": {
      if (await cmdStatuslineServer()) return;
      await cmdStatuslineLocal();
      return;
    }
    case "login":
      return cmdLogin();
    case "me":
      return cmdMe();
    default:
      console.error(`usage: claude-usage [statusline|login|me]`);
      process.exit(cmd === "help" ? 0 : 1);
  }
}

void main().catch((err) => {
  console.error(`claude-usage: ${String(err)}`);
  process.exit(1);
});
