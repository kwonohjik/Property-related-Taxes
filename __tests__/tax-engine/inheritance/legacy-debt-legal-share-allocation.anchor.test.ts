/**
 * 공과금·채무 합산 입력(legacy debts) — 상속인별 배부표에서 법정상속분으로 배분 (RO2612 확인 필요 1 · 사용자 결정 B)
 *
 * 법령·판례(KoreanLaw MCP 2026-12-09 원문 재확인):
 *  - 상증령 §3①1호 다목 「상속인별 상속세과세가액 상당액에서 … 상속인별 증여재산을 제외한 금액」을 나목
 *    「상속세과세가액에서 … 차감한 금액」으로 나눈다 — 다목의 상속인별 합이 나목이어야 비율 합이 1이다.
 *  - 대법원 1997. 6. 24. 선고 97다8809 판결요지 [1] 「금전채무와 같이 급부의 내용이 가분인 채무가 공동상속된 경우,
 *    이는 상속 개시와 동시에 당연히 법정상속분에 따라 공동상속인에게 분할되어 귀속되는 것이므로, 상속재산 분할의
 *    대상이 될 여지가 없다.」 → 민법 §1009 법정상속분.
 *  - 섞인 공과금(국세)은 국세기본법 §24③(협의분할 상속분 포함)·시행령 §11④(수유자 등 있으면 받은 재산 비율)이라
 *    법정상속분과 다를 수 있다 — 고지(확인 필요).
 *
 * 수정 전: 합산 채무가 배부 엔진에 넘어가지 않아 상속인별 ④에서 빠지지 않았고(Σ상속인별 ④ = ④ + 합산 채무),
 * 간접배부 초과분을 영리법인 유증 몫(→ 면제세액 감소·결정세액 과다) 또는 과세표준 상당액 최다 상속인이 떠안았다.
 * 수정 후 값은 같은 금액을 협의분할하지 않은 채무 항목(debtItems)으로 넣은 결과와 같아야 한다(동치).
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { buildSummaryTable } from "@/lib/calc/heir-allocation-summary";
import { buildAllocationNotices } from "@/lib/calc/heir-allocation-notices";
import { buildBuppyo2Data } from "@/lib/calc/besshi-buppyo-2-data";
import type {
  DebtItem,
  EstateItem,
  Heir,
  InheritanceTaxInput,
  InheritanceTaxResult,
  PriorGift,
} from "@/lib/tax-engine/types/inheritance-gift.types";

const SP = { id: "sp", relation: "spouse", name: "배우자" } as Heir;
const CH = { id: "ch", relation: "child", name: "장남", birthDate: "1975-01-01" } as Heir;
const C2 = { id: "c2", relation: "child", name: "차남", birthDate: "1977-01-01" } as Heir;
const CORP = {
  id: "corp", relation: "corporate", name: "법인", isHeir: false, isForProfit: true,
  shareholders: [{ id: "s1", relation: "heir", heirRef: "ch", name: "장남", shareRatio: 0.4 }],
} as Heir;
const unsplit = (id: string, v: number) => ({ id, category: "cash", name: id, marketValue: v }) as EstateItem;
const toHeir = (id: string, heirId: string, v: number) =>
  ({ id, category: "cash", name: id, marketValue: v, heirAllocations: [{ heirId, amount: v }] }) as EstateItem;
const debtItem = (v: number): DebtItem[] => [{ id: "d1", category: "financial", name: "채무", amount: v }];

/** debtItems를 주면 합산 debts는 0 — 같은 금액을 두 입력 방식으로 비교한다 */
function mk(
  heirs: Heir[],
  items: EstateItem[],
  gifts: PriorGift[],
  debts: number,
  opt: { debtItems?: DebtItem[]; legatee?: number; decedentType?: "resident" | "non_resident"; deathDate?: string } = {},
): InheritanceTaxInput {
  const deathDate = opt.deathDate ?? "2024-06-01";
  return {
    decedentType: opt.decedentType ?? "resident", deathDate, estateItems: items, funeralExpense: 0, funeralIncludesBongan: false,
    debts: opt.debtItems ? 0 : debts,
    ...(opt.debtItems ? { debtItems: opt.debtItems } : {}),
    preGiftsWithin10Years: gifts, heirs,
    // 배우자공제 = 한도액으로 고정(30억 = 상한) — 이 시료가 검증하는 것은 배우자 실제 상속액 기본값이 아니다
    deductionInput: { heirs, spouseActualAmount: 3_000_000_000, deathDate, ...(opt.legatee ? { legateeAmountNonHeir: opt.legatee } : {}) },
    creditInput: { priorGifts: gifts, isFiledOnTime: true },
  } as InheritanceTaxInput;
}

