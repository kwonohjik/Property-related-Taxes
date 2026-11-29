/**
 * 주식 양도소득세 — 취득 후 상장 환산취득가 모듈
 *
 * 시행령 §165⑤ 본문 + 단서 (Phase A KoreanLaw 검증 2026-05-18):
 *   양도일 현재 상장주식이지만 취득당시 비상장이었던 경우
 *   → 환산식 적용
 *
 * 취득기준시가 = 상장일 이후 1개월 종가평균
 *             × (취득일 직전 사업연도 비상장 평가액 / 상장일 직전 사업연도 비상장 평가액)
 *
 * ★ "상장일 이후 1개월" 확정 (Phase A — v3 "상장일 1개월" 모호 표현 정정):
 *   §165⑤ 본문이 "코스닥/코넥스 상장일 현재의 제4항에 따른 평가액"을 분모로 사용.
 *   상장일 이전은 비상장 기간 → 종가 미존재.
 *   PDF 사례 48 입력 일자 2009-08-21(상장)~2009-09-21 일치.
 *
 * 비상장 평가: (순손익가치 ÷ 10%) × 3/5 + 순자산가치 × 2/5
 *   (시행령 §165④1 본칙 — 부동산과다보유법인 §94①4 다목은 가중치 2:3 반전)
 *
 * 🔴 **2026-08-10 정정 — 종전에는 환산비율 분자·분모에 80% 하한을 걸지 않았다**
 *   (종전 주석: "80% 하한은 양도일 평가에만 적용. 환산비율 분자·분모에는 미적용").
 *   근거가 인용된 적이 **한 번도 없다** — §165④ 취득측 하한과 **같은 뿌리**의 자기참조였다
 *   ([[project_stock_unlisted_acq_basis_floor80_open]]).
 *
 *   반면 §165⑤ 본문은 분자·분모를 각각 「취득일 현재의 **제4항에 따른 평가액**」·
 *   「상장일 현재의 **제4항에 따른 평가액**」이라 부르고, 80% 하한은 바로 그 **제4항 제1호
 *   단서**다. 후단의 §165⑨ 준용 트리거도 「제4항에 따른 평가액이 **같은 경우**」라
 *   ⇒ **트리거 비교까지 하한 적용 후 값**이어야 한다.
 *
 *   ⇒ 평가액 산정은 `valuation-165-4-basis.ts`의 `calcSection165_4Value` **단일 정본**에 위임한다
 *     (가중치·하한 연혁 게이팅 = 양도일 기준).
 *
 *   ⚠️ **하한은 「비율」에 걸리지 않는다** — 환산비율이 0.8 미만이어도 0.8로 끌어올리지 않는다.
 *      분자·분모 각각의 평가액에 개별로 걸릴 뿐이다 (회귀 보호: PL-FLOOR-1·2).
 *
 * 환원율 10% 위임 체인 (Phase A 정정):
 *   소령 §165④1 가목 → 시행규칙 §81② → 상증법 시행규칙 §17 → 연간 100분의 10
 *   ※ v3 "시행규칙 §82" 인용은 오류 (소법 시행규칙 §82 = "신축주택·미분양주택 요건")
 *
 * 소칙 §81④ 월할 가산 (§165⑤ 후단 → §165⑨ 준용, 2단 조건):
 *   [1단] §165⑤ 후단 트리거 — 취득일 §4항 평가액 == 상장일 §4항 평가액
 *   [2단] §81④ 1호/2호 구분 (monthlyAccrualToggle):
 *     1호(ON, 동일 사업연도 취득·상장): 상장일 평가액을 아래 보정값으로 교체(= 환산식 분모 교체)
 *       보정 평가액 = 직전 사업연도 평가 + (직전 − 전전) × (보유월수 ÷ 직전 사업연도 월수)
 *       ※ 1개월 미만의 월수는 1개월로 본다 (calcAccrualMonths 절상)
 *     2호(OFF): 보정 없음 — 상장일 평가액 그대로
 *   monthlyAccrualApplied = true는 1호 보정 실제 발동 시에만 (감지 아님).
 *
 * 사례 48 본칙 anchor:
 *   상장일 직전 사업연도 평가 = 61,570 × 3/5 + 5,352 × 2/5 = 39,083
 *   취득일 직전 사업연도 평가 = 44,520 × 3/5 + 4,348 × 2/5 = 28,451
 *   환산비율         = 28,451 / 39,083 = 0.72792...
 *   1주당 취득기준시가 = floor(8,001 × 0.72792) = 5,824
 *   취득가액         = 5,824 × 5,000 = 29,120,000
 */

