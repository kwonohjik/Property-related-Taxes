/**
 * ④ 주택수 판정 입력(세대 보유 주택 목록·감면주택 제외·양도 주택 자체 배제특례)의 **노출 술어**.
 *
 * ## 왜 leaf인가 — 「빈 행 + 주택수 축소」가 탈출 불가였다 (2026-09-07 대장 재대조)
 *
 * ⑤는 `isHousingLike && 세대주택수 ≥ 2`에서만 이 위젯들을 렌더하는데,
 * ⑧은 **배열에 행이 있으면** 무조건 검증한다. 그래서
 *
 *   1. 주택 목록에 행을 추가하고 취득일을 비운 채
 *   2. 세대 보유 주택 수를 1채로 낮추면
 *
 * 위젯이 사라지고 그 행만 `form.houses`에 남아 「보유 주택 1: 취득일을 입력하세요」로
 * 1단계가 막힌다 — **그 행을 지울 화면이 없다**.
 *
 * ## ⑧을 건드리지 않는다 — 그 skip은 이미 한 번 걷어낸 것이다
 *
 * `transfer-tax-validate.ts`의 두 블록은 종전에 `surchargeSuppressed`면 검증을 건너뛰었는데,
 * ④가 값을 그대로 전송하므로 **창 밖에서 입력한 뒤 양도일을 창 안으로 옮기면 무검증 통과**가
 * 되는 비대칭이 생겨 D4-03에서 제거됐다. 여기서 다시 게이트를 넣으면 그 결함이 되살아난다.
 *
 * ⇒ 고칠 곳은 **⑤ 렌더 게이트**다. 「값이 남아 있으면 그 값을 고칠 화면도 남는다」로 넓힌다.
 *   컴패니언 NBL 「접기」가 복귀 버튼을 함께 지우던 것과 같은 처방이다.
 */
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { isHousingLike, usesHouseCountRoster } from "@/lib/calc/housing-like-asset";
import { legacyOutsideCapitalUndated } from "@/lib/calc/legacy-outside-capital";
import { householdFactsAssetOf } from "@/lib/calc/household-facts-asset";
import { housingPlusRightsAtTransfer } from "@/lib/calc/household-house-count";
import { cardRentalSurchargeHouseCount } from "@/lib/calc/card-rental-house-count";
import { buildPresaleRightsPayload } from "@/lib/calc/presale-rights-payload";
import { mapPresaleRightsToEngine } from "@/lib/api/transfer-route-multi-house";
import { canDeclareRentalHousingException } from "@/lib/calc/rental-housing-exception-scope";
import { asksBuildingOwnerHousehold } from "@/lib/calc/self-owns-scope";
import type { PresaleRight } from "@/lib/tax-engine/types/multi-house-surcharge.types";
import type { SoleHouseFacts } from "@/lib/tax-engine/long-residence-basic-deduction";

/**
 * MHS2612-N1 — 양도 주택 자체 배제 섹션 4종 게이트의 「주택 + 양도일 현재 보유 권리 수」.
 * 주택 1 + 조합원입주권·분양권 1은 영 §167의11①2호, 합 3 이상은 §167의4③2호가 같은 배제 호를 준용한다.
 * 기준 자산은 세대 기준 자산(`householdFactsAssetOf`) — 한시 유예 게이트(`gracePeriodInScope`)와 같은 술어다.
 * SR1225-10 — §155⑳ 카드의 임대 호도 중과 주택 수에 든다. 카드만 적은 세대가 1로 세어져 네 섹션이 모두 닫혔다.
 */
export function housingPlusRightsOfForm(
  form: Pick<TransferFormData, "householdHousingCount" | "presaleRights" | "transferDate" | "assets" | "assetSplitMode" | "houses">,
): number {
  const primary = householdFactsAssetOf(form.assets, form.assetSplitMode);
  return housingPlusRightsAtTransfer(form, primary?.assetKind) + cardRentalSurchargeHouseCount(form);
}

