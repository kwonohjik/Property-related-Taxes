/**
 * 이력 받은편지함(로컬 개발 서버 전용) — 게이트·목록·done 이동·브라우저 병합 가져오기.
 */
import "fake-indexeddb/auto";
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createCalculationRepository, resetLocalDB, db } from "@/lib/storage";
import { buildBackup } from "@/lib/storage/backup-export";
import { getCurrentUserId } from "@/lib/storage/current-user";
import { ackInbox, historyInboxDir, isHistoryInboxEnabled, listInbox } from "@/lib/storage/dev-history-inbox";
import { pullDevHistoryInbox } from "@/lib/storage/dev-history-inbox-client";

function tmpInbox() {
  return mkdtempSync(path.join(tmpdir(), "inbox-"));
}

describe("게이트", () => {
  it("development + HISTORY_INBOX_DEV=1일 때만 연다", () => {
    expect(isHistoryInboxEnabled("development", "1")).toBe(true);
    expect(isHistoryInboxEnabled("development", undefined)).toBe(false);
    expect(isHistoryInboxEnabled("production", "1")).toBe(false);
    expect(isHistoryInboxEnabled("test", "1")).toBe(false);
  });
});

describe("historyInboxDir — 워크트리에서 띄운 서버도 메인 체크아웃 폴더를 본다", () => {
  it("메인 체크아웃(.git 폴더) — cwd 아래", () => {
    const root = tmpInbox();
    mkdirSync(path.join(root, ".git"));
    expect(historyInboxDir(root)).toBe(path.join(root, "data", "history-inbox"));
  });

  it("git 워크트리(.git 파일) — gitdir이 가리키는 메인 체크아웃 아래", () => {
    const main = tmpInbox();
    const wt = path.join(main, ".claude", "worktrees", "wt-a");
    mkdirSync(wt, { recursive: true });
    writeFileSync(path.join(wt, ".git"), `gitdir: ${path.join(main, ".git", "worktrees", "wt-a")}\n`);
    expect(historyInboxDir(wt)).toBe(path.join(main, "data", "history-inbox"));
  });

  it(".git이 없거나 형식이 다르면 cwd 아래", () => {
    const a = tmpInbox();
    expect(historyInboxDir(a)).toBe(path.join(a, "data", "history-inbox"));
    const b = tmpInbox();
    writeFileSync(path.join(b, ".git"), "gitdir: /somewhere/else\n");
    expect(historyInboxDir(b)).toBe(path.join(b, "data", "history-inbox"));
  });
});

describe("listInbox · ackInbox", () => {
  it("폴더가 없으면 빈 목록", async () => {
    expect(await listInbox(path.join(tmpInbox(), "none"))).toEqual([]);
  });

  it("바로 아래 *.json만 · 깨진 JSON은 backup=null · done/은 보지 않는다", async () => {
    const dir = tmpInbox();
    writeFileSync(path.join(dir, "b.json"), '{"x":1}');
    writeFileSync(path.join(dir, "a.json"), "{broken");
    writeFileSync(path.join(dir, "note.txt"), "x");
    mkdirSync(path.join(dir, "done"));
    writeFileSync(path.join(dir, "done", "old.json"), "{}");
    expect(await listInbox(dir)).toEqual([
      { name: "a.json", backup: null },
      { name: "b.json", backup: { x: 1 } },
    ]);
  });

  it("가져간 파일을 done/으로 옮기고, 경로가 섞인 이름은 건너뛴다", async () => {
    const root = tmpInbox();
    const dir = path.join(root, "inbox");
    mkdirSync(dir);
    writeFileSync(path.join(dir, "a.json"), "{}");
    writeFileSync(path.join(root, "outside.json"), "{}");
    const moved = await ackInbox(["a.json", "../outside.json", "missing.json"], dir);
    expect(moved).toEqual(["a.json"]);
    expect(readdirSync(path.join(dir, "done"))).toEqual(["a.json"]);
    expect(existsSync(path.join(root, "outside.json"))).toBe(true);
  });
});

describe("pullDevHistoryInbox — 브라우저 병합 가져오기", () => {
  const uid = getCurrentUserId();
  const repo = createCalculationRepository(uid);

  beforeEach(async () => {
    await resetLocalDB();
  });

  async function makeBackup() {
    await repo.saveOrUpdateByBusinessKey({
      taxType: "transfer",
      title: "받은편지함 계산",
      inputData: { addr: "인천", amount: 1 },
      resultData: { totalTax: 9 },
      taxLawVersion: "2026-02-18",
      linkedCalculationId: null,
      clientId: null,
    });
    const backup = await buildBackup(uid);
    await resetLocalDB();
    return backup;
  }

  function mockFetch(items: { name: string; backup: unknown }[] | null) {
    return vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "POST") return new Response(JSON.stringify({ moved: [] }));
      if (items === null) return new Response("{}", { status: 404 });
      return new Response(JSON.stringify({ items }));
    }) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
  }

  it("게이트가 닫혀 있으면(404) null · 아무것도 넣지 않는다", async () => {
    expect(await pullDevHistoryInbox(mockFetch(null))).toBeNull();
    expect(await db.calculations.count()).toBe(0);
  });

  it("받은 백업을 넣고 가져간 이름만 POST로 알린다 · 깨진 파일은 실패로 남긴다", async () => {
    const backup = await makeBackup();
    const f = mockFetch([
      { name: "ok.json", backup },
      { name: "bad.json", backup: null },
    ]);
    const res = await pullDevHistoryInbox(f);
    expect(res).toEqual({ added: 1, skipped: 0, failed: ["bad.json"] });
    expect(await db.calculations.where("userId").equals(uid).count()).toBe(1);
    const post = (f as unknown as ReturnType<typeof vi.fn>).mock.calls.find((c) => c[1]?.method === "POST");
    expect(JSON.parse(post![1].body)).toEqual({ names: ["ok.json"] });
  });

  it("동시에 두 번 불려도 한 번만 넣는다(StrictMode effect 재실행)", async () => {
    const backup = await makeBackup();
    const f = mockFetch([{ name: "ok.json", backup }]);
    const [a, b] = await Promise.all([pullDevHistoryInbox(f), pullDevHistoryInbox(f)]);
    expect(a).toBe(b);
    expect(await db.calculations.where("userId").equals(uid).count()).toBe(1);
  });

  it("사용자 프로필은 백업 것으로 채우지 않는다", async () => {
    const backup = await makeBackup();
    const withProfile = {
      ...backup,
      userProfile: { id: "x", displayName: "다른 브라우저", birthDate: null, mode: "professional" as const, createdAt: backup.exportedAt, updatedAt: backup.exportedAt },
    };
    await pullDevHistoryInbox(mockFetch([{ name: "p.json", backup: withProfile }]));
    expect(await db.userProfile.get(uid)).toBeUndefined();
  });
});
