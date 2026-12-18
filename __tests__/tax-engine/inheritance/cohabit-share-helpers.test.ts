/**
 * §23의2 동거주택 지분 헬퍼 단위 테스트
 *   - resolveCohabitShareSource: 6개 상태(not_claimed ×2 경로·missing_house·multiple_houses·missing_allocation·ok)
 *   - judgeCohabitHeirShares: failReason 3종(relation·not_cohabitant·under_ten_years) + 합계 정수
 */
import { describe, it, expect } from "vitest";
import {
  cohabitHeirDisplayName,
  isCohabitDeductionEligibleRelation,
  judgeCohabitHeirShares,
  resolveCohabitShareSource,
} from "@/lib/tax-engine/deductions/inheritance-cohabit-helpers";
import type { EstateItem, Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

const house = (extra: Partial<EstateItem> = {}): EstateItem =>
  ({ id: "h", category: "real_estate_apartment", name: "주택", marketValue: 5e8, ...extra }) as EstateItem;
const cash = { id: "c", category: "cash", name: "현금", marketValue: 1e8 } as EstateItem;

describe("resolveCohabitShareSource", () => {
  it("직접 입력액 > 0 → not_claimed", () => {
    expect(
      resolveCohabitShareSource([house({ isCohabitantHouse: true })], { cohabitDirectAmount: 1 }).status,
    ).toBe("not_claimed");
  });
  it("자산 종류 게이트 미통과(분양권) → not_claimed", () => {
    expect(
      resolveCohabitShareSource([house({ isCohabitantHouse: true })], {
        cohabitHouseRightType: "sale_right",
      }).status,
    ).toBe("not_claimed");
  });
  it("지정 0건 · 가액 0 → not_claimed", () => {
    expect(resolveCohabitShareSource([house(), cash], { cohabitHouseStdPrice: 0 }).status).toBe(
      "not_claimed",
    );
  });
  it("지정 0건 · 가액 > 0 → missing_house", () => {
    expect(resolveCohabitShareSource(undefined, { cohabitHouseStdPrice: 5e8 }).status).toBe(
      "missing_house",
    );
  });
  it("지정 2건 → multiple_houses(indices)", () => {
    const r = resolveCohabitShareSource(
      [house({ isCohabitantHouse: true }), cash, house({ id: "h2", isCohabitantHouse: true })],
      { cohabitHouseStdPrice: 0 },
    );
    expect(r).toEqual({ status: "multiple_houses", indices: [0, 2] });
  });
  it("지정 1건 · 분배 없음/[]/합계 0 → missing_allocation", () => {
    for (const heirAllocations of [undefined, [], [{ heirId: "a", amount: 0 }]]) {
      const r = resolveCohabitShareSource([cash, house({ isCohabitantHouse: true, heirAllocations })], {});
      expect(r.status).toBe("missing_allocation");
      if (r.status === "missing_allocation") expect(r.index).toBe(1);
    }
  });
  it("지정 1건 · 분배 있음 → ok", () => {
    const r = resolveCohabitShareSource(
      [house({ isCohabitantHouse: true, heirAllocations: [{ heirId: "a", amount: 1 }] })],
      {},
    );
    expect(r.status).toBe("ok");
  });
});

describe("judgeCohabitHeirShares", () => {
  const heirs: Heir[] = [
    { id: "sp", relation: "spouse", name: "배우자", isCohabitant: true },
    { id: "s0", relation: "child", name: "미선언" },
    { id: "s6", relation: "child", name: "6년", isCohabitant: true, cohabitStartDate: "2018-01-01", birthDate: "1980-01-01" },
    { id: "s14", relation: "child", name: "14년", isCohabitant: true, cohabitStartDate: "2010-01-01", birthDate: "1980-01-01" },
  ];
  const r = judgeCohabitHeirShares(
    [
      { heirId: "sp", amount: 100 },
      { heirId: "s0", amount: 200 },
      { heirId: "s6", amount: 300 },
      { heirId: "s14", amount: 400 },
    ],
    heirs,
    "2024-03-01",
  );
  it("failReason 3종 + 충족", () => {
    expect(r.heirJudgments.map((j) => j.failReason)).toEqual([
      "relation",
      "not_cohabitant",
      "under_ten_years",
      undefined,
    ]);
    expect(r.heirJudgments.map((j) => j.qualified)).toEqual([false, false, false, true]);
  });
  it("관계 부적격·미선언은 동거연수를 계산하지 않는다", () => {
    expect(r.heirJudgments[0].cohabitYears).toBeUndefined();
    expect(r.heirJudgments[1].cohabitYears).toBeUndefined();
    expect(r.heirJudgments[2].cohabitYears?.effectiveYears).toBe(6);
  });
  it("분자·분모 정수 합", () => {
    expect(r.qualifiedAllocationTotal).toBe(400);
    expect(r.allocationTotal).toBe(1000);
  });
});

// 재검토(2026-12-18) — 그룹키 대습 배우자는 「그 직계비속의 배우자」만 · 경고·카드 표시명
describe("§23의2①1호 괄호 — 그룹키 대습 배우자", () => {
  const groupSpouse = (forRelation: "child" | "sibling"): Heir =>
    ({
      id: "x",
      relation: "other",
      substituteGroupId: "g",
      substituteRole: "spouse",
      substituteForRelation: forRelation,
    }) as Heir;
  it("자녀를 대습한 배우자(며느리·사위) · 2024 → 대상", () => {
    expect(isCohabitDeductionEligibleRelation(groupSpouse("child"), "2024-03-01")).toBe(true);
  });
  it("형제자매를 대습한 배우자(형수·매부) · 2024 → 대상 아님", () => {
    expect(isCohabitDeductionEligibleRelation(groupSpouse("sibling"), "2024-03-01")).toBe(false);
  });
});

describe("cohabitHeirDisplayName", () => {
  it("이름 우선(앞뒤 공백 제거)", () => {
    expect(cohabitHeirDisplayName({ heirName: " 장남 ", heirRelation: "child" })).toBe("장남");
  });
  it("이름 없으면 관계", () => {
    expect(cohabitHeirDisplayName({ heirName: "", heirRelation: "child" })).toBe("자녀");
  });
  it("둘 다 없으면 「이름 미입력 상속인」", () => {
    expect(cohabitHeirDisplayName({})).toBe("이름 미입력 상속인");
  });
});
