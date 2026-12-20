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
 *
 * 폴더는 **메인 체크아웃**의 `data/history-inbox/` 하나다 — 개발 서버를 git 워크트리에서 띄워도
 * 같은 곳을 본다. 서버 cwd 기준이던 때는 워크트리 서버가 그 워크트리 폴더만 읽어, 메인에 넣은
 * 파일이 화면에 안 나타났다(2026-12-20).
 */
import { readFileSync } from "node:fs";
import { promises as fs } from "node:fs";
import path from "node:path";

export const HISTORY_INBOX_OPT_IN_ENV = "HISTORY_INBOX_DEV";

/**
 * cwd가 git 워크트리면(`.git`이 `gitdir: <메인>/.git/worktrees/<이름>`을 담은 파일) 메인 체크아웃 경로,
 * 아니면 cwd 그대로.
 */
export function mainCheckoutRoot(cwd: string): string {
  let dotGit: string;
  try {
    dotGit = readFileSync(path.join(cwd, ".git"), "utf8");
  } catch {
    return cwd; // .git이 폴더(메인 체크아웃)이거나 없음
  }
  const m = /^gitdir:\s*(.+?)\s*$/m.exec(dotGit);
  if (!m) return cwd;
  const gitdir = path.resolve(cwd, m[1]);
  const marker = `${path.sep}.git${path.sep}worktrees${path.sep}`;
  const i = gitdir.lastIndexOf(marker);
  return i >= 0 ? gitdir.slice(0, i) : cwd;
}

export function historyInboxDir(cwd: string = process.cwd()): string {
  return path.join(mainCheckoutRoot(cwd), "data", "history-inbox");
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
