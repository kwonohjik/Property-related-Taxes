/**
 * 증여세 이력 불러오기(상속 모드) — 사전증여 행 giftTaxBase = 「그 회차 과세표준」 (RO2612 별건 3, 2026-12-10)
 *
 * 상증법 §28②: 「…상속재산의 과세표준에 대하여 가산한 증여재산의 과세표준이 차지하는 비율을 곱하여 계산한 금액을 한도로 한다.」
 * 서면인터넷방문상담4팀-916(2004.6.22. — 2차 증여분만 가산하는 질의): 「…증여재산공제가 적용된 경우에는 가산한 증여재산에서 그
 * 증여재산공제액을 차감한 금액에 의하고, 증여재산공제가 적용되지 아니한 경우에는 가산한 증여재산의 가액에 의하는 것입니다.」
 * 조심2018서4769(2019.6.21.)도 가산분 과세표준을 그 회차에 실제 적용된 공제로 구했다. 그래서 이력의 합산 과세표준(⑤)이 아니라
 * 합산 ⑤ − 앞 회차 몫을 옮긴다(산식: lib/calc/prior-gift-round-tax.ts 헤더). 같은 값이 §19① 배우자공제 한도 E항·§24 3호
 * (상속세 과세가액 5억원 초과에서만)·상증령 §3①1호 상속인별 배부로 간다. 증여 모드는 합산 ⑤ 그대로(§58② 분자).
 *
 * Pre-Do(수정 전 origin/master 527d3b72d 실측 — 행 giftTaxBase = 이력 합산 ⑤):
 *   H2만 행 450,000,000 · 토지 20억 결정세액 12,610,000(배우자 납부 −3,583,156) · H1+H2 배우자 −10,987,454 ·
 *   T 행 [50,000,000, 150,000,000, 250,000,000] 배우자 −3,583,156 · R_F 행 250,000,000 배우자 12,610,000 ·
 *   R_F2 증여세액공제 280,000,000(배우자 −62,856,000) · E 토지 4억 과세표준 170,000,000·결정세액 3,880,000 ·
 *   D 행 [450,000,000, 350,000,000] 20억 14,550,000 · 3억 과세표준 400,000,000·3,880,000 ·
 *   P(drop-out 안분) 행 [450,000,000, 350,000,000] 20억 10,670,000 · 배우자 S2 행 400,000,000 토지 30억 258,020,000 ·
 *   X(부담부증여) 행 [250,000,000, 350,000,000] 20억 43,650,000 · NB·MM3·FA2는 후보에 그대로 들어갔다(합산 ⑤ 250,000,000·150,000,000·250,000,000).
 *   불변 대조군: H1 43,650,000 · B(앞 회차 가액 ≤ 공제) 행 180,000,000·37,830,000 · E 토지 3.05억(과세가액 5억 — §24 3호 미적용) 0.
 *
 * 이력은 운영 경로로 만든다 — 폼 → ④ buildGiftTaxInput → calcGiftTax → resultData(JSON) → 상속 모드 후보 → candidateToPriorGifts.
 * 상속: 상속인 배우자 s·자녀 a, 상속재산 토지, 개시 2025-06-01(E는 2022-06-01), 피상속인 남성(MM3만 여성).
 */
import { describe, expect, it } from "vitest";

