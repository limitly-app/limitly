import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildAuthorizeUrl,
  exchangeCode,
  generatePkce,
  refreshTokens,
  AUTHORIZE_URL,
  TOKEN_URL,
  DEFAULT_CLIENT_ID,
  DEFAULT_REDIRECT_URI,
} from "../src/oauth.js";
import type { FetchLike, OAuthTokens } from "../src/types.js";

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

test("generatePkce produces S256 pair per RFC 7636", () => {
  const pkce = generatePkce();
  assert.match(pkce.code_verifier, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(pkce.code_challenge.length, 43);
  assert.notEqual(pkce.code_verifier, pkce.code_challenge);
});

test("buildAuthorizeUrl includes required params", () => {
  const pkce = generatePkce();
  const url = new URL(buildAuthorizeUrl({ code_challenge: pkce.code_challenge, state: "xyz" }));
  assert.equal(url.origin + url.pathname, AUTHORIZE_URL);
  assert.equal(url.searchParams.get("client_id"), DEFAULT_CLIENT_ID);
  assert.equal(url.searchParams.get("response_type"), "code");
  assert.equal(url.searchParams.get("code"), "true");
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  assert.equal(url.searchParams.get("code_challenge"), pkce.code_challenge);
  assert.equal(url.searchParams.get("state"), "xyz");
  assert.ok(url.searchParams.get("scope")!.includes("user:inference"));
  // Claude's code flow only supports its official redirect.
  assert.equal(url.searchParams.get("redirect_uri"), "https://platform.claude.com/oauth/code/callback");
});

test("DEFAULT_REDIRECT_URI is Claude's official platform callback", () => {
  assert.equal(DEFAULT_REDIRECT_URI, "https://platform.claude.com/oauth/code/callback");
});

test("exchangeCode posts grant_type=authorization_code and returns tokens", async () => {
  const seen: Array<{ url: string; body: any }> = [];
  const fetchImpl: FetchLike = async (url, init) => {
    seen.push({ url, body: JSON.parse(String(init!.body)) });
    return jsonRes({ access_token: "at-1", refresh_token: "rt-1", expires_in: 3600 });
  };
  const tokens = await exchangeCode({ code: "abc", code_verifier: "v", state: "xyz", fetchImpl });
  assert.equal(tokens.access_token, "at-1");
  assert.equal(tokens.refresh_token, "rt-1");
  assert.equal(seen[0].url, TOKEN_URL);
  assert.equal(seen[0].body.grant_type, "authorization_code");
  assert.equal(seen[0].body.client_id, DEFAULT_CLIENT_ID);
  assert.equal(seen[0].body.code_verifier, "v");
  // Claude's token endpoint requires the state from the authorize URL.
  assert.equal(seen[0].body.state, "xyz");
  assert.equal(seen[0].body.redirect_uri, "https://platform.claude.com/oauth/code/callback");
  assert.equal(seen[0].body.redirect_uri, DEFAULT_REDIRECT_URI);
});

test("exchangeCode throws on error status", async () => {
  const fetchImpl: FetchLike = async () => jsonRes({ error: "invalid_grant" }, 400);
  await assert.rejects(exchangeCode({ code: "bad", code_verifier: "v", fetchImpl }), /400/);
});

test("refreshTokens rotates and returns the new pair", async () => {
  const seen: Array<{ body: any }> = [];
  const fetchImpl: FetchLike = async (_url, init) => {
    seen.push({ body: JSON.parse(String(init!.body)) });
    return jsonRes({ access_token: "at-2", refresh_token: "rt-2" });
  };
  const tokens = await refreshTokens({ refresh_token: "rt-1", fetchImpl });
  assert.equal(tokens.access_token, "at-2");
  assert.equal(tokens.refresh_token, "rt-2");
  assert.equal(seen[0].body.grant_type, "refresh_token");
  assert.equal(seen[0].body.refresh_token, "rt-1");
  assert.equal(seen[0].body.client_id, DEFAULT_CLIENT_ID);
});

test("token responses missing fields are rejected", async () => {
  const fetchImpl: FetchLike = async () => jsonRes({ access_token: "only-at" });
  await assert.rejects(refreshTokens({ refresh_token: "rt", fetchImpl }), /missing tokens/);
});

test("mock tokens satisfy OAuthTokens shape", () => {
  const t: OAuthTokens = { access_token: "a", refresh_token: "r" };
  assert.ok(typeof t.access_token === "string");
});
