#!/usr/bin/env node
// 바뀐 TS 파일 → 그것에 기대는 vitest 테스트 파일 목록 (pre-push 「graph」 범위).
//
// 입력(stdin): 바뀐 파일 경로, 한 줄에 하나 (scripts/select-test-scope.sh --changed-files).
// 출력(stdout): 돌릴 테스트 파일 경로, 한 줄에 하나. 전체를 돌려야 하면 첫 줄이 `FULL`.
//
// 고르는 법:
//   1. 정적 import 그래프의 역방향 닫힘 — 바뀐 파일을 (간접으로라도) import하는 테스트.
//      `import type`·`export type … from`은 뺀다(타입만 바뀌면 pre-push typecheck가 잡는다).
//      `import("…")`·`vi.mock("…")`·`importActual("…")`·`require("…")`도 간선으로 센다.
//   2. 늘 포함 — 소스를 글자로 읽거나(readFileSync 등) 다른 프로세스를 띄우는 테스트, 그런 헬퍼를 import하는 테스트.
//      import로 드러나지 않는 의존이라 그래프가 못 본다(라벨 크기·톤 게이트, 문구 검사 등).
//   3. 전체 — 바뀐 파일이 setupFiles(모든 jsdom 테스트가 먼저 읽는다)에서 닿는 모듈이거나,
//      저장소에 경로를 못 푸는 상대·`@/` import나 글자로 못 읽는 `import(변수)`가 있을 때(그래프를 믿을 수 없다).
//      단 2의 「늘 포함」 파일 안의 `import(변수)`는 괜찮다 — 그 파일과 importer는 어차피 돈다.
//
// 경로 판정(문서·엔진·설정 → none/전체)은 select-test-scope.sh가 먼저 한다. 이 스크립트는 그 뒤 「graph」일 때만 불린다.
// 실측(2026-12-21): `vitest related`와 고른 파일이 같고(#4553 133=133) 약 5초 걸린다 — related는 그래프 만들기에만 210초·힙 12GB.
// lib 안에서 파일을 읽는 모듈(법령 캐시·기준시가 분할 등)은 JSON·캐시만 읽는다 — 그 JSON이 바뀌면 TS 파일이 아니므로 select-test-scope.sh가 전체로 보낸다.
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const GRAPH_ROOTS = ["app", "components", "hooks", "lib", "__tests__", "e2e/_helpers"];
export const SETUP_FILES = ["__tests__/setup.ts"];
const EXT = [".ts", ".tsx"];
const IS_TEST = /\.test\.tsx?$/;
// 늘 포함할 파일 — import 밖에서 파일·프로세스를 읽는다.
const READS_OUTSIDE_IMPORTS =
  /node:fs|from\s+["']fs["']|require\(\s*["']fs["']\s*\)|fs\/promises|child_process|import\.meta\.glob|\?raw["']/;

// Windows의 path는 `\\`를 돌려준다 — git 경로(`/`)·아래 접두사 비교와 맞춘다.
const toPosix = (p) => p.replaceAll("\\", "/");

function listFiles(root) {
  const out = [];
  const walk = (d) => {
    for (const n of readdirSync(d)) {
      if (n === "node_modules" || n.startsWith(".")) continue;
      const p = join(d, n);
      if (statSync(p).isDirectory()) walk(p);
      else if (EXT.some((e) => n.endsWith(e))) out.push(toPosix(relative(root, p)));
    }
  };
  for (const r of GRAPH_ROOTS) if (existsSync(join(root, r))) walk(join(root, r));
  return out;
}

// 파일이 런타임에 기대는 모듈 지정자 — TypeScript 구문 트리로 읽는다(주석·문자열 속 `from "…"`은 세지 않는다).
// 센다: import/export … from · import("…") · require("…") · vi.mock/doMock/unmock/importActual/requireActual("…").
// 안 센다: `import type`·`export type … from`·`typeof import("…")`(타입만 — pre-push typecheck가 잡는다).
// 글자로 못 읽는 동적 import(`import(변수)`)는 onOpaque로 알린다 → 전체.
const MOCK_CALLS = new Set(["mock", "doMock", "unmock", "importActual", "requireActual"]);
function moduleSpecifiers(file, source, onOpaque) {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, false, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out = [];
  const lit = (n) => (n && (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) ? n.text : undefined);
  const visit = (n) => {
    if (ts.isImportDeclaration(n)) {
      if (!n.importClause?.isTypeOnly) out.push(lit(n.moduleSpecifier));
      return;
    }
    if (ts.isExportDeclaration(n)) {
      if (n.moduleSpecifier && !n.isTypeOnly) out.push(lit(n.moduleSpecifier));
      return;
    }
    if (ts.isImportEqualsDeclaration(n) && ts.isExternalModuleReference(n.moduleReference)) {
      if (!n.isTypeOnly) out.push(lit(n.moduleReference.expression));
      return;
    }
    if (ts.isCallExpression(n)) {
      const callee = n.expression;
      const name =
        callee.kind === ts.SyntaxKind.ImportKeyword ? "import"
        : ts.isIdentifier(callee) ? callee.text
        : ts.isPropertyAccessExpression(callee) ? callee.name.text
        : undefined;
      if (name === "import" || name === "require" || (name && MOCK_CALLS.has(name) && n.arguments.length > 0)) {
        const spec = lit(n.arguments[0]);
        if (spec !== undefined) out.push(spec);
        else if (name === "import") onOpaque(`글자로 못 읽는 import(${n.arguments[0]?.getText(sf) ?? ""})`);
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out.filter((s) => s !== undefined);
}

// 상대·`@/` 지정자 → 저장소 파일. 로컬이 아니면 null, 로컬인데 못 풀면 undefined.
function resolveSpec(root, from, spec) {
  let base;
  if (spec.startsWith("@/")) base = spec.slice(2);
  else if (spec.startsWith(".")) base = toPosix(relative(root, join(root, dirname(from), spec)));
  else return null;
  if (existsSync(join(root, base)) && statSync(join(root, base)).isFile()) return base; // .ts·.json·.css 등 그대로
  for (const c of [...EXT.map((e) => base + e), ...EXT.map((e) => toPosix(join(base, "index" + e)))]) {
    if (existsSync(join(root, c))) return c;
  }
  return undefined;
}

export function buildGraph(root = ROOT) {
  const files = listFiles(root);
  const importers = new Map(); // 파일 → 그 파일을 import하는 파일들
  const imports = new Map(); // 파일 → 그 파일이 import하는 파일들
  const unresolved = [];
  const opaque = []; // 글자로 못 읽는 동적 import가 있는 파일
  const outsideReaders = [];
  for (const f of files) {
    const raw = readFileSync(join(root, f), "utf8");
    if (READS_OUTSIDE_IMPORTS.test(raw) && (f.startsWith("__tests__/") || f.startsWith("e2e/_helpers/"))) {
      outsideReaders.push(f);
    }
    const deps = [];
    for (const spec of moduleSpecifiers(f, raw, (why) => opaque.push({ file: f, why }))) {
      const t = resolveSpec(root, f, spec);
      if (t === null) continue;
      if (t === undefined) {
        unresolved.push(`${f} → ${spec}`);
        continue;
      }
      deps.push(t);
      (importers.get(t) ?? importers.set(t, []).get(t)).push(f);
    }
    imports.set(f, deps);
  }
  // 늘 포함하는 파일(그와 그 importer는 어차피 돈다) 안의 동적 import는 범위를 흔들지 않는다.
  const readers = new Set(outsideReaders);
  for (const o of opaque) if (!readers.has(o.file)) unresolved.push(`${o.file} → ${o.why}`);
  return { files, importers, imports, unresolved, outsideReaders };
}

const closure = (start, next) => {
  const seen = new Set(start);
  const q = [...start];
  while (q.length) {
    for (const n of next.get(q.pop()) ?? []) {
      if (!seen.has(n)) {
        seen.add(n);
        q.push(n);
      }
    }
  }
  return seen;
};

export function selectTests(changed, graph) {
  if (graph.unresolved.length > 0) return { full: `그래프로 못 따라가는 import ${graph.unresolved.length}건: ${graph.unresolved[0]}` };
  const setupReach = closure(SETUP_FILES, graph.imports);
  const hit = changed.find((f) => setupReach.has(f));
  if (hit) return { full: `setupFiles가 닿는 모듈: ${hit}` };
  const fileSet = new Set(graph.files);
  const byChange = closure(changed.filter((f) => fileSet.has(f)), graph.importers);
  const always = closure(graph.outsideReaders, graph.importers);
  const tests = [...new Set([...byChange, ...always])].filter((f) => IS_TEST.test(f)).sort();
  return { tests, fromChange: [...byChange].filter((f) => IS_TEST.test(f)).length, always: [...always].filter((f) => IS_TEST.test(f)).length };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const changed = readFileSync(0, "utf8").split("\n").map((s) => s.trim()).filter(Boolean);
  const r = selectTests(changed, buildGraph());
  if (r.full) {
    console.log("FULL");
    console.error(`  · 그래프 범위 불가 → 전체 (${r.full})`);
  } else {
    console.log(r.tests.join("\n"));
    console.error(`  · 그래프 범위: 테스트 ${r.tests.length}개 (변경에서 ${r.fromChange} · 늘 포함 ${r.always})`);
  }
}