import type {
  StockTransferInput,
  PostListingValuationResult,
  NIYear,
  NAYear,
} from "./types/stock-transfer.types";
import { STOCK } from "@/lib/tax-engine/legal-codes/stock";
import { calcAccrualMonths, apply81_4Accrual } from "./apply-81-4-accrual";
import { isBeyondSameBizYear } from "./apply-81-4-accrual";
import { beyondSameBizYearWarning } from "./apply-81-4-accrual";
import { calcSection165_4Value, hasNetAssetZeroFloor } from "./valuation-165-4-basis";
import { zeroFlooredSection165_4Inputs } from "./valuation-165-4-basis";
import { calcNetAssetOnlyValue } from "./valuation-165-4-basis";
import type { Section165_4Value } from "./valuation-165-4-basis";
import { netAssetOnlyRuleRef } from "./net-asset-only-basis";
import { isSection165_4_1ReversalCorp } from "./section165-4-reversal-corp";

// §81④ 월할 헬퍼는 apply-81-4-accrual.ts로 추출(본체·준용 공용). import 경로 보존 위해 re-export.
export { calcAccrualMonths } from "./apply-81-4-accrual";

// 본 모듈에서 사용하는 PostListingValuationResult는 types/stock-transfer.types.ts에서 단일 정의 (Phase C4 통합).
// detail 필드는 단순 환산(simple 모드)에서는 채우지 않음 — full/listing_only는 buildPostListingFromDetail(C6)에서 채움.
export type { PostListingValuationResult };

// ============================================================
// Phase C5 — 엔진 헬퍼 H-01 ~ H-04 (export)
// UI 미리보기·anchor 테스트에서 직접 import하여 재사용
// [[feedback_ui_engine_dual_truth_avoidance]] — UI 자체 산식 재구현 금지
// ============================================================

/**
 * H-01 — 종가 1개월 평균 (소령 §165⑤ — 상장일 이후 1개월)
 * @param dates  YYYY-MM-DD 배열 (휴일·주말은 빈 문자열)
 * @param closes 원 배열 (휴일·주말은 빈 문자열 또는 0)
 * @returns { tradingDays, sum, avg } — avg는 1주당 원 단위 절사
 */
export function calcMonthlyClosingAverage(
  dates: string[],
  closes: number[],
): { tradingDays: number; sum: number; avg: number } {
  // 거래일 = closes > 0 인 셀 수
  let tradingDays = 0;
  let sum = 0;
  for (let i = 0; i < closes.length; i++) {
    const c = closes[i];
    if (typeof c === "number" && c > 0) {
      tradingDays += 1;
      sum += c;
    }
  }
  if (tradingDays <= 0) return { tradingDays: 0, sum: 0, avg: 0 };
  return { tradingDays, sum, avg: Math.floor(sum / tradingDays) };
}

/**
 * [B-5] 증자·합병 기간 조정 종가평균 (상증령 §52의2②2호 — §99①3·§63①1가목 준용 해석)
 *
 * 상장일 이후 1개월(forward 윈도우) 종가평균 산정 중 증자·합병 발생 시,
 * 사유 발생일 이전(전일까지) 종가만 평균(발생일·이후 제외). 환산주식수 아닌 기간 절단.
 *
 * ★ §165⑤ proxy 적용은 해석 — 명문·예규 미확인(사용자 결정 2026-06-13).
 *   윈도우 밖 발생일·절단 후 0건은 전체 평균 + warning(자동 fallback 금지 → 절단만 미적용).
 *
 * @returns avg(절단 후) · tradingDays · truncation(발동 시) · warning(C-3·C-5)
 */
export function calcClosingAvgWithEvent(closing: {
  dates: string[];
  closes: number[];
  basisDate: string;
  hasIncrease: boolean;
  increaseDate?: string;
}): {
  avg: number;
  sum: number;
  tradingDays: number;
  truncation?: { eventDate: string; includedDays: number; excludedDays: number };
  warning?: string;
} {
  const base = calcMonthlyClosingAverage(closing.dates, closing.closes);
  if (!closing.hasIncrease || !closing.increaseDate) {
    return { avg: base.avg, sum: base.sum, tradingDays: base.tradingDays }; // C-1
  }

  const event = closing.increaseDate;
  // §52의2②2호 (forward 윈도우): 상장일 ~ 발생일 전일. date < event 인 거래일만.
  // YYYY-MM-DD 고정 포맷 → 문자열 사전식 비교 = 날짜순(Date 객체·timezone 함정 회피).
  const keptDates: string[] = [];
  const keptCloses: number[] = [];
  let excluded = 0;
  for (let i = 0; i < closing.dates.length; i++) {
    const d = closing.dates[i];
    const c = closing.closes[i];
    if (!d || typeof c !== "number" || c <= 0) continue; // 빈 셀(주말·휴일)
    if (d < event) {
      keptDates.push(d);
      keptCloses.push(c);
    } else {
      excluded += 1; // 발생일 당일·이후
    }
  }

  // C-3: 발생일이 윈도우 밖(이후 종가 없음 = 제외 0) → 절단 무효, 전체 평균 + warning
  if (excluded === 0) {
    return {
      avg: base.avg,
      sum: base.sum,
      tradingDays: base.tradingDays,
      warning:
        "증자·합병 발생일이 종가 윈도우(상장일 이후 1개월) 밖이거나 이후 종가가 없어 기간 조정이 적용되지 않았습니다.",
    };
  }

  const trunc = calcMonthlyClosingAverage(keptDates, keptCloses);
  // C-5: 절단 후 거래일 0(모든 종가가 발생일 당일·이후) → 전체 평균 + warning
  if (trunc.tradingDays <= 0) {
    return {
      avg: base.avg,
      sum: base.sum,
      tradingDays: base.tradingDays,
      warning: "증자·합병 발생일 이전 종가가 없어 기간 조정이 적용되지 않았습니다.",
    };
  }

  return {
    avg: trunc.avg,
    sum: trunc.sum,
    tradingDays: trunc.tradingDays,
    truncation: { eventDate: event, includedDays: trunc.tradingDays, excludedDays: excluded }, // C-2
  };
}

