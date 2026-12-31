/**
 * 재개발(§166) 자산-수준 필드의 **적용 범위 술어** — ⑤ UI · ⑬ payload · 마이그레이션 공용 단일 소스.
 *
 * ## 왜 뽑았나 (2026-08-25 · U1-01 · U1-02)
 *
 * 재개발 카드들은 축(청산금 방향·조합원 구분)에 따라 입력칸을 열고 닫는데, ④ 변환은 그 축을 보지
 * 않고 저장값을 그대로 실었다. 사용자가 축을 되돌리면 **화면에서 사라진 값이 payload에는 남고**,
 * 되돌린 축에는 그 값을 지울 위젯이 아예 없다 — ⑧ validate로 막으면 「채울 칸 없는 영구 차단」이
 * 되므로(memory `feedback_ui_gate_removes_sole_input_path`) 정답은 **범위 밖이면 안 보내는 것**이다.
 *
 * 술어를 한 곳에 두고 세 지점이 공유한다. 한쪽만 고치면 「새로고침해야 정상화되는」 상태가 된다
 * (`AssetAreaRedevelopment.tsx:59-63`이 같은 이유를 이미 적어 두었다).
 */

import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { successorAptMaxResidenceMonths } from "@/lib/tax-engine/redevelopment-lthd";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { redevCompletionAfterTransfer } from "@/lib/tax-engine/one-house/redev-apt-judgment-input";

/**
 * 양도 대상(§166 축) 판정 — `buildRedevelopmentPayload`·⑤ UI와 **같은 기본값**.
 *
 * `assetKind="right_to_move_in"` + `redevSubject` 미입력이면 `"right"`로 본다
 * (미입력을 `"apt"`로 읽으면 완공APT 전용 산식이 입주권에 걸린다).
 */
export function resolveRedevSubject(
  asset: Pick<AssetForm, "assetKind" | "redevSubject">,
): "right" | "apt" {
  return (asset.redevSubject || (asset.assetKind === "right_to_move_in" ? "right" : "apt")) as
    | "right"
    | "apt";
}

/**
 * ③-c 「인가일 기준 비과세 보유요건」 자기선언(`redevExemptionEligibleAtApproval`)이
 * 의미를 갖는 축인가 (U1-01).
 *
 * · **입주권**(`right`) — 축을 제한하지 않는다. ⚠️ **근거가 P6-c-1에서 바뀌었다.**
 *   종전 근거는 「계산기 `RedevelopmentRightExemptionSection` §⑥ 토글이 항상 렌더되므로
 *   정당한 입력 경로가 있다」였는데, 그 섹션은 **판정 메뉴 전용**이 됐다. 이제 근거는
 *   반대쪽이다 — 값이 **판정 메뉴에서 넘어오므로 계산기가 지우면 안 된다**.
 *   `false`로 바꾸면 `clearOutOfScopeRedevPatch`가 「판정 불러오기」로 가져온 §89①4호
 *   선언을 조용히 비운다.
 * · **완공APT**(`apt`) — ③-c `ExemptionAtApprovalCard`의 렌더 게이트와 같아야 한다
 *   (승계조합원 아님 + 청산금 **수령**). 완공APT는 판정 메뉴에 입력 경로가 **없다** —
 *   ④(`one-house-exemption-api.ts:208`)가 `assetKind === "right_to_move_in"`일 때만
 *   `oneRightExemptionFacts`를 보낸다. 그래서 계산기가 소유한다.
 *   `isOneHouseSingle`은 폼-전역이라 자산-수준 술어에 넣지 않는다(엔진이 같은 값을 본다).
 *
 * 엔진은 `=== false`일 때 입주권은 인가전 분, 완공APT는 **청산금 수령분 분기만** 장기보유특별공제를
 * 표2(최대 80%)에서 **표1(최대 30%)로 강등**한다(G3-8) — 「소득세법」 §95② 표1·표2.
 */
export function exemptionAtApprovalInScope(
  asset: Pick<
    AssetForm,
    "assetKind" | "redevSubject" | "redevSettlementDirection" | "redevIsSuccessorMember"
  >,
): boolean {
  if (resolveRedevSubject(asset) === "right") return true;
  return (
    asset.redevSettlementDirection === "receive" && asset.redevIsSuccessorMember !== "yes"
  );
}

/**
 * 「세대원 건물 소유」 선언(`redevLandHouseholdOwnedBuilding`)이 의미를 갖는 축인가 — ④ payload · 엔진 공용 (#13).
 *
 * 입주권 양도 + 출자 자산 **토지**일 때만이다. 엔진(`landContributionBlocksOneRight`)이 읽는 조건과 같다.
 * 판정 메뉴 §89①4호 카드도 출자 자산을 받아 토지일 때만 선언 위젯을 보인다(판정 메뉴 ④도 이 술어로 싣는다). 값은 지우지 않는다 —
 * `clearOutOfScopeRedevPatch`가 비우면 「판정 불러오기」로 가져온 선언이 사라진다.
 */
export function landHouseholdBuildingInScope(
  asset: Pick<AssetForm, "assetKind" | "redevSubject" | "redevOriginalAssetType">,
): boolean {
  return resolveRedevSubject(asset) === "right" && asset.redevOriginalAssetType === "land";
}

