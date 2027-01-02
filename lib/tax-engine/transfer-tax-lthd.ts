/**
 * H-5: calcLongTermHoldingDeduction — 장기보유특별공제 (「소득세법」 §95②·⑤)
 *
 * 800줄 정책에 따라 `transfer-tax-helpers.ts`에서 분리(2026-08-05). 하위 호환을 위해
 * helpers가 재수출하므로 기존 import 경로는 그대로 쓸 수 있다.
 *
 * 분기 순서가 곧 법령 우선순위다:
 *   L-0  미등기 — 배제 (§95② 본문 괄호 — §104③ 미등기양도자산 제외)
 *   L-0a 분양권·승계입주권 — 배제
 *   L-1  중과세 적용 중 — 배제
 *   L-1b 부수토지 일체과세 — 주택 기준 표1/표2
 *   L-1c 장기임대 특례율 우선
 *   L-2  §95⑤·⑥ 비주택 → 주택 용도변경 혼합 (표1 + 표2)
 *   L-2' §97의3·§97의4 장기임대 장특 특례
 *   L-3  1세대1주택 표2 / L-4 일반 표1
 */
import { format } from "./utc-date";
import {
  applyFairMarketRatio,
  applyRateFraction,
  calculateHoldingPeriod,
  LTHD_CONVERSION_95_5_CUTOFF,
} from "./tax-utils";
import { TaxCalculationError, TaxErrorCode } from "./tax-errors";
// 「소득세법」 §95⑤ 용도변경 — 기간 분해·보유분 공제율 leaf (UI 미리보기와 같은 함수를 쓴다)
import { calcUsagePeriodInfo } from "./usage-period-info";
import { calcConversionHoldingPct } from "./conversion-holding-pct";
// 「소득세법」 §95② 표1·표2 공제율 **정본**(3년 가드 내장). 사본을 새로 만들지 말 것.
import { calcLongTermHoldingPart, calcLongTermRate } from "./transfer-tax-mixed-use-inheritance";
import { TRANSFER } from "./legal-codes";
import type { LthdExclusionReason } from "./legal-codes/transfer";
import { isNblLthdExclusionEra, nblLthdExclusionReasonOf } from "./data/lthd-non-business-land-era";
import { isNbl2028Era } from "./data/nbl-surcharge-rate-history";
import { hasPartialNonBusinessLand, partialNblIncome } from "./transfer-tax-split-part-seeds";
import { LTHD_TABLE2_SPLIT_TRANSFER_START, table2ResidencePct } from "./data/lthd-table2-era";
import { resolveLthdAssetClass } from "./lthd-asset-class";
import { isLthdTable2SubjectAsset, resolveLthdTable2OneHouseAxis } from "./lthd-table2-subject";
import {
  appurtenantLandLthdNoticeText,
  resolveAppurtenantLandLthdRate,
  resolveAppurtenantLthdNoticeBasis,
} from "./appurtenant-land-lthd-rate";
import { isMultiHouseLthdExclusionEra } from "./data/lthd-multi-house-exclusion-era";
import { resolveLTHDStartDate } from "./transfer-tax-lthd-start";
import { calcFbLatterLongTermHolding } from "./transfer-tax-lthd-fb-latter";
import { meetsTable2ResidenceRequirement } from "./transfer-tax-exemption";
import { appurtenantCardTable2HoldingMonths } from "./land-only-owner-household";
import { landOnlyAppurtenantHouseYears } from "./land-only-owner-household";
import { resolveTable2SubjectBaseResidenceMonths, resolveTable2SubjectResidenceMonths } from "./one-house/residence-months";
import { resolveRateResidenceMonths } from "./one-house/spouse-carryover-residence";
import { landPartPriorResidenceMonths } from "./transfer-split-land-residence";
import { resolveLandHoldingResidence } from "./transfer-land-holding-residence";
import { landResidenceCountsInRate } from "./transfer-land-holding-residence";
import { evaluateRental97Lthd } from "./transfer-reductions/rental-97-router";
import type { Rental97Result } from "./transfer-reductions/types";
import type { TransferTaxInput, SplitGainResult } from "./types/transfer.types";
import type { SplitPartResult } from "./types/transfer-split-gain.types";
import type { UsageConversionDetail } from "./types/transfer-result.types";
import type { FbLthdSliceDetail } from "./types/fb-lthd.types";
import { applyRental97Lthd } from "./transfer-tax-lthd-rental97";
import { applyRental97ToSplit } from "./transfer-tax-lthd-rental97-split";
import { splitLthdEchoWithRental97 } from "./transfer-tax-lthd-rental97-split";
import { applyExcessLandPartLthd } from "./transfer-tax-lthd-nbl-part";
import { lthdAfterSameRateParts, lthdOfSamePieceParts } from "./lthd-same-piece";
import { appurtenantCardResidenceMonths, mixedPartCardLandResidence } from "./lthd-card-residence";

export interface LongTermHoldingResult {
  deduction: number;
  rate: number;
  holdingPeriod: { years: number; months: number };
  /** §97의3·§97의4 평가 결과 echo (Phase 2 — 2026-06-11). 평가 항목이 없으면 undefined. */
  rental97LthdDetail?: Rental97Result;
  /** 배제 사유 echo — 배제 경로(L-0·L-0a·L-1)에서만. 미배제(공제율 미달 포함)는 undefined. */
  exclusionReason?: LthdExclusionReason;
  /** §95⑤·⑥ 용도변경 혼합 공제 적용 내역 echo (L-2 분기에서만). 미적용은 undefined. */
  usageConversionDetail?: UsageConversionDetail;
  /**
   * §95④ 후단(가업상속) 공제율 분해 문구 echo — L-5 분기에서만. 결과 step 산식 표시 전용.
   * 세액에 영향 없음(공제액은 `deduction`이 정본).
   */
  fbLthdFormula?: string;
  /** §95④ 후단 부분별 장특 echo(L-5 슬라이스 분기에서만 — 표시 전용). `fbLthdFormula`와 같이 실린다. */
  fbLthdDetail?: FbLthdSliceDetail;
  /**
   * 부수토지 L-1b에서 **표1 축이 이긴** 경우(기본통칙 95-0…1의 max). **표시 전용** —
   * 세액에 영향 없다(`deduction`이 정본).
   *
   * step 산식은 `isOneHousehold && householdHousingCount === 1 && 거주 2년↑`이면 표2 형식
   * (「보유 N년×4% + 거주 M년×4%」)으로 나가는데, 표1이 이긴 경우 그 분해가 실제 공제율과
   * 맞지 않아 **자기모순으로 출력된다**(실측: 「보유 20년×4%=40% + 거주 3년×4%=12% = 30%」).
   * 이 플래그가 켜지면 표시 계층이 표1 형식으로 내려간다.
   */
  appurtenantTable1Applied?: boolean;
  /**
   * 겸용주택 파트 카드(주택 부수토지)에 기본통칙 95-0…1을 적용해 공제율이 토지 자신의 보유연수 값과 **달라진** 경우의
   * 고지 입력(표시 전용 — `appurtenantLandLthdNoticeText`에 그대로 넘긴다). 세액은 `deduction`이 정본.
   */
  appurtenantLthdNotice?: Parameters<typeof appurtenantLandLthdNoticeText>[0];
  /**
   * 함께 양도 부수토지 카드(L-1b)를 주택보다 **나중에** 취득했는데 거주를 개월 수로 직접 입력해 카드 보유 개월로 상한했고, 그 상한이 공제율을 **실제로 바꾼** 경우의 사실(표시 전용 — 고지 게이트).
   * 분리취득 토지 파트의 `holdingResidenceCap`과 같은 모양·같은 고지다(`transfer-land-holding-residence-notice.ts`).
   */
  landHoldingResidenceCap?: { directMonths: number; cappedMonths: number; landHoldingMonths: number };
}

