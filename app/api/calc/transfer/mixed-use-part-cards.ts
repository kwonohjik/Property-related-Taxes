/**
 * 겸용주택 컴패니언 — **1건을 파트 카드 4~5장으로 펼친다**.
 *
 * ## 왜 파트로 펼치는가
 *
 * 겸용 엔진(`calcMixedUseTransferTax`)은 **세액까지 자체 완결**해 `MixedUseGainBreakdown`을
 * 낸다. 함께양도(5-a)는 자산들을 하나의 신고로 **합산**해야 하므로(§103① 기본공제 1회 ·
 * §104⑤ 비교과세) 세액이 이미 확정된 결과를 합칠 수 없다.
 *
 * ⇒ 겸용 엔진을 **1회 호출하되 `total`은 버리고**, 그 엔진만이 아는 값
 * (§166⑥ 주택·상가 안분 · §97 환산취득가 · §163⑥ 개산공제 · §167의5 배율초과 비율)만
 * 꺼내 aggregate item으로 되먹인다. 세율·장특·비과세·중과는 **item이 다시 판정한다** —
 * aggregate는 item마다 단건 엔진을 그대로 돌리기 때문이다(`transfer-tax-aggregate.ts`).
 *
 * ## 🔑 카드 구성은 실측으로 정했다 (2026-09-04)
 *
 * | 카드 | `propertyType` | 세대 축 | 취득일 |
 * |---|---|---|---|
 * | 주택 토지 | `housing` | **싣는다** | 토지 취득일 |
 * | 주택 건물 | `housing` | **싣는다** | 건물 취득일 |
 * | 상가 토지 | `land` | 없음 | 토지 취득일 |
 * | 상가 건물 | `building` | 없음 | 건물 취득일 |
 * | 배율초과 비사토 | `land` + `isNonBusinessLand` | 없음 | 토지 취득일 |
 *
 * 🔴 **주택을 한 장으로 합치면 안 된다.** 주택분 장기보유특별공제는 토지·건물을 **각각의
 *    보유기간으로** 계산해 더한다(실측: 토지 11년·건물 6년일 때 219,750,439원인데
 *    「차익 × 단일율」은 181,477,799원 — **38,272,640원 차이**). 카드 1장은 취득일이 하나뿐이라
 *    이 블렌딩을 구조적으로 재현할 수 없다.
 *
 * 🔴 **주택 2장에는 `totalPropertyTransferPrice`(주택분 합계)를 반드시 싣는다.** §89① 12억
 *    판정이 **카드 단위**라, 안 실으면 두 장이 각각 12억 이하가 되어 **주택분이 통째로 비과세**된다
 *    (실측 뮤테이션: 과세표준 674,353,403 → 611,479,114).
 *
 * 🔴 **상가·비사토 카드에는 세대 축을 싣지 않는다**(GB `buildProperties`와 같은 규약).
 *    실으면 상가가 1세대1주택 표2 80% 장특을 받는다(실측으로 실제 그렇게 됐다).
 *
 * ## 실측 — 단건 겸용과 세액이 **완전히 일치**한다
 *
 * | 케이스 | 과세표준 | 세액(단건×1.1 = aggregate) |
 * |---|---|---|
 * | 기본 | 1,670,099,614 | 754,165,308 |
 * | 보유기간 상이·표1 미포화 | 1,977,597,282 | 906,376,653 |
 * | 1세대1주택 표2 + 12억 | 674,353,403 | 272,017,271 |
 * | 배율초과 비사토 | 1,348,935,828 | 595,189,234 |
 * | §104⑦ 중과 2주택 | 2,123,794,113 | 1,251,108,072 |
 *
 * 설계문서: `docs/02-design/features/transfer-bundled-subengine-hosting.design.md` §10
 */
import { EXCESS_LAND_INCLUDED_IDS } from "@/lib/tax-engine/transfer-reductions/excess-land-scope";
import type { TaxRatesMap } from "@/lib/db/tax-rates";
import type { TransferTaxItemInput } from "@/lib/tax-engine/types/transfer-aggregate.types";
import type { MixedUseAssetInput } from "@/lib/tax-engine/types/transfer-mixed-use.types";
import type { MixedUseBurdenedGiftBreakdown } from "@/lib/tax-engine/types/mixed-use-burdened-gift.types";
import { calcMixedUseTransferTax } from "@/lib/tax-engine/transfer-tax-mixed-use";
import { isMixedHousingJudged } from "@/lib/tax-engine/transfer-tax-mixed-use-long-residence";
import { mixedNblDeemNotices } from "@/lib/tax-engine/transfer-tax-mixed-use-nbl-rate";
import { TaxCalculationError, TaxErrorCode } from "@/lib/tax-engine/tax-errors";
import { buildMixedUseAssetInput } from "./mixed-use-asset-input";
import { sameHouseholdInheritanceOf } from "./mixed-use-asset-input";
import { pickArticle89Clause2Facts } from "@/lib/tax-engine/transfer-tax-89-2-consequences";
import type { MixedUseZodPayload } from "./mixed-use-asset-input";
import type { MixedUseCompanionContext } from "./bundled-companion-types";
import { reductionsForCard } from "./general-building-route-cards";
import { isReductionAllowedForAssetKind } from "@/lib/tax-engine/transfer-reductions";
import { reductionAssetKindFromWire } from "@/lib/tax-engine/transfer-reductions";
import { resolveRateBasisAcquisitionDate } from "@/lib/tax-engine/transfer-rate-holding-basis";
import { resolveBaseHoldingStartDate } from "@/lib/tax-engine/transfer-tax-exemption-holding";
import { giftHouseholdHoldingStart } from "@/lib/tax-engine/one-house/gift-household-basis";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import { toAreaMicro } from "@/lib/tax-engine/area-limit";
import { mixedUsageConversionOf } from "@/lib/tax-engine/transfer-amendment-2027";
import { safeMultiplyThenDivide } from "@/lib/tax-engine/tax-utils";
import { RENTAL_97_LTHD_IDS } from "@/lib/tax-engine/transfer-reductions/rental-97-router";
import { minusAmounts, usageChangeCardSurcharge, usageChangePartAmounts, usageConversionHousingCardFacts } from "./mixed-use-usage-change-cards";

/** 상가분이 주택에서 갈라진 카드(land·building)에서 그 종류에 허용되지 않는 감면을 뺀다. 주택 카드·모르는 종류는 그대로. */
function reductionsForCommercialCard(
  reductions: TransferTaxInput["reductions"],
  propertyType: TransferTaxInput["propertyType"],
): TransferTaxInput["reductions"] {
  if (propertyType !== "land" && propertyType !== "building") return reductions;
  const kind = reductionAssetKindFromWire(propertyType);
  return kind ? reductions?.filter((r) => isReductionAllowedForAssetKind(r.type, kind)) : reductions;
}

/** 파트 카드 id 접미사 — 결과뷰·신고서가 자산을 되짚을 수 있게 `#<assetId>`를 붙인다. */
export const MIXED_USE_PART_IDS = {
  housingLand: "mu-house-land",
  housingBuilding: "mu-house-bld",
  commercialLand: "mu-comm-land",
  commercialBuilding: "mu-comm-bld",
  nonBusinessLand: "mu-nbl",
  /** OH-17 · 1동 — 상가 토지분 중 비과세 한도(건물 전체 정착면적 × 배율)를 넘는 몫. 비사업용이 아니라 상가 토지로 일반 과세한다(계획서 §12). */
  commercialLandExcess: "mu-comm-land-excess",
  /** 주택 부분 증축으로 늘어난 한도 내 토지 중 상가 부수토지 몫 — 비과세 대상이 아니라 상가 토지로 과세한다(겸용 엔진 `exemptCommercialPartAsHouse`의 `extensionLandGain`). */
  commercialLandExtension: "mu-comm-land-ext",
  housingLandUsageChange: "mu-house-land-chg", housingBuildingUsageChange: "mu-house-bld-chg", // SR1225-136 — 일부가 이미 주택이던 겸용에서 상가를 주택으로 바꾼 부분(`mixed-use-usage-change-cards.ts`)
} as const;