/**
 * ③-c 카드의 **부속 입력**(`redevPostApprovalHousingUse`·`…EndDate`)이 의미를 갖는 축인가
 * (P6-c-3 신설).
 *
 * ## 🔴 왜 자기선언과 갈라야 했나
 *
 * 종전에는 둘 다 `exemptionAtApprovalInScope` 하나로 판정했다. P6-c-1 이후 그 술어가
 * **입주권에서 `true`를 유지해야 하는 이유**(판정 메뉴 값 보존)와 **③-c 카드를 입주권에서
 * 감춰야 하는 이유**(같은 필드를 `ImportedRedevRightFactsCard`가 이미 읽기 전용으로 보여 준다)가
 * 서로 반대 방향이 됐다. 한 술어로는 둘 다 만족할 수 없다:
 *
 * - 술어를 `false`로 내리면 → 판정 메뉴에서 넘어온 자기선언이 지워진다.
 * - 술어를 `true`로 둔 채 카드만 감추면 → ⑧이 종료일을 요구하는데 **채울 칸이 없다**
 *   (memory `feedback_ui_gate_removes_sole_input_path`).
 *
 * ⇒ 자기선언(판정 사실, 두 화면이 나눠 갖는다)과 이 부속 입력(③-c 카드 전용, 완공APT에만
 *   있다)을 **다른 술어로** 판정한다.
 *
 * 🔑 이 두 필드는 **세액에 영향이 없다** — ④ 변환(`transfer-tax-api-redev.ts`)이 보내지 않고,
 *    ③-c 카드 안의 참고 문구(자동 제안 기간)만 늘린다. 그럼에도 ⑧이 차단하는 것은 「토글 ON +
 *    종료일 공란」이라는 **모순된 입력**을 막기 위해서다(Q20).
 *
 * 입주권 경로의 같은 법리(사전-2019-법령해석재산-0739 — 인가일 이후 철거 전 사실상 주거용
 * 사용 기간 합산)는 판정 메뉴가 이미 갖고 있다
 * (`RedevelopmentRightExemptionSection.tsx:164·175` 보유·거주 월수 hint) — 감춰도 사라지지 않는다.
 */
export function postApprovalHousingUseInScope(
  asset: Pick<
    AssetForm,
    "assetKind" | "redevSubject" | "redevSettlementDirection" | "redevIsSuccessorMember"
  >,
): boolean {
  return (
    resolveRedevSubject(asset) === "apt" &&
    asset.redevSettlementDirection === "receive" &&
    asset.redevIsSuccessorMember !== "yes"
  );
}

/**
 * 「청산금분 양도일 현재 1세대1주택」 자기선언(`redevOneHouseAtSettlementSale`)이 의미를 갖는 축인가
 * (L-12, 2026-09-28) — ⑤ UI · ④ payload · 마이그레이션 공용.
 *
 * 완공APT + 청산금 **수령** + 원조합원 + **동시신고**(단독신고 아님). 단독신고는 ④가 양도일을
 * 청산금분 양도일(소유권이전 고시일 다음날)로 맞추므로 세대 입력이 그 날의 사실이다 — 따로 묻지 않는다.
 */
export function settlementOneHouseAtSaleInScope(
  asset: Pick<
    AssetForm,
    | "assetKind"
    | "redevSubject"
    | "redevSettlementDirection"
    | "redevIsSuccessorMember"
    | "redevReceiveOnlyMode"
  >,
): boolean {
  return postApprovalHousingUseInScope(asset) && asset.redevReceiveOnlyMode !== "yes";
}

/**
 * 「청산금분을 빼고 신축주택분만 계산」 답(`redevSettlementSeparate`)이 의미를 갖는 축인가(SR1225-33) — ⑤ · ④ · ⑧ 공용.
 * 청산금 수령 동시신고이고 두 양도일이 다르지만 같은 해일 때다. 다른 해면 엔진이 청산금분을 스스로 뺀다(`aptSettlementExclusion`).
 * 토지만 출자했으면 같은 날이어도 연다 — 청산금 몫만 중과 대상이 아니라 두 몫의 결론이 갈리고(SR1225-34) ⑧이 이 답을 요구한다.
 */
export function settlementSeparateInScope(
  asset: Parameters<typeof settlementOneHouseAtSaleInScope>[0] & Pick<AssetForm, "redevSettlementSaleDate" | "redevOriginalAssetType">,
  transferDate: string | undefined,
): boolean {
  const settle = asset.redevSettlementSaleDate;
  if (!settlementOneHouseAtSaleInScope(asset) || !settle || !transferDate || settle.slice(0, 4) !== transferDate.slice(0, 4)) return false;
  return settle !== transferDate || asset.redevOriginalAssetType === "land";
}

/** 청산금분을 빼고 계산하는 중인가 — 범위 안 ∧ 답 「예」 */
export function settlementSeparateApplies(
  asset: Parameters<typeof settlementSeparateInScope>[0] & Pick<AssetForm, "redevSettlementSeparate">,
  transferDate: string | undefined,
): boolean {
  return asset.redevSettlementSeparate === "yes" && settlementSeparateInScope(asset, transferDate);
}