/**
 * 공제율 → 공제액 (D10-06).
 *
 * `applyRate`(= `Math.floor(amount × rate)`)에 **double로 합산한 공제율**을 넘기면
 * 합이 의도값보다 1 ulp 작아지는 조합에서 **1원 과소**공제가 난다(납세자 불리).
 *
 * 실측 하향 드리프트 조합:
 * - 표1 × §97의4 추가율 — 6년+2% · **9년+2%** · 12년+4% · 12년+10% · 15년+↑+4%
 * - 표2 일반 경로 — 보유 9년+거주 1년 · 보유 8년+거주 9년 · 보유 9년+거주 8년
 *   (`calcLongTermRate`가 보유분·거주분을 double로 더한다. **표2가 §97의4보다 훨씬 흔하다**.)
 *
 * 단방향이다 — 상향 드리프트(0.20+0.10 = 0.30000000000000004)는 곱한 결과가 정수의 위쪽으로만
 * 밀려 `Math.floor`가 변하지 않는다(리뷰 전수 스캔 1,600만 케이스에서 과다공제 0건).
 *
 * ⇒ 국소 패치가 아니라 이 파일의 「공제율 → 공제액」 적용 지점 **공통**으로 정수 분수연산을 쓴다.
 *   `applyFairMarketRatio`는 같은 이유(공정시장가액비율 0.70의 double 표현)로 이미 존재하는
 *   정본 헬퍼다 — `Math.round`는 **비율 상수를 정수 분자로** 바꾸는 데만 쓰므로
 *   「세법은 floor」 원칙 위반이 아니다.
 */
const applyLthdRate = applyFairMarketRatio;

