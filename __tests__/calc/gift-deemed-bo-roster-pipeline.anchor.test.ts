/**
 * §45의4 주주 명부 — 폼 → ④ API 변환 → ⑫ Zod → 엔진, 그리고 ⑧(화면 검증)·⑫(서버 검증)가 같은 입력을 같은 판정으로 막는가.
 * 사례: 국세청 2026 신고안내 사례 1(김일감 직접 40 + ㈜반포 경유 4 = 44, 지배주주등 78).
 */
import { describe, it, expect } from "vitest";
import { validateDeemedInput } from "@/lib/calc/gift-deemed-validate";
import { buildDeemedGiftInput } from "@/lib/calc/gift-deemed-api";
import { deemedGiftInputSchema } from "@/lib/validators/gift-deemed-input";
import { calcDeemedGift } from "@/lib/tax-engine/gift-deemed/router";
import { INITIAL_DEEMED, type DeemedFormState } from "@/components/calc/deemed-gift/shared";
import type { RcIntermediaryRow, RcShareholderRow } from "@/components/calc/deemed-gift/deemed-form-rows";
import type { DeemedGiftInput } from "@/lib/tax-engine/gift-deemed/types";

const sh = (id: string, name: string, relation: string, pct: string, isCorporate = false): RcShareholderRow => ({
  id,
  name,
  relation: isCorporate ? "other" : relation,
  directRatioPctStr: pct,
  isCorporate,
  dividendFromBeneficiaryStr: "",
});
const node = (id: string, corpId: string, stake: string, owners: [string, string][], extra: Partial<RcIntermediaryRow> = {}): RcIntermediaryRow => ({
  id,
  corpShareholderId: corpId,
  stakeInBeneficiaryPctStr: stake,
  distributableProfitStr: "",
  owners: owners.map(([individualId, ratioPctStr]) => ({ individualId, ratioPctStr, dividendIncomeStr: "" })),
  ...extra,
});

const FORM: DeemedFormState = {
  ...INITIAL_DEEMED,
  type: "business_opportunity",
  giftDate: "2025-12-31",
  boProviderRelated: true,
  boProvisionMethodMet: true,
  boDivisionProfit: "2850000000",
  boCorpTaxComputed: "350000000",
  boCorpTaxCredits: "10000000",
  boCorpIncome: "2200000000",
  boShowDividend: true,
  boDividendIncome: "205650000",
  boDistributableProfit: "2000000000",
  boRatioInputMode: "roster",
  boRosterHolders: [sh("kim", "김일감", "self", "40"), sh("jung", "정배우", "relative", "30"), sh("banpo", "㈜반포", "other", "10", true), sh("etc", "기타", "other", "20")],
  boRosterCorps: [node("n1", "banpo", "10", [["kim", "40"], ["jung", "40"]])],
  boRosterDoneeId: "kim",
};

/** ⑧ 결과와 ⑫ 결과를 함께 — 둘 다 통과하거나 둘 다 막아야 한다 */
function both(form: DeemedFormState) {
  const ui = validateDeemedInput(form);
  const z = deemedGiftInputSchema.safeParse(buildDeemedGiftInput(form));
  return { ui, zOk: z.success };
}

describe("§45의4 주주 명부 파이프라인", () => {
  it("BP-RO1 폼 → API → Zod → 엔진 = 책자 ㉗ 2,536,350,000 · 비율 44%(직접 40 + 간접 4) · 지배주주등 78%", () => {
    expect(validateDeemedInput(FORM)).toBeNull();
    const parsed = deemedGiftInputSchema.safeParse(buildDeemedGiftInput(FORM));
    expect(parsed.success).toBe(true);
    const r = calcDeemedGift(parsed.data as unknown as DeemedGiftInput);
    expect(r.deemedGiftValue).toBe(2_536_350_000);
    const form = r.businessOpportunityDetail?.form;
    expect(form?.doneeRatio).toEqual({ numer: 11, denom: 25 });
    expect(form?.roster?.group).toEqual({ numer: 39, denom: 50 });
    expect(form?.roster?.paths[0].personName).toBe("김일감");
  });

  it("BP-RO2 명부 모드에서는 직접 입력 비율 3칸이 비어 있어도 통과하고 값은 쓰지 않는다", () => {
    const f = { ...FORM, boDoneeRatioPct: "99", boGroupRatioPct: "99", boDoneeIndirectRatioPct: "99" };
    expect(validateDeemedInput(f)).toBeNull();
    const body = buildDeemedGiftInput(f) as unknown as { roster?: unknown; groupRatio: { numer: number; denom: number } };
    expect(body.roster).toBeDefined();
    expect(body.groupRatio).toEqual({ numer: 39, denom: 50 });
  });

  it("BP-RO3 직접 입력 모드(또는 옛 저장분 — 필드 없음)면 명부를 싣지 않는다", () => {
    const direct = { ...FORM, boRatioInputMode: "direct" as const, boDoneeRatioPct: "44", boGroupRatioPct: "78" };
    expect(buildDeemedGiftInput(direct)).not.toHaveProperty("roster");
    const legacy = { ...direct } as Partial<DeemedFormState>;
    delete legacy.boRatioInputMode;
    expect(buildDeemedGiftInput(legacy as DeemedFormState)).not.toHaveProperty("roster");
    expect(validateDeemedInput(legacy as DeemedFormState)).toBeNull();
  });

  it("BP-RO4 직접 입력 모드에서 비율 칸이 비면 종전대로 막는다", () => {
    expect(validateDeemedInput({ ...FORM, boRatioInputMode: "direct" })).toContain("수증자의 주식보유비율");
  });

  it("BP-RO5 다층 — 상위 전용 법인 H(→ A 50%, 김일감 보유 40%)를 거친 간접보유", () => {
    const f: DeemedFormState = {
      ...FORM,
      boRosterHolders: [sh("kim", "김일감", "self", "10"), sh("a", "A", "other", "30", true), sh("etc", "기타", "other", "60")],
      boRosterCorps: [
        node("na", "a", "30", [["kim", "50"]], { corpOwners: [{ upperRowId: "nh", ratioPctStr: "50" }] }),
        node("nh", "nh", "0", [["kim", "40"]], { upperOnly: true, name: "H" }),
      ],
    };
    expect(validateDeemedInput(f)).toBeNull();
    const r = calcDeemedGift(deemedGiftInputSchema.parse(buildDeemedGiftInput(f)) as unknown as DeemedGiftInput);
    // 김일감: 직접 10 + A 50%×30% = 15 + H 40%×A 50%×30% = 6 → 31%
    expect(r.businessOpportunityDetail?.form?.doneeRatio).toEqual({ numer: 31, denom: 100 });
    expect(r.businessOpportunityDetail?.form?.roster?.paths.map((p) => p.chain.map((c) => c.name))).toEqual([["A"], ["H", "A"]]);
  });
});