/**
 * 승계조합원 전용 「인가후 필요경비」(`redevPostApprovalExpenses`)가 의미를 갖는 축인가 (U1-02).
 *
 * 입력칸은 `asset.redevIsSuccessorMember === "yes"` 게이트 안에만 있다
 * (`RedevelopmentBlock.tsx:335`). 원조합원으로 되돌리면 칸이 사라지지만 값은 남고,
 * 엔진은 「소득세법 시행령」 §166①1호 인가후 양도차익에서 그 값을 차감한다.
 *
 * ⚠️ 자본적지출·양도비는 **일반 입력 경로가 따로 있으므로** 이 술어의 대상이 아니다.
 */
export function postApprovalExpensesInScope(
  asset: Pick<AssetForm, "redevIsSuccessorMember">,
): boolean {
  return asset.redevIsSuccessorMember === "yes";
}

/**
 * 「증여자와 계속 같은 세대」 선언(`redevSuccessorGiftSameHousehold`)이 의미를 갖는 축인가 — ⑤ UI · ④ payload · ⑧ validate · 정리 patch 공용
 * (사전-2020-법령해석재산-0691).
 *
 * **완공APT + 승계조합원 + 취득원인 증여**일 때만이다. 엔진은 같은 조건(`isSuccessorMember` + `acquisitionCause === "gift"`)에서만 이 값을 읽는다
 * (`redevSuccessorGiftNotices` · 거주월수 leaf는 승계조합원만). 매매·상속 승계와 원조합원에는 증여자의 세대라는 사실이 없다.
 */
export function successorGiftHouseholdInScope(
  asset: Pick<AssetForm, "assetKind" | "redevSubject" | "redevIsSuccessorMember" | "acquisitionCause">,
): boolean {
  return (
    resolveRedevSubject(asset) === "apt" &&
    asset.redevIsSuccessorMember === "yes" &&
    asset.acquisitionCause === "gift"
  );
}

/**
 * 증여 승계의 종전주택 거주 통산이 **적용되는가** — 범위 안이고 선언이 「예」. 종전주택 거주 개월(`redevPriorHouseResidenceMonths`)은
 * 이 축에서만 승계조합원에게 읽힌다(그 밖의 승계는 종전주택 거주가 승계 전 타인의 거주다 — 서면-2019-부동산-4508).
 */
export function successorGiftHouseholdApplies(
  asset: Pick<AssetForm, "assetKind" | "redevSubject" | "redevIsSuccessorMember" | "acquisitionCause" | "redevSuccessorGiftSameHousehold">,
): boolean {
  return successorGiftHouseholdInScope(asset) && asset.redevSuccessorGiftSameHousehold === "yes";
}

/**
 * 증여 승계의 **세대 보유 통산이 적용되는가** — 같은 세대 = 「예」이고 증여자가 인가 전부터 종전주택을 보유한 원조합원 = 「예」
 * (계획서 `redev-successor-gift-holding.plan.md` Q-1 a · 엔진 `successorGiftHouseholdConsolidates`와 같은 축). ⑤ 시작일 칸 · ④ 세대 사실 전송 · ⑧ 공용.
 * 증여자 유형 질문 자체는 `successorGiftHouseholdApplies`일 때 묻는다.
 */
export function successorGiftHoldingConsolidationApplies(
  asset: Pick<AssetForm, "assetKind" | "redevSubject" | "redevIsSuccessorMember" | "acquisitionCause" | "redevSuccessorGiftSameHousehold" | "redevSuccessorGiftDonorHouseMember">,
): boolean {
  return successorGiftHouseholdApplies(asset) && asset.redevSuccessorGiftDonorHouseMember === "yes";
}

/**
 * 축이 바뀌어 **범위 밖으로 나간 재개발 필드**를 비우는 patch (2026-09-05 · 코드리뷰 Q20).
 *
 * ## 왜 필요한가 — 마이그레이션만으로는 세션 안에서 늦다
 *
 * `calc-wizard-asset-migrate.ts`가 같은 정리를 하지만 그것은 **저장값 재수화 시점**에만
 * 돈다. 사용자가 지금 축을 바꾸면(청산금 방향 수령→납부, 원조합원→승계조합원) 카드가
 * 화면에서 사라지는데 값은 남고, ⑧ validate가 그 값을 근거로 차단한다 —
 * **채울 칸 없는 영구 차단**이다(memory `feedback_ui_gate_removes_sole_input_path`).
 * 새로고침해야 정상화되는 상태가 된다.
 *
 * ⇒ 축을 쓰는 onChange가 **같은 patch 문장에서** 이 함수의 결과를 함께 편다.
 *   ⚠️ 두 키를 따로 patch하면 stale spread로 뒤엣것이 앞엣것을 덮는다
 *      (memory `feedback_multikey_patch_stale_spread_overwrite`).
 *
 * @param next 축 변경이 **이미 반영된** 자산 (`{ ...asset, ...patch }`)
 */
