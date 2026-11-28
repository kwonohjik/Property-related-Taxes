/**
 * V-1 · V-1b anchor — 별장 중과 폐지·일시적 2주택 처분기한의 기준일 = §20 취득일
 * (계획: docs/00-pm/acquisition-residual-values.plan.md)
 *
 * - 별장 삭제 개정(법률 제19230호) 부칙 제2조: 「이 법 시행 이후 납세의무가 성립하는 경우부터」.
 *   취득세 납세의무 성립 = 과세물건을 취득하는 때(지방세기본법 §34①1호) → §20 취득일.
 *   종전에는 잔금일 칸만 보아 증여·신축·등기일만 입력한 매매에서 폐지 후에도 중과했고,
 *   등기가 잔금보다 앞서 폐지 전 취득인 매매는 중과를 빠뜨렸다.
 * - 일시적 2주택(시행령 §28의5①) 「신규 주택을 추가로 취득한 후」 · 2년 체제 적용례
 *   대통령령 제36736호 부칙 제2조① 「납세의무가 성립하는 경우부터」 → 기산일·체제 모두 취득일.
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import { assessSurcharge } from "../../../lib/tax-engine/acquisition-tax-surcharge";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";

function villa(input: Partial<AcquisitionTaxInput>) {
  return calcAcquisitionTax({
    propertyType: "building",
    acquiredBy: "individual",
    reportedPrice: 300_000_000,
    standardValue: 300_000_000,
    isLuxuryProperty: true,
    luxuryType: "villa",
    ...input,
  } as AcquisitionTaxInput);
}

describe("V-1 별장 중과 폐지 — 기준일은 §20 취득일", () => {
  it("매매 잔금 2023-03-20 · 등기 2023-03-10 → 취득일 3.10.(폐지 전) → 12% 중과 40,200,000", () => {
    const r = villa({ acquisitionCause: "purchase", balancePaymentDate: "2023-03-20", registrationDate: "2023-03-10" });
    expect(r.acquisitionDate).toBe("2023-03-10");
    expect(r.isSurcharged).toBe(true);
    expect(r.appliedRate).toBe(0.12);
    expect(r.totalTax).toBe(40_200_000);
  });

  it("매매 등기일만 2024-01-01 → 폐지 후 → 4% 13,800,000", () => {
    const r = villa({ acquisitionCause: "purchase", registrationDate: "2024-01-01" });
    expect(r.isSurcharged).toBe(false);
    expect(r.appliedRate).toBe(0.04);
    expect(r.totalTax).toBe(13_800_000);
  });

  it("신축 사용승인 2024-01-01 → 폐지 후 → 중과 없음 9,480,000", () => {
    const r = villa({ acquisitionCause: "new_construction", reportedPrice: 0, constructionCost: 300_000_000, usageApprovalDate: "2024-01-01" });
    expect(r.isSurcharged).toBe(false);
    expect(r.totalTax).toBe(9_480_000);
  });

  it("증여 계약일 2024-01-01 → 폐지 후 → 3.5% 12,000,000", () => {
    const r = villa({ acquisitionCause: "gift", reportedPrice: 0, marketValue: 300_000_000, contractDate: "2024-01-01" });
    expect(r.isSurcharged).toBe(false);
    expect(r.appliedRate).toBe(0.035);
    expect(r.totalTax).toBe(12_000_000);
  });

  it("폐지 안내 문구는 「잔금일부터」가 아니라 취득분 기준이다", () => {
    const r = villa({ acquisitionCause: "gift", reportedPrice: 0, marketValue: 300_000_000, contractDate: "2024-01-01" });
    const all = [...r.warnings, ...(r.surchargeDetail?.surchargeExceptions ?? [])].join(" ");
    expect(all).not.toContain("잔금일부터");
    expect(all).toContain("법률 제19230호 부칙 제2조");
  });

  it("하위 엔진 직접 호출: acquisitionDate가 있으면 balanceDate보다 우선", () => {
    const r = assessSurcharge({
      propertyType: "building",
      acquisitionCause: "purchase",
      acquisitionValue: 300_000_000,
      acquiredBy: "individual",
      isLuxuryProperty: true,
      luxuryType: "villa",
      basicRate: 0.04,
      balanceDate: "2023-03-20",
      acquisitionDate: "2023-03-10",
    });
    expect(r.isSurcharged).toBe(true);
  });
});

describe("V-1c 과점주주 물건별 구분 — 별장 버킷도 취득일로 폐지 판정", () => {
  function major(date: string, luxuryType: string) {
    return calcAcquisitionTax({
      propertyType: "building",
      acquisitionCause: "deemed_major_shareholder",
      acquiredBy: "individual",
      reportedPrice: 0,
      balancePaymentDate: date,
      deemedInput: {
        majorShareholder: {
          corporateAssetValue: 1_000_000_000,
          prevShareRatio: 0,
          newShareRatio: 0.6,
          isListed: false,
          assetBuckets: [{ label: "A", bookValue: 1_000_000_000, proviso: "luxury", luxuryType }],
        },
      },
    } as AcquisitionTaxInput);
  }

  it("별장 버킷, 도달일 2024-05-01(폐지 후) → 2% (종전 10% 66,000,000)", () => {
    const r = major("2024-05-01", "villa");
    expect(r.deemedDetail?.buckets?.[0].rate).toBe(0.02);
    expect(r.deemedDetail?.buckets?.[0].proviso).toBe("none");
    expect(r.totalTax).toBe(13_200_000); // 6억 × 2% + 농특세 10% — 버킷 미사용 과점주주 2% 경로와 같은 값
    expect(r.warnings.join(" ")).toContain("법률 제19230호 부칙 제2조");
  });

  it("별장 버킷, 도달일 2022-05-01(폐지 전) → 10% 그대로", () => {
    expect(major("2022-05-01", "villa").deemedDetail?.buckets?.[0].rate).toBe(0.1);
  });

  it("골프장 버킷, 2024-05-01 → 10% 그대로", () => {
    expect(major("2024-05-01", "golf_course").deemedDetail?.buckets?.[0].rate).toBe(0.1);
  });
});

describe("V-1b 일시적 2주택 처분기한 — 기산일·체제는 취득일", () => {
  it("등기 2026-09-20 · 잔금 2026-10-10 · 조정→조정 → 취득일 2026.10.1. 전 → 3년 2029-09-20", () => {
    const r = calcAcquisitionTax({
      propertyType: "housing",
      acquisitionCause: "purchase",
      acquiredBy: "individual",
      reportedPrice: 500_000_000,
      houseCountAfter: 2,
      isRegulatedArea: true,
      isTemporaryTwoHouse: true,
      previousHouseRegion: "regulated",
      newHouseRegion: "regulated",
      registrationDate: "2026-09-20",
      balancePaymentDate: "2026-10-10",
    } as AcquisitionTaxInput);
    expect(r.acquisitionDate).toBe("2026-09-20");
    expect(r.surchargeDetail?.temporaryTwoHouseDeadlineYears).toBe(3);
    expect(r.surchargeDetail?.temporaryTwoHouseDeadlineDate).toBe("2029-09-20");
  });
});
