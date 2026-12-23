/**
 * 일괄양도 「양도가액 결정방식」의 **실효 값** — ⑤ 표시 · ⑧ 검증 · ④ 전송 공용 술어.
 *
 * ## 왜 파생이어야 하는가
 *
 * 증환지 증가분(`isReplotIncrement`)이 있으면 당초분·증가분은 **한 필지·한 계약**이라
 * 양도가액을 구분해 적을 수 없다. 유효한 것은 양도시 기준시가 안분(§166⑥ 단서)뿐이므로
 * ⑤는 결정방식 토글을 **숨기고** `apportioned`를 강제한다.
 *
 * ## 🔴 store 값은 그대로 남는다 (2026-09-07 재검증 H8)
 *
 * 강제는 파생일 뿐이라 `form.bundledSaleMode`에는 사용자가 미리 골라 둔 `"actual"`이 남고,
 * 토글이 숨겨져 **되돌릴 화면이 없다**. ⑤(`Step1`)와 ⑧(`transfer-tax-validate-asset`)는
 * 각자 같은 식을 인라인으로 갖고 있었지만 ④(`transfer-tax-api`)는 컴패니언 자산 페이로드에만
 * override를 걸고 **신고 단위 `bundledSaleMode`와 `primaryActualSalePrice`는 raw**로 보냈다.
 *
 * 그러면 한 요청 안에서 자산별 계산은 안분, 신고 단위 선언은 구분기재가 되어 서로 어긋나고,
 * 주 자산에는 안분되지 않은 계약서상 양도가액이 그대로 실린다.
 *
 * ⇒ 세 층이 **같은 함수**를 부른다. 인라인으로 복제하지 말 것.
 */
import { isFullFractionalBundle } from "./transfer-tax-api-asset-basics";

/** 증환지 증가분이 하나라도 있으면 결정방식은 `apportioned`로 강제된다. */
export function effectiveBundledSaleMode(form: {
  bundledSaleMode: "actual" | "apportioned";
  assets: { isReplotIncrement?: boolean }[];
}): "actual" | "apportioned" {
  return form.assets.some((a) => a.isReplotIncrement) ? "apportioned" : form.bundledSaleMode;
}

/**
 * 주 자산의 「양도시 기준시가」 총액이 **일괄양도 안분 키**인가 — 함께 양도 2건 이상 · 축 B(같은 물건 지분 분할) 아님 · 실효 결정방식 「안분」.
 * ④ `primaryEngineStdPriceAtTransfer`(안분 키를 감면 기준시가로도 싣는 갈래)와 같은 조건이다. 부담부증여 제외는 ④가 따로 본다(여기 넣지 않는다).
 * 소유자 분리 매매 환산 건물(V-6)은 이 모드에서 총액을 합으로 다시 쓰지 않는다 — 총액이 안분 키라 세액이 바뀐다
 * (계획서 `docs/00-pm/building-std-remaining-fixes.plan.md` §6 Q-3 a · M-8). `form`이 없으면(⑧ 직접 호출) 안분 키가 아니다.
 */
export function bundleTransferStdIsApportionKey(
  form?: { assets: Parameters<typeof isFullFractionalBundle>[0]; assetSplitMode?: "companion" | "fractional"; bundledSaleMode: "actual" | "apportioned" },
): boolean {
  return (
    !!form &&
    form.assets.length >= 2 &&
    !isFullFractionalBundle(form.assets, form.assetSplitMode) &&
    effectiveBundledSaleMode(form) === "apportioned"
  );
}