export function buildMixedUsePartCards(
  /**
   * 이미 조립된 컴패니언 item — 세대 축(§89②·§104⑦)·감면·미등기·`propertyId` 등을 그대로
   * 물려받는다. **평범한 주택 컴패니언과 같은 값을 쓰는 것**이 이 스프레드의 목적이다.
   */
  companionEngine: TransferTaxItemInput,
  mixedAsset: MixedUseAssetInput,
  /** 5-a가 §166⑥ 키로 안분한 **그 자산의 몫**. 자산 간 안분은 호출부가 이미 끝냈다. */
  partTransferPrice: number,
  transferDate: Date,
  rates: TaxRatesMap,
  assetId: string,
  assetLabel: string,
  /** 함께 양도 묶음 안 겸용 BG의 4부분 명세를 결과 슬롯(`aggregated.mixedUseBgDetailsByAsset`)에 싣는 훅 — 겸용 BG가 아니면 부르지 않는다. */
  onBgDetail?: (breakdown: MixedUseBurdenedGiftBreakdown) => void,
  /** 배율 초과분 수용 의제·유예 고지(NBL2611-C5) — 서브엔진 `warnings`는 버려지므로 호출부가 결과 `warnings`에 싣는다. 초과분이 없으면 부르지 않는다. */
  onNblDeemNotices?: (notices: string[]) => void,
  /** §155⑳·0061 고지(`rentalResidenceNotices`) — 판정 뒤 문형이다(D-72). 서브엔진 `warnings`는 버려지므로 호출부가 결과 `warnings`에 싣는다. */
  onRentalNotices?: (notices: string[]) => void,
  /** SR1225-22 — 서브엔진이 중과 판정에 쓴 양도 주택 기준시가. 호출부가 카드 명부 양도 행에 싣는다(`mixed-use-roster-facts.ts`). */
  onSellingStd?: (price: number) => void,
): TransferTaxItemInput[] {
  const r = calcMixedUseTransferTax(partTransferPrice, transferDate, mixedAsset, rates);
  if (r.burdenedGift) onBgDetail?.(r.burdenedGift);
  if (r.nonBusinessLandPart) onNblDeemNotices?.(mixedNblDeemNotices(mixedAsset, transferDate));
  if (r.lthdSpecialNotices) onNblDeemNotices?.(r.lthdSpecialNotices); // 조특법 §97의3·§97의4·§98의2 주택분 장특 특례 고지 — 같은 sink(자산명 접두)
  if (r.surchargeSellingStd) {
    onSellingStd?.(r.surchargeSellingStd.price);
    if (r.surchargeSellingStd.notices.length > 0) onNblDeemNotices?.(r.surchargeSellingStd.notices); // 소형·지방 저가주택 기준시가 범위 고지(SR1225-22)
  }
  if (r.rentalResidenceNotices) onRentalNotices?.(r.rentalResidenceNotices);
  /**
   * 2022.1.1. 전 양도는 엔진이 전부 0인 거부 결과를 낸다. 단건은 그 결과를 그대로 보여 주지만 여기서는 0인 파트 카드가 합산에 섞여
   * 겸용 주택이 **조용히 빠졌다**(실측 2026-10-18). ⑧이 먼저 막고, API 직접 호출은 여기서 400으로 막는다(주 자산·컴패니언 공통 지점).
   */
  if (r.splitMode === "pre-2022-rejected") {
    throw new TaxCalculationError(TaxErrorCode.INVALID_INPUT, `${assetLabel}: ${r.warnings.join(" ")}`);
  }
  const hp = r.housingPart;
  const cp = r.commercialPart;
  const nb = r.nonBusinessLandPart;

  const landAcqDate = mixedAsset.landAcquisitionDate;
  const bldAcqDate = mixedAsset.buildingAcquisitionDate;
  /**
   * 「소득세법」 §104②1호 · 「조세특례제한법」 §77⑨ — 토지를 상속개시일(건물 취득일)과 **다른 날** 취득했으면 그 토지 카드에는
   * 피상속인 취득일을 싣지 않는다. 매수했으면 피상속인 취득일이 없고, 다른 때 상속받았으면 피상속인·날짜가 건물과 다르다.
   * 겸용에는 토지 취득원인 칸이 없어 구별할 수 없다 — 단건 겸용 엔진(`isInheritedPart`)과 같은 규칙.
   */
  const landDiffers = landAcqDate.getTime() !== bldAcqDate.getTime();
  const landOwnDate = landDiffers ? { decedentAcquisitionDate: undefined } : {};
  /**
   * 카드는 파트별 취득일(`acquisitionDate`)을 이미 갖는다. 건물이 상속·증여인데 토지 취득일이 다르면, 물려받은 `landAcquisitionDate`가
   * 단건 엔진의 토지 원인 규칙(`collectSplitPartCauseIssues` — 「토지 취득원인을 「매매」로 지정하세요」)을 카드마다 다시 걸어
   * 계산이 막힌다(겸용엔 그 칸이 없다). 이 조합에서만 카드에서 뺀다 — 종전엔 항상 400이던 조합이라 다른 경우의 값은 바뀌지 않는다.
   */
  const buildingInheritedOrGifted =
    companionEngine.acquisitionCause === "inheritance" || companionEngine.acquisitionCause === "gift";
  const landDateNeutral = landDiffers && buildingInheritedOrGifted ? { landAcquisitionDate: undefined } : {};

  /**
   * 배율초과 비사토 carve-out — 주택 **토지분**에서 비율만큼 떼어낸다.
   * 절사는 비사토 쪽에서 하고 **잔액은 주택이 흡수**한다(합 불변식 — 저장소 공통 규약).
   */
  const ratio = hp.nonBusinessTransferRatio ?? 0;
  const nblA = Math.floor(hp.landAcqPrice * ratio);
  const nblE = Math.floor(hp.landAppraisalDed * ratio);
  /**
   * 🔑 **양도가액이 잔액을 흡수한다** — 비사토 카드의 차익이 엔진의
   * `nonBusinessTransferredGain`과 **정확히** 같아지도록 역산한다.
   *
   * ⚠️ 세 금액을 각각 `floor(비율 × ·)` 하면 차익이 1원 어긋난다(실측). 엔진은 **차익**을
   *    비율로 쪼개고(`floor(landGain × ratio)`) 우리는 **금액**을 쪼개므로, 절사 지점이 다르면
   *    그만큼 갈린다. 주택 토지 카드가 나머지를 그대로 받으므로 합은 불변이다.
   */
  const nblT = ratio > 0 ? hp.nonBusinessTransferredGain + nblA + nblE : 0;

  const housingLandT = hp.landTransferPrice - nblT;

  /**
   * §89①3호 고가주택(12억) 판정·안분 **분모** — 카드별 판정을 막는다.
   *
   * 🔑 **겸용 엔진이 쓴 값을 그대로 가져온다**(`apportionment`). 여기서 카드 금액으로 다시
   *    만들면 두 경로가 갈린다:
   *
   *    · **지분 양도** — 엔진은 `wholeHousingTransferPrice`(물건 전체 주택분, 영 §156①)를
   *      쓰는데 카드 합계는 **내 지분분**이다. 지분 60%·물건 전체 주택분 16.7억이면
   *      카드 합계 10억이 12억 이하가 되어 **전액 비과세**가 된다(실측).
   *    · **배율초과 비사토** — 카드 합계는 carve-out **후**, 엔진 분모는 carve-out **전**이다.
   *      비사토가 있으면 그만큼 분모가 작아져 안분율이 달라진다.
   *
   *   ⇒ 단일 소스는 `apportionment`다.
   *
   * ⚠️ L-10 — 엔진의 고가 **판정**은 §154③ 본문이면 건물 전체(`highValueJudgmentBase`)지만 카드에는
   *    **산식 분모**(주택분)를 싣는다. 일반 엔진은 이 한 값으로 판정과 안분을 겸하므로(`calcOneHouseProration`)
   *    전체를 실으면 §160① 괄호에 반해 전체로 안분된다. 주택분 ≤ 12억 < 전체면 엔진도 산식 0이라 세액은 같다
   *    (anchor `one-house-l10-…` ⑦).
   */
  const housingTotalSplit =
    r.apportionment.wholeHousingTransferPrice ?? r.apportionment.housingTransferPrice;

  /**
   * OH-17 — 엔진이 §154③ **본문**(주택 연면적 > 상가 · 전체 12억 이하 · 1세대1주택)으로 건물 전부를
   * 주택으로 봤으면(`deemedHouseBy154_3Main`) 상가 카드도 **주택 카드**다 — 세대 축을 싣고, 12억 판정
   * 분모는 주택분이 아니라 **물건 전체**(§156②·①)다. 상가 토지분의 배율 초과 몫도 비사토 카드로 옮긴다.
   * 판정은 다시 하지 않는다 — 엔진 결과를 그대로 따른다(카드마다 재판정하면 두 경로가 갈린다).
   */
  const wholeHouse = cp.deemedHouseBy154_3Main === true;
  // 부담부증여면 건물 전체 12억 판정 가액은 증여가액 C다(엔진 echo `highValue.judgmentBase` — `partTransferPrice`는 채무 재배분 몫 B라 아니다 · V-7).
  const housingTotal = wholeHouse
    ? (r.burdenedGift?.highValue.judgmentBase ?? mixedAsset.totalPropertyTransferPrice ?? partTransferPrice)
    : housingTotalSplit;
  /**
   * 상가 토지분의 배율 초과 몫을 비사토 카드로 옮기는가 — OH-17(비과세, 상가 카드도 주택 카드)과 「지방세법」 §106②2호 1구 경로(`nblCarvedLandGain` — 비과세 아님, 상가 카드는 상가 그대로)가 같은 몫을 옮긴다.
   * 두 경로 모두 엔진이 `floor(상가 토지분 양도차익 × 초과 비율)`로 옮기므로 카드 몫도 같은 식이다.
   */
  const carveCommercialLand = wholeHouse || cp.nblCarvedLandGain !== undefined;
  /**
   * OH-17 · 1동(「지방세법」 §106②1호) — 같은 몫을 비사업용 카드가 아니라 **별도 «상가 부수토지(비과세 한도 초과분)» 카드**로 보낸다: 비과세 한도 밖이라 과세하되 «주택 부속토지»가 아니라
   * 비사업용 토지(+10%p)가 아니다(엔진 `exemptCommercialPartAsHouse`의 `excessAsOrdinary` — `limitExcessTaxableLandGain` echo).
   */
  const limitExcessCard = cp.limitExcessTaxableLandGain !== undefined;
  // 상가 부수토지의 기준면적 판정(`nb.commercialSite` — 「지방세법 시행령」 §101①2호)은 비율이 주택분과 다르다 — 엔진이 옮긴 비율을 그대로 쓴다.
  //   OH-17(주택으로 본 상가)은 한도 초과 몫 전체가 주택분과 같은 비율이다 — 기준면적 판정은 그 안에서 비사업용 몫을 가를 뿐이다(아래 `siteSplit`).
  const commercialRatio = wholeHouse ? ratio : (nb?.commercialSite?.nonBusinessRatio ?? ratio);
  const cnbGain = carveCommercialLand ? Math.floor(cp.landTransferGain * commercialRatio) : 0; // 토지 차손이면 배율 초과 몫도 차손(엔진 `exemptCommercialPartAsHouse`·`carveCommercialLandForUnit`과 같은 값)
  const cnblA = carveCommercialLand ? Math.floor(cp.landAcqPrice * commercialRatio) : 0;
  const cnblE = carveCommercialLand ? Math.floor(cp.landAppraisalDed * commercialRatio) : 0;
  const cnblT = cnbGain !== 0 || cnblA > 0 || cnblE > 0 ? cnbGain + cnblA + cnblE : 0;
  /**
   * OH-17 · 1동 + 상가 기준면적 판정(PR-A3 · 계획서 Q-C ⓐ) — 한도 초과 몫 중 기준면적도 넘는 몫(`commercialSite.oh17Dong.appliedRatio` — 두 비율 중 작은 쪽)은
   * 비사업용 카드로, 나머지만 «비과세 한도 초과분» 카드로 간다. 같은 절사 규약(`floor(값 × 비율)`)이라 비사업용 몫 양도차익이 엔진 `carvedGain`과 같고,
   * 한도 초과 카드는 잔액(한도 초과 − 비사업용)이라 엔진 `limitExcessTaxableLandGain`과 같다. 남은 몫이 0이면 엔진이 echo를 싣지 않아 아래 `limitExcessCard`가 꺼지고
   * 한도 초과 몫 전체가 비사업용 카드로 간다(종전 OH-17 · 1구와 같은 분기).
   */
  const siteApplied = limitExcessCard ? (nb?.commercialSite?.oh17Dong?.appliedRatio ?? 0) : 0;
  const snGain = siteApplied > 0 ? Math.floor(cp.landTransferGain * siteApplied) : 0;
  const snA = siteApplied > 0 ? Math.floor(cp.landAcqPrice * siteApplied) : 0;
  const snE = siteApplied > 0 ? Math.floor(cp.landAppraisalDed * siteApplied) : 0;
  const snT = snGain !== 0 || snA > 0 || snE > 0 ? snGain + snA + snE : 0;

  /**
   * 주택 부분 증축(`houseExtension`) — 늘어난 한도 내 토지는 비과세에서 빠져 과세된다. 겸용 엔진이 그 몫을 주택분(`extensionLandPart.gain`)과 상가분(`extensionLandGain`)으로
   * 이미 계산했다. 주택 부수토지 카드는 몫(`houseExtensionLandShare`)을 받아 카드 엔진이 같은 식으로 과세하고, 상가분은 상가 토지 카드에서 떼어 별도 «증축분» 카드로 보낸다
   * (비과세 대상이 아닌 일반 상가 토지 — 장특 = 상가 토지 종전 공제율). 상가분은 한도 초과 몫을 뺀 토지분(`L − E`)에서 늘어난 면적 비율만큼이라 한도 초과 카드와 겹치지 않는다.
   * 취득가액·경비는 같은 면적 비율(마이크로㎡ 정수)로 나누고 양도가액이 잔액을 흡수한다 — 카드 양도차익이 엔진 `extensionLandGain`과 정확히 같다(비사업용 카드와 같은 규약).
   */
  const extArea = hp.extensionLandPart;
  const cExtGain = cp.extensionLandGain ?? 0;
  const cExtA = extArea && cExtGain !== 0 ? safeMultiplyThenDivide(cp.landAcqPrice - cnblA, toAreaMicro(extArea.addedArea), toAreaMicro(extArea.withinLimitArea)) : 0;
  const cExtE = extArea && cExtGain !== 0 ? safeMultiplyThenDivide(cp.landAppraisalDed - cnblE, toAreaMicro(extArea.addedArea), toAreaMicro(extArea.withinLimitArea)) : 0;
  const cExtT = cExtGain !== 0 ? cExtGain + cExtA + cExtE : 0;

  /**
   * 두 축을 **명시적으로 중화**한다 — `companionEngine` 스프레드가 실어 오지만 파트 카드에서는
   * 재적용되면 안 되는 값들이다.
   *
   * · **분리취득 축**(`isSeparateAcquisition` 등): 우리가 이미 토지·건물로 갈라 놓았다.
   *   남겨 두면 `calcSplitGain`이 카드 안에서 **한 번 더** 쪼갠다.
   * · **환산 축**(`useEstimatedAcquisition`): 취득가액은 겸용 엔진이 이미 환산해 넣었다.
   *   true로 두면 item이 자기 기준시가로 **다시** 환산한다.
   */
  const neutralized = {
    isSeparateAcquisition: false,
    landAcquisitionPrice: undefined,
    buildingAcquisitionPrice: undefined,
    landDirectExpenses: undefined,
    buildingDirectExpenses: undefined,
    landTransferPrice: undefined,
    buildingTransferPrice: undefined,
    saleSplitMode: undefined,
    useEstimatedAcquisition: false,
    /**
     * · **필요경비 축**(`capitalExpenditure`·`transferExpense`): 겸용 엔진이 공통 필요경비를
     *   **파트 개산공제에 이미 접어 넣었다**(`resolvePartNecessaryExpense` — 법 §100② 후문
     *   "공통되는 취득가액과 양도비용은 해당 자산의 가액에 비례하여 안분계산한다").
     *   카드가 원값을 또 들고 있으면 aggregate가 **카드마다 다시** 빼서 **카드 수만큼 배가**된다
     *   (실측: 자본적지출 1억 + 양도비 2천만에서 과세표준 1,670,099,614 → 1,317,564,948,
     *   **352,534,666 과대차감**). 각 카드의 몫은 아래 `amounts.expenses`가 이미 담고 있다.
     */
    capitalExpenditure: undefined,
    transferExpense: undefined,
    standardPriceAtAcquisition: undefined,
    standardPriceAtTransfer: undefined,
    totalPropertyTransferPrice: undefined,
    /** SR1225-60 — 카드 양도가액(과 주택분 합계)은 겸용 엔진이 나눈 값이다 — 단건 겸용처럼 §77 보상액 합계와 견주지 않는다. */
    transferPriceApportioned: true,
    /** 겸용 서브객체는 **파트로 대체**됐다 — 남기면 item이 겸용 엔진을 다시 부른다. */
    mixedUse: undefined,
    /**
     * · **§163⑨ 상속·증여 취득가액 의제**(`inheritedAcquisition`): 겸용 엔진이 상속개시일·증여일 평가액을 주택분·상가분으로
     *   **이미 안분해** 각 파트 취득가액에 넣었다(`inheritedAcquisitionDetail`). 남기면 카드마다 STEP 0.45가 **자산 전체**
     *   평가액으로 취득가액을 다시 덮어 같은 값을 카드 수만큼 뺀다 — 주 자산 겸용(상속 평가액 6억)이 전 카드 차손 · 세액 0이었다
     *   (컴패니언 배치 208,837,200 · `mixed-primary-inherited-acquisition-dup.plan.md`). 컴패니언 ④는 이 키를 아예 싣지 않는다
     *   (`ownsAcquisitionSubobject`) — 주 자산 ④는 겸용이어도 싣는다(그 화면에 칸이 없는 상속은 잔재, 증여는 「증여 신고가액」).
     *   보조 2키(`inheritedHouseValuation`·`commercialInheritanceValuation`)는 이 키가 없으면 STEP 0.45가 읽지 않는다.
     */
    inheritedAcquisition: undefined,
    /**
     * · **부담부증여(소령 §159)**(`burdenedGiftInfo`·`transferType`·`assumedDebtOverride` — info 안): 겸용 엔진이 §159 안분(채무비율 × 증여자 취득가액·개산공제)을 **이미**
     *   4부분 금액에 반영해 카드 금액으로 넘겼다. 남기면 카드마다 STEP 0.48이 자산 전체 §159를 **다시** 돌려 같은 값을 카드 수만큼 센다
     *   (실측: 단건 7,848,000 × 1.1 = 8,632,800이 190,014,000 — 카드 4장이 각각 양도차익 320,000,000). 증여세는 카드가 아니라 계약 단위 1회다
     *   (`aggregated.burdenedGift` — `burdenedGiftWholeInfo`).
     */
    burdenedGiftInfo: undefined,
    transferType: undefined,
    /**
     * · **가업상속공제 의제취득가액**(`familyBusinessInheritance` · §97의2④): 겸용 엔진 미지원(범위 밖)이다. 남기면 카드마다 STEP 0.42가
     *   자산 전체 의제취득가액으로 취득가액을 덮는다(2026-11-11 실측: 주 자산 묶음 +19,410,112 · 지분 60/40 −55,078,862). ④·⑧은 화면 잔재를
     *   막고(`sendsFamilyBusinessInheritance`), 여기는 직접 API 호출을 막는다 — 단건 겸용 엔진도 이 키를 읽지 않는다.
     */
    familyBusinessInheritance: undefined,
  } satisfies Partial<TransferTaxItemInput>;

  /** 주택이 아닌 파트 — 세대 축을 지운다(GB `buildProperties`와 같은 규약). */
  const nonHousing = {
    isOneHousehold: false,
    householdHousingCount: 0,
    residencePeriodMonths: 0,
    isRegulatedArea: false,
    wasRegulatedAtAcquisition: false,
  } satisfies Partial<TransferTaxItemInput>;

  /**
   * [표시 전용] 파트 카드의 취득가액 산정방식 — 카드는 환산 플래그를 끈 실가 item이라 결과에 방식이 남지 않는다(#10).
   * · 파트 모델(B1): 토지·건물 파트 모드 그대로. §97②2호 단서로 실비를 채택한 파트는 생략(취득가액 0 + 실비 — 실가 표시가 맞다)
   * · 총액 모델: 실거래가 · 감정/매매사례(자산 단위 `acquisitionMethod`) · 그 밖 환산. 단서 실비 채택이면 생략
   * · 상속·증여(§163⑨ 평가액 = 실지거래가액 의제)는 생략 — 종전 표시 그대로
   */
  const sep = r.separateAcquisition;
  const directChosen = (part: "land" | "building") =>
    sep ? sep.provisoGroup?.chosen === "direct" && sep.provisoGroup.parts.includes(part) : r.necessaryExpenseProviso?.chosen === "direct";
  // §163⑨ 단서 자산 합계 비교(PR-6)에서 ①·②가 이기면 입력 플래그는 꺼진 채(의제취득일 전)라도 상속·증여 직접 산정이다 — 엔진 결과로 가른다(리뷰 F3).
  const inheritedDirect =
    mixedAsset.acquisitionByInheritance ||
    mixedAsset.acquisitionByGift ||
    (r.sec163_9Comparison !== undefined && r.sec163_9Comparison.selected !== "converted");
  const totalMode: TransferTaxItemInput["displayAcquisitionMode"] =
    inheritedDirect
      ? undefined
      : mixedAsset.useActualAcquisition
        ? "actual"
        : mixedAsset.useAppraisalSalesAcquisition
          ? (companionEngine.acquisitionMethod === "salesCase" ? "salesCase" : "appraisal")
          : "estimated";
  const modeOf = (part: "land" | "building"): TransferTaxItemInput["displayAcquisitionMode"] =>
    directChosen(part) ? undefined : sep ? (part === "land" ? sep.landMode : sep.buildingMode) : totalMode;

  // §103① 단서 — 30억원 판정이 볼 물건 전체(상가 포함) 가액과 부담부증여 여부. 카드 금액에는 주택분만 남는다.
  // 겸용 단건이 판정하지 않는 물건이면 모든 카드를 판정하지 않는다 — 토지 차손으로 주택분 소득이 없는데 건물 카드만 보고 더 빼지 않는다.
  // 지분으로 나눠 신고하면 지분마다 싣는다 — 다른 지분이 판정됐으면 집계가 같은 집으로 합쳐 본다(`transfer-tax-aggregate-long-residence.ts`).
  const longResidenceCard = {
    wholePrice: mixedAsset.totalPropertyTransferPrice ?? partTransferPrice,
    burdenedGift: companionEngine.transferType === "burdened_gift",
    ...(isMixedHousingJudged(hp, housingTotalSplit) ? {} : { unjudged: true as const }),
  };
  /**
   * 나중에 취득해 비과세 보유요건을 채우지 못한 토지 — 그 소득은 «그 주택의 소득»이 아니다(겸용 엔진 `mixedExcludedLandIncome`과 같은 규칙).
   * 초과분을 받지 않을 뿐 판정은 이 카드에도 남긴다 — 주택 건물 카드가 차손이거나 소득이 0이면 사유를 실을 카드가 이것뿐이다.
   */
  const excludedLandCard = hp.laterLandExemptExcluded
    ? { longResidenceCard: { ...longResidenceCard, excludedLand: true as const, ...(hp.exemptBasis ? { oneHouse: true as const } : {}) } }
    : {};

  const card = (
    idBase: string,
    label: string,
    propertyType: TransferTaxItemInput["propertyType"],
    isBuilding: boolean,
    amounts: { transferPrice: number; acquisitionPrice: number; expenses: number },
    acquisitionDate: Date,
    extra: Partial<TransferTaxItemInput> = {},
  ): TransferTaxItemInput => ({
    ...companionEngine,
    ...neutralized,
    propertyId: `${idBase}#${assetId}`,
    propertyLabel: `${assetLabel} ${label}`.trim(),
    propertyType,
    // 고지 전용(세액 불변) — 겸용 단건 결과와 같은 고지가 나오게 카드가 잃는 사실을 싣는다.
    lawChangeNoticeFacts: {
      partOfBuildingSale: true,
      ...(r.partialUsageChange ? { usageConversion: mixedUsageConversionOf(r.partialUsageChange.direction) } : {}),
    },
    longResidenceCard,
    ...amounts,
    acquisitionDate,
    transferDate,
    // 감면은 **카드마다 같은 배열**을 싣는다 — §133② 한도는 집계 단계에서 1회 적용된다
    // (GB와 같은 규칙·같은 함수). §77의3 건물 제외 축도 그대로 따라온다.
    // 단, 상가분이 주택에서 갈라진 카드(land·building)에는 **주택 전용 감면을 싣지 않는다** — 겸용 엔진도 «상가분은 일반 건물·토지라
    //   주택 감면 대상이 아니다»(`transfer-tax-mixed-use-income-deduction.ts`)이고, 싣으면 §99의3 소득 차감이 상가분까지 갔다(V-N1 · 단건 45,000,000 ↔ 70,000,000).
    //   술어는 ⑧·⑫와 같은 `isReductionAllowedForAssetKind`(단일 소스). 상가가 주택에 흡수된 카드(`housing`)는 그대로 싣는다.
    reductions: reductionsForCommercialCard(reductionsForCard(companionEngine.reductions, isBuilding), propertyType),
    displayAcquisitionMode: modeOf(isBuilding ? "building" : "land"),
    ...(isBuilding ? {} : landOwnDate),
    ...landDateNeutral,
    ...extra,
  });

  /**
   * 조특법 §98의3·5·6·7·8 — 배율 초과 부수토지도 차감 대상이다(단건 겸용 `mixedHousingExcessLandIncome`과 같은 규칙). 이 카드는 토지라 주택 감면이
   * 빠지므로 되돌려 싣고, 상가 토지에서 온 몫은 대상이 아니라 비율로 한정한다. 겸용 엔진이 초과분을 넣지 않았으면(요건 불충족·§99·§99의3) 싣지 않는다.
   */
  const excessLandReduction = (cardGain: number): Partial<TransferTaxItemInput> => {
    const id = r.total.incomeDeduction?.appliedId;
    if (!id || !EXCESS_LAND_INCLUDED_IDS.has(id) || hp.nonBusinessTransferredGain <= 0 || cardGain <= 0) return {};
    return {
      reductions: companionEngine.reductions?.filter((x) => EXCESS_LAND_INCLUDED_IDS.has(x.type)),
      reductionHouseAcquisitionDate: bldAcqDate,
      incomeDeductionShare: { numerator: Math.min(hp.nonBusinessTransferredGain, cardGain), denominator: cardGain },
    };
  };

  const changed = usageChangePartAmounts(hp, { acquisitionPrice: hp.landAcqPrice - nblA, expenses: hp.landAppraisalDed - nblE }); // SR1225-136 — 주택 카드에서 뺀다(아래 «바꾼 부분» 카드)
  const cards = [
    card(
      MIXED_USE_PART_IDS.housingLand,
      "주택 부수토지",
      "housing",
      false,
      minusAmounts({ transferPrice: housingLandT, acquisitionPrice: hp.landAcqPrice - nblA, expenses: hp.landAppraisalDed - nblE }, changed?.land),
      landAcqDate,
      {
        totalPropertyTransferPrice: housingTotal,
        // 고가주택 + 배율 초과 — 겸용 엔진이 재산세제과-915 회신 방식으로 계산했으면(`highValueExcessRuling` echo) 카드도 같은 산식이어야 한다.
        // 이 카드의 양도차익은 배율 초과분을 뗀 한도 내 토지분(L − X)이라 X를 몫으로 싣는다(엔진 `resolveTaxableGain`이 max(0, 안분(L) − X)).
        ...(hp.highValueExcessRuling ? { highValueExcessShare: hp.nonBusinessTransferredGain } : {}),
        // 증축 증가분 — 겸용 엔진이 비과세에서 뗀 몫(주택분)을 카드 엔진이 같은 식으로 과세하도록 싣는다.
        ...(extArea && extArea.gain !== 0 ? { houseExtensionLandShare: extArea.gain } : {}),
        ...excludedLandCard,
        // 기본통칙 95-0…1 — 카드는 취득일이 토지 취득일뿐이라 «주택 부수토지로서의 보유기간»(건물 보유기간)을 모른다.
        //   겸용 엔진(`buildHousingPart`)과 같은 표1·표2 비교를 단건 엔진이 하도록 건물 취득일을 싣는다.
        appurtenantHouseAcquisitionDate: bldAcqDate,
        reductionHouseAcquisitionDate: bldAcqDate,
        // 주택분 상속·증여 부대비용 각주(3차 C-2 · 표시 전용) — 주택분 취득가액(토지·건물 합계)에 들어 있다. 토지 카드에 한 번만.
        ...(hp.inheritedAcquisitionDetail?.incidentalCost ? { inheritanceIncidentalCost: hp.inheritedAcquisitionDetail.incidentalCost } : {}),
        // 토지를 건물보다 나중에 취득한 겸용 × 구간 입력 — 겸용 엔진이 받은 토지 보유기간 중 거주 연수를 카드에도 싣는다(없으면 카드 엔진이 직접 입력 상한을 건다 — 같은 규칙).
        ...(mixedAsset.landHoldingResidencePeriodYears !== undefined ? { landHoldingResidenceMonths: mixedAsset.landHoldingResidencePeriodYears * 12 } : {}),
      },
    ),
    card(
      MIXED_USE_PART_IDS.housingBuilding,
      "주택 건물",
      "housing",
      true,
      minusAmounts({ transferPrice: hp.buildingTransferPrice, acquisitionPrice: hp.buildingAcqPrice, expenses: hp.buildingAppraisalDed }, changed?.building),
      bldAcqDate,
      { totalPropertyTransferPrice: housingTotal },
    ),
    card(
      MIXED_USE_PART_IDS.commercialLand,
      "상가 부수토지",
      wholeHouse ? "housing" : "land",
      false,
      {
        transferPrice: cp.landTransferPrice - cnblT - cExtT,
        acquisitionPrice: cp.landAcqPrice - cnblA - cExtA,
        expenses: cp.landAppraisalDed - cnblE - cExtE,
      },
      landAcqDate,
      {
        ...(wholeHouse ? { totalPropertyTransferPrice: housingTotal, ...excludedLandCard } : nonHousing),
        // 상가분 상속·증여 부대비용 각주(3차 C-2 · 표시 전용) — 상가분 취득가액(토지·건물 합계)에 들어 있다.
        ...(cp.inheritedAcquisitionDetail?.incidentalCost ? { inheritanceIncidentalCost: cp.inheritedAcquisitionDetail.incidentalCost } : {}),
      },
    ),
    card(
      MIXED_USE_PART_IDS.commercialBuilding,
      "상가 건물",
      wholeHouse ? "housing" : "building",
      true,
      {
        transferPrice: cp.buildingTransferPrice,
        acquisitionPrice: cp.buildingAcqPrice,
        expenses: cp.buildingAppraisalDed,
      },
      bldAcqDate,
      wholeHouse ? { totalPropertyTransferPrice: housingTotal } : nonHousing,
    ),
    /**
     * §104⑤ 본문 **후단** — 한 필지가 비사업용 토지와 그 외로 구분되면 **각각을 별개 자산**으로
     * 보아 산출세액을 계산한다. 그래서 별도 카드이고 `isNonBusinessLand`로 §104①8호(+10%p)를 탄다.
     */
    ...(nb
      ? [
          card(
            MIXED_USE_PART_IDS.nonBusinessLand,
            nb.commercialSite ? "부수토지(배율·기준면적 초과)" : "주택 부수토지(배율초과)", // 상가 부수토지 기준면적 판정 몫이 합류하면 주택 전용 라벨이 틀리다(계획서 Q-I)
            "land",
            false,
            limitExcessCard
              ? { transferPrice: nblT + snT, acquisitionPrice: nblA + snA, expenses: nblE + snE }
              : { transferPrice: nblT + cnblT, acquisitionPrice: nblA + cnblA, expenses: nblE + cnblE },
            landAcqDate,
            // NBL2611-C5 — 수용 의제·유예로 비사업용이 아닌 초과분은 같은 토지 카드이되 중과(+10%p)가 없다(단일 주택 `buildNblPartRateInput`과 같은 규칙).
            { ...nonHousing, isNonBusinessLand: !nb.deemedBusiness, ...excessLandReduction(limitExcessCard ? nblT + snT - nblA - snA - nblE - snE : nblT + cnblT - nblA - cnblA - nblE - cnblE) },
          ),
        ]
      : []),
    ...(limitExcessCard && cnblT - snT !== 0
      ? [card(MIXED_USE_PART_IDS.commercialLandExcess, "상가 부수토지(비과세 한도 초과분)", "land", false, { transferPrice: cnblT - snT, acquisitionPrice: cnblA - snA, expenses: cnblE - snE }, landAcqDate, nonHousing)]
      : []),
    ...(cExtT !== 0
      ? [card(MIXED_USE_PART_IDS.commercialLandExtension, "상가 부수토지(증축 증가분)", "land", false, { transferPrice: cExtT, acquisitionPrice: cExtA, expenses: cExtE }, landAcqDate, nonHousing)]
      : []),
    // SR1225-136 — 주택 세율 · 취득일부터 표1(세대 축을 지워 비과세 · 표2가 걸리지 않는다 — 단건 겸용 `usageChangeCarve`와 같다) · 중과는 단건 주택분 판정을 따른다
    ...(changed ? [card(MIXED_USE_PART_IDS.housingLandUsageChange, "주택 부수토지(상가에서 바꾼 부분)", "housing", false, changed.land, landAcqDate, { ...nonHousing, ...usageChangeCardSurcharge(r) }),
      card(MIXED_USE_PART_IDS.housingBuildingUsageChange, "주택 건물(상가에서 바꾼 부분)", "housing", true, changed.building, bldAcqDate, { ...nonHousing, ...usageChangeCardSurcharge(r) })] : []),
  ];

  /**
   * 「소득세법」 §104①2호 괄호 — 토지를 **먼저** 산 겸용은 주택을 취득하기 전의 토지 보유기간을 세지 않는다(조심 2024인3140 — 토지를 먼저 산
   * 사안이다). 주택 카드는 장특을 파트별로 계산하려고 취득일을 따로 가지므로, 세율 기산일만 주택 카드들의 §104② 기산일 중
   * 늦은 날로 맞춘다 — 단건 겸용 `rateParts`와 같은 규칙. 종전엔 카드마다 자기 취득일로 판정해 토지 2015·건물 2023-09 매매에서
   * 토지 카드가 누진(정답 70%)이었다.
   * SR1225-23(결정 Q-11) — 토지를 **나중에** 사 토지에만 단기세율이 걸리면 건물 카드에는 싣지 않는다(건물은 건물 취득일부터 센다). 위 심판례는
   * 토지의 짧은 보유기간을 건물로 옮기는 근거가 아니다. 가를지는 서브엔진이 정한 echo(`housingRatePartsSplit`)를 읽는다 — 여기서 다시 판정하지 않는다.
   * §154③ 본문으로 주택이 된 상가 카드는 같은 토지·건물
   * 날짜라 최댓값을 바꾸지 않고, 그 카드에는 이 날짜를 싣지 않는다(아래 `nonHousingForRate`).
   */
  const housingDates = cards
    .filter((c) => c.propertyType === "housing")
    .map((c) => resolveRateBasisAcquisitionDate(c).getTime());
  const housingRateBasis = Math.max(...housingDates);
  const rateBasis = housingDates.every((t) => t === housingRateBasis)
    ? {}
    : { housingRateBasisDate: new Date(housingRateBasis) };

  /**
   * 「소득세법 시행령」 §154① — 1세대1주택 비과세 보유기간은 「해당 주택」의 보유기간이다. 토지를 먼저 샀어도 주택을 취득하기
   * 전의 토지 보유는 주택부수토지로서의 보유가 아니므로, 주택 토지 카드의 기산일을 건물 카드의 기산일로 늦춘다 — 단건 겸용
   * (건물 취득일로 판정)·분리취득(`split-part-rate.anchor` A-13)과 같은 결과. 토지를 나중에 샀으면 토지 카드 자기 취득일이 이미
   * 늦으므로 그대로다(분리취득 G-3 — 나중 토지 2년 미만분은 과세). 종전엔 토지 2015·건물 2023-09에서 토지 카드가 자기 취득일로
   * 보유 2년을 채워 비과세됐다. 상가 토지 카드는 §154③ 본문으로 주택이 될 때(서브엔진이 건물 보유 2년 이상으로 비과세를
   * 판정했을 때)만 주택 카드라 늦춰도 판정이 같다 — 대상에서 뺐다.
   */
  const buildingCard = cards.find((c) => c.propertyId.startsWith(`${MIXED_USE_PART_IDS.housingBuilding}#`))!;
  const conversionFacts = usageConversionHousingCardFacts(mixedAsset, companionEngine, transferDate); // SR1225-136 — 기산일 비교도 같은 사실로
  const buildingStart = resolveBaseHoldingStartDate({ ...buildingCard, ...conversionFacts });
  const isCommercialCard = (c: TransferTaxItemInput) =>
    c.propertyId.startsWith(`${MIXED_USE_PART_IDS.commercialLand}#`) ||
    c.propertyId.startsWith(`${MIXED_USE_PART_IDS.commercialBuilding}#`);
  /**
   * 결정 #38 후속 — 증여 세대 통산(`giftHouseholdBasis`)은 카드 자기 취득일을 보지 않고 세대 보유 시작일을 돌려준다. 주택(건물)보다
   * **나중에** 취득한 토지 카드는 「소득세법 시행령」 §154①의 「해당 주택」 보유가 아니라 그 토지를 취득한 날부터 세야 하므로
   * 통산을 걸지 않는다 — 단건 겸용 엔진(`isLaterAcquiredLandHeldTooShort(토지, 건물, 양도일)` — 실제 취득일 비교)과 같은 결과.
   * 종전엔 토지 2023-10·건물 2023-09 증여(통산 시작 2000)에서 컴패니언이 붙으면 토지 카드가 비과세됐고 단건은 과세였다.
   * 상가 토지 카드도 §154③ 본문으로 주택 카드일 때 같다(단건 `exemptCommercialPartAsHouse`의 토지분 제외).
   */
  const landLaterThanBuilding = landAcqDate.getTime() > bldAcqDate.getTime();
  const laterLandOwnStart = (c: TransferTaxItemInput) =>
    landLaterThanBuilding &&
    (c.propertyId.startsWith(`${MIXED_USE_PART_IDS.housingLand}#`) ||
      c.propertyId.startsWith(`${MIXED_USE_PART_IDS.commercialLand}#`)) &&
    giftHouseholdHoldingStart(c.giftHouseholdBasis) !== undefined
      ? { exemptionHoldingStartDate: c.acquisitionDate }
      : {};
  /**
   * 조특법 §97의3·§97의4 — 특례는 주택부분(주택 토지·건물 카드)에만 붙는다. 판정은 겸용 엔진이 주택 단위로 이미 했으므로(`rental97LthdDetail`)
   * 카드에는 그 두 취득일과 채택 결과를 싣는다. 겸용 엔진이 판정하지 않았으면(§155⑳ 거주주택 등) 카드에서도 뺀다. §154③ 본문으로 주택 카드가 된 상가 카드는 대상이 아니다.
   */
  const rental97 = r.total.reductionDetails?.rental97LthdDetail;
  const rental97Card = (c: TransferTaxItemInput, isHousePart: boolean): Partial<TransferTaxItemInput> => {
    if (isHousePart && rental97) {
      const c97 = rental97 as { specialApplied?: boolean; deductionWithSpecial?: number; deductionWithoutSpecial?: number };
      const comparison =
        c97.specialApplied !== undefined && c97.deductionWithSpecial !== undefined && c97.deductionWithoutSpecial !== undefined
          ? { specialApplied: c97.specialApplied, deductionWithSpecial: c97.deductionWithSpecial, deductionWithoutSpecial: c97.deductionWithoutSpecial }
          : undefined;
      return { rental97HouseUnit: { buildingAcquisitionDate: bldAcqDate, landAcquisitionDate: landAcqDate, ...(comparison ? { comparison } : {}) } };
    }
    // §98의2도 주택부분에만 붙는다 — 주택 카드가 된 상가 카드에서 뺀다. 주택 카드는 일반 엔진이 스스로 판정한다(파트별 공제라 주택 단위 값이 필요 없다).
    const drop = (type: string) => RENTAL_97_LTHD_IDS.has(type) || (!isHousePart && type === "unsold_98_2");
    return c.reductions?.some((x) => drop(x.type)) ? { reductions: c.reductions.filter((x) => !drop(x.type)) } : {};
  };
  const changedIds = [MIXED_USE_PART_IDS.housingLandUsageChange, MIXED_USE_PART_IDS.housingBuildingUsageChange].map((id) => `${id}#`);
  return cards.map((c) => {
    if (c.propertyType !== "housing") return c;
    if (changedIds.some((p) => c.propertyId.startsWith(p))) return { ...c, ...(r.housingRatePartsSplit && c.propertyId.startsWith(changedIds[1]) ? {} : rateBasis) }; // SR1225-136 — 세율 기산만 주택 카드와 같게(SR1225-23 포함)
    /**
     * 「소득세법 시행령」 §154③ 본문은 「법 제89조제1항제3호를 적용할 때」 전부를 주택으로 본다 — 비과세 축 규정이다. 상가 카드는
     * 비과세 판정 때문에 주택 카드로 싣지만 세율은 상가 토지·건물 그대로(단건 겸용 `rateParts`의 `commercial_land`·`commercial_building`).
     * 종전엔 나중에 취득한 상가 토지(보유 2년 미만 — 비과세 제외)가 주택 단기세율(1년 미만 70%)을 받았다(정답 50%).
     */
    if (isCommercialCard(c)) return { ...c, ...conversionFacts, nonHousingForRate: true, ...rental97Card(c, false), ...laterLandOwnStart(c) };
    const laterStart =
      c.propertyId.startsWith(`${MIXED_USE_PART_IDS.housingLand}#`) && buildingStart > resolveBaseHoldingStartDate({ ...c, ...conversionFacts });
    const exemptionStart = laterStart ? { exemptionHoldingStartDate: buildingStart } : {};
    // SR1225-23 — 서브엔진이 토지·건물 세율을 갈랐으면 건물 카드는 건물 취득일부터 센다.
    const cardRateBasis = r.housingRatePartsSplit && c === buildingCard ? {} : rateBasis;
    return { ...c, ...conversionFacts, ...cardRateBasis, ...rental97Card(c, true), ...exemptionStart, ...laterLandOwnStart(c) };
  });
}