describe("§45의4 주주 명부 ⑧ ↔ ⑫ 같은 판정", () => {
  const withHolders = (fn: (h: RcShareholderRow[]) => RcShareholderRow[]) => ({ boRosterHolders: fn(FORM.boRosterHolders) });
  it.each([
    ["지배주주 본인 0명", withHolders((h) => h.map((r) => (r.id === "kim" ? { ...r, relation: "relative" } : r))), "지배주주(본인)"],
    ["지배주주 본인 2명", withHolders((h) => h.map((r) => (r.id === "jung" ? { ...r, relation: "self" } : r))), "지배주주(본인)"],
    ["수증자가 해당 없음", { boRosterDoneeId: "etc" }, "지배주주 또는 친족"],
    ["직접지분 합계 100% 초과", withHolders((h) => h.map((r) => (r.id === "etc" ? { ...r, directRatioPctStr: "60" } : r))), "100%를 넘습니다"],
    ["법인 지분이 노드와 다름", { boRosterCorps: [node("n1", "banpo", "5", [["kim", "40"]])] }, "같아야 합니다"],
    ["소유주가 법인", { boRosterCorps: [node("n1", "banpo", "10", [["banpo", "40"]])] }, "개인 주주"],
  ] as const)("%s → 둘 다 막는다", (_n, patch, msg) => {
    const r = both({ ...FORM, ...(patch as Partial<DeemedFormState>) });
    expect(r.ui).toContain(msg);
    expect(r.zOk).toBe(false);
  });

  it("수증자 미선택 → 둘 다 막는다", () => {
    const r = both({ ...FORM, boRosterDoneeId: "" });
    expect(r.ui).toContain("수증자");
    expect(r.zOk).toBe(false);
  });

  it("빈칸(직접지분)은 ⑧만 막는다 — API는 빈칸을 0으로 보낸다", () => {
    const f = { ...FORM, boRosterHolders: FORM.boRosterHolders.map((r) => (r.id === "etc" ? { ...r, directRatioPctStr: "" } : r)) };
    const r = both(f);
    expect(r.ui).toContain("직접지분율을 입력하세요");
    expect(r.zOk).toBe(true);
  });

  it("⑫ 단독 — 전송된 비율이 멀쩡해도 명부가 어긋나면 서버가 막는다(조작된 요청)", () => {
    const body = buildDeemedGiftInput(FORM) as unknown as { roster: { doneeId: string } };
    expect(deemedGiftInputSchema.safeParse(body).success).toBe(true);
    const bad = { ...body, roster: { ...body.roster, doneeId: "" } };
    const z = deemedGiftInputSchema.safeParse(bad);
    expect(z.success).toBe(false);
    expect(JSON.stringify(z.error?.issues)).toContain("주주 명부");
  });

  it("법인주주 행에 남아 있는 관계 값(개인이었던 흔적)은 합계·본인 수에 들어가지 않는다", () => {
    const f = { ...FORM, boRosterHolders: FORM.boRosterHolders.map((r) => (r.id === "banpo" ? { ...r, relation: "self" } : r)) };
    expect(validateDeemedInput(f)).toBeNull();
    const body = buildDeemedGiftInput(f) as unknown as { groupRatio: { numer: number; denom: number } };
    expect(body.groupRatio).toEqual({ numer: 39, denom: 50 });
  });

  it("빈 주주 명부 → ⑧ 차단", () => {
    expect(validateDeemedInput({ ...FORM, boRosterHolders: [], boRosterCorps: [] })).toContain("주주 명부");
  });

  it("지배주주등 합계 30% 미만이면 엔진이 과세 제외로 계산한다(차단 아님)", () => {
    const f: DeemedFormState = {
      ...FORM,
      boRosterHolders: [sh("kim", "김일감", "self", "20"), sh("etc", "기타", "other", "80")],
      boRosterCorps: [],
    };
    expect(validateDeemedInput(f)).toBeNull();
    const r = calcDeemedGift(deemedGiftInputSchema.parse(buildDeemedGiftInput(f)) as unknown as DeemedGiftInput);
    expect(r.applied).toBe(false);
  });
});