export function clearOutOfScopeRedevPatch(next: AssetForm): Partial<AssetForm> {
  const patch: Partial<AssetForm> = {};

  if (!exemptionAtApprovalInScope(next)) {
    if (next.redevExemptionEligibleAtApproval) patch.redevExemptionEligibleAtApproval = "";
  }
  /**
   * 🔴 **자기선언과 다른 술어를 쓴다** (P6-c-3). 입주권에서는 자기선언이 범위 안이지만
   *    (판정 메뉴 소유 — 지우면 안 된다) ③-c 카드는 렌더되지 않으므로 이 둘은 범위 밖이다.
   *    한 술어로 묶으면 둘 중 하나가 반드시 깨진다 — `postApprovalHousingUseInScope` 주석 참조.
   */
  if (!postApprovalHousingUseInScope(next)) {
    if (next.redevPostApprovalHousingUse) patch.redevPostApprovalHousingUse = "";
    if (next.redevPostApprovalHousingUseEndDate) patch.redevPostApprovalHousingUseEndDate = "";
    // ③-a 「단독 신고」 토글도 같은 축(완공APT · 청산금 수령 · 원조합원)에서만 렌더된다 — 남기면 끌 토글 없이 ⑧이 차단한다.
    if (next.redevReceiveOnlyMode === "yes") patch.redevReceiveOnlyMode = "";
  }
  if (!postApprovalExpensesInScope(next) && next.redevPostApprovalExpenses) {
    patch.redevPostApprovalExpenses = "";
  }
  if (!settlementOneHouseAtSaleInScope(next) && next.redevOneHouseAtSettlementSale) {
    patch.redevOneHouseAtSettlementSale = "";
  }
  // SR1225-33 — 날짜 축은 자산만으로 모른다. 날짜가 바뀌어 토글이 닫히면 ④ · ⑧이 `settlementSeparateApplies`로 거른다.
  if (!settlementOneHouseAtSaleInScope(next) && next.redevSettlementSeparate) {
    patch.redevSettlementSeparate = "";
  }
  /**
   * 증여 승계 선언(`redevSuccessorGiftSameHousehold`). 범위를 벗어나면 선언을 비우고, 「예」였다면 그 통산용으로 입력한 종전주택 거주 칸도 함께 비운다 —
   * 같은 칸이 원조합원의 종전주택 거주 입력이기도 해서(`redevPriorHouseResidenceMonths`), 남기면 원조합원으로 되돌린 뒤 이 값이 **조용히** 통산에 들어간다.
   */
  if (!successorGiftHouseholdInScope(next) && next.redevSuccessorGiftSameHousehold) {
    if (next.redevSuccessorGiftSameHousehold === "yes") {
      patch.redevPriorHouseResidenceMonths = "";
      patch.redevPriorResidenceStartDate = "";
      patch.redevPriorResidenceEndDate = "";
    }
    patch.redevSuccessorGiftSameHousehold = "";
  }
  // 증여자 유형 · 세대 보유 시작일 — 같은 세대 = 「예」인 증여 승계에서만 묻는다. 남기면 다시 「예」로 돌아왔을 때 옛 값이 조용히 실린다.
  const giftApplies = successorGiftHouseholdApplies({ ...next, ...patch });
  if (!giftApplies && next.redevSuccessorGiftDonorHouseMember) patch.redevSuccessorGiftDonorHouseMember = "";
  if ((!giftApplies || next.redevSuccessorGiftDonorHouseMember !== "yes") && next.redevSuccessorGiftHouseholdStartDate) {
    patch.redevSuccessorGiftHouseholdStartDate = "";
  }
  return patch;
}

/**
 * 「청산금 수령분 **단독 신고**」인가 — ④ API 변환·⑥ 사이드바 공용 술어 (C1-05).
 *
 * 이 모드에서는 **신고 단위가 청산금 수령액**이고 양도일이 소유권이전 고시일이다.
 * ④는 그 규칙대로 `transferPrice`를 바꿔 보내고 ⑦ 결과뷰도 같은 값을 표시하는데,
 * ⑥ 사이드바만 폼 원본(`actualSalePrice` = 계약 총액)을 읽어 자산 합계까지 그 값으로 채웠다
 * (실측 사이드바 1,200,000,000 vs ④ 300,000,000).
 *
 * ⚠️ **완공APT 전용이다** — 엔진의 receiveOnly 구현은 `computeAptReceive` 안에만 있어
 *    입주권(`subject === "right"`)에는 대응 산식이 없다. 가드 없이 양도가액만 바꾸면
 *    양도차익이 조용히 사라진다(`transfer-tax-api.ts`의 같은 주석 참조).
 * ⚠️ 승계조합원 입주권은 §166 페이로드 자체를 만들지 않으므로 대상이 아니다.
 */
export function isReceiveOnlyFiling(
  asset: Pick<
    AssetForm,
    "assetKind" | "redevSubject" | "redevReceiveOnlyMode" | "isSuccessorRightToMoveIn"
  >,
): boolean {
  const isRedevelopmentAsset =
    asset.assetKind === "redevelopment_apt" || asset.assetKind === "right_to_move_in";
  const isSuccessorRight =
    asset.assetKind === "right_to_move_in" && asset.isSuccessorRightToMoveIn === true;
  return (
    isRedevelopmentAsset &&
    !isSuccessorRight &&
    resolveRedevSubject(asset) === "apt" &&
    asset.redevReceiveOnlyMode === "yes"
  );
}