const per = (r: InheritanceTaxResult) => r.heirAllocationResult!.perHeir;
const sumTV = (r: InheritanceTaxResult, ids: string[]) => ids.reduce((s, id) => s + per(r)[id].taxableValueShare, 0);
/** 합계 열 산식: ① − Σ㉠행 − Σ㉡행 + 넘는 금액 + ② + ③ (value 그룹 rowNo로 모아 행이 늘어도 따라온다 — ⑥의 ㉠·㉡ 세부행 제외) */
const labelSum = (r: InheritanceTaxResult, heirs: Heir[]) => {
  const rows = buildSummaryTable(r, heirs).rows;
  const t = (id: string) => rows.find((x) => x.rowId === id)?.total ?? 0;
  const byNo = (no: string) =>
    rows.filter((x) => x.groupId === "value" && x.rowNo === no).reduce((s, x) => s + (x.total ?? 0), 0);
  return t("row-1-gross") - byNo("㉠") - byNo("㉡") + t("row-b-debt-excess") + t("row-2-priorGift") + t("row-3-presumed");
};
const aggRow = (r: InheritanceTaxResult, heirs: Heir[]) =>
  buildSummaryTable(r, heirs).rows.find((x) => x.rowId === "row-b-debt-aggregate");

describe("P1 영리법인 유증 + 합산 채무 3억 — 결정세액·면제세액이 debtItems 동치와 같다", () => {
  const heirs = [CH, C2, CORP];
  const items = [toHeir("cp", "corp", 500_000_000), unsplit("e", 1_000_000_000)];
  const legacy = calcInheritanceTax(mk(heirs, items, [], 300_000_000, { legatee: 500_000_000 }));
  const viaItems = calcInheritanceTax(mk(heirs, items, [], 300_000_000, { legatee: 500_000_000, debtItems: debtItem(300_000_000) }));

  it("결정세액 83,775,126 (수정 전 119,937,050) = debtItems 동치", () => {
    // §69 총액 원 미만 반올림(RO2612 별건 1) — 종전 상속인별 반올림 합 기준 83,775,125보다 1원 많다
    expect(viaItems.finalTax).toBe(83_775_126);
    expect(legacy.finalTax).toBe(viaItems.finalTax);
  });

  it("영리법인 면제세액 62,133,891 (수정 전 24,853,556) · 유증 몫 깎기 경고 없음", () => {
    expect(per(legacy).corp.corporateBequestExemption).toBe(62_133_891);
    expect(legacy.heirAllocationResult!.corporateBequestOverflowCapped ?? 0).toBe(0);
    expect(legacy.warnings.some((w) => w.includes("영리법인 유증 몫을"))).toBe(false);
  });

  it("영리법인은 법정상속분 대상이 아니라 합산 채무를 분담하지 않음(부담부 유증 경고 없음)", () => {
    expect(per(legacy).corp.debtShare).toBe(0);
    expect(legacy.warnings.some((w) => w.includes("채무·공과금·장례비를 분담했습니다"))).toBe(false);
  });

  it("상속인별 ④·⑥·⑪·⑮ = debtItems 동치 (장남 ④ 347,500,000 · 수정 전 497,500,000)", () => {
    for (const id of ["ch", "c2", "corp"]) {
      const a = per(legacy)[id];
      const b = per(viaItems)[id];
      expect([a.taxableValueShare, a.taxBaseShare, a.computedTaxShare, a.finalTax]).toEqual(
        [b.taxableValueShare, b.taxBaseShare, b.computedTaxShare, b.finalTax],
      );
    }
    expect(per(legacy).ch.taxableValueShare).toBe(347_500_000);
  });
});

