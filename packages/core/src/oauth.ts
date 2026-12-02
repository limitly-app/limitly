/**
 * Claude OAuth PKCE flow — same flow the `claude` CLI uses for `/login`.
 *
 * Authorize:  https://claude.com/cai/oauth/authorize
 * Token:      https://platform.claude.com/v1/oauth/token
 *
 * Refresh tokens are single-use (they rotate on every refresh). Callers MUST
 * persist the rotated refresh_token returned by `refreshTokens` atomically —
 * see db.ts, which wraps the swap in a SQLite transaction.
 */
import { createHash, randomBytes } from "node:crypto";
import type { FetchLike, OAuthTokens, PkcePair } from "./types";

export const DEFAULT_CLIENT_ID = "9d1c250a-e61b-44d9-88ed-5944d1962f5e";
export const DEFAULT_REDIRECT_URI = "https://platform.claude.com/oauth/code/callback";
export const DEFAULT_SCOPES = [
  "org:create_api_key",
  "user:profile",
  "user:inference",
  "user:sessions:claude_code",
  "user:mcp_servers",
  "user:file_upload",
  "user:plugins",
].join(" ");

export const AUTHORIZE_URL = "https://claude.com/cai/oauth/authorize";
export const TOKEN_URL = "https://platform.claude.com/v1/oauth/token";

function b64url(buf: Buffer): string {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** RFC 7636 PKCE pair (43-char verifier, S256 challenge). */
export function generatePkce(): PkcePair {
  const code_verifier = b64url(randomBytes(32));
  const code_challenge = b64url(createHash("sha256").update(code_verifier).digest());
  return { code_verifier, code_challenge };
}

export function buildAuthorizeUrl(opts: {
  code_challenge: string;
  redirect_uri?: string;
  state?: string;
  client_id?: string;
  scope?: string;
}): string {
  const params = new URLSearchParams({
    code: "true",
    client_id: opts.client_id ?? DEFAULT_CLIENT_ID,
    response_type: "code",
    redirect_uri: opts.redirect_uri ?? DEFAULT_REDIRECT_URI,
    scope: opts.scope ?? DEFAULT_SCOPES,
    code_challenge_method: "S256",
    code_challenge: opts.code_challenge,
  });
  if (opts.state) params.set("state", opts.state);
  return `${AUTHORIZE_URL}?${params.toString()}`;
}

/** Exchange an authorization code + verifier for tokens. */
export async function exchangeCode(opts: {
  code: string;
  code_verifier: string;
  /** The state sent in the authorize URL. Claude's token endpoint requires it. */
  state?: string;
  redirect_uri?: string;
  client_id?: string;
  fetchImpl?: FetchLike;
}): Promise<OAuthTokens> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const res = await fetchImpl(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json", "user-agent": "claude-cli/2.1.322 (external, cli)" },
    body: JSON.stringify({
      grant_type: "authorization_code",
      client_id: opts.client_id ?? DEFAULT_CLIENT_ID,
      code: opts.code,
      code_verifier: opts.code_verifier,
      redirect_uri: opts.redirect_uri ?? DEFAULT_REDIRECT_URI,
      state: opts.state,
    }),
  });
  if (!res.ok) throw new Error(`token exchange failed: ${res.status} ${await res.text()}`);
  const json = (await res.json()) as OAuthTokens;
  if (!json.access_token || !json.refresh_token) throw new Error("token response missing tokens");
  return json;
}

/** Refresh using a refresh token. Returns the NEW (rotated) token pair. */
export async function refreshTokens(opts: {
  refresh_token: string;
  client_id?: string;
  fetchImpl?: FetchLike;
}): Promise<OAuthTokens> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const res = await fetchImpl(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json", "user-agent": "claude-cli/2.1.322 (external, cli)" },
    body: JSON.stringify({
      grant_type: "refresh_token",
      client_id: opts.client_id ?? DEFAULT_CLIENT_ID,
      refresh_token: opts.refresh_token,
    }),
  });
  if (!res.ok) throw new Error(`token refresh failed: ${res.status} ${await res.text()}`);
  const json = (await res.json()) as OAuthTokens;
  if (!json.access_token || !json.refresh_token) throw new Error("refresh response missing tokens");
  return json;
}
