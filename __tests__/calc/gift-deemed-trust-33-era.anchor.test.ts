/**
 * §33 신탁이익의 증여 — 증여시기(=그 권리의 평가기준일, 상증령 §25①) 시기 게이트 anchor.
 *
 * 법령 대조(KoreanLaw, 2026-12-07):
 *   상증칙 §19의2①·② 이자율·추산수익률 1,000분의 30 — 2017.3.10. 신설·개정, 부칙 <제605호> 제2조(시행 이후 상속개시·증여분).
 *     그 전(2016.9.30. 시행본) 영 §61 2호나는 「기획재정부령이 정하는 방법에 의하여 환산」뿐이고 칙에 이자율 규정 없음.
 *   영 §61① 단서(일시금) — 대통령령 제29533호(2019.2.12.) 부칙 제10조(시행 이후 상속개시·증여분 평가부터).
 *   현행 §61 구조(2021.2.17.) — 부칙 제31446호 제9조: 시행 이후 신고분부터라 시기 분기 없음.
 * 기준일 상수는 §61 재산평가(#4024)와 같은 엔진 상수(TRUST_RATE_RULE_START·TRUST_SURRENDER_PROVISO_START).
 *
 * 금액: 교재 계산사례(원본 8억·수익률 10%·원천징수 15.4%·3회·동일수익자) 997,183,628 — trust-benefit.test.ts [TB-C].
 */
import { describe, it, expect } from "vitest";
import { buildDeemedGiftInput } from "@/lib/calc/gift-deemed-api";
import { validateDeemedInput } from "@/lib/calc/gift-deemed-validate";
import { deemedGiftInputSchema } from "@/lib/validators/gift-deemed-input";
import { calcDeemedGift } from "@/lib/tax-engine/gift-deemed/router";
import { INITIAL_DEEMED, type DeemedFormState } from "@/components/calc/deemed-gift/deemed-form-state";
import type { DeemedGiftInput } from "@/lib/tax-engine/gift-deemed/types";

const TB: DeemedFormState = {
  ...INITIAL_DEEMED,
  type: "trust_benefit",
  tbBeneficiaryType: "same",
  tbPropertyValue: "800,000,000",
  tbYieldDetermined: true,
  tbYieldRatePct: "10",
  tbWithholdingPct: "15.4",
  tbInstallments: "3",
  tbIncomeGiftDate: "2024-06-01",
  tbPrincipalGiftDate: "2024-06-01",
};

/** route와 같은 순서 — ④ → JSON 왕복 → ⑫ */
function parse(form: DeemedFormState) {
  return deemedGiftInputSchema.safeParse(JSON.parse(JSON.stringify(buildDeemedGiftInput(form))));
}
function endToEnd(form: DeemedFormState) {
  const parsed = parse(form);
  if (!parsed.success) throw new Error(JSON.stringify(parsed.error.issues));
  return calcDeemedGift(parsed.data as DeemedGiftInput);
}

describe("이자율 규정 시기 — 수익권 현가를 쓰는 권리의 증여시기 2017.3.10.", () => {
  it("[E-1] 동일수익자 수익권 2017.3.10. → 계산 997,183,628", () => {
    const f = { ...TB, tbIncomeGiftDate: "2017-03-10", tbPrincipalGiftDate: "2017-03-10" };
    expect(validateDeemedInput(f)).toBeNull();
    expect(endToEnd(f).deemedGiftValue).toBe(997_183_628);
  });

  it.each([
    ["same", { tbIncomeGiftDate: "2017-03-09" }, "수익권", "incomeGiftDate"],
    ["diff_income", { tbIncomeGiftDate: "2017-03-09" }, "수익권", "incomeGiftDate"],
    ["diff_principal", { tbPrincipalGiftDate: "2017-03-09" }, "원본권", "principalGiftDate"],
  ] as const)("[E-2] %s — 2017.3.9. → ⑧·⑫·엔진 모두 차단 (%s)", (type, dates, which, path) => {
    const f: DeemedFormState = { ...TB, tbBeneficiaryType: type, ...dates };
    expect(validateDeemedInput(f)).toMatch(new RegExp(`${which} 증여시기가 2017\\.3\\.10\\. 전`));
    const p = parse(f);
    expect(p.success).toBe(false);
    expect(p.error?.issues.some((i) => i.path.join(".") === path && /2017\.3\.10\./.test(i.message))).toBe(true);
    expect(() => calcDeemedGift(buildDeemedGiftInput(f))).toThrow(/2017\.3\.10\./);
  });

  it("[E-3] 동일수익자 원본권만 2017.3.10. 전 — 원본권은 신탁재산 가액(이자율 미사용)이라 통과", () => {
    const f = { ...TB, tbIncomeGiftDate: "2017-03-10", tbPrincipalGiftDate: "2010-01-01" };
    expect(validateDeemedInput(f)).toBeNull();
    expect(endToEnd(f).deemedGiftValue).toBe(997_183_628);
  });

  it("[E-4] 원본만 수익 — 숨은 수익권 날짜(2010)는 판정에 쓰지 않는다", () => {
    const f: DeemedFormState = { ...TB, tbBeneficiaryType: "diff_principal", tbIncomeGiftDate: "2010-01-01", tbPrincipalGiftDate: "2024-06-01" };
    expect(validateDeemedInput(f)).toBeNull();
    expect(parse(f).success).toBe(true);
  });
});

describe("§61① 단서(일시금) 시기 — 포함된 권리의 증여시기가 모두 2019.2.12. 이후", () => {
  const SURRENDER = { tbSurrenderValue: "2,000,000,000" };

  it("[S-1] 둘 다 2019.2.12. → 일시금 2,000,000,000", () => {
    const r = endToEnd({ ...TB, ...SURRENDER, tbIncomeGiftDate: "2019-02-12", tbPrincipalGiftDate: "2019-02-12" });
    expect(r.deemedGiftValue).toBe(2_000_000_000);
    expect(r.thresholdEcho?.surrenderApplied).toBe(true);
  });

  it("[S-2] 원본권 2019.2.11. → 단서 미적용 997,183,628 · 결과 안내", () => {
    const r = endToEnd({ ...TB, ...SURRENDER, tbIncomeGiftDate: "2019-02-12", tbPrincipalGiftDate: "2019-02-11" });
    expect(r.deemedGiftValue).toBe(997_183_628);
    expect(r.thresholdEcho?.surrenderApplied).toBe(false);
    expect(r.breakdown.at(-1)?.note).toMatch(/2019\.2\.12\. 전 증여분/);
  });

  it("[S-3] 수익만 수익 — 숨은 원본권 날짜(2010)는 보지 않는다 → 일시금 적용", () => {
    const r = endToEnd({
      ...TB, ...SURRENDER, tbBeneficiaryType: "diff_income", tbIncomeGiftDate: "2019-02-12", tbPrincipalGiftDate: "2010-01-01",
    });
    expect(r.deemedGiftValue).toBe(2_000_000_000);
  });

  it("[S-4] 증여시기 없는 엔진 직접 호출 — 종전대로 단서 적용", () => {
    const input = buildDeemedGiftInput({ ...TB, ...SURRENDER, tbIncomeGiftDate: "", tbPrincipalGiftDate: "" });
    expect(calcDeemedGift(input).deemedGiftValue).toBe(2_000_000_000);
  });
});