describe("B 채무 2억 · 자산 20억 협의분할 안 함 · 배우자 + 자녀 2", () => {
  const heirs = [SP, CH, C2];
  const legacy = calcInheritanceTax(mk(heirs, [unsplit("e", 2_000_000_000)], [], 200_000_000));
  const viaItems = calcInheritanceTax(mk(heirs, [unsplit("e", 2_000_000_000)], [], 200_000_000, { debtItems: debtItem(200_000_000) }));

  it("Σ상속인별 ④ = ④ 1,795,000,000 (수정 전 1,995,000,000)", () => {
    expect(legacy.taxableEstateValue).toBe(1_795_000_000);
    expect(sumTV(legacy, ["sp", "ch", "c2"])).toBe(1_795_000_000);
  });

  it("상속인별 ⑥·⑮ = debtItems 동치 — 배우자 ⑥ 224,387,755 · ⑮ 40,353,979 (수정 전 191,052,527 · 34,358,960)", () => {
    for (const id of ["sp", "ch", "c2"]) {
      expect(per(legacy)[id].taxBaseShare).toBe(per(viaItems)[id].taxBaseShare);
      expect(per(legacy)[id].finalTax).toBe(per(viaItems)[id].finalTax);
    }
    expect(per(legacy).sp.taxBaseShare).toBe(224_387_755);
    expect(per(legacy).sp.finalTax).toBe(40_353_979);
  });

  it("결정세액 94,159,285 (수정 전 94,159,286 — 신고세액공제를 상속인별 반올림 합으로 맞추는 경로)", () => {
    expect(legacy.finalTax).toBe(94_159_285);
    expect(legacy.finalTax).toBe(viaItems.finalTax);
  });

  it("상속인별 합산 채무 echo — 법정상속분 3:2:2 · 합 = 합산 입력 2억 · 채무(§14①3호) 행엔 섞지 않음", () => {
    expect(legacy.heirAllocationResult!.aggregateDebtTotal).toBe(200_000_000);
    const shares = ["sp", "ch", "c2"].map((id) => per(legacy)[id].aggregateDebtShare ?? 0);
    expect(shares.reduce((s, v) => s + v, 0)).toBe(200_000_000);
    expect(shares).toEqual([85_714_286, 57_142_857, 57_142_857]);
    expect(per(legacy).sp.debtPrincipalShare).toBe(0);
    expect(per(legacy).sp.debtShare).toBe(
      (per(legacy).sp.debtPrincipalShare ?? 0) + (per(legacy).sp.publicChargeShare ?? 0) +
        (per(legacy).sp.funeralShare ?? 0) + (per(legacy).sp.aggregateDebtShare ?? 0),
    );
  });

  it("배부표 ㉡ 「공과금·채무 합산 입력」 행 — 합계 2억·상속인별 echo · 합계 열 산식 = ④", () => {
    const row = aggRow(legacy, heirs)!;
    expect(row.rowNo).toBe("㉡");
    expect(row.label).toContain("공과금·채무 합산 입력");
    expect(row.total).toBe(200_000_000);
    expect(row.perHeir).toEqual({ sp: 85_714_286, ch: 57_142_857, c2: 57_142_857 });
    expect(labelSum(legacy, heirs)).toBe(legacy.taxableEstateValue);
  });

  it("형제 행 자기일관 — *1·*2 상속인별 합 = 합계 (결과 상세 카드가 쓰는 taxableValueShare 기준 · 수정 전 +200,000,000)", () => {
    const rows = buildSummaryTable(legacy, heirs).rows;
    for (const id of ["row-s1-distributableBase", "row-s2-surchargeTarget"]) {
      const row = rows.find((x) => x.rowId === id)!;
      const sum = Object.values(row.perHeir).reduce<number>((s, v) => s + (v ?? 0), 0);
      expect(sum).toBe(row.total);
    }
  });

  it("고지 — 법정상속분 배분·공과금 비율 확인 필요 1줄 · debtItems 입력엔 행·고지 없음", () => {
    const keys = (r: InheritanceTaxResult) =>
      buildAllocationNotices(buildSummaryTable(r, heirs), r.finalTax).map((n) => n.key);
    expect(keys(legacy)).toContain("aggregate-debt-legal-share-note");
    expect(keys(viaItems)).not.toContain("aggregate-debt-legal-share-note");
    expect(aggRow(viaItems, heirs)).toBeUndefined();
    expect(labelSum(viaItems, heirs)).toBe(viaItems.taxableEstateValue);
  });

  it("협의분할 미입력 법정상속분 안내(usedLegalShareFallback) — 자산을 모두 분할해도 합산 채무가 있으면 true", () => {
    const split = calcInheritanceTax(mk(heirs, [toHeir("a", "sp", 1_000_000_000), toHeir("b", "ch", 1_000_000_000)], [], 200_000_000));
    expect(split.heirAllocationResult!.usedLegalShareFallback).toBe(true);
    const none = calcInheritanceTax(mk(heirs, [toHeir("a", "sp", 1_000_000_000), toHeir("b", "ch", 1_000_000_000)], [], 0));
    expect(none.heirAllocationResult!.usedLegalShareFallback).toBe(false);
    expect(aggRow(none, heirs)).toBeUndefined();
  });

  it("부표2 「협의분할 미입력 자산은 명세(나)에서 생략」 안내는 자산 기준 — 자산 전부 분할 + 합산 채무면 없음 · 미분할 자산이 있으면 있음", () => {
    const splitItems = [toHeir("a", "sp", 1_000_000_000), toHeir("b", "ch", 1_000_000_000)];
    const split = calcInheritanceTax(mk(heirs, splitItems, [], 200_000_000));
    expect(buildBuppyo2Data(split, heirs, splitItems, []).every((d) => !d.usedLegalShareFallback)).toBe(true);
    const unsplitItems = [unsplit("e", 2_000_000_000)];
    expect(buildBuppyo2Data(legacy, heirs, unsplitItems, []).every((d) => d.usedLegalShareFallback)).toBe(true);
    // 화면·PDF 공용 「신고서 항목 주석」에 싣는다
    const hasNote = (d: { notes: string[] }) => d.notes.some((n) => n.includes("명세(나)에서 생략"));
    expect(buildBuppyo2Data(legacy, heirs, unsplitItems, []).every(hasNote)).toBe(true);
    expect(buildBuppyo2Data(split, heirs, splitItems, []).some(hasNote)).toBe(false);
  });
});

