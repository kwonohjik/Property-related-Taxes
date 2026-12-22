/**
 * 공장 지방 이전 감면(지특법 §80) × §73 순차 적용 부가세 anchor — 후속 리뷰 AF-05(F-02)
 * 본세는 min(남은 세액, 산출세액 − 초과액 세액) × 85%(상한 뒤 율) — 교육세·6호도 같은 순서여야 한다.
 * 율 뒤 상한이면 남은 교육세·6호 전액(100%)이 감면돼 초과액이 있는 쪽 납부가 더 적어지는 역전이 생긴다.
 */
import { describe, it, expect } from "vitest";
import { replBuy } from "../_helpers/replacement";
import { bought, fr } from "./business-fixtures";

const base = { propertyType: "land" as const, acquiredBy: "corporation" as const, areaSqm: undefined, replacementBasisDate: "2025-12-20", replacementContractDate: "2026-11-01" };
const excess3 = { factoryRelocValueBasis: "actual_price" as const, factoryRelocOldTotal: 700_000_000, factoryRelocNewLandTotal: 1_000_000_000, factoryRelocNewBuildingTotal: 0 };

describe("AF-05 §73 뒤 §80 순차 적용 — 교육세·6호도 남은 값과 면제 대상 몫 중 작은 것 × 85%", () => {
  it("S1 법인 토지 10억 · §73 보상 6억 · §80 초과액 없음 → 교육세 3,760,000 · 6호 1,880,000 · 납부 2,760,000", () => {
    const r = replBuy(1_000_000_000, 600_000_000, "2026-12-15", { ...base, ...fr() });
    expect(r.reductionAmount).toBe(24_000_000 + 13_600_000);
    expect(r.localEducationTaxReduction).toBe(3_760_000);
    expect(r.ruralSpecialTaxReduction).toBe(1_880_000);
    expect(r.totalTaxAfterReduction).toBe(2_760_000);
    expect(r.stackedReduction?.localEducationTaxReduction).toBe(1_360_000);
    expect(r.stackedReduction?.ruralSpecialTaxReduction).toBe(680_000);
  });
  it("S2 같은 시료 · 초과액 3억(이전 전 7억 · 후 토지 10억) → 본세 13,600,000 · 교육세 1,360,000 · 6호 680,000 · 납부 2,760,000(초과액 없음과 같음)", () => {
    const r = replBuy(1_000_000_000, 600_000_000, "2026-12-15", { ...base, ...fr(excess3) });
    expect(r.factoryRelocDetail?.excess).toBe(300_000_000);
    expect(r.stackedReduction?.type).toBe("factory_relocation");
    expect(r.stackedReduction?.amount).toBe(13_600_000);
    expect(r.stackedReduction?.localEducationTaxReduction).toBe(1_360_000);
    expect(r.stackedReduction?.ruralSpecialTaxReduction).toBe(680_000);
    expect(r.localEducationTaxReduction).toBe(2_400_000 + 1_360_000);
    expect(r.ruralSpecialTaxReduction).toBe(1_200_000 + 680_000);
    expect(r.totalTaxAfterReduction).toBe(2_760_000);
    // 결과 카드·PDF가 읽는 상세 echo도 실제 반영액(상한 전 2,380,000·1,190,000이 아님)
    expect(r.factoryRelocDetail?.localEducationTaxReduction).toBe(1_360_000);
    expect(r.factoryRelocDetail?.ruralSpecialTaxReduction).toBe(680_000);
  });
  it("§80 단독 + 초과액(C3) 회귀 없음 — 교육세 3,672,000 · 6호 1,836,000 · 상세 echo 같음", () => {
    const r = bought("land", 1_200_000_000, fr({ factoryRelocValueBasis: "actual_price", factoryRelocOldTotal: 1_800_000_000, factoryRelocNewLandTotal: 1_200_000_000, factoryRelocNewBuildingTotal: 800_000_000 }));
    expect(r.localEducationTaxReduction).toBe(3_672_000);
    expect(r.ruralSpecialTaxReduction).toBe(1_836_000);
    expect(r.factoryRelocDetail?.localEducationTaxReduction).toBe(3_672_000);
    expect(r.factoryRelocDetail?.ruralSpecialTaxReduction).toBe(1_836_000);
    expect(r.totalTaxAfterReduction).toBe(12_972_000);
  });
});
