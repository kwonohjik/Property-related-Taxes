/**
 * anchor: §39①3호 전환주식 시점별 특수관계 토글 — ⑤ 화면 · ④ API 변환 · ③ 이력 복원 · ⑧↔⑫ 정합 · ④⑫⑭ 왕복
 *
 * 사용자 결정(2026-12-03): 특수관계를 시점마다 따로 판정한다.
 * 계획서 `docs/00-pm/convertible-stock-leg-relation-toggle.plan.md` §5·§7.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { ConvertibleStockFields } from "@/components/calc/deemed-gift/convertible-stock-form";
import { INITIAL_DEEMED, type DeemedFormState } from "@/components/calc/deemed-gift/shared";
import { buildDeemedGiftInput } from "@/lib/calc/gift-deemed-api";
import { validateDeemedInput } from "@/lib/calc/gift-deemed-validate";
import { deemedGiftInputSchema } from "@/lib/validators/gift-deemed-input";
import { calcDeemedGift } from "@/lib/tax-engine/gift-deemed/router";
import { extractInlineLawRefs } from "@/lib/utils/law-url";

afterEach(cleanup);

/** 계획서 A10 — 고가 다목. 두 시점 ON 3,334,000 · 발행 OFF 13,334,000 · 전환 OFF 0 */
function htForm(over: Partial<DeemedFormState> = {}): DeemedFormState {
  return {
    ...INITIAL_DEEMED,
    type: "convertible_stock",
    giftDate: "2025-03-15",
    csIssuanceDate: "2017-03-02",
    csDirection: "high",
    csSubType: "third_party",
    csConvPrePrice: "10000", csConvPreShares: "100000", csConvNewPrice: "30000",
    csConvIssuedShares: "50000", csConvForfeitedShares: "10000",
    csConvRelatedAcquiredShares: "5000", csConvRatioDenomShares: "50000",
    csIssuePrePrice: "10000", csIssuePreShares: "100000", csIssueNewPrice: "25000",
    csIssueIssuedShares: "50000", csIssueForfeitedShares: "10000",
    csIssueRelatedAcquiredShares: "5000", csIssueRatioDenomShares: "50000",
    ...over,
  };
}

function wire(form: DeemedFormState) {
  return JSON.parse(JSON.stringify(buildDeemedGiftInput(form))) as Record<string, unknown> & {
    atConversion: Record<string, unknown>;
    atIssuance: Record<string, unknown>;
  };
}

function viaPipeline(form: DeemedFormState) {
  const parsed = deemedGiftInputSchema.safeParse(wire(form));
  if (!parsed.success) throw new Error(parsed.error.message);
  return calcDeemedGift(parsed.data as Parameters<typeof calcDeemedGift>[0]);
}

