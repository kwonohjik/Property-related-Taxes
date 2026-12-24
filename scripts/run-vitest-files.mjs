#!/usr/bin/env node
// 테스트 파일 목록으로 vitest를 돌린다 — 목록을 명령줄이 아니라 Node API로 넘긴다.
//
// 왜: 목록은 수백~수천 개(실측 최대 약 320KB)인데 Windows 명령줄은 cmd 8KB·CreateProcess 32KB까지라
// `npx vitest run <목록>`이 「명령줄이 너무 깁니다」로 실패한다. `spawnSync("npx")`도 Windows에서는 ENOENT다.
//
// 사용법: node scripts/run-vitest-files.mjs <목록 파일> [vitest 옵션…]   (목록: 한 줄에 경로 하나)
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** 실패가 있으면 vitest가 종료 코드를 1로 둔다. 빈 목록은 vitest가 「전체」로 읽으므로 거부한다. */
export async function runVitest(files, extraArgs = []) {
  if (files.length === 0) throw new Error("돌릴 테스트 파일이 없습니다");
  const { parseCLI, startVitest } = await import("vitest/node");
  const { filter, options } = parseCLI(["vitest", "run", ...files, ...extraArgs]);
  const ctx = await startVitest("test", filter, options);
  if (!ctx.shouldKeepServer()) await ctx.exit();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [list, ...extraArgs] = process.argv.slice(2);
  if (!list) {
    console.error("사용법: node scripts/run-vitest-files.mjs <목록 파일> [vitest 옵션…]");
    process.exit(2);
  }
  const files = readFileSync(list, "utf8").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  try {
    await runVitest(files, extraArgs);
  } catch (e) {
    console.error(`✗ ${e instanceof Error ? e.message : e}`);
    process.exit(1);
  }
}