describe("B3 채무 8억 + 장남 증여 5억 — 장남 ⑮ 음수 해소", () => {
  const heirs = [SP, CH, C2];
  const g = [{
    isHeir: true, priorGiftTaxBaseInputMode: "manual", giftDate: "2020-06-01", doneeId: "ch",
    giftAmount: 500_000_000, giftTaxBase: 450_000_000, giftTaxPaid: 80_000_000,
  } as PriorGift];
  const legacy = calcInheritanceTax(mk(heirs, [unsplit("e", 2_000_000_000)], g, 800_000_000));
  const viaItems = calcInheritanceTax(mk(heirs, [unsplit("e", 2_000_000_000)], g, 800_000_000, { debtItems: debtItem(800_000_000) }));

  it("장남 ⑮ 1,154,650 (수정 전 −206,015) = debtItems 동치 · 음수 없음", () => {
    expect(per(legacy).ch.finalTax).toBe(1_154_650);
    for (const id of ["sp", "ch", "c2"]) {
      expect(per(legacy)[id].finalTax).toBe(per(viaItems)[id].finalTax);
      expect(per(legacy)[id].finalTax).toBeGreaterThanOrEqual(0);
    }
  });

  it("결정세액 3,187,143 (수정 전 3,187,142) = debtItems 동치 · Σ상속인별 ④ = ④", () => {
    expect(legacy.finalTax).toBe(3_187_143);
    expect(legacy.finalTax).toBe(viaItems.finalTax);
    expect(sumTV(legacy, ["sp", "ch", "c2"])).toBe(legacy.taxableEstateValue);
  });
});

