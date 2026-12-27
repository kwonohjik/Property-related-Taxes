/**
 * Anchor — §23의2 동거주택 상속공제: 상속인별 요건 판정 × 동거주택 지분
 *
 * 근거:
 *   - 상증법 §23의2①1호(상속인 범위·10년 동거)·3호(동거한 상속인이 상속받은 주택)
 *   - 별지 제6호의2서식 ⑤ 동거주택지분 · ⑧ 요건충족 지분 · ⑨ 계 · ⑩ ②×⑨ · ⑪ 한도 1칸
 *   - 재산세과-97(2010.02.16.)·서면-2022-상속증여-3987: 「공제요건을 충족하는 상속인의 지분 상당액」
 *   - 조심 2016중3945: 요건 상속인 지분 초과분 배제 처분 정당
 *
 * 산식: 공제대상액 = floor((평가가액 − 담보채무) × 요건충족 분배액 합 ÷ 동거주택 분배액 합계)
 *       → 율(시기별) → 한도(1회).
 * 직접 입력 모드: 지분 곱셈 없음. 요건 충족자 0명 ∧ 10년 미달 동거 선언 상속인 ≥1명이면 0.
 *
 * Pre-Do RED 기록(구현 전 실측)은 PR 본문·보고에 남긴다.
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type {
  EstateItem,
  Heir,
  HeirAllocation,
  InheritanceTaxInput,
} from "@/lib/tax-engine/types/inheritance-gift.types";

const SON_BIRTH = "1980-01-01";
const START_14Y = "2010-01-01"; // 2024-03-01 기준 유효 14년
const START_6Y = "2018-01-01"; // 2024-03-01 기준 유효 6년

const son = (id: string, name: string, start?: string, declared = true): Heir => ({
  id,
  name,
  relation: "child",
  birthDate: SON_BIRTH,
  isCohabitant: declared ? true : undefined,
  cohabitStartDate: start,
});
const spouse = (extra: Partial<Heir> = {}): Heir => ({
  id: "sp",
  name: "배우자",
  relation: "spouse",
  ...extra,
});

interface CaseOpts {
  deathDate?: string;
  heirs: Heir[];
  houseValue?: number;
  securedDebt?: number;
  allocations?: HeirAllocation[];
  designated?: boolean;
  rightType?: EstateItem["cohabitHouseRightType"];
  stdPrice?: number;
  directAmount?: number;
}

function build(o: CaseOpts): InheritanceTaxInput {
  const houseValue = o.houseValue ?? 500_000_000;
  const designated = o.designated ?? true;
  const house: EstateItem = {
    id: "house",
    category: "real_estate_apartment",
    name: "동거주택",
    marketValue: houseValue,
    ...(designated ? { isCohabitantHouse: true } : {}),
    ...(o.rightType ? { cohabitHouseRightType: o.rightType } : {}),
    ...(o.allocations !== undefined ? { heirAllocations: o.allocations } : {}),
  } as EstateItem;
  return {
    decedentType: "resident",
    deathDate: o.deathDate ?? "2024-03-01",
    estateItems: [
      house,
      { id: "cash", category: "cash", name: "현금", marketValue: 3_000_000_000 } as EstateItem,
    ],
    heirs: o.heirs,
    preGiftsWithin10Years: [],
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    debtItems: [],
    deductionInput: {
      heirs: o.heirs,
      spouseActualAmount: 0,
      netFinancialAssets: 0,
      cohabitHouseStdPrice: o.stdPrice ?? (designated ? houseValue : 0),
      ...(o.securedDebt ? { cohabitSecuredDebt: o.securedDebt } : {}),
      ...(o.rightType ? { cohabitHouseRightType: o.rightType } : {}),
      ...(o.directAmount !== undefined ? { cohabitDirectAmount: o.directAmount } : {}),
      farmingAssetValue: 0,
      familyBusinessValue: 0,
    },
    creditInput: { priorGifts: [], isFiledOnTime: true },
  } as InheritanceTaxInput;
}

const run = (o: CaseOpts) => {
  const r = calcInheritanceTax(build(o));
  return {
    r,
    deduction: r.deductionDetail?.cohabitationDeduction,
    detail: r.deductionDetail?.cohabitDeductionDetail,
  };
};

describe("§23의2 동거주택공제 — 상속인별 요건 × 지분 (CH-SHARE)", () => {
  it("C1 아들(14년) 단독 5억 → 5억", () => {
    const { deduction, detail } = run({
      heirs: [spouse(), son("s1", "아들", START_14Y)],
      allocations: [{ heirId: "s1", amount: 500_000_000 }],
    });
    expect(deduction).toBe(500_000_000);
    expect(detail?.qualifiedBase).toBe(500_000_000);
    expect(detail?.heirJudgments?.[0]?.cohabitYears?.effectiveYears).toBe(14);
  });

  it("C1b 동거 시작일 미입력(선언만) → 선언 신뢰 5억", () => {
    const { deduction, detail } = run({
      heirs: [spouse(), son("s1", "아들", undefined)],
      allocations: [{ heirId: "s1", amount: 500_000_000 }],
    });
    expect(deduction).toBe(500_000_000);
    expect(detail?.heirJudgments?.[0]?.qualified).toBe(true);
    expect(detail?.heirJudgments?.[0]?.cohabitYears).toBeUndefined();
  });

  it("C2 아들(14년) 2.5억 + 배우자 2.5억 → 5억×1/2 = 2.5억", () => {
    const { deduction, detail } = run({
      heirs: [spouse(), son("s1", "아들", START_14Y)],
      allocations: [
        { heirId: "s1", amount: 250_000_000 },
        { heirId: "sp", amount: 250_000_000 },
      ],
    });
    expect(deduction).toBe(250_000_000);
    expect(detail?.qualifiedAllocationTotal).toBe(250_000_000);
    expect(detail?.allocationTotal).toBe(500_000_000);
    expect(detail?.qualifiedBase).toBe(250_000_000);
  });

  it("C3 배우자 단독 상속 · 아들(14년) 분배 없음 → 0 (no_qualified_share)", () => {
    const { deduction, detail } = run({
      heirs: [spouse(), son("s1", "아들", START_14Y)],
      allocations: [{ heirId: "sp", amount: 500_000_000 }],
    });
    expect(deduction).toBe(0);
    expect(detail?.isExcluded).toBe(true);
    expect(detail?.exclusionReason).toBe("no_qualified_share");
  });

  describe("C4 아들(14년) 5억 단독 · 딸(6년 선언) 분배 없음 — 상속인 순서 무관", () => {
    const d = son("d1", "딸", START_6Y);
    const s = son("s1", "아들", START_14Y);
    const allocations = [{ heirId: "s1", amount: 500_000_000 }];
    it("[딸, 아들] → 5억", () => {
      expect(run({ heirs: [spouse(), d, s], allocations }).deduction).toBe(500_000_000);
    });
    it("[아들, 딸] → 5억", () => {
      expect(run({ heirs: [spouse(), s, d], allocations }).deduction).toBe(500_000_000);
    });
  });

  it("C5 아들1·아들2(14년) 각 1.5억 + 배우자 2억 → 5억×3/5 = 3억", () => {
    const { deduction } = run({
      heirs: [spouse(), son("s1", "아들1", START_14Y), son("s2", "아들2", START_14Y)],
      allocations: [
        { heirId: "s1", amount: 150_000_000 },
        { heirId: "s2", amount: 150_000_000 },
        { heirId: "sp", amount: 200_000_000 },
      ],
    });
    expect(deduction).toBe(300_000_000);
  });

  describe("C6 아들A(14년) 2.5억 + 아들B(6년) 2.5억 → B 지분 제외 2.5억 — 순서 무관", () => {
    const a = son("sa", "아들A", START_14Y);
    const b = son("sb", "아들B", START_6Y);
    const allocations = [
      { heirId: "sa", amount: 250_000_000 },
      { heirId: "sb", amount: 250_000_000 },
    ];
    it("[A, B] → 2.5억 + 아들B 10년 미달 경고", () => {
      const { r, deduction, detail } = run({ heirs: [spouse(), a, b], allocations });
      expect(deduction).toBe(250_000_000);
      const jb = detail?.heirJudgments?.find((j) => j.heirId === "sb");
      expect(jb?.qualified).toBe(false);
      expect(jb?.failReason).toBe("under_ten_years");
      expect(
        (r.warnings ?? []).some(
          (w) => w.startsWith("동거연수 6년 2개월(아들B)") && w.includes("지분은 동거주택 상속공제에서 제외"),
        ),
      ).toBe(true);
    });
    it("[B, A] → 2.5억", () => {
      expect(run({ heirs: [spouse(), b, a], allocations }).deduction).toBe(250_000_000);
    });
    it("이름 없는 아들B → 경고에 내부 id 대신 관계 「자녀」", () => {
      const { r } = run({ heirs: [spouse(), a, { ...b, name: undefined }], allocations });
      const w = (r.warnings ?? []).find((x) => x.startsWith("동거연수 6년 2개월("));
      expect(w?.startsWith("동거연수 6년 2개월(자녀)")).toBe(true);
    });
  });

  it("C7 평가 8억·담보채무 2억, 아들 4억 + 배우자 4억 → (8억−2억)×1/2 = 3억", () => {
    const { deduction, detail } = run({
      heirs: [spouse(), son("s1", "아들", START_14Y)],
      houseValue: 800_000_000,
      securedDebt: 200_000_000,
      allocations: [
        { heirId: "s1", amount: 400_000_000 },
        { heirId: "sp", amount: 400_000_000 },
      ],
    });
    expect(deduction).toBe(300_000_000);
    expect(detail?.base).toBe(600_000_000);
    expect(detail?.qualifiedBase).toBe(300_000_000);
  });

  it("C8a 2019 상속(80%/5억), 아들(유효 14년) 2.5억 + 배우자 2.5억 → 2.5억×80% = 2억", () => {
    const { deduction, detail } = run({
      deathDate: "2019-06-01",
      heirs: [spouse(), son("s1", "아들", "2005-01-01")],
      allocations: [
        { heirId: "s1", amount: 250_000_000 },
        { heirId: "sp", amount: 250_000_000 },
      ],
    });
    expect(detail?.heirJudgments?.[0]?.cohabitYears?.effectiveYears).toBe(14);
    expect(deduction).toBe(200_000_000);
  });

  it("C9a 주택 20억, 아들 10억 + 배우자 10억 → 10억 → 한도 6억", () => {
    const { deduction } = run({
      heirs: [spouse(), son("s1", "아들", START_14Y)],
      houseValue: 2_000_000_000,
      allocations: [
        { heirId: "s1", amount: 1_000_000_000 },
        { heirId: "sp", amount: 1_000_000_000 },
      ],
    });
    expect(deduction).toBe(600_000_000);
  });

  it("C9b 주택 20억, 아들1·아들2 각 5억 + 배우자 10억 → 10억 → 한도 1회 6억(12억 아님)", () => {
    const { deduction, detail } = run({
      heirs: [spouse(), son("s1", "아들1", START_14Y), son("s2", "아들2", START_14Y)],
      houseValue: 2_000_000_000,
      allocations: [
        { heirId: "s1", amount: 500_000_000 },
        { heirId: "s2", amount: 500_000_000 },
        { heirId: "sp", amount: 1_000_000_000 },
      ],
    });
    expect(deduction).toBe(600_000_000);
    expect(detail?.rawDeduction).toBe(1_000_000_000);
  });

  it("C10 배우자 isCohabitant=true(API 직접) 단독 → 관계 부적격 0", () => {
    const { deduction, detail } = run({
      heirs: [spouse({ isCohabitant: true, cohabitStartDate: START_14Y, birthDate: "1950-01-01" })],
      allocations: [{ heirId: "sp", amount: 500_000_000 }],
    });
    expect(deduction).toBe(0);
    expect(detail?.exclusionReason).toBe("no_qualified_share");
    expect(detail?.heirJudgments?.[0]?.failReason).toBe("relation");
  });

  describe("C10b 대습상속인 배우자 — 2022.1.1. 개정 시기 게이트", () => {
    const subSpouse: Heir = {
      id: "ss",
      name: "며느리",
      relation: "other",
      isSubstituteInheritance: true,
      isCohabitant: true,
      cohabitStartDate: "2005-01-01",
      birthDate: "1975-01-01",
    };
    const allocations = [{ heirId: "ss", amount: 500_000_000 }];
    it("2021-06-01 상속 → 부적격 0", () => {
      expect(run({ deathDate: "2021-06-01", heirs: [subSpouse], allocations }).deduction).toBe(0);
    });
    it("2022-06-01 상속 → 적격 5억", () => {
      expect(run({ deathDate: "2022-06-01", heirs: [subSpouse], allocations }).deduction).toBe(
        500_000_000,
      );
    });
  });

  describe("C11 동거주택 지정 · 협의분할 없음 → 엔진 0 (share_missing)", () => {
    it("heirAllocations undefined", () => {
      const { deduction, detail } = run({ heirs: [spouse(), son("s1", "아들", START_14Y)] });
      expect(deduction).toBe(0);
      expect(detail?.isExcluded).toBe(true);
      expect(detail?.exclusionReason).toBe("share_missing");
    });
    it("heirAllocations []", () => {
      const { deduction, detail } = run({
        heirs: [spouse(), son("s1", "아들", START_14Y)],
        allocations: [],
      });
      expect(deduction).toBe(0);
      expect(detail?.exclusionReason).toBe("share_missing");
    });
  });

  it("C12 주택 미지정 · 상속주택가액 5억 수동 입력 → 엔진 0 (share_missing)", () => {
    const { deduction, detail } = run({
      heirs: [spouse(), son("s1", "아들", START_14Y)],
      designated: false,
      stdPrice: 500_000_000,
    });
    expect(deduction).toBe(0);
    expect(detail?.exclusionReason).toBe("share_missing");
  });

  describe("직접 입력 모드 — 지분 곱셈 없음, 상속인 순서와 무관한 10년 게이트", () => {
    it("C13 직접 7억, 아들 1명 6년 미달만 선언 → 0 (under_ten_years)", () => {
      const { deduction, detail } = run({
        heirs: [spouse(), son("s1", "아들", START_6Y)],
        designated: false,
        directAmount: 700_000_000,
      });
      expect(deduction).toBe(0);
      expect(detail?.isExcluded).toBe(true);
      expect(detail?.exclusionReason).toBe("under_ten_years");
    });
    it("C13-AB 직접 7억, 아들A 14년 + 아들B 6년 선언 → 한도 6억", () => {
      const { deduction, detail } = run({
        heirs: [spouse(), son("sa", "아들A", START_14Y), son("sb", "아들B", START_6Y)],
        designated: false,
        directAmount: 700_000_000,
      });
      expect(deduction).toBe(600_000_000);
      expect(detail?.isExcluded).not.toBe(true);
    });
    it("C13-BA 순서 바꿔도 6억", () => {
      const { deduction } = run({
        heirs: [spouse(), son("sb", "아들B", START_6Y), son("sa", "아들A", START_14Y)],
        designated: false,
        directAmount: 700_000_000,
      });
      expect(deduction).toBe(600_000_000);
    });
    it("C13b 직접 7억, 2018-06-01 상속 → 한도 5억", () => {
      const { deduction } = run({
        deathDate: "2018-06-01",
        heirs: [spouse(), son("s1", "아들", undefined)],
        designated: false,
        directAmount: 700_000_000,
      });
      expect(deduction).toBe(500_000_000);
    });
    it("C13d 직접 3억 · 배우자 + 아들(미선언) + 차남(선언, 시작일 없음) → 3억, 판정 echo는 동거 선언 상속인만", () => {
      const { deduction, detail } = run({
        heirs: [spouse(), son("s1", "장남", undefined, false), son("s2", "차남", undefined)],
        designated: false,
        directAmount: 300_000_000,
      });
      expect(deduction).toBe(300_000_000);
      expect(detail?.heirJudgments?.map((j) => [j.heirId, j.qualified])).toEqual([["s2", true]]);
    });
    it("C13e 직접 3억 · 동거 선언 상속인 없음 → 판정 echo 없음", () => {
      const { detail } = run({
        heirs: [spouse(), son("s1", "아들", undefined, false)],
        designated: false,
        directAmount: 300_000_000,
      });
      expect(detail?.heirJudgments).toBeUndefined();
    });
    it("C13c 직접 7억, 동거 선언 상속인 없음 → 직접 입력값(한도 6억)", () => {
      const { deduction } = run({
        heirs: [spouse(), son("s1", "아들", undefined, false)],
        designated: false,
        directAmount: 700_000_000,
      });
      expect(deduction).toBe(600_000_000);
    });
  });

  it("C14 청구 없음(주택 미지정·가액 0) → 0, isExcluded 없음", () => {
    const { deduction, detail } = run({
      heirs: [spouse(), son("s1", "아들", START_14Y)],
      designated: false,
    });
    expect(deduction).toBe(0);
    expect(detail?.isExcluded).not.toBe(true);
  });

  it("C15 1+1 입주권 · 분배 없음 → 자산 종류 게이트가 먼저 (one_plus_one_right)", () => {
    const { deduction, detail } = run({
      heirs: [spouse(), son("s1", "아들", START_14Y)],
      rightType: "one_plus_one_right",
    });
    expect(deduction).toBe(0);
    expect(detail?.exclusionReason).toBe("one_plus_one_right");
  });

  it("C16 분배 합계 ≠ 평가액(아들 1억·배우자 1억) → 비율 1/2 → 2.5억", () => {
    const { deduction } = run({
      heirs: [spouse(), son("s1", "아들", START_14Y)],
      allocations: [
        { heirId: "s1", amount: 100_000_000 },
        { heirId: "sp", amount: 100_000_000 },
      ],
    });
    expect(deduction).toBe(250_000_000);
  });

  it("C17 heirs에 없는 heirId 분배 행 → 관계 부적격 0", () => {
    const { deduction, detail } = run({
      heirs: [spouse(), son("s1", "아들", START_14Y)],
      allocations: [{ heirId: "ghost", amount: 500_000_000 }],
    });
    expect(deduction).toBe(0);
    expect(detail?.heirJudgments?.[0]?.failReason).toBe("relation");
  });
});
