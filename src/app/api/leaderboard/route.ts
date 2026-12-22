import { NextRequest, NextResponse } from "next/server";
import { getServerSession, getSessionUserIds } from "@/lib/auth/server";
import { getSql } from "@/lib/db";
import { isValidLocalDateKey } from "@/lib/date-utils";
import {
  ensureSchema,
  getCustomDisplayName,
  sanitizeDisplayName,
  sanitizeGuestId,
} from "@/lib/schema";

export async function GET(request: NextRequest) {
  const sql = getSql();
  if (!sql) {
    return NextResponse.json({
      dbConfigured: false,
      entries: [],
      mode: request.nextUrl.searchParams.get("mode") === "classic" ? "classic" : "daily",
    });
  }

  try {
    await ensureSchema();
    const modeParam = request.nextUrl.searchParams.get("mode");
    const mode = modeParam === "classic" ? "classic" : "daily";
    const dateParam = request.nextUrl.searchParams.get("date") ?? "";

    if (mode === "daily") {
      if (!isValidLocalDateKey(dateParam)) {
        return NextResponse.json(
          { error: "Invalid or out-of-range local date key." },
          { status: 400 },
        );
      }

      const rows = await sql`
        SELECT
          player_key,
          display_name,
          score,
          correct_count,
          total_questions,
          best_streak,
          duration_seconds,
          completed,
          created_at
        FROM game_runs
        WHERE mode = 'daily'
          AND puzzle_date = ${dateParam}
        ORDER BY score DESC, correct_count DESC, duration_seconds ASC, created_at ASC
        LIMIT 30
      `;

      return NextResponse.json({
        dbConfigured: true,
        mode: "daily",
        date: dateParam,
        entries: rows,
      });
    }

    // All-time Classic leaderboard: best score per player_key
    const rows = await sql`
      SELECT DISTINCT ON (player_key)
        player_key,
        display_name,
        score,
        correct_count,
        total_questions,
        best_streak,
        duration_seconds,
        completed,
        created_at
      FROM game_runs
      ORDER BY player_key, score DESC, correct_count DESC, duration_seconds ASC, created_at ASC
    `;

    const sorted = [...rows]
      .sort((a, b) => {
        const scoreDiff = Number(b.score) - Number(a.score);
        if (scoreDiff !== 0) return scoreDiff;
        const correctDiff = Number(b.correct_count) - Number(a.correct_count);
        if (correctDiff !== 0) return correctDiff;
        return Number(a.duration_seconds) - Number(b.duration_seconds);
      })
      .slice(0, 30);

    return NextResponse.json({
      dbConfigured: true,
      mode: "classic",
      entries: sorted,
    });
  } catch (err) {
    console.error("Leaderboard GET failed:", err);
    return NextResponse.json(
      { error: "Could not load leaderboard right now." },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  const sql = getSql();
  if (!sql) {
    return NextResponse.json({
      dbConfigured: false,
      saved: false,
      message: "Database not configured; score saved locally.",
    });
  }

  try {
    await ensureSchema();
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) {
      return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
    }

    const mode = body.mode === "classic" ? "classic" : "daily";
    const puzzleDate = mode === "daily" && typeof body.puzzleDate === "string" ? body.puzzleDate.trim() : null;

    if (mode === "daily" && (!puzzleDate || !isValidLocalDateKey(puzzleDate))) {
      return NextResponse.json(
        { error: "Invalid local puzzle date." },
        { status: 400 },
      );
    }

    const score = Math.floor(Number(body.score));
    const correctCount = Math.floor(Number(body.correctCount));
    const bestStreak = Math.floor(Number(body.bestStreak ?? 0));
    const durationSeconds = Math.floor(Number(body.durationSeconds ?? 0));
    const completed = Boolean(body.completed);

    if (
      !Number.isFinite(score) ||
      score < 0 ||
      score > 100_000 ||
      !Number.isFinite(correctCount) ||
      correctCount < 0 ||
      correctCount > 20 ||
      !Number.isFinite(bestStreak) ||
      bestStreak < 0 ||
      bestStreak > 20 ||
      !Number.isFinite(durationSeconds) ||
      durationSeconds < 0 ||
      durationSeconds > 86_400
    ) {
      return NextResponse.json({ error: "Run metrics out of valid range." }, { status: 400 });
    }

    const session = await getServerSession();
    let playerKey: string;
    let userId: string | null = null;
    let guestId: string | null = null;
    let displayName: string;

    if (session) {
      const userIds = getSessionUserIds(session);
      userId = session.user.id;
      playerKey = `user:${userId}`;
      const providedName = sanitizeDisplayName(body.displayName);
      const storedName = await getCustomDisplayName(userIds);
      displayName =
        providedName ??
        storedName ??
        sanitizeDisplayName(session.user.name) ??
        "Player";

      // If user supplied a new display name during submit, persist it in player_profiles
      if (providedName && providedName !== storedName) {
        await sql`
          INSERT INTO player_profiles (user_id, display_name, updated_at)
          VALUES (${userId}, ${providedName}, NOW())
          ON CONFLICT (user_id)
          DO UPDATE SET display_name = EXCLUDED.display_name, updated_at = NOW()
        `;
        await sql`
          UPDATE game_runs
          SET display_name = ${providedName}
          WHERE user_id = ANY(${userIds})
        `;
      }
    } else {
      const validGuestId = sanitizeGuestId(body.guestId);
      const validName = sanitizeDisplayName(body.displayName);
      if (!validGuestId) {
        return NextResponse.json({ error: "Valid guest ID is required." }, { status: 400 });
      }
      if (!validName) {
        return NextResponse.json(
          { error: "Display name must be 1–24 characters." },
          { status: 400 },
        );
      }
      guestId = validGuestId;
      playerKey = `guest:${validGuestId}`;
      displayName = validName;

      // Sync updated guest display name to any prior runs for this guest
      await sql`
        UPDATE game_runs
        SET display_name = ${displayName}
        WHERE player_key = ${playerKey}
      `;
    }

    if (mode === "daily" && puzzleDate) {
      // Check for an existing daily entry for this player + date to avoid duplicates
      const existing = await sql`
        SELECT id, score, correct_count, duration_seconds
        FROM game_runs
        WHERE player_key = ${playerKey}
          AND mode = 'daily'
          AND puzzle_date = ${puzzleDate}
        ORDER BY score DESC
        LIMIT 1
      `;

      const prev = existing[0] as
        | { id: number; score: number; correct_count: number; duration_seconds: number }
        | undefined;

      if (prev) {
        const improved =
          score > Number(prev.score) ||
          (score === Number(prev.score) && durationSeconds < Number(prev.duration_seconds));

        if (improved) {
          await sql`
            UPDATE game_runs
            SET
              display_name = ${displayName},
              score = ${score},
              correct_count = ${correctCount},
              best_streak = ${bestStreak},
              duration_seconds = ${durationSeconds},
              completed = ${completed},
              created_at = NOW()
            WHERE id = ${prev.id}
          `;
        } else {
          await sql`
            UPDATE game_runs
            SET display_name = ${displayName}
            WHERE id = ${prev.id}
          `;
        }
        return NextResponse.json({
          dbConfigured: true,
          saved: true,
          updated: improved,
          playerKey,
          displayName,
        });
      }
    }

    await sql`
      INSERT INTO game_runs (
        player_key,
        user_id,
        guest_id,
        display_name,
        mode,
        puzzle_date,
        score,
        correct_count,
        total_questions,
        best_streak,
        duration_seconds,
        completed
      )
      VALUES (
        ${playerKey},
        ${userId},
        ${guestId},
        ${displayName},
        ${mode},
        ${puzzleDate},
        ${score},
        ${correctCount},
        20,
        ${bestStreak},
        ${durationSeconds},
        ${completed}
      )
    `;

    return NextResponse.json({
      dbConfigured: true,
      saved: true,
      playerKey,
      displayName,
    });
  } catch (err) {
    console.error("Leaderboard POST failed:", err);
    return NextResponse.json(
      { error: "Could not submit score right now." },
      { status: 500 },
    );
  }
}
