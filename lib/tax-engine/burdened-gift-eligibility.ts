/**
 * 부담부증여 — **진입 게이트·경고 판정** (Phase 2 · 2026-05-12).
 *
 * `burdened-gift-apportionment.ts` 800줄 정책 분리(2026-08-07 W-6). **로직 무변경 이전**이다.
 *
 * ⚠️ 기존 import 경로 호환을 위해 `burdened-gift-apportionment.ts`가 전부 **재수출**한다.
 */

import { TaxCalculationError, TaxErrorCode } from "./tax-errors";
import { capitalizeAnnualRentAt } from "./valuation/rental-conversion-rate";
import { scaleBurdenedGiftInfo, computeMortgageValuation } from "./burdened-gift-valuation";
import { surchargeTransitionClause } from "./legal-codes/surcharge-transition";
import { transitionItemCitation } from "./legal-codes/surcharge-transition";
import { format } from "./utc-date";
import type { BurdenedGiftInfo } from "./types/transfer-burdened-gift.types";


// ============================================================
// Phase 2 (2026-05-12) — propertyType 지원 범위·overshoot·고가주택 게이트
// ============================================================

/**
 * 부담부증여 지원 자산 종류 — **엔진 층 게이트**(3층 중 하나).
 *
 * 나머지 둘은 ⑤ `components/calc/transfer/TransferModeBlock.tsx`의 `SUPPORTED_ASSET_KINDS`,
 * ⑧ `lib/calc/transfer-tax-validate-bg.ts`의 `SUPPORTED_KINDS`다. 타입이 서로 달라
 * (엔진은 `string`, 클라이언트는 `AssetForm["assetKind"]`) 상수를 하나로 합치지 않는다 —
 * 대신 **`__tests__/tax-engine/transfer/burdened-gift-gate-parity.anchor.test.ts`가
 * 세 배열의 내용 동일성을 단언**한다. 한 곳만 넓히면 그 테스트가 깨진다.
 *
 * · F-3 (2026-05-12): `commercial_building` 편입.
 * · 2026-09-08: `redevelopment_apt` 편입 (§166② 완공 신축주택 × §159).
 * · 2026-09-08: `right_to_move_in` 편입 (상증법 §61③ 평가 — §159①1호 A괄호 미발동).
 */
export const BURDENED_GIFT_SUPPORTED_PROPERTY_TYPES: string[] = [
  "housing",
  "land",
  "building",
  "general_building",
  "commercial_building",
  "redevelopment_apt",
  "right_to_move_in",
];

/**
 * 부담부증여 진입 게이트 — Phase 2.
 *
 * 책임:
 *   (1) propertyType 지원 범위 검증 (housing·land·building·general_building만)
 *   (2) 초과부담부(B/C > 1) fail-fast — 소득세법 §88 1호 후단·소령 §159① (B/C > 1이면 증여가액 초과분까지 양도로 보게 됨; silent 분모 보정 금지)
 *   (3) 1세대1주택 + 12억 초과 부담부증여(케이스 5-a) 차단 — 후속 PR 예정
 *      (D-0-2 채택안 해석 B: 12억 비교·안분 분모 = giftValuation C. 현재 엔진은
 *       transferPrice = C × B/C 기반이라 다운스트림 12억 안분 결과 오류 발생)
 *
 * @throws Error 검증 실패 시 명시 메시지로 throw — 다음 액션 힌트 포함.
 */
