/**
 * `npm run test:acquisition`(취득세 작업 중 세목 단위 회귀) 안전망 — 취득세 경로에 (소스 import를 거쳐서라도) 기대는 테스트가
 * `test:acquisition` 필터에 걸리지 않으면 그 실행에서 조용히 빠진다.
 * (2026-12-21까지는 pre-push도 이 스크립트를 돌렸다. 지금 pre-push는 import 그래프로 고른다 — scripts/test-graph-closure.mjs)
 *
 * `vitest run <필터…>`는 파일 경로에 필터 문자열이 들어간 테스트만 돈다 — 파일명에 「acquisition」이 없는 취득세 테스트
 * (간주취득 §15②·지목변경·이력 복원 등)가 빠져 있었다(2026-12-21 실측 8건). 이 테스트는 import 그래프로 그런 테스트를 찾는다.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, dirname, relative } from "node:path";

const ROOT = join(__dirname, "..", "..");
const ROOTS = ["app", "components", "lib", "__tests__", "e2e/_helpers"];
const EXT = [".ts", ".tsx"];

/** 취득세 전용 소스 경로 (테스트 경로 제외) — 종전 select-test-scope.sh가 test:acquisition으로 보내던 패턴 */
const DOMAIN = /^(components\/calc\/acquisition\/|app\/calc\/acquisition-tax\/|app\/api\/calc\/acquisition\/|lib\/calc\/acquisition-)/;

function walk(dir: string, out: string[]) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (EXT.some((e) => name.endsWith(e))) out.push(relative(ROOT, p));
  }
}

function resolveSpec(from: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = spec.slice(2);
  else if (spec.startsWith(".")) base = relative(ROOT, join(ROOT, dirname(from), spec));
  else return null;
  for (const cand of [base, ...EXT.map((e) => base + e), ...EXT.map((e) => join(base, "index" + e))]) {
    if (EXT.some((e) => cand.endsWith(e)) && existsSync(join(ROOT, cand))) return cand;
  }
  return null;
}

const IMPORT_RE = /(?:from\s+|import\s*\(\s*|import\s+)["']([^"']+)["']/g;

function acquisitionFilters(): string[] {
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { scripts: Record<string, string> };
  const cmd = pkg.scripts["test:acquisition"];
  expect(cmd.startsWith("vitest run ")).toBe(true);
  return cmd.slice("vitest run ".length).trim().split(/\s+/);
}

describe("test:acquisition 범위 — 취득세 경로에 기대는 테스트는 모두 필터에 걸린다", () => {
  it("import 그래프(소스 경유 포함)로 찾은 테스트가 전부 `npm run test:acquisition` 필터에 걸린다", () => {
    const files: string[] = [];
    for (const r of ROOTS) if (existsSync(join(ROOT, r))) walk(join(ROOT, r), files);

    // 역방향 그래프: 피import 파일 → import하는 파일들
    const importers = new Map<string, string[]>();
    for (const f of files) {
      const src = readFileSync(join(ROOT, f), "utf8");
      for (const m of src.matchAll(IMPORT_RE)) {
        const to = resolveSpec(f, m[1]);
        if (!to) continue;
        const list = importers.get(to) ?? [];
        list.push(f);
        importers.set(to, list);
      }
    }

    // 취득세 경로에서 출발해 그것에 (직·간접으로) 기대는 파일 전부
    const seen = new Set(files.filter((f) => DOMAIN.test(f)));
    expect(seen.size).toBeGreaterThan(20);
    const queue = [...seen];
    while (queue.length) {
      for (const up of importers.get(queue.pop()!) ?? []) {
        if (!seen.has(up)) { seen.add(up); queue.push(up); }
      }
    }

    const filters = acquisitionFilters();
    const missed = [...seen]
      .filter((f) => /\.test\.tsx?$/.test(f))
      .filter((f) => !filters.some((flt) => f.includes(flt)))
      .sort();
    expect(missed, "package.json test:acquisition 필터에 경로 일부를 추가하세요").toEqual([]);
  }, 60_000);
});