/**
 * 양도일 현재 보유한 분양권 · 조합원입주권을 엔진 입력으로 옮긴 것(④ payload · ⑭ 매퍼 그대로) — «실제 1주택»을 엔진과 같은 술어(`isHouseCountedRight`)로 볼 때 쓴다.
 * 위 `housingPlusRightsOfForm`은 질문을 넓게 여는 수라 주택 수에 들어가지 않는 권리(2021.1.1. 전 취득 분양권)까지 센다.
 */
export function heldRightsForEngine(form: Pick<TransferFormData, "presaleRights" | "transferDate" | "assets" | "assetSplitMode">): PresaleRight[] {
  const kind = householdFactsAssetOf(form.assets, form.assetSplitMode)?.assetKind;
  if (!kind) return [];
  // 와이어 payload는 enum 칸을 string으로 넓게 들고 있다(⑫가 검증) — 매퍼 입력 타입으로 단언한다.
  const payload = buildPresaleRightsPayload(kind, form.presaleRights ?? []) as Parameters<typeof mapPresaleRightsToEngine>[0];
  return mapPresaleRightsToEngine(payload, form.transferDate) ?? [];
}

/** 엔진 `isNotSoleHouse`가 읽는 자산 카드의 사실 — 노출 술어는 ④와 같다(§155⑳ 선언은 첫 자산의 것만 엔진에 닿는다). */
export function soleHouseFactsOfCard(form: Pick<TransferFormData, "assets">, assetIndex: number): SoleHouseFacts {
  const asset = form.assets[assetIndex];
  return {
    ...(canDeclareRentalHousingException(asset.assetKind, assetIndex) ? { rentalHousingException: asset.rentalHousingException } : {}),
    ...(asksBuildingOwnerHousehold(asset) ? { selfOwns: "land_only", buildingOwnerSameHousehold: asset.buildingOwnerSameHousehold } : {}),
  };
}

/** 주택수 판정 입력에 **이미 담긴 데이터**가 있는가 — 있으면 지울 화면도 있어야 한다. */
export function houseCountInputsHaveData(form: TransferFormData): boolean {
  return (
    (form.houses?.length ?? 0) > 0 ||
    (form.specialHouseExclusions?.length ?? 0) > 0 ||
    (form.presaleRights?.length ?? 0) > 0
  );
}

/**
 * 비한시배제 분기의 ④ 주택수·중과 판정 **섹션**을 렌더하는가.
 *
 * 종전 조건(`primaryKind === "housing"` 또는 `isHousingLike && ≥2채`)을 **그대로 유지**하고
 * 「담긴 데이터가 있으면」을 OR로 더한다 — 넓히기만 하므로 기존 노출은 하나도 줄지 않는다.
 * 섹션 안의 세대 보유 주택 목록은 `houseRosterRendered`가 따로 정한다.
 *
 * 🔴 PR-B(2026-10-05) — 무조건절을 `primaryKind === "housing"`에서
 *    `isOneHouseExemptionAsset`(housing·redevelopment_apt)로 넓힌다. redevelopment_apt에서
 *    「1/2/3+」 스칼라 버튼을 없애고(Step4.tsx) housing과 같은 명부-필수 UX로 바꾸면, 이 무조건절이
 *    없으면 **스칼라를 2로 올릴 버튼 자체가 없어** 이 섹션(명부를 채울 유일한 화면)을 열 방법이
 *    사라진다(닭-달걀, `houseRosterRendered` 주석과 같은 구조).
 *
 * 🔴 PR-C(2026-10-05) — `right_to_move_in`도 같은 이유로 `usesHouseCountRoster`에 포함한다.
 *    입주권도 「1/2/3+」 버튼을 없애고 명부-필수 UX로 바꾸므로 같은 닭-달걀이 생긴다(계획서 §4-3).
 */
