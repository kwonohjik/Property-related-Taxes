/**
 * 양도세 사이드바 자산별 요약 — **계산 결과에서 이 자산이 엔진에 실제로 쓴 값 찾기**(800줄 분리, 2026-12-24).
 *
 * `transfer-per-asset-summary.ts`가 760줄(기회주의적 분리 구간)이라 이월과세·신축 숨은 산정 방식 플래그 수정(계획서
 * `docs/00-pm/carryover-actual-stale-estimated-flag.plan.md` Q-10 a)을 하면서 자산 행 계산 앞부분의 결과 매칭 블록을 옮겼다.
 * 로직 변경 없음 — 원문 그대로다. 이 파일은 `computeTransferPerAssetSummary`를 참조하지 않는다(단방향).
 */
import type { AssetForm } from "./calc-wizard-asset";
import type { TransferAPIResult } from "@/lib/calc/transfer-tax-api";
import { usesSelfComputedTransferPrice } from "@/lib/calc/burdened-gift-transfer-price-scope";
import { SHARE_ID_SEPARATOR } from "@/lib/tax-engine/general-building-share-id";
import { cardSuffixOf } from "@/lib/tax-engine/general-building-share-id";
import { isPurchasedPieceId } from "@/lib/tax-engine/general-building-share-id";
import { purchasedPartTotals } from "./transfer-per-asset-debt-pieces";
import { carryoverCardTotals } from "./transfer-per-asset-debt-pieces";

export type BundledSummaryResult = Extract<TransferAPIResult, { mode: "bundled" }>;
export type MixedSummaryResult = Extract<TransferAPIResult, { mode: "mixed-use" }>["result"];