export function assertBurdenedGiftEligible(args: {
  propertyType: string;
  isOneHousehold?: boolean;
  info: BurdenedGiftInfo;
  /**
   * 공유지분율 — 초과부담부 검사도 **지분분 평가액** 기준이어야 한다.
   * 물건 전체 평가액으로 검사하면 진짜 초과부담부(채무 > 지분 가액)가 조용히 통과한다.
   */
  ownershipRatio?: number;
  /** 증여일(= 양도일) — 임대평가 환산율(상증칙 §15의2: 2009.4.22. 이전 18% · 이후 12%). 없으면 현행 12%. */
  giftDate?: Date | string;
}): void {
  const { propertyType, isOneHousehold, ownershipRatio } = args;
  const info = scaleBurdenedGiftInfo(args.info, ownershipRatio);

  if (!BURDENED_GIFT_SUPPORTED_PROPERTY_TYPES.includes(propertyType)) {
    /**
     * 열거를 **배열에서 파생**한다 — 손으로 쓰지 않는다.
     *
     * 종전에는 「주택·토지·건물·일반건물·상업용건물·오피스텔에서만 지원합니다」가
     * 하드코딩돼 있어, 배열에 종류를 더할 때마다 문구가 조용히 낡을 자리였다.
     * ⑤ `TransferModeBlock`은 같은 이유로 이미 파생으로 고쳐져 있다.
     * 여기는 엔진 fail-fast라 UI 라벨(`components/.../asset-labels.ts`)을 import할 수 없으므로
     * enum 키를 그대로 싣는다 — 어차피 `propertyType` 원문도 함께 노출하는 개발자용 메시지다.
     */
    throw new Error(
      `[burdened_gift] propertyType "${propertyType}"는 부담부증여 미지원입니다. ` +
      `지원: ${BURDENED_GIFT_SUPPORTED_PROPERTY_TYPES.join(", ")}.`,
    );
  }

  // 초과부담부 검사 — giftValuation = Max(supplementary, mortgage, rental) 직접 산정 (시가 모드는 rental 제외)
  const lending = info.lendingDepositTotal;
  const mortgageDebt = info.mortgageDebtAmount;
  const assumedDebt = lending + mortgageDebt;
  const rentalCap = capitalizeAnnualRentAt(info.annualRentTotal, args.giftDate);
  // 증여재산 평가용 건물 기준시가 (층별 가감율 적용 — 미입력 시 양도세 기준시가 fallback)
  const giftBuildingStd =
    info.giftBuildingStdPriceAtTransfer ?? info.buildingStdPriceAtTransfer;
  const supplementary =
    info.valuationMode === "sangjeungbeop_market"
      ? info.marketValueAtTransfer ?? 0
      : info.landStdPriceAtTransfer + giftBuildingStd;
  const mortgageVal = computeMortgageValuation(info);
  // 시가 모드는 «시가와 담보평가(§66) 중 큰 값» — 임대평가(§61⑤)는 보충적 평가액과만 비교한다.
  // 평가 함수 `computeSangjeungbeopValuation`(rentalEligible)·⑧과 같은 규칙. 종전에는 여기만 임대평가를 넣어
  // 시가 3억·담보평가 2.5억·채무 3.5억·임대평가 5억이면 이 검사를 통과하고 채무비율 3.5억/3억 > 1로 계산됐다.
  const rentalVal = info.valuationMode === "sangjeungbeop_market" ? 0 : lending + rentalCap;
  const giftValuation = Math.max(supplementary, mortgageVal, rentalVal);

  if (giftValuation > 0 && assumedDebt > giftValuation) {
    // 호출자 입력의 결함이다 — INVALID_INPUT 으로 던져 route 가 400 으로 응답한다(`lib/api/tax-error-response.ts`). 종전 일반 Error 는 500 INTERNAL_ERROR 였다.
    throw new TaxCalculationError(
      TaxErrorCode.INVALID_INPUT,
      "[EXCESS_BURDENED_GIFT] 채무액(B=" +
        assumedDebt.toLocaleString("ko-KR") +
        "원)이 증여가액(C=" +
        giftValuation.toLocaleString("ko-KR") +
        "원)을 초과합니다. " +
        "채무액÷증여가액이 1을 넘으면 증여가액을 초과하는 부분까지 양도로 보게 되어 계산할 수 없습니다 (소득세법 §88 1호 후단, 소령 §159①). " +
        "다음 중 하나로 재입력하세요: ① 양도 형태 = '일반 양도' + 취득원인 = '매매' (사실상 매매 의제). " +
        "② 평가액(C) 입력값 재확인 (시가 모드/임대평가 누락 등). " +
        "③ 채무액(B) 입력값 재확인 (보증금·차입금 중복 합산 여부).",
    );
  }

  // F-1 (2026-05-12): 케이스 5-a (1세대1주택 + 12억 초과) 차단 해제.
  //   해결: burdenedGiftDenominator = giftValuation C 매개변수 추가로
  //   checkOneHouseExemption()·calcOneHouseProration()이 해석 B 산식으로 분기.
  //   - 12억 비교 분모 = C (giftValuation)
  //   - 안분 산식: gain_burdened × (C − 12억) / C
  //   근거: D-0-2 국세청 해석례 5건 (ntstDcmId=010000000000028078·010000000000027439·
  //                                  010000000000038712·010000000000136005·010000000000042478)
  //   - 기준금액은 **양도(증여)일 연혁**(`resolveHighValueHouseThreshold` — 6억·9억·12억)을 정본이 쓴다(E-12).
  //     여기 있던 12억 리터럴(`HIGH_PRICE_THRESHOLD_KRW`)은 판정에 쓰이지 않던 사문 상수라 걷었다
  //     (anchor `burdened-gift-high-value-era-e12` — 2021-12-07 증여는 9억 기준).
  // suppress: isOneHousehold 변수는 정보성 변수로 보존(후속 PR에서 다른 가드 케이스 추가 시 재사용).
  void isOneHousehold;
}