/**
 * H-02 — 1주당 순손익가치 (상증령 §54 동치)
 * netIncomeAmount = sum(addA) − sum(subB)            ← 행 17 (사실 그대로, 하한 없음)
 * perShareIncome = max(0, floor(netIncomeAmount / shareCount))   ← 행 21 (§56① 후단)
 * perShareValue  = floor(perShareIncome / discountRate)   ※ 환원율 default 0.10
 *
 * 🔑 **0 하한은 「상속세 및 증여세법 시행령」 제56조 제1항 후단의 준용이다**
 *    — 「그 가액이 음수(陰數)인 경우에는 영으로 한다」.
 *
 *    체인 (법령명·법/령/규칙을 모두 적는다 — 「§56①」만 쓰면 어느 법령인지 알 수 없다):
 *      「소득세법」 제99조 제1항 제4호 **전단**
 *        「…「상속세 및 증여세법」 제63조제1항제1호나목을 **준용**하여 평가한 가액…」
 *      → 「상속세 및 증여세법」 제63조 제1항 제1호 나목
 *      → 「상속세 및 증여세법 시행령」 제54조 → 제56조 제1항
 *    상수: `STOCK.INH_DECREE_56_1_NET_INCOME_ZERO_FLOOR`
 *    소령 §165④은 §99①4 **후단**이 위임한 「평가기준시기 및 평가액」을 정하는 조항이지
 *    준용을 **배제**하는 조항이 아니다.
 *    ⚠️ 종전에는 「§165④은 §56을 준용하지 않는다」고 보아 하한을 두지 않았다. **틀렸다** —
 *       시행령만 보고 법률 준용을 건너뛴 판정이었다([[feedback_no_statute_claim_needs_requirement_article]]).
 *    형제 경로: `property-valuation/unlisted-orchestrator.ts:247`이 같은 하한을 쓴다.
 *    anchor: __tests__/tax-engine/stock-transfer/valuation-165-4-zero-floor.test.ts ZF-1
 *
 * ⚠️ **행 17은 clamp하지 않는다** — 하한은 「평가액」 단계 규정이지 서식 행의 사실을 지우지 않는다.
 */
export function calcNetIncomePerShare(
  year: NIYear,
): {
  netIncomeAmount: number;
  perShareIncome: number;
  perShareValue: number;
  /** 행 (A) 가산할금액 합계 (1+2+3+4) — 서식 표시용 echo. 산식 무관여. */
  addTotalA: number;
  /** 행 (B) 공제할금액 합계 (5 + … + 16) — 서식 표시용 echo. 산식 무관여. */
  subTotalB: number;
} {
  const addA = (year.addA ?? []).reduce((s, v) => s + (v || 0), 0);
  const subB = (year.subB ?? []).reduce((s, v) => s + (v || 0), 0);
  const netIncomeAmount = addA - subB;
  const shareCount = year.shareCount || 0;
  // 🔑 echo 2필드는 **모든 반환 경로에** 실려야 한다 — shareCount 0인 초기 입력 상태가
  //    바로 사용자가 (A)·(B) 소계를 보며 숫자를 채워 넣는 구간이다.
  const echo = { addTotalA: addA, subTotalB: subB };
  if (shareCount <= 0) return { netIncomeAmount, perShareIncome: 0, perShareValue: 0, ...echo };
  // 「상속세 및 증여세법 시행령」 제56조 제1항 후단 준용 — 음수면 영으로 한다 (행 21)
  const perShareIncome = Math.max(0, Math.floor(netIncomeAmount / shareCount));
  const discountRate = year.discountRate > 0 ? year.discountRate : 0.10; // 소득세법 시행규칙 §81② → 상증법 시행규칙 §17
  const perShareValue = Math.floor(perShareIncome / discountRate);
  return { netIncomeAmount, perShareIncome, perShareValue, ...echo };
}