/** 자산 행 하나의 결과 매칭 — `i`는 폼 자산 위치, `a`는 중립화·병합을 마친 자산. */
export function assetResultEchoOf(
  i: number,
  a: AssetForm,
  ctx: { isSingle: boolean; axisBBundle: boolean; bgMixed: boolean; bundledResult: BundledSummaryResult | null; mixedResult: MixedSummaryResult | null },
) {
  const { isSingle, axisBBundle, bgMixed, bundledResult, mixedResult } = ctx;
  // bundled 결과의 primary(주 자산) 엔트리는 route.ts에서 assetId "primary"로 하드코딩됨
  // (companion만 실제 assetId 유지) → i===0 은 "primary"로 매칭. 미러링 누락 시
  // 주 자산이 bundledMatch 실패 → salePending("계산 후 표시")로 잘못 빠짐.
  const bundledAssetId = i === 0 ? "primary" : a.assetId;
  /** 겸용 부담부증여 4부분 명세(엔진 echo) — 단건은 겸용 결과, 묶음은 자산별 슬롯. 계산 전·막힌 조합은 undefined. */
  const bgMixedDetail = bgMixed
    ? (bundledResult ? bundledResult.aggregated?.mixedUseBgDetailsByAsset?.[bundledAssetId] : mixedResult?.burdenedGift)
    : undefined;
  const bgMixedParts = bgMixedDetail ? Object.values(bgMixedDetail.perPart) : undefined;
  const bundledMatch = bundledResult?.apportionment.apportioned.find((p) => p.assetId === bundledAssetId);
  // 엔진이 이 자산에 **실제로 쓴** 취득가액·필요경비(E-U1 이후 분리 자산도 파트 합) — 취득·경비 두 칸이 같은 축을 읽는다.
  const bundledProperty = bundledResult?.aggregated?.properties?.find((p) => p.propertyId === bundledAssetId);
  // 함께 양도 — 엔진이 이 자산에 실제로 쓴 값. 한 자산이 여러 카드로 갈라지면(일반건물 `land#${id}`·`building#${id}`, 배율 초과 부수토지 `${id}__appurtenant`·`${id}__excess`) 카드 합이다.
  const bundledCardsOfAsset = (bundledResult?.aggregated?.properties ?? []).filter(
    (p) => !isPurchasedPieceId(p.propertyId) && (cardSuffixOf(p.propertyId) === bundledAssetId || p.propertyId.startsWith(`${bundledAssetId}__`)),
  );
  const bundledEcho = bundledProperty
    ? { acq: bundledProperty.acquisitionPrice, exp: bundledProperty.necessaryExpense }
    : bundledCardsOfAsset.length > 0
      ? bundledCardsOfAsset.reduce((acc, p) => ({ acq: acc.acq + p.acquisitionPrice, exp: acc.exp + p.necessaryExpense }), { acq: 0, exp: 0 })
      : null;
  // 이월과세 채무 부분(매입분) — `${id}__purchased` 행은 같은 자산의 일부라 양도가액·취득가액·필요경비에 더한다(없으면 null).
  const purchased = purchasedPartTotals(bundledResult, bundledAssetId);

  /**
   * **자산카드 분해 결과의 귀속** — 일반건물(§166⑥·§104의3 비사업용 분할)은 폼 자산 1건이
   * 엔진에서 여러 자산카드로 쪼개져 돌아온다. 그때 `apportioned[].assetId`는 폼의 assetId가
   * 아니라 **카드 ID**(`land_business`·`land_nbl`·`building` — `general-building-route-cards.ts:200`)라
   * 위 매칭이 반드시 실패한다. 그 결과 계산을 마친 뒤에도 취득가액·필요경비가 «-»로 남았다.
   *
   * 폼 자산이 1건이면 카드 전부가 그 자산의 것이므로 합계로 귀속한다. 멀티 자산에서는
   * 카드↔자산 대응이 성립하지 않으므로 적용하지 않는다(잘못된 자산에 남의 금액이 붙는다).
   */
  const apportionedCards =
    isSingle && bundledResult && !bundledMatch
      ? bundledResult.apportionment.apportioned.reduce(
          (acc, p) => ({
            sale: acc.sale + p.allocatedSalePrice,
            acq: acc.acq + p.allocatedAcquisitionPrice,
            exp: acc.exp + p.allocatedExpenses,
          }),
          { sale: 0, acq: 0, exp: 0 },
        )
      : null;
  // 이월과세 일반건물은 취득가액·필요경비를 엔진이 실제로 차감한 집계 값에서 읽는다(안분 행은 시나리오 A 채택·채무 조각을 반영하지 못한다). 양도가액은 어느 쪽이나 같다.
  const carryoverCards = apportionedCards ? carryoverCardTotals(bundledResult) : null;
  const bundledCards = apportionedCards && carryoverCards ? { ...apportionedCards, ...carryoverCards } : apportionedCards;

  // 축 B 일반건물 지분 — 그 지분 카드(`land#i`·`building#i`) 합 = 엔진이 실제 쓴 값(부담부증여면 §159로 정한 값). `bundledMatch`(폼 assetId)·`bundledCards`(단건 전용)가
  // 못 잡아 부담부증여는 계산 후에도 «계산 후 표시»에 갇혔고(PR-3 실측), 일반 양도는 floor 폴백(합 ≠ 총액)·취득가액 0으로 떨어졌다(`axis-b-sidebar-nonland.plan.md` D-1).
  // 양도가액은 안분 행 합, 취득가액·필요경비는 엔진이 실제 차감한 집계 값 합 — 안분 행은 이월과세 시나리오 A 채택·개산공제를 반영하지 못한다(`carryoverCardTotals`와 같은 이유).
  const gbShareSuffix = `${SHARE_ID_SEPARATOR}${i}`;
  const gbShareCards =
    axisBBundle && bundledResult && a.assetKind === "general_building"
      ? {
          n: bundledResult.apportionment.apportioned.filter((p) => p.assetId.endsWith(gbShareSuffix)).length,
          sale: bundledResult.apportionment.apportioned
            .filter((p) => p.assetId.endsWith(gbShareSuffix))
            .reduce((n, p) => n + p.allocatedSalePrice, 0),
          ...(bundledResult.aggregated?.properties ?? [])
            .filter((p) => p.propertyId.endsWith(gbShareSuffix))
            .reduce((acc, p) => ({ acq: acc.acq + p.acquisitionPrice, exp: acc.exp + p.necessaryExpense }), { acq: 0, exp: 0 }),
        }
      : null;

  // 일반건물 × 부담부증여 × 함께 양도(축 A) — 엔진은 자산 하나를 `land#${자산id}`·`building#${자산id}` 카드로 쪼개 돌려준다(이월과세 꼬리 `land__purchased#${자산id}` 포함).
  // `bundledProperty`(propertyId === 자산id)는 이 모양을 못 잡고, 안분 행 취득가액은 §159 입력 전 값(0)이라 계산 후에도 취득가액·필요경비가 「-」였다.
  // 그 자산의 카드 합 = 엔진이 §159로 실제 쓴 값이다. 축 B는 위 `gbShareCards`가 맡는다.
  const gbBundledBgCards =
    !axisBBundle && !isSingle && bundledMatch && a.assetKind === "general_building" && usesSelfComputedTransferPrice(a)
      ? (bundledResult?.aggregated?.properties ?? [])
          .filter((p) => cardSuffixOf(p.propertyId) === bundledAssetId)
          .reduce((acc, p) => ({ n: acc.n + 1, acq: acc.acq + p.acquisitionPrice, exp: acc.exp + p.necessaryExpense }), { n: 0, acq: 0, exp: 0 })
      : null;
  return { bgMixedDetail, bgMixedParts, bundledMatch, bundledProperty, bundledEcho, purchased, bundledCards, gbShareCards, gbBundledBgCards };
}
