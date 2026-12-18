/**
 * 이력 받은편지함 — 브라우저 쪽(서버 쪽: `dev-history-inbox.ts`).
 * /history 진입 시 받은 백업을 병합 가져오기 하고, 가져간 파일을 서버에 알려 done/으로 옮긴다.
 *
 * - userProfile은 가져오지 않는다 — 다른 브라우저의 프로필로 사용자 프로필을 채우지 않기 위해.
 * - 동시에 두 번 불려도(개발 모드 StrictMode effect 재실행) 한 번만 돈다 — 병합의 중복 판정이
 *   같은 시점의 기존 목록을 읽어 둘 다 넣는 것을 막는다.
 */
import { validateBackup } from "./backup-validate";
import { importBackup } from "./backup-import";

export const DEV_HISTORY_INBOX_URL = "/api/dev/history-inbox";

export interface InboxPullResult {
  added: number;
  skipped: number;
  /** 백업 형식이 아니거나 가져오기에 실패한 파일 — done/으로 옮기지 않는다 */
  failed: string[];
}

let inFlight: Promise<InboxPullResult | null> | null = null;

/** 게이트가 닫혀 있거나(404) 받은 것이 없으면 null */
export function pullDevHistoryInbox(fetchImpl: typeof fetch = fetch): Promise<InboxPullResult | null> {
  if (!inFlight) {
    inFlight = run(fetchImpl).finally(() => {
      inFlight = null;
    });
  }
  return inFlight;
}

async function run(fetchImpl: typeof fetch): Promise<InboxPullResult | null> {
  const res = await fetchImpl(DEV_HISTORY_INBOX_URL, { cache: "no-store" });
  if (!res.ok) return null;
  const { items } = (await res.json()) as { items?: { name: string; backup: unknown }[] };
  if (!items?.length) return null;

  const result: InboxPullResult = { added: 0, skipped: 0, failed: [] };
  const done: string[] = [];
  for (const item of items) {
    const v = validateBackup(item.backup);
    if (!v.ok) {
      result.failed.push(item.name);
      continue;
    }
    try {
      const r = await importBackup({ ...v.data, userProfile: null }, "merge");
      result.added += r.added;
      result.skipped += r.skipped;
      done.push(item.name);
    } catch {
      result.failed.push(item.name);
    }
  }
  if (done.length) {
    await fetchImpl(DEV_HISTORY_INBOX_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ names: done }),
    });
  }
  return result;
}
