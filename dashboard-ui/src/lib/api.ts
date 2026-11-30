/** Rows are [key, requests, unique visitors]. */
export type TopRow = [string | number | null, number, number];

export type RecentRow = [
  ts: number,
  status: number,
  durationMs: number,
  username: string | null,
  width: number,
  height: number,
  sizeGiven: number,
  client: string | null,
  platform: string | null,
  osVersion: string | null,
  country: string | null,
  region: string | null,
  city: string | null,
  via: string,
  background: string,
  color: string,
  shape: string,
  error: string | null,
  errorDetail: string | null,
];

export type FailureRow = [
  ts: number,
  status: number,
  durationMs: number,
  username: string | null,
  error: string | null,
  errorDetail: string | null,
  client: string | null,
  platform: string | null,
  osVersion: string | null,
  country: string | null,
  region: string | null,
  city: string | null,
];

export type RangeKey = "24h" | "7d" | "30d" | "90d";

export interface Stats {
  range: RangeKey | "custom";
  /** First and last calendar day shown (YYYY-MM-DD, Brasília) when range is "custom". */
  from: string | null;
  to: string | null;
  /** Window shown, as UTC seconds: [since, until). */
  since: number;
  until: number;
  bucket: number;
  generated_at: number;
  tz_offset: number;
  totals: { requests: number; visitors: number; usernames: number; errors: number; avg_ms: number; p95_ms: number };
  /** [bucket start (UTC s), requests, visitors, errors] */
  series: [number, number, number, number][];
  countries: TopRow[];
  states: TopRow[];
  cities: TopRow[];
  devices: TopRow[];
  clients: TopRow[];
  os_versions: TopRow[];
  usernames: TopRow[];
  backgrounds: TopRow[];
  colors: TopRow[];
  shapes: TopRow[];
  languages: TopRow[];
  statuses: TopRow[];
  via: TopRow[];
  recent: RecentRow[];
  /** Why requests failed: [reason, requests, visitors] */
  error_reasons: TopRow[];
  /** Every failed request of the period (newest first, capped at 1000). */
  failures: FailureRow[];
  /** [local date YYYY-MM-DD, requests, successes, errors, visitors], whole retention window */
  daily: [string, number, number, number, number][];
  retention_days: number;
  today: string;
}

export class Unauthorized extends Error {}

const base = `${window.location.origin}/dashboard/api`;

export async function getSession(): Promise<boolean> {
  const res = await fetch(`${base}/session`, { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return Boolean((await res.json()).authenticated);
}

export async function login(user: string, password: string): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch(`${base}/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ user, password }),
  });
  const body = await res.json().catch(() => ({}));
  return { ok: res.ok, error: body.error };
}

export async function logout(): Promise<void> {
  await fetch(`${base}/logout`, { method: "POST" });
}

export async function getStats(range: RangeKey, days?: { from: string; to?: string } | null): Promise<Stats> {
  const query = days
    ? `from=${encodeURIComponent(days.from)}&to=${encodeURIComponent(days.to ?? days.from)}`
    : `range=${range}`;
  const res = await fetch(`${base}/stats?${query}`, { cache: "no-store" });
  if (res.status === 401) throw new Unauthorized();
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
