/**
 * 조특법 §30의5①·§30의6① 특례 연령 요건 게이트 — 증여일 시행본 문턱(special-treatment-eras.ts 연령 연혁표).
 *
 * 특례 스트림(gift-special-stream.ts calcStartupStream·calcFamilyBusinessStream)이 기존 미적격 게이트(투자 미완료·
 * 영위 10년 미만) 바로 앞에서 부른다 — 그래서 가산세·분납 서식 판정(gift-special-stream-spill.ts → gift-penalty-streams.ts)과
 * 결과 echo(`specialTreatmentEligible`)가 같은 판정을 받는다.
 * 미충족·미입력 모두 특례 불성립(특례 자산 전액 일반 증여세 — 현행 폴백). 미입력은 요건을 확인할 수 없으므로 확인 필요 경고.
 *
 * Pure Engine: DB 호출 없음.
 */
import { TAX_CREDIT } from "./legal-codes";
import { specialTreatmentAgeMet } from "./special-treatment-eras";
import { specialTreatmentAgeRequirementText } from "./special-treatment-eras";
import type { GiftTaxCreditInput } from "./types/inheritance-gift.types";

/** 증여일 시행본 연령 요건 인용 — 2008.1.1. 전 창업자금은 구 조특법 문언 */
export function specialTreatmentAgeLaw(type: "startup" | "family_business", giftDate: string): string {
  if (type === "family_business") return TAX_CREDIT.FAMILY_BUSINESS_AGE;
  return giftDate < "2008-01-01" ? TAX_CREDIT.STARTUP_FUND_AGE_PRE_2008 : TAX_CREDIT.STARTUP_FUND_AGE;
}

/** 연령 요건을 갖추지 못했거나 확인할 수 없으면 불성립 사유·경고, 충족이면 null */
export function specialTreatmentAgeIssue(
  type: "startup" | "family_business",
  creditInput: Pick<
    GiftTaxCreditInput,
    "specialTreatmentDoneeAge" | "specialTreatmentDonorAge" | "specialTreatmentDoneeMarried"
  >,
  giftDate: string,
): { reason: string; warning: string } | null {
  const status = specialTreatmentAgeMet(type, giftDate, {
    doneeAge: creditInput.specialTreatmentDoneeAge,
    donorAge: creditInput.specialTreatmentDonorAge,
    doneeMarried: creditInput.specialTreatmentDoneeMarried,
  });
  if (status === "met") return null;
  const label = type === "startup" ? "창업자금" : "가업승계";
  const law = specialTreatmentAgeLaw(type, giftDate);
  const requirement = specialTreatmentAgeRequirementText(type, giftDate);
  return status === "unmet"
    ? {
        reason: `연령 요건 미충족 (${law})`,
        warning: `${label} 특례 연령 요건 미충족(${law}) — 이 증여일 시행본은 ${requirement}: 특례 미적용, 일반 증여세 과세로 폴백`,
      }
    : {
        reason: `연령 요건 확인 필요 (${law})`,
        warning: `${label} 특례 연령 요건 확인 필요(${law}) — 수증자·부모 나이가 입력되지 않아 요건(${requirement})을 확인할 수 없습니다: 특례 미적용, 일반 증여세 과세로 계산`,
      };
}
