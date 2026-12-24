/**
 * 가드 — 사용자 화면에 나가는 문구에 개발자 식별자(camelCase 필드명 · snake_case 값 · undefined/NaN/fallback)가 새로 생기지 않는다.
 *
 * 배경: 겸용 결과 화면이 중과 판정 고지를 합류시키자 엔진 내부 문구(「regionCode 미제공 — isRegulatedArea 플래그 사용」)가 그대로 화면에 보였다.
 * 전수 점검(2026-12-14)에서 같은 모양 31건을 고쳤고, 이 테스트는 그 상태를 지킨다.
 *
 * 대상(AST — 주석·import는 보지 않는다):
 *  · `lib/tax-engine`·`lib/calc`의 «고지 출구» — `warnings/notices/checks…`에 push하는 문장, `*WARNING·*NOTICE·*NOTE·*CHECK·*MESSAGE·*SENTENCE` 상수,
 *    `warnings/notices/checks/message/reason/sentence` 속성의 한국어 문장
 *  · `components`·`app`(단 `app/api` 제외)의 JSX 텍스트·문자열 속성·문자열 리터럴 중 한국어 문장
 * 제외: `app/api`·`lib/api` — 요청 필드를 가리키는 API 계약 문장(UI는 ⑧이 먼저 막는다)이라 필드명이 의도다.
 *
 * 2차(내부 용어, 2026-12-14): 「엔진」·「sub-lot」·「가드」·「폴백」·「UI에서」·「서버 계산」·「파싱」·`legacy`·`override`·`Phase N`·`Case A`·`floor`·`swap`·`capping` 등
 *  개발자 말투가 화면 문구에 들어가지 않는다 — 화면(components·app)은 0건, lib은 파일별 기준선(주로 개발자용 던지는 오류).
 *
 * BASELINE = 점검 때 남긴 검증 오류 문장(요청 필드명을 가리키는 `*_MESSAGE`). 줄어들면 갱신하고, 늘면 그 문장을 사용자 말로 쓴다.
 * 불가피하게 식별자가 필요한 새 문장은 BASELINE에 사유와 함께 올린다 — 조용히 늘리지 않는다.
 */
import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import ts from "typescript";
import { toPosix } from "@/__tests__/_helpers/posix-path";

const ROOT = path.resolve(__dirname, "../..");
const HAS_KOREAN = /[가-힣]/;
const DEV_TOKEN = [/\b[a-z]+[A-Z][A-Za-z0-9]*\b/, /\b[a-z]{2,}_[a-z0-9_]+\b/, /\b(undefined|null|NaN|fallback|boolean)\b/];
const SINK_NAME = /warn|notice|check|caveat|note|reason|message|disclaimer/i;
const SINK_CONST = /(WARNING|NOTICE|NOTE|CHECK|MESSAGE|SENTENCE)S?\b/;
const SINK_PROP = /^(warnings|notices|checks|message|reason|sentence)$/i;
const SKIP_ATTR = /^(className|data-testid|data-field|key|id|name|htmlFor)$/;

/** 검증 오류 문장(요청 필드명을 가리킴) — 파일 → 허용 줄 수. 사유: UI는 ⑧이 먼저 막고, 이 문장은 API 직접 호출·방어 경로용이다. */
const BASELINE: Record<string, number> = {
  "lib/tax-engine/burdened-gift-part-pre-deemed.ts": 1,
  "lib/tax-engine/mixed-use-burdened-gift-prepare.ts": 1,
  "lib/tax-engine/transfer-land-holding-residence.ts": 5,
  "lib/tax-engine/transfer-land-rebuild-rate.ts": 1,
  "lib/tax-engine/transfer-split-land-residence.ts": 2,
  "lib/tax-engine/transfer-split-part-cause.ts": 8,
  "lib/calc/transfer-foreign-messages.ts": 1,
};

function walk(dir: string, out: string[], skipDir: RegExp = /^$/): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (!/node_modules|__tests__|\.next|^api$/.test(e.name) && !skipDir.test(toPosix(path.relative(ROOT, p)))) walk(p, out, skipDir);
    } else if (/\.tsx?$/.test(e.name)) out.push(p);
  }
  return out;
}

