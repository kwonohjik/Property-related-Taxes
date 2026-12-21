/**
 * `npm run test:{세목}`(scripts/test-tax-scope.mjs) 안전망.
 * 세목 스크립트 = 종전 경로 필터 ∪ 그 세목 화면·변환 코드를 (간접으로라도) import하는 테스트.
 * 경로 필터만 쓰던 때는 파일명에 세목 낱말이 없는 테스트를 놓쳤다(2026-12-21 실측 양도 1,769건 등).
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { buildGraph } from "../../scripts/test-graph-closure.mjs";
import { selectTaxTests, TAX_SOURCES, TAX_FILTERS } from "../../scripts/test-tax-scope.mjs";

const REPO = join(__dirname, "..", "..");

describe("test-tax-scope — 가짜 저장소", () => {
  let root: string;
  let graph: ReturnType<typeof buildGraph>;
  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), "tax-scope-"));
    const files: Record<string, string> = {
      "components/calc/acquisition/Card.tsx": `export const Card = () => 1;\n`,
      "components/shared/Hub.tsx": `import { Card } from "@/components/calc/acquisition/Card";\nexport const Hub = Card;\n`,
      "lib/calc/acquisition-fields.ts": `export const f = 1;\n`,
      "__tests__/hub.test.tsx": `import { Hub } from "@/components/shared/Hub";\nHub();\n`,
      "__tests__/fields-direct.test.ts": `import { f } from "@/lib/calc/acquisition-fields";\nvoid f;\n`,
      "__tests__/tax-engine/acquisition-rate.test.ts": `export {};\n`,
      "__tests__/types-only.test.ts": `import type { Card } from "@/components/calc/acquisition/Card";\nexport type X = typeof Card;\n`,
      "__tests__/transfer-ui.test.ts": `export {};\n`,
    };
    for (const [p, body] of Object.entries(files)) {
      mkdirSync(dirname(join(root, p)), { recursive: true });
      writeFileSync(join(root, p), body);
    }
    graph = buildGraph(root);
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it("세목 코드를 다른 화면을 거쳐 import하는 테스트를 고른다 — 파일명에 세목 낱말이 없어도", () => {
    const r = selectTaxTests("acquisition", graph);
    expect(r.tests).toContain("__tests__/hub.test.tsx");
    expect(r.tests).toContain("__tests__/fields-direct.test.ts");
  });

  it("종전 경로 필터에 걸리는 테스트(세목 화면을 import하지 않는 엔진 테스트)도 남긴다", () => {
    expect(selectTaxTests("acquisition", graph).tests).toContain("__tests__/tax-engine/acquisition-rate.test.ts");
  });

  it("타입만 가져오는 테스트·다른 세목 테스트는 고르지 않는다", () => {
    const r = selectTaxTests("acquisition", graph);
    expect(r.tests).not.toContain("__tests__/types-only.test.ts");
    expect(r.tests).not.toContain("__tests__/transfer-ui.test.ts");
  });
});

describe("test-tax-scope — 실제 저장소", () => {
  it("package.json의 test:{세목}이 모두 이 스크립트를 부른다", () => {
    const scripts = JSON.parse(readFileSync(join(REPO, "package.json"), "utf8")).scripts as Record<string, string>;
    for (const tax of Object.keys(TAX_SOURCES)) {
      expect(scripts[`test:${tax}`]).toBe(`node scripts/test-tax-scope.mjs ${tax}`);
    }
    expect(Object.keys(TAX_FILTERS).sort()).toEqual(Object.keys(TAX_SOURCES).sort());
  });

  it("세목 소스 경로의 갈래마다 실제 파일이 있다 — 오타로 출발점이 비면 그래프 몫이 조용히 사라진다", () => {
    const graph = buildGraph(REPO);
    for (const [tax, re] of Object.entries(TAX_SOURCES)) {
      const branches = re.source.replace(/^\^\(|\)$/g, "").split("|").map((b) => b.replace(/\\\//g, "/"));
      for (const b of branches) {
        expect(graph.files.some((f) => f.startsWith(b)), `${tax}: ${b}`).toBe(true);
      }
    }
  }, 60_000);
});
