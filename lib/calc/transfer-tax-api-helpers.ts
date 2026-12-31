/**
 * 양도소득세 API 변환 헬퍼 — toEngineReductions + buildAssetPayload (companionAssets용)
 * transfer-tax-api.ts 800줄 정책에 따라 분리.
 */

import { buildAppurtenantExcessFacts } from "./appurtenant-excess-facts";
import { parseAmount } from "@/lib/calc/number-parse";
import { sec164LandAreaField } from "./transfer-163-9-base-date";
import { exprCompensationSendGates } from "./transfer-tax-validate-expropriation";
import { applyRatio } from "@/lib/tax-engine/tax-utils";
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";
import {
  isExprValuationEligibleAssetKind,
  isAuctionEligibleAssetKind,
  isHousingExprEligibleAssetKind,
  isSplitLandExprEligibleAssetKind,
} from "@/lib/tax-engine/expropriation-scope";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { soleSplitRightJudgmentFacts } from "./sole-split-right-judgment-facts";
import { bgShareOwnAcquisitionFields } from "./bg-share-own-acquisition";
import { bgShareOwnAcquisitionActive } from "./bg-share-own-acquisition";
import { commercialShareObjectFieldsOf } from "./commercial-share-object-fields";
import { mixedUseShareObjectFieldsOf } from "./mixed-use-share-object-fields";
import { mixedBgShareObjectFieldsOf } from "./mixed-use-share-object-fields";
import { BG_SHARE_STD_TRANSFER_KINDS } from "./bg-share-own-acquisition";
import { deriveMemberRightsValue } from "./burdened-gift-right-valuation";
import { meetsSurchargeSuspensionHolding } from "@/lib/tax-engine/tax-utils";
import {
  isWithinSurchargeSuspensionWindow,
  TEMP_TWO_HOUSE_ACCEPTED_PROVISO_REASONS,
  RENTAL_RESIDENCE_PROVISO_REASONS,
} from "@/lib/tax-engine/legal-codes/transfer";

/**
 * 다주택 중과 한시배제(소득세법 시행령 §167의3①12의2·§167의10①12의2) 여부 —
 * 양도일 ∈ [2022-05-10, 2026-05-09] AND 양도 주택 보유기간 2년 이상(§95④).
 * true면 중과 전면배제(일반세율) → UI ④ 섹션 숨김 + 해당 검증 skip(양쪽 단일 술어).
 * 엔진 determineMultiHouseSurcharge의 배제 조건(양도일 윈도우 + §95④ 보유기간 2년 — `meetsSurchargeSuspensionHolding`,
 * 초일 산입 · E-11)과 **같은 함수**다.
 */
export function isMultiHouseSurchargeSuppressed(
  transferDate: string | undefined | null,
  acquisitionDate: string | undefined | null,
): boolean {
  if (!isWithinSurchargeSuspensionWindow(transferDate) || !transferDate || !acquisitionDate)
    return false;
  const t = toOptionalDate(transferDate);
  const a = toOptionalDate(acquisitionDate);
  return t !== undefined && a !== undefined && meetsSurchargeSuspensionHolding(a, t);
}

/** §154① 단서 카드 노출 맥락 — 1주택 / 일시적 2주택 / §155 의제 2주택 이상(합가·⑥⑦⑧ — V-F4) / §155⑳ 거주주택 / 미노출. */
export type ProvisoMode = "one_house" | "temporary_two_house" | "deemed_one_house" | "rental_residence" | null;

/**
 * §154① 단서 카드 노출 여부 + 맥락(mode) 단일 파생.
 * 1주택 → one_house. 2주택+일시적특례 → temporary_two_house(§155① 준용). 2주택 이상 + §155 의제 선언 → deemed_one_house
 * (§155④⑤⑥⑦⑧도 「1세대1주택으로 보아」·「1개의 주택을 소유하고 있는 것으로 보아 제154조제1항을 적용」 — V-F4 Q-M1 (a)).
 * 2주택 이상 + §155⑳ 거주주택 특례 선언 → rental_residence(⑳ 본문도 「1개의 주택을 소유하고 있는 것으로 보아 제154조제1항을 적용」 —
 * 단서가 보유 2년만 푼다, `rental-residence-holding-proviso.plan.md` D-6). 그 외(순수 다주택·대체주택) → 숨김.
 * UI(Step4 렌더·배치)·API 조립·validation이 이 단일 함수를 공유(mirror-pattern).
 */
export function provisoGate(args: {
  isOneHousehold: boolean;
  isHousing: boolean;
  /**
   * 🔑 **이미 해석된 주택 수**(Q-8 · P7-2). 종전에는 `string` 스칼라를 받아 여기서 파싱했다.
   *
   * 이 leaf는 ⑤(Step4 렌더)·④(API 조립)·⑧(validate)이 **함께** 쓰는 3중 패턴 지점이라,
   * 여기서 스칼라를 읽으면 셋이 동시에 명부를 못 본다. 타입을 `number`로 바꿔
   * **컴파일러가 호출부를 전부 찾게** 했다 — 호출부는 `resolveHouseholdHousingCount`를 부른다.
   */
  householdHousingCount: number;
  /**
   * §155①이 **성립하는가** — 종전에는 사용자 토글(`temporaryTwoHouseSpecial`)이었다.
   *
   * 🔑 이름을 바꾼 것은 **컴파일러로 호출부 6곳을 전부 찾기 위해서**다(`householdHousingCount`를
   *    `string`→`number`로 바꿀 때와 같은 기법). 토글은 법령에 없는 요건이었고, 이제 명부에서
   *    도출한다 — 호출부는 `resolveTemporaryTwoHouse(...) !== undefined`를 넘긴다.
   */
  temporaryTwoHouseApplies: boolean;
  /**
   * §155 의제 특례(합가 ④⑤ · ⑥ 문화유산 · ⑦ 농어촌 · ⑧ 수도권 밖 부득이)를 **입력했는가** — `deemedOneHouseContextDeclared`.
   * 성립(합가 10년·각 항 요건)은 엔진이 본다 — 게이트가 다시 판정하면 엔진과 두 벌이 된다.
   */
  deemedOneHouseContextDeclared: boolean;
  /**
   * §155⑳ 거주주택 특례를 **선언했는가** — `rentalResidenceContextDeclared`. 의제 맥락보다 뒤에 본다(겹치면 의제 모드가 1·2가·3호를
   * 이미 받는다 — ⑳ 판정은 엔진 leaf가 5호를 거른다).
   */
  rentalResidenceDeclared: boolean;
}): { visible: boolean; mode: ProvisoMode } {
  if (!args.isOneHousehold || !args.isHousing) return { visible: false, mode: null };
  const n = args.householdHousingCount;
  if (n === 1) return { visible: true, mode: "one_house" };
  if (n === 2 && args.temporaryTwoHouseApplies) return { visible: true, mode: "temporary_two_house" };
  if (n >= 2 && args.deemedOneHouseContextDeclared) return { visible: true, mode: "deemed_one_house" };
  if (n >= 2 && args.rentalResidenceDeclared) return { visible: true, mode: "rental_residence" };
  return { visible: false, mode: null };
}