function literals(node: ts.Node): string[] {
  const res: string[] = [];
  const v = (n: ts.Node) => {
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) res.push(n.text);
    else if (ts.isTemplateExpression(n)) {
      res.push(n.head.text);
      n.templateSpans.forEach((s) => res.push(s.literal.text));
    }
    ts.forEachChild(n, v);
  };
  v(node);
  return res;
}

const devToken = (t: string) => DEV_TOKEN.some((re) => re.test(t));

/** `파일:줄` 집합 — 한 문장이 push와 속성으로 두 번 잡혀도 한 번으로 센다 */
function scanSinks(file: string): Set<string> {
  const text = fs.readFileSync(file, "utf8");
  const found = new Set<string>();
  if (!HAS_KOREAN.test(text)) return found;
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const rel = toPosix(path.relative(ROOT, file));
  const visit = (n: ts.Node) => {
    let args: readonly ts.Node[] | null = null;
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === "push" && SINK_NAME.test(n.expression.expression.getText(sf))) args = n.arguments;
    else if (ts.isVariableDeclaration(n) && n.initializer && ts.isIdentifier(n.name) && SINK_CONST.test(n.name.text)) args = [n.initializer];
    else if (ts.isPropertyAssignment(n) && SINK_PROP.test(n.name.getText(sf))) args = [n.initializer];
    if (args) {
      for (const a of args) {
        for (const t of literals(a)) {
          if (HAS_KOREAN.test(t) && devToken(t)) found.add(`${rel}:${sf.getLineAndCharacterOfPosition(a.getStart(sf)).line + 1}`);
        }
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return found;
}

function scanUi(file: string): Set<string> {
  const text = fs.readFileSync(file, "utf8");
  const found = new Set<string>();
  if (!HAS_KOREAN.test(text)) return found;
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const rel = toPosix(path.relative(ROOT, file));
  const visit = (n: ts.Node) => {
    let t: string | null = null;
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isJsxText(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) t = n.text;
    if (t && HAS_KOREAN.test(t) && !ts.isImportDeclaration(n.parent)) {
      const attr = ts.isJsxAttribute(n.parent) ? n.parent.name.getText(sf) : "";
      if (!SKIP_ATTR.test(attr) && devToken(t)) found.add(`${rel}:${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1}`);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return found;
}


/** 개발자 말투 — 문장 속에 있으면 사용자에게는 뜻이 없다. 외부 서비스 이름(법제처 Open API·키움 API)은 대상이 아니다. */
const INTERNAL_TERM = /엔진|sub-?lot|가드|폴백|UI에서|서버 (계산|엔진)|파싱|\blegacy\b|\boverride\b|Phase [0-9A-Z]\b|Case [A-Z]\b|\bfloor\b|\bswap\b|\bcapping\b|\bthumb\b|\bpro-rata\b|\bprefill\b|\bdropdown\b/;

/** 모든 한국어 문자열 리터럴·JSX 텍스트 중 내부 용어가 든 `파일:줄` */
function scanTerms(file: string): Set<string> {
  const text = fs.readFileSync(file, "utf8");
  const found = new Set<string>();
  if (!HAS_KOREAN.test(text) || !INTERNAL_TERM.test(text)) return found;
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const rel = toPosix(path.relative(ROOT, file));
  const visit = (n: ts.Node) => {
    let t: string | null = null;
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isJsxText(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) t = n.text;
    const hidden = t !== null && (ts.isImportDeclaration(n.parent) || ts.isLiteralTypeNode(n.parent) || (ts.isPropertyAssignment(n.parent) && n.parent.name === n) || ts.isComputedPropertyName(n.parent));
    if (t && HAS_KOREAN.test(t) && INTERNAL_TERM.test(t) && !hidden) found.add(`${rel}:${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1}`);
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return found;
}

/** lib의 개발자용 던지는 오류·내부 규칙 키 등 — 파일 → 허용 줄 수. 새로 늘리지 않는다. */
const TERM_BASELINE: Record<string, number> = {
  // appliedRules 규칙 키 — API 출력 값이다. 화면에는 `RuleBadges`의 RULE_LABEL이 사용자 말로 바꿔 보인다.
  "lib/tax-engine/stock-transfer/stock-classification.ts": 1,
  "lib/tax-engine/stock-transfer/stock-transfer-expenses.ts": 2,
  // 개발자용 던지는 오류(「단건 엔진을 직접 호출하지 마세요」) — 사용자 경로에 닿지 않는다.
  "lib/tax-engine/transfer-tax-carryover.ts": 1,
};

const byFile = (hits: Set<string>) => {
  const m: Record<string, number> = {};
  for (const h of hits) m[h.slice(0, h.lastIndexOf(":"))] = (m[h.slice(0, h.lastIndexOf(":"))] ?? 0) + 1;
  return m;
};

// 저장소 파일을 통째로 읽는 검사라 한 건에 3~5초다 — 전체 실행 부하에서 기본 5초를 넘겨 CI가 떨어졌다(2026-12-21 #4566, 5064ms).
const SCAN_TIMEOUT = 30_000;

describe("사용자 화면 문구에 개발자 식별자 금지 (전수 점검 가드)", () => {
  it("엔진·calc 고지 출구 — 기준선(검증 오류 문장)보다 늘지 않는다", () => {
    const files = [...walk(path.join(ROOT, "lib/tax-engine"), []), ...walk(path.join(ROOT, "lib/calc"), [])];
    const hits = new Set<string>();
    for (const f of files) scanSinks(f).forEach((h) => hits.add(h));
    const got = byFile(hits);
    const over = Object.entries(got).filter(([f, n]) => n > (BASELINE[f] ?? 0));
    expect(over.map(([f, n]) => `${f}: ${n}건(기준선 ${BASELINE[f] ?? 0}) — ${[...hits].filter((h) => h.startsWith(`${f}:`)).join(", ")}`)).toEqual([]);
  }, SCAN_TIMEOUT);

  it("화면 컴포넌트·페이지(app/api 제외) — 개발자 식별자 0건", () => {
    const files = [...walk(path.join(ROOT, "components"), []), ...walk(path.join(ROOT, "app"), [])];
    const hits = new Set<string>();
    for (const f of files) scanUi(f).forEach((h) => hits.add(h));
    expect([...hits]).toEqual([]);
  }, SCAN_TIMEOUT);


  it("[내부 용어] 화면 컴포넌트·페이지(app/api·admin·law 제외) — 0건", () => {
    const files = [...walk(path.join(ROOT, "components"), [], /^components\/admin$/), ...walk(path.join(ROOT, "app"), [], /^app\/law$/)];
    const hits = new Set<string>();
    for (const f of files) scanTerms(f).forEach((h) => hits.add(h));
    expect([...hits]).toEqual([]);
  }, SCAN_TIMEOUT);

  it("[내부 용어] lib의 문자열 — 기준선(개발자용 오류·규칙 키)보다 늘지 않는다", () => {
    const files = [...walk(path.join(ROOT, "lib/tax-engine"), [], /^lib\/tax-engine\/data$/), ...walk(path.join(ROOT, "lib/calc"), [])];
    const hits = new Set<string>();
    for (const f of files) scanTerms(f).forEach((h) => hits.add(h));
    const got = byFile(hits);
    const over = Object.entries(got).filter(([f, n]) => n > (TERM_BASELINE[f] ?? 0));
    expect(over.map(([f, n]) => `${f}: ${n}건(기준선 ${TERM_BASELINE[f] ?? 0}) — ${[...hits].filter((h) => h.startsWith(`${f}:`)).join(", ")}`)).toEqual([]);
  }, SCAN_TIMEOUT);

  it("[내부 용어] 구별력 — 옛 문구 모양을 잡는다", () => {
    for (const t of ["엔진이 자동 판정합니다", "위 sub-lot 기준", "200% 가드 산정", "일반 증여세 과세로 폴백", "UI에서 한 카드로", "서버 계산 후 표시", "Phase 2 예정", "Case A 4부분 안분", "(원 단위 floor)"]) expect(INTERNAL_TERM.test(t)).toBe(true);
    expect(INTERNAL_TERM.test("계산기가 자동으로 판정합니다")).toBe(false);
  });

  it("구별력 — 스캐너가 실제로 개발자 식별자를 잡는다(옛 문구 모양)", () => {
    expect(devToken("양도 주택의 regionCode 미제공 — isRegulatedArea 플래그 사용")).toBe(true);
    expect(devToken("undefined로 되돌리면 자동판정으로 복귀합니다.")).toBe(true);
    expect(devToken("주소(법정동코드)가 입력되지 않아 조정대상지역 여부를 입력값으로 판정했습니다")).toBe(false);
  });
});