/**
 * ⑭ 컴패니언 겸용 자산 1건 → 파트 item 4~5개.
 *
 * `bundled-split-helpers.ts`의 분기에서 이리로 옮겼다 — 조립(`buildMixedUseAssetInput`)과
 * 확장(`buildMixedUsePartCards`)이 여기 함께 있는 편이 응집도가 높고, 그 파일의 800줄 정책도 지킨다.
 */
export function buildMixedUseCompanionItems(
  mixedUse: MixedUseZodPayload,
  companionEngine: TransferTaxItemInput,
  ctx: {
    transferDate: Date;
    mixedUseCtx: MixedUseCompanionContext | null;
    primaryEngineInput: {
      householdHousingCount: number;
      isRegulatedArea: boolean;
      wasRegulatedAtAcquisition: boolean;
      presaleRights?: TransferTaxItemInput["presaleRights"];
    };
  },
  asset: {
    ownershipRatio: number | undefined;
    isUnregistered: boolean | undefined;
    /** §89①3호 12억 분모(영 §156①·②) — 지분 양도 전용. */
    totalPropertyTransferPrice: number | undefined;
    assetId: string;
    assetLabel: string;
    allocatedSalePrice: number;
    /** 묶음이 지분 분할 취득(축 B — `isFullFractionalBundle`)인가 — 겸용 부담부증여가 재배분 모델 대신 단건 규칙으로 계산된다(PR-C). */
    isAxisB?: boolean;
    /** 묶음 안 겸용 BG 4부분 명세 수집(자산 id 키) — `bundled-route.ts`가 `aggregated.mixedUseBgDetailsByAsset`에 싣는다. */
    onMixedBgDetail?: (assetId: string, breakdown: MixedUseBurdenedGiftBreakdown) => void;
    /** 배율 초과분 수용 의제·유예 고지 수집(NBL2611-C5) — `bundled-route.ts`가 결과 `warnings`에 싣는다. */
    onNblNotices?: (notices: string[]) => void;
    /** SR1225-22 — 중과 판정에 쓴 양도 주택 기준시가 수집(자산 id 키) */
    onMixedSellingStd?: (assetId: string, price: number) => void;
    /**
     * §155⑳ 거주주택 · §155④⑤ 합가 상대 쪽 임대 — 선언을 받는 주 자산만 넘긴다(`route.ts`와 같은 `engineInput`).
     * 상가 카드의 주택 취급(§154③ 본문)이 이 판정을 본다. 근거 문장은 서브엔진 `warnings`가 버려지므로 `onNotices`로 돌려준다.
     */
    rentalResidence?: { input: TransferTaxInput; onNotices: (notices: string[]) => void };
  },
): TransferTaxItemInput[] {
  /**
   * ⑩ refine이 `mixed_use_house`에 `mixedUse`를 강제하고 route는 항상 컨텍스트를 넘기므로
   * 여기 도달할 수 없다. **조용히 일반 주택으로 계산하는 대신 시끄럽게 실패한다** —
   * 침묵 오산이 이 축의 유일한 위험이기 때문이다.
   */
  if (!ctx.mixedUseCtx) {
    throw new Error("겸용주택 컴패니언에 서브엔진 컨텍스트가 없습니다");
  }
  const g = ctx.mixedUseCtx.globals;
  const mixedAsset = buildMixedUseAssetInput({
    mixedUse,
    transferDate: ctx.transferDate,
    // ── 자산-수준 ──
    ownershipRatio: asset.ownershipRatio,
    isUnregistered: asset.isUnregistered,
    totalPropertyTransferPrice: asset.totalPropertyTransferPrice,
    reductions: companionEngine.reductions,
    /**
     * 가산세는 **신고서 단위**로만 부과한다 — route가 aggregate에 직접 넘긴다.
     * 파트 카드에 실으면 같은 신고 1건의 가산세가 카드 수만큼 배가된다.
     */
    filingPenaltyDetails: undefined,
    delayedPaymentDetails: undefined,
    assetContractDate: companionEngine.assetContractDate,
    // 서브엔진 `total`은 버리므로 세액에는 닿지 않는다 — 단기세율(§104②1호)·§77⑨는 카드(aggregate item)가 물려받은
    // `companionEngine.decedentAcquisitionDate`로 단건 엔진이 판정한다(anchor `transfer.route.companion-mixed-use-inheritance-decedent`).
    // 단건 겸용 route와 같은 입력을 만들기 위해서만 싣는다.
    decedentAcquisitionDate:
      companionEngine.acquisitionCause === "inheritance" ? companionEngine.decedentAcquisitionDate : undefined,
    nonHeirBequest: companionEngine.acquisitionCause === "inheritance" ? companionEngine.nonHeirBequest : undefined,
    // ── 폼-전역(세대 단위) — primary와 같은 값을 상속한다 ──
    wasRegulatedAtAcquisition: ctx.primaryEngineInput.wasRegulatedAtAcquisition,
    regionCode: g.regionCode,
    regionInDesignatedDistrict: g.regionInDesignatedDistrict,
    oneHouseExemptionProviso: g.oneHouseExemptionProviso,
    temporaryTwoHouse: g.temporaryTwoHouse,
    rightThreeYearException: g.rightThreeYearException, // SR1225-04
    // §155의3 상생임대 (P5-c) — primary와 같은 폼-전역 값을 상속한다.
    winWinRentalHouse: g.winWinRentalHouse,
    /**
     * 증여 세대 사실(결정 #38 후속) — **이 item에서** 고른다(`article89Clause2Facts`와 같은 이유). 파트 카드 비과세는 카드마다 도는 단건 엔진이
     * 같은 item의 `giftHouseholdBasis`로 §154①을 판정하므로, 서브엔진(§154③ 본문 — 상가 카드의 주택 취급)도 같은 사실을 봐야 둘이 갈리지 않는다.
     * 주 자산이 겸용인 묶음은 primary item(`...engineInput`)에 값이 있고, 함께 양도하는 겸용은 입력 경로가 없어 undefined다(⑤⑧④ 첫 자산만).
     */
    giftHouseholdBasis: companionEngine.giftHouseholdBasis,
    giftDonorHouseholdAtGift: companionEngine.giftDonorHouseholdAtGift, // 위기 취득 특례 취득 경위 배제 — 같은 item에서 고른다
    // §154⑧3호 동일세대 상속 보유 통산 — 위 증여 세대 사실과 같은 이유로 이 item에서 고른다(파트 카드 단건 판정이 같은 item의 `decedent*`를 읽는다).
    sameHouseholdInheritance: sameHouseholdInheritanceOf(companionEngine),
    householdHousingCount: ctx.primaryEngineInput.householdHousingCount,
    /**
     * §155②③ 상속주택 제외(E-14d)는 **싣지 않는다** — 파트 카드의 비과세는 aggregate item이 재판정하는데
     * 컴패니언 item은 명부(`houses`)를 싣지 않아 §155②를 볼 수 없다. 서브엔진만 제외하면 §154③ 본문
     * (상가 카드의 주택 취급)이 카드 판정과 갈린다 ⇒ 종전 동작 유지(확인 필요 — 컴패니언 × §155② 별건).
     */
    inheritedHouseExclusion: undefined,
    /**
     * §89② 세대 사실(E-7) — **이 컴패니언 item에서** 고른다. 파트 카드의 비과세는 카드마다 도는 단건 엔진이 같은 item으로
     * §89②를 판정하므로, 서브엔진(§154③ 본문 — 상가 카드의 주택 취급)도 같은 입력으로 판정해야 둘이 갈리지 않는다.
     */
    article89Clause2Facts: pickArticle89Clause2Facts(companionEngine),
    specialHouseExclusions: g.specialHouseExclusions,
    /**
     * §155⑥1호·⑦·⑧ 특례 주택 선언(S08-3)은 **싣지 않는다** — 파트 카드의 비과세는 카드마다 도는 단건 엔진이 재판정하는데
     * 컴패니언 item은 이 선언을 싣지 않으므로, 서브엔진만 의제하면 §154③ 본문(상가 카드의 주택 취급)이 카드 판정과 갈린다
     * ⇒ 종전 동작 유지(`inheritedHouseExclusion`과 같은 이유 · 확인 필요 — 컴패니언 겸용 × §155⑥⑦⑧ 별건).
     */
    article155SpecialHouses: undefined,
    rentalResidenceInput: asset.rentalResidence?.input,
    isOneHousehold: companionEngine.isOneHousehold ?? false,
    isRegulatedArea: ctx.primaryEngineInput.isRegulatedArea,
    isSelfCultivatedExpropriatedLand: g.isSelfCultivatedExpropriatedLand,
    priorReductionUsage: [],
    annualBasicDeductionUsed: undefined, // 집계 엔진이 묶음 전체에서 한 번 뺀다
    // ── §104⑦ 중과 판정 입력 ──
    rawHouses: g.rawHouses,
    houses: g.houses,
    sellingHouseId: g.sellingHouseId,
    presaleRights: ctx.primaryEngineInput.presaleRights,
    marriageMerge: g.marriageMerge,
    parentalCareMerge: g.parentalCareMerge,
    mergedHouseholdFirstHouse: g.mergedHouseholdFirstHouse, // MHS2612-MS-09
    isFirstTransferredInMerge: g.isFirstTransferredInMerge,
    gracePeriod: g.gracePeriod,
    unavoidableOutsideCapitalHouse: g.unavoidableOutsideCapitalHouse,
    // 겸용 × 부담부증여 — 함께 양도 묶음 안이면 엔진이 재배분 채무(`assumedDebtOverride`)·구분 불분명·보충적평가 승만 규칙으로 계산한다(MB-19~21 · PR-B).
    //   `transferType`이 부담부증여인 item만 싣는다 — info는 ④가 컴패니언·주 자산 모두 `buildBurdenedGiftInfo`로 만들고 묶음이면 override를 얹는다.
    //   증여자의 취득원인(MB-5·8·9·15가 읽는 값)은 아래 `acquisitionCause`(= item의 취득원인) 그대로다 — 단건의 `data.acquisitionCause`와 같은 출처.
    burdenedGift: companionEngine.transferType === "burdened_gift" ? companionEngine.burdenedGiftInfo : undefined,
    burdenedGiftInBundle: companionEngine.transferType === "burdened_gift" ? true : undefined,
    burdenedGiftAxisB: companionEngine.transferType === "burdened_gift" && asset.isAxisB === true ? true : undefined,
    acquisitionCause: companionEngine.acquisitionCause,
    // US-07 — 분양권 상속 답도 그 자산의 것이다(컴패니언 item은 상속일 때만 싣는다 — `bundled-split-helpers.ts`). 취득 원인과 함께 있어야 STEP 0.45 게이트가 카드 판정과 갈리지 않는다.
    inheritedPresaleCompletedByHeir: companionEngine.inheritedPresaleCompletedByHeir,
    surchargeReliefHouse: companionEngine.surchargeReliefHouse,
    filedFrom2027: companionEngine.filedFrom2027,
    longResidence: undefined, // 서브엔진 `total`은 버린다 — 기본공제는 집계가 카드의 `longResidenceFacts`로 판정한다
    // NBL2611-C5 — 배율 초과분 수용 의제·유예 사실도 그 자산의 item 값이다(주 자산 묶음은 primary item = `...engineInput`).
    appurtenantExcessFacts: companionEngine.appurtenantExcessFacts,
  });
  return buildMixedUsePartCards(
    companionEngine,
    mixedAsset,
    asset.allocatedSalePrice,
    ctx.transferDate,
    ctx.mixedUseCtx.rates,
    asset.assetId,
    asset.assetLabel,
    asset.onMixedBgDetail ? (b) => asset.onMixedBgDetail!(asset.assetId, b) : undefined,
    // 묶음에는 겸용이 둘 이상일 수 있어 어느 자산의 고지인지 `[자산명]` 접두로 밝힌다(0061 고지와 같은 규약).
    asset.onNblNotices ? (n) => asset.onNblNotices!(n.map((t) => (asset.assetLabel ? `[${asset.assetLabel}] ${t}` : t))) : undefined,
    asset.rentalResidence?.onNotices,
    asset.onMixedSellingStd ? (price) => asset.onMixedSellingStd!(asset.assetId, price) : undefined,
  );
}