/**
 * H-03 — 1주당 순자산가치 (상증령 §55 동치)
 * assetSubtotal = assetTotalRow1 + sum(assetAdd) − sum(assetSub)     ← 행 가
 * liabSubtotal  = liabTotalRow8 + sum(liabAdd) − sum(liabSub)        ← 행 나
 * 행 18          = 가 − 나 (사실값)
 * netAssetAmount = max(0, 행 18 + goodwillRow19)                     ← 행 20 (§55① 후단 · §55③ 합산 후)
 * perShareAsset  = floor(netAssetAmount / shareCount)
 *
 * 🔑 **0 하한은 「상속세 및 증여세법 시행령」 제55조 제1항 후단의 준용이다**
 *    — 「순자산가액이 0원 이하인 경우에는 0원으로 한다」.
 *    체인은 H-02 주석과 같다(「소득세법」 제99조 제1항 제4호 전단 →
 *    「상속세 및 증여세법」 제63조 제1항 제1호 나목 → 같은 법 시행령 제54조 → 제55조 제1항).
 *    상수: `STOCK.INH_DECREE_55_1_NET_ASSET_ZERO_FLOOR`
 *
 * 🔴 **이 하한은 2009.2.4. 신설이다** — 제56조 제1항 후단(순손익)이 처음부터 있던 것과 다르다.
 *    ⇒ `evaluationDate`를 **넘겨야** 게이팅된다. **미전달 시 하한을 적용하지 않는다**
 *      (사실 그대로). 날짜를 모르면서 하한을 거는 쪽이 더 위험하기 때문이다 —
 *      그런 호출부의 값은 결국 `calcSection165_4Value`를 거치며 거기서 게이팅된다.
 *    형제 경로: `property-valuation/net-asset-calc.ts:83`이 같은 하한을 같은 자리에 쓴다.
 *
 * ⚠️ **하한은 영업권을 합산한 «뒤»(행 20)에 건다** — 「상속세 및 증여세법 시행령」 제55조 제3항
 *    「제1항을 적용할 때 … 영업권평가액은 해당 법인의 자산가액에 이를 합산한다」이므로 제1항 후단의
 *    「순자산가액」은 영업권을 포함한 값이다(사용자 결정 Q-1 2026-11-28 · anchor ZF-3).
 *    엔진 경로(`calcSection165_4Value` 1주당 하한)와 같은 순서다.
 *
 * @returns `netAssetBeforeGoodwillRaw`는 하한 «전» 원값 — 서식 표시·안내 문구용(사실 보존).
 */
export function calcNetAssetPerShare(
  year: NAYear,
  /**
   * 평가기준일 — 제55조 제1항 후단(0원 하한) 연혁 게이팅 기준.
   * 미전달 시 하한 미적용(원값 그대로).
   */
  evaluationDate?: Date,
): {
  netAssetAmount: number;
  perShareAsset: number;
  netAssetBeforeGoodwillRaw: number;
  zeroFloorApplied: boolean;
  /** 행 (가) 자산총계 — 서식 표시용 echo. 산식 무관여. */
  assetSubtotal: number;
  /** 행 (나) 부채총계 — 서식 표시용 echo. 산식 무관여. */
  liabSubtotal: number;
} {
  const assetAdd = (year.assetAdd ?? []).reduce((s, v) => s + (v || 0), 0);
  const assetSub = (year.assetSub ?? []).reduce((s, v) => s + (v || 0), 0);
  const liabAdd = (year.liabAdd ?? []).reduce((s, v) => s + (v || 0), 0);
  const liabSub = (year.liabSub ?? []).reduce((s, v) => s + (v || 0), 0);
  const assetSubtotal = (year.assetTotalRow1 || 0) + assetAdd - assetSub;
  const liabSubtotal = (year.liabTotalRow8 || 0) + liabAdd - liabSub;
  const netAssetBeforeGoodwillRaw = assetSubtotal - liabSubtotal; // 행 18 (사실)
  // 「상속세 및 증여세법 시행령」 제55조 제1항 후단 — 2009.2.4. 신설이라 연혁 게이팅한다
  const floorInForce = evaluationDate ? hasNetAssetZeroFloor(evaluationDate) : false;
  const withGoodwill = netAssetBeforeGoodwillRaw + (year.goodwillRow19 || 0);
  const zeroFloorApplied = floorInForce && withGoodwill < 0;
  const netAssetAmount = zeroFloorApplied ? 0 : withGoodwill; // 행 20
  const shareCount = year.shareCount || 0;
  // 🔑 echo 2필드는 **모든 반환 경로에** 실린다 (shareCount 0 포함) — 소계를 보며 채우는 구간이다.
  const base = {
    netAssetAmount,
    netAssetBeforeGoodwillRaw,
    zeroFloorApplied,
    assetSubtotal,
    liabSubtotal,
  };
  if (shareCount <= 0) return { ...base, perShareAsset: 0 };
  return { ...base, perShareAsset: Math.floor(netAssetAmount / shareCount) };
}

/**
 * H-04 — 1주당 비상장 가중평균 평가액 (§165④1 본칙).
 * 일반: 순손익×3/5 + 순자산×2/5
 * 부동산과다보유법인 (§94①4 다목): 순손익×2/5 + 순자산×3/5 (반전)
 *
 * ⚠️ **이것은 「본칙」이지 「제4항에 따른 평가액」이 아니다** — 단서(80% 하한)도 연혁 게이팅도
 *    들어 있지 않다. 산식 중간단계를 **표시**할 때만 쓴다.
 *    실제 평가액이 필요한 곳(엔진·validate·프리뷰 결론값)은 `calcSection165_4Value`를 쓸 것.
 *
 * Phase C5 — Private → Export 전환 (UI Preview·anchor 재사용).
 */