/**
 * §154① 단서 reason 정규화 — temporary_two_house·deemed_one_house 모드에서 받는 사유(1·2가·3호 + 5호·삭제 전 4호 — `TEMP_TWO_HOUSE_ACCEPTED_PROVISO_REASONS`) 밖 reason은 "" 로 취급.
 * deemed_one_house도 같은 집합이다(V-F4 Q-M2 (a) · 2026-11-01 Q-1 (a)) — 나·다목은 「출국일 현재 1주택」이 2주택 세대와 맞지 않는다.
 * UI 선택표시·API 조립·validation 3곳이 단일 소비 → 옵션 필터로 숨긴 stale 무효 reason이 엔진/검증에 도달하지 않음.
 * (1주택 모드서 나·다목 선택 후 일시적 2주택 전환 시 데드락 방지 — 파생이라 clear-onChange 불필요.)
 */
export function effectiveProvisoReason(mode: ProvisoMode, reason: string | undefined | null): string {
  if (!reason) return "";
  if (mode === null) return ""; // 카드 숨김(순수 다주택·3주택+·비주택·비1세대) — stale reason 미전송·검증 skip(데드락 방지)
  if ((mode === "temporary_two_house" || mode === "deemed_one_house") && !TEMP_TWO_HOUSE_ACCEPTED_PROVISO_REASONS.has(reason)) return "";
  // §155⑳ 거주주택 — 보유 2년을 푸는 1호·2호가목·3호만(나·다목은 법령해석과-2370·2151, 5호는 거주만 면제라 실익 없음)
  if (mode === "rental_residence" && !RENTAL_RESIDENCE_PROVISO_REASONS.has(reason)) return "";
  return reason;
}
// 800줄 분리 (P1, 2026-06-11) — 외부 import 호환을 위해 re-export 보존
// ─── ④ 자산 기본 파생(상속 구분·지분율·양도비) — transfer-tax-api-asset-basics.ts로 분리
//     (800줄 정책 + `companion-payload`와의 **순환 차단**, 재export 호환) ───
export {
  deriveInheritanceHouseKind,
  deriveEngineInheritanceAssetKind,
  isFractionalRatio,
  isFractionalRatioStr,
  getOwnershipRatio,
  ownershipRatioError,
  formatOwnershipPercent,
  isFractionalOwnership,
  isFullFractionalBundle,
  effectiveTransferExpenseFor,
} from "./transfer-tax-api-asset-basics";

export { toEngineReductions, toSelfCultivatedExpropriatedLand } from "./transfer-tax-api-reductions";

// ─── ④ 상업용건물·오피스텔 환산취득가 (소령 §164⑥) — transfer-tax-api-commercial.ts로 분리 (800줄 정책, 재export 호환) ───
export { buildCommercialAppurtenantLand } from "./transfer-tax-api-commercial";
export { buildCommercialBuildingValuation } from "./transfer-tax-api-commercial";
// ⑬ 컴패니언 payload에서 직접 호출한다 — 위 재수출은 호출부 호환용이라 이 파일 스코프엔 없다.

// ─── ④ 장기임대주택 거주주택 비과세 특례 (소령 §155⑳) — transfer-tax-api-rental-housing.ts로 분리 (800줄 정책, 재export 호환) ───
export { toRentalHousingExceptionApi } from "./transfer-tax-api-rental-housing";


// ─── ④ 일반건물(토지+건물 일괄) API 변환 — transfer-tax-api-gb.ts로 분리 (800줄 정책, 재export 호환) ───
export { buildGeneralBuildingValuation } from "./transfer-tax-api-gb";

// ⑤ 렌더 게이트와 **같은 소스**를 쓴다 — 종전에는 세 벌이 복제돼 `redevelopment_apt`가
// 여기만 빠져 있었다(`lib/calc/housing-like-asset.ts` 헤더 참조). 재export로 호출부 호환 유지.
export { isHousingLike } from "./housing-like-asset";