import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { candidateToPriorGifts } from "@/lib/calc/prior-gift-lookup";
import { filterInheritancePriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import { filterPriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import { DECEASED_PRIOR_ROUND_HISTORY_MESSAGE } from "@/lib/calc/prior-gift-round-tax";
import { DECEASED_PRIOR_ROUND_OTHER_DONOR_MESSAGE } from "@/lib/calc/prior-gift-round-tax";
import { FARMLAND_PRIOR_ROUND_HISTORY_MESSAGE } from "@/lib/calc/prior-gift-round-tax";
import { ROUND_TAX_BASE_ECHO_MISSING_MESSAGE } from "@/lib/calc/prior-gift-round-tax";
import type { CalculationRecord } from "@/lib/storage/types";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const EOK = 100_000_000;
const DEATH = "2025-06-01";

const cash = (id: string, v: number): EstateItem => ({ id, category: "cash", name: id, marketValue: v }) as EstateItem;
function rec(id: string, form: FormState): CalculationRecord {
  const result = calcGiftTax(buildGiftTaxInput(form));
  return {
    id,
    taxType: "gift",
    clientId: null,
    inputData: JSON.parse(JSON.stringify(form)),
    resultData: JSON.parse(JSON.stringify(result)),
    createdAt: "2026-01-01T00:00:00Z",
    title: id,
  } as unknown as CalculationRecord;
}
function gift(date: string, donor: GiftDonorRelation, v: number, priors: PriorGift[] = [], items?: EstateItem[]): FormState {
  const donorRelation = donor === "spouse" ? "spouse" : "lineal_ascendant_adult";
  return {
    ...INITIAL_FORM,
    giftDate: date,
    donor,
    donorRelation,
    giftItems: items ?? [cash(`g${date}`, v)],
    priorGifts: priors,
  } as FormState;
}
/** 증여 모드 후보 → 사전증여 행 (앞 회차 이력을 불러와 다음 회차 이력을 만들 때 — 합산 ⑤ 그대로) */
function giftRows(records: CalculationRecord[], date: string, donor: GiftDonorRelation, ids: string[]): PriorGift[] {
  const { candidates } = filterPriorGiftCandidates(records, date, null, [], donor);
  return ids.flatMap((id) => {
    const c = candidates.find((x) => x.calculationId === id);
    if (!c) throw new Error(`증여 모드 후보 없음: ${id}`);
    return candidateToPriorGifts(c);
  });
}

const S: Heir = { id: "s", name: "배우자", relation: "spouse", residentNumber: "6001012234567" } as Heir;
const A: Heir = { id: "a", name: "자녀A", relation: "child", residentNumber: "8501011234567" } as Heir;
const HEIRS = [S, A];

function inhLookup(records: CalculationRecord[], death = DEATH, gender: "male" | "female" = "male") {
  return filterInheritancePriorGiftCandidates(records, death, [], gender);
}
function inhRows(records: CalculationRecord[], ids: string[], opts: { death?: string; donee?: Heir; gender?: "male" | "female" } = {}): PriorGift[] {
  const { candidates } = inhLookup(records, opts.death, opts.gender);
  return ids.flatMap((id) => {
    const c = candidates.find((x) => x.calculationId === id);
    if (!c) throw new Error(`상속 모드 후보 없음: ${id}`);
    return candidateToPriorGifts(c, { forInheritance: true }).map((g) => ({
      ...g,
      doneeId: (opts.donee ?? A).id,
      beneficiaryType: "heir" as const,
      isHeir: true,
    }));
  });
}
function inheritance(rows: PriorGift[], land: number, death = DEATH) {
  const input = {
    decedentType: "resident",
    deathDate: death,
    estateItems: [{ id: "land", category: "real_estate_land", name: "토지", marketValue: land } as unknown as EstateItem],
    heirs: HEIRS,
    preGiftsWithin10Years: rows,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    // 배우자 실제 상속액 = 상속재산 전액(받을 수 있는 최대) — 공제는 법정상속분 한도로 정해진다. 검증 대상은 기본값이 아니다
    deductionInput: { heirs: HEIRS, spouseActualAmount: land, deathDate: death },
    creditInput: { priorGifts: rows, isFiledOnTime: true },
  } as unknown as InheritanceTaxInput;
  const r = calcInheritanceTax(input);
  const perHeir = r.heirAllocationResult?.perHeir ?? {};
  return {
    taxBase: r.taxBase,
    finalTax: r.finalTax,
    giftCredit: r.creditDetail.giftTaxCredit,
    spouseDeduction: r.deductionDetail.spouseDeduction,
    heirFinal: Object.fromEntries(Object.entries(perHeir).map(([k, p]) => [k, p.finalTax])),
    v8: validateInheritanceTaxInput(input),
  };
}
const bases = (rows: PriorGift[]) => rows.map((g) => g.giftTaxBase);
/** ⑫ — 사전증여 행 giftTaxBase 경로 이슈만(다른 필드 이슈는 이 파일 범위 밖) */
function zodTaxBaseIssues(rows: PriorGift[]): string[] {
  const parsed = inheritanceTaxInputSchema.safeParse(JSON.parse(JSON.stringify({
    decedentType: "resident", deathDate: DEATH, estateItems: [{ id: "land", category: "real_estate_land", name: "토지", marketValue: 20 * EOK }],
    debtItems: [], funeralExpense: 0, funeralIncludesBongan: false, debts: 0, exemptions: [], preGiftsWithin10Years: rows, heirs: HEIRS,
    // 배우자 실제 상속액 = 상속재산 전액(받을 수 있는 최대) — 공제는 법정상속분 한도로 정해진다. 검증 대상은 기본값이 아니다
    deductionInput: { heirs: HEIRS, spouseActualAmount: 20 * EOK, netFinancialAssets: 0, cohabitHouseStdPrice: 0, farmingAssetValue: 0, familyBusinessValue: 0 },
    creditInput: { priorGifts: rows, isFiledOnTime: true },
  })));
  return parsed.success ? [] : parsed.error.issues.map((i) => i.path.join(".")).filter((p) => p.endsWith("giftTaxBase"));
}

// ── 이력 ──
const H1 = rec("H1", gift("2020-03-01", "father", 2 * EOK));
const H1o = rec("H1o", gift("2014-03-01", "father", 2 * EOK)); // 상속 10년 밖, H2o 합산엔 포함
const H2o = rec("H2o", gift("2021-03-01", "father", 3 * EOK, giftRows([H1o], "2021-03-01", "father", ["H1o"])));
const H1b = rec("H1b", gift("2016-03-01", "father", 2 * EOK));
const H2b = rec("H2b", gift("2021-03-01", "father", 3 * EOK, giftRows([H1b], "2021-03-01", "father", ["H1b"])));
const T1 = rec("T1", gift("2016-01-01", "father", 1 * EOK));
const T2 = rec("T2", gift("2019-01-01", "father", 1 * EOK, giftRows([T1], "2019-01-01", "father", ["T1"])));
const T3 = rec("T3", gift("2022-01-01", "father", 1 * EOK, giftRows([T1, T2], "2022-01-01", "father", ["T2", "T1"])));
const RM = rec("R_M", gift("2020-03-01", "mother", 1 * EOK));
const RF = rec("R_F", gift("2021-03-01", "father", 2 * EOK, giftRows([RM], "2021-03-01", "father", ["R_M"])));
const RM2 = rec("R_M2", gift("2020-03-01", "mother", 5 * EOK));
const RF2 = rec("R_F2", gift("2021-03-01", "father", 10 * EOK, giftRows([RM2], "2021-03-01", "father", ["R_M2"])));
const E1 = rec("E1", gift("2013-06-01", "father", 1 * EOK)); // 직계존속 공제 3천만 시기
const E2 = rec("E2", gift("2016-06-01", "father", 1 * EOK, giftRows([E1], "2016-06-01", "father", ["E1"]))); // 5천만 시기
const D1 = rec("D1", gift("2012-01-01", "father", 3 * EOK));
const D2 = rec("D2", gift("2016-01-01", "father", 2 * EOK, giftRows([D1], "2016-01-01", "father", ["D1"])));
const D3 = rec(
  "D3",
  gift("2023-01-01", "father", 2 * EOK, [
    ...giftRows([D1, D2], "2023-01-01", "father", ["D2"]),
    ...giftRows([D1], "2016-01-01", "father", ["D1"]), // R-6 drop-out 탈락 행(직전 합산에만 포함)
  ]),
);
// drop-out인데 직전 회차(P2)가 당시 공제를 못 받음(P1이 같은 시기 5천만 전부 사용) — 사용자 결정 3-4 가액 비율 안분 분기
const P1 = rec("P1", gift("2015-01-01", "father", 3 * EOK));
const P2 = rec("P2", gift("2016-01-01", "father", 2 * EOK, giftRows([P1], "2016-01-01", "father", ["P1"])));
const P3 = rec(
  "P3",
  gift("2025-03-01", "father", 2 * EOK, [
    ...giftRows([P1, P2], "2025-03-01", "father", ["P2"]),
    ...giftRows([P1], "2016-01-01", "father", ["P1"]),
  ]),
);
const S1 = rec("S1", gift("2014-03-01", "spouse", 7 * EOK)); // 상속 10년 밖
const S2 = rec("S2", gift("2021-03-01", "spouse", 3 * EOK, giftRows([S1], "2021-03-01", "spouse", ["S1"])));
const B1 = rec("B1", gift("2014-03-01", "father", 30_000_000)); // 가액 ≤ 공제 → 그 회차 과세표준 0
const B2 = rec("B2", gift("2021-03-01", "father", 2 * EOK, giftRows([B1], "2021-03-01", "father", ["B1"])));
const apt = {
  id: "apt",
  category: "real_estate_apartment",
  name: "아파트",
  marketValue: 3 * EOK,
  standardPrice: 2 * EOK,
  assumedDebtForGift: 2 * EOK,
} as unknown as EstateItem;
const X1 = rec("X1", gift("2016-03-01", "father", 3 * EOK));
const X2 = rec("X2", gift("2021-03-01", "father", 3 * EOK, giftRows([X1], "2021-03-01", "father", ["X1"]), [apt]));

describe("[RTB-1] 상속 모드 행 giftTaxBase = 그 회차 과세표준 — 결정세액·배부", () => {
  it("H1 단건(대조군): 행 150,000,000 · 토지 20억 결정세액 43,650,000 불변", () => {
    const rows = inhRows([H1], ["H1"]);
    expect(bases(rows)).toEqual([150_000_000]);
    expect(inheritance(rows, 20 * EOK).finalTax).toBe(43_650_000);
  });

  it("H2만(앞 회차 10년 밖): 행 300,000,000(합산 450,000,000 아님) · 20억 결정세액 19,622,049 · 배우자 납부 음수 해소", () => {
    const rows = inhRows([H1o, H2o], ["H2o"]);
    expect(bases(rows)).toEqual([300_000_000]);
    const r = inheritance(rows, 20 * EOK);
    expect(r.finalTax).toBe(19_622_049); // 수정 전 12,610,000(§28② 한도 과대)
    expect(r.giftCredit).toBe(52_771_084);
    expect(r.heirFinal.s).toBe(11_773_229); // 수정 전 −3,583,156
    expect(r.v8).toBeNull();
    expect(inheritance(rows, 3 * EOK).heirFinal.s).toBe(0); // 수정 전 −14,550,000
  });

  it("H1+H2: 행 [150,000,000, 300,000,000] · 20억 결정세액 8,730,000 불변 · 상속인별 배부만 바뀐다", () => {
    const rows = inhRows([H1b, H2b], ["H1b", "H2b"]);
    expect(bases(rows)).toEqual([150_000_000, 300_000_000]);
    const r = inheritance(rows, 20 * EOK);
    expect(r.finalTax).toBe(8_730_000);
    expect(r.heirFinal).toEqual({ s: 4_708_909, a: 4_021_091 }); // 수정 전 s −10,987,454 · a 19,717,454
    expect(inheritance(rows, 3 * EOK).heirFinal.s).toBe(0); // 수정 전 −15,520,000
  });

  it("T 3회차: 행 [50,000,000, 100,000,000, 100,000,000](합 = 가액 3억 − 공제 5천만) · 32,010,000 불변 · 음수 배부 없음", () => {
    const rows = inhRows([T1, T2, T3], ["T1", "T2", "T3"]);
    expect(bases(rows)).toEqual([50_000_000, 100_000_000, 100_000_000]);
    const r = inheritance(rows, 20 * EOK);
    expect(r.finalTax).toBe(32_010_000);
    expect(r.heirFinal).toEqual({ s: 16_892_024, a: 15_117_976 });
    expect(inheritance(rows, 3 * EOK).heirFinal.s).toBe(0); // 수정 전 −18,624,000
  });

  it("R_F 부·모 혼합 단층(모 1억 → 부 2억): 행 200,000,000 = 합산 250,000,000 − 모 행 50,000,000 · 결정세액 불변", () => {
    const rows = inhRows([RM, RF], ["R_F"]);
    expect(bases(rows)).toEqual([200_000_000]);
    const r = inheritance(rows, 20 * EOK);
    expect(r.finalTax).toBe(37_183_334);
    expect(r.heirFinal.s).toBe(17_654_000); // 수정 전 12,610,000
  });

  it("R_F2(모 5억 → 부 10억): 행 1,000,000,000 · 증여세액공제 240,000,000(수정 전 280,000,000) · 배우자 납부 0", () => {
    const rows = inhRows([RM2, RF2], ["R_F2"]);
    expect(bases(rows)).toEqual([1_000_000_000]);
    const r = inheritance(rows, 20 * EOK);
    expect(r.giftCredit).toBe(240_000_000);
    expect(r.finalTax).toBe(0);
    expect(r.heirFinal.s).toBe(0); // 수정 전 −62,856,000
  });

  it("E 공제 연혁 경계(2013 3천만 → 2016 5천만): E2 행 80,000,000 · §24 3호 — 토지 4억 과세표준 150,000,000·결정세액 0", () => {
    const rows = inhRows([E1, E2], ["E1", "E2"], { death: "2022-06-01" });
    expect(bases(rows)).toEqual([70_000_000, 80_000_000]);
    const r = inheritance(rows, 4 * EOK, "2022-06-01");
    expect(r.taxBase).toBe(150_000_000); // 수정 전 170,000,000(그 회차 공제 2천만을 0으로 읽음)
    expect(r.finalTax).toBe(0); // 수정 전 3,880,000
  });

  it("E §24 단서 경계: 과세가액 5억(토지 3.05억 − 장례비 5백만 + 2억)은 3호 미적용 → 0 · 5억+1원부터 3호 적용 → 150,000,000", () => {
    const rows = inhRows([E1, E2], ["E1", "E2"], { death: "2022-06-01" });
    expect(inheritance(rows, 305_000_000, "2022-06-01").taxBase).toBe(0); // 수정 전에도 0
    const over = inheritance(rows, 305_000_001, "2022-06-01");
    expect(over.taxBase).toBe(150_000_000); // 수정 전 170,000,000
    expect(over.finalTax).toBe(0); // 수정 전 3,880,000
  });

  // 20억 결정세액 기대값 교체(2026-12-11): D3 증여 이력의 §58② 가산 과세표준이 안분 175,000,000 → 200,000,000(법규과-2208 을설 —
  // 421·366·교재와 다름 · 사용자 결정 2026-12-11)으로 바뀌어 §58 공제 30,000,000 → 34,285,714 · D3 행 기납부(산출세액 − §58 공제)
  // 30,000,000 → 25,714,286 · §28 공제 62,307,692 → 61,714,286. 행 과세표준(뺄셈)은 그대로.
  it("D drop-out(뺄셈): D2 행 180,000,000 · D3 행 170,000,000(= 350,000,000 − (450,000,000 − 270,000,000)) · 20억 18,707,143 · 3억 과세표준 350,000,000", () => {
    const rows = inhRows([D1, D2, D3], ["D2", "D3"]);
    expect(bases(rows)).toEqual([180_000_000, 170_000_000]);
    expect(rows.map((g) => g.giftTaxPaid)).toEqual([36_000_000, 25_714_286]);
    expect(inheritance(rows, 20 * EOK).finalTax).toBe(18_707_143); // 수정 전 14,550,000 · 별건 1 전 18,131,539
    const small = inheritance(rows, 3 * EOK);
    expect(small.taxBase).toBe(350_000_000); // 수정 전 400,000,000
    expect(small.finalTax).toBe(0); // 수정 전 3,880,000
  });

  it("P drop-out + 직전 회차 당시 공제 없음(앞 회차 몫 2억 ≥ 가액 2억): 뺄셈 150,000,000 — 직접 입력 자동 도출과 같은 결정세액", () => {
    // 사용자 재결정(2026-12-10): 가액 비율 안분(175,000,000 — 증여 §58② 엔진의 종전 방식)이 아니라
    // 상속 엔진 자동 도출(derivePriorGiftTaxBase)과 같은 뺄셈. 서면4팀-916(공제 미적용분은 가액 그대로)과 같은 결론(상속 §28②).
    // 증여 §58②는 2026-12-11 법규과-2208 을설로 바뀌었다(별건 1 — 상속 행 과세표준과는 별도 조문).
    const rows = inhRows([P1, P2, P3], ["P2", "P3"]);
    expect(bases(rows)).toEqual([200_000_000, 150_000_000]);
    const auto = rows.map((g) => ({ ...g, giftTaxBase: undefined, priorGiftTaxBaseInputMode: undefined }));
    for (const land of [20 * EOK, 3 * EOK]) {
      const viaHistory = inheritance(rows, land);
      const viaAuto = inheritance(auto, land);
      expect(viaHistory.finalTax).toBe(viaAuto.finalTax);
      expect(viaHistory.taxBase).toBe(viaAuto.taxBase);
    }
    expect(inheritance(rows, 20 * EOK).finalTax).toBe(18_131_539); // 안분 시 13,814,505 · 수정 전 10,670,000
    expect(inheritance(rows, 3 * EOK).taxBase).toBe(350_000_000); // 안분 시 375,000,000 · 수정 전 400,000,000
  });

  it("배우자 수증 2회차(§19① E항): S2 행 300,000,000 · 토지 30억 배우자공제 1,680,000,000 · 결정세액 219,220,000(수정 전 258,020,000)", () => {
    const rows = inhRows([S1, S2], ["S2"], { donee: S });
    expect(bases(rows)).toEqual([300_000_000]);
    const r = inheritance(rows, 30 * EOK);
    expect(r.spouseDeduction).toBe(1_680_000_000); // 수정 전 1,580,000,000(합산 ⑤ 4억 차감)
    expect(r.finalTax).toBe(219_220_000);
  });

  it("앞 회차 가액 ≤ 공제(조심2018서4769 사안 모양): 그 회차분 = 합산 ⑤ 180,000,000 — 같아지는 경계·결정세액 불변", () => {
    const rows = inhRows([B1, B2], ["B2"]);
    expect(bases(rows)).toEqual([180_000_000]);
    expect(inheritance(rows, 20 * EOK).finalTax).toBe(37_830_000);
  });

  it("부담부증여 이력(X2 3억·채무 2억): 행 가액 100,000,000(순액)·과세표준 100,000,000 · 20억 결정세액 20,370,000", () => {
    // 기대값 변경(RO2612 남은 별건 2, 2026-12-11): 39,285,000 → 20,370,000. 이력 불러오기 일반 행 giftAmount를 그 회차 과세가액
    // 중 이번 회차분(순액 = 3억 − 인수 채무 2억)으로 바꿨다 — 상증법 §47①(과세가액 = 증여재산가액 − 수증자 인수 채무)·
    // 조심2016서3286(사전증여 인수 채무를 상속 가산액에서 차감)·현행 별지 제10호서식 부표 1 작성방법 6(신설 시기 확인 필요).
    // 39,285,000은 §13 가산에 총액 3억을 넣은 값이었다(#4212 기준). 행 과세표준·⑧ 통과(아래 형제 단언)는 그대로다.
    // (#4212 전 origin/master 527d3b72d — 행 과세표준 = 합산 ⑤ 350,000,000 — 은 43,650,000.)
    const x2 = X2.resultData as unknown as { grossGiftValue: number; taxBase: number };
    expect([x2.grossGiftValue, x2.taxBase]).toEqual([300_000_000, 350_000_000]); // 합산 ⑤ > 가액 — 그 회차분은 가액 이하
    const rows = inhRows([X1, X2], ["X1", "X2"]);
    expect(bases(rows)).toEqual([250_000_000, 100_000_000]);
    expect(rows.map((g) => g.giftAmount)).toEqual([300_000_000, 100_000_000]);
    expect(rows.every((g) => (g.giftTaxBase ?? 0) <= g.giftAmount)).toBe(true);
    const r = inheritance(rows, 20 * EOK);
    expect(r.finalTax).toBe(20_370_000);
    expect(r.v8).toBeNull();
  });

  it("3회차 + drop-out 혼합(앞 회차 M1은 당시 공제 3천만, M0는 0): C 행 180,000,000 = 합산 ⑤ − (직전 ⑤ − 탈락 ⑤) — 안분 아님", () => {
    // 리뷰 반영: 안분 분기 조건을 「합산된 앞 회차 전부가 당시 공제를 못 받음」(앞 회차 몫 ≥ 합산 앞 회차 가액 합)으로 고쳤다.
    //   수정 전(직전 행 가액 1억과만 비교) 3.7억 ≥ 1억이라 안분 → 550,000,000 − 550,000,000 × 4억/6억 = 183,333,334.
    //   서면4팀-916(C 당시 적용 공제 2천만 차감) = 180,000,000 · 엔진 derivePriorGiftTaxBase(같은 네 행) C = 180,000,000.
    const Dd = rec("Dd", gift("2014-06-01", "father", 20_000_000)); // 상속·C 합산 10년 밖(탈락 행)
    const M1 = rec("M1", gift("2016-01-01", "father", 3 * EOK, giftRows([Dd], "2016-01-01", "father", ["Dd"])));
    const M0 = rec("M0", gift("2020-01-01", "father", 1 * EOK, giftRows([Dd, M1], "2020-01-01", "father", ["M1", "Dd"])));
    const C = rec(
      "C",
      gift("2025-03-01", "father", 2 * EOK, [
        ...giftRows([M1, M0], "2025-03-01", "father", ["M0", "M1"]),
        ...giftRows([Dd], "2020-01-01", "father", ["Dd"]),
      ]),
    );
    const tb = (r: CalculationRecord) => (r.resultData as unknown as { taxBase: number }).taxBase;
    expect([M1, M0, C].map(tb)).toEqual([270_000_000, 370_000_000, 550_000_000]);
    const rows = inhRows([Dd, M1, M0, C], ["M1", "M0", "C"]);
    expect(bases(rows)).toEqual([270_000_000, 100_000_000, 180_000_000]); // 수정 전 C 183,333,334
    const r = inheritance(rows, 3 * EOK);
    expect(r.taxBase).toBe(550_000_000); // 수정 전 553,333,334(§24 3호 한도 — 행 과세표준이 그대로 더해진다)
    expect(r.heirFinal.a).toBe(0); // 수정 전 970,000
  });

  it("상한(가액) — 직전 행 giftTaxBase가 자기 회차분만인 이력: 합산 ⑤ − 앞 회차 몫(4.5억) > 가액 → 행 = 가액 200,000,000 · ⑧·⑫ 통과", () => {
    // 헤더 전제(직전 행 giftTaxBase = 합산 과세표준)가 깨진 이력. min(증여재산가액, ·) 상한이 없으면 4.5억이 행에 들어가
    // 별건 3 단계 2 술어(과세표준 > 증여재산가액)에 막힌다 — 「이력 행은 그 술어에 안 걸린다」의 근거가 이 상한이다.
    const K3 = rec(
      "K3",
      gift("2021-03-01", "father", 2 * EOK, [
        { giftDate: "2018-03-01", isHeir: true, giftAmount: 1 * EOK, giftTaxPaid: 0, giftTaxBase: 1 * EOK, computedTax: 10_000_000, donor: "father" } as PriorGift,
        { giftDate: "2016-03-01", isHeir: true, giftAmount: 3 * EOK, giftTaxPaid: 0, giftTaxBase: 250_000_000, computedTax: 40_000_000, donor: "father" } as PriorGift,
      ]),
    );
    expect((K3.resultData as unknown as { taxBase: number }).taxBase).toBe(550_000_000);
    const rows = inhRows([K3], ["K3"]);
    expect(bases(rows)).toEqual([200_000_000]);
    expect(rows[0].giftAmount).toBe(200_000_000);
    expect(inheritance(rows, 20 * EOK).v8).toBeNull();
    expect(zodTaxBaseIssues(rows)).toEqual([]);
    // 대조(헬퍼가 비어 있지 않음): 상한이 없었다면 들어갔을 4.5억 행은 ⑫ 두 목록에서 막힌다
    expect(zodTaxBaseIssues([{ ...rows[0], giftTaxBase: 450_000_000 }])).toEqual([
      "preGiftsWithin10Years.0.giftTaxBase",
      "creditInput.priorGifts.0.giftTaxBase",
    ]);
  });
});

describe("[RTB-2] 상속 모드 후보 제외 — 그 회차 과세표준을 만들 근거가 없는 이력", () => {
  it("앞 회차 행 giftTaxBase 없는 옛 이력 → result_missing(새 문구)", () => {
    const NB = rec(
      "NB",
      gift("2021-03-01", "father", 2 * EOK, [
        { giftDate: "2018-03-01", isHeir: true, giftAmount: 1 * EOK, giftTaxPaid: 0, donor: "father", computedTax: 5_000_000 } as PriorGift,
      ]),
    );
    const { candidates, warnings } = inhLookup([NB]);
    expect(candidates).toEqual([]);
    expect(warnings).toEqual([{ calculationId: "NB", reason: "result_missing", message: `NB: ${ROUND_TAX_BASE_ECHO_MISSING_MESSAGE}` }]);
  });

  it("사용자 결정 3-3: 모 이력의 앞 회차(모 2018)가 사망한 부(2020 사망)의 2016 증여를 합산한 다층 → 제외 · 증여 모드는 그대로 후보", () => {
    const MF1 = rec("MF1", gift("2016-01-01", "father", 1 * EOK));
    const MM2 = rec("MM2", gift("2018-01-01", "mother", 1 * EOK, giftRows([MF1], "2018-01-01", "mother", ["MF1"])));
    const MM3 = rec(
      "MM3",
      gift("2023-01-01", "mother", 1 * EOK, [
        ...giftRows([MF1, MM2], "2023-01-01", "mother", ["MM2"]),
        ...giftRows([MF1], "2018-01-01", "mother", ["MF1"]).map((g) => ({ ...g, donorDeceasedDate: "2020-01-01" })),
      ]),
    );
    const { candidates, warnings } = inhLookup([MM3], DEATH, "female");
    expect(candidates).toEqual([]);
    expect(warnings).toEqual([
      { calculationId: "MM3", reason: "round_tax_base_unresolved", message: `MM3: ${DECEASED_PRIOR_ROUND_HISTORY_MESSAGE}` },
    ]);
    const giftMode = filterPriorGiftCandidates([MM3], "2024-06-01", null, [], "mother");
    expect(giftMode.candidates.map((c) => [c.calculationId, c.taxBase])).toEqual([["MM3", 150_000_000]]);
  });

  it("앞 회차가 §71 감면 농지(㉯만 합산) 행 → 제외(뺄셈하면 0원이 된다)", () => {
    const FA2 = rec(
      "FA2",
      gift("2021-03-01", "father", 2 * EOK, [
        {
          giftDate: "2016-03-01",
          isHeir: true,
          giftAmount: 5 * EOK,
          giftTaxPaid: 0,
          giftTaxBase: 450_000_000,
          computedTax: 80_000_000,
          donor: "father",
          farmlandReductionApplied: true,
          farmlandReductionAmount: 60_000_000,
          farmlandTaxablePortion: 1 * EOK,
        } as PriorGift,
      ]),
    );
    const { candidates, warnings } = inhLookup([FA2]);
    expect(candidates).toEqual([]);
    expect(warnings).toEqual([
      { calculationId: "FA2", reason: "round_tax_base_unresolved", message: `FA2: ${FARMLAND_PRIOR_ROUND_HISTORY_MESSAGE}` },
    ]);
  });

  it("drop-out 탈락 행 giftTaxBase 없는 옛 이력 → result_missing(새 문구) — 앞 회차 몫을 직전 ⑤ 전체로 읽지 않는다", () => {
    const [d1Row] = giftRows([D1], "2016-01-01", "father", ["D1"]);
    const { giftTaxBase: _omit, ...d1NoBase } = d1Row;
    void _omit;
    const ND = rec(
      "ND",
      gift("2023-01-01", "father", 2 * EOK, [...giftRows([D1, D2], "2023-01-01", "father", ["D2"]), d1NoBase as PriorGift]),
    );
    const { candidates, warnings } = inhLookup([ND]);
    expect(candidates).toEqual([]);
    expect(warnings).toEqual([{ calculationId: "ND", reason: "result_missing", message: `ND: ${ROUND_TAX_BASE_ECHO_MISSING_MESSAGE}` }]);
  });

  it("조부모 이력(그룹 B): 앞 회차가 사망한 조부모 증여를 합산한 다층 → 제외(다른 증여자 문구) · 증여 모드는 그대로 후보", () => {
    // 사용자 결정 3-3(부·모)과 같은 사유를 엔진 priorRoundHadDeceasedExclusion이 서는 그룹(A·B·C) 전체에 적용한다.
    // 수정 전 origin/master 527d3b72d에서 G3은 grandparentMixNotice를 단 후보였다(행동 변화 — 보고). 메인 판단(2026-12-11, K3):
    // 확대 유지 — 부·모로만 좁히면 앞 회차 몫 = 직전 행 ⑤ 150,000,000(사망분 포함)을 빼 그 회차분이 50,000,000이 된다
    // (산술 — 합산 ⑤ 200,000,000 − 150,000,000. 정답은 서면4팀-916 기준 1억 − 그 회차 공제 0 = 100,000,000).
    // 픽스처는 ⑧ 통과 형태(K3 검증 렌즈 지적): 모든 조부모 행에 sameDonorAsCurrent(그룹 B는 같은 사람 여부 질문 대상) ·
    // G3 「10년 내 기사용 공제」 5천만(사망 제외 회차가 있으면 ⑧이 요구 — gift-required-inputs.ts).
    const same = (rows: PriorGift[]) => rows.map((g) => ({ ...g, sameDonorAsCurrent: true }));
    const G1 = rec("G1", gift("2016-01-01", "grandparent", 1 * EOK));
    const g2Form = gift("2018-01-01", "grandparent", 1 * EOK, same(giftRows([G1], "2018-01-01", "grandparent", ["G1"])));
    const G2 = rec("G2", g2Form);
    const g3Form = {
      ...gift("2023-01-01", "grandparent", 1 * EOK, [
        ...same(giftRows([G1, G2], "2023-01-01", "grandparent", ["G2"])),
        ...same(giftRows([G1], "2018-01-01", "grandparent", ["G1"])).map((g) => ({ ...g, donorDeceasedDate: "2020-01-01" })),
      ]),
      priorUsedDeduction: "50000000",
    } as FormState;
    const G3 = rec("G3", g3Form);
    for (const f of [g2Form, g3Form]) expect([0, 1, 2, 3, 4, 5, 6].map((step) => validateStep(step, f))).toEqual(Array(7).fill(null));
    expect((G3.resultData as unknown as { taxBase: number }).taxBase).toBe(200_000_000);
    // 사망 없는 단층 G2는 후보 그대로 — 그 회차 과세표준 100,000,000 + 조부모 혼합 안내
    const g2c = inhLookup([G1, G2]).candidates.find((c) => c.calculationId === "G2")!;
    expect([g2c.roundTaxBase, g2c.grandparentMixNotice]).toEqual([100_000_000, true]);
    const { candidates, warnings } = inhLookup([G3]);
    expect(candidates).toEqual([]);
    expect(warnings).toEqual([
      { calculationId: "G3", reason: "round_tax_base_unresolved", message: `G3: ${DECEASED_PRIOR_ROUND_OTHER_DONOR_MESSAGE}` },
    ]);
    const giftMode = filterPriorGiftCandidates([G3], "2024-06-01", null, [], "grandparent");
    expect(giftMode.candidates.map((c) => c.calculationId)).toEqual(["G3"]);
  });
});

describe("[RTB-3] 증여 모드·영리법인 경로 불변 — 합산 ⑤ 그대로", () => {
  it("증여 모드 후보 → 행 giftTaxBase = 합산 ⑤ 450,000,000(§58② 분자) · roundTaxBase 없음", () => {
    const { candidates } = filterPriorGiftCandidates([H1o, H2o], "2024-01-01", null, [], "father");
    const c = candidates.find((x) => x.calculationId === "H2o")!;
    expect(c.roundTaxBase).toBeUndefined();
    expect(bases(candidateToPriorGifts(c))).toEqual([450_000_000]);
  });

  it("상속 모드 후보를 영리법인 사전증여로 옮기면 합산 ⑤ 그대로(이번 범위 밖 — 별건)", () => {
    const c = inhLookup([H1o, H2o]).candidates.find((x) => x.calculationId === "H2o")!;
    expect(c.roundTaxBase).toBe(300_000_000);
    expect(bases(candidateToPriorGifts(c, { asCorporate: true }))).toEqual([450_000_000]);
  });
});

