// anchor — §99의2·§98의8 취득 원인 게이트 (사용자 결정 2026-12-26)
//
// 두 조문 모두 「사업주체 등과 최초로 매매계약」한 사람만 대상이다(법 §99의2① · §98의8①). 종전에는 취득 원인을 보지 않아
// 증여·상속으로 받은 주택에도 감면이 적용됐다.
//   · 증여: 서울고법 2019.3.21. 선고 2018누71351 · 조심 2019중1175 (§99의2 — 배우자에게서 분양권 지분 증여)
//   · 완공 주택 상속: 국세청 사전-2015-법령해석재산-0240 (§99의2)
//   · 분양권 상속 후 상속인 잔금: 직접 해석 없음 — 대법원 2011두13088(§99의3) 유추
//   · §98의8: 직접 해석 없음 — 같은 문언의 유추
import { describe, it, expect } from "vitest";
import { unsold98AcquisitionCauseReason, asksInheritedPresaleQuestion, asksRowGiftQuestion } from "@/lib/tax-engine/transfer-reductions/unsold-98-acquisition-cause";
import { resolveSpecialHouseExclusions } from "@/lib/tax-engine/transfer-reductions/unsold-hybrid-p5";
import { calculateTransferTax, type TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import { makeMockRates, baseTransferInput } from "../_helpers/mock-rates";

const rates = makeMockRates();
const IDS = ["unsold_99_2", "unsold_98_8"] as const;

const R992 = {
  type: "unsold_99_2" as const, houseType992: "new_or_unsold", contractDate992: new Date("2013-05-01"),
  acquisitionPrice992: 500_000_000, exclusiveAreaSqm992: 80,
  meetsHouseTypeRequirement992: true, isNotExcludedSelfBuilt992: true, isNotRecontract992: true, hasConfirmationSeal992: true,
  standardPriceAtAcquisition992: 100_000_000, standardPriceAt5Years992: 160_000_000, standardPriceAtTransfer992: 250_000_000,
};

const run = (over: Partial<TransferTaxInput>, reductions: unknown[] = [R992]) =>
  calculateTransferTax(
    baseTransferInput({
      transferPrice: 525_000_000, acquisitionPrice: 300_000_000, expenses: 0,
      acquisitionDate: new Date("2013-06-01"), transferDate: new Date("2016-01-01"),
      isOneHousehold: false, householdHousingCount: 2, residencePeriodMonths: 0,
      reductions: reductions as TransferTaxInput["reductions"],
      ...over,
    }),
    rates,
  );

describe("leaf — 조문 × 취득 원인", () => {
  it("증여·이월과세 증여는 불성립, 매매·신축은 게이트 밖 · 근거는 조문별", () => {
    for (const id of IDS) {
      for (const c of ["gift", "carryover_gift"]) expect(unsold98AcquisitionCauseReason(id, c)?.code).toBe("ACQUIRED_BY_GIFT");
      for (const c of ["purchase", "newConstruction", "burdened_gift"]) expect(unsold98AcquisitionCauseReason(id, c)).toBeUndefined();
    }
    expect(unsold98AcquisitionCauseReason("unsold_99_2", "gift")?.message).toContain("2018누71351");
    expect(unsold98AcquisitionCauseReason("unsold_98_8", "gift")?.message).toContain("확인 필요");
    expect(unsold98AcquisitionCauseReason("unsold_98_8", "gift")?.message).not.toContain("2018누71351 (§98의8");
  });

  it("상속 — 분양권 「예」만 적용, 「아니오」 불성립, 빈 값 확인 필요", () => {
    for (const id of IDS) {
      expect(asksInheritedPresaleQuestion(id, "inheritance")).toBe(true);
      expect(unsold98AcquisitionCauseReason(id, "inheritance", { inheritedPresaleCompletedByHeir: "yes" })).toBeUndefined();
      expect(unsold98AcquisitionCauseReason(id, "inheritance", { inheritedPresaleCompletedByHeir: "no" })?.code).toBe("ACQUIRED_BY_INHERITANCE");
      expect(unsold98AcquisitionCauseReason(id, "inheritance")?.unconfirmed).toBe(true);
    }
    expect(unsold98AcquisitionCauseReason("unsold_99_2", "inheritance", { inheritedPresaleCompletedByHeir: "no" })?.message).toContain("사전-2015-법령해석재산-0240");
  });
});

describe("엔진 — §99의2 5년 이내", () => {
  const none = run({ acquisitionCause: "purchase" }, []);

  it("대조군 — 매매 취득은 100% 감면", () => {
    const r = run({ acquisitionCause: "purchase" });
    expect(r.reductionAmount).toBeGreaterThan(0);
    expect(r.totalTax).toBeLessThan(none.totalTax);
  });

  it("증여·이월과세 증여·완공 주택 상속은 감면 없음 = 미선택 세액 + 고지", () => {
    for (const over of [
      { acquisitionCause: "gift" as const },
      { acquisitionCause: "carryover_gift" as const },
      { acquisitionCause: "inheritance" as const, inheritedPresaleCompletedByHeir: "no" as const },
    ]) {
      const r = run(over);
      expect(r.reductionAmount).toBe(0);
      expect(r.totalTax).toBe(run(over, []).totalTax);
      expect(r.warnings?.some((w) => w.includes("§99의2"))).toBe(true);
    }
  });
});

describe("명부 행 — 증여·상속 감면주택은 주택 수에서 빠지지 않는다", () => {
  const T = new Date("2018-07-22");
  it("증여 토글·상속 행", () => {
    for (const article of IDS) {
      expect(asksRowGiftQuestion(article)).toBe(true);
      const acq = new Date(article === "unsold_99_2" ? "2013-06-01" : "2015-06-01");
      const e = { article, houseId: "h2", houseAcquisitionDate: acq, houseContractDate: acq, requirementsConfirmed: true };
      expect(resolveSpecialHouseExclusions([e], T).excludedCount, article).toBe(1);
      expect(resolveSpecialHouseExclusions([{ ...e, acquiredByGift: true }], T).excludedCount, article).toBe(0);
      expect(resolveSpecialHouseExclusions([{ ...e, isInherited: true, inheritedPresaleCompletedByHeir: "no" as const }], T).excludedCount, article).toBe(0);
    }
  });
});
