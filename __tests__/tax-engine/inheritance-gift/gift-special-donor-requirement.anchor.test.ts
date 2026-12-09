/**
 * 조특법 §30의5①·§30의6① 특례 증여자 요건 — 「60세 이상의 부모(증여 당시 아버지나 어머니가 사망한 경우에는
 * 그 사망한 아버지나 어머니의 부모를 포함한다 …)」 anchor (RO2612 별건 2)
 *
 * 법령 (2026-12-09 KoreanLaw MCP 실독):
 *   §30의5① 현행(2026.9.18. 시행본): 「60세 이상의 부모(증여 당시 아버지나 어머니가 사망한 경우에는 그 사망한 아버지나
 *     어머니의 부모를 포함한다. 이하 이 조부터 제30조의7까지에서 같다)로부터」
 *   §30의5① 2006.1.1. 신설본(법률 제7839호, MST 72568)·2008.1.1. 시행본(법률 제8827호, MST 82345):
 *     「(증여 당시 부 또는 모가 사망한 경우에는 사망한 부 또는 모의 부모를 포함한다. 이하 이 조에서 같다)」
 *   §30의6① 2023.12.21. 시행본(MST 251949)까지 자체 괄호 「(증여 당시 아버지나 어머니가 사망한 경우에는 그 사망한 아버지나
 *     어머니의 부모를 포함한다. 이하 이 조에서 같다)」 · 현행은 「60세 이상의 부모로부터」(괄호는 §30의5①이 정의)
 *   상증법 §57① 단서: 「증여자의 최근친(最近親)인 직계비속이 사망하여 그 사망자의 최근친인 직계비속이 증여받은 경우」
 *     — 조부모→손자녀에서 사망자는 증여자의 자녀 = 수증자의 아버지나 어머니. §30의5① 괄호와 같은 관계라 같은 토글을 쓴다.
 *
 * 정책(메인 판단 — 연령 요건과 같은 형식): 막지 않고 엔진이 특례 불성립 + 경고(일반 증여세로 계산).
 *   부·모 = 충족 / 조부모 + §57① 단서 ON = 충족 / 조부모 + OFF = 불성립 + 「확인 필요」 / 그 밖 = 불성립.
 *
 * 공통 입력: 2025-01-15, 재산 10억 1건(창업 현금·투자 완료 / 가업 비상장주식·영위 15년·총자산 = 평가액), 수증자 30세·
 * 증여자 65세(연령 충족), 기한 내 신고, 성년 수증자.
 * 손계산(일반 증여세 — §69 3%):
 *   부·모·직계비속(직계존속·직계비속 공제 5천만): (10억 − 5천만) = 9.5억 → 9천만 + 4.5억 × 30% = 2.25억 × 0.97 = 218,250,000
 *   조부모 단서 OFF: 2.25억 × 1.3 = 292,500,000 × 0.97 = 283,725,000 (§57 30% 할증)
 *   배우자: (10억 − 6억) = 4억 → 1천만 + 3억 × 20% = 7천만 × 0.97 = 67,900,000
 *   형제자매·기타친족(1천만): 9.9억 → 2.37억 × 0.97 = 229,890,000 / 타인(공제 없음): 10억 → 2.4억 × 0.97 = 232,800,000
 *   창업 특례: (10억 − 5억) × 10% = 50,000,000 / 가업 특례: 10억 − 10억 공제 = 0
 * 수정 전 엔진은 증여자를 보지 않아 9종 모두 특례(50,000,000·0)로 계산했다.
 */
