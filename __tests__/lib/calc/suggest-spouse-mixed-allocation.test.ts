/**
 * suggestSpouseActualAmount — §19 mixed-allocation 정확화 anchor
 *
 * 설계: docs/02-design/features/inheritance-additional-deduction-autofill-v3.engine.design.md (케이스 S-1~S-3, §C)
 *
 * ★ R-1: 일부 자산만 협의분할 입력(0<allocated<total)이면 나누지 않은 자산은 법정상속분으로 나눈 것으로 본다
 *   (사용자 결정 2026-12-25 — docs/00-pm/inheritance-spouse-actual-split.plan.md). 그 전에는 자동도출을 포기했고,
 *   엔진이 한도 전액을 실제 상속액으로 썼다.
 */

import { describe, expect, it } from "vitest";

import { suggestSpouseActualAmount } from "@/lib/calc/spouse-actual-suggest";
import type {
  EstateItem,
  Heir,
} from "@/lib/tax-engine/types/inheritance-gift.types";

function asset(over: Partial<EstateItem>): EstateItem {
  return {
    id: over.id ?? "a1",
    category: over.category ?? "real_estate_land",
    name: over.name ?? "재산",
    ...over,
  };
}

function heir(over: Partial<Heir>): Heir {
  return { id: over.id ?? "h1", relation: over.relation ?? "child", ...over };
}

const heirs = [
  heir({ id: "s", relation: "spouse" }),
  heir({ id: "c", relation: "child" }),
];

describe("suggestSpouseActualAmount — §19 mixed-allocation", () => {
  it("S-1: 전부 협의분할(2/2건) → 배우자 배분 합", () => {
    const items = [
      asset({
        id: "a1",
        marketValue: 1_000_000_000,
        heirAllocations: [
          { heirId: "s", amount: 600_000_000 },
          { heirId: "c", amount: 400_000_000 },
        ],
      }),
      asset({
        id: "a2",
        marketValue: 500_000_000,
        heirAllocations: [
          { heirId: "s", amount: 200_000_000 },
          { heirId: "c", amount: 300_000_000 },
        ],
      }),
    ];
    const r = suggestSpouseActualAmount(items, heirs);
    expect(r.isApplicable).toBe(true);
    expect(r.value).toBe(800_000_000);
  });

  it("S-2 (Anchor B): 일부만 협의분할(1/3건) → 나누지 않은 자산은 법정상속분 + 안내", () => {
    const items = [
      asset({
        id: "a1",
        marketValue: 2_000_000_000,
        heirAllocations: [{ heirId: "c", amount: 2_000_000_000 }],
      }),
      asset({ id: "a2", marketValue: 600_000_000 }),
      asset({ id: "a3", marketValue: 400_000_000 }),
    ];
    const r = suggestSpouseActualAmount(items, heirs);
    expect(r.isApplicable).toBe(true);
    expect(r.value).toBe(600_000_000); // (6억 + 4억) × 3/5
    expect(r.notes?.some((n) => n.includes("받은 사람을 고르지 않은 재산 1,000,000,000원"))).toBe(true);
  });

  it("배우자 몫이 0원이어도 자동값을 내고 5억원 공제를 알린다", () => {
    const r = suggestSpouseActualAmount(
      [asset({ id: "a1", marketValue: 1_000_000_000, heirAllocations: [{ heirId: "c", amount: 1_000_000_000 }] })],
      heirs,
    );
    expect(r).toMatchObject({ isApplicable: true, value: 0 });
    expect(r.notes?.some((n) => n.includes("배우자공제는 5억원"))).toBe(true);
  });

  it("금액을 아직 넣지 않은 전세보증금 카드가 있으면 예외 없이 제안을 내지 않는다", () => {
    const items = [
      asset({ id: "a1", marketValue: 1_000_000_000, heirAllocations: [{ heirId: "s", amount: 1_000_000_000 }] }),
      asset({ id: "a2", category: "deposit", name: "전세보증금" }),
    ];
    expect(suggestSpouseActualAmount(items, heirs).isApplicable).toBe(false);
  });

  it("예금 미수이자처럼 엔진에 보낼 때만 채우는 값도 나누지 않은 몫에 들어간다", () => {
    const deposit = asset({
      id: "a2",
      category: "financial",
      name: "정기예금",
      savingsValuationMode: "auto",
      savingsPrincipal: 2_000_000_000,
      savingsAnnualRate: 5,
      savingsStartDate: "2025-07-01",
    });
    const split = asset({ id: "a1", marketValue: 1_000_000_000, heirAllocations: [{ heirId: "c", amount: 1_000_000_000 }] });
    const r = suggestSpouseActualAmount([split, deposit], heirs, undefined, { deathDate: "2026-06-10" });
    expect(r.value).toBe(1_247_839_561); // 원금 + 미수이자 − 원천징수 = 2,079,732,603 × 3/5
  });

  it("S-3: 협의분할 전무 → isApplicable=false (엔진 법정상속분 fallback)", () => {
    const items = [asset({ id: "a1", marketValue: 1_000_000_000 })];
    const r = suggestSpouseActualAmount(items, heirs);
    expect(r.isApplicable).toBe(false);
    expect(r.reason).toContain("법정상속분");
  });

  it("S-1b: 단일 자산 전부 협의분할(1/1건) 회귀 → 정상 도출", () => {
    const items = [
      asset({
        id: "a1",
        marketValue: 1_000_000_000,
        heirAllocations: [
          { heirId: "s", amount: 600_000_000 },
          { heirId: "c", amount: 400_000_000 },
        ],
      }),
    ];
    const r = suggestSpouseActualAmount(items, heirs);
    expect(r.isApplicable).toBe(true);
    expect(r.value).toBe(600_000_000);
  });
});
