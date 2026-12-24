/**
 * 양도세 사이드바 자산별 요약 — **단건 취득가액 fallback 체인**(상속의제 → 계산 결과 환산 → 환산 프리뷰 · 800줄 분리, 2026-12-24).
 *
 * `transfer-per-asset-summary.ts`가 760줄(기회주의적 분리 구간)이라 이월과세·신축 숨은 산정 방식 플래그 수정(계획서
 * `docs/00-pm/carryover-actual-stale-estimated-flag.plan.md` Q-10 a)을 하면서 옮겼다. 로직 변경 없음 — 원문 그대로다.
 * 호출부 조건(앞 분기가 값을 정하지 못한 단건 · 취득가액 0)은 그대로 `computeTransferPerAssetSummary`에 있다.
 */
import type { AssetForm } from "./calc-wizard-asset";
import type { TransferAPIResult } from "@/lib/calc/transfer-tax-api";
import { effectiveBuildingCauseMix } from "@/lib/calc/transfer-land-part-cause";
import { deriveSec163_9BaseDate } from "@/lib/calc/transfer-163-9-base-date";
import { isSec163_9PreDeemed } from "@/lib/calc/transfer-163-9-base-date";
import { inheritanceIncidentalCostPayload } from "@/lib/calc/inheritance-incidental-cost";
import { multiParcelIgnoresAssetSec163_9 } from "@/lib/calc/multi-parcel-sec163-9";
import { calculateEstimatedAcquisitionPrice } from "@/lib/tax-engine/tax-utils";
import { previewConversionDenominator } from "@/lib/calc/transfer-estimated-preview";
import { visibleAssetAcqFlags } from "@/lib/calc/asset-acq-mode-hidden";
import { parseRaw } from "./transfer-per-asset-direct";
import { previewStdPriceAtTransfer } from "./transfer-per-asset-summary-helpers";

type SingleSummaryResult = Extract<TransferAPIResult, { mode: "single" }>["result"];

