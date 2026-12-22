import { NextRequest, NextResponse } from "next/server";
import {
  getServerSession,
  getSessionUserIds,
  isNeonAuthConfigured,
} from "@/lib/auth/server";
import { getSql } from "@/lib/db";
import {
  ensureSchema,
  getCustomDisplayName,
  sanitizeDisplayName,
  sanitizeGuestId,
} from "@/lib/schema";

export async function GET() {
  const authConfigured = isNeonAuthConfigured();
  const session = await getServerSession();
  const dbConfigured = Boolean(getSql());

  if (!session) {
    return NextResponse.json({
      authenticated: false,
      authConfigured,
      dbConfigured,
      user: null,
    });
  }

  const userIds = getSessionUserIds(session);
  let customName: string | null = null;
  if (dbConfigured) {
    try {
      customName = await getCustomDisplayName(userIds);
    } catch {
      customName = null;
    }
  }

  return NextResponse.json({
    authenticated: true,
    authConfigured,
    dbConfigured,
    user: {
      id: session.user.id,
      email: session.user.email,
      accountName: session.user.name,
      displayName: customName ?? session.user.name ?? "Player",
    },
  });
}

export async function PATCH(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const displayName = sanitizeDisplayName(body?.displayName);
  if (!displayName) {
    return NextResponse.json(
      { error: "Display name must be 1–24 characters with no control characters." },
      { status: 400 },
    );
  }

  const sql = getSql();
  const session = await getServerSession();

  if (session) {
    if (!sql) {
      return NextResponse.json({
        saved: true,
        dbConfigured: false,
        displayName,
      });
    }
    try {
      await ensureSchema();
      const userIds = getSessionUserIds(session);
      await sql`
        INSERT INTO player_profiles (user_id, display_name, updated_at)
        VALUES (${session.user.id}, ${displayName}, NOW())
        ON CONFLICT (user_id)
        DO UPDATE SET display_name = EXCLUDED.display_name, updated_at = NOW()
      `;

      // Reflect updated display name across all leaderboard entries for this user's linked IDs
      await sql`
        UPDATE game_runs
        SET display_name = ${displayName}
        WHERE user_id = ANY(${userIds})
      `;

      return NextResponse.json({
        saved: true,
        dbConfigured: true,
        displayName,
      });
    } catch (err) {
      console.error("Profile PATCH failed:", err);
      return NextResponse.json(
        { error: "Could not save display name." },
        { status: 500 },
      );
    }
  }

  // Guest display name update on existing leaderboard rows
  const guestId = sanitizeGuestId(body?.guestId);
  if (!guestId) {
    return NextResponse.json({ error: "Sign in or provide a valid guest ID." }, { status: 400 });
  }

  if (sql) {
    try {
      await ensureSchema();
      const playerKey = `guest:${guestId}`;
      await sql`
        UPDATE game_runs
        SET display_name = ${displayName}
        WHERE player_key = ${playerKey}
      `;
    } catch (err) {
      console.error("Guest name PATCH failed:", err);
      return NextResponse.json(
        { error: "Could not update guest display name." },
        { status: 500 },
      );
    }
  }

  return NextResponse.json({
    saved: true,
    dbConfigured: Boolean(sql),
    displayName,
  });
}