/**
 * ④가 폼 양도일 대신 싣는 날 — 자산 전부가 청산금 수령분 단독 신고면 첫 자산의 소유권이전 고시일 다음날. 아니면 null.
 * 함께 파는 자산이 있으면 묶음 양도일은 폼 값이다 — 첫 자산의 고시일로 바꾸면 다른 자산의 보유기간까지 끝난다.
 */
export function receiveOnlyTransferDateOf(assets: AssetForm[]): string | null {
  const first = assets[0];
  return first && isReceiveOnlyFiling(first) && first.redevSettlementSaleDate && assets.every((a) => isReceiveOnlyFiling(a))
    ? first.redevSettlementSaleDate
    : null;
}

/** 토지만 출자한 원조합원의 청산금 단독신고인가 — 다주택 중과가 걸리지 않는다(SR1225-34 · 엔진 `isLandContributedReceiveOnly`와 같은 사실의 폼 값). */
export function isLandContributedReceiveOnlyFiling(
  asset: Parameters<typeof isReceiveOnlyFiling>[0] & Pick<AssetForm, "redevIsSuccessorMember" | "redevOriginalAssetType">,
): boolean {
  return isReceiveOnlyFiling(asset) && asset.redevIsSuccessorMember !== "yes" && asset.redevOriginalAssetType === "land";
}

/**
 * 완공APT의 **§154① 거주기간을 재개발 카드의 분리 입력이 대신하는가** — ⑤ Step4 · ⑧ validate 공용
 * (2026-09-26 · OH-48).
 *
 * 엔진은 분리 입력이 있으면 그것을 §154① 판정과 §95② 표2에 **함께** 쓰고 Step4 값은 읽지 않는다
 * (`resolveAptResidenceMonths` — `lib/tax-engine/redevelopment-lthd.ts`). 그래서 이 술어가 참이면
 * ⑤는 Step4 거주 입력 대신 안내를 띄우고, ⑧은 보이지 않는 Step4 구간을 검증하지 않는다
 * (채울 칸 없는 영구 차단 방지 — memory `feedback_ui_gate_removes_sole_input_path`).
 *
 * 조건은 ④(`buildRedevelopmentPayload`)가 값을 **보내는 조건**과 엔진이 **읽는 조건**의 교집합이다:
 * - 승계조합원 — 신축주택 거주(`redevNewHouseResidenceMonths`)만 Step4 거주 입력을 대체한다(종전주택 거주는 승계 전 거주). 증여자와 계속
 *   같은 세대인 증여 승계의 종전주택 거주는 거기에 **더해질** 뿐 Step4 입력을 대체하지 않는다(`successorGiftHouseholdApplies`).
 * - 토지만 출자한 원조합원(#12) — 승계조합원과 같다. 멸실된 주택이 없어 통산할 종전주택 거주가 없고, 엔진 번역 leaf가
 *   신축주택 거주만 읽는다(`translateRedevAptForHousingJudgment`). 종전주택 거주 칸은 화면에도 없다.
 * - 그 밖의 원조합원 — 종전주택 또는 신축주택 거주 중 하나라도 있으면 분리 입력이다.
 */
export function redevSplitResidenceSupersedesStep4(
  asset: Pick<
    AssetForm,
    | "assetKind"
    | "redevSubject"
    | "redevIsSuccessorMember"
    | "redevOriginalAssetType"
    | "redevReceiveOnlyMode"
    | "redevPriorHouseResidenceMonths"
    | "redevNewHouseResidenceMonths"
  >,
): boolean {
  if (asset.assetKind !== "redevelopment_apt" || resolveRedevSubject(asset) !== "apt") return false;
  if (asset.redevIsSuccessorMember === "yes" || landContributedOriginalApt(asset)) return !!asset.redevNewHouseResidenceMonths;
  return !!asset.redevPriorHouseResidenceMonths || !!asset.redevNewHouseResidenceMonths;
}

/**
 * 완공APT §154① **보유 기산일**(= 거주 산입 시작일·「취득 당시」 조정대상지역 판정일) — ⑤ · ⑧ 공용
 * (2026-09-26 · OH-50 · OH-51).
 *
 * 승계조합원의 신축주택 취득시기는 **준공일(사용승인서 교부일)**이다 — 「소득세법 시행령」
 * §162①4호. 엔진도 그 날짜로 보유기간·조정대상지역을 판정한다
 * (`transfer-tax-redevelopment-apt-exemption.ts`). 국세청 서면-2019-부동산-4508(2022.12.06):
 * 「보유기간은 해당 주택의 취득일(준공인가증 교부일)부터 계산하는 것으로 멸실 전 거주기간을
 * 통산하지 아니함」. 원조합원은 종전주택 취득일이 그대로다(§154⑧1호 통산).
 *
 * 준공일이 비어 있으면 입주권 취득일을 돌려준다 — 그 상태는 ⑧(`validateRedevelopmentAsset`)이
 * 「준공일을 입력하세요」로 먼저 막는다.
 */