/** `pending` — 값을 아직 모른다(「계산 후 표시」). `canPreviewEstimated`는 호출부의 단건 공통 환산 프리뷰 게이트다. */
export function singleAcqFallback(
  a: AssetForm,
  ctx: { hasResult: boolean; singleResult: SingleSummaryResult | null; canPreviewEstimated: boolean; transferDate: string; rpSale: number | undefined },
): { acqPrice: number; pending: boolean } {
  const { hasResult, singleResult, canPreviewEstimated, transferDate, rpSale } = ctx;
  let acqPrice = 0;
  let pending = false;
  // 단건 fallback 체인 (상속의제 → 계산 결과 환산 → 환산 프리뷰)
  /**
   * A18(2026-09-02): 종전 게이트는 `a.inheritanceMode === "post-deemed" | "pre-deemed"`였는데
   * **`inheritanceMode`는 쓰기 지점이 전 저장소에 0건인 죽은 필드였다** — factory가 null로
   * 만들고 마이그레이션 둘이 undefined를 null로 강제하며, 유일한 읽기 지점도 로컬 파생
   * fallback을 탔다. 도입 시 계획된 「onChange → 자동 결정」이 구현되지 않았다.
   * ⇒ **2026-09-03에 그 필드 자체를 제거했다.** 분기는 이제 상속개시일에서 그때그때
   *   파생된다(`InheritedAcquisitionDeemedSection.computeMode`가 유일한 산출 지점).
   *
   * 그 결과 상속 자산의 사이드바 취득가액이 계산 전후 모두 0이 되어 **「취득가액 -」**로
   * 표시됐다. 결과 화면·신고서에는 값이 나오므로 같은 화면 안에서 어긋났다.
   * 세액은 불변(표시 전용).
   *
   * ⚠️ 취득원인을 **`inheritance`로 좁힌다.** `isSec163_9Cause`는 `inheritance || gift`인데,
   *    증여는 신고가액을 `fixedAcquisitionPrice`(required)에 쓰므로 상위 ⑤ 분기가 이미 값을
   *    돌려 여기 도달조차 하지 않는다 — 그대로 쓰면 항상 0을 읽는 무의미 분기가 된다.
   *
   * ⚠️ 다건 축은 이 체인 자체가 `isSingle` 게이트 안이라 도달하지 않는다(별건).
   */
  // D2(건물 상속·증여 + 토지 매매) — 건물 평가액은 파트 칸이 정본이라 숨은 `publishedValueAtInheritance`를 읽지 않는다(미입력 = pending).
  //
  // 🔴 상속개시일은 `deriveSec163_9BaseDate`로 읽는다(취득일 fallback) — ④·⑤가 쓰는 같은 파생이다.
  //    판정 메뉴 「이 결과로 세액 계산」은 `acquisitionDate`만 채우고 `inheritanceStartDate`를 비워 두는데,
  //    종전 raw 게이트는 그 자산을 이 분기에서 떨어뜨려 계산 **후에도** 「취득가액 -」을 보였다(2026-12-21 방배동 실측).
  // 다필지 — 자산 단위 평가액 칸은 숨겨져 있고 계산에 쓰이지 않는다. 필지 칸이 비면 그 값이 아니라 pending이어야 한다(3차 PR-F 리뷰 L-2).
  if (a.acquisitionCause === "inheritance" && deriveSec163_9BaseDate(a) && !effectiveBuildingCauseMix(a) && !multiParcelIgnoresAssetSec163_9(a)) {
    // 계산 결과(§163⑨ max(상증법 평가액, §164④~⑦)) 우선, 미계산 시 상증법 평가액 프리뷰
    acqPrice =
      singleResult?.inheritedAcquisitionDetail?.acquisitionPrice ||
      (isSec163_9PreDeemed(a) ? 0 : parseRaw(a.publishedValueAtInheritance) + (inheritanceIncidentalCostPayload(a, 1, false).incidentalCost ?? 0));
    /**
     * 계산 전에는 「계산 후 표시」 — 상속 자산의 취득가액은 「없음」일 수 없다.
     * · 의제취득일 전: ① 상증법 평가액·② §164 기준시가·③ 환산취득가액 중 큰 금액이라 엔진만 안다
     *   (①만 보여 주면 ②·③이 더 클 때 계산에 쓰지 않는 금액을 보인다).
     * · 의제취득일 이후 ① 미입력: 값이 아직 없다.
     * 종전엔 둘 다 0 → 「-」로 떠 「취득가액 없음」처럼 읽혔다.
     */
    if (acqPrice === 0 && !hasResult) pending = true;
  } else if (singleResult?.usedEstimatedAcquisition) {
    /**
     * §97②2호 **단서**(swap)이면 환산취득가액은 차감되지 않는다 — 취득가액은 **0**이고
     * 필요경비가 자본적지출 + 양도비 전액이다(`transfer-tax-helpers.ts:396`).
     *
     * 🔴 종전에는 swap에서도 `estimatedBase`를 실어 사이드바가 「취득가액 200,000,000 +
     *   필요경비 230,000,000」을 나란히 보여줬다(실측 2026-09-15). 합이 430,000,000이라
     *   실제 차감액 230,000,000과 어긋나고, 같은 화면 결과 탭(취득가액 230,000,000 ·
     *   필요경비 –)과도 축이 달랐다. 0이면 사이드바 정책상 그 행이 표시되지 않는다.
     *
     * 바로 아래 상가(§164⑧) 분기는 같은 교리를 이미 적용하고 있었다 — 환산 분기만 빠졌다.
     */
    acqPrice = singleResult.swapApplied ? 0 : (singleResult.estimatedBase ?? 0);
  } else if (
    singleResult?.commercialBuildingValuationDetail &&
    !singleResult.swapApplied
  ) {
    // 상가·오피스텔(§164⑧) — STEP 0.35가 `useEstimatedAcquisition`을 false로 되돌리므로
    // `usedEstimatedAcquisition`·`estimatedBase`가 비어 위 분기에 걸리지 않는다
    // (`transfer-tax-commercial-step.ts:136` · `transfer-tax.ts:654`). 전용 상세에서 읽는다.
    // §97②2호 swap이 발동하면 환산취득가액 대신 실가 쪽이 채택되므로 제외한다.
    acqPrice = singleResult.commercialBuildingValuationDetail.estimatedAcquisitionTotal;
  } else if (canPreviewEstimated) {
    const stdAcq = parseRaw(a.standardPriceAtAcq);
    // ⑥ §164⑧ 동일조정기간 환산 — 사이드바 추정도 엔진과 **같은 leaf**를 쓴다.
    //    안 쓰면 취득·양도 기준시가가 같은 구간에서 사이드바만 「양도차익 0」을 보여준다.
    const stdTransfer = previewStdPriceAtTransfer(a, transferDate);
    // ⑥ §164⑨ 수용·공매 특례 — 엔진은 §164⑧ 값에서 한 번 더 분모를 낮춘다(같은 leaf · `previewConversionDenominator`).
    //    종전엔 이 단계가 없어 공주 협의매도 사례에서 150,000,000(엔진 210,000,000)을 보였다.
    const denominator = stdTransfer > 0 ? previewConversionDenominator(a, transferDate, stdTransfer) : 0;
    const sale = rpSale ?? parseRaw(a.actualSalePrice);
    acqPrice =
      stdAcq > 0 && denominator > 0 && sale > 0
        ? calculateEstimatedAcquisitionPrice(sale, stdAcq, denominator)
        : 0;
  }
  if (acqPrice === 0 && !hasResult && visibleAssetAcqFlags(a).useEst) pending = true;
  return { acqPrice, pending };
}