/**
 * 지분 모드 companion 자산에 primary의 기본정보(basic)를 병합한 새 자산 반환(순수 함수).
 * 같은 물건을 지분(%)별로 나눈 것이므로 자산종류·면적·토지성격은 primary와 동일.
 * UI에서 companion ① 기본정보를 숨기므로, API 변환·validate가 이 병합값을 사용한다.
 *
 * 병합 필드 = 같은 물건·같은 양도 사건이라 전 지분 공통인 값:
 *  - 기본정보(①): assetKind·acquisitionArea·transferArea·areaScenario·landNature
 *    (buildAssetPayload emit + validate basic 검사의 합집합)
 *    ⚠️ **소재지·세대는 2026-09-16에 들어왔다** — 종전엔 「미emit·미검사」라 제외였으나
 *    ⑧이 필수로 막기 시작해 «검사» 쪽 근거가 뒤집혔다. 좌표(위경도)는 여전히 제외다
 *  - 양도정보(②): transferType·transferCause (양도 형태 드라이버 — companion ② UI 숨김 대응.
 *    ✅ **2026-09-03 정정**: 지분 분할도 **부담부증여를 지원**한다 — 아래 bg* 필드를 함께
 *    병합한다. **공익수용만** 여전히 validate가 차단한다)
 *  - 비사업용 토지 여부: **필지 자체의 성질**이라 전 지분 공통 (V10-f, 2026-09-02 코드리뷰).
 *    빠져 있던 동안에는 사용자가 Step4 토글을 **명시적으로 켠** 상태에서 지분1만 중과되고
 *    지분2 이상은 빠졌다(실측 341,517,000 → 416,178,400, 74,661,400원 과소).
 *    승계 근거가 「⑬ emit + ⑧ 검사의 합집합」이므로 ⑬가 이 키를 싣게 된 이상 여기에도 있어야 한다.
 * 취득측(취득원인·취득일·취득가액·지분율·필요경비)은 지분별 상이 → 병합 안 함.
 */
export function mergePrimaryBasic(a: AssetForm, primary: AssetForm): AssetForm {
  const merged = mergePrimaryBasicAll(a, primary);
  // 축 B × 부담부증여 — 지분 카드가 자기 산정방식 · 실지취득가액을 받기로 했으면 그 칸만 되돌린다(D-2 · 재개발 · 입주권은 실지 한 칸 — D-3g · `bg-share-own-acquisition.ts`).
  if (a !== primary && bgShareOwnAcquisitionActive(a, merged)) {
    for (const k of bgShareOwnAcquisitionFields(merged)) {
      // 재개발 지분의 산정방식은 Q-47 a(2026-11-11)부터 지분 칸이다 — 그 전에 저장된 카드(토글 켬 · 실지만)는 산정방식이 비어 있어 자산 1 값을 그대로 쓴다.
      //   화면(병합값 표시) · ④ · ⑧이 모두 이 병합을 지나므로 세 층이 같다.
      if (k === "bgAcquisitionMethod" && merged.assetKind === "redevelopment_apt" && !a[k]) continue;
      (merged as unknown as Record<string, unknown>)[k] = a[k];
    }
  }
  // 축 B × 부담부증여 — 양도시 기준시가는 같은 물건 · 같은 양도일의 물건 단위 값이다. 지분 카드에는 칸이 없다(②가 숨고 ③은 부담부증여로 판정한다).
  // 병합하지 않으면 기준시가 평가 · 환산(K-5)에서 ⑧이 숨은 ②를 요구해 막다른 길이었다(계획서 vp2c §17 D-3d · Q-11 (가)). 일반 양도 지분은 ③에 자기 칸이 있어 그대로 둔다.
  if (a !== primary && merged.transferType === "burdened_gift" && BG_SHARE_STD_TRANSFER_KINDS.has(primary.assetKind)) {
    merged.standardPriceAtTransfer = primary.standardPriceAtTransfer;
    merged.standardPricePerSqmAtTransfer = primary.standardPricePerSqmAtTransfer;
  }
  return merged;
}

