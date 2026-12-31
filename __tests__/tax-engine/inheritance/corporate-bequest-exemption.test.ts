/**
 * 영리법인 유증 §3의2① 면제·②지분상당액 (부표 5 ⑤·⑪) — 엔진 배부 경로.
 *
 * 계획서: docs/00-pm/inheritance-corporate-bequest-exemption.plan.md
 *
 * 근거(KoreanLaw 2026-11-30): 상증법 §3의2①② · 상증령 §3①② ·
 *   별지 9호 부표 5 작성방법 2(④ = 분여·유증 재산가액)·3(⑤ = ④ 기준 령 §3① 비율 세액)·6(⑪).
 *
 * ★ Pre-Do anchor — C-1·C-2·C-5·C-6은 수정 전 실패(면제 미발동·상속인 전액 배부)를 확보한다.
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type {
  InheritanceTaxInput,
  Heir,
  EstateItem,
  PriorGift,
  ShareholderInfo,
} from "@/lib/tax-engine/types/inheritance-gift.types";

const DEATH = "2026-06-01";

const SH_GAP_EUL: ShareholderInfo[] = [
  { id: "gap", relation: "heir", heirRef: "gap", name: "갑", shareRatio: 0.4 },
  { id: "eul", relation: "lineal_descendant_of_heir", name: "을", shareRatio: 0.3 },
];

const GAP: Heir = { id: "gap", relation: "child", name: "갑", birthDate: "1970-01-01", isHeir: true };
const corp = (id: string, shareholders: ShareholderInfo[] = SH_GAP_EUL, isForProfit = true): Heir => ({
  id,
  relation: "corporate",
  name: `법인${id}`,
  isHeir: false,
  isForProfit,
  shareholders,
});

function land(id: string, value: number, allocs: { heirId: string; amount: number }[]): EstateItem {
  return { id, category: "real_estate_land", name: `토지${id}`, marketValue: value, heirAllocations: allocs };
}

/** 화면 경로와 같게 §24 「상속인 외 유증액」을 영리법인 배분 합으로 넣는다(section24-bequest). */
function input(heirs: Heir[], estateItems: EstateItem[], over: Partial<InheritanceTaxInput> = {}): InheritanceTaxInput {
  const nonHeirIds = new Set(heirs.filter((h) => h.relation === "corporate").map((h) => h.id));
  const legatee = estateItems
    .flatMap((i) => i.heirAllocations ?? [])
    .filter((a) => nonHeirIds.has(a.heirId))
    .reduce((s, a) => s + a.amount, 0);
  return {
    decedentType: "resident",
    deathDate: DEATH,
    estateItems,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    preGiftsWithin10Years: [],
    heirs,
    deductionInput: { heirs, deathDate: DEATH, legateeAmountNonHeir: legatee || undefined },
    creditInput: { isFiledOnTime: true },
    ...over,
  };
}

describe("영리법인 유증 §3의2② — 교재 사례 (C-1)", () => {
  // 토지 5억 전부 (주)대한 유증 · 상속인 갑(받은 재산 0) · 장례비 최소 500만 → 과세표준 4.95억 · 산출세액 8,900만
  const heirs = [GAP, corp("daehan")];
  const r = calcInheritanceTax(input(heirs, [land("e1", 500_000_000, [{ heirId: "daehan", amount: 500_000_000 }])]));

  it("C-1a 전제: 과세표준 495,000,000 · 산출세액 89,000,000", () => {
    expect(r.taxBase).toBe(495_000_000);
    expect(r.computedTax).toBe(89_000_000);
  });
  it("C-1b 영리법인 면제 = 산출세액 전액(비율 상한 100% — D-5)", () => {
    expect(r.corporateExemption?.amount).toBe(89_000_000);
  });
  it("C-1c 갑 본인 몫 0 · 결정세액 0", () => {
    expect(r.heirAllocationResult?.perHeir["gap"]?.finalTax).toBe(0);
    expect(r.finalTax).toBe(0);
  });
  it("C-1d 부표 5: ④ 5억 · ⑥ 5,000만 · ⑪ 갑 15,600,000 / 을 11,700,000", () => {
    const d = r.corporateExemption?.perCorporateBreakdown?.find((x) => x.corporateId === "daehan");
    expect(d?.inheritedAmount).toBe(500_000_000);
    expect(d?.exemptionAmount).toBe(89_000_000);
    expect(d?.tenPercentBaseline).toBe(50_000_000);
    const pay = Object.fromEntries((d?.shareholderPayments ?? []).map((p) => [p.shareholderId, p.paymentAmount]));
    expect(pay).toEqual({ gap: 15_600_000, eul: 11_700_000 });
  });
  it("C-1e 경고: 지분상당액 신고세액공제 미적용은 §69①·별지 9호 ㊲ 근거로 확정(V-6) · 순재산 음수(갑 −500만) 처리는 «확인 필요»(V-3)", () => {
    const share = r.warnings?.find((w) => w.includes("지분상당액"));
    expect(share).toContain("신고세액공제를 적용하지 않습니다");
    expect(share).toContain("§69①");
    expect(share).not.toContain("확인 필요");
    // 2026-12-25 사용자 결정(N-06): 갑의 다목(0 − 장례비 500만)을 0으로 보고 넘는 금액을 비율로 나눈다 — 종전 「비율 상한 100%」 경고를 대신한다
    const cap = r.warnings?.find((w) => w.includes("영리법인 유증분 면제세액이 이 방식에 따라 달라집니다"));
    expect(cap).toContain("넘는 금액 5,000,000원");
    expect(cap).toContain("확인 필요");
    // V-3 재조사(2026-11-30): 순재산 0 사례 근거(재삼46014-434)를 밝히고 «확인 필요»는 음수 사례로 좁힌다
    expect(cap).toContain("재삼46014-434");
    expect(cap).toContain("순재산이 음수인 경우");
    expect(r.warnings?.some((w) => w.includes("비율 상한 100%"))).toBe(false);
  });
});

