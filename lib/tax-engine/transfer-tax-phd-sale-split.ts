/**
 * §164⑦ 3-시점 분리 경로의 **양도가액 토지·건물 구분** — 일반 분리 경로와 같은 판정을 쓴다.
 *
 * Layer 2 (Pure Engine): DB 직접 호출 없음. 순수 함수.
 *
 * ## 왜 필요한가 (2026-12-21 사용자 결정 「가」)
 *
 * `calcPreHousingDisclosureGain`은 양도가액을 항상 3-시점 ③의 토지·건물 성분 비율로 나눈다. 그래서 이 경로에서는
 * 화면의 「계약서에 구분 기재」·「감정평가가액으로 안분」이 **경고 없이 무시**됐다(실측: 토지 4.15억·건물 3억 입력 → 5.38억·1.77억).
 * 「소득세법」 §100②은 함께 양도한 토지·건물을 **각각 구분하여 기장**하게 하고 구분이 불분명할 때만 안분하며,
 * 같은 조 ③은 구분 가액이 안분 가액과 30% 이상 차이 나면 불분명으로 본다. 일반 분리 경로는 이것을
 * `resolveTransferPriceSplit`(구분 기재 → §100③ 판정 → 감정평가 > 기준시가 안분)로 이미 구현했다 — 같은 함수를 쓴다.
 *
 * ## 안분 basis = 3-시점 ③ 성분
 *
 * 개별주택가격이 있는 주택의 양도시 기준시가는 개별주택가격이고, 그 토지·건물 몫이 ③ 성분(`landHousingAtTransfer`·
 * `buildingHousingAtTransfer`)이다. 구분 기재가 없으면 `apportionByStdPrice(총액, 토지 성분, 건물 성분)` =
 * `floor(총액 × 토지 성분 ÷ P_T)`로 종전 Step 4와 **같은 값**이다 — 이때는 종전 결과를 그대로 돌려준다(회귀 0).
 *
 * ## 구분 가액이 적용되면 환산은 파트별
 *
 * 「소득세법 시행령」 §176의2②2호 환산(양도당시 실지거래가액 × 취득당시 기준시가 ÷ 양도당시 기준시가)을 파트마다 적용한다 —
 * 일반 분리 경로(`calcSplitAcquisitionPrice`)와 같은 구조다. 토지 = 토지 양도가액 × 취득시 토지 성분 ÷ 양도시 토지 성분.
 * §164⑨1호 공익수용 특례로 환산 분모(P_T)를 낮춘 경우는 같은 배율(P_T ÷ 낮춘 P_T)을 파트 분모에 적용한다.
 * 개산공제(§163⑥)는 취득시 성분 기준이라 바뀌지 않는다.
 */
import type { TransferTaxInput } from "./types/transfer.types";
import type { PreHousingDisclosureResult } from "./types/transfer-phd.types";
import type { SaleSplitJudgmentDetail } from "./types/transfer-split-gain.types";
import type { ApportionBasisKind } from "./sale-split-apportion-basis";
import { resolveTransferPriceSplit } from "./transfer-tax-split-sale-price";
import { safeMultiplyThenDivide } from "./tax-utils";

/** 파트 환산 — 그 파트 양도가액 × 취득시 성분 ÷ 양도시 성분 (§164⑨1호 특례면 분모를 같은 배율로 낮춘다) */
function partEstimated(transfer: number, atAcq: number, atTransfer: number, P_T: number, P_T_conv: number): number {
  if (!(atTransfer > 0)) return 0;
  const base = safeMultiplyThenDivide(transfer, atAcq, atTransfer);
  return P_T_conv !== P_T && P_T_conv > 0 ? safeMultiplyThenDivide(base, P_T, P_T_conv) : base;
}

export function applyPhdSaleSplit(
  input: TransferTaxInput,
  phd: PreHousingDisclosureResult,
): { phd: PreHousingDisclosureResult; judgment?: SaleSplitJudgmentDetail; apportionBasisKind?: ApportionBasisKind } {
  const split = resolveTransferPriceSplit({
    ...input,
    landStandardPriceAtTransfer: phd.landHousingAtTransfer,
    buildingStandardPriceAtTransfer: phd.buildingHousingAtTransfer,
  });
  const echo = {
    ...(split.judgment ? { judgment: split.judgment } : {}),
    ...(split.apportionBasisKind ? { apportionBasisKind: split.apportionBasisKind } : {}),
  };
  // ③ 비율 안분과 같은 값(구분 기재 없음 · §100③ 불분명 의제) — 종전 결과 그대로.
  if (split.land === phd.landTransferPrice && split.building === phd.buildingTransferPrice) return { phd, ...echo };

  const P_T = phd.landHousingAtTransfer + phd.buildingHousingAtTransfer;
  const P_T_conv = phd.conversionDenominator ?? P_T;
  const landAcquisitionPrice = partEstimated(split.land, phd.landHousingAtAcquisition, phd.landHousingAtTransfer, P_T, P_T_conv);
  const buildingAcquisitionPrice = partEstimated(split.building, phd.buildingHousingAtAcquisition, phd.buildingHousingAtTransfer, P_T, P_T_conv);
  const declared = input.landTransferPrice != null || input.buildingTransferPrice != null;
  return {
    phd: {
      ...phd,
      saleSplitSource: declared ? "declared" : "appraisal",
      landTransferPrice: split.land,
      buildingTransferPrice: split.building,
      landAcquisitionPrice,
      buildingAcquisitionPrice,
      totalEstimatedAcquisitionPrice: landAcquisitionPrice + buildingAcquisitionPrice,
    },
    ...echo,
  };
}