function mergePrimaryBasicAll(a: AssetForm, primary: AssetForm): AssetForm {
  return {
    ...a,
    assetKind: primary.assetKind,
    acquisitionArea: primary.acquisitionArea,
    transferArea: primary.transferArea,
    areaScenario: primary.areaScenario,
    landNature: primary.landNature,
    /**
     * 재개발 · 입주권 종전 토지 면적(① 기본정보 「토지 면적」) — 같은 땅이라 **물건 단위 값**이다. 지분 카드에는 ①이 없어 칸이 없다.
     * 병합하지 않으면 토지 출자 × 인가전 분 환산(§166③)에서 ⑧ 「토지면적(㎡)을 입력하세요」 · ⑫ 400의 막다른 길이었다(부담부증여 · 일반 양도 모두 ·
     * 계획서 `companion-inherit-valuation-share-vp2c.plan.md` §23 D-3j · Q-16 a). ㎡당 공시지가는 지분 카드가 받는다(취득일 기준이라 지분마다 다를 수 있다).
     */
    redevLandArea: primary.redevLandArea,
    /**
     * 🔴 **소재지·세대 — 2026-09-16 추가.** 종전 주석은 「소재지·좌표는 미emit·미검사 → 제외」
     *    였는데, 그 근거의 절반(**미검사**)이 사라졌다 — ⑧이 소재지를 필수로 막기 시작했다
     *    (계획서 §4-1). 이 목록의 규약이 「⑬ emit + ⑧ 검사의 **합집합**」이므로 함께 승계한다.
     *
     *    지분 모드는 **같은 물건**을 지분으로 나눈 것이라 소재지가 전 지분 공통이다.
     *    승계하지 않으면 컴패니언 카드에 ① 기본정보가 없는데 「소재지를 입력하세요」가 떠
     *    **UI 통과 ↔ validate 차단 모순**이 된다(CLAUDE.md ⑧).
     *
     *    ⚠️ **함께양도(bundled)는 대상이 아니다** — 서로 «다른 물건»이고 컴패니언 카드가
     *    ① 기본정보를 노출하므로 각자 입력한다. 호출부가 `fullFractional`로 이미 가른다.
     */
    addressRoad: primary.addressRoad,
    addressJibun: primary.addressJibun,
    addressDong: primary.addressDong,
    addressHo: primary.addressHo,
    hasAddressUnits: primary.hasAddressUnits,
    transferType: primary.transferType,
    transferCause: primary.transferCause,
    /**
     * 부담부증여(소령 §159) 하위필드 — **물건 단위 값**이라 전 지분 공통이다 (축 B, 2026-09-03).
     *
     * 컴패니언 카드는 ② 양도정보를 숨기므로 이 값들이 primary에만 있다. 병합하지 않으면
     * ④가 컴패니언의 `burdenedGiftInfo`를 만들지 못해 **그 지분만 §159를 타지 않는다**.
     *
     * 채무 4필드는 여기서 **원본(물건 전체)** 을 그대로 옮긴다 — 지분 안분은 ④
     * (`buildBurdenedGiftInfo`의 `debtScaleRatio`)가 자산별 지분율로 한 번만 적용한다.
     */
    /**
     * 상가(§101①·환산) 하위필드 — **물건 단위 칸**만 전 지분 공통이다 (축 B, 2026-09-03 · 2026-11-16 취득 쪽 분리).
     * 컴패니언 카드는 ① 기본정보를 숨기므로 병합하지 않으면 ④가 서브객체를 만들지 못해
     * **그 지분만** 부수토지 초과 세율·환산을 잃는다(부담부증여 bg*와 같은 축).
     * 취득 쪽 칸(취득시·최초고시 가격 · §164⑧ 준용)은 지분 값 그대로다 — 목록과 이유는 `commercial-share-object-fields.ts`.
     */
    ...commercialShareObjectFieldsOf(primary),
    /**
     * 겸용주택 물건 단위 칸(겸용 여부 · 면적 · 용도지역 · 양도시 기준시가) — 지분 카드에는 ①이 숨어 칸이 없다(2026-11-17 V-0).
     * 병합하지 않던 동안 둘째 이후 지분이 일반 주택으로 계산됐다. 취득 쪽 겸용 칸은 지분 값 그대로다 — 목록과 이유는 `mixed-use-share-object-fields.ts`.
     */
    ...mixedUseShareObjectFieldsOf(primary),
    // 겸용 부담부증여 채무 귀속 · 주택분 구분 감정평가 — 물건 단위(M-2 PR-C · 목록과 이유는 같은 파일)
    ...mixedBgShareObjectFieldsOf(primary),
    bgValuationMode: primary.bgValuationMode,
    bgDonorRelation: primary.bgDonorRelation,
    bgDoneeSameHousehold: primary.bgDoneeSameHousehold,
    bgLendingDepositTotal: primary.bgLendingDepositTotal,
    bgMortgageDebtAmount: primary.bgMortgageDebtAmount,
    bgAnnualRentTotal: primary.bgAnnualRentTotal,
    bgMortgageSetAmount: primary.bgMortgageSetAmount,
    bgMarketValueAtTransfer: primary.bgMarketValueAtTransfer,
    bgMarketValueAtAcquisition: primary.bgMarketValueAtAcquisition,
    // 증여일 건물 기준시가(상증법 §61) — 같은 물건 · 같은 증여일의 물건 단위 값이다(양도시 기준시가와 같은 축). 지분 카드에는 칸이 없다 —
    //   병합하지 않으면 건물·일반건물 기준시가 평가에서 ⑧·⑫가 숨은 칸을 요구하는 막다른 길이 된다(`bg-gift-building-std-required.ts`). 지분 안분은 ④가 한다.
    bgGiftBuildingStdPriceAtTransfer: primary.bgGiftBuildingStdPriceAtTransfer,
    bgAcquisitionMethod: primary.bgAcquisitionMethod,
    bgActualAcquisitionLand: primary.bgActualAcquisitionLand,
    bgActualAcquisitionBuilding: primary.bgActualAcquisitionBuilding,
    bgActualAcquisitionTotal: primary.bgActualAcquisitionTotal,
    /**
     * 조합원입주권 증여재산 평가 3항(「상속세 및 증여세법」 제61조 제3항) — **물건 단위 값**이다. 지분 카드에는 칸이 없다(② 숨김).
     * 병합하지 않으면 원조합원 지분은 자기 재개발 권리가액만으로 평가돼 세액이 적게 나오고(시료 94,952,732 ↔ 129,470,000),
     * 승계 지분은 ⑧·400으로 막혔다. 권리가액은 **첫 카드에 보이는 값**(명시 입력, 없으면 첫 카드 재개발 권리가액 파생)을 싣는다 —
     * 계획서 `bg-axis-b-right-share-inputs.plan.md` Q-1 (a). 지분 안분은 엔진(`scaleRightValuation`)이 한 번만 한다.
     */
    bgRightMemberRightsValue: deriveMemberRightsValue(primary) > 0 ? String(deriveMemberRightsValue(primary)) : primary.bgRightMemberRightsValue,
    bgRightPaidInstallments: primary.bgRightPaidInstallments,
    bgRightPremium: primary.bgRightPremium,
    // 🔴 `bgPresumedAcquisition*`(K-6/K-7 매매사례가액·감정가액)는 **일부러 병합하지 않는다.**
    //    값이 「취득일 전후 각 3개월 이내」 가액이라 지분마다 취득일이 다르면 달라진다. 지분 카드마다 **자기 취득일 기준의 물건 전체 값**을
    //    입력(`BurdenedGiftTrancheBasisBlock`)하고 엔진이 지분율을 곱해 합산한다. 여기에 넣으면 지분마다 취득일이 다른데
    //    같은 금액이 모든 지분 카드에 복제된다.
    isNonBusinessLand: primary.isNonBusinessLand,
    // 주택 부수토지 소재지 구분(영 §154⑦ 배율 — 3·5·10배) — 같은 땅의 성질이라 **물건 단위 값**이다. 지분 카드에는 ① 기본정보가 숨어 칸이 없다(NBL2611-C7).
    //   병합하지 않으면 ⑧(V9)이 자산 2에 「소재지 구분을 선택하세요」를 내는 막다른 길이었고, 직접 API는 둘째 이후 지분의 배율 초과분을 판정하지 않았다.
    //   일반 주택만 — 상가·토지·겸용(`mixedZoneType`)·일반건물은 이 칸을 읽지 않으므로 stale 값이 닿지 않게 한다.
    ...(primary.assetKind === "housing" && !primary.isMixedUseHouse ? { appurtenantLandZone: primary.appurtenantLandZone } : {}),
    // 지정지역 선언도 «물건 단위 값»(소재지)이라 전 지분 공통이다 — 비사업용 토지 8호 유예 판정용.
    isDesignatedArea: primary.isDesignatedArea,
    // 조합원입주권 §89①4호 판정 선언 — 판정 메뉴가 첫 카드에만 받는다. 입주권·비승계일 때만(완공APT는 카드별 입력).
    ...soleSplitRightJudgmentFacts(a, primary),
  };
}