describe("영리법인 유증 — 상속인과 나눠 받음 (C-2)", () => {
  // 자녀 5억 + 영리법인 5억 · 장례비 500만(자녀 부담) · §24 한도 9.95억 − 5억 = 4.95억 → 과세표준 5억 · 산출세액 9,000만
  // 간접배부: 분자 5억 · 분모 9.95억 → 자녀 round(5억×4.95억/9.95억)=248,743,719 · 법인 251,256,281
  // 산출세액상당액: 법인 round(9천만×251,256,281/5억)=45,226,131 · 자녀 44,773,869
  // 자녀 신고세액공제 round(44,773,869×3%)=1,343,216 → 결정세액 43,430,653
  const heirs = [GAP, corp("daehan")];
  const r = calcInheritanceTax(
    input(heirs, [
      land("e1", 500_000_000, [{ heirId: "gap", amount: 500_000_000 }]),
      land("e2", 500_000_000, [{ heirId: "daehan", amount: 500_000_000 }]),
    ]),
  );
  it("C-2a 과세표준 500,000,000 · 산출세액 90,000,000", () => {
    expect(r.taxBase).toBe(500_000_000);
    expect(r.computedTax).toBe(90_000_000);
  });
  it("C-2b 영리법인 면제 = 령 §3① 비율 세액 45,226,131", () => {
    expect(r.corporateExemption?.amount).toBe(45_226_131);
  });
  it("C-2c 자녀 산출세액상당액 44,773,869 · 결정세액 43,430,653 = 전체 결정세액", () => {
    const g = r.heirAllocationResult?.perHeir["gap"];
    expect(g?.computedTaxShare).toBe(44_773_869);
    expect(g?.finalTax).toBe(43_430_653);
    expect(r.finalTax).toBe(43_430_653);
  });
  it("C-2d ⑤ < ④×10% → ⑪ 0 (음수 가드)", () => {
    const d = r.corporateExemption?.perCorporateBreakdown?.[0];
    expect(d?.tenPercentBaseline).toBe(50_000_000);
    expect(d?.shareholderPayments.every((p) => p.paymentAmount === 0)).toBe(true);
  });
});

describe("회귀 가드", () => {
  it("C-4 비영리법인 유증은 면제 없이 수유자로 과세", () => {
    const heirs = [GAP, corp("np", [], false)];
    const r = calcInheritanceTax(input(heirs, [land("e1", 500_000_000, [{ heirId: "np", amount: 500_000_000 }])]));
    expect(r.corporateExemption).toBeUndefined();
    expect(r.heirAllocationResult?.perHeir["np"]?.finalTax ?? 0).toBeGreaterThan(0);
    expect(r.finalTax).toBeGreaterThan(0);
  });
});

describe("영리법인 2곳 유증 (C-5)", () => {
  it("법인별 독립 면제 · 합 = 산출세액 · 상속인 0", () => {
    const heirs = [GAP, corp("c1"), corp("c2", [])];
    const r = calcInheritanceTax(
      input(heirs, [
        land("e1", 300_000_000, [{ heirId: "c1", amount: 300_000_000 }]),
        land("e2", 200_000_000, [{ heirId: "c2", amount: 200_000_000 }]),
      ]),
    );
    const per = r.corporateExemption?.perCorporateBreakdown ?? [];
    expect(per.map((d) => d.corporateId).sort()).toEqual(["c1", "c2"]);
    expect(per.reduce((s, d) => s + d.exemptionAmount, 0)).toBe(r.computedTax);
    expect(per.find((d) => d.corporateId === "c1")!.exemptionAmount).toBeGreaterThan(
      per.find((d) => d.corporateId === "c2")!.exemptionAmount,
    );
    expect(r.finalTax).toBe(0);
  });
});