export function calcUnlistedPerShareWeighted(
  netIncomeValue: number,
  netAssetValue: number,
  isHeavyRE: boolean = false,
): number {
  const weighted = isHeavyRE
    ? (netIncomeValue * 2) / 5 + (netAssetValue * 3) / 5
    : (netIncomeValue * 3) / 5 + (netAssetValue * 2) / 5;
  return Math.floor(weighted);
}

type NetAssetOnlyReason = NonNullable<StockTransferInput["netAssetOnlyReason"]>;

/**
 * §165⑤ 환산식 한쪽(분자 = 취득일 현재 · 분모 = 상장일 현재)의 「제4항에 따른 평가액」 (U-14).
 *
 * 제4항에는 3호(각 목 사유 → 「제1호 각 목 외의 부분에도 불구하고 제1호나목의 계산식에 따라 평가한 가액」)도
 * 들어 있다 ⇒ 그 쪽에 사유가 있으면 가중평균·80% 하한(1호 단서) 대신 **순자산가치 단독**(0 하한은 정본)이다.
 * 사유가 없으면 1호(`calcSection165_4Value`). 엔진·⑤ 미리보기·⑧ 월할 경고가 **이 함수 하나**를 부른다.
 *
 * ⚠️ §165⑧1호 후단(라목 주식등)은 넣지 않는다 — 그 규정은 「법 제99조제1항제4호의 주식등」의 평가이고,
 *    §165⑤가 부르는 것은 「제4항에 따른 평가액」이다.
 * 순자산 단독이어도 `model`·가중치는 1호 값을 그대로 돌려준다(결과 카드 다른 쪽 산식 표시용) — `value`만 다르다.
 */
export function calcPostListingSideValue(
  netIncomeValue: number | undefined,
  netAssetValue: number,
  reason: NetAssetOnlyReason | undefined,
  isHeavyRE: boolean,
  transferDate: Date,
): Section165_4Value {
  const weighted = calcSection165_4Value(netIncomeValue ?? 0, netAssetValue, isHeavyRE, transferDate);
  if (!reason) return weighted;
  const value = calcNetAssetOnlyValue(netAssetValue, transferDate);
  return { ...weighted, value, weightedRaw: value, floorApplied: false };
}

/**
 * 취득 후 상장 환산취득가 계산 (simple 모드 — 기존 4 결과값 직접 입력).
 *
 * full/listing_only 모드에서 80개 폼 필드로 nested 입력하는 경우는
 * `buildPostListingFromDetail()` (post-listing-flat-adapter.ts) 가
 * 본 4 필드를 합성하여 채운 뒤 본 함수를 호출한다.
 */