describe("[CSR] 전환주식 시점별 특수관계 배선", () => {
  it("[CSR-1] ⑤ 고가 — 두 시점 토글이 켜진 채 보이고 특수관계 칸이 보인다", () => {
    render(<ConvertibleStockFields form={htForm()} set={() => {}} />);
    expect(screen.getByTestId("cs-conv-has-related")).toBeInTheDocument();
    expect(screen.getByTestId("cs-issue-has-related")).toBeInTheDocument();
    expect(screen.getAllByText("분모 신주수")).toHaveLength(2);
    expect(screen.queryByTestId("cs-issue-no-related-warning")).toBeNull();
    expect(screen.queryByTestId("cs-relation-na-note")).toBeNull();
  });

  it("[CSR-2] ⑤ 발행 OFF — 발행 시점 칸만 숨기고 경고를 띄운다 (Q-9·Q-11)", () => {
    render(<ConvertibleStockFields form={htForm({ csIssueHasRelated: false })} set={() => {}} />);
    expect(screen.getAllByText("분모 신주수")).toHaveLength(1);
    expect(screen.getByTestId("cs-issue-no-related-warning")).toBeInTheDocument();
  });

  it("[CSR-3] ⑤ 저가 나목 — 토글이 보이고 OFF면 네 칸을 숨긴다", () => {
    const low = { csDirection: "low" as const, csSubType: "no_realloc" as const };
    render(<ConvertibleStockFields form={htForm({ ...low, csConvHasRelated: false })} set={() => {}} />);
    expect(screen.getByTestId("cs-conv-has-related")).toBeInTheDocument();
    expect(screen.getAllByText("균등증자 가정 증가주식수")).toHaveLength(1);
    expect(screen.getAllByText("증자 후 발행주식총수")).toHaveLength(1);
  });

  it("[CSR-4] ⑤ 저가 가목 — 토글 없이 안내 한 줄 (Q-8)", () => {
    render(<ConvertibleStockFields form={htForm({ csDirection: "low", csSubType: "forfeited_realloc" })} set={() => {}} />);
    expect(screen.queryByTestId("cs-conv-has-related")).toBeNull();
    expect(screen.queryByTestId("cs-issue-has-related")).toBeNull();
    expect(screen.getByTestId("cs-relation-na-note")).toBeInTheDocument();
  });

  it("[CSR-4b] ⑤ 토글 법령 배지 = 상증령 §29② (「」로 감싸면 기본 법 상증법으로 오귀속)", () => {
    render(<ConvertibleStockFields form={htForm()} set={() => {}} />);
    const text = screen.getByTestId("cs-issue-has-related").textContent ?? "";
    const desc = text.slice(text.indexOf("이 시점의 사실로"));
    const refs = extractInlineLawRefs(desc, "상증법");
    expect(refs.map((r) => r.legalBasis)).toEqual(["상속세및증여세법 시행령 §29②"]);
  });

  it("[CSR-5] ④ ON — 플래그 키가 없고 특수관계 칸을 싣는다", () => {
    const b = wire(htForm());
    expect("relatedAtConversion" in b).toBe(false);
    expect("relatedAtIssuance" in b).toBe(false);
    expect(b.atIssuance.relatedAcquiredShares).toBe(5000);
  });

  it("[CSR-6] ④ 발행 OFF — `relatedAtIssuance:false`만 싣고 그 시점 특수관계 칸은 보내지 않는다", () => {
    const b = wire(htForm({ csIssueHasRelated: false }));
    expect(b.relatedAtIssuance).toBe(false);
    expect("relatedAtConversion" in b).toBe(false);
    expect(b.atIssuance.relatedAcquiredShares).toBeUndefined();
    expect(b.atIssuance.ratioDenomShares).toBeUndefined();
    expect(b.atConversion.relatedAcquiredShares).toBe(5000);
  });

  it("[CSR-7] ④ 저가 가목에 남은 false — 아무것도 싣지 않는다 (Q-5)", () => {
    const b = wire(htForm({ csDirection: "low", csSubType: "forfeited_realloc", csIssueHasRelated: false, csConvHasRelated: false }));
    expect("relatedAtConversion" in b).toBe(false);
    expect("relatedAtIssuance" in b).toBe(false);
  });

  it("[CSR-8] ③ 구 이력(키 없음) 복원 — 두 플래그는 true", () => {
    const { csConvHasRelated: _a, csIssueHasRelated: _b, ...old } = htForm();
    const restored: DeemedFormState = { ...INITIAL_DEEMED, ...JSON.parse(JSON.stringify(old)) };
    expect(restored.csConvHasRelated).toBe(true);
    expect(restored.csIssueHasRelated).toBe(true);
  });

  it.each([
    ["두 시점 ON", {}, 3_334_000],
    ["발행 OFF · 숨긴 칸은 비움", { csIssueHasRelated: false, csIssueRelatedAcquiredShares: "", csIssueRatioDenomShares: "" }, 13_334_000],
    ["발행 OFF · 숨긴 칸에 stale 값(분자 > 분모)", { csIssueHasRelated: false, csIssueRelatedAcquiredShares: "99999", csIssueRatioDenomShares: "1" }, 13_334_000],
    ["전환 OFF", { csConvHasRelated: false }, 0],
  ] as const)("[CSR-9] ⑧ 통과 → ④⑫⑭ 왕복: %s → %d", (_l, over, value) => {
    const form = htForm(over);
    expect(validateDeemedInput(form)).toBeNull();
    expect(viaPipeline(form).deemedGiftValue).toBe(value);
  });

  it("[CSR-10] 전환 OFF — 최상위 사유가 전환 시점 특수관계 없음 (Q-4)", () => {
    const r = viaPipeline(htForm({ csConvHasRelated: false }));
    expect(r.exclusionReason).toMatch(/전환 시점 특수관계 없음/);
  });

  // ⑧↔⑫ 격자 — ⑧이 통과시키는 폼은 ⑫도 통과해야 한다(UI 통과 ↔ API 400 모순 금지).
  it("[CSR-11] ⑧↔⑫ 격자 — ⑧ 통과 ⇒ ⑫ 통과", () => {
    const dirs = ["low", "high"] as const;
    const subs = ["forfeited_realloc", "no_realloc", "third_party", "excess"] as const;
    const flags = [true, false] as const;
    const vals = ["", "0", "5000"] as const;
    let checked = 0;
    const bad: string[] = [];
    for (const d of dirs) for (const s of subs) for (const fc of flags) for (const fi of flags) for (const rel of vals) for (const den of vals) {
      const form = htForm({
        csDirection: d, csSubType: s, csConvHasRelated: fc, csIssueHasRelated: fi,
        csConvRelatedAcquiredShares: rel, csIssueRelatedAcquiredShares: rel,
        csConvRatioDenomShares: den === "5000" ? "60000" : den, csIssueRatioDenomShares: den === "5000" ? "60000" : den,
        csConvEqualIssueShares: den === "5000" ? "60000" : den, csIssueEqualIssueShares: den === "5000" ? "60000" : den,
        csConvPostHeldShares: rel, csIssuePostHeldShares: rel,
        csConvPostTotalShares: den === "5000" ? "200000" : den, csIssuePostTotalShares: den === "5000" ? "200000" : den,
      });
      if (validateDeemedInput(form) !== null) continue;
      checked++;
      const parsed = deemedGiftInputSchema.safeParse(wire(form));
      if (!parsed.success) bad.push(`${d}/${s}/${fc}/${fi}/${rel}/${den}: ${parsed.error.issues[0]?.message}`);
    }
    expect(bad).toEqual([]);
    expect(checked).toBeGreaterThan(20);
  });
});
