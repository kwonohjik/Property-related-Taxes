/**
 * 자산 **취득가액 산정 방식 leaf** — 매매사례·감정·환산 중 ④가 실제로 쓰는 유효 플래그.
 *
 * `primaryAcquisitionModeFlags`(④ · `transfer-tax-api-primary-context.ts`)에서 뽑았다. 1990.8.30. 전 매매 토지의
 * 토지등급 환산 게이트(`hasPre1990LandEstimation`)가 같은 leaf로 「환산일 때만」을 판정한다(계획서
 * `docs/00-pm/pre1990-latch-residue.plan.md` Q-1 a — 2026-12-23 사용자 결정). 술어가 `primaryAcquisitionModeFlags`를
 * 직접 부르면 그 함수가 다시 술어를 불러 순환하므로 leaf만 따로 둔다.
 *
 * 원시 플래그(`useEstimatedAcquisition`·`isAppraisalAcquisition`·`isSalesCaseAcquisition`)를 그대로 쓰지 않는 이유:
 * 부담부증여는 자산 단위 감정·매매사례 라디오가 화면에 없고(`bgIgnoresAssetAppraisalSalesCase`), D2 혼합·승계 APT·
 * 부담부증여 승계 입주권도 남은 플래그를 걸러 낸다 — 원시 플래그로 판정하면 「useEst + 감정 잔재」에서 술어와 ④가 갈라진다.
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { effectiveBuildingCauseMix } from "./transfer-land-part-cause";
import { partCarryover } from "./transfer-land-part-cause";
import { isSuccessorRightTransfer } from "./transfer-successor-right";
import { isBgSuccessorRight } from "./transfer-successor-right";
import { isRedevSuccessorAptActualOnly } from "./redev-acquisition-price-source";
import { bgIgnoresAssetAppraisalSalesCase } from "./bg-asset-acq-mode-scope";
import { visibleAssetAcqFlags } from "./asset-acq-mode-hidden";

export function acqEstimatedLeaf(asset: AssetForm) {
  const isRightToMoveIn = asset.assetKind === "right_to_move_in";
  /** 승계조합원 입주권 — §166 미적용(§97①1호 가목). 술어는 `transfer-successor-right.ts` 단일 소스. */
  const isSuccessorRight = isSuccessorRightTransfer(asset);
  /**
   * 추계 게이트 — **원조합원 입주권만** 막는다 (R-12, 2026-08-23).
   *
   * 종전에는 `!isRightToMoveIn`이라 승계조합원까지 함께 막혔다. 원조합원(§166①)은 취득가액
   * 확인 불가 시의 대체수단을 §166③ **환산으로 법이 이미 정해 두었고**, 엔진도 §166 경로에서
   * `appraisalValue`·`similarSalesValue`를 읽지 않는다 ⇒ 계속 막는다(R-9에서 §166③ 전속 확정).
   *
   * 승계조합원은 §166을 타지 않고 §97①1호 일반 경로로 가므로 §176의2③ 추계 3종이 그대로
   * 적용된다. 기준시가는 §99①2호 가목 → 영 **§165①**(납입액 + 프리미엄)이 명문으로 정한다.
   */
  /**
   * ⚠️ **두 게이트는 범위가 다르다** — 종전 코드가 그랬고, R-12도 그 구분을 지킨다.
   *
   * | | 종전 | 현행(R-12) |
   * |---|---|---|
   * | 감정·매매사례 | `!isRightToMoveIn` — **입주권 전체** 차단 | 원조합원만 차단 |
   * | 환산 | `!isSuccessorRight` — **승계만** 차단 | 차단 없음 |
   *
   * 원조합원의 `useEstimatedAcquisition`은 §166③ 환산(종전 부동산)을 켜는 플래그라
   * **원래부터 통과해야 한다**. 이것을 `blocksEstimation` 하나로 묶으면 §166③ 환산이 꺼진다
   * (P-9 ⑦ 실측에서 `useEst=false`로 잡혔다).
   */
  // 승계조합원 완공 APT도 막는다 — 실거래가 전용(`isRedevSuccessorAptActualOnly` · ⑤ 라디오 없음). 남은 플래그로 취득가액을 0으로 싣지 않는다.
  const successorAptActualOnly = isRedevSuccessorAptActualOnly(asset);
  const blocksAppraisalSalesCase = (isRightToMoveIn && !isSuccessorRight) || successorAptActualOnly;
  // D2(건물 상속·증여 + 토지 매매) — 자산 단위 추계 플래그(stale 포함)는 무시한다: 건물은 평가액(실가) 고정, 토지 방식은 파트 모드가 정한다.
  // ⑧ D2 분기·다건 ④와 같은 술어 — 남은 환산 플래그가 ⑫에 「환산 기준시가 필수」를 일으키는 칸 없는 400을 막는다.
  //   P2 C(파트 이월과세)도 같다: 두 파트가 실가(증여자 취득가액·증여 신고가액) 고정이라 자산 단위 추계 플래그 잔재를 읽지 않는다(`normalizeBuildingCauseInputs`의 파트 방식 고정과 짝).
  //   P4 B(건물만 이월과세 + 토지 매매)도 같다 — 건물은 증여 신고가액 고정, 토지 방식은 파트 모드가 정한다.
  const d2Mix = !!effectiveBuildingCauseMix(asset) || partCarryover(asset).building;
  // 부담부증여 — 취득가액은 `bgAcquisitionMethod`가 정하고 자산 단위 감정·매매사례 라디오는 화면에 없다. 남은 플래그를 싣지 않는다(컴패니언 ④와 같은 술어).
  const bgHidesAcqMode = bgIgnoresAssetAppraisalSalesCase(asset);
  // 이월과세(증여)·신축(자가건축) — 그 화면에는 자산 단위 산정 방식 라디오가 없다. 남은 플래그를 읽지 않는다(상가 환산 토글만 보인다 · `asset-acq-mode-hidden.ts`).
  const visible = visibleAssetAcqFlags(asset);
  const isSalesCase = !d2Mix && !blocksAppraisalSalesCase && !bgHidesAcqMode && visible.salesCase;
  const isAppraisal =
    !d2Mix && !blocksAppraisalSalesCase && !bgHidesAcqMode && !isSalesCase && visible.appraisal;
  // 승계 입주권 환산은 §176의2②2호(입주권 자체) · 원조합원 환산은 §166③(종전 부동산) — 둘 다 통과.
  //   단 부담부증여 승계 입주권은 실지거래가액만 받는다 — ⑤가 라디오를 숨기므로 남은 환산 플래그를 싣지 않는다(`isBgSuccessorRight`).
  const isEstimated =
    !d2Mix && !successorAptActualOnly && !isBgSuccessorRight(asset) && !isSalesCase && !isAppraisal && visible.useEst;
  return { isSuccessorRight, isSalesCase, isAppraisal, isEstimated };
}