export function redevAptHoldingStartDate(
  asset: Pick<
    AssetForm,
    | "assetKind"
    | "redevSubject"
    | "redevIsSuccessorMember"
    | "redevCompletionDate"
    | "acquisitionDate"
    | "redevOriginalAssetType"
    | "redevReceiveOnlyMode"
  >,
): string {
  const isSuccessorApt =
    asset.assetKind === "redevelopment_apt" &&
    resolveRedevSubject(asset) === "apt" &&
    asset.redevIsSuccessorMember === "yes";
  // #12 — 토지만 출자한 원조합원 신축주택의 「취득 당시」도 사용승인서 교부일이다(엔진 `redevAptJudgmentAcquisitionDate`와 같은 축).
  const isLandApt = landContributedOriginalApt(asset);
  return (isSuccessorApt || isLandApt) && asset.redevCompletionDate ? asset.redevCompletionDate : asset.acquisitionDate;
}

/**
 * MHS2612-MS-20 (Q-2 · O-39) — 12의2·구 12호 「법 §95④ 보유기간」 기산일의 **클라이언트 leaf** (한시배제 창 게이트 5곳 공용).
 * 엔진 `redevSurchargeDates`(`holdingStart`)와 같은 규칙이다 — 승계조합원은 준공일, 토지만 출자한 원조합원은 준공일이되 세대원 건물 출자 통산(#12)을
 * 선언했고 건물 취득일 ≤ 인가일이면 그 건물 취득일. 승계·토지 출자가 아니면(주택 출자 · 일반) `undefined` — 호출부가 행 취득일을 쓴다.
 *
 * 기존 `redevAptHoldingStartDate`는 이 게이트에 쓰지 않는다 — #12를 읽지 않아 선언해도 준공일을 돌려주고, 준공일이 비면 `acquisitionDate`(토지 취득일)로 떨어진다.
 * 준공일이 비면 **undefined**를 돌려주고 토지 취득일로 대신하지 않는다(그 입력은 ⑧이 막는다) — undefined면 한시 유예로 보지 않는다(「모름 = 혜택 불성립」).
 */
export function redevSurchargeHoldingStartDate(
  asset: Parameters<typeof redevAptHoldingStartDate>[0] &
    Pick<AssetForm, "redevHouseholdBuildingCarryover" | "redevHouseholdBuildingAcquisitionDate" | "redevApprovalDate">,
): string | undefined {
  const isSuccessorApt =
    asset.assetKind === "redevelopment_apt" && resolveRedevSubject(asset) === "apt" && asset.redevIsSuccessorMember === "yes";
  if (isSuccessorApt) return asset.redevCompletionDate || undefined;
  if (!landContributedOriginalApt(asset)) return undefined;
  const building = asset.redevHouseholdBuildingAcquisitionDate;
  if (householdBuildingCarryoverApplied(asset) && building && (!asset.redevApprovalDate || building <= asset.redevApprovalDate) && asset.redevCompletionDate) {
    return building;
  }
  return asset.redevCompletionDate || undefined;
}

/**
 * MHS2612-MS-20 (O-38 · O-51) — 토지 출자 완공APT의 **단기세율(§104②) 기산이 준공일인가**의 클라이언트 leaf. 엔진 가드(`redevBasisUsed`)와 같은 사실 —
 * 상속(피상속인 취득일 입력 · 수유자 제외)·이월과세는 §104② 단서(1호·2호) 날짜가 먼저라 준공일로 덮지 않는다(O-51 현행 유지).
 * 화면은 엔진보다 먼저 말하지 않는다 — 이 갈래에서는 「준공일부터 단기세율」을 쓰지 않는다. 표시 전용(store에 쓰지 않는다).
 */
export function redevShortRateStartsAtCompletion(
  asset: Pick<AssetForm, "acquisitionCause" | "decedentAcquisitionDate" | "nonHeirBequest">,
): boolean {
  if (asset.acquisitionCause === "carryover_gift") return false;
  if (asset.acquisitionCause === "inheritance" && !!asset.decedentAcquisitionDate && asset.nonHeirBequest !== true) return false;
  return true;
}

/** 이 양도 행이 재개발 12의2 기산 갈래(승계 · 토지 출자)인가 — 이월과세·주택 출자는 해당하지 않는다(엔진 `redevSurchargeDates`가 undefined). */
export function isRedevSurchargeHoldingBranch(
  asset: Parameters<typeof redevSurchargeHoldingStartDate>[0] & Pick<AssetForm, "acquisitionCause">,
): boolean {
  if (asset.assetKind !== "redevelopment_apt" || asset.acquisitionCause === "carryover_gift") return false;
  return (resolveRedevSubject(asset) === "apt" && asset.redevIsSuccessorMember === "yes") || landContributedOriginalApt(asset);
}

/**
 * **토지만 출자한 원조합원**의 완공APT인가 — 「소득세법 시행령」 §154① 보유기간을 **사용승인서 교부일**부터 세는 축
 * (G3-4 · ⑤ UI · ④ payload · ⑧ validate 공용).
 *
 * 주택을 출자한 원조합원은 §154⑧1호 「멸실되어 재건축한 주택」 통산이라 종전주택 취득일이 기산일이지만, 토지만
 * 출자했으면 멸실된 주택이 없어 통산 대상이 없고 신축주택 취득시기는 사용승인서 교부일이다(영 §162①4호 ·
 * 서면-2022-부동산-1616). 엔진 술어는 `isLandContributedOriginalApt`(`one-house/redev-apt-judgment-input.ts`)다 —
 * 이 함수는 그 입력(준공일)을 **받을 수 있는 폼 상태**를 같은 모양으로 가른다.
 *
 * 청산금 수령 단독신고(`receiveOnlyMode`)는 신축주택을 양도하지 않아 제외한다(엔진도 그 판정을 겹치지 않는다).
 */
