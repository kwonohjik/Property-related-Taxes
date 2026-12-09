/**
 * 조특법 §30의5①·§30의6① 연령 요건 — 증여일 시행본 문턱 anchor (RO2612 확인 필요 4)
 *
 * 법령 (2026-12-09 KoreanLaw MCP 시행본·부칙 실독):
 *   §30의5① 2006.1.1. 제7839호 신설(MST 72568)·2007.6.1. 시행본(MST 79214):
 *     「30세 이상이거나 혼인한 거주자가 창업을 목적으로 65세 이상의 부모 … 로부터」
 *   §30의5① 2008.1.1. 제8827호(MST 82345) 이후·현행: 「18세 이상인 거주자가 … 60세 이상의 부모」
 *     부칙 <제8827호> §2④ 「이 법 시행 후 최초로 상속이 개시되거나 증여하는 분부터 적용한다」 → 증여일 기준
 *   §30의6① 2008.1.1. 신설 이후·현행: 「18세 이상인 거주자가 60세 이상의 부모로부터」
 *
 * 공통 입력: 증여자 부, 성년 직계비속, 기한 내 신고, 재산 10억 1건(창업 현금 · 가업 주식 — 총자산 = 평가액).
 * 수치 손계산:
 *   특례: (10억 − 5억) × 10% = 50,000,000 (§30의5⑪ 신고세액공제 없음 — 2023 이후 가업은 공제 10억 → 0)
 *   2007·2008 일반: (10억 − 3천만) = 9.7억 → 9천만 + 4.7억 × 30% = 231,000,000 − §69 10% = 207,900,000
 *   2020·2025 일반: (10억 − 5천만) = 9.5억 → 9천만 + 4.5억 × 30% = 225,000,000 − §69 3% = 218,250,000
 * 수정 전 엔진은 연령을 보지 않아 아래 「미충족·미입력」 사례가 모두 특례(50,000,000 등)로 계산됐다.
 */
import { describe, it, expect } from "vitest";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { specialTreatmentAgeMet } from "@/lib/tax-engine/special-treatment-eras";
import { resolveSpecialAndOrdinaryStreams } from "@/lib/tax-engine/gift-special-stream-spill";
import { findFamilyBusinessItemsMissingTotalAssets } from "@/lib/tax-engine/gift-family-business-asset-equivalent";
import type { GiftTaxInput, EstateItem, GiftTaxCreditInput } from "@/lib/tax-engine/types/inheritance-gift.types";

function run(giftDate: string, item: EstateItem, credit: GiftTaxCreditInput) {
  return calcGiftTax({
    giftDate,
    donorRelation: "lineal_ascendant_adult",
    donor: "father",
    giftItems: [item],
    priorGiftsWithin10Years: [],
    isGenerationSkip: false,
    isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_ascendant_adult", priorUsedDeduction: 0 },
    creditInput: credit,
  } as GiftTaxInput);
}

const cash = (): EstateItem => ({ id: "c", category: "cash", name: "현금", marketValue: 1_000_000_000 }) as EstateItem;
const stock = (): EstateItem =>
  ({
    id: "s",
    category: "unlisted_stock",
    name: "가업주식",
    marketValue: 1_000_000_000,
    corporateTotalAssets: 1_000_000_000,
  }) as EstateItem;

/** 증여자 요건(§30의5①·§30의6①) 충족 — run()의 증여자 부와 같다 */
const FATHER = { donor: "father" } as const;

type Ages = Pick<GiftTaxCreditInput, "specialTreatmentDoneeAge" | "specialTreatmentDonorAge" | "specialTreatmentDoneeMarried">;
const STARTUP = (ages: Ages): GiftTaxCreditInput => ({
  isFiledOnTime: true,
  specialTreatment: "startup",
  startupInvestmentCompleted: true,
  ...ages,
});
const FB = (ages: Ages): GiftTaxCreditInput => ({
  isFiledOnTime: true,
  specialTreatment: "family_business",
  familyBusinessYears: 15,
  ...ages,
});

