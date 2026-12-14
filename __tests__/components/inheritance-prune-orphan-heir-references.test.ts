import { describe, it, expect } from "vitest";
import {
  INITIAL_FORM,
  pruneOrphanHeirReferences,
  type FormState,
} from "@/components/calc/inheritance/shared";
import type {
  EstateItem,
  Heir,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-prior-gift.types";
import { autoComputePriorGiftTax } from "@/lib/calc/prior-gift-auto-tax";

// 상속인 삭제·이력 복원 시 고아 협의분할/doneeId 정리 — 사례 17 화면 재현
// (자산 "prop-..-2" heirId "heir-..-3"가 Heir에 없음 차단 버그)

const heirA: Heir = { id: "heir-1-0", relation: "spouse" };
const heirB: Heir = { id: "heir-1-1", relation: "child" };
const ORPHAN = "heir-1-3"; // 삭제된 상속인

function estate(id: string, allocs: { heirId: string; amount: number }[]): EstateItem {
  return {
    id,
    category: "real_estate" as EstateItem["category"],
    name: id,
    marketValue: allocs.reduce((s, a) => s + a.amount, 0),
    heirAllocations: allocs,
  };
}

describe("pruneOrphanHeirReferences", () => {
  it("A1: 고아 heirId 협의분할 항목만 제거, 유효 항목 보존", () => {
    const form: FormState = {
      ...INITIAL_FORM,
      heirs: [heirA, heirB],
      estateItems: [
        estate("prop-2", [
          { heirId: heirA.id, amount: 100 },
          { heirId: ORPHAN, amount: 100 },
        ]),
      ],
    };
    const next = pruneOrphanHeirReferences(form);
    expect(next.estateItems[0].heirAllocations).toEqual([
      { heirId: heirA.id, amount: 100 },
    ]);
  });

  it("A2: 협의분할이 전부 고아면 undefined로 되돌려 법정상속분 fallback 복귀", () => {
    const form: FormState = {
      ...INITIAL_FORM,
      heirs: [heirA, heirB],
      estateItems: [estate("prop-2", [{ heirId: ORPHAN, amount: 200 }])],
    };
    const next = pruneOrphanHeirReferences(form);
    expect(next.estateItems[0].heirAllocations).toBeUndefined();
  });

  it("A3: 고아 없으면 원본 객체 참조 유지 (불필요 리렌더 방지)", () => {
    const item = estate("prop-2", [{ heirId: heirA.id, amount: 100 }]);
    const form: FormState = {
      ...INITIAL_FORM,
      heirs: [heirA, heirB],
      estateItems: [item],
    };
    const next = pruneOrphanHeirReferences(form);
    expect(next.estateItems[0]).toBe(item);
  });

  it("A4: stockItems·presumedItems·debtItems 동일 정리", () => {
    const form: FormState = {
      ...INITIAL_FORM,
      heirs: [heirA],
      stockItems: [estate("stock-1", [{ heirId: ORPHAN, amount: 50 }])],
      debtItems: [
        {
          id: "debt-1",
          category: "financial",
          name: "은행대출",
          amount: 30,
          heirAllocations: [{ heirId: ORPHAN, amount: 30 }],
        },
      ],
    };
    const next = pruneOrphanHeirReferences(form);
    expect(next.stockItems[0].heirAllocations).toBeUndefined();
    expect(next.debtItems?.[0].heirAllocations).toBeUndefined();
  });

  it("A5: priorGifts.doneeId 고아면 undefined", () => {
    const gift: PriorGift = {
      giftDate: "2020-01-01",
      giftAmount: 1000,
      doneeId: ORPHAN,
    } as PriorGift;
    const valid: PriorGift = {
      giftDate: "2021-01-01",
      giftAmount: 500,
      doneeId: heirA.id,
    } as PriorGift;
    const form: FormState = {
      ...INITIAL_FORM,
      heirs: [heirA],
      priorGifts: [gift, valid],
    };
    const next = pruneOrphanHeirReferences(form);
    expect(next.priorGifts[0].doneeId).toBeUndefined();
    expect(next.priorGifts[1].doneeId).toBe(heirA.id);
  });

  it("A6: debtItems undefined(협의분할 OFF) 상태 보존", () => {
    const form: FormState = {
      ...INITIAL_FORM,
      heirs: [heirA],
      debtItems: undefined,
    };
    const next = pruneOrphanHeirReferences(form);
    expect(next.debtItems).toBeUndefined();
  });

  describe("A7: 사전증여 세액 칸 auto 표지 보정 — 지우기 전 목록 기준 (RO2612 별건 M 사용자 결정 M-1)", () => {
    const row = (p: Partial<PriorGift>): PriorGift =>
      ({ giftDate: "2020-06-01", isHeir: true, doneeId: heirB.id, beneficiaryType: "heir", doneeRelation: "lineal_descendant", priorGiftTaxBaseInputMode: "auto", giftAmount: 200_000_000, ...p }) as PriorGift;
    const r18 = row({ giftDate: "2018-01-01", giftAmount: 100_000_000, giftTaxPaid: 5_000_000 });
    const prune = (gifts: PriorGift[]) => pruneOrphanHeirReferences({ ...INITIAL_FORM, heirs: [heirA], priorGifts: gifts }).priorGifts;

    it("표지 없는 합산 자동값 35,000,000(지운 뒤 단건 20,000,000)에 auto · 값은 그대로(사용자 결정 M-2)", () => {
      const out = prune([r18, row({ giftTaxPaid: 35_000_000 })]);
      expect(out[1]).toMatchObject({ doneeId: undefined, giftTaxPaid: 35_000_000, priorGiftTaxSource: "auto" });
      expect(out[0]).toMatchObject({ doneeId: undefined, giftTaxPaid: 5_000_000, priorGiftTaxSource: "auto" });
    });

    it("직접 친 값(자동값 아님)·manual·이력 링크·영리법인·상속인이 남은 행에는 붙이지 않는다", () => {
      const corp = { giftDate: "2020-06-01", isHeir: false, doneeId: heirB.id, beneficiaryType: "corporate", giftAmount: 300_000_000, giftTaxPaid: 0, corporateGiftComputedTax: 33_000_000 } as PriorGift;
      // 배우자 상속인을 고른 행 — handleDoneeSelect 파생값(spouse)과 같아야 상속인 재파생(syncPriorGiftsToHeirs)이 건드리지 않는다
      const kept = row({ doneeId: heirA.id, doneeRelation: "spouse", giftTaxPaid: 20_000_000 });
      const out = prune([
        r18,
        row({ giftTaxPaid: 33_000_000 }),
        row({ giftDate: "2021-01-01", giftTaxPaid: 20_000_000, priorGiftTaxSource: "manual" }),
        // 이력 링크 행 — 값이 지금 자동값과 같아도(2012 단독 회차 단건값) 붙이지 않는다
        row({ giftDate: "2012-01-01", giftTaxPaid: autoComputePriorGiftTax(200_000_000, "lineal_descendant", "2012-01-01"), sourceCalculationId: "R" }),
        corp,
        kept,
      ]);
      expect(out.map((g) => g.priorGiftTaxSource)).toEqual(["auto", undefined, "manual", undefined, undefined, undefined]);
      expect(out[5]).toBe(kept); // 상속인이 남은 행은 같은 객체
    });

    it("이력 복원 경로(sessionStorage JSON 왕복 → prune) — 지워진 상속인을 가리키는 옛 저장분 자동값에 auto가 붙는다(추정 판정이 영구 표지로 굳는 한계)", () => {
      const saved = JSON.parse(JSON.stringify([r18, row({ giftTaxPaid: 35_000_000 })])) as PriorGift[];
      expect(prune(saved)[1]).toMatchObject({ doneeId: undefined, giftTaxPaid: 35_000_000, priorGiftTaxSource: "auto" });
    });
  });
});
