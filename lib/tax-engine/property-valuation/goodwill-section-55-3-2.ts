/**
 * PR-0d 영업권 보완 (계획 D-13 · D-16) — §55③2호 단서 · §59② 괄호 · 연혁 게이트.
 *
 * - 상증령 §55③2호 단서(2015.2.3. 신설 · 부칙 <제26069호> 제2조 「이 영 시행 이후 상속이 개시되거나 증여받는 경우부터」):
 *   §54④2호(사업개시 전·3년 미만·휴업·폐업)여도 가·나목에 모두 해당하면 영업권평가액을 자산가액에 합산한다.
 *     가. 개인사업자가 §59에 따른 무체재산권을 현물출자하거나 조특령 §29② 사업 양도·양수로 법인전환 +
 *         그 법인이 해당 사업용 무형자산을 소유하면서 사업용으로 계속 사용
 *     나. 개인사업자와 법인의 사업 영위기간 합계 3년 이상
 * - 상증령 §59② 괄호(2020.2.11. 개정 · 대통령령 제30391호 부칙 제9조③·제18조 — 상속개시일·증여일 기준):
 *   「최근 3년간(3년에 미달하는 경우에는 해당 연수로 하고, 제55조제3항제2호 각 목에 모두 해당하는 경우에는
 *   개인사업자로서 사업을 영위한 기간을 포함한다)의 순손익액의 가중평균액」.
 *   그 전 본문은 「3년에 미달하는 경우에는 당해 연수로 한다」뿐이다(개인 기간 없음).
 * - 개인사업 기간 순손익의 산정 방법은 법령·상증칙·평가서 작성방법에 없다(계획 V-18) → 연도별 금액 직접 입력(D-16).
 *   엔진은 받은 금액을 §56① 가중평균(3·2·1)의 그 연도 자리에 넣기만 한다.
 *
 * 2015.2.3.~2020.2.10. 상속·증여 + 단서: 영업권 가중평균은 법인 사업연도만으로, 3년 미달이면 «그 연수»로 한다.
 * 이 계산기는 3년 가중(3·2·1)만 있어 그 구간은 ⑧·⑫가 막는다(`pre2020Unsupported`) — 엔진은 받은 3개 연도로 계산하고 고지한다.
 */

import { VALUATION } from "@/lib/tax-engine/legal-codes";
import type {
  UnlistedGoodwillInputs,
  UnlistedNetAssetOnlyReason,
} from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

/** §55③2호 단서 시행일 (UTC 자정) — 상속개시일·증여일이 이 날 이후면 단서를 읽는다 */
export const SECTION_55_3_2_PROVISO_FROM = new Date(Date.UTC(2015, 1, 3));
/** §59② 괄호 「개인사업자로서 사업을 영위한 기간을 포함」 시행일 (UTC 자정) */
export const SECTION_59_2_PERSONAL_PERIOD_FROM = new Date(Date.UTC(2020, 1, 11));

function onOrAfter(date: Date | undefined, from: Date): boolean {
  // 날짜를 모르면 현행 본문으로 본다(section-54-4-proviso-era와 같은 규칙)
  if (!date || isNaN(date.getTime())) return true;
  return date.getTime() >= from.getTime();
}

/** 상속개시일·증여일에 §55③2호 단서가 있는가 */
export function hasSection55_3_2Proviso(evaluationDate: Date | undefined): boolean {
  return onOrAfter(evaluationDate, SECTION_55_3_2_PROVISO_FROM);
}

/** 상속개시일·증여일에 §59② 괄호(개인사업 기간 포함)가 있는가 */
export function hasSection59_2PersonalPeriod(evaluationDate: Date | undefined): boolean {
  return onOrAfter(evaluationDate, SECTION_59_2_PERSONAL_PERIOD_FROM);
}

/**
 * §55③ 배제 사유 라벨 — 1호(§54④1호 청산 · 3호 부동산 80%) → 2호(고른 사유 · 날짜로 성립) 순. 5·6호는 배제 사유가 아니다.
 * orchestrator·⑧·화면이 같은 술어를 쓴다.
 */
