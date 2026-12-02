/**
 * Fire a minimal inference request (claude-haiku, max_tokens=1) to start the
 * 5-hour usage window at a chosen time — the "start my window at 9AM" feature.
 */
import type { FetchLike } from "./types";

export const MESSAGES_URL = "https://api.anthropic.com/v1/messages";

export async function startWindow(opts: {
  access_token: string;
  fetchImpl?: FetchLike;
}): Promise<void> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const res = await fetchImpl(MESSAGES_URL, {
    method: "POST",
    headers: {
      authorization: `Bearer ${opts.access_token}`,
      "content-type": "application/json",
      "anthropic-beta": "oauth-2025-04-20",
      "user-agent": "claude-cli/2.1.322 (external, cli)",
    },
    body: JSON.stringify({
      model: "claude-haiku-4-5",
      max_tokens: 1,
      messages: [{ role: "user", content: "hi" }],
    }),
  });
  if (!res.ok) throw new Error(`window-start ping failed: ${res.status} ${await res.text()}`);
}
