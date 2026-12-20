/**
 * 이력 받은편지함 API — 로컬 개발 서버 전용(`lib/storage/dev-history-inbox.ts`).
 * GET: 받은 백업 목록(+ 읽는 폴더 `dir` — 어디에 넣어야 하는지 확인용) · POST { names }: 가져간 파일을 done/으로 옮김.
 * 게이트가 닫혀 있으면 404(기능이 없는 것처럼).
 */
import { NextResponse } from "next/server";
import { ackInbox, historyInboxDir, isHistoryInboxEnabled, listInbox } from "@/lib/storage/dev-history-inbox";

export const dynamic = "force-dynamic";

function notFound() {
  return NextResponse.json({ error: "Not Found" }, { status: 404 });
}

export async function GET() {
  if (!isHistoryInboxEnabled()) return notFound();
  return NextResponse.json({ dir: historyInboxDir(), items: await listInbox() });
}

export async function POST(req: Request) {
  if (!isHistoryInboxEnabled()) return notFound();
  let names: unknown;
  try {
    names = ((await req.json()) as { names?: unknown }).names;
  } catch {
    names = undefined;
  }
  if (!Array.isArray(names)) {
    return NextResponse.json({ error: "names 배열이 필요합니다." }, { status: 400 });
  }
  return NextResponse.json({ moved: await ackInbox(names.filter((n): n is string => typeof n === "string")) });
}