export function houseCountInputsVisible(
  form: TransferFormData,
  primaryKind: string | undefined,
): boolean {
  if (houseCountInputsHaveData(form) || legacyOutsideCapitalUndated(form, primaryKind)) return true;
  const count = parseInt(form.householdHousingCount || "1", 10);
  if (isHousingLike(primaryKind ?? "") && count >= 2) return true;
  return usesHouseCountRoster(primaryKind);
}

/**
 * 세대 보유 주택 목록(`HouseCountExemptionInputs` — 명부·감면주택·명부 안 분양권)을 렌더하는가.
 * 한시배제 창 **안팎이 같은 술어**를 쓰고, ② 섹션의 분양권 목록은 이 술어의 **부정**일 때만 연다.
 *
 * 🔴 S1 후속(`docs/00-pm/transfer-count-exclusion-hidden-roster.plan.md` F-2·F-3):
 *   - 창 밖 분기는 섹션 게이트만 넓히고(09-07) 안쪽 목록 게이트는 `≥2채` 그대로여서, 행이 남아 있어도
 *     목록이 숨었다 — 보이지 않는 행이 ④에 실리고 ⑧에 걸렸다.
 *   - 창 안 분기는 분양권만 있어도 목록을 열어 ② 섹션 분양권 목록과 **두 벌**이 떴다(같은 배열을
 *     두 컴포넌트가 patch). 분양권은 ② 목록이 이미 고칠 화면이므로 목록을 여는 값에서 뺀다 —
 *     넣으면 ②에서 입력하는 순간 그 위젯이 ④로 옮겨 간다.
 *
 * 🔴 명부 필수화(PR-1, 2026-10-05) — `"housing"`은 **항상 열린다**(`houseCountInputsVisible`의
 *    마지막 분기와 같은 무조건 절). 종전엔 스칼라 버튼으로 "2채"를 선언해야 이 목록이 열렸는데,
 *    그 버튼을 없앴다(Q-6) — 스칼라로 열 수 없으면 명부에 **첫 행을 추가할 화면 자체가 없어진다**
 *    (닭-달걀: 명부가 0행이라 안 열리고, 안 열려서 행을 못 넣는다).
 *
 * 🔴 PR-B(2026-10-05) — `redevelopment_apt`도 같은 무조건절로 넓힌다(명부 필수화 대상 확대,
 *    `isOneHouseExemptionAsset`). `right_to_move_in`·`presale_right`(나머지 `isHousingLike` 2종)는
 *    버튼이 그대로 있어 영향 없다(PR-C 범위).
 *
 * 🔴 PR-C(2026-10-05) — `right_to_move_in`도 `usesHouseCountRoster`로 들어온다(계획서 §4-3).
 *    `presale_right`(나머지 `isHousingLike` 1종)만 버튼이 그대로 있어 영향 없다(Q-11, 범위 밖).
 */
export function houseRosterRendered(form: TransferFormData, primaryKind: string | undefined): boolean {
  if ((form.houses?.length ?? 0) > 0 || (form.specialHouseExclusions?.length ?? 0) > 0) return true;
  // ⑧이 막는 옛 세대 단위 §155⑧ 값의 삭제 안내가 이 목록(`HousesListSection`)에 있다 — 분양권 양도 · 세대 1채에서도 연다.
  if (legacyOutsideCapitalUndated(form, primaryKind)) return true;
  if (usesHouseCountRoster(primaryKind)) return true;
  return isHousingLike(primaryKind ?? "") && parseInt(form.householdHousingCount || "1", 10) >= 2;
}