/**
 * ⑬ 1990.8.30. 이전 취득 토지 기준시가 환산 sub-object 빌드 (단건·다건 공용 단일 진실).
 *
 * 엔진 STEP 0.4(`transfer-tax.ts`)가 pre1990Land 존재 시 취득기준시가를 grade에서 재산출하고
 * acquisitionPrice=0·useEstimatedAcquisition=true를 override한다. 양도시 기준시가는 상위
 * standardPriceAtTransfer로 공급하므로 sub-object에 담지 않는다(pTsf 제거).
 *
 * 필수 필드(등급 3종·면적·1990 ㎡당가) 미충족 시 `{}` 반환 — 상위 spread에서 무해.
 */
export function buildPre1990LandPayload(
  primary: AssetForm,
  transferDate: string,
): { pre1990Land: object } | Record<string, never> {
  const buildGrade = (raw: string) => {
    const n = Number(raw.replace(/,/g, ""));
    if (!Number.isFinite(n) || n <= 0) return undefined;
    return primary.pre1990GradeMode === "number" ? Math.trunc(n) : { gradeValue: n };
  };
  const gCur = buildGrade(primary.pre1990Grade_current ?? "");
  const gPrev = buildGrade(primary.pre1990Grade_prev ?? "");
  const gAcq = buildGrade(primary.pre1990Grade_atAcq ?? "");
  // A01(2026-09-02): 일부양도(partial)에서 **양도분 면적**을 써야 한다.
  // 종전에는 여기만 raw `acquisitionArea`(취득 전체면적)를 썼고, 최상위 `acquisitionArea`
  // (`transfer-tax-api.ts:483`)와 다필지 payload(`transfer-tax-api-parcels.ts:68`)는 이미
  // `resolveAcqAreaForStdPrice`를 경유했다 — **세 경로 중 pre1990만 어긋나 있었다**.
  // 양도시 기준시가는 `StandardPriceInput`이 양도면적 기준으로 산출하므로 분자만
  // (취득면적/양도면적)배 부풀려져 환산비율이 1.0이 되고 양도차익이 통째로 0이 됐다
  // (실측 154,704,000원 과소 — 전액 소멸).
  // 콤마 제거는 stale 저장소 방어로 유지한다(현행 DecimalInput 저장값에는 콤마가 없다).
  // 토지를 출자한 원조합원은 종전 토지 면적(① 기본정보 「토지 면적」)이다 — 그 자산에는 취득 당시 면적 칸이 없다(계획서 successor-right-carryover-contribution.plan.md §16 V-2).
  const areaSqm =
    sec164LandAreaField(primary) === "redevLandArea"
      ? parseFloat((primary.redevLandArea ?? "").replace(/,/g, "")) || 0
      : resolveAcqAreaForStdPrice({
          areaScenario: primary.areaScenario,
          acquisitionArea: (primary.acquisitionArea ?? "").replace(/,/g, ""),
          transferArea: (primary.transferArea ?? "").replace(/,/g, ""),
        }) ?? 0;
  const p1990 = parseAmount(primary.pre1990PricePerSqm_1990 ?? "");
  if (!gCur || !gPrev || !gAcq || areaSqm <= 0 || p1990 <= 0) return {};
  return {
    pre1990Land: {
      acquisitionDate: primary.acquisitionDate,
      transferDate,
      areaSqm,
      pricePerSqm_1990: p1990,
      grade_1990_0830: gCur,
      gradePrev_1990_0830: gPrev,
      gradeAtAcquisition: gAcq,
    },
  };
}

/**
 * 100% 기준 금액에 지분 비율을 적용 (정수 floor).
 * 본체는 엔진 `tax-utils.ts` 단일 소스 — 엔진(개산공제 base)과 API 변환이 **같은 절사 규약**을
 * 써야 사이드바 미리보기와 엔진 결과가 어긋나지 않는다(실측 0.49% 1원 차).
 */
export { applyRatio };

/**
 * 엔진 `acquisitionArea`로 보낼 면적 — **취득 당시 단가에 곱할 면적**.
 *
 * 일부양도(`areaScenario === "partial"`)에서는 취득 전체 면적이 아니라 **양도한 부분의
 * 면적**이다. 「소득세법 시행령」 제176조의2 제2항 제2호의 "취득당시의 기준시가"는
 * 법 제114조 제7항 문맥상 **양도자산의** 것이고, 일부양도에서는 양도한 부분이 그 자산이다.
 * 조심 2018부0572(2018.05.03, 기각)도 "각 필지의 취득 당시 기준시가"를 안분 기준으로 삼았다.
 *
 * 환지(`reduction`)는 예외다 — UI가 이미 `acquisitionArea`에 **의제취득면적**
 * (`priorLandArea × allocatedArea / entitlementArea`)을 계산해 넣으므로 그대로 쓴다
 * (`transfer-tax-api.ts:499` 주석 · `multi-parcel-transfer.ts:326` 동일 산식).
 * `increase`(증환지)는 증가분이 별도 자산으로 분리되므로 당초분은 전체 면적이 맞다.
 *
 * 계획: docs/01-plan/features/transfer-partial-area-apportionment.plan.md §0 C-6 · §3.3 L-4
 */
