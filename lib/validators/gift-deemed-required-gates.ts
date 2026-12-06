/**
 * 증여로 보는 경우 — ⑧(`lib/calc/gift-deemed-validate*.ts`)과 ⑫(`gift-deemed-input-required-refines.ts`)가
 * **같이 쓰는 필수 입력 게이트**. 한쪽만 고치면 화면과 API가 서로 다른 값을 요구하게 된다(3중 패턴).
 * 값의 표현(폼 문자열 ↔ 와이어 숫자)은 호출자가 맞춰 넘긴다 — 여기에는 «언제 필요한가»만 둔다.
 */
import { trustRateAt } from "@/lib/tax-engine/valuation-annuity-core";
import { lifeTableGapReason } from "@/lib/tax-engine/life-expectancy";
import { trustIncomePvDate } from "@/lib/tax-engine/gift-deemed/trust-benefit";

/** §33①2호 — 수익권 증여시기. 원본만 타인(`diff_principal`)이면 수익권은 증여가 아니다 */
export function trustNeedsIncomeGiftDate(beneficiaryType: string): boolean {
  return beneficiaryType !== "diff_principal";
}

/** §33①1호 — 원본권 증여시기. 수익만 타인(`diff_income`)이면 원본권은 증여가 아니다 */
export function trustNeedsPrincipalGiftDate(beneficiaryType: string): boolean {
  return beneficiaryType !== "diff_income";
}

/**
 * §33 수익권 할인에 쓰는 이자율의 시기 — 수익권 현가를 쓰는 권리의 평가기준일(증여시기)이 2017.3.10. 전이면
 * 상증칙에 §61 계산식 이자율 규정이 없다(부칙 <제605호> 제2조 · `trustRateAt`).
 * 수익권(동일수익자·수익만)은 수익권 증여시기, 원본만(`diff_principal` = 신탁재산 − 수익권)은 원본권 증여시기로 본다.
 * 반환: 막아야 하면 그 날짜 필드명, 아니면 null.
 */
export function trustDeemedRateEraField(
  beneficiaryType: string,
  incomeGiftDate: Date | string | undefined,
  principalGiftDate: Date | string | undefined,
): "incomeGiftDate" | "principalGiftDate" | null {
  const usesIncomeDate = beneficiaryType !== "diff_principal";
  const date = usesIncomeDate ? incomeGiftDate : principalGiftDate;
  if (!date) return null;
  if (trustRateAt(date) != null) return null;
  return usesIncomeDate ? "incomeGiftDate" : "principalGiftDate";
}

export const TRUST_DEEMED_RATE_ERA_MESSAGE =
  "증여시기가 2017.3.10. 전이면 수익권 할인 이자율 규정이 없어 계산할 수 없습니다 (상속세 및 증여세법 시행규칙 §19의2①은 2017.3.10. 이후 증여분부터 — 부칙 제605호 제2조)";

/** 상증령 §62 2호 종신정기금 — 기대여명(직접) 또는 성별·연령(통계표 조회) 중 하나가 있어야 회차가 정해진다 */
export function trustLifetimeInputsComplete(remainingYears: number, gender: string | undefined, age: number): boolean {
  return remainingYears > 0 || (!!gender && age > 0);
}

/**
 * §33 종신 — 기대여명 직접 입력이 없고 수익권 현가 평가기준일에 쓸 생명표가 없으면(2016.12.2. 전·다음 표 미수록)
 * 직접 입력을 요구하는 문구, 아니면 null. 생명표 선택은 엔진 단일 소스(trustIncomePvDate · lifeTableGapReason).
 */
export function trustLifetimeTableGapMessage(
  annuityType: string | undefined,
  remainingYears: number,
  beneficiaryType: string,
  incomeGiftDate: Date | string | undefined,
  principalGiftDate: Date | string | undefined,
): string | null {
  if ((annuityType ?? "finite") !== "lifetime" || remainingYears > 0) return null;
  const reason = lifeTableGapReason(trustIncomePvDate(beneficiaryType, incomeGiftDate, principalGiftDate));
  return reason ? `${reason} — 종신정기금은 기대여명(연)을 직접 입력하세요 (상증령 §62 3호)` : null;
}