/**
 * SR1225-93(결정 Q-41) — 한시 유예 나 · 다목(허가 신청 · 매매계약 경과조치)이 부담부증여의 채무액 부분에 적용되는지 정한 해석이 없다.
 * 칸과 세액은 그대로 두고 이 문장을 단다(입력 카드 `GracePeriodSection` · 결과 고지 공용).
 */
export const BURDENED_GIFT_GRACE_PERIOD_UNVERIFIED_NOTICE =
  "부담부증여의 채무액 부분에 나목 · 다목이 적용되는지 정한 해석을 찾지 못했습니다 — 확인이 필요합니다.";

/**
 * 부담부증여 × 다주택 중과 **한시 배제 적용** 고지 (1h-G1-11).
 *
 * 종전(F-2)에는 「Phase 2 비스코프 — 결과는 한시 유예 기준으로 산정」이라 고지했으나 날짜 게이트가 없어, 유예 밖 양도일
 * (2022.5.9. 이전 · 2026.5.10. 이후)에 엔진이 실제로 중과를 적용한 결과에도 같은 문구가 붙어 사실과 달랐다
 * (이후 E-1 잔여 A가 부담부증여 중과를 정답으로 고정했다). 이제는 **유예가 실제로 적용된 결과**에서만 정확한 조문으로 고지한다.
 *
 * 근거 호는 세대의 주택 · 권리 수로 고른다(`surchargeTransitionClause` — 「소득세법 시행령」 §167의10①12의2 · §167의3①12의2 · §167의11①12호 · §167의4③6의2).
 * 가목은 보유기간 2년 이상인 주택으로서 「2026년 5월 9일까지 양도하는 주택」(MST 290841 원문 확인)이고, 목은 2026.2.27. 신설이라 그 전 양도에는 호만 적는다.
 * 나 · 다목(허가 신청 · 매매계약 경과조치)으로 유예된 결과에는 가목 문장을 쓰지 않는다(SR1225-91). 그 결과에는 확인 필요 문장을 붙인다(SR1225-93).
 *
 * 호출부가 「주택(재개발 완공 APT 포함)이고, 중과 대상이며, 유예가 적용된 결과」인지 판정해 부른다.
 *
 * @param basis 판정이 고른 유예 근거 목 — 경과조치 입력이 없으면 비어 있고 가목이다
 */
export function burdenedGiftSurchargeSuspendedNotice(
  surcharge: { effectiveHouseCount: number; countedRightCount?: number },
  transferDate: Date,
  basis: "a" | "na" | "da" | undefined,
): string {
  const clause = surchargeTransitionClause(surcharge.effectiveHouseCount, surcharge.countedRightCount ?? 0);
  const ground =
    basis === "na"
      ? `${clause} 나목(토지거래허가 신청 경과조치)에 따라 `
      : basis === "da"
        ? `${clause} 다목(매매계약 경과조치)에 따라 `
        : `${transitionItemCitation(clause, "가목", format(transferDate, "yyyy-MM-dd"))}에 따라 보유기간 2년 이상인 주택을 2026년 5월 9일까지 양도하는 경우 `;
  return (
    `다주택 중과 한시 배제를 적용했습니다 — ${ground}` +
    "「소득세법」 제104조 제7항의 중과세율을 적용하지 않고 기본 세율로 산정했습니다." +
    (basis === "na" || basis === "da" ? ` ${BURDENED_GIFT_GRACE_PERIOD_UNVERIFIED_NOTICE}` : "") // SR1225-93(Q-41)
  );
}
