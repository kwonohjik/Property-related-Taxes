/**
 * §45의3 Act 단계 회귀 가드 — 근거 단일 소스(GIFT_RULING) · ⑭ 게이트 단일 술어 소스 스캔(T-g1) · 관계 ≥5건 접힘 · 같은 미적용 사유 합침 ·
 * 수혜법인 제외 결과의 톤 · ⑭4호 보유비율 hint.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { toPosix } from "@/__tests__/_helpers/posix-path";
import { RelatedCorpFields } from "@/components/calc/deemed-gift/related-corp-form";
import { DeemedGiftResultView } from "@/components/calc/results/DeemedGiftResultView";
import { RelatedCorpResultSection } from "@/components/calc/results/RelatedCorpResultSection";
import { INITIAL_DEEMED, makeRcSalesRow, makeRcShareholderRow, type DeemedFormState } from "@/components/calc/deemed-gift/deemed-form-state";
import { calcRelatedCorpGift } from "@/lib/tax-engine/gift-deemed/related-corp";
import { GIFT_RULING } from "@/lib/tax-engine/legal-codes/inheritance-gift";
import type { DeemedGiftResult, RelatedCorpInput } from "@/lib/tax-engine/gift-deemed/types";
import { bookCase1, r } from "../tax-engine/gift-deemed/_fixtures/related-corp-per-relation-cases";

afterEach(cleanup);
const calc = (input: RelatedCorpInput) => calcRelatedCorpGift(input) as DeemedGiftResult;

// ── 근거 단일 소스 ───────────────────────────────────────────────────────────
describe("해석례 표기는 GIFT_RULING 상수와 같다 (리터럴 금지)", () => {
  const salesRow = (over: Partial<ReturnType<typeof makeRcSalesRow>>) => ({ ...makeRcSalesRow("s1"), name: "특관", salesAmountStr: "1000000000", isRelated: true, ...over });
  const base = (row: ReturnType<typeof makeRcSalesRow>, over: Partial<DeemedFormState> = {}): DeemedFormState => ({
    ...INITIAL_DEEMED,
    type: "related_corp",
    giftDate: "2025-12-31",
    rcShareholders: [{ ...makeRcShareholderRow("sh1"), name: "갑", relation: "self", directRatioPctStr: "100" }],
    rcSalesPartners: [row],
    ...over,
  });

  it("특수관계 hint=RC_PARTIAL_YEAR · ⑩3호 hint·안내=RC_HOLDING_RATIO·RC_REMAINDER", () => {
    const { container } = render(<RelatedCorpFields form={base(salesRow({ exclusionTypes: ["sec10_3"] }))} set={() => {}} />);
    const text = container.textContent ?? "";
    expect(text).toContain(GIFT_RULING.RC_PARTIAL_YEAR);
    expect(text).toContain(GIFT_RULING.RC_HOLDING_RATIO);
    expect(text).toContain(GIFT_RULING.RC_REMAINDER);
    // 옛 표기(상수와 다른 «(재산세제과-4, 2016.1.4.)» 형태)는 없다
    expect(text).not.toContain("(재산세제과-4, 2016.1.4.)");
    expect(text).not.toContain("(서면법규과-1487, 2012.12.14.)");
  });

  it("⑭ 보유비율 hint — 2호는 재산세제과-4, 4호는 «2호·3호만 명시 · 같은 해석 준용 · 확인 필요»", () => {
    const via = { id: "x", corpShareholderId: "c1", stakeInBeneficiaryPctStr: "", distributableProfitStr: "", owners: [] };
    const shareholders = [{ ...makeRcShareholderRow("c1"), isCorporate: true }, { ...makeRcShareholderRow("sh1"), name: "갑", directRatioPctStr: "10" }];
    const link = { viaRowId: "x", stakePctStr: "", facts: {} } as never;
    const t2 = render(<RelatedCorpFields form={base(salesRow({ sec14n2: link }), { rcShareholders: shareholders, rcIntermediaryCorps: [via] as never })} set={() => {}} />).container.textContent ?? "";
    cleanup();
    const t4 = render(<RelatedCorpFields form={base(salesRow({ sec14n4: link }), { rcShareholders: shareholders, rcIntermediaryCorps: [via] as never })} set={() => {}} />).container.textContent ?? "";
    expect(t2).toContain(`지주회사가 이 매출처를 직접 보유하는 비율과 간접 보유하는 비율의 합계 (${GIFT_RULING.RC_HOLDING_RATIO})`);
    expect(t4).toContain(`${GIFT_RULING.RC_HOLDING_RATIO}은 ⑭2호·3호만 명시, 4호는 같은 해석 준용(확인 필요)`);
    expect(t4).not.toContain("해석례는 확보하지 못했습니다");
  });
});

// ── T-g1 소스 스캔 ───────────────────────────────────────────────────────────
describe("T-g1 ⑭ 게이트는 단일 술어 — 인라인 `exclusionTypes…length === 0` 재도입 금지", () => {
  function walk(dir: string, out: string[] = []): string[] {
    for (const name of readdirSync(dir)) {
      const p = toPosix(join(dir, name));
      if (statSync(p).isDirectory()) walk(p, out);
      else if (/\.(ts|tsx)$/.test(p)) out.push(p);
    }
    return out;
  }
  const files = [...walk("lib"), ...walk("components")];
  const lines = files.flatMap((f) => readFileSync(f, "utf-8").split("\n").map((text, i) => ({ f, n: i + 1, text })));
  const mentions = (t: string) => /\b(exclusionTypes|rowTypes)\b/.test(t);

  it("exclusionTypes·rowTypes의 길이를 0과 «같다/비어 있다»로 보는 인라인 게이트가 lib·components에 0건이다", () => {
    const bad = lines.filter(({ text }) => mentions(text) && /length\)?\s*(===|==)\s*0|\?\?\s*0\)\s*(===|==)\s*0|!\s*\w*(exclusionTypes|rowTypes)\w*\.length\b/.test(text) && !/^\s*(\/\/|\*)/.test(text));
    expect(bad.map((x) => `${x.f}:${x.n} ${x.text.trim()}`)).toEqual([]);
  });

  it("«길이 > 0»(⑩ 호가 있다) 표기는 허용 목록에만 있다 — 표시용 라벨·⑩ 유형 전송, 그리고 isRcSec14Candidate를 통과한 루프 안", () => {
    const positive = lines.filter(({ text }) => mentions(text) && /length\)?\s*(\?\?\s*0\)\s*)?>\s*0/.test(text) && !/^\s*(\/\/|\*)/.test(text));
    const where = positive.map((x) => `${x.f}`);
    // ④ api: ⑩ 호 «전송» 자체(`exclusionTypes: row.isRelated && rowTypes.length > 0 ? rowTypes : undefined`) — ⑭ 게이트가 아니다
    // relations.ts: 두 곳 모두 `evals`(= isRcSec14Candidate 통과 매출처) 루프 안의 표시·각주용
    expect([...new Set(where)].sort()).toEqual(["lib/calc/gift-deemed-api-phase3.ts", "lib/tax-engine/gift-deemed/related-corp-relations.ts"]);
    const rel = readFileSync("lib/tax-engine/gift-deemed/related-corp-relations.ts", "utf-8");
    const loopStart = rel.indexOf("if (!isRcSec14Candidate(p)) continue;");
    expect(loopStart).toBeGreaterThan(0);
    for (const x of positive.filter((y) => y.f.endsWith("related-corp-relations.ts"))) {
      const offset = rel.split("\n").slice(0, x.n - 1).join("\n").length;
      expect(offset).toBeGreaterThan(loopStart);
    }
  });

  it("⑭ 게이트 소비처는 전부 단일 술어를 쓴다 — 엔진·⑫·⑧·④·⑤", () => {
    const uses = (f: string, re: RegExp) => expect(readFileSync(f, "utf-8")).toMatch(re);
    uses("lib/tax-engine/gift-deemed/related-corp-relations.ts", /isRcSec14Candidate\(p\)/);
    uses("lib/tax-engine/gift-deemed/related-corp-sec14-notices.ts", /isRcSec14Candidate\(p\)/);
    uses("lib/validators/gift-deemed-input-rc-refines.ts", /isRcSec14Candidate\(/);
    uses("lib/calc/gift-deemed-validate-phase3.ts", /isRcSec14Visible\(row\)/);
    uses("lib/calc/gift-deemed-api-phase3.ts", /isRcSec14Visible\(row\)/);
    uses("components/calc/deemed-gift/related-corp-form.tsx", /isRcSec14Visible\(row\)/);
    uses("lib/calc/gift-deemed-rc-graph-gate.ts", /isRcSec14Candidate\(/);
  });
});

// ── 관계 ≥5건 접힘 · 같은 미적용 사유 합침 ─────────────────────────────────────
/** 甲이 N개 간접출자법인(각 직접 8%·甲 40%)을 통해서만 출자 — 관계 N건(직접 0). 매출처 P에 ⑭2호 선언 OFF(미확인 → 모든 관계에서 같은 미적용 사유) */
function nCorps(n: number): RelatedCorpInput {
  const ids = Array.from({ length: n }, (_, i) => `N${i + 1}`);
  return {
    fiscalYearEndDate: "2025-12-31",
    enterpriseSize: "large",
    totalSales: 10_000_000_000,
    preTaxAdjOperatingIncome: 1_000_000_000,
    taxableIncome: 1_000_000_000,
    corporateTaxNet: 0,
    shareholders: [
      { id: "k", name: "甲", relation: "self", directRatio: r(0), isCorporate: false },
      ...ids.map((id) => ({ id, name: id, relation: "other" as const, directRatio: r(8), isCorporate: true })),
      { id: "z", name: "기타", relation: "other", directRatio: r(100 - 8 * n), isCorporate: false },
    ],
    intermediaryCorps: ids.map((id) => ({ corpShareholderId: id, stakeInBeneficiary: r(8), owners: [{ individualId: "k", ratio: r(40) }] })),
    salesPartners: [
      { id: "p", name: "P", salesAmount: 4_000_000_000, isRelated: true, sec14n2: { viaCorpShareholderId: "N1", stakeInPartner: r(40), facts: { holdingCompany: false } } },
      { id: "x", name: "X", salesAmount: 6_000_000_000, isRelated: false },
    ],
  };
}