export function landContributedOriginalApt(
  asset: Pick<
    AssetForm,
    | "assetKind"
    | "redevSubject"
    | "redevIsSuccessorMember"
    | "redevOriginalAssetType"
    | "redevReceiveOnlyMode"
  >,
): boolean {
  return (
    asset.assetKind === "redevelopment_apt" &&
    resolveRedevSubject(asset) === "apt" &&
    asset.redevIsSuccessorMember !== "yes" &&
    asset.redevOriginalAssetType === "land" &&
    asset.redevReceiveOnlyMode !== "yes"
  );
}

/**
 * **주택을 출자한 원조합원**의 완공APT인가 — 종전주택이 그대로 연장된 축(§154⑧1호 통산 · 엔진은 승계·토지 출자가 아닌 완공APT를
 * 종전주택 취득일 기준으로 번역한다 — `redev-apt-judgment-input.ts`).
 *
 * 증여받은 종전주택으로 원조합원이 된 경우 일반 주택과 같은 「증여자와 계속 같은 세대」 사실을 묻는 축이다
 * (`giftHouseholdFactVisible` — 계획서 `redev-apt-gift-household-fact.plan.md` Q-1 a · 서면인터넷방문상담4팀-2069).
 * 청산금 수령 단독신고는 신축주택을 양도하지 않아 제외한다.
 */
export function houseContributedOriginalApt(
  asset: Pick<AssetForm, "assetKind"> &
    Partial<Pick<AssetForm, "redevSubject" | "redevIsSuccessorMember" | "redevOriginalAssetType" | "redevReceiveOnlyMode">>,
): boolean {
  return (
    asset.assetKind === "redevelopment_apt" &&
    resolveRedevSubject({ assetKind: asset.assetKind, redevSubject: asset.redevSubject ?? "" }) === "apt" &&
    asset.redevIsSuccessorMember !== "yes" &&
    asset.redevOriginalAssetType !== "land" &&
    asset.redevReceiveOnlyMode !== "yes"
  );
}

export interface RedevMemberFormScope {
  /** 자산-수준 준공일(`redevCompletionDate`) — 비어 있을 수 있다 */
  completionDate: string;
  /** 주택 출자 원조합원 — 재개발 변형(분모 = 종전주택 취득 당시 기준시가)이 자산 사실에서 정해진다 */
  houseContributed: boolean;
  /** 준공일 칸을 감면 패널이 보이는가(주택 출자 원조합원 — 재개발 카드에 그 칸이 없다) */
  completionFieldInPanel: boolean;
}

/**
 * §99·§99의3 **조합원 갈래** 화면·④·⑧ 범위 — 완공APT(청산금 수령 단독신고 제외). 엔진 `redevMemberNewHouseOf`와 같은 술어 (NH-36).
 *
 * 조합원이 받은 신축주택은 「자기가 건설한 주택(조합원 취득 포함)」 갈래라 기간·고가주택 기준일·5년 기산일이 준공일(사용승인·사용검사일)이다
 * (서면인터넷방문상담4팀-2145). 주택을 출자한 원조합원이면 재개발 변형이 자산 사실에서 정해진다(NH-32).
 * `completionFieldInPanel` — 준공일 칸이 재개발 카드에 없는 축(주택 출자 원조합원)이라 감면 패널이 그 칸을 보인다.
 */
export function redevMemberNewHouseScope(
  asset: Pick<
    AssetForm,
    "assetKind" | "redevSubject" | "redevIsSuccessorMember" | "redevOriginalAssetType" | "redevReceiveOnlyMode" | "redevCompletionDate"
  >,
): RedevMemberFormScope | undefined {
  if (asset.assetKind !== "redevelopment_apt" || resolveRedevSubject(asset) !== "apt" || asset.redevReceiveOnlyMode === "yes") return undefined;
  const houseContributed = houseContributedOriginalApt(asset);
  return { completionDate: asset.redevCompletionDate, houseContributed, completionFieldInPanel: houseContributed };
}

/**
 * 완공APT **준공일(사용승인서 교부일)** 입력(`redevCompletionDate`)이 의미를 갖는 축인가 — ⑤ · ④ · ⑧ 공용 (G3-4).
 *
 *  · 승계조합원 — 취득시기·보유기간·세율 기산일(영 §162①4호 · 사전-2019-법령해석재산-0649)
 *  · 토지만 출자한 원조합원 — §154① 비과세 보유기간 기산일(`landContributedOriginalApt`)
 *
 * 범위 밖이면 ④가 보내지 않는다 — 입력칸이 화면에서 사라진 뒤 남은 값이 엔진 판정을 바꾸지 않게 한다.
 */