/**
 * 취득 당시 기준시가 산정에 **양도분 면적**을 써야 하는 시나리오인가.
 *
 * `partial`(일부 양도)에서만 참이다. `reduction`(감환지)은 UI가 이미 `acquisitionArea`에
 * 의제취득면적을 넣으므로 그대로 통과시키고, `increase`(증환지)는 증가분이 별개 자산으로
 * 분리되므로 당초분은 전체 면적이 맞다(계획서 BR4).
 *
 * ⑤UI(`CompanionAcqPurchaseBlock`의 취득시 `StandardPriceInput`)와 ④변환이 **같은 술어**를
 * 공유하게 하려고 분리했다 — 갈리면 화면이 파생한 총액과 엔진이 쓰는 면적이 어긋난다
 * (§9-7 실측: 총세액 27,827,432 vs 79,199,706 = **51,372,274원 과소과세**).
 */
export function usesTransferAreaForAcqStdPrice(areaScenario?: string): boolean {
  return (areaScenario ?? "same") === "partial";
}

export function resolveAcqAreaForStdPrice(asset: {
  areaScenario?: string;
  acquisitionArea?: string;
  transferArea?: string;
}): number | undefined {
  const acq = asset.acquisitionArea ? parseFloat(asset.acquisitionArea) || undefined : undefined;
  if (!usesTransferAreaForAcqStdPrice(asset.areaScenario)) return acq;
  const tr = asset.transferArea ? parseFloat(asset.transferArea) || undefined : undefined;
  // 양도면적 미입력(입력 중) 시 전체 면적 fallback — 차단은 validate 소관이며
  // 여기서 undefined로 떨구면 기준시가 경로가 조용히 비활성된다.
  return tr ?? acq;
}

/**
 * ④⑤ 주택부수토지 카드의 배율 한도 판정 면적(㎡) — ④ `areaM2`. 토지이고 `landNature === "appurtenant"`가 아니면 0(독립 토지는 한도 판정·일체과세 대상이 아니다).
 * 양도하는 토지 면적(`transferArea`)을 우선하고 비면 취득면적이다. ④ 전송 · 한도 공유 합계(`appurtenantLimitShareOfAssets`) · 일체과세 배지
 * (`useUnifiedRateBadge`)가 같은 값을 읽는다 — 갈리면 배지가 route(`resolveCompanionSplit`)와 다른 카드·면적으로 «자동 적용»을 말한다.
 */
export function appurtenantCardAreaM2(asset: Pick<AssetForm, "assetKind" | "landNature" | "transferArea" | "acquisitionArea">): number {
  if (asset.assetKind !== "land" || asset.landNature !== "appurtenant") return 0;
  return parseFloat(asset.transferArea) || parseFloat(asset.acquisitionArea) || 0;
}

/**
 * ④ 주 자산의 엔진 `propertyType`. 겸용주택(주택 + `isMixedUseHouse`)은 `"mixed-use-house"`다.
 * 일체과세 배지(`useUnifiedRateBadge`)도 이 값으로 주 자산이 주택 계열인지 본다 — route(`resolveCompanionLandRate`)가 이 값으로 판정하므로 갈리면 배지가 틀린다.
 *
 * 부정합 조합(assetKind="redevelopment_apt" + redevSubject="right") 방어 remap.
 *
 * - 엔진 `isRedevelopmentActive`(lib/tax-engine/redevelopment.ts:786-789)는 propertyType ↔ subject
 *   1:1 매핑을 요구한다: redevelopment_apt → "apt" / right_to_move_in → "right".
 *   어긋나면 엔진이 일반 양도 분기로 routing돼 redevelopmentDetail 미생성 +
 *   LTHD가 전체 양도차익에 일괄 적용되는 회귀가 난다.
 *
 * - **양도 대상 축은 2026-08-13(PR #1245)부터 자산 종류가 단독으로 결정한다.**
 *   종전 주석의 「assetKind는 사업 분류이고 redevSubject가 실제 양도 객체」 모델은 폐지됐다.
 *   ① 라디오가 사라졌고 `redevSubjectPatchForAssetKind`가 자산 종류에서 파생하며,
 *   저장값은 `calc-wizard-asset-migrate.ts`가 자산 종류를 승격시켜 흡수한다
 *   (store persist merge · legacy migration · 이력 복원 3경로 모두 `migrateAsset` 경유).
 *   ⇒ 정상 경로에서는 **도달하지 않는다**. 마이그레이션을 거치지 않고 조립된 입력
 *   (직접 fixture 등)만을 위한 안전망으로 남긴다.
 */
export function primaryEnginePropertyType(
  primary: Pick<AssetForm, "assetKind" | "isMixedUseHouse" | "redevSubject">,
): "mixed-use-house" | AssetForm["assetKind"] {
  if (primary.assetKind === "housing" && primary.isMixedUseHouse) return "mixed-use-house";
  if (primary.assetKind === "redevelopment_apt" && primary.redevSubject === "right") return "right_to_move_in";
  return primary.assetKind;
}

// ─── ④ 컴패니언 자산 payload — transfer-tax-api-companion-payload.ts로 분리 (800줄 정책, 재export 호환) ───
export { buildAssetPayload } from "./transfer-tax-api-companion-payload";

// ─── 재개발/재건축 (시행령 §166) — RedevelopmentInfo 서브객체 변환 ───
// buildRedevelopmentPayload는 800줄 정책에 따라 transfer-tax-api-redev.ts로 분리 (2026-05-15).
export { buildRedevelopmentPayload } from "./transfer-tax-api-redev";