describe("A 넘는 금액 사례(2015 개시, 합산 채무 10억) — ④ 라벨 산식 합 = ④", () => {
  const DIL = { id: "dil", relation: "other", name: "며느리", isHeir: false } as Heir;
  const heirs = [SP, CH, DIL];
  const r = calcInheritanceTax(mk(heirs, [toHeir("a", "sp", 200_000_000), toHeir("b", "ch", 100_000_000)], [
    { isHeir: true, priorGiftTaxBaseInputMode: "manual", giftDate: "2012-06-01", doneeId: "ch", giftAmount: 1_000_000_000, giftTaxBase: 970_000_000, giftTaxPaid: 300_000_000 } as PriorGift,
    { isHeir: false, priorGiftTaxBaseInputMode: "manual", giftDate: "2013-06-01", doneeId: "dil", giftAmount: 1_000_000_000, giftTaxBase: 970_000_000, giftTaxPaid: 300_000_000 } as PriorGift,
  ], 1_000_000_000, { deathDate: "2015-06-01" }));

  it("합계 열 ① − ㉠ − ㉡(합산 행 포함) + 넘는 금액 + ② + ③ = ④ 2,000,000,000 (수정 전 3,000,000,000) · 결정세액 14,400,000 불변", () => {
    expect(aggRow(r, heirs)?.total).toBe(1_000_000_000);
    expect(labelSum(r, heirs)).toBe(2_000_000_000);
    expect(r.taxableEstateValue).toBe(2_000_000_000);
    expect(r.finalTax).toBe(14_400_000);
  });
});

describe("비거주자 합산 채무 — §14② 배제라 배부 대상 아님", () => {
  const heirs = [SP, CH, C2];
  const r = calcInheritanceTax(mk(heirs, [unsplit("e", 2_000_000_000)], [], 200_000_000, { decedentType: "non_resident" }));

  it("합산 채무 echo·행 없음 · 상속인별 분담 0", () => {
    expect(r.heirAllocationResult!.aggregateDebtTotal).toBeUndefined();
    expect(aggRow(r, heirs)).toBeUndefined();
    for (const id of ["sp", "ch", "c2"]) expect(per(r)[id].aggregateDebtShare ?? 0).toBe(0);
  });
});