export function calcLongTermHoldingDeduction(
  taxableGain: number,
  input: TransferTaxInput,
  isSurcharge: boolean,
  isSuspended: boolean,
  splitDetail?: SplitGainResult,
  /**
   * 「소득세법 시행령」 §159의4 — 표2 대상 「1주택」에는 **§155 각 항에 따라 1세대1주택으로 보는
   * 주택**이 포함된다. 그 의제 성립 판정은 `checkExemption`이 유일하게 내리므로 그 결과를
   * **단일 술어**로 받는다(주택 수를 깎아 흉내내면 `checkExemption`의 의제 분기 자체가 도달 불가가 된다).
   * 표2 게이트에만 쓰고 12억 안분 축(`isProratedSplit`)·§95⑤ 진입조건은 건드리지 않는다.
   */
  deemedOneHouseBy155?: boolean,
): LongTermHoldingResult {
  // L-0: 미등기 — 배제
  if (input.isUnregistered) {
    return { deduction: 0, rate: 0, holdingPeriod: { years: 0, months: 0 }, exclusionReason: "unregistered" };
  }

  // L-0a: 분양권·승계입주권 — 배제
  if (input.propertyType === "presale_right") {
    return { deduction: 0, rate: 0, holdingPeriod: { years: 0, months: 0 }, exclusionReason: "presale_right" };
  }
  if (input.propertyType === "right_to_move_in" && input.isSuccessorRightToMoveIn === true) {
    return { deduction: 0, rate: 0, holdingPeriod: { years: 0, months: 0 }, exclusionReason: "successor_right_to_move_in" };
  }

  /**
   * L-0b: 비사업용 토지 — **2016.1.1. 전 양도분은 구 §95② 괄호로 배제**.
   *
   * 「소득세법」 §95②의 괄호는 시기마다 달랐고 비사업용 토지는 2016.1.1.에 빠졌다
   * (KoreanLaw 시행일별 본문 실측 — 근거·구간표는 `data/lthd-non-business-land-era.ts`).
   *   · 2007.1.1~2011.12.31 「§104①4~10호 세율 적용 자산 및 §104⑥ 적용 자산」 → 비사토(§104①8호) 배제
   *   · 2012.1.1~2015.12.31 「미등기양도자산 **및 §104의3에 따른 비사업용 토지**」 → 직접 명시 배제
   *   · 2016.1.1~ 괄호에서 삭제 → 표1 공제 적용(현행)
   *
   * 종전에는 배제 분기가 미등기·분양권·승계입주권·다주택 넷뿐이고 **비사업용 축이 없어**,
   * 양도일이 2015.12.31. 이전이어도 표1 공제가 그대로 붙었다(과소과세 — 실측 44,000,000원).
   * 엔진은 과거 양도일을 설계상 지원한다(`transfer-rate-seed-historical.ts`가 1990-01-01 행부터,
   * route가 양도일로 세율 행을 고른다) — 경정청구·기한후신고 목적의 과거분 계산에서 실제로 터진다.
   *
   * ⚠️ L-1(다주택)보다 **앞**에 둔다 — 토지는 다주택 중과 술어(`SURCHARGE_SUBJECT_PROPERTY_TYPES`)
   *    대상이 아니라 L-1에 걸리지 않으므로 순서가 결과를 바꾸지는 않지만, 두 배제가 같은 §95② 괄호
   *    축이라는 것을 코드 순서로 드러낸다.
   */
  // 2028.1.1. 이후의 토지·건물 분리 자산은 여기서 통째로 빼지 않는다 — 배제는 토지 파트뿐이다(건물은 비사업용 토지가 아니다 · 아래 split 분기).
  if (input.isNonBusinessLand && isNblLthdExclusionEra(input.transferDate) && !(splitDetail && isNbl2028Era(input.transferDate))) {
    return {
      deduction: 0,
      rate: 0,
      holdingPeriod: { years: 0, months: 0 },
      exclusionReason: nblLthdExclusionReasonOf(input.transferDate),
    };
  }

  // L-1: 중과세 적용 중(유예 해제)이면 배제 — **§95② 괄호가 다주택을 담던 시기에만**(E-14n).
  //   2012.1.1.~2018.3.31. 괄호는 「미등기양도자산」(2012~2015는 비사업용 토지 포함)뿐이었다.
  //   §104⑦ 자산을 넣은 개정은 법률 제15225호 부칙 제1조1호로 2018.4.1. 시행(제2조② 그 뒤 양도분부터).
  //   구간 상수는 `data/lthd-multi-house-exclusion-era.ts` — 재개발 Step A.8과 같은 leaf를 쓴다.
  if (isSurcharge && !isSuspended && isMultiHouseLthdExclusionEra(input.transferDate)) {
    // SR1225-27(Q-13 (a)) — 배제는 §104⑦ 자산(주택과 배율 이내 부수토지)만이다. 배율 초과분은 비사업용 토지(§104의3①5호 · §104①8호 세율)라
    //   표1 공제를 적용한다(두 카드로 나눈 계산과 같은 값). 배제 사유는 주택분 것으로 유지하고 고지는 `transfer-tax-lthd-982-step.ts`가 낸다.
    const excessDeduction = applyExcessLandPartLthd(splitDetail, input.transferDate);
    return { deduction: excessDeduction, rate: 0, holdingPeriod: { years: 0, months: 0 }, exclusionReason: "multi_house_surcharge" };
  }

  // L-1b: 부수토지 일체과세 (landNature === "appurtenant_to_housing")
  // — 세율(§104①2호 괄호·영 §167의5)은 주택과 일체로 판정하나, **장기보유특별공제의 보유기간은
  //   토지 자신의 것**이다 (아래 참조).
  if (
    input.propertyType === "land" &&
    input.landNature === "appurtenant_to_housing" &&
    input.primaryContextForCompanionRate
  ) {
    const ctx = input.primaryContextForCompanionRate;
    // 「주택부수토지로서」의 보유 — `max(카드 취득일, 짝 주택 취득일, 합가일)`부터(`appurtenantCardTable2HoldingMonths`). 카드가 짝 주택보다 늦게 취득됐으면 카드 취득일부터다.
    const primaryHoldingMonths = appurtenantCardTable2HoldingMonths(input.appurtenantHouseVerdict, input.transferDate, ctx.holdingMonths, input.acquisitionDate);
    const primaryHoldingYears = Math.floor(primaryHoldingMonths / 12);
    /**
     * 2026-08-13 정정 (F11 — **세액 변경**): 표1 공제율과 3년 진입요건이 primary **주택**의
     * 보유개월을 보고 있었다. 「소득세법」 §95④ 본문은 「제2항에서 규정하는 자산의 보유기간은
     * **그 자산의 취득일부터 양도일까지**로 한다」이고, 같은 항 **단서의 예외는 §97의2①(이월과세)와
     * 가업상속공제 적용비율분 둘로 한정 열거**돼 부수토지 예외가 없다. §95②의 진입요건
     * 「보유기간이 3년 이상인 것」도 이 정의를 따른다.
     *
     * 일체과세 근거인 §104①2호 괄호는 「주택(이에 딸린 토지…를 포함한다. **이하 이 항에서 같다**)」라
     * 정의확장을 **제104조 제1항 내부로 한정**한다 — §95(장특) 보유기간 축으로 전이되지 않는다.
     * 세율 축 근거를 장특에 원용한 것이 오류의 원인이었다.
     *
     * 실측: 토지 2021-06-01 취득(양도 2024-06-01 기준 2년 11개월) · 주 주택 14년 · 양도 5억/취득 1억
     *   → 종전 표1 28%(112,000,000 공제)·총세액 97,405,000
     *   → 토지 축 0%·총세액 146,366,000 (48,961,000 과소과세였다).
     *
     * ✅ **2026-09-02 — 표2 축도 해소했다(F11 잔여).** 종전에는 「예규가 표2 **단일축** 시기(~2018)
     *    것이라 현행 2축 표2(보유분+거주분)에 max를 어떻게 대입할지 미확정」으로 미뤄 뒀는데,
     *    **현행 기본통칙이 그 둘을 동시에 무너뜨린다**:
     *
     *    > 「소득세법 기본통칙 **95-0…1** 【주택부수토지가 주택보다 보유기간이 긴 경우】
     *    >  (조문번호 이동 **2024.03.15.**)
     *    >  「소득세법」제95조제2항을 적용할 때 1세대1주택에 딸린 토지를 양도하는 경우로서
     *    >  주택보다 보유기간이 오래된 주택 부수토지에 대한 장기보유특별공제는 **그 토지의
     *    >  전체보유기간**에 따른 같은 항 **표1의 공제율**과 **주택 부수토지로서의 보유기간**에
     *    >  따른 같은 항 **표2의 공제율** 중 **큰 공제율**을 적용한다.」
     *
     *    ⓐ 통칙은 **2024.03.15 현행**이다 — 2축 표2 시행(2020) **이후에도 살아 있다**.
     *    ⓑ 「표2의 **공제율**」을 통째로 지목하므로 **보유분/거주분 분해가 필요 없다** —
     *       미확정이라던 「대입 방법」이 문언으로 정해진다.
     *    (같은 취지 예규: 기획재정부 재산세제과-1183, 2010.12.10.)
     *
     *    종전의 either/or는 §95② **단서**(1세대1주택 혜택 규정) 때문에 본문 표1보다 **못 받는**
     *    결과를 냈다 — 실측: 토지 2014-06-01 취득(양도 2024-06-01 기준 **9년 11개월**) · 주택
     *    2년 6개월 · 거주 2년 → 표2가 3년 게이트에 걸려 **0%**인데 표1은 토지 축으로 **18%**다.
     *    즉 1세대1주택이라는 이유로 공제를 통째로 잃었다(총세액 328,911,000 → 262,383,000).
     *
     * ⚠️ **max를 「토지가 더 긴 경우」로 게이트하지 않는다.** 표2 보유분은 4%/년, 표1은 2%/년이라
     *    `landYears <= houseYears`면 표2 보유분만으로도 표1 이상이 되어 max가 **구조적 no-op**이다
     *    ⇒ 무조건 max = 통칙 게이트와 **동치**이고 축이 하나 줄어든다.
     */
    const landHolding = calculateHoldingPeriod(input.acquisitionDate, input.transferDate);
    // 부수토지는 1세대1주택 여부·거주기간을 주택과 공유. 표2 대상 판정은 본 게이트(:아래 L-3)와
    // **같은 술어**(`lthd-table2-subject.ts`)여야 한다 — 한쪽만 §159의4 의제를 반영하면 부수토지 경로가 어긋난다.
    // 짝 주택의 의제·주택 수 제외는 합산 엔진이 `appurtenantHouseVerdict`로 넘겨 `checkExemption`(F-13)이
    // `deemedOneHouseBy155`로 싣는다(S08-5).
    const isOneHouseSingleForCompanion = resolveLthdTable2OneHouseAxis(input, deemedOneHouseBy155);
    const carriedMonths = input.carryoverRateResidence?.land ?? 0; // 배우자 이월과세를 적용한 토지 — 증여 전 거주(그 배우자의 토지 보유기간으로 상한, 0523)
    const residenceYears = Math.floor(resolveRateResidenceMonths(input) / 12); // 실거주(거주분 공제율) — 위 개월 포함
    const table2ResidenceYears = Math.floor(resolveTable2SubjectResidenceMonths(input) / 12); // 통산(대상 판정 — 상속·증여 전 동일세대 거주)
    // 자산 축 — 배율 이내로 확인된 부수토지 카드만 표2 대상이다(판정 불가 카드는 표1 — S08-6).
    const useTable2ForCompanion =
      isOneHouseSingleForCompanion &&
      isLthdTable2SubjectAsset(input) &&
      meetsTable2ResidenceRequirement(input, table2ResidenceYears);
    // 통칙 95-0…1 — 표1(토지 전체 보유기간)과 표2(주택 부수토지로서의 보유기간 = primary 주택의 보유연수)의 **큰 공제율**.
    // 산식은 split 분기·§155⑳ 경로와 같은 leaf(`appurtenant-land-lthd-rate.ts`)다 — 3년 진입요건은 `calcLongTermRate` 정본에 내장.
    // 카드를 주택보다 나중에 취득했으면 표2 거주분의 거주는 **카드(토지) 보유기간 중 거주**다 — 분리취득 토지 파트와 같은 규칙(`transfer-land-holding-residence.ts` · 직접 입력은 보유 개월로 상한).
    //   카드가 주택보다 먼저 취득됐으면 거주 ≤ 주택 보유 < 카드 보유라 상한은 걸리지 않는다(값 불변).
    const cardHoldingMonths = landHolding.years * 12 + landHolding.months;
    //   구간 입력이면 ④가 주 자산 거주 구간과 카드 보유기간의 겹침 개월을 싣는다(`landHoldingResidenceMonths` — 역방향 G1은 API가 첫 자산 토지에도 싣는다) — 그 값을 쓰고 상한 고지는 내지 않는다.
    const cardResidenceMonths = appurtenantCardResidenceMonths(input, cardHoldingMonths);
    const cardResidenceYears = Math.floor((cardResidenceMonths + carriedMonths) / 12);
    const companionAt = (resYears: number) =>
      resolveAppurtenantLandLthdRate({
        landHoldingYears: landHolding.years,
        houseHoldingYears: primaryHoldingYears,
        residenceYears: resYears,
        useTable2: useTable2ForCompanion,
        transferDate: input.transferDate,
      });
    const companion = companionAt(cardResidenceYears);
    const landHoldingResidenceCap =
      input.landHoldingResidenceMonths === undefined && cardResidenceMonths < input.residencePeriodMonths && companion.rate !== companionAt(residenceYears).rate
        ? { directMonths: input.residencePeriodMonths, cappedMonths: cardResidenceMonths, landHoldingMonths: cardHoldingMonths }
        : undefined;
    const useTable1Axis = companion.table1Applied;
    const companionRate = companion.rate;
    const deduction = companionRate > 0 ? applyLthdRate(taxableGain, companionRate) : 0;
    // 표시용 보유기간은 **공제율을 만든 축**과 맞춘다 — 어긋나면 산식이 자기모순으로 출력된다
    // (실측 종전: "보유 2년×2% = 28% | 보유기간 2년 11개월").
    // 동률이면 표1(토지 축)로 표시한다 — 그쪽이 「그 자산의 보유기간」(§95④)이라 오해가 적다.
    const displayHolding = useTable1Axis
      ? { years: landHolding.years, months: landHolding.months }
      : { years: primaryHoldingYears, months: primaryHoldingMonths % 12 };
    return {
      deduction,
      rate: companionRate,
      holdingPeriod: displayHolding,
      // 표2 대상인데 표1이 이긴 경우에만 표시 축을 뒤집는다(표2 미대상은 원래 표1 형식이다).
      ...(useTable2ForCompanion && useTable1Axis ? { appurtenantTable1Applied: true } : {}),
      ...(landHoldingResidenceCap ? { landHoldingResidenceCap } : {}),
    };
  }

  /**
   * ⚠️ **두 축이 같은 이름을 쓰지 않도록 나눈다** (2026-08-13 F10).
   *   · `isOneHouseSingle`        — 실제 보유 주택 수 축. §95⑤ 진입조건·12억 초과분 안분에 쓴다.
   *   · `isOneHouseForTable2`     — 「소득세법 시행령」 §159의4 표2 **대상** 축. §155 의제를 포함한다.
   * §159의4는 표2 대상을 「1주택(제155조 … 및 그 밖의 규정에 따라 1세대 1주택으로 보는 주택을
   * 포함한다)을 보유하고 보유기간 중 거주기간이 2년 이상인 것」으로 정의하므로, 실제 주택 수만
   * 보면 §155①④⑤⑦⑧ 의제 주택이 표1(최대 30%)로 떨어진다
   * (실측: 12억 초과 고가주택에서 표1 16% vs 표2 64% — 총세액 23,633,500 vs 5,838,642).
   */
  const isOneHouseSingle =
    input.isOneHousehold && input.householdHousingCount === 1;
  const isOneHouseForTable2 = resolveLthdTable2OneHouseAxis(input, deemedOneHouseBy155);
  const residenceYears = Math.floor(resolveRateResidenceMonths(input) / 12); // 실거주(표2 거주분 공제율) — 배우자 이월과세를 적용하면 증여 전 거주 포함(0523)
  // §154⑧3호·결정 #38-9: 표2 "대상 판정"은 동일세대 상속 통산 거주 + 증여 전 동일세대 거주 (공제율은 실거주 residenceYears 유지 — 사전-2025-법규재산-0506).
  // 4289: 건물 증여 전 동일세대 거주 개월이 있으면 표2 대상 판정에만 더한다(비과세 거주요건과 다른 소비처는 `resolveExemptionRequirementResidenceMonths` 그대로).
  const table2ResidenceYears = Math.floor(resolveTable2SubjectResidenceMonths(input) / 12);

  // L-2: 「소득세법」 §95⑤·⑥ — 비주택으로 보유하다 주택으로 용도변경한 뒤 양도하는 경우.
  //   보유분 = 비주택 기간 표1 + 주택 기간 표2 (합계 40% 한도 — 같은 항 1호 단서)
  //   거주분 = 표2 거주분 (주택으로 보유한 기간 중의 거주기간 — 같은 항 2호)
  // 게이트는 §95⑤ 본문("제89조 제1항 제3호 각 목의 어느 하나에 해당하는 자산")이 여는
  // 표2 대상 요건과 같다 — 시행령 §159의4가 §95⑤을 명시 포함한다.
  // 배제 경로(L-0 미등기·L-0a 분양권·L-1 중과·L-1b 부수토지·L-1c 임대특례)는 위에서 이미 return했다.
  // ⚠️ 여기는 **실제 1주택 축(`isOneHouseSingle`)을 유지**한다 — §159의4가 §95⑤을 포함하므로
  //    §155 의제까지 넓히는 것이 법령상으로는 정합하나, 그 확대는 용도변경 혼합공제 진입조건을
  //    함께 넓히는 별개 변경이라 이번 범위(표2 대상 축)에 넣지 않았다. 넓혀도 dead-end는 아니다
  //    — 진입하지 못하면 아래 L-3이 §159의4 축(`useTable2`)으로 표2를 적용한다.
  if (
    input.nonHousingToHousingConversion &&
    !input.mixedPartUsageConversion && // SR1225-136 — 겸용 파트 카드는 취득일부터(단건 겸용과 같다)
    input.transferDate >= LTHD_CONVERSION_95_5_CUTOFF &&
    isOneHouseSingle &&
    meetsTable2ResidenceRequirement(input, table2ResidenceYears) &&
    !splitDetail // 토지·건물 분리취득과는 병용하지 않는다 (validation과 이중 방어)
  ) {
    const conv = input.nonHousingToHousingConversion;
    const info = calcUsagePeriodInfo(
      input.acquisitionDate,
      conv.residentialUseStartDate,
      input.transferDate,
    );
    // 폼 경로는 validation이 막지만 엔진 단독 호출(단위 테스트·자산별 직접 호출)은 거치지 않는다.
    // 기간 분해가 불가능한 날짜는 조용히 무시하지 않고 드러낸다.
    if (!info) {
      throw new TaxCalculationError(
        TaxErrorCode.INVALID_DATE,
        `주거용 사용 개시일은 취득일 이후·양도일 이전이어야 합니다 (${TRANSFER.CONVERSION_HOUSING_PERIOD_START}).`,
        {
          acquisitionDate: input.acquisitionDate,
          residentialUseStartDate: conv.residentialUseStartDate,
          transferDate: input.transferDate,
        },
      );
    }

    const { table1Pct, table2HoldingPct, holdingPct, capped } = calcConversionHoldingPct(
      info.t1HoldingYears,
      info.t2HoldingYears,
      input.transferDate,
    );

    // 거주분 — 표2 거주 8% 칸의 "(보유기간 3년 이상에 한정함)"은 **총 보유기간** 기준이다(V-4 확정).
    //   ① §95④ — "제2항에서 규정하는 자산의 보유기간은 취득일부터 양도일까지". 표2는 제2항의 표다.
    //   ② §95⑥ — 재정의 대상은 「주택으로 보유한 기간」이라는 별개 개념어이고 "보유기간"은 건드리지 않았다.
    //   ③ §95⑤ 첫머리는 "제2항 **단서**에도 불구하고" — 본문의 "보유기간 3년 이상" 대상 요건은 살아 있다.
    //   ④ §95⑤2호가 특정한 것은 거주기간 열에 **대입할 값**뿐이고 단서의 요건은 언급이 없다.
    // 반대해석(주택 보유기간 기준)은 ⑤1호가 표2 보유기간 열에 주택 기간을 대입하는 점을 근거로 하나,
    // 명문 없이 공제를 8%p 줄이는 방향이라 채택하지 않는다. 예규·심판례는 2026-08-05 현재 0건.
    const totalHolding = calculateHoldingPeriod(input.acquisitionDate, input.transferDate);
    const residencePct = totalHolding.years < 3 ? 0 : table2ResidencePct(residenceYears, LTHD_TABLE2_SPLIT_TRANSFER_START);

    const totalPct = holdingPct + residencePct;
    return {
      // 정수 % + 분수 연산 — 표1(2% 배수) + 표2(4% 배수) 합이 소수로는 부정확해진다
      // (0.22 + 0.12 = 0.33999999999999997 → 종전 `applyRate`는 1원 과소). conversion-holding-pct.ts 참조.
      deduction: applyRateFraction(taxableGain, totalPct, 100),
      rate: totalPct / 100, // 표시용
      holdingPeriod: { years: totalHolding.years, months: totalHolding.months },
      usageConversionDetail: {
        residentialUseStartDate: format(conv.residentialUseStartDate, "yyyy-MM-dd"),
        nonHousingYears: info.t1HoldingYears,
        housingYears: info.t2HoldingYears,
        table1Pct,
        table2HoldingPct,
        residencePct,
        holdingRateCapped: capped,
        residenceMonthsTrimmed: conv.residenceMonthsTrimmed,
      },
    };
  }

  // 공제율 산식 (L-3/L-4 통합 헬퍼) — `calcLongTermRate` 정본 위임.
  //   L-3: 1세대1주택 표2(§95② 별표) — 보유분·거주분 각 40% 캡 후 합산.
  //        대상 판정은 통산(table2ResidenceYears), 공제율 거주분은 실거주(residenceYears).
  //   L-4: 일반 표1 — 보유 × 2%, 30% 캡.
  //   3년 가드는 정본에 내장돼 있다.
  // §159의4는 「1주택(의제 포함)을 보유하**고** 거주 2년 이상」이라는 **연언(AND)**이다 —
  // 의제만으로 표2가 열리지 않으며 거주 2년 요건은 그대로 유지된다.
  // §155의3 상생임대주택은 §159의4의 거주기간 제한을 받지 않는다(같은 조가 명시 열거).
  // 자산 축: 순수 토지·건물·상가·배율 초과 카드는 1세대1주택 세대여도 표1이다(S08-6 — §95② 단서 「1세대 1주택(이에 딸린 토지 포함)에 해당하는 자산」).
  const useTable2 =
    isOneHouseForTable2 &&
    isLthdTable2SubjectAsset(input) &&
    meetsTable2ResidenceRequirement(input, table2ResidenceYears);
  // 2028.1.1. 이후 표를 가르는 자산종류 — 주택(§95②) ↔ 주택이 아닌 토지·건물(§95③). Q-8(건물이 타인 소유인 토지)은 leaf 안에 있다.
  const assetClass = resolveLthdAssetClass(input);
  // 양도일을 넘겨 표2 연혁(OH-31 — 2009~2020 연 8% 단일축)을 가른다.
  const rateForYears = (years: number): number =>
    calcLongTermRate(years, residenceYears, useTable2, false, input.transferDate, assetClass);
  // 4289 개월이 결과를 실제로 바꿨는지(고지·신고서 칸 게이트) — 대상 판정은 그 개월을 뺀 값으로도 열리는가.
  const useTable2WithoutLandMonths =
    isOneHouseForTable2 &&
    isLthdTable2SubjectAsset(input) &&
    meetsTable2ResidenceRequirement(input, Math.floor(resolveTable2SubjectBaseResidenceMonths(input) / 12));

  // 토지/건물 분리 케이스 — 각각 보유연수 적용 후 합산
  if (splitDetail) {
    const selfOwns = splitDetail.selfOwns ?? "both";
    const ownsLand = selfOwns !== "building_only";
    const ownsBuilding = selfOwns !== "land_only";
    // 토지 파트만: 거주분 공제율의 거주 연수 = 본인 거주 + 건물 증여 전 같은 세대 거주(서면-2025-법규재산-4289). 건물 파트는 `rateForYears` 그대로다.
    //   · 토지가 건물보다 나중 취득이면 본인 거주는 **토지 보유기간 중 거주**다(`transfer-land-holding-residence.ts` — 구간 입력은 ④가 겹침을 싣고 직접 입력은 보유 개월로 상한).
    //     4289는 토지가 먼저 취득된 경우의 입력이라 둘은 겹치지 않는다(상한 leaf가 막는다).
    //   게이트·상한은 `calcSplitGain` 진입 leaf가 막았다 — 입력이 없거나 토글이 꺼져 있으면 0이라 종전 값과 같다.
    const landHoldingRes = resolveLandHoldingResidence(input, selfOwns);
    //   배우자 이월과세를 적용한 토지는 증여 전 거주(그 배우자의 토지 보유기간으로 상한)를 더한다 — 0523.
    const landCarriedMonths = input.carryoverRateResidence?.land ?? 0;
    const landResidenceYears = Math.floor((landHoldingRes.months + landPartPriorResidenceMonths(input) + landCarriedMonths) / 12);

    // 파트별 과세 양도차익 — **STEP 3(`resolveTaxableGain`)이 확정한 값**을 그대로 쓴다(OH-04).
    //   12억 안분 여부·분모는 비과세 판정(`isPartialExempt` — §155 의제 포함)과 STEP 3 분모
    //   (부담부증여 > 공유지분 물건 전체 > 양도가액)가 정본이다. 안분하지 않은 경우(비과세 미충족·
    //   기준 이하 과세 등)에는 STEP 3이 값을 쓰지 않으므로 파트 양도차익 전액이 과세 대상이다.
    //   🔴 종전에는 여기서 「실제 1주택 && 파트 가액 > 기준」으로 **다시** 안분해 의제 1주택·공유지분·
    //   요건 미충족 세대의 공제액이 과세표준과 다른 기준으로 산정됐다.
    const landTaxableGain = ownsLand
      ? (splitDetail.land.taxableGainAfterProration ?? splitDetail.land.gain)
      : 0;
    const buildingTaxableGain = ownsBuilding
      ? (splitDetail.building.taxableGainAfterProration ?? splitDetail.building.gain)
      : 0;

    // 토지 파트 — 기본통칙 95-0…1: 1세대1주택(표2 대상) 부수토지가 **주택(건물)보다 보유기간이 오래된** 경우의 장특은
    //   표1(토지 전체 보유기간)과 표2(주택 부수토지로서의 보유기간 = 건물 보유연수) 중 **큰 공제율**이다.
    //   종전에는 토지 파트에 표2를 **토지 자신의 보유연수**로 적용해(건물 9년·토지 20년이면 표2 40% + 거주분) 통칙의
    //   「표2 = 주택 부수토지로서의 보유기간」을 건너뛰었다. 게이트: 두 파트를 모두 본인이 소유하고 표2 대상이며 토지가 더 오래된 경우만 —
    //   토지가 주택과 같거나 더 짧으면 종전 값(자신의 보유연수)을 그대로 쓴다.
    //   산식은 L-1b(컴패니언 부수토지 카드)·§155⑳ 경로와 같은 leaf(`appurtenant-land-lthd-rate.ts`)다.
    // 표2 후보 연수 — 주택(건물) 보유연수. 토지만 본인이 합가일을 넣었으면 합가일이 더 늦을 때 합가일부터의 연수다(「주택 부수토지로서의 보유기간」).
    const houseYearsForLand = landOnlyAppurtenantHouseYears(input, splitDetail.building.holdingYears);
    // 토지 파트 공제율 — 거주 연수만 인자로 받는다(4289 개월을 뺀 반사실 비교에 같은 산식을 쓰기 위해).
    const resolveLandRate = (resYears: number): { rate: number; appurtenantHoldingRate?: number; appurtenantLthd?: SplitPartResult["appurtenantLthd"] } => {
      const ownYearsRate = ownsLand
        ? calcLongTermRate(splitDetail.land.holdingYears, resYears, useTable2, false, input.transferDate, assetClass)
        : 0;
      if (
        !(ownsLand &&
        (ownsBuilding || selfOwns === "land_only") &&
        useTable2 &&
        splitDetail.land.holdingYears > houseYearsForLand)
      ) {
        return { rate: ownYearsRate };
      }
      const appurtenant = resolveAppurtenantLandLthdRate({
        landHoldingYears: splitDetail.land.holdingYears,
        houseHoldingYears: houseYearsForLand,
        residenceYears: resYears,
        useTable2,
        transferDate: input.transferDate,
      });
      return {
        rate: appurtenant.rate,
        appurtenantHoldingRate: appurtenant.holdingRate,
        appurtenantLthd: {
          houseHoldingYears: houseYearsForLand,
          table1Rate: appurtenant.table1Rate,
          table2Rate: appurtenant.table2Rate,
          table1Applied: appurtenant.table1Applied,
          changedFromOwnYears: appurtenant.rate !== ownYearsRate,
          basis: resolveAppurtenantLthdNoticeBasis(input.transferDate),
        },
      };
    };
    // 2028.1.1. 이후 비사업용 토지 분리 자산 — 토지 파트의 비사업용 몫은 공제 0(§95④3호). 배율 초과분을 따로 뗀 자산의 남은 토지는 비사업용이 아니다.
    const landNblExcluded = input.isNonBusinessLand === true && isNbl2028Era(input.transferDate) && !splitDetail.nonBusinessLandPart;
    const landNblPartial = landNblExcluded && hasPartialNonBusinessLand(input);
    const landResolved = resolveLandRate(landResidenceYears);
    const landRate = landNblExcluded && !landNblPartial ? 0 : landResolved.rate;
    const landDeductibleGain = landNblPartial && landTaxableGain > 0
      ? landTaxableGain - partialNblIncome(landTaxableGain, input.nonBusinessLandAreaRatio!, input.nonBusinessLandPartShare)
      : landTaxableGain;
    const landAppurtenantLthd = landResolved.appurtenantLthd;
    const buildingRate = ownsBuilding ? rateForYears(splitDetail.building.holdingYears) : 0;
    // F-1 (2026-10-07): D10-06이 이 분기를 빠뜨렸다 — `landRate`는 표2에서 보유분+거주분을 double로 더한
    //   값이라(0.6799999999999999) applyRate면 파트 공제액이 1원 과소가 된다(실측 652,799,999 ↔ 652,800,000).
    // 토지·건물 공제율이 같으면 합계 × 율 — 절사 잔액은 건물이 받는다(`lthd-same-piece.ts`). 소유하지 않는 파트는 0이라 영향이 없다.
    // 배율 초과 부수토지 파트(아래 `nb`)는 묶지 않는다 — §104①8호로 따로 과세되는 몫이라 토지·건물 잔액을 옮기지 않는다.
    const [landGeneralDed, buildingGeneralDed] = lthdOfSamePieceParts([
      { taxableGain: ownsLand ? landDeductibleGain : 0, rate: landRate },
      { taxableGain: ownsBuilding ? buildingTaxableGain : 0, rate: buildingRate },
    ]);

    // L-2' 임대 특례(§97의3·§97의4) — 파트별 일반 공제율 위에 적용한다. 종전에는 이 분기가 아래 L-2'보다 먼저 return해 특례가 조용히 빠졌다.
    const rental97 = applyRental97ToSplit({
      input,
      selfOwns,
      land: { taxableGain: landTaxableGain, rate: landRate },
      building: { taxableGain: buildingTaxableGain, rate: buildingRate },
      generalDeduction: landGeneralDed + buildingGeneralDed,
      useTable2,
    });
    const landDed = rental97.applied?.land.deduction ?? landGeneralDed;
    const buildingDed = rental97.applied?.building.deduction ?? buildingGeneralDed;
    for (const key of ["land", "building"] as const) {
      const echo = rental97.applied?.[key].rental97;
      if (echo) splitDetail[key].rental97Lthd = echo;
      else delete splitDetail[key].rental97Lthd;
    }

    // SplitPartResult 에 공제율·공제액 채우기 (참조 수정)
    // 과세 양도차익도 함께 역기입 — 소비자(파트별 세율 §104⑤)가 `gain`(안분 전)과
    // `longTermDeduction`(안분 후) 축을 섞지 않도록 한다.
    splitDetail.land.taxableGainAfterProration = landTaxableGain;
    splitDetail.building.taxableGainAfterProration = buildingTaxableGain;
    splitDetail.land.longTermRate = landRate;
    if (landDeductibleGain < landTaxableGain) splitDetail.land.nblExcludedGain = landTaxableGain - landDeductibleGain;
    else delete splitDetail.land.nblExcludedGain;
    splitDetail.land.longTermDeduction = landDed;
    splitDetail.building.longTermRate = buildingRate;
    splitDetail.building.longTermDeduction = buildingDed;
    // 파트별 거주 연수 echo(표시 전용) — 토지는 건물 증여 전 같은 세대 거주를 더한 값(4289), 건물은 자산 단위 실거주 연수다.
    if (ownsLand) splitDetail.land.residenceYears = landResidenceYears;
    // 4289 개월의 실제 효과(고지·신고서 칸 게이트) — 통칙 95-0…1로 표1이 이기거나 표2 대상이 아니면 둘 다 false다.
    if (ownsLand && landPartPriorResidenceMonths(input) > 0) {
      splitDetail.land.priorHouseholdResidenceEffect = {
        rate: landRate !== resolveLandRate(Math.floor(landHoldingRes.months / 12)).rate,
        eligibility: useTable2 && !useTable2WithoutLandMonths,
      };
    }
    // 역방향 — 직접 입력 거주를 토지 보유 개월로 상한했고 그 상한이 토지 공제율을 실제로 바꿨을 때만 echo(고지 게이트). 연수가 같으면 결과가 같아 알리지 않는다.
    if (ownsLand && landHoldingRes.capped && landRate !== resolveLandRate(Math.floor((input.residencePeriodMonths + landCarriedMonths) / 12)).rate) {
      splitDetail.land.holdingResidenceCap = {
        directMonths: input.residencePeriodMonths,
        cappedMonths: landHoldingRes.months,
        landHoldingMonths: landHoldingRes.landHoldingMonths!,
      };
    }
    // 역방향 표시 게이트 — 토지 거주 연수가 거주기간별 공제율에 실제로 쓰였는가(표2 · 거주분 열이 있는 연혁 · 통칙으로 표1이 이긴 부수토지 아님). 걸리지 않으면 echo하지 않는다.
    //   배우자가 토지를 건물보다 나중에 취득해 토지에 더한 증여 전 거주가 건물보다 짧은 경우도 같은 표시다(파트 이월과세는 파트 echo로 알린다).
    if (ownsLand && (landHoldingRes.applies || (!input.landHoldingResidenceSkip && landCarriedMonths < (input.carryoverRateResidence?.building ?? 0)))) {
      splitDetail.land.holdingResidenceRateUsed = landResidenceCountsInRate({
        useTable2,
        transferDate: input.transferDate,
        appurtenantTable1Applied: landAppurtenantLthd?.table1Applied,
      });
    }
    if (ownsBuilding) splitDetail.building.residenceYears = residenceYears;
    // 보유분·거주분 분해 echo(E-1, 표시 전용) — 소유 파트에만. 거주 0으로 부른 공제율이 보유분이다.
    const holdOnlyRate = (years: number, resYears: number): number =>
      calcLongTermHoldingPart(years, resYears, useTable2, false, input.transferDate, assetClass);
    if (ownsLand) {
      // 통칙으로 표1이 이긴 토지 파트는 전부 보유분(거주분 0), 표2가 이긴 파트의 보유분은 **건물 보유연수** 기준이다.
      const landHoldOnlyRate = landRate === 0 && landNblExcluded
        ? 0
        : !landAppurtenantLthd
        ? holdOnlyRate(splitDetail.land.holdingYears, landResidenceYears)
        : landResolved.appurtenantHoldingRate!;
      Object.assign(
        splitDetail.land,
        splitLthdEchoWithRental97({ baseRate: landRate, holdingOnlyRate: landHoldOnlyRate, deduction: landDed, rental97: splitDetail.land.rental97Lthd }),
      );
    }
    if (landAppurtenantLthd) splitDetail.land.appurtenantLthd = landAppurtenantLthd;
    else delete splitDetail.land.appurtenantLthd;
    if (ownsBuilding) {
      Object.assign(
        splitDetail.building,
        splitLthdEchoWithRental97({ baseRate: buildingRate, holdingOnlyRate: holdOnlyRate(splitDetail.building.holdingYears, residenceYears), deduction: buildingDed, rental97: splitDetail.building.rental97Lthd }),
      );
    }

    // 배율 초과 부수토지(비사업용 토지) 파트 — 표1(`applyExcessLandPartLthd` — L-1 중과 배제 분기와 같은 leaf · SR1225-27).
    const nbDed = applyExcessLandPartLthd(splitDetail, input.transferDate);

    const anchorDate = selfOwns === "land_only" && input.landAcquisitionDate
      ? input.landAcquisitionDate
      : input.acquisitionDate;
    const anchorHolding = calculateHoldingPeriod(anchorDate, input.transferDate);
    return {
      deduction: landDed + buildingDed + nbDed,
      rate: 0, // 단일 공제율 없음 (혼합) — splitDetail.land/building.longTermRate 참조
      holdingPeriod: { years: anchorHolding.years, months: anchorHolding.months },
      rental97LthdDetail: rental97.detail,
    };
  }

  // 단일 취득일 — 사례 35: 다주택 용도변경 시 LTHD 기산일 = conversionDate (사전법규재산 2022-684)
  const holding = calculateHoldingPeriod(resolveLTHDStartDate(input), input.transferDate);
  const holdingPeriod = { years: holding.years, months: holding.months };

  /**
   * 겸용주택 파트 카드의 주택 부수토지 — 기본통칙 95-0…1(표1 토지 전체 보유기간 vs 표2 주택 부수토지로서의 보유기간 중 큰 공제율).
   * 카드는 `housing`이라 L-1b(`land` 카드)에 걸리지 않고 분리취득 축도 중화돼 있어, 종전에는 여기서 **토지 자신의 연수로 표2**를 매겼다.
   * 겸용 엔진(`buildHousingPart`)·split 분기와 같은 게이트·leaf다(`appurtenantHouseAcquisitionDate`는 겸용 파트 카드만 싣는다).
   */
  const appurtenantHouseDate = input.appurtenantHouseAcquisitionDate;
  const houseYearsForCard =
    // L-5(가업상속)는 거주분을 `rate − 토지 연수 보유분`으로 역산하므로 통칙 값과 섞지 않는다(겸용 카드에는 그 축이 실리지 않는다 — API 경로 0건).
    appurtenantHouseDate && input.propertyType === "housing" && useTable2 && !input.fbLthdLatter
      ? calculateHoldingPeriod(appurtenantHouseDate, input.transferDate)
      : undefined;
  const cardAppurtenant =
    houseYearsForCard && holding.years > houseYearsForCard.years
      ? resolveAppurtenantLandLthdRate({
          landHoldingYears: holding.years,
          houseHoldingYears: houseYearsForCard.years,
          residenceYears,
          useTable2,
          transferDate: input.transferDate,
        })
      : undefined;
  // 겸용 파트 카드의 주택 부수토지를 주택보다 **나중에** 취득했으면 거주분의 거주는 토지 보유기간 중 거주다 — 겸용 엔진(`buildHousingPart`)과 같은 leaf.
  //   카드 취득일 = 토지 취득일, `appurtenantHouseAcquisitionDate` = 건물 취득일. 구간 입력이면 겸용 엔진이 받은 연수를 개월로 실어 온다(`landHoldingResidenceMonths`).
  const cardLandRes = mixedPartCardLandResidence(input);
  const ownYearsRate = cardLandRes?.applies
    ? calcLongTermRate(holding.years, Math.floor(cardLandRes.months / 12), useTable2, false, input.transferDate, assetClass)
    : rateForYears(holding.years);
  const cardLandCap =
    cardLandRes?.capped && ownYearsRate !== rateForYears(holding.years)
      ? { directMonths: input.residencePeriodMonths, cappedMonths: cardLandRes.months, landHoldingMonths: cardLandRes.landHoldingMonths! }
      : undefined;
  // 공제율만 바꾸고 아래 분기(L-2' §97의3·§97의4)는 그대로 탄다 — 그 분기들의 기본 공제율도 통칙 값이다.
  const rate = cardAppurtenant ? cardAppurtenant.rate : ownYearsRate;
  // 표시 echo(일반 반환에만) — 보유기간 표시 축을 공제율을 만든 축과 맞추고(L-1b와 같은 규칙 — 동률은 표1), 값이 달라졌으면 고지 입력을 싣는다.
  const cardEcho: Partial<LongTermHoldingResult> = cardAppurtenant
    ? {
        holdingPeriod: cardAppurtenant.table1Applied
          ? holdingPeriod
          : { years: houseYearsForCard!.years, months: houseYearsForCard!.months },
        ...(cardAppurtenant.table1Applied ? { appurtenantTable1Applied: true } : {}),
        ...(cardAppurtenant.rate !== ownYearsRate
          ? {
              appurtenantLthdNotice: {
                landHoldingYears: holding.years,
                houseHoldingYears: houseYearsForCard!.years,
                table1Rate: cardAppurtenant.table1Rate,
                table2Rate: cardAppurtenant.table2Rate,
                table1Applied: cardAppurtenant.table1Applied,
                basis: resolveAppurtenantLthdNoticeBasis(input.transferDate),
              },
            }
          : {}),
      }
    : {};

  // L-5: 「소득세법」 §95④ **후단** — 가업상속공제가 적용된 비율에 해당하는 자산의 보유기간은 피상속인 취득일부터 기산한다.
  //   적용분·비적용분을 각 기산일로 보고 부분별로 공제한다. 의제 §97의2④ 재귀는 부분별 양도차익, 일반 §97 재귀는 비례 안분.
  //   (연혁 법률 제12169호 2014.1.1. 시행 · 근거·산식·사용자 결정: `transfer-fb-lthd-portion-gain.engine.plan.md`)
  if (input.fbLthdLatter) {
    return calcFbLatterLongTermHolding({
      input,
      fbl: input.fbLthdLatter,
      taxableGain,
      holding,
      rate,
      residenceYears,
      useTable2,
      assetClass,
    });
  }

  // L-2': 장기임대 §97의3 (장특 70% 대체 — 일반 공제액과 비교해 큰 쪽) / §97의4 (추가율 가산)
  // reductions[]의 rental_97_3/rental_97_4 본 필드 항목을 평가. 임대분 안분은 조특령 §97의3⑤.
  // 적용 leaf: `transfer-tax-lthd-rental97.ts` (PR-B #1 — 조특법 §97의3③ 신청 선택)
  // 겸용주택 파트 카드는 취득일이 파트 하나뿐이라 주택(토지·건물) 단위 취득일을 받아 단독 양도 겸용 엔진과 같은 비율·채택 여부를 쓴다.
  const houseUnit = input.rental97HouseUnit;
  const houseCompared = houseUnit?.comparison;
  const rental97Eval = evaluateRental97Lthd(input.reductions, {
    transferDate: input.transferDate,
    acquisitionDate: houseUnit?.buildingAcquisitionDate ?? input.acquisitionDate,
    landAcquisitionDate: houseUnit?.landAcquisitionDate,
    // PR-B — 대통령령 제29241호 부칙 §2②2호(2018.9.13. 이전 매매계약·계약금) 판정 축. 세액감면 경로(`calcReductions`)와 같은 자산 매매계약일.
    contractDate: input.assetContractDate,
    stdPriceAtAcquisition: input.standardPriceAtAcquisition,
    stdPriceAtTransfer: input.standardPriceAtTransfer,
  });
  const rental97 = applyRental97Lthd({
    rental97Eval: houseUnit && rental97Eval?.isEligible && rental97Eval.effectCategory !== "tax_amount"
      ? { ...rental97Eval, mixedUseHousingOnly: true, ...(houseCompared ? { houseComparison: { deductionWithSpecial: houseCompared.deductionWithSpecial, deductionWithoutSpecial: houseCompared.deductionWithoutSpecial } } : {}) }
      : rental97Eval,
    taxableGain, rate, useTable2, specialAppliedByHouse: houseCompared?.specialApplied,
  });
  if (rental97.kind === "applied") {
    return {
      deduction: rental97.deduction,
      rate: rental97.rate,
      holdingPeriod,
      rental97LthdDetail: rental97.rental97LthdDetail,
    };
  }
  // 폴스루 — 특례 미선택·미적격·§97의3 일반 공제가 큰 경우. echo는 비교 결과를 담는다.
  const rental97LthdDetail = rental97.rental97LthdDetail;

  if (rate > 0) {
    const deduction = lthdAfterSameRateParts(input.samePiecePriorLthdGains, taxableGain, rate);
    return { deduction, rate, holdingPeriod, rental97LthdDetail, ...cardEcho, ...(cardLandCap ? { landHoldingResidenceCap: cardLandCap } : {}) };
  }

  return { deduction: 0, rate: 0, holdingPeriod, rental97LthdDetail };
}