describe("출자관계 상세 접힘 — 관계 ≥5건이면 기본 접힘(인쇄는 항상 펼침), ≤4건이면 펼침", () => {
  const detailWrap = (n: number) => {
    const { getByTestId } = render(<RelatedCorpResultSection result={calc(nCorps(n))} />);
    return getByTestId("rc-relation-detail-0-0").parentElement!.className;
  };
  it("관계 4건 → 펼침(block, hidden 없음)", () => {
    const cls = detailWrap(4);
    expect(cls).toContain("block");
    expect(cls).not.toContain("hidden");
  });
  it("관계 5건 → 접힘(hidden) 하되 print:block으로 인쇄 시 자동 펼침 — DOM에는 남는다", () => {
    const cls = detailWrap(5);
    expect(cls).toContain("hidden");
    expect(cls).toContain("print:block");
  });
});

describe("같은 미적용 사유는 한 줄로 합친다 (관계가 많을 때 줄 폭주 방지 — 표시 전용)", () => {
  it("관계 5건 모두 ⑭2호 «요건 확인 미완» → «모든 출자관계 — ⑭2호 미적용» 1줄(관계별 줄 없음)", () => {
    const { container, getByTestId } = render(<RelatedCorpResultSection result={calc(nCorps(5))} />);
    expect(getByTestId("rc-sec14-skip-0-0-2").textContent).toContain("모든 출자관계 — ⑭2호 미적용");
    expect(container.querySelectorAll('[data-testid^="rc-sec14-skip-0-0-2"]')).toHaveLength(1);
  });
});

