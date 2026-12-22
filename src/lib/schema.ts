import { getSql } from "@/lib/db";

let schemaInitialized = false;

export function sanitizeDisplayName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length < 1 || cleaned.length > 24) return null;
  return cleaned;
}

export function sanitizeGuestId(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!/^[a-zA-Z0-9_-]{8,64}$/.test(trimmed)) return null;
  return trimmed;
}

export async function ensureSchema(): Promise<boolean> {
  const sql = getSql();
  if (!sql) return false;
  if (schemaInitialized) return true;

  await sql`
    CREATE TABLE IF NOT EXISTS player_profiles (
      user_id TEXT PRIMARY KEY,
      display_name TEXT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS game_runs (
      id BIGSERIAL PRIMARY KEY,
      player_key TEXT NOT NULL,
      user_id TEXT NULL,
      guest_id TEXT NULL,
      display_name TEXT NOT NULL,
      mode TEXT NOT NULL CHECK (mode IN ('daily', 'classic')),
      puzzle_date TEXT NULL,
      score INTEGER NOT NULL CHECK (score >= 0),
      correct_count INTEGER NOT NULL CHECK (correct_count >= 0 AND correct_count <= 20),
      total_questions INTEGER NOT NULL DEFAULT 20,
      best_streak INTEGER NOT NULL DEFAULT 0,
      duration_seconds INTEGER NOT NULL DEFAULT 0,
      completed BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
    CREATE INDEX IF NOT EXISTS idx_game_runs_daily
    ON game_runs (mode, puzzle_date, score DESC, duration_seconds ASC)
  `;

  await sql`
    CREATE INDEX IF NOT EXISTS idx_game_runs_player_daily
    ON game_runs (player_key, mode, puzzle_date)
  `;

  await sql`
    CREATE INDEX IF NOT EXISTS idx_game_runs_user
    ON game_runs (user_id, created_at DESC)
  `;

  schemaInitialized = true;
  return true;
}

export async function getCustomDisplayName(userIds: string[]): Promise<string | null> {
  if (userIds.length === 0) return null;
  const sql = getSql();
  if (!sql) return null;
  await ensureSchema();

  const rows = await sql`
    SELECT display_name
    FROM player_profiles
    WHERE user_id = ANY(${userIds})
    ORDER BY updated_at DESC
    LIMIT 1
  `;

  const row = rows[0] as { display_name?: string } | undefined;
  return row?.display_name ?? null;
}