/**
 * 「양도 주택 자체 중과배제 특례」(§167의3①4·5·6·8·8의2호) 섹션을 렌더하는가.
 *
 * ⚠️ 기준은 **주택+권리 수 2 이상**이다(재검증 S14b-2 · MHS2612-N1). 종전에는 3채였다 — 「양도 주택 3주택+ 전용」으로 알았기 때문이다.
 *    그러나 2주택은 「소득세법 시행령」 §167의10①2호가 「제167조의3제1항제2호부터 제8호까지 및 제8호의2 중 어느 하나에
 *    해당하는 주택」을 중과 대상에서 빼므로(준용), 엔진도 `effectiveHouseCount >= 2`에서 판정한다
 *    (`multi-house-surcharge-exclusion.ts` — F-7). 3으로 두면 2주택 사용자는 **선언할 화면이 없고**(세대 주택 수는 명부 파생
 *    읽기 전용이라 올릴 수도 없다) 중과가 그대로 붙는다. 형제 게이트(`sellingHouseLongTermRentalVisible`)와 같은 기준이다.
 *
 * ⑧(`transfer-tax-validate.ts`)은 `sellingHouseExclusion`의 토글이 켜져 있으면 기간(년)을
 * 무조건 요구한다. 주택수를 1채로 낮추면 그 토글을 끌 화면이 사라져 같은 dead-end가 된다.
 */
export function sellingHouseExclusionVisible(form: TransferFormData): boolean {
  const se = form.sellingHouseExclusion;
  if (se?.isEmployeeHousing || se?.isDayCareCenter) return true;
  // MHS2612-N1 — 주택 + 권리 수(영 §167의11①2호·§167의4③2호).
  return housingPlusRightsOfForm(form) >= 2;
}

/**
 * 「양도 주택 2주택 전용 배제 특례」 섹션(§167의10①3호·7호)을 렌더하는가.
 *
 * 그 두 호는 **유효 주택 수가 2채**일 때만 성립한다(`effectiveHouseCount === 2`). 유효 주택 수는 §167의10① 괄호가
 * 주택 수에서 빼는 1호·12호 주택(지방 저가주택 등 — DB 규칙이 필요해 클라이언트에서 셀 수 없다)을 뺀 값이라
 * 세대 보유 주택 수 이하다. 그래서 기준은 「스칼라 `=== 2`」가 아니라 **「스칼라 `>= 2`」**다(재검증 S14b-2 짝 결함) —
 * 종전에는 불산입 주택이 낀 3채 세대(유효 2채)가 이 칸을 열 수 없어 소송·부득이 취득 선언이 막혔다
 * (실측 299,816,000 → 141,966,000). 유효 3채 이상이면 엔진이 이 칸을 읽지 않는다 — 안내문이 그 조건을 밝힌다.
 * 토글이 켜져 있으면 주택수와 무관하게 남긴다 — 끌 화면이 사라지면 ⑧의 부속값 요구가 막다른 길이 된다.
 */
export function sellingHouseTwoHouseExclusionVisible(form: TransferFormData): boolean {
  const se = form.sellingHouseExclusion;
  if (se?.isUnavoidableReason || se?.isLitigationHousing) return true;
  // MHS2612-N1 — 주택 + 권리 수(영 §167의11①2호·§167의4③2호).
  return housingPlusRightsOfForm(form) >= 2;
}

/**
 * 「양도 주택이 장기임대주택인 경우」 섹션(§167의3①2호)을 렌더하는가.
 *
 * ⚠️ 기준은 **주택+권리 수 2 이상**이다(MHS2612-N1) — 위 3주택+ 게이트와 다르다. 2호는 2주택에서도 §167의10①2호가
 *    「제167조의3제1항제2호부터 제8호까지」를 준용해 성립하고, 엔진도 `effectiveHouseCount >= 2`
 *    에서 판정한다(`multi-house-surcharge-exclusion.ts`). 3으로 좁히면 2주택 사용자가
 *    **선언할 화면을 잃는다**.
 *
 * 켜져 있으면 주택수와 무관하게 남긴다 — 다른 두 게이트와 같은 이유(끌 화면이 사라지면
 * 그 선언을 되돌릴 길이 없다).
 */
export function sellingHouseLongTermRentalVisible(form: TransferFormData): boolean {
  if (form.sellingHouseExclusion?.longTermRental?.isLongTermRental) return true;
  // MHS2612-N1 — 주택 + 권리 수(영 §167의11①2호·§167의4③2호).
  return housingPlusRightsOfForm(form) >= 2;
}
