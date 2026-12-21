/**
 * pre-push 「graph」 범위(`scripts/test-graph-closure.mjs`) 안전망.
 * 여기서 의존을 놓치면 그 테스트는 push 때 조용히 빠진다(CI 전체 실행이 머지 전에 잡지만 늦다).
 *
 * 1. 작은 가짜 저장소로 간선·제외·늘 포함·전체 전환 규칙을 하나씩 고정한다.
 * 2. 실제 저장소에서 그래프가 믿을 만한지(못 따라가는 import 0건)와 setupFiles 목록이 vitest 설정과 같은지 본다.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { buildGraph, selectTests, SETUP_FILES } from "../../scripts/test-graph-closure.mjs";

const REPO = join(__dirname, "..", "..");

function makeRepo(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "graph-scope-"));
  for (const [p, body] of Object.entries(files)) {
    mkdirSync(dirname(join(root, p)), { recursive: true });
    writeFileSync(join(root, p), body);
  }
  return root;
}

const BASE: Record<string, string> = {
  "__tests__/setup.ts": `import { vi } from "vitest";\nvi.mock("@/lib/fonts", async (importActual) => ({ ...(await importActual()) }));\n`,
  "lib/fonts.ts": `import { a } from "./font-data";\nexport const f = a;\n`,
  "lib/font-data.ts": `export const a = 1;\n`,
  "lib/leaf.ts": `export const leaf = 1;\n`,
  "lib/mid.ts": `export { leaf } from "./leaf";\n`,
  "lib/types-only.ts": `export type T = number;\n`,
  "components/Card.tsx": `import { leaf } from "@/lib/mid";\nexport const Card = () => leaf;\n`,
  "components/lazy.ts": `export const load = () => import("@/lib/leaf");\n`,
  "__tests__/card.test.tsx": `import { Card } from "@/components/Card";\nCard();\n`,
  "__tests__/lazy.test.ts": `import { load } from "@/components/lazy";\nload();\n`,
  "__tests__/mocked.test.ts": `import { vi } from "vitest";\nvi.mock("@/lib/leaf");\n`,
  "__tests__/type-only.test.ts":
    `import type { T } from "@/lib/types-only";\nexport type { T as U } from "@/lib/types-only";\n` +
    `type V = import("@/lib/leaf").Missing;\nconst x: T = 1;\n`,
  "__tests__/comment.test.ts": `// 예전 경로: import { x } from "./gone";\n/* from "@/lib/also-gone" */\nexport {};\n`,
  "__tests__/source-text.test.ts": `import { readFileSync } from "node:fs";\nreadFileSync("components/Card.tsx", "utf8");\n`,
  "__tests__/_helpers/read-source.ts": `import fs from "fs";\nexport const read = (p: string) => fs.readFileSync(p, "utf8");\n`,
  "__tests__/via-helper.test.ts": `import { read } from "./_helpers/read-source";\nread("x");\n`,
  "__tests__/plain.test.ts": `export {};\n`,
};

describe("test-graph-closure — 가짜 저장소", () => {
  let root: string;
  let graph: ReturnType<typeof buildGraph>;
  beforeAll(() => {
    root = makeRepo(BASE);
    graph = buildGraph(root);
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it("주석 속 `from \"…\"`은 간선이 아니다 — 못 따라가는 import 0건", () => {
    expect(graph.unresolved).toEqual([]);
  });

  it("재수출·동적 import·vi.mock을 거쳐 바뀐 파일에 기대는 테스트를 고른다", () => {
    const r = selectTests(["lib/leaf.ts"], graph);
    expect(r.full).toBeUndefined();
    expect(r.tests).toEqual(
      expect.arrayContaining(["__tests__/card.test.tsx", "__tests__/lazy.test.ts", "__tests__/mocked.test.ts"]),
    );
  });

  it("타입만 가져오는 테스트(import type·export type·typeof import)는 고르지 않는다", () => {
    expect(selectTests(["lib/types-only.ts"], graph).tests).not.toContain("__tests__/type-only.test.ts");
    expect(selectTests(["lib/leaf.ts"], graph).tests).not.toContain("__tests__/type-only.test.ts");
  });

  it("소스를 글자로 읽는 테스트와 그런 헬퍼를 import하는 테스트는 늘 포함한다", () => {
    const r = selectTests(["lib/types-only.ts"], graph);
    expect(r.tests).toEqual(["__tests__/source-text.test.ts", "__tests__/via-helper.test.ts"]);
  });

  it("관계없는 테스트는 고르지 않는다", () => {
    expect(selectTests(["lib/leaf.ts"], graph).tests).not.toContain("__tests__/plain.test.ts");
  });

  it("바뀐 테스트 파일 자신은 고른다 · 지워진 파일은 무시한다", () => {
    const r = selectTests(["__tests__/plain.test.ts", "lib/deleted.ts"], graph);
    expect(r.tests).toContain("__tests__/plain.test.ts");
  });

  it("setupFiles가 (vi.mock을 거쳐서라도) 닿는 모듈이 바뀌면 전체", () => {
    expect(selectTests(["lib/font-data.ts"], graph).full).toMatch(/setupFiles/);
    expect(selectTests(["__tests__/setup.ts"], graph).full).toMatch(/setupFiles/);
  });
});

describe("test-graph-closure — 그래프를 못 믿으면 전체", () => {
  it("경로를 못 푸는 상대·@/ import", () => {
    const root = makeRepo({ ...BASE, "lib/broken.ts": `import { x } from "./nowhere";\n` });
    try {
      expect(selectTests(["lib/leaf.ts"], buildGraph(root)).full).toMatch(/nowhere/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("글자로 못 읽는 import(변수) — 늘 포함 파일 밖", () => {
    const root = makeRepo({ ...BASE, "lib/dyn.ts": `export const go = (p: string) => import(p);\n` });
    try {
      expect(selectTests(["lib/leaf.ts"], buildGraph(root)).full).toMatch(/import\(p\)/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("늘 포함 테스트 안의 import(변수)는 범위를 흔들지 않는다", () => {
    const root = makeRepo({
      ...BASE,
      "__tests__/walk.test.ts": `import fs from "node:fs";\nfor (const f of fs.readdirSync(".")) void import(f);\n`,
    });
    try {
      const r = selectTests(["lib/leaf.ts"], buildGraph(root));
      expect(r.full).toBeUndefined();
      expect(r.tests).toContain("__tests__/walk.test.ts");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("test-graph-closure — 실제 저장소", () => {
  it("SETUP_FILES가 vitest.config.ts의 setupFiles와 같다", () => {
    const config = readFileSync(join(REPO, "vitest.config.ts"), "utf8");
    const declared = [...config.matchAll(/setupFiles:\s*\[([^\]]*)\]/g)].flatMap((m) =>
      [...m[1].matchAll(/["']\.?\/?([^"']+)["']/g)].map((x) => x[1]),
    );
    expect(declared.length).toBeGreaterThan(0);
    expect([...new Set(declared)]).toEqual(SETUP_FILES);
  });

  it("그래프로 못 따라가는 import가 없다 — 있으면 pre-push가 늘 전체로 돈다", () => {
    expect(buildGraph(REPO).unresolved).toEqual([]);
  }, 60_000);
});