describe("C2 순재산 음수 — 장남 단독 상속인(1억 협의분할) + 영리법인 유증 9억 + 합산 채무 3억", () => {
  // 채무 3억이 법정상속분(장남 단독 100%)으로 귀속(97다8809)되어 장남 다목이 음수 → 0으로 보고, 넘는 금액은 나머지 사람
  //   (여기서는 영리법인뿐)에게 비율로 나눈다(사용자 결정 2026-12-25 N-06 — 종전 「영리법인 유증 몫 깎기」와 결과가 같다).
  //   순재산이 음수인 경우를 직접 다룬 해석례는 없어 엔진이 「확인 필요」 경고를 낸다(inheritance-corporate-exemption-step.ts).
  //   수정 전(합산 채무 미배분) 결정세액 19,689,604 · 장남 ④ 95,000,000 · 영리법인 면제 128,201,439.
  const heirs = [CH, CORP];
  const items = [toHeir("a", "ch", 100_000_000), toHeir("cp", "corp", 900_000_000)];
  const legacy = calcInheritanceTax(mk(heirs, items, [], 300_000_000, { legatee: 900_000_000 }));
  const viaItems = calcInheritanceTax(mk(heirs, items, [], 300_000_000, { legatee: 900_000_000, debtItems: debtItem(300_000_000) }));

  it("결정세액 0 (수정 전 19,689,604) = debtItems 동치 · 영리법인 면제 = 산출세액 전액 148,500,000", () => {
    expect(legacy.finalTax).toBe(0);
    expect(legacy.finalTax).toBe(viaItems.finalTax);
    expect(per(legacy).corp.corporateBequestExemption).toBe(148_500_000);
    expect(per(legacy).corp.corporateBequestExemption).toBe(per(viaItems).corp.corporateBequestExemption);
  });

  it("장남 ④ 0 (수정 전 95,000,000) · 합산 채무 3억 전부 장남 분담", () => {
    expect(per(legacy).ch.taxableValueShare).toBe(0);
    expect(per(legacy).ch.aggregateDebtShare).toBe(300_000_000);
    expect(per(legacy).ch.taxableValueShare).toBe(per(viaItems).ch.taxableValueShare);
  });

  it("넘는 금액 205,000,000원(1억 − 채무 3억 − 장례비 500만) echo + 「확인 필요」 경고 = debtItems 동치", () => {
    for (const r of [legacy, viaItems]) {
      expect(r.heirAllocationResult!.negativeNetShareByHeir).toEqual({ ch: 205_000_000 });
      expect(r.heirAllocationResult!.corporateBequestOverflowCapped).toBeUndefined();
      const w = r.warnings.find((x) => x.includes("영리법인 유증분 면제세액이 이 방식에 따라 달라집니다"));
      expect(w).toContain("넘는 금액 205,000,000원");
      expect(w).toContain("확인 필요");
    }
  });
});

describe("법정상속인 없음(영리법인 유증 + 수유자) + 합산 채무 — 배분 대상이 없어 echo·행·고지 없음", () => {
  const CORP_X = {
    id: "corp", relation: "corporate", name: "법인", isHeir: false, isForProfit: true,
    shareholders: [],
  } as Heir;
  const LEG = { id: "leg", relation: "legatee", name: "수유자", isHeir: false } as Heir;
  const heirs = [CORP_X, LEG];
  const items = [toHeir("cp", "corp", 900_000_000), toHeir("l", "leg", 500_000_000)];
  const legacy = calcInheritanceTax(mk(heirs, items, [], 300_000_000, { legatee: 1_400_000_000 }));
  const viaItems = calcInheritanceTax(mk(heirs, items, [], 300_000_000, { legatee: 1_400_000_000, debtItems: debtItem(300_000_000) }));

  it("aggregateDebtTotal 없음 · 상속인별 분담 0 · 결정세액 = debtItems 동치", () => {
    expect(legacy.heirAllocationResult).toBeDefined();
    expect(legacy.heirAllocationResult!.aggregateDebtTotal).toBeUndefined();
    for (const id of ["corp", "leg"]) expect(per(legacy)[id].aggregateDebtShare ?? 0).toBe(0);
    expect(legacy.finalTax).toBe(viaItems.finalTax);
  });

  it("배부표 「공과금·채무 합산 입력」 행·법정상속분 배분 고지 없음", () => {
    expect(aggRow(legacy, heirs)).toBeUndefined();
    const keys = buildAllocationNotices(buildSummaryTable(legacy, heirs), legacy.finalTax).map((n) => n.key);
    expect(keys).not.toContain("aggregate-debt-legal-share-note");
  });
});
