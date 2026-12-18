/**
 * 이력 받은편지함 — 로컬 개발 서버 전용(서버 쪽).
 *
 * 다른 브라우저(예: Playwright)에서 계산해 내보낸 백업 JSON을 `data/history-inbox/`에 두면,
 * 사용자가 쓰는 브라우저가 /history를 열 때 그 파일을 병합 가져오기 한다.
 * 이력은 브라우저 IndexedDB에만 있어 서버가 직접 넣을 수 없으므로 브라우저가 가져가는 방식이다.
 *
 * 게이트: `npm run dev`(NODE_ENV=development) + opt-in `HISTORY_INBOX_DEV=1`.
 * 개발 서버는 같은 네트워크에 열려 있으므로 기본으로 닫는다. 배포(production)에서는 항상 닫힌다.
 * 가져간 파일은 `done/`으로 옮긴다(다시 가져와도 contentHash 중복으로 건너뛴다).
 */
import { promises as fs } from "node:fs";
import path from "node:path";

export const HISTORY_INBOX_OPT_IN_ENV = "HISTORY_INBOX_DEV";

export function historyInboxDir(cwd: string = process.cwd()): string {
  return path.join(cwd, "data", "history-inbox");
}

export function isHistoryInboxEnabled(
  nodeEnv: string | undefined = process.env.NODE_ENV,
  optIn: string | undefined = process.env[HISTORY_INBOX_OPT_IN_ENV],
): boolean {
  return nodeEnv === "development" && optIn === "1";
}

export interface InboxItem {
  name: string;
  /** 파싱 실패 시 null — 화면이 오류로 알린다 */
  backup: unknown;
}

/** 받은편지함 바로 아래 `*.json`만 — 하위 폴더(done/)는 보지 않는다 */
export async function listInbox(dir: string = historyInboxDir()): Promise<InboxItem[]> {
  let names: string[];
  try {
    names = (await fs.readdir(dir, { withFileTypes: true }))
      .filter((e) => e.isFile() && e.name.endsWith(".json"))
      .map((e) => e.name)
      .sort();
  } catch {
    return []; // 폴더 없음 = 받은 것 없음
  }
  const items: InboxItem[] = [];
  for (const name of names) {
    let backup: unknown = null;
    try {
      backup = JSON.parse(await fs.readFile(path.join(dir, name), "utf8"));
    } catch {
      backup = null;
    }
    items.push({ name, backup });
  }
  return items;
}

/** 가져간 파일을 done/으로 옮긴다. 경로가 섞인 이름·없는 파일은 건너뛴다. 옮긴 이름을 돌려준다 */
export async function ackInbox(names: string[], dir: string = historyInboxDir()): Promise<string[]> {
  const doneDir = path.join(dir, "done");
  await fs.mkdir(doneDir, { recursive: true });
  const moved: string[] = [];
  for (const name of names) {
    if (typeof name !== "string" || name !== path.basename(name) || !name.endsWith(".json")) continue;
    try {
      await fs.rename(path.join(dir, name), path.join(doneDir, name));
      moved.push(name);
    } catch {
      // 이미 옮겨졌거나 없는 파일
    }
  }
  return moved;
}
