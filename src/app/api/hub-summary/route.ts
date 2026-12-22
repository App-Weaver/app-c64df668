import { NextRequest, NextResponse } from "next/server";
import { getServerSession, getSessionUserIds } from "@/lib/auth/server";
import { getSql } from "@/lib/db";
import type { GameProgressReport } from "@/lib/hub-bridge";
import { ensureSchema } from "@/lib/schema";

/**
 * Standardized hub summary endpoint pulled by The Margin on launch, foreground,
 * sign-in, and game return so external browser play syncs into the native hub.
 */
export async function GET(req: NextRequest) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json(
      { synced: false, reason: "unauthorized", reports: [] as GameProgressReport[] },
      { status: 401 },
    );
  }

  const rawDays = Number(req.nextUrl.searchParams.get("days") ?? 14);
  const days = Number.isFinite(rawDays) ? Math.min(60, Math.max(1, Math.floor(rawDays))) : 14;

  const sql = getSql();
  if (!sql) {
    return NextResponse.json({
      synced: true,
      days,
      reports: [] as GameProgressReport[],
    });
  }

  try {
    await ensureSchema();
    const userIds = getSessionUserIds(session);
    const rows = await sql`
      SELECT
        puzzle_date,
        score,
        correct_count,
        duration_seconds,
        completed,
        created_at
      FROM game_runs
      WHERE user_id = ANY(${userIds})
        AND mode = 'daily'
        AND puzzle_date IS NOT NULL
        AND created_at >= NOW() - (${days} * INTERVAL '1 day')
      ORDER BY puzzle_date DESC, score DESC
    `;

    const byDate = new Map<string, GameProgressReport>();
    for (const row of rows as Array<{
      puzzle_date: string;
      score: number;
      correct_count: number;
      duration_seconds: number;
      completed: boolean;
      created_at: string | Date;
    }>) {
      if (!row.puzzle_date || byDate.has(row.puzzle_date)) continue;
      const correct = Number(row.correct_count) || 0;
      const score = Number(row.score) || 0;
      const solveSeconds = Number(row.duration_seconds) || 0;
      const completed = Boolean(row.completed);
      const medal =
        correct === 20 ? "gold" : correct >= 15 ? "silver" : completed ? "bronze" : undefined;

      byDate.set(row.puzzle_date, {
        date: row.puzzle_date,
        status: completed ? "solved" : "in-progress",
        summaryNote: `${correct}/20 · ${score.toLocaleString()} pts`,
        metrics: {
          score,
          solveSeconds,
          moves: correct,
          medal,
        },
        updatedAt: new Date(row.created_at).toISOString(),
      });
    }

    return NextResponse.json({
      synced: true,
      days,
      reports: Array.from(byDate.values()),
    });
  } catch (err) {
    console.error("hub-summary GET failed:", err);
    return NextResponse.json(
      { synced: false, reason: "error", reports: [] as GameProgressReport[] },
      { status: 500 },
    );
  }
}
