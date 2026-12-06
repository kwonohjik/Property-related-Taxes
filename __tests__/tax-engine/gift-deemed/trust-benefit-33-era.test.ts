/**
 * §33 신탁이익 증여의제 — 증여시기별 이자율·일시금 단서 anchor.
 * KoreanLaw 본문·부칙(2026-12-06):
 *  - 상증칙 §19의2① §61 계산식 이자율 30/1000은 2017.3.10. 신설 — 부칙 <제605호> 제2조(시행 이후 상속개시·증여분).
 *    2016.12.27. 시행본에는 §61 계산식 이자율 규정이 없다.
 *  - 상증령 §61① 본문 단서(일시금)는 2019.2.12. 신설 — 대통령령 <제29533호> 부칙 제10조.
 */
import { describe, it, expect } from "vitest";
import { trustRateAt, trustSurrenderInForce } from "@/lib/tax-engine/valuation-annuity-core";
import { calcTrustBenefit } from "@/lib/tax-engine/gift-deemed/trust-benefit";
import { trustDeemedRateEraField } from "@/lib/validators/gift-deemed-required-gates";
import { validateDeemedInput } from "@/lib/calc/gift-deemed-validate";
import { deemedGiftInputSchema } from "@/lib/validators/gift-deemed-input";
import type { TrustBenefitInput } from "@/lib/tax-engine/gift-deemed/types";
import type { DeemedFormState } from "@/components/calc/deemed-gift/shared";

describe("공용 코어 — 신탁 시기 경계", () => {
  it("C-1 이자율 2017.3.10. · 일시금 단서 2019.2.12.", () => {
    expect(trustRateAt("2017-03-09")).toBeNull();
    expect(trustRateAt("2017-03-10")).toEqual({ numer: 30, denom: 1000 });
    expect(trustRateAt(undefined)).toEqual({ numer: 30, denom: 1000 });
    expect(trustSurrenderInForce("2019-02-11")).toBe(false);
    expect(trustSurrenderInForce("2019-02-12")).toBe(true);
    expect(trustSurrenderInForce(undefined)).toBe(true);
  });
});

describe("§33 신탁이익 — 일시금 단서 시기", () => {
  // 원본 8억·수익률 10%·원천 15.4%·3회 (교재 p.557)
  const base: TrustBenefitInput = {
    beneficiaryType: "same",
    trustPropertyValue: 800_000_000,
    yieldRate: { numer: 1000, denom: 10000 },
    withholdingRate: { numer: 1540, denom: 10000 },
    installments: 3,
    surrenderValue: 1_000_000_000,
  };
  it("D-1 증여시기 모두 2019.2.12. 이후 → 일시금 1,000,000,000", () => {
    const r = calcTrustBenefit({ ...base, incomeGiftDate: new Date("2026-01-03"), principalGiftDate: new Date("2028-01-03") });
    expect(r.deemedGiftValue).toBe(1_000_000_000);
  });
  it("D-2 수익권 증여시기 2019.2.11. → 일시금 미적용, 합계 997,183,628 + 비고", () => {
    const r = calcTrustBenefit({ ...base, incomeGiftDate: new Date("2019-02-11"), principalGiftDate: new Date("2021-02-11") });
    expect(r.deemedGiftValue).toBe(997_183_628);
    expect(r.breakdown.at(-1)?.note).toMatch(/2019\.2\.12\./);
    expect(r.thresholdEcho?.surrenderEraSkipped).toBe(true);
  });
  it("D-3 날짜 미입력(직접 호출) → 현행대로 일시금 적용", () => {
    expect(calcTrustBenefit(base).deemedGiftValue).toBe(1_000_000_000);
  });
});

describe("§33 신탁이익 — 이자율 시기 게이트 (⑧·⑫ 같은 술어)", () => {
  it("G-1 수익권은 수익권 증여시기, 원본만은 원본권 증여시기", () => {
    expect(trustDeemedRateEraField("same", "2017-03-09", "2020-01-01")).toBe("incomeGiftDate");
    expect(trustDeemedRateEraField("diff_income", "2017-03-10", undefined)).toBeNull();
    expect(trustDeemedRateEraField("diff_principal", undefined, "2016-01-01")).toBe("principalGiftDate");
    expect(trustDeemedRateEraField("diff_principal", "2010-01-01", "2018-01-01")).toBeNull();
  });
  it("G-2 ⑫ API 스키마가 2017.3.10. 전 수익권 증여시기를 막는다", () => {
    const r = deemedGiftInputSchema.safeParse({
      type: "trust_benefit",
      beneficiaryType: "diff_income",
      trustPropertyValue: 800_000_000,
      withholdingRate: { numer: 154, denom: 1000 },
      installments: 3,
      incomeGiftDate: "2016-06-01",
    });
    expect(r.success).toBe(false);
    expect(r.error?.issues.some((i) => i.path.join(".") === "incomeGiftDate" && /2017\.3\.10\./.test(i.message))).toBe(true);
  });
  it("G-3 ⑧ 화면 검증도 같은 문구로 막는다", () => {
    const form = {
      type: "trust_benefit",
      tbPropertyValue: "800000000",
      tbBeneficiaryType: "diff_income",
      tbIncomeGiftDate: "2016-06-01",
      tbAnnuityType: "finite",
      tbInstallments: "3",
    } as unknown as DeemedFormState;
    expect(validateDeemedInput(form)).toMatch(/2017\.3\.10\./);
  });
});
