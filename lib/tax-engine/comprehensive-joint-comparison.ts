/**
 * 공동명의 1주택 — 두 방식의 세액 비교 (종합부동산세법 §10의2②, 법률 제22153호 · 2027 귀속부터).
 *
 * 관할세무서장은 다음 중 적은 금액을 종합부동산세의 세액으로 결정하여 부과할 수 있다.
 *   1호 부부를 각각 납세의무자로 하여 계산한 종합부동산세액의 합계
 *   2호 부부 중 한 사람(공동명의 1주택자)을 납세의무자로 하여 계산한 종합부동산세액 — 특례
 *
 * 1호의 부부는 각자 「공동명의 1주택에 해당하는 자」(§8①2호 — 공제 9억/6억, 납세의무 기준 9억)다.
 * 1세대 1주택자는 세대원 중 1명만 주택을 소유한 경우(시행령 §2의3①)라 부부 각각에게는 세액공제(§9⑤)가 없다
 * ⇒ 배우자의 연령·보유기간은 필요 없고 지분율만 있으면 된다.
 *
 * 다른 주택(합산배제·§8⑤ 의제 주택 포함)이 있으면 부부 중 누구 소유인지 알 수 없어 비교하지 않는다.
 */
import type { ComprehensiveTaxInput, ComprehensiveTaxResult } from "./types/comprehensive.types";
import type { JointOwnershipComparison } from "./types/comprehensive-residence.types";

export const JOINT_COMPARISON_FIRST_YEAR = 2027;

/** 부부 중 한 사람(지분 ratio)만의 입력 — 특례 없이 각자 납부 */
function spouseInput(input: ComprehensiveTaxInput, ratio: number): ComprehensiveTaxInput {
  const share = (v: number | undefined) => (v === undefined ? undefined : Math.floor(v * ratio));
  const prior = input.previousYearAuto;
  return {
    assessmentYear: input.assessmentYear,
    targetDate: input.targetDate,
    isOneHouseOwner: false,
    isSpouseJointSeparate: true,
    properties: input.properties.map((p) => ({
      ...p,
      ownershipRatio: (p.ownershipRatio ?? 1) * ratio,
      // 고지서 금액은 부부 지분 전체의 실부과액이라 지분만큼 나눈다
      propertyTaxAmount: share(p.propertyTaxAmount),
      previousYearHousingBaseTax: share(p.previousYearHousingBaseTax),
    })),
    previousYearAuto: prior && {
      ...prior,
      isOneHouseOwner: false,
      birthDate: undefined,
      acquisitionDate: undefined,
      residenceYears: undefined,
      ownershipRatio: (prior.ownershipRatio ?? 1) * ratio,
      priorHouseOwnershipRatios: prior.priorHouseOwnershipRatios?.map((r) => r * ratio),
    },
  };
}

export function compareJointOwnership(
  input: ComprehensiveTaxInput,
  /** 특례로 계산한 결정세액 (세부담 상한 적용 후, 농어촌특별세 제외) */
  specialTax: number,
  calculate: (input: ComprehensiveTaxInput) => Pick<ComprehensiveTaxResult, "determinedHousingTax">,
): { comparison?: JointOwnershipComparison; notice?: string } {
  if (input.assessmentYear < JOINT_COMPARISON_FIRST_YEAR) return {};
  const ratio = input.jointApplicantRatio;
  const blocker =
    ratio === undefined
      ? "신청인의 지분율을 입력하지 않아"
      : input.properties.length !== 1
      ? "다른 주택이 부부 중 누구의 소유인지 알 수 없어"
      : input.previousYearTotalTax !== undefined
      ? "직전연도 세액을 부부별로 나눌 수 없어"
      : null;
  if (ratio === undefined || blocker) {
    return {
      notice: `부부 공동명의 1주택은 부부가 각각 낼 때의 세액 합계와 특례 세액 중 적은 금액으로 결정될 수 있습니다(개정 종합부동산세법 §10의2②). ${blocker} 특례 세액만 계산했습니다 — 확인 필요.`,
    };
  }
  const tax = (r: number) => calculate(spouseInput(input, r)).determinedHousingTax;
  const applicantTax = tax(ratio);
  const spouseTax = tax(1 - ratio);
  const separateTax = applicantTax + spouseTax;
  return {
    comparison: {
      applicantRatio: ratio,
      applicantTax,
      spouseTax,
      separateTax,
      specialTax,
      applied: separateTax < specialTax ? "separate" : "special",
    },
    notice:
      "부부 공동명의 1주택은 부부가 각각 낼 때의 세액 합계와 특례 세액을 모두 계산해 적은 금액을 결정세액으로 했습니다. 개정 종합부동산세법 §10의2②은 관할세무서장이 적은 금액으로 「부과할 수 있다」고 정합니다. 해당 연도 9월 16일~30일 신청이 필요하고(§10의2③), 거주 여부는 부부에게 똑같이 적용했으며, 구체적인 계산방식을 정하는 시행령은 아직 개정되지 않았습니다 — 확인 필요.",
  };
}