describe("§30의5① 2006.1.1.~2007.12.31. 창업자금 — 30세 이상이거나 혼인한 거주자 · 부모 65세 이상", () => {
  it("2007-06-01 수증자 25세 미혼·부모 66세 → 불성립, 일반 207,900,000 (수정 전 50,000,000)", () => {
    const r = run("2007-06-01", cash(), STARTUP({ specialTreatmentDoneeAge: 25, specialTreatmentDonorAge: 66 }));
    expect(r.specialStreamTax ?? 0).toBe(0);
    expect(r.finalTax).toBe(207_900_000);
    expect(r.specialTreatmentEligible).toBe(false);
    expect(r.warnings.some((w) => w.includes("연령 요건 미충족") && w.includes("구 조특법 §30의5①") && w.includes("혼인한 거주자"))).toBe(true);
  });

  it("2007-06-01 수증자 25세 혼인·부모 66세 → 특례 50,000,000", () => {
    const r = run(
      "2007-06-01",
      cash(),
      STARTUP({ specialTreatmentDoneeAge: 25, specialTreatmentDonorAge: 66, specialTreatmentDoneeMarried: true }),
    );
    expect(r.specialStreamTax).toBe(50_000_000);
    expect(r.finalTax).toBe(50_000_000);
    expect(r.specialTreatmentEligible).toBe(true);
  });

  it("2007-06-01 수증자 17세 혼인·부모 66세 → 특례 50,000,000 (2008 전 법문에 18세 하한이 없다)", () => {
    const r = run(
      "2007-06-01",
      cash(),
      STARTUP({ specialTreatmentDoneeAge: 17, specialTreatmentDonorAge: 66, specialTreatmentDoneeMarried: true }),
    );
    expect(r.finalTax).toBe(50_000_000);
  });

  it("2007-06-01 수증자 35세·부모 62세 → 불성립 207,900,000 (부모 65세 미만)", () => {
    const r = run("2007-06-01", cash(), STARTUP({ specialTreatmentDoneeAge: 35, specialTreatmentDonorAge: 62 }));
    expect(r.finalTax).toBe(207_900_000);
  });
});

describe("§30의5① 2008.1.1. 경계 — 증여일 기준(부칙 <제8827호> §2④)", () => {
  const ages = { specialTreatmentDoneeAge: 25, specialTreatmentDonorAge: 62 };
  it("2007-12-31 수증자 25세 미혼·부모 62세 → 불성립 207,900,000", () => {
    expect(run("2007-12-31", cash(), STARTUP(ages)).finalTax).toBe(207_900_000);
  });
  it("2008-01-01 같은 나이 → 특례 50,000,000 (18세·60세 문턱)", () => {
    const r = run("2008-01-01", cash(), STARTUP(ages));
    expect(r.finalTax).toBe(50_000_000);
    expect(r.specialTreatmentEligible).toBe(true);
  });
  it("2008-01-01 혼인 답은 읽지 않는다 — 17세 혼인 → 불성립 207,900,000", () => {
    const r = run(
      "2008-01-01",
      cash(),
      STARTUP({ specialTreatmentDoneeAge: 17, specialTreatmentDonorAge: 62, specialTreatmentDoneeMarried: true }),
    );
    expect(r.finalTax).toBe(207_900_000);
  });
});

describe("§30의5①·§30의6① 현행 18세·60세", () => {
  it("2025-01-15 창업 수증자 17세·부모 70세 → 불성립 218,250,000 (수정 전 50,000,000)", () => {
    const r = run("2025-01-15", cash(), STARTUP({ specialTreatmentDoneeAge: 17, specialTreatmentDonorAge: 70 }));
    expect(r.finalTax).toBe(218_250_000);
  });
  it("2025-01-15 창업 수증자 30세·부모 59세 → 불성립 218,250,000", () => {
    const r = run("2025-01-15", cash(), STARTUP({ specialTreatmentDoneeAge: 30, specialTreatmentDonorAge: 59 }));
    expect(r.finalTax).toBe(218_250_000);
  });
  it("2025-01-15 창업 수증자 18세·부모 60세(경계) → 특례 50,000,000", () => {
    const r = run("2025-01-15", cash(), STARTUP({ specialTreatmentDoneeAge: 18, specialTreatmentDonorAge: 60 }));
    expect(r.finalTax).toBe(50_000_000);
  });
  it("2020-06-01 가업 수증자 17세·부모 70세 → 불성립 218,250,000 (수정 전 50,000,000)", () => {
    const r = run("2020-06-01", stock(), FB({ specialTreatmentDoneeAge: 17, specialTreatmentDonorAge: 70 }));
    expect(r.specialStreamTax ?? 0).toBe(0);
    expect(r.finalTax).toBe(218_250_000);
    expect(r.specialTreatmentEligible).toBe(false);
    expect(r.warnings.some((w) => w.includes("조특법 §30의6①") && w.includes("수증자 만 18세 이상, 부모 만 60세 이상"))).toBe(true);
  });
  it("2020-06-01 가업 수증자 18세·부모 60세 → 특례 50,000,000", () => {
    const r = run("2020-06-01", stock(), FB({ specialTreatmentDoneeAge: 18, specialTreatmentDonorAge: 60 }));
    expect(r.finalTax).toBe(50_000_000);
    expect(r.specialTreatmentEligible).toBe(true);
  });
});