export function resolveGoodwillExclusionReason(
  reasons: readonly UnlistedNetAssetOnlyReason[],
  autoLt3y: boolean,
): UnlistedNetAssetOnlyReason | undefined {
  if (reasons.includes("liquidation")) return "liquidation";
  if (reasons.includes("real_estate_80")) return "real_estate_80";
  return autoLt3y || reasons.includes("lt3y") ? "lt3y" : undefined;
}

export interface GoodwillProvisoResolution {
  /** 2호인데 단서 가·나목 해당 → 영업권 합산 */
  provisoApplies: boolean;
  /** 단서 적용 + 2020.2.11. 이후 → 개인사업 기간 칸을 가중평균에 넣는다 */
  personalPeriodApplies: boolean;
  /** 단서 적용 + 2020.2.11. 전 → 법인 사업연도만(3년 미달이면 그 연수) — 이 계산기 미지원(⑧·⑫ 차단) */
  pre2020Unsupported: boolean;
}

export function resolveGoodwillProviso(args: {
  inputs: UnlistedGoodwillInputs | undefined;
  /** resolveGoodwillExclusionReason 결과 */
  goodwillReason: UnlistedNetAssetOnlyReason | undefined;
  evaluationDate: Date | undefined;
}): GoodwillProvisoResolution {
  const provisoApplies =
    args.goodwillReason === "lt3y" &&
    args.inputs?.section55_3_2Proviso === true &&
    hasSection55_3_2Proviso(args.evaluationDate);
  const personalEra = hasSection59_2PersonalPeriod(args.evaluationDate);
  return {
    provisoApplies,
    personalPeriodApplies: provisoApplies && personalEra,
    pre2020Unsupported: provisoApplies && !personalEra,
  };
}

/**
 * §59② 괄호 — 개인사업 기간 칸이 있는 연도는 그 금액으로 바꾼다(그 밖의 연도는 법인 금액 그대로).
 * amount가 정수가 아니면(미입력 — ⑧·⑫가 막는다) 그 연도는 법인 금액을 쓴다.
 */
export function applyPersonalPeriodSlots(
  companyNetIncomes: [number, number, number],
  slots: UnlistedGoodwillInputs["personalPeriodSlots"],
): { incomes: [number, number, number]; used: [boolean, boolean, boolean] } {
  const incomes: [number, number, number] = [...companyNetIncomes];
  const used: [boolean, boolean, boolean] = [false, false, false];
  for (let i = 0; i < 3; i++) {
    const amount = slots?.[i]?.amount;
    if (typeof amount === "number" && Number.isInteger(amount)) {
      incomes[i] = amount;
      used[i] = true;
    }
  }
  return { incomes, used };
}

/** 개인사업 기간 금액을 쓴 경우의 고지 (D-16 — 산정 방법 무규정) */
export const PERSONAL_PERIOD_NOTICE =
  `${VALUATION.UNLISTED_GOODWILL_PERSONAL_PERIOD} — 영업권 가중평균에 개인사업 기간 순손익액(직접 입력)을 넣었습니다. ` +
  "법령·상증칙·평가서 작성방법에 개인사업 기간 순손익의 산정 방법이 없습니다 — 확인 필요";

/** 2015.2.3.~2020.2.10. 상속·증여 + 단서 (⑧·⑫ 차단 문구 · 엔진 고지 공용) */
export const PRE2020_PROVISO_UNSUPPORTED_MESSAGE =
  `상속개시일·증여일이 2020.2.11. 전이면 ${VALUATION.UNLISTED_GOODWILL_BUSINESS_PERIOD_PROVISO}가 적용될 때 영업권 가중평균을 ` +
  "법인 사업연도만으로(3년에 미달하면 그 연수로) 계산합니다(구 상증령 §59②). 이 계산기는 그 연수 가중평균을 지원하지 않습니다 — 영업권을 따로 계산해 확인하세요.";