/**
 * ⑬ 공익수용 양도당시 기준시가 차감 특례 (**소득세법 시행령 §164⑨ 1호**) 엔진 input 필드.
 * 엔진이 게이트(환산·수용·2009.02.04) 판정 — 여기선 원값만 전달(변환 계층 — 게이트 아님).
 * 원/㎡=parseAmount(정수), 면적=parseFloat(소수 ㎡).
 *
 * 자산종류 게이트는 **UI·validate·엔진 3층 모두**에 있다(계획 Q4 — 3층 명시).
 * 판정은 `lib/tax-engine/expropriation-scope.ts` **단일 소스** 위임 — 세 층이 같은 목록을 조회한다.
 */
export function buildExpropriationInput(primary: AssetForm, transferDate: string | undefined) {
  const send = exprCompensationSendGates(primary, transferDate);
  const excessFacts = buildAppurtenantExcessFacts(primary, transferDate);
  return {
    transferCause: primary.transferCause,
    // NBL2611-C4 — 배율 초과분 수용 의제(고시일)·유예기간. 단건·다건이 이 함수를 같이 쓴다.
    ...(excessFacts ? { appurtenantExcessFacts: excessFacts } : {}),
    // §164⑨1호 per-sqm(가~다목) — **per-sqm 적격 자산일 때만** 전송(`buildAssetPayload` 컴패니언과 대칭).
    // ⚠️ 무게이트면 land→housing 전환 시 stale per-sqm 값이 주택 총액 트랙을 침묵 shadowing한다
    //    (엔진도 housing 배제로 방어하나 여기서도 원천 차단 — 코드리뷰 2026-07-16).
    ...(isExprValuationEligibleAssetKind(primary.assetKind)
      ? {
          standardPricePerSqmAtTransfer: parseAmount(primary.standardPricePerSqmAtTransfer) || undefined,
          transferArea: parseFloat(primary.transferArea) || undefined,
          ...(send.perSqm
            ? {
                compensationPerSqm: parseAmount(primary.compensationPerSqm) || undefined,
                compensationBasisStdPrice: parseAmount(primary.compensationBasisStdPrice) || undefined,
              }
            : {}),
        }
      : {}),
    // §164⑨2호 공매·경락 (P4) — **적격 자산(land·building)일 때만** 전송(UI 노출 조건과 동일).
    // ⚠️ 무게이트면 assetKind를 land→housing으로 바꿔도 stale isAuctionTransfer가 남아
    //    housing(2호는 면적 게이트가 없음)에 침묵 발동한다. 여기서 원천 차단(코드리뷰 2026-07-16).
    ...(isAuctionEligibleAssetKind(primary.assetKind)
      ? {
          isAuctionTransfer: primary.isAuctionTransfer || undefined,
          auctionPrice: parseAmount(primary.auctionPrice) || undefined,
        }
      : {}),
    // §164⑨1호 주택 총액 트랙 (P5) — 주택일 때만 전송(엔진이 게이트).
    ...(isHousingExprEligibleAssetKind(primary.assetKind) && send.housingTotal
      ? {
          housingCompensationTotal: parseAmount(primary.housingCompensationTotal) || undefined,
          housingCompensationBasisTotal: parseAmount(primary.housingCompensationBasisTotal) || undefined,
        }
      : {}),
    // §164⑨1호 건물 split 토지분 트랙 (P6/D6) — 건물 자산일 때만 전송(엔진이 split·수용·환산 게이트).
    // 토지·건물 취득일 분리 양도 시 토지분 환산 분모만 낮춘다. 주택 split은 Q6 미지원(validate 차단).
    ...(isSplitLandExprEligibleAssetKind(primary.assetKind) && send.splitLand
      ? {
          splitLandCompensationTotal: parseAmount(primary.splitLandCompensationTotal) || undefined,
          splitLandCompensationBasisTotal: parseAmount(primary.splitLandCompensationBasisTotal) || undefined,
        }
      : {}),
  };
}

// ─── ④⑬ §156의2⑤ 대체주택 비과세 특례 FLAT → nested (TS 미감지 영역 — 누락 시 침묵 strip) ───
/**
 * 폼 → replacementHouse nested payload. 토글 OFF 또는 필수 날짜 미입력 시 {}.
 *
 * §156의2⑤3호 — 완성 전 양도(`replSoldBeforeCompletion`)는 준공일 없이 성립한다(S15-4). 그 갈래에서는 남아 있는 준공일을 싣지 않는다
 * (숨은 stale 값이 엔진으로 가지 않게 — 갈래의 정본은 선언이다).
 */
export function buildReplacementHousePayload(form: TransferFormData): object {
  const beforeCompletion = form.replSoldBeforeCompletion === true;
  if (!form.replacementHouseSpecial || !form.replBusinessApprovalDate || (!beforeCompletion && !form.replCompletionDate))
    return {};
  return {
    replacementHouse: {
      businessApprovalDate: form.replBusinessApprovalDate,
      ...(beforeCompletion ? { soldBeforeCompletion: true } : { completionDate: form.replCompletionDate }),
      replacementResidenceMonths: parseInt(form.replResidenceMonths || "0", 10),
      willResideNewHouse: form.replWillResideNewHouse,
    },
  };
}

// ─── ④⑬ §89② 3년 초과 예외 FLAT → 판별 유니온 (TS 미감지 영역 — 누락 시 침묵 strip) ───
/**
 * 폼 → `rightThreeYearException` payload.
 * 「소득세법 시행령」 §156의2④·§156의3③ / 「소득세법 시행규칙」 §75①.
 *
 * ⚠️ **미선언(`""`)은 키 자체를 만들지 않는다** — 엔진이 `undefined`를 「모름 → 혜택 불성립」으로 읽어
 *    §89② 배제(과세)로 판정하고 확인 필요를 남긴다(2026-10-08 — 종전의 「판정 불가 + 비과세 유지」 대체).
 *    `"none"`(해당 없음)은 명시 선언이라 확인 안내만 없고 결론은 같다 — 반드시 구별해야 한다.
 * ⚠️ 필수값이 비면 키를 만들지 않는다 — 완성일 없는 `new_house`, 사유 없는 `delay`는
 *    입력 중인 상태이지 선언이 아니다.
 */
