/**
 * 조특법 §30의5①·§30의6① 특례 증여자 요건 게이트 — 「60세 이상의 부모(증여 당시 아버지나 어머니가 사망한 경우에는
 * 그 사망한 아버지나 어머니의 부모를 포함한다 …)」. 괄호는 두 특례 모두 신설 때부터 같은 뜻이라 증여일로 나누지 않는다
 * (2024.1.1. 전 §30의6①은 자체 괄호, 이후는 §30의5① 괄호를 따른다 — legal-codes TAX_CREDIT.*_DONOR 주석).
 *
 * 연령 요건(gift-special-age-gate.ts)과 같은 형식 — 막지 않고 특례 불성립 + 경고(특례 자산 전액 일반 증여세).
 *   부·모 = 충족 / 조부모 + 상증법 §57① 단서 ON = 충족 / 조부모 + OFF = 불성립 + 확인 필요(모름 = 혜택 불성립) / 그 밖 = 불성립.
 * §57① 단서(「증여자의 최근친인 직계비속이 사망하여 그 사망자의 최근친인 직계비속이 증여받은 경우」)는 조부모→손자녀에서
 * 사망자가 증여자의 자녀 = 수증자의 아버지나 어머니라 괄호와 같은 관계다 — 같은 토글(isSubstituteGift)을 쓴다.
 * 토글은 2-state(기본 꺼짐)라 「부모 생존」과 「답 안 함」을 구분할 수 없어 연령 미입력처럼 막지 않는다.
 *
 * Pure Engine: DB 호출 없음.
 */
import { TAX_CREDIT } from "./legal-codes";
import type { GiftDonorRelation } from "./types/inheritance-gift.types";

/** 증여자 사실 — `isSubstituteGift`는 donor가 grandparent일 때만 읽는다(④ gift-api와 같은 3중 패턴) */
export interface SpecialTreatmentDonorFacts {
  donor: GiftDonorRelation;
  isSubstituteGift?: boolean;
}

/**
 * 특례 스트림 호출부가 넘기는 증여자 사실. 상속세 사전증여 행처럼 「특례로 과세된 회차」 기록이면 `"recorded"` —
 * 증여자 요건을 다시 묻지 않는다(연령 `ageRequirementRecorded`와 같은 원칙).
 */
export type SpecialTreatmentDonorArg = SpecialTreatmentDonorFacts | "recorded";

/** 증여자 요건 인용 — 가업승계 2024.1.1. 이후는 「부모」의 범위를 §30의5① 괄호가 정한다 */
function donorLaw(type: "startup" | "family_business", giftDate: string): string {
  if (type === "startup") return TAX_CREDIT.STARTUP_FUND_DONOR;
  return giftDate >= "2024-01-01"
    ? `${TAX_CREDIT.FAMILY_BUSINESS_DONOR}·${TAX_CREDIT.STARTUP_FUND_DONOR} 괄호`
    : TAX_CREDIT.FAMILY_BUSINESS_DONOR;
}

/** 증여자 요건을 갖추지 못했거나 확인할 수 없으면 불성립 사유·경고, 충족이면 null */
export function specialTreatmentDonorIssue(
  type: "startup" | "family_business",
  donor: GiftDonorRelation,
  isSubstituteGift: boolean | undefined,
  giftDate: string,
): { reason: string; warning: string } | null {
  if (donor === "father" || donor === "mother") return null;
  if (donor === "grandparent" && isSubstituteGift === true) return null;
  const label = type === "startup" ? "창업자금" : "가업승계";
  const law = donorLaw(type, giftDate);
  return donor === "grandparent"
    ? {
        reason: `증여자 요건 확인 필요 (${law})`,
        warning:
          `${label} 특례 증여자 요건 확인 필요(${law}) — 조부모로부터의 증여는 증여 당시 수증자의 아버지나 어머니` +
          "(증여자 자신의 자녀)가 사망한 경우에만 특례 대상입니다. 사망했다면 증여자 칸의 §57① 단서를 켜세요: " +
          "특례 미적용, 일반 증여세 과세로 계산",
      }
    : {
        reason: `증여자 요건 미충족 (${law})`,
        warning:
          `${label} 특례 증여자 요건 미충족(${law}) — 부모(증여 당시 아버지나 어머니가 사망한 경우 그 부모 포함)로부터 ` +
          "증여받은 경우만 대상입니다: 특례 미적용, 일반 증여세 과세로 폴백",
      };
}

/** 특례 스트림 진입 — 과세 기록 행(`"recorded"`)은 증여자 요건을 다시 묻지 않는다 */
export function specialTreatmentDonorArgIssue(
  type: "startup" | "family_business",
  donor: SpecialTreatmentDonorArg,
  giftDate: string,
): { reason: string; warning: string } | null {
  if (donor === "recorded") return null;
  return specialTreatmentDonorIssue(type, donor.donor, donor.isSubstituteGift, giftDate);
}
