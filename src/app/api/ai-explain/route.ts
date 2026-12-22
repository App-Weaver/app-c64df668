import { NextRequest, NextResponse } from "next/server";
import { runAppAi } from "@/lib/app-ai";

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const prompt = typeof body?.prompt === "string" ? body.prompt.trim().slice(0, 400) : "";
  const userAnswer = typeof body?.userAnswer === "string" ? body.userAnswer.trim().slice(0, 120) : "";
  const expectedAnswer =
    typeof body?.expectedAnswer === "string" ? body.expectedAnswer.trim().slice(0, 120) : "";
  const topic = typeof body?.topic === "string" ? body.topic.trim().slice(0, 40) : "math";

  if (!prompt || !expectedAnswer) {
    return NextResponse.json(
      { ok: false, message: "Missing question context for coaching." },
      { status: 400 },
    );
  }

  const input = [
    `Topic: ${topic}`,
    `Problem: ${prompt}`,
    `Student answer: ${userAnswer || "(blank)"}`,
    `Correct answer: ${expectedAnswer}`,
  ].join("\n");

  const result = await runAppAi({
    operation: "summarize",
    input,
    instructions:
      "Give a clear, friendly 3-line plain-text math explanation showing why the correct answer works and what mistake to avoid. No markdown headers.",
    maxOutputTokens: 200,
  });

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, code: result.code, message: result.message },
      { status: result.status },
    );
  }

  return NextResponse.json({ ok: true, output: result.output });
}
