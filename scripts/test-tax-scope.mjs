#!/usr/bin/env node
// 세목 단위 회귀 — `npm run test:{세목}` (작업 중 수동 실행용).
//
// 돌리는 테스트 = 종전 경로 필터에 걸리는 테스트 ∪ 그 세목 화면·변환 코드를 (간접으로라도) import하는 테스트.
//   - 경로 필터(`vitest run <부분 문자열>`)만으로는 파일명에 세목 낱말이 없는 테스트와 다른 세목·공용 화면이
//     import하는 테스트를 놓쳤다(2026-12-21 실측: 양도 1,769 · 상속 718 · 증여 58 · 재산 20 · 종부 3).
//   - 그래프는 pre-push와 같은 것을 쓴다(scripts/test-graph-closure.mjs — 타입 전용 import 제외).
//   - 종전 필터는 그대로 남긴다 — 엔진(lib/tax-engine) 테스트처럼 세목 화면을 import하지 않는 세목 테스트를 고른다.
//
// 쓰는 법: node scripts/test-tax-scope.mjs <세목> [vitest 인자…]   (--list: 실행 대신 목록만)
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { buildGraph } from "./test-graph-closure.mjs";

// 세목 전용 소스 경로 — 그래프의 출발점. 각 갈래는 경로 접두사다(가드: 갈래마다 실제 파일이 있어야 한다).
//   화면(components/calc/{세목}/) · 페이지(app/calc/{세목}-tax/) · API(app/api/calc/{세목}/) + 양도·취득은 lib/calc 변환·검증.
//   lib/calc/gift-*·inheritance-* 등은 넣지 않는다 — 양도 화면 등이 함께 쓰는 파일이 섞여(gift-pre-deemed 등)
//   증여·상속 스크립트가 거의 전체(약 4,000개)가 된다(2026-12-21 사용자 결정). 그런 공용 파일을 고칠 때의
//   다른 세목 영향은 pre-push 그래프(scripts/test-graph-closure.mjs)가 잡는다.
const src = (...prefixes) => new RegExp(`^(${prefixes.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`);
export const TAX_SOURCES = {
  transfer: src("components/calc/transfer/", "app/calc/transfer-tax/", "app/api/calc/transfer/", "lib/calc/transfer-tax", "lib/calc/multi-transfer"),
  acquisition: src("components/calc/acquisition/", "app/calc/acquisition-tax/", "app/api/calc/acquisition/", "lib/calc/acquisition-"),
  property: src("components/calc/property/", "app/calc/property-tax/", "app/api/calc/property/"),
  comprehensive: src("components/calc/comprehensive/", "app/calc/comprehensive-tax/", "app/api/calc/comprehensive/"),
  inheritance: src("components/calc/inheritance/", "app/calc/inheritance-tax/", "app/api/calc/inheritance/"),
  gift: src("components/calc/gift/", "app/calc/gift-tax/", "app/api/calc/gift/"),
};

// 종전 package.json `vitest run <필터…>`의 필터 그대로 — 경로에 이 문자열이 들어간 테스트.
export const TAX_FILTERS = {
  transfer: ["transfer", "multi-house", "non-business", "rental", "new-housing", "self-farming", "expropriation", "pre-1990", "bundled", "multi-parcel", "exchange"],
  acquisition: ["acquisition", "deemed-15-2-proviso", "deemed-hq-factory-13-1", "deemed-golf-scope-note", "land-category-actual-price", "calc-routes.non-finite-guard", "wording-render/inputs", "history-resume-acq-property-comprehensive"],
  property: ["property-tax", "property-object", "property-house", "property-land", "property-taxpayer", "property-exemption", "property-comprehensive", "separate"],
  comprehensive: ["comprehensive", "five-year-cumulative"],
  inheritance: ["inheritance", "property-valuation"],
  gift: ["gift", "property-valuation"],
};

const IS_TEST = /\.test\.tsx?$/;

export function selectTaxTests(tax, graph) {
  const sources = graph.files.filter((f) => TAX_SOURCES[tax].test(f));
  const seen = new Set(sources);
  const q = [...sources];
  while (q.length) {
    for (const n of graph.importers.get(q.pop()) ?? []) {
      if (!seen.has(n)) {
        seen.add(n);
        q.push(n);
      }
    }
  }
  const byFilter = graph.files.filter((f) => IS_TEST.test(f) && TAX_FILTERS[tax].some((s) => f.includes(s)));
  const byGraph = [...seen].filter((f) => IS_TEST.test(f));
  return { sources: sources.length, byFilter: byFilter.length, byGraph: byGraph.length, tests: [...new Set([...byFilter, ...byGraph])].sort() };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [tax, ...rest] = process.argv.slice(2);
  if (!TAX_SOURCES[tax]) {
    console.error(`세목을 주세요: ${Object.keys(TAX_SOURCES).join(" | ")}`);
    process.exitCode = 2;
  } else {
    const r = selectTaxTests(tax, buildGraph());
    if (rest[0] === "--list") {
      // process.exit()는 파이프로 나가는 stdout을 다 쓰기 전에 끊는다 — exitCode만 둔다.
      console.log(r.tests.join("\n"));
    } else {
      console.error(`▶ test:${tax} — 테스트 ${r.tests.length}개 (경로 필터 ${r.byFilter} ∪ 세목 코드에 기대는 ${r.byGraph})`);
      // vitest 필터는 경로 부분 문자열이다 — `a.test.ts`는 `a.test.tsx`도 고른다(더 도는 쪽이라 안전).
      const res = spawnSync("npx", ["vitest", "run", ...r.tests, ...rest], { stdio: "inherit" });
      process.exitCode = res.status ?? 1;
    }
  }
}