// ── 수혜법인 제외 결과 톤 ────────────────────────────────────────────────────
describe("수혜법인 제외(beneficiaryExcluded) — 파란 박스가 사유를 전하고 붉은 「증여세 미적용」 문단은 없다", () => {
  const view = (result: DeemedGiftResult) => render(<DeemedGiftResultView result={result} onToGiftTax={() => {}} />);

  it("토글 ON: sky 박스 + 시기 안내 · 붉은 deemed-exclusion 없음", () => {
    const res = calc({ ...bookCase1(), beneficiaryForeignExcluded: true });
    expect(res.beneficiaryExcluded).toBe(true);
    const { queryByTestId, getByTestId } = view(res);
    expect(getByTestId("rc-beneficiary-excluded-notice").textContent).toContain("수혜법인에서 제외되는 법인입니다");
    expect(getByTestId("rc-beneficiary-excluded-band").textContent).toContain("간접 소유");
    expect(queryByTestId("deemed-exclusion")).toBeNull();
  });

  it("다른 증여의제 «미적용»(과세요건 미충족)의 붉은 문단은 그대로 렌더된다 (불변)", () => {
    const res = calc({ ...bookCase1(), salesPartners: [{ id: "x", name: "비특수", salesAmount: 20_000_000_000, isRelated: false }] });
    expect(res.applied).toBe(false);
    expect(res.beneficiaryExcluded).toBeUndefined();
    const { getByTestId } = view(res);
    expect(getByTestId("deemed-exclusion").textContent).toContain("증여세 미적용");
    expect(getByTestId("deemed-exclusion").className).toContain("rose");
  });

  it("행위시법 차단(eraBlocked)도 종전 붉은 문단 그대로", () => {
    const res = calc({ ...bookCase1(), fiscalYearEndDate: "2017-12-31" });
    const { getByTestId } = view(res);
    expect(getByTestId("deemed-exclusion").textContent).toContain("증여세 미적용");
  });
});