describe("같은 영리법인 유증 + §13 사전증여 (C-6 · P-4 — 사전증여분은 §28, 부표 5는 유증분만)", () => {
  it("부표 5 1장: ④ = 유증 재산가액만 · ⑤ = 유증 면제만 · 사전증여분은 §28 공제로 합계에만", () => {
    const heirs = [GAP, corp("daehan")];
    const gift: PriorGift = {
      giftDate: "2023-05-01",
      giftAmount: 300_000_000,
      giftTaxBase: 300_000_000,
      giftTaxPaid: 0,
      isHeir: false,
      beneficiaryType: "corporate",
      corporateGiftComputedTax: 20_000_000,
      doneeId: "daehan",
    };
    const items = [
      land("e1", 1_000_000_000, [{ heirId: "gap", amount: 1_000_000_000 }]),
      land("e2", 500_000_000, [{ heirId: "daehan", amount: 500_000_000 }]),
    ];
    const base = input(heirs, items);
    const r = calcInheritanceTax({
      ...base,
      preGiftsWithin10Years: [gift],
      creditInput: { isFiledOnTime: true, priorGifts: [gift] },
    });
    const per = r.corporateExemption?.perCorporateBreakdown ?? [];
    expect(per).toHaveLength(1);
    expect(per[0].inheritedAmount).toBe(500_000_000);
    const bequestPart = r.heirAllocationResult?.perHeir["daehan"]?.corporateBequestExemption ?? 0;
    expect(bequestPart).toBeGreaterThan(0);
    expect(per[0].exemptionAmount).toBe(bequestPart);
    expect(r.corporateExemption?.priorGiftCreditAmount).toBe(20_000_000);
    expect(r.corporateExemption?.priorGiftCreditByCorporate).toEqual({ daehan: 20_000_000 });
    // 유증받은 영리법인은 수유자 — 사전증여분 산출세액이 공제를 넘는 금액도 결정세액에서 뺀다(사용자 결정 2026-12-28 Q-3)
    const excess = r.heirAllocationResult?.perHeir["daehan"]?.corporateLegateeGiftExcess ?? 0;
    expect(excess).toBeGreaterThan(0);
    expect(r.corporateExemption?.amount).toBe(20_000_000 + bequestPart + excess);
  });
});

describe("영리법인에 자기주식 유증 — 교재 문제 10 (회계사 17)", () => {
  // 갑(피상속인) 보유 ㈜대한 주식 50,000주(50%)를 ㈜대한에 유증 · 을(배우자) 30% · 병(아들) 20% · 다른 상속재산 없음
  // 주식 평가 (순손익 2만×3 + 순자산 2만×2)÷5 = 2만원/주 · 중소기업이라 최대주주 할증 없음 → 10억 (평가 자체는 이 anchor 범위 밖 — marketValue로 입력)
  // 과세가액 10억 − 장례비 최소 500만(문제에 언급 없어도 공제) = 9.95억 · §24①1호 한도 9.95억 − 유증 10억 → 0 · 과세표준 9.95억
  // 산출세액 9,000만 + (9.95억 − 5억)×30% = 238,500,000 = 영리법인 면제세액(법인 100%)
  // 지분상당액 = (238,500,000 − 10억×10%) × 지분율 — 교재 해설: 자기주식 제외 규정이 없어 제외하지 않고 30%·20% 그대로
  const EUL: Heir = { id: "eul", relation: "spouse", name: "을", birthDate: "1960-01-01", isHeir: true };
  const BYEONG: Heir = { id: "byeong", relation: "child", name: "병", birthDate: "1990-01-01", isHeir: true };
  const SH: ShareholderInfo[] = [
    { id: "eul", relation: "heir", heirRef: "eul", name: "을", shareRatio: 0.3 },
    { id: "byeong", relation: "heir", heirRef: "byeong", name: "병", shareRatio: 0.2 },
  ];
  const stock: EstateItem = {
    id: "s1",
    category: "unlisted_stock",
    name: "㈜대한 주식",
    marketValue: 1_000_000_000,
    heirAllocations: [{ heirId: "daehan", amount: 1_000_000_000 }],
  };
  const r = calcInheritanceTax(input([EUL, BYEONG, corp("daehan", SH)], [stock]));

  it("Q10-a 과세표준 995,000,000 · 산출세액 238,500,000 (상속공제 0 — §24 한도)", () => {
    expect(r.taxBase).toBe(995_000_000);
    expect(r.computedTax).toBe(238_500_000);
  });
  it("Q10-b 영리법인 면제 = 산출세액 전액 · 상속인 결정세액 0", () => {
    expect(r.corporateExemption?.amount).toBe(238_500_000);
    expect(r.finalTax).toBe(0);
  });
  it("Q10-c 지분상당액(교재 정답) 을 41,550,000 · 병 27,700,000 — 자기주식 제외(60/40) 아님", () => {
    const d = r.corporateExemption?.perCorporateBreakdown?.find((x) => x.corporateId === "daehan");
    expect(d?.inheritedAmount).toBe(1_000_000_000);
    expect(d?.tenPercentBaseline).toBe(100_000_000);
    const pay = Object.fromEntries((d?.shareholderPayments ?? []).map((p) => [p.shareholderId, p.paymentAmount]));
    expect(pay).toEqual({ eul: 41_550_000, byeong: 27_700_000 });
  });
});