import { describe, it, expect } from "vitest";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { deriveDonorRelation } from "@/lib/calc/prior-gift-donee-derive";
import type { GiftTaxInput, EstateItem, GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";

const cash = (): EstateItem => ({ id: "c", category: "cash", name: "현금", marketValue: 1_000_000_000 }) as EstateItem;
const stock = (): EstateItem =>
  ({
    id: "s",
    category: "unlisted_stock",
    name: "가업주식",
    marketValue: 1_000_000_000,
    corporateTotalAssets: 1_000_000_000,
  }) as EstateItem;

function run(
  donor: GiftDonorRelation,
  type: "startup" | "family_business" | undefined,
  isSubstituteGift?: boolean,
  giftDate = "2025-01-15",
) {
  const rel = deriveDonorRelation(donor, false);
  return calcGiftTax({
    giftDate,
    donorRelation: rel,
    donor,
    giftItems: [type === "family_business" ? stock() : cash()],
    priorGiftsWithin10Years: [],
    isGenerationSkip: donor === "grandparent",
    isSubstituteGift,
    isMinorDonee: false,
    deductionInput: { donorRelation: rel, priorUsedDeduction: 0 },
    creditInput: type
      ? {
          isFiledOnTime: true,
          specialTreatment: type,
          startupInvestmentCompleted: type === "startup" ? true : undefined,
          familyBusinessYears: type === "family_business" ? 15 : undefined,
          specialTreatmentDoneeAge: 30,
          specialTreatmentDonorAge: 65,
        }
      : { isFiledOnTime: true },
  } as GiftTaxInput);
}

type Row = { label: string; donor: GiftDonorRelation; sub?: boolean; eligible: boolean; general: number; warn?: RegExp };
const ROWS: Row[] = [
  { label: "부", donor: "father", eligible: true, general: 218_250_000 },
  { label: "모", donor: "mother", eligible: true, general: 218_250_000 },
  { label: "조부모 + §57① 단서 ON(부·모 사망)", donor: "grandparent", sub: true, eligible: true, general: 218_250_000 },
  { label: "조부모 + 단서 OFF", donor: "grandparent", sub: false, eligible: false, general: 283_725_000, warn: /증여자 요건 확인 필요/ },
  { label: "배우자", donor: "spouse", eligible: false, general: 67_900_000, warn: /증여자 요건 미충족/ },
  { label: "형제자매", donor: "sibling", eligible: false, general: 229_890_000, warn: /증여자 요건 미충족/ },
  { label: "기타친족", donor: "other_relative", eligible: false, general: 229_890_000, warn: /증여자 요건 미충족/ },
  { label: "타인", donor: "other", eligible: false, general: 232_800_000, warn: /증여자 요건 미충족/ },
  { label: "직계비속", donor: "lineal_descendant", eligible: false, general: 218_250_000, warn: /증여자 요건 미충족/ },
];

describe.each([
  ["startup", 50_000_000, "조특법 §30의5①"],
  ["family_business", 0, "조특법 §30의6①"],
] as const)("%s 특례 — 증여자 9종", (type, specialTax, law) => {
  for (const r of ROWS) {
    it(`${r.label} → ${r.eligible ? `특례 ${specialTax.toLocaleString()}` : `불성립, 일반 ${r.general.toLocaleString()}`}`, () => {
      const res = run(r.donor, type, r.sub);
      // 특례를 고르지 않은 일반 계산과 같아야 한다(불성립 = 특례 자산 전액 일반 스트림)
      expect(run(r.donor, undefined, r.sub).finalTax).toBe(r.general);
      expect(res.specialTreatmentEligible).toBe(r.eligible);
      if (r.eligible) {
        expect(res.finalTax).toBe(specialTax);
        expect(res.warnings.some((w) => w.includes("증여자 요건"))).toBe(false);
      } else {
        expect(res.specialStreamTax ?? 0).toBe(0);
        expect(res.finalTax).toBe(r.general);
        const w = res.warnings.find((x) => r.warn!.test(x));
        expect(w).toBeDefined();
        expect(w).toContain(law);
      }
    });
  }
});

describe("조부모 + 단서 OFF 경고 — 「모름 = 불성립 + 확인 필요」와 토글 안내", () => {
  it("창업: 확인 필요 문구에 수증자의 아버지나 어머니 사망·§57① 단서 토글을 적는다", () => {
    const w = run("grandparent", "startup", false).warnings.find((x) => x.includes("증여자 요건 확인 필요"));
    expect(w).toMatch(/아버지나 어머니/);
    expect(w).toContain("§57① 단서");
  });
  it("§57① 단서 키가 없어도(undefined) OFF와 같다", () => {
    expect(run("grandparent", "startup", undefined).finalTax).toBe(283_725_000);
  });
});

describe("연혁 경계 — 괄호는 신설 때부터 있어 증여일로 나누지 않는다", () => {
  it("2007-06-01 창업(구 §30의5① 65세·30세) 배우자 → 불성립", () => {
    const r = run("spouse", "startup", undefined, "2007-06-01");
    expect(r.specialTreatmentEligible).toBe(false);
    expect(r.warnings.some((w) => w.includes("증여자 요건 미충족"))).toBe(true);
  });
  it("2007-06-01 창업 부 → 특례 50,000,000", () => {
    expect(run("father", "startup", undefined, "2007-06-01").finalTax).toBe(50_000_000);
  });
  it("2010-06-01 가업(§30의6① 자체 괄호) 조부모 단서 ON → 적격 / 형제자매 → 불성립", () => {
    expect(run("grandparent", "family_business", true, "2010-06-01").specialTreatmentEligible).toBe(true);
    expect(run("sibling", "family_business", undefined, "2010-06-01").specialTreatmentEligible).toBe(false);
  });
});
