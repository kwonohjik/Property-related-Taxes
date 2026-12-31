/**
 * 가업·영농 상속공제 사후관리 추징의 이자상당액 — 적용 시기
 *
 * 이자 후단은 법률 제14388호(2017.1.1. 시행)가 구 상증법 §18⑤에 신설했다. 2016.1.1. 시행본에는 없다.
 * 부칙 §4: 「이 법 시행 이후 개시하는 소득세 과세기간 또는 법인세 사업연도부터 적용」
 *   ⇒ 기준은 상속개시일·부과일이 아니라 사유가 생긴 과세기간·사업연도다.
 * 화면에는 사업연도 칸이 없어 사유 발생일로 판정한다. 2017년 중의 사유는 2016년에 개시한 사업연도에
 * 속할 수 있어 「확인 필요」를 붙인다(사용자 결정 2027-01-01).
 */
import { INH } from "../legal-codes/inheritance-gift";

export const RECAPTURE_INTEREST_FROM = "2017-01-01";
/** 2016년에 개시한 사업연도가 걸칠 수 있는 마지막 날 */
const STRADDLING_YEAR_END = "2017-12-31";
/** 영농 이자상당액 계산 시행령(§16⑦) 신설 — 부칙은 시행 이후 상속개시분부터 */
const FARMING_INTEREST_DECREE_FROM = "2018-02-13";

export function recaptureInterestApplies(violationDate: string): boolean {
  return violationDate >= RECAPTURE_INTEREST_FROM;
}

export const NO_RECAPTURE_INTEREST_NOTE = `2017.1.1. 전에 생긴 사유에는 이자상당액을 가산하지 않습니다(${INH.RECAPTURE_INTEREST_START_ADDENDA}).`;

export const RECAPTURE_INTEREST_FISCAL_YEAR_CONFIRM = `확인 필요: 이자상당액은 2017.1.1. 이후 개시하는 과세기간·사업연도부터 가산합니다(${INH.RECAPTURE_INTEREST_START_ADDENDA}). 사업연도가 1월에 시작하지 않는 법인이 2016년에 개시한 사업연도 안에서 위반했다면 이자상당액이 없을 수 있습니다.`;

export const FARMING_INTEREST_DECREE_CONFIRM =
  "확인 필요: 영농상속 이자상당액의 계산 시행령은 2018.2.13. 이후 상속개시분부터 있습니다. 그 전 상속개시분은 법률의 이자상당액 규정에 따라 같은 산식으로 계산했으며, 이 산식을 적용하는지는 해석 확인이 필요합니다.";

/** 이자상당액을 계산한 건에 붙일 「확인 필요」 — 영농이면 상속개시일을 함께 넘긴다 */
export function recaptureInterestConfirmations(violationDate: string, farmingDeathDate?: string): string[] {
  if (!recaptureInterestApplies(violationDate)) return [];
  return [
    ...(violationDate <= STRADDLING_YEAR_END ? [RECAPTURE_INTEREST_FISCAL_YEAR_CONFIRM] : []),
    ...(farmingDeathDate && farmingDeathDate < FARMING_INTEREST_DECREE_FROM ? [FARMING_INTEREST_DECREE_CONFIRM] : []),
  ];
}
