/**
 * 공장 지방 이전 감면(지특법 §80) 후속 리뷰 anchor — docs/review/acquisition-reduction-followup-2026-12/report.md
 * AF-02 규칙 §8②4호 토지·건축물 동시 취득
 */
import { describe, it, expect } from "vitest";
import { bought, fr } from "./business-fixtures";

describe("AF-02 규칙 §8②4호 — 토지와 건축물을 동시에 취득하면 6개월 안 사업 시작으로 판정", () => {
  it("기존 공장 토지 10억 + 건물 5억 동시 매입 2026-12-15 · 사업 시작 2027-01-10 · 착공 없음 → 토지분 34,000,000 · 교육세 3,400,000 · 6호 1,700,000 · 납부 6,900,000", () => {
    const r = bought("land", 1_000_000_000, fr({ factoryRelocLandWithBuilding: "yes", factoryRelocConstructionStartDate: undefined }));
    expect(r.factoryRelocDetail?.isEligible).toBe(true);
    expect(r.totalTax).toBe(46_000_000);
    expect(r.reductionAmount).toBe(34_000_000);
    expect(r.localEducationTaxReduction).toBe(3_400_000);
    expect(r.ruralSpecialTaxReduction).toBe(1_700_000);
    expect(r.totalTaxAfterReduction).toBe(6_900_000);
  });
  it("동시 취득 — 사업 시작이 취득일부터 6개월(2027-06-15) 당일 성립 · 다음날 불성립(착공일과 무관)", () => {
    const at = (start: string) => bought("land", 1_000_000_000, fr({
      factoryRelocLandWithBuilding: "yes", factoryRelocNewBusinessStartDate: start, factoryRelocOldClosedDate: "2027-09-01", factoryRelocConstructionStartDate: "2026-12-20",
    })).factoryRelocDetail;
    expect(at("2027-06-15")?.isEligible).toBe(true);
    const late = at("2027-06-16");
    expect(late?.isEligible).toBe(false);
    expect(late?.ineligibleReasons.join(" ")).toContain("동시에 취득");
    expect(late?.ineligibleReasons.join(" ")).toContain("4호");
  });
  it("토지만 취득(아니오)이면 종전대로 착공일 판정 · 토지인데 동시 취득 여부 미응답은 입력 필요 · 정당한 사유면 묻지 않는다", () => {
    expect(bought("land", 1_000_000_000, fr({ factoryRelocLandWithBuilding: "no", factoryRelocConstructionStartDate: undefined })).factoryRelocDetail?.ineligibleReasons.join(" ")).toContain("착공일");
    const un = bought("land", 1_000_000_000, fr({ factoryRelocLandWithBuilding: undefined })).factoryRelocDetail;
    expect(un?.isEligible).toBe(false);
    expect(un?.ineligibleReasons.join(" ")).toContain("(입력 필요) 토지를 건축물과 동시에 취득했는지");
    expect(bought("land", 1_000_000_000, fr({ factoryRelocLandWithBuilding: undefined, factoryRelocJustCause: true })).factoryRelocDetail?.isEligible).toBe(true);
    // 건축물 취득에는 묻지 않는다
    expect(bought("building", 500_000_000, fr({ factoryRelocLandWithBuilding: undefined })).factoryRelocDetail?.isEligible).toBe(true);
  });
});