describe("미입력 — 특례 불성립 + 확인 필요 경고 (사용자 결정 4-2 A)", () => {
  it("2025-01-15 창업, 나이 둘 다 미입력 → 218,250,000 + 확인 필요 경고", () => {
    const r = run("2025-01-15", cash(), STARTUP({}));
    expect(r.finalTax).toBe(218_250_000);
    expect(r.specialTreatmentEligible).toBe(false);
    expect(r.warnings.some((w) => w.includes("연령 요건 확인 필요"))).toBe(true);
  });
  it("부모 나이만 미입력 → 불성립(확인 필요)", () => {
    const r = run("2020-06-01", stock(), FB({ specialTreatmentDoneeAge: 40 }));
    expect(r.finalTax).toBe(218_250_000);
    expect(r.warnings.some((w) => w.includes("연령 요건 확인 필요"))).toBe(true);
  });
});

describe("판정 함수·형제 경로가 같은 판정을 받는다", () => {
  it("specialTreatmentAgeMet — 아는 사실 하나로 미충족이면 unmet(다른 나이 미입력이어도)", () => {
    expect(specialTreatmentAgeMet("startup", "2025-01-15", { doneeAge: 17 })).toBe("unmet");
    expect(specialTreatmentAgeMet("startup", "2025-01-15", { doneeAge: 20 })).toBe("missing");
    expect(specialTreatmentAgeMet("startup", "2007-06-01", { doneeMarried: true, donorAge: 65 })).toBe("met");
    expect(specialTreatmentAgeMet("family_business", "2008-01-01", { doneeAge: 18, donorAge: 60 })).toBe("met");
  });

  it("가산세 서식 병존 판정(spill) — 연령 미충족이면 특례 스트림이 없다", () => {
    const base = { giftDate: "2025-01-15", giftItems: [cash()], donor: FATHER, specialExclusionPriors: [] };
    expect(
      resolveSpecialAndOrdinaryStreams({ ...base, creditInput: STARTUP({ specialTreatmentDoneeAge: 17, specialTreatmentDonorAge: 70 }) }),
    ).toEqual({ special: false, ordinary: true });
    expect(
      resolveSpecialAndOrdinaryStreams({ ...base, creditInput: STARTUP({ specialTreatmentDoneeAge: 30, specialTreatmentDonorAge: 70 }) }),
    ).toEqual({ special: true, ordinary: false });
  });

  it("가업자산상당액 총자산 미입력 술어 — 연령 미적격이면 막지 않는다(쓰이지 않는 칸)", () => {
    const noAssets = { ...stock(), corporateTotalAssets: undefined } as EstateItem;
    expect(findFamilyBusinessItemsMissingTotalAssets([noAssets], FB({ specialTreatmentDoneeAge: 17, specialTreatmentDonorAge: 70 }), "2020-06-01", FATHER, [])).toEqual([]);
    expect(findFamilyBusinessItemsMissingTotalAssets([noAssets], FB({}), "2020-06-01", FATHER, [])).toEqual([]);
    expect(
      findFamilyBusinessItemsMissingTotalAssets([noAssets], FB({ specialTreatmentDoneeAge: 30, specialTreatmentDonorAge: 70 }), "2020-06-01", FATHER, []),
    ).toHaveLength(1);
  });
});