/** §40①2호 가~라목(주식전환) — 교부주식가액(§30⑤1)을 구하는 입력이 필요한 갈래 */
export function bondNeedsConversionInputs(caseType: string | undefined): boolean {
  return caseType === "conversion" || caseType === "conversion_reverse";
}

/** 상증칙 §10의2(2016.2.4 이전 분할합병) — 순자산비율 평가면 과대평가 1주평가 대신 분할 3필드를 쓴다 */
export function mergerSplitUsesNetAssetRatio(isSplitMerger: boolean | undefined, mode: string | undefined): boolean {
  return !!isSplitMerger && mode === "net_asset_ratio";
}

/** 상증령 §28② — 지분 1% 미만 수증자의 대주주등 판정에 액면가가 없을 때(판정 불가) ⑧·⑫ 공통 문구 */
export function mergerMajorFaceValueMessage(name: string): string {
  return `${name.trim() || "주주"}는 특수관계인 포함 지분이 1% 미만이라 대주주등인지 액면가액 3억원 기준으로 가려야 합니다 — 1주당 액면가액을 입력하세요 (상증령 §28②)`;
}

/** 신설합병 — 과소평가법인 합병전→신설법인 교부 환산비가 유효한지(⑧·⑫ 공통) */
export function mergerUnderRatioValid(ratio: { numer: number; denom: number } | undefined): boolean {
  return !!ratio && ratio.numer > 0 && ratio.denom > 0;
}

export const MERGER_UNDER_RATIO_MESSAGE =
  "신설합병이면 과소평가법인 교부 환산비(합병 전 몇 주당 신설법인 몇 주)를 입력하세요 — 신설법인 대주주등 판정(상증령 §28②)에 필요합니다";

/**
 * §39①3호 전환주식 고가 — **전 갈래**가 두 시점 모두 비율 인자(분자·분모)가 필요하다.
 * 각 시점 이익은 「상증령」§29②6호가 §29②1~5호로 계산하고, 고가는 가목(§29②3호 다목)·나목(4호)·
 * 다·라목(5호) 모두 「특수관계인이 인수한 … ÷ …」 비율을 곱한다(증자 단건 1-A와 같다).
 * 종전에는 가목을 뺐다 — 화면은 가목에도 두 칸을 보여 주고 ④도 실어 보내는데 ⑧은 분자 ≤ 분모를
 * 보지 않아 ⑫만 400을 내는 비대칭이 있었다.
 */
export function convertibleStockNeedsRatioInputs(direction: string | undefined): boolean {
  return direction === "high";
}

/**
 * 고가 나목(「상증령」§29②4호) 분모 하한 위반 문구 — ⑧(`gift-deemed-validate.ts`)·⑫(`refineCapitalIncrease`) 공용(3중 일치).
 *   실권주 일부를 재배정한 혼합 증자에서 본인 실권주 **전체**를 넣으면 재배정분이 가목(§29②3호)과 나목에
 *   이중으로 들어가 이 하한에 걸린다(실측: 이익 합계 344,472,000 > 실제 이익 266,640,000). 막힌 뒤 분모를 키우면
 *   하한을 통과하는 다른 오답이 나오므로(121,221,818) 문구가 맞는 입력을 직접 가리킨다(사용자 결정 2026-12-03).
 */
export const HIGH_DANMOK_DENOM_FLOOR_MESSAGE =
  "분모(균등증자 가정 증자 주식총수)는 증자 주식수와 포기한 주주의 실권주수를 더한 수보다 작을 수 없습니다 — 실권주 일부를 재배정했다면 «포기한 주주의 실권주수»에는 소멸한 몫만 넣고, 재배정분은 «실권주 재배정 (가목)»으로 따로 계산하세요(분모를 키워 맞추지 마세요)";