export function calcPostListingConversion(input: StockTransferInput): PostListingValuationResult {
  const {
    listingDatePriceAvg1Month,
    listingYearNetIncomePerShare,
    listingYearNetAssetPerShare,
    acquisitionYearNetIncomePerShare,
    acquisitionYearNetAssetPerShare,
    postListingDetail,
  } = input;

  // §165④3 사유 — 분모(상장일 현재)·분자(취득일 현재) 따로 (U-14). 사유가 있는 쪽은 순손익가치가 필요 없다.
  const listingReason = input.listingNetAssetOnlyReason;
  const acquisitionReason = input.acquisitionNetAssetOnlyReason;
  const mode = postListingDetail?.unlistedDetailMode ?? "simple";
  const appliedRules: string[] = [STOCK.ENFORCEMENT_DECREE_165_5_POST_LISTING];
  const warnings: string[] = [];

  // detail base — full/listing_only 모드에서 채움
  // Round 4 H-04: simple 모드도 mode + 하한 발동 여부 명시 echo
  // (초기값 false/false — 실제 값은 평가 후 아래에서 덮어쓴다. 조기 return 경로는 평가 전이라 false.)
  const detailBase: NonNullable<PostListingValuationResult["detail"]> = {
    mode,
    floor80Applied: { listing: false, acquisition: false },
  };

  /**
   * 입력값 검증 (validate에서 차단해야 하지만 방어 처리)
   *
   * ⚠️ **falsy가 아니라 `undefined`로 본다.** 종전에는 `!x`라 **1주당 순손익가치 0**을
   * 미입력으로 읽고 전 필드 0을 반환했는데, 결손·무수익 법인의 NI=0이야말로
   * §165④1 **단서**(순자산×80%)가 작동해야 할 전형이다. 그 단서를 계산하는
   * `calcSection165_4Value` 호출 **앞에서** 이탈해 환산이 통째로 0으로 무너졌다.
   * 음수는 `!(-100) === false`라 종전에도 흘렀으므로 **발현 조건은 정확히 0**이었다.
   * 분모 방어는 아래 `listingYearPerShareValue <= 0`이 이미 맡는다.
   */
  if (
    listingDatePriceAvg1Month === undefined ||
    (listingYearNetIncomePerShare === undefined && !listingReason) ||
    listingYearNetAssetPerShare === undefined ||
    (acquisitionYearNetIncomePerShare === undefined && !acquisitionReason) ||
    acquisitionYearNetAssetPerShare === undefined
  ) {
    warnings.push("취득 후 상장 환산에 필요한 입력값이 없습니다. validate에서 차단되어야 합니다.");
    return {
      listingYearPerShareValue: 0,
      acquisitionYearPerShareValue: 0,
      conversionRatio: 0,
      finalPerShareValue: 0,
      monthlyAccrualApplied: false,
      appliedRules,
      warnings,
      detail: detailBase,
    };
  }

  // Round 4 H-04 — full/listing_only 모드: nested PostListingDetailInput에서 산출된 중간값 echo
  let detailExtended = detailBase as NonNullable<PostListingValuationResult["detail"]>;
  // [B-5] 증자·합병 기간 절단 echo (상증령 §52의2②2호) — 발동 시만 채움
  let capitalEventTruncation: PostListingValuationResult["capitalEventTruncation"];
  if (postListingDetail && postListingDetail.unlistedDetailMode !== "simple") {
    // [B-5] calcClosingAvgWithEvent — 절단 평균 + truncation/warning 동시 산출
    const closingResult = postListingDetail.closing
      ? calcClosingAvgWithEvent(postListingDetail.closing)
      : undefined;
    const closing = closingResult
      ? { tradingDays: closingResult.tradingDays, sum: closingResult.sum, avg: closingResult.avg }
      : undefined;
    if (closingResult?.truncation) capitalEventTruncation = closingResult.truncation;
    if (closingResult?.warning) warnings.push(closingResult.warning);
    const niListing = postListingDetail.netIncome?.listing
      ? calcNetIncomePerShare(postListingDetail.netIncome.listing)
      : undefined;
    const naListing = postListingDetail.netAsset?.listing
      ? calcNetAssetPerShare(postListingDetail.netAsset.listing)
      : undefined;
    const niAcq = postListingDetail.unlistedDetailMode === "full" && postListingDetail.netIncome?.acquisition
      ? calcNetIncomePerShare(postListingDetail.netIncome.acquisition)
      : undefined;
    const naAcq = postListingDetail.unlistedDetailMode === "full" && postListingDetail.netAsset?.acquisition
      ? calcNetAssetPerShare(postListingDetail.netAsset.acquisition)
      : undefined;

    detailExtended = {
      mode,
      floor80Applied: { listing: false, acquisition: false }, // 아래 평가 후 확정
      closing,
      netIncome: niListing ? { listing: niListing, acquisition: niAcq } : undefined,
      netAsset: naListing ? { listing: naListing, acquisition: naAcq } : undefined,
    };
  }

  // §165④1호 괄호(2:3) — 「제4항에 따른 평가액」이므로 같은 대상 법인 판정(leaf · S-1c-2)
  const isHeavyRE = isSection165_4_1ReversalCorp(input);

  // 상장일 직전 사업연도 「제4항에 따른 평가액」(= 환산식 분모) — §165④3 사유면 순자산가치 단독
  const listingEval = calcPostListingSideValue(
    listingYearNetIncomePerShare,
    listingYearNetAssetPerShare,
    listingReason,
    isHeavyRE,
    input.transferDate,
  );
  const listingYearPerShareValue = listingEval.value;

  // 취득일 직전 사업연도 「제4항에 따른 평가액」(= 환산식 분자) — §165④3 사유면 순자산가치 단독
  const acquisitionEval = calcPostListingSideValue(
    acquisitionYearNetIncomePerShare,
    acquisitionYearNetAssetPerShare,
    acquisitionReason,
    isHeavyRE,
    input.transferDate,
  );
  const acquisitionYearPerShareValue = acquisitionEval.value;
  const netAssetOnlyReason: PostListingValuationResult["netAssetOnlyReason"] =
    listingReason || acquisitionReason
      ? {
          ...(listingReason ? { listing: listingReason } : {}),
          ...(acquisitionReason ? { acquisition: acquisitionReason } : {}),
        }
      : undefined;
  if (listingReason) appliedRules.push(`${netAssetOnlyRuleRef(listingReason)} — 상장일 현재 순자산가치 단독`);
  if (acquisitionReason) appliedRules.push(`${netAssetOnlyRuleRef(acquisitionReason)} — 취득일 현재 순자산가치 단독`);

  // [표시 전용 echo] 결과 카드가 가중평균 산식을 라벨·변수값으로 펼치기 위한 산출 근거.
  // 가중치는 실제 적용값(연혁·§94①4다목 반전 반영)이라 화면이 3/5·2/5를 추정하지 않아도 된다.
  // 순손익·순자산 값은 calcSection165_4Value와 같은 0 하한(상증령 §56① 후단 준용 · §55① 후단은
  // 2009.2.4.부터) 적용 후 값이다 — 적힌 숫자로 산식을 계산하면 weightedRaw가 나와야 한다(U-37).
  // 하한으로 값이 바뀐 쪽만 원값을 *Raw로 남긴다(카드 «원값 → 0» 안내용).
  const sideBasis = (ni: number | undefined, na: number, weightedRaw: number) => {
    const niRaw = ni ?? 0;
    const { netIncomeValue, netAssetValue } = zeroFlooredSection165_4Inputs(niRaw, na, input.transferDate);
    return {
      netIncomeValue,
      netAssetValue,
      weightedRaw: Math.floor(weightedRaw),
      ...(netIncomeValue !== niRaw ? { netIncomeValueRaw: niRaw } : {}),
      ...(netAssetValue !== na ? { netAssetValueRaw: na } : {}),
    };
  };
  const weightedBasis: PostListingValuationResult["weightedBasis"] = {
    model: listingEval.model,
    niWeight: listingEval.niWeight,
    naWeight: listingEval.naWeight,
    listing: sideBasis(listingYearNetIncomePerShare, listingYearNetAssetPerShare, listingEval.weightedRaw),
    acquisition: sideBasis(
      acquisitionYearNetIncomePerShare,
      acquisitionYearNetAssetPerShare,
      acquisitionEval.weightedRaw,
    ),
  };

  if (listingEval.floorApplied || acquisitionEval.floorApplied) {
    appliedRules.push(STOCK.ENFORCEMENT_DECREE_165_4_1_FLOOR_80);
  }
  detailExtended = {
    ...detailExtended,
    floor80Applied: {
      listing: listingEval.floorApplied,
      acquisition: acquisitionEval.floorApplied,
    },
  };

  // 분모가 0인 경우 방어
  if (listingYearPerShareValue <= 0) {
    warnings.push("상장일 직전 비상장 평가액이 0 이하입니다. 환산 불가.");
    return {
      listingYearPerShareValue,
      acquisitionYearPerShareValue,
      conversionRatio: 0,
      finalPerShareValue: 0,
      monthlyAccrualApplied: false,
      weightedBasis,
      listingClosingAvg1Month: listingDatePriceAvg1Month,
      netAssetOnlyReason,
      appliedRules,
      warnings,
      capitalEventTruncation,
      detail: detailExtended,
    };
  }

  // ──────────────────────────────────────────────────────────
  // 소칙 §81④ 월할 가산 분기 (§165⑤ 후단 준용)
  // 트리거(§165⑤ 후단): 취득일 §4항 평가액 == 상장일 §4항 평가액
  //   - 토글 OFF → §81④ 2호: 보정 없음 (상장일 평가액 그대로)
  //   - 토글 ON  → §81④ 1호: 직전·전전 차액을 보유월수로 안분해 분모(상장일 평가액) 보정
  // ──────────────────────────────────────────────────────────
  const valuesEqual = acquisitionYearPerShareValue === listingYearPerShareValue;
  const accrualToggle = postListingDetail?.monthlyAccrualToggle === true;
  // 전전사업연도는 보정 대상(상장일 현재 평가액)과 같은 기준 — 상장일측 사유면 순자산가치 단독이라 순손익가치가 필요 없다
  const hasPrePrior =
    (typeof input.prePriorYearNetIncomePerShare === "number" || !!listingReason) &&
    typeof input.prePriorYearNetAssetPerShare === "number" &&
    input.listingDate instanceof Date;

  let denominator = listingYearPerShareValue; // 환산식 분모 (기본 = 현행)
  let monthlyAccrualApplied = false;
  let monthlyAccrualDetail: PostListingValuationResult["monthlyAccrualDetail"];

  if (!valuesEqual && accrualToggle) {
    // C-7: 평가액 상이 — §81④ 미적용 (토글 잔존)
    warnings.push(
      "취득일·상장일 직전 사업연도 평가액이 달라 소칙 §81④ 월할 가산이 적용되지 않습니다.",
    );
  } else if (valuesEqual && !accrualToggle) {
    // C-2: §81④ 2호 — 동일 사업연도 취득·상장이 아니므로 보정 없음
    appliedRules.push(STOCK.ENFORCEMENT_RULE_81_4_MONTHLY_ACCRUAL);
    warnings.push(
      "취득일·상장일 직전 사업연도 평가액이 동일하나 동일 사업연도 취득·상장(토글)이 아니므로 " +
        "소칙 §81④ 2호에 따라 상장일 평가액을 그대로 적용합니다.",
    );
  } else if (valuesEqual && accrualToggle && isBeyondSameBizYear(input.acquisitionDate, input.listingDate)) {
    // 직접 API 방어 — 취득일→상장일 보유월수가 사업연도 상한(12개월)을 넘으면 동일 사업연도 취득·상장일 수 없다(§81④ 2호).
    // 화면은 토글을 숨기고 ⑧·④도 같은 술어로 토글을 무시한다.
    appliedRules.push(STOCK.ENFORCEMENT_RULE_81_4_MONTHLY_ACCRUAL);
    warnings.push(beyondSameBizYearWarning(calcAccrualMonths(input.acquisitionDate, input.listingDate!), "상장일"));
  } else if (valuesEqual && accrualToggle && !hasPrePrior) {
    // C-4: 1호 보정에 필요한 전전연도 평가 또는 상장일 미입력 — 엔진 방어 (validate 1차 차단)
    appliedRules.push(STOCK.ENFORCEMENT_RULE_81_4_MONTHLY_ACCRUAL);
    warnings.push(
      "소칙 §81④ 1호 월할 가산에 필요한 전전사업연도 평가(또는 상장일)가 입력되지 않아 " +
        "보정을 적용하지 못했습니다.",
    );
  } else if (valuesEqual && accrualToggle && hasPrePrior) {
    // C-3·C-5·C-6: §81④ 1호 월할 보정 발동
    //
    // ✅ **전전사업연도 평가액에도 80% 하한을 적용한다** (2026-09-01 — 소칙 §81④ 본문 확인 후).
    //    종전에는 「§81④의 전전연도 값이 「제4항에 따른 평가액」인지 본문 미확인」으로 하한을 뺐다.
    //    본문을 읽으니 §81④1호는 그 표현 대신 **「기준시가」**를 쓰고, 위임 조문 **영 §165⑨**가
    //    그것을 「**법 §99①3호·4호에 따라 산정한** 기준시가」라고 못박는다.
    //    비상장주식의 그 산정 방법이 곧 §165④(**단서 = 80% 하한 「평가액으로 한다」**)이므로
    //    전전연도 값에도 하한이 따라온다. `stock-valuation-unlisted.ts` §165⑨ 블록도 **함께** 고쳤다.
    //    anchor: `__tests__/tax-engine/stock-transfer/section81-4-preprior-floor80.anchor.test.ts`
    const prePrior = calcPostListingSideValue(
      input.prePriorYearNetIncomePerShare,
      input.prePriorYearNetAssetPerShare!,
      listingReason,
      isHeavyRE,
      input.transferDate,
    ).value;
    const holdingMonths = calcAccrualMonths(input.acquisitionDate, input.listingDate!);
    const priorBizYearMonths = input.priorBizYearMonths ?? 12;
    const prior = acquisitionYearPerShareValue; // 트리거상 분자·분모 원값 동일
    // §81④ 1호 산식 공유 헬퍼 (분수 단일 floor — 음수 차이 C-5 방향 일관)
    const { adjusted } = apply81_4Accrual(prior, prePrior, holdingMonths, priorBizYearMonths);

    if (adjusted <= 0) {
      // C-6: 보정 평가액 0 이하 → 환산 불가 (보정 미발동)
      warnings.push("소칙 §81④ 월할 보정 평가액이 0 이하입니다. 환산 불가.");
      return {
        listingYearPerShareValue,
        acquisitionYearPerShareValue,
        conversionRatio: 0,
        finalPerShareValue: 0,
        monthlyAccrualApplied: false,
        weightedBasis,
        listingClosingAvg1Month: listingDatePriceAvg1Month,
        netAssetOnlyReason,
        appliedRules,
        warnings,
        capitalEventTruncation,
        detail: detailExtended,
      };
    }

    denominator = adjusted;
    monthlyAccrualApplied = true;
    monthlyAccrualDetail = {
      prePriorYearPerShareValue: prePrior,
      holdingMonths,
      priorBizYearMonths,
      adjustedListingYearPerShareValue: adjusted,
    };
    appliedRules.push(STOCK.ENFORCEMENT_RULE_81_4_MONTHLY_ACCRUAL);
  }

  // 환산비율 = 취득일 직전 평가 / (보정된) 상장일 직전 평가
  // 부동소수점 정밀도: 비율은 부동소수 echo, 최종 1주당만 floor
  const conversionRatio = acquisitionYearPerShareValue / denominator;

  // 1주당 취득기준시가 = floor(상장일 1개월 종가평균 × 취득일 평가 / (보정된) 상장일 평가)
  //   보정·비보정 두 경로 모두 분수 정수 연산(곱 먼저, 나눗셈 1회 — 부동소수 비율 곱의 1원 과소 방지).
  //   conversionRatio는 표시용 echo로만 남는다.
  const finalPerShareValue = Math.floor(
    (listingDatePriceAvg1Month * acquisitionYearPerShareValue) / denominator,
  );

  return {
    listingYearPerShareValue,
    acquisitionYearPerShareValue,
    conversionRatio,
    finalPerShareValue,
    monthlyAccrualApplied,
    monthlyAccrualDetail,
    weightedBasis,
    listingClosingAvg1Month: listingDatePriceAvg1Month,
    netAssetOnlyReason,
    capitalEventTruncation,
    appliedRules,
    warnings,
    detail: detailExtended,
  };
}