export function redevCompletionDateInScope(
  asset: Pick<
    AssetForm,
    | "assetKind"
    | "redevSubject"
    | "redevIsSuccessorMember"
    | "redevOriginalAssetType"
    | "redevReceiveOnlyMode"
  >,
): boolean {
  // 승계조합원은 종전 동작을 그대로 둔다 — ⑫가 자산 종류·축과 무관하게 `isSuccessorMember === true`면 준공일을 필수로
  // 요구하므로(`refinePrimaryAcquisitionInputs`) ④가 종류로 걸러 보내지 않으면 400이 난다.
  if (asset.redevIsSuccessorMember === "yes") return true;
  return landContributedOriginalApt(asset);
}

/**
 * MHS2612-MS-20 (P-03-h) — ⑧ 준공일 > 양도일. ④가 준공일을 싣는 범위(`redevCompletionDateInScope` ∨ 주택 출자 원조합원)의 완공APT만 본다.
 * 청산금 수령 단독신고는 신축주택을 양도하지 않아 제외한다(⑫ `refinePrimaryAcquisitionInputs`·`refineCompanionRedevCompletion`과 같은 술어 `redevCompletionAfterTransfer`).
 */
export function redevCompletionAfterTransferInScope(
  asset: Parameters<typeof redevCompletionDateInScope>[0] & Parameters<typeof houseContributedOriginalApt>[0] & Pick<AssetForm, "redevCompletionDate">,
  transferDate: string | undefined,
): boolean {
  return (
    asset.assetKind === "redevelopment_apt" &&
    resolveRedevSubject(asset) === "apt" &&
    asset.redevReceiveOnlyMode !== "yes" &&
    (redevCompletionDateInScope(asset) || houseContributedOriginalApt(asset)) &&
    redevCompletionAfterTransfer(asset.redevCompletionDate, transferDate)
  );
}

/**
 * **세대원 건물 출자 통산**(`redevHouseholdBuildingCarryover`·`…AcquisitionDate`·`…ResidenceMonths`)이 의미를 갖는 축인가 — ⑤ · ④ · ⑧ 공용 (#12).
 *
 * 토지만 출자한 원조합원 완공APT(`landContributedOriginalApt`)뿐이다. 범위 밖이면 ④가 보내지 않는다(칸이 사라진 뒤 남은 값이 엔진 판정을 바꾸지 않게).
 */
export function householdBuildingCarryoverInScope(
  asset: Parameters<typeof landContributedOriginalApt>[0],
): boolean {
  return landContributedOriginalApt(asset);
}

/** 세대원 건물 출자 통산을 **적용 중**인가 — 범위 안 ∧ 선언 「예」 */
export function householdBuildingCarryoverApplied(
  asset: Parameters<typeof landContributedOriginalApt>[0] & Pick<AssetForm, "redevHouseholdBuildingCarryover">,
): boolean {
  return householdBuildingCarryoverInScope(asset) && asset.redevHouseholdBuildingCarryover === "yes";
}

/**
 * I-8 ⑧ — 승계조합원 완공APT의 거주 **개월 수**가 준공일~양도일 개월 수를 넘는가(⑫ 미러:
 * `refinePrimaryAcquisitionInputs`). 넘으면 그 상한, 아니면 null.
 *
 * 상한·근거는 엔진 leaf `successorAptMaxResidenceMonths`. 준공일·양도일이 없으면 판정하지 않는다
 * (준공일 누락은 `validateRedevelopmentAsset`이 먼저 막는다).
 */
export function successorAptResidenceOverflow(
  asset: Pick<
    AssetForm,
    | "assetKind"
    | "redevSubject"
    | "redevIsSuccessorMember"
    | "redevCompletionDate"
    | "redevOriginalAssetType"
    | "redevReceiveOnlyMode"
  >,
  transferDate: string | undefined,
  months: number,
): number | null {
  if (asset.assetKind !== "redevelopment_apt" || resolveRedevSubject(asset) !== "apt") return null;
  // 승계조합원 + (#12) 토지만 출자한 원조합원 — 둘 다 보유기간이 사용승인일부터라 준공 전 거주는 보유기간 중 거주가 아니다.
  if (asset.redevIsSuccessorMember !== "yes" && !landContributedOriginalApt(asset)) return null;
  const completion = toOptionalDate(asset.redevCompletionDate);
  const transfer = toOptionalDate(transferDate);
  if (!completion || !transfer) return null;
  const max = successorAptMaxResidenceMonths(completion, transfer);
  return months > max ? max : null;
}

/** I-8 — ⑧ 두 지점(재개발 카드 개월 칸 · Step4 개월 직접 입력)이 같은 문장을 쓴다. */
export function successorAptResidenceOverflowMessage(
  label: string,
  months: number,
  max: number,
  completionDate: string,
  /** 어느 축인가 — 승계조합원(종전) · 토지만 출자한 원조합원(#12). 종전 호출부는 생략한다. */
  subjectLabel: string = "승계조합원 신축주택",
): string {
  return (
    `${label}: ${subjectLabel} 거주기간 ${months}개월이 준공일(${completionDate})부터 양도일까지의 ` +
    `${max}개월을 넘습니다. 준공 전 거주는 보유기간 중 거주기간이 아닙니다 (소득세법 시행령 §162①4호 · ` +
    `서면-2019-부동산-4508). 사용승인 전에 사실상 사용하거나 임시사용승인을 받았다면 그 날을 준공일에 입력하세요 ` +
    `(같은 호 단서).`
  );
}
