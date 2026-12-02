/**
 * SQLite storage (better-sqlite3). Refresh tokens are single-use and rotate,
 * so token swaps go through a transaction: both tokens are replaced atomically.
 */
import Database from "better-sqlite3";
import { randomBytes } from "node:crypto";
import { refreshTokens } from "./oauth";
import type { OAuthTokens, RawUsage, UsageSnapshot } from "./types";
import { parseUsage } from "./usage";

export interface Account {
  id: string;
  org_id: string | null;
  display_name: string | null;
  access_token: string;
  refresh_token: string;
  access_token_expires_at: string | null;
  api_key: string;
  window_schedule_hour: number | null; // local hour (0-23) to fire the window-start ping
  window_fired_for: string | null; // date the ping last fired for
  created_at: string;
}

export interface SnapshotRow {
  account_id: string;
  fetched_at: string;
  data: string; // JSON UsageSnapshot
}

export interface NotificationRow {
  id: number;
  account_id: string;
  kind: string;
  message: string;
  created_at: string;
}

export class Store {
  private db: Database.Database;

  constructor(path: string) {
    this.db = new Database(path);
    this.db.pragma("journal_mode = WAL");
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS accounts (
        id TEXT PRIMARY KEY,
        org_id TEXT,
        display_name TEXT,
        access_token TEXT NOT NULL,
        refresh_token TEXT NOT NULL,
        access_token_expires_at TEXT,
        api_key TEXT NOT NULL UNIQUE,
        window_schedule_hour INTEGER,
        window_fired_for TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS usage_snapshots (
        account_id TEXT NOT NULL REFERENCES accounts(id),
        fetched_at TEXT NOT NULL,
        data TEXT NOT NULL,
        PRIMARY KEY (account_id, fetched_at)
      );
      CREATE TABLE IF NOT EXISTS notifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        account_id TEXT NOT NULL REFERENCES accounts(id),
        kind TEXT NOT NULL,
        message TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `);
  }

  close(): void {
    this.db.close();
  }

  createAccount(tokens: OAuthTokens, displayName: string | null, orgId: string | null): Account {
    const id = randomBytes(8).toString("hex");
    const apiKey = randomBytes(24).toString("hex");
    const expiresAt =
      typeof tokens.expires_in === "number"
        ? new Date(Date.now() + tokens.expires_in * 1000).toISOString()
        : null;
    this.db
      .prepare(
        `INSERT INTO accounts (id, org_id, display_name, access_token, refresh_token, access_token_expires_at, api_key)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, orgId, displayName, tokens.access_token, tokens.refresh_token, expiresAt, apiKey);
    return this.getAccount(id)!;
  }

  getAccount(id: string): Account | null {
    return (this.db.prepare("SELECT * FROM accounts WHERE id = ?").get(id) as Account) ?? null;
  }

  getAccountByKey(apiKey: string): Account | null {
    return (this.db.prepare("SELECT * FROM accounts WHERE api_key = ?").get(apiKey) as Account) ?? null;
  }

  listAccounts(): Account[] {
    return this.db.prepare("SELECT * FROM accounts ORDER BY created_at").all() as Account[];
  }

  /** Atomically swap in a rotated token pair (never lose the new refresh_token). */
  private swapTokens(id: string, tokens: OAuthTokens): void {
    const txn = this.db.transaction((accountId: string, t: OAuthTokens) => {
      const expiresAt =
        typeof t.expires_in === "number"
          ? new Date(Date.now() + t.expires_in * 1000).toISOString()
          : null;
      this.db
        .prepare(
          `UPDATE accounts SET access_token = ?, refresh_token = ?, access_token_expires_at = ? WHERE id = ?`
        )
        .run(t.access_token, t.refresh_token, expiresAt, accountId);
    });
    txn(id, tokens);
  }

  /**
   * Return a valid access token for the account, refreshing (and persisting
   * the rotated refresh token atomically) when expired or close to expiry.
   */
  async getValidAccessToken(account: Account, fetchImpl?: typeof fetch): Promise<string> {
    const expired =
      account.access_token_expires_at !== null &&
      new Date(account.access_token_expires_at).getTime() - Date.now() < 60_000;
    if (!expired) return account.access_token;
    return this.forceRefreshToken(account, fetchImpl);
  }

  /**
   * Unconditionally refresh (the API rejected our stored access token — e.g. a
   * 401 on a token the expiry clock still considers valid). Persists the
   * rotated pair atomically and returns the new access token.
   */
  async forceRefreshToken(account: Account, fetchImpl?: typeof fetch): Promise<string> {
    const tokens = await refreshTokens({ refresh_token: account.refresh_token, fetchImpl });
    this.swapTokens(account.id, tokens);
    return tokens.access_token;
  }

  saveSnapshot(accountId: string, snapshot: UsageSnapshot): void {
    this.db
      .prepare("INSERT OR REPLACE INTO usage_snapshots (account_id, fetched_at, data) VALUES (?, ?, ?)")
      .run(accountId, snapshot.fetchedAt, JSON.stringify(snapshot));
  }

  latestSnapshot(accountId: string): UsageSnapshot | null {
    const row = this.db
      .prepare("SELECT data FROM usage_snapshots WHERE account_id = ? ORDER BY fetched_at DESC LIMIT 1")
      .get(accountId) as { data: string } | undefined;
    return row ? (JSON.parse(row.data) as UsageSnapshot) : null;
  }

  saveRaw(accountId: string, raw: RawUsage, now: Date = new Date()): UsageSnapshot {
    const snapshot = parseUsage(raw, now);
    this.saveSnapshot(accountId, snapshot);
    return snapshot;
  }

  addNotification(accountId: string, kind: string, message: string): void {
    this.db
      .prepare("INSERT INTO notifications (account_id, kind, message) VALUES (?, ?, ?)")
      .run(accountId, kind, message);
  }

  notificationsSince(accountId: string, sinceIso: string): NotificationRow[] {
    return this.db
      .prepare(
        "SELECT * FROM notifications WHERE account_id = ? AND created_at > ? ORDER BY created_at DESC LIMIT 50"
      )
      .all(accountId, sinceIso) as NotificationRow[];
  }

  setWindowSchedule(accountId: string, hour: number | null): void {
    this.db
      .prepare("UPDATE accounts SET window_schedule_hour = ?, window_fired_for = NULL WHERE id = ?")
      .run(hour, accountId);
  }

  /** Account whose window ping should fire at `now` (checked once per minute). */
  dueWindowPing(now: Date): Account | null {
    const hour = now.getHours();
    const today = now.toISOString().slice(0, 10);
    const acct = this.db
      .prepare(
        "SELECT * FROM accounts WHERE window_schedule_hour = ? AND (window_fired_for IS NULL OR window_fired_for != ?)"
      )
      .get(hour, today) as Account | undefined;
    return acct ?? null;
  }

  markWindowFired(accountId: string, date: string): void {
    this.db.prepare("UPDATE accounts SET window_fired_for = ? WHERE id = ?").run(date, accountId);
  }
}