export function buildRightThreeYearExceptionPayload(form: TransferFormData): object {
  const kind = form.rightThreeYearExceptionKind;
  if (kind === "none") return { rightThreeYearException: { kind: "none" } };
  /**
   * ④2호 **전단** — 「완성되기 전」 양도는 **완성일을 요구하지 않는다**(R-3).
   * 사업이 진행 중이면 준공일 자체가 정해지지 않는다.
   */
  if (kind === "before_completion") {
    return {
      rightThreeYearException: {
        kind: "before_completion",
        movedInWithin3Years: form.rightMovedInWithin3Years,
        residedOneYearOrMore: form.rightResidedOneYearOrMore,
      },
    };
  }
  if (kind === "new_house") {
    if (!form.rightNewHouseCompletionDate) return {};
    return {
      rightThreeYearException: {
        kind: "new_house",
        completionDate: form.rightNewHouseCompletionDate,
        movedInWithin3Years: form.rightMovedInWithin3Years,
        residedOneYearOrMore: form.rightResidedOneYearOrMore,
      },
    };
  }
  if (kind === "delay") {
    if (!form.rightDisposalDelayReason) return {};
    return {
      rightThreeYearException: {
        kind: "delay",
        reason: form.rightDisposalDelayReason,
        disposedByThatMethod: form.rightDisposedByThatMethod,
      },
    };
  }
  return {};
}

// ─── ④⑬ §89② 합가 예외 FLAT → 판별 유니온 (TS 미감지 영역 — 누락 시 침묵 strip) ───
/**
 * 폼 → `mergedHouseholdFirstHouse` payload. 「소득세법 시행령」 §156의2⑧·⑨.
 *
 * ⚠️ **미선언(`""`)은 키 자체를 만들지 않는다** — 엔진이 `undefined`를 「모름」으로 읽어 합가 예외를 적용하지 않고
 *    §89② 배제 + 확인 필요로 처리한다(결정 #7). `"none"`(해당 없음)과 반드시 구별해야 한다(사실의 선언 vs 모름).
 * ⚠️ 갈래마다 **요구 필드가 다르다** — 가목은 둘(인가일 이후 취득 · 1년 이상 거주),
 *    나·다목은 하나(권리 취득 전부터 소유), 3·5호는 없다. 통째로 spread하면 ⑫가 거부한다.
 */
export function buildMergedHouseholdFirstHousePayload(form: TransferFormData): object {
  const kind = form.mergedHouseholdFirstHouseKind;
  /**
   * 🔴 **allow-list로 판정한다.** 「빈 문자열만 걸러내고 나머지를 통과」시키면 신규 필드가 없는
   *    stale sessionStorage 폼에서 `kind: undefined`가 그대로 실려 ⑫가 요청 전체를 400으로
   *    거부한다(2026-08-26 실측 — 무관한 파이프라인 테스트 2건이 먼저 터졌다).
   *    memory `feedback_new_asset_field_stale_sessionstorage_guard`.
   */
  const DECLARED = [
    "house_only",
    "initial_right",
    "succeeded_right",
    "presale_right",
    "right_only",
    "temporary_two_house",
    "none",
  ] as const;
  if (!(DECLARED as readonly string[]).includes(kind)) return {};
  if (kind === "initial_right") {
    return {
      mergedHouseholdFirstHouse: {
        kind,
        acquiredAfterApproval: form.mergedHouseholdAcquiredAfterApproval,
        residedOneYear: form.mergedHouseholdResidedOneYear,
      },
    };
  }
  if (kind === "succeeded_right" || kind === "presale_right") {
    return {
      mergedHouseholdFirstHouse: {
        kind,
        ownedBeforeRight: form.mergedHouseholdOwnedBeforeRight,
      },
    };
  }
  return { mergedHouseholdFirstHouse: { kind } };
}

// ─── ④⑬ §154⑧3호 동일세대 상속 통산 (TS 미감지 영역 — 누락 시 침묵 strip) ───
/**
 * 「소득세법 시행령」 §154⑧3호 — 상속개시 당시 동일세대인 상속주택은 상속개시 **전** 동일세대로서
 * 거주·보유한 기간을 §154① 거주·보유기간에 통산한다. 엔진은 `resolveExemptionHoldingStartDate`
 * (보유 기산일 backdate)·`consolidateResidenceMonths`(거주 합산)로 소비한다.
 *
 * 🔑 계산기 단건 ④와 판정 메뉴 ④가 **같은 leaf**를 쓴다(OH-18). 판정 메뉴가 이 필드를 싣지 않아
 *    같은 동일세대 상속주택이 계산기에서는 비과세, 판정 메뉴에서는 과세였다.
 * 🔑 취득 원인이 상속이 아니면 전부 `undefined` — 원인을 바꿔도 남은 값이 엔진에 닿지 않는다.
 */
export function buildSameHouseholdInheritancePayload(
  primary: Pick<
    AssetForm,
    | "acquisitionCause"
    | "decedentSameHouseholdBeforeInheritance"
    | "decedentCohabitationHoldingStartDate"
    | "decedentCohabitationResidenceMonths"
  >,
) {
  const inherited = primary.acquisitionCause === "inheritance";
  return {
    decedentSameHouseholdBeforeInheritance: inherited
      ? primary.decedentSameHouseholdBeforeInheritance
      : undefined,
    decedentCohabitationHoldingStartDate:
      inherited && primary.decedentCohabitationHoldingStartDate
        ? primary.decedentCohabitationHoldingStartDate
        : undefined,
    decedentCohabitationResidenceMonths:
      inherited && primary.decedentSameHouseholdBeforeInheritance
        ? parseInt(primary.decedentCohabitationResidenceMonths) || 0
        : undefined,
  };
}
