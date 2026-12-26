/**
 * ⑧ — 같은 날 취득 주택의 배율 초과 부수토지 분리 입력(취득시 3칸 + 양도시 2칸) 필수 (#17 · S08-1).
 *
 * 토지 면적이 정착면적 × 법정 배율을 넘으면 초과분(비사업용 토지 — 소득세법 §104의3①5호)을 떼어 과세해야 하고, 떼려면 토지·건물 가액 구분이
 * 필요하다. 법정 구분 방식은 영 §166⑥ · 부가가치세법 시행령 §64①1호의 **기준시가 안분**이다(자동 안분 fallback이 아니다).
 *
 * 요구는 ⑤ 입력 카드(`HousingExcessSplitCard`)가 열리는 조건과 **같은 술어**(`housingExcessNeedsLandSplit`)에서만 걸린다 —
 * 노출 ⇔ 요구 ⇔ ④ 전송 ⇔ 엔진 게이트가 한 값이라 칸 없는 요구(막다른 길)가 없다. 입력 순서는 계산 순서(취득시 → 양도시)다.
 */
import { footprintExtensionSplitReason } from "./house-footprint-extension";
import { parseAmount } from "@/lib/calc/number-parse";
import { housingExcessAreaOfAsset, housingExcessNeedsLandSplit, housingExcessUsesInheritedTotal, housingExcessZonePending } from "./housing-excess-split";
import { housingExcessCapexParts, housingExcessNeedsCapexSplit } from "./housing-excess-split";
import { appurtenantLimitShareOfAssets } from "./housing-excess-split";
import { appurtenantCardsZoneMessage } from "./appurtenant-card-zone-pending";
import { appurtenantCardsZoneShortfall } from "./appurtenant-card-zone-pending";
import { appurtenantCardsFootprintMissing } from "./appurtenant-card-zone-pending";
import { appurtenantCardsFootprintMessage } from "./appurtenant-card-zone-pending";
import { housingExcessPartModeMismatch } from "./housing-excess-split";
import { housingExcessNeedsCarryoverParts } from "./housing-excess-split";
import { housingExcessNeedsBgStdSplit } from "./housing-excess-split";
import { housingExcessAcqContractParts, housingExcessNeedsAcqContract } from "./housing-excess-acq-contract";
import { resolveLandStdAtTransfer } from "./transfer-tax-split-acq-mode";
import { fieldError } from "./transfer-tax-validate-field";
import { parseDecimal } from "@/lib/calc/number-parse";
import { effectiveSelfOwns } from "./self-owns-scope";
import { isBeforeHousePriceFirstDisclosure } from "@/lib/tax-engine/housing-excess-split";
import {
  APARTMENT_ACQ_PRICE_SENTENCE,
  housingConvertedPriceName,
  housingDisclosedPriceName,
  housingFirstDisclosureDateNote,
  resolveHousingKind,
} from "./phd-housing-term";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

const positive = (v: string | undefined): boolean => parseAmount(v ?? "") > 0;

export function validateHousingExcessSplitInputs(
  a: AssetForm,
  label: string,
  transferDate: string | undefined,
  /** 첫 자산이 아님(함께 양도 카드) — ④⑤와 같은 술어(`index > 0`). §164⑦ PHD 경로는 첫 자산에만 닿는다. */
  isNonPrimary = false,
  /** 함께 양도 자산이 있다(첫 자산 포함) — 파트 이월과세를 못 쓴다 */
  bundled = isNonPrimary,
): string | null {
  if (housingExcessZonePending(a, isNonPrimary)) {
    return fieldError(
      "appurtenantLandZone",
      `${label}: 토지 면적이 건물 정착면적의 3배를 넘습니다 — 부수토지 인정 한도 배율을 정하려면 「부수토지 소재지 구분」을 선택하세요. 한도 초과분은 1세대1주택 비과세에서 제외되고 비사업용 토지로 과세됩니다 (소득세법 §104의3①5호·시행령 §154⑦·§168의12).`,
    );
  }
  // #17 후속(F1·G2) — 별개취득 토글 ON + 같은 날짜면 파트 방식 라디오가 자산 단위 라디오와 함께 화면에 있다 → 어긋나면 그 라디오로.
  //   배율 한도 이내·함께 양도 주택 카드도 같다(두 라디오 중 하나가 계산에 반영되지 않는다) — 그래서 분리 경로 판정·주 자산 판정보다 앞이다.
  const modeMismatch = housingExcessPartModeMismatch(a);
  // 토글 ON + 빈 토지 취득일은 일반 게이트(`validateSeparateLandDateRequired` — 이 검사보다 앞)가 라디오와 무관하게 막는다. 여기에 닿는 것은 그 게이트가
  // 범위 밖으로 두는 «토지를 다른 원인으로 취득(D1)» 호스트뿐이다 — 건물 라디오가 어긋나면 토지 취득일 칸으로 먼저 보낸다(같은 칸·같은 안내).
  if (modeMismatch === "landAcquisitionDate") {
    return fieldError(
      "landAcquisitionDate",
      `${label}: 「토지·건물 취득일 다름」을 켰으므로 토지 취득일을 입력하세요 — 토지·건물 취득가액 방식이 위 「취득가액 산정 방식」과 다릅니다. ` +
        "토지를 다른 날 취득했으면 토지·건물 방식을 각각 쓰고, 같은 날 취득했으면 위 방식 하나로 계산합니다.",
    );
  }
  if (modeMismatch) {
    const part = modeMismatch === "landAcqMode" ? "토지" : "건물";
    return fieldError(
      modeMismatch,
      `${label}: 토지·건물을 같은 날 취득한 주택은 위 「취득가액 산정 방식」 하나로 취득가액을 계산합니다 — ` +
        `「${part} 취득가액 방식」을 그 방식과 같게 선택하세요. 토지를 다른 날 취득했다면 토지 취득일을 고치세요.`,
    );
  }
  if (housingExcessNeedsCarryoverParts(a, transferDate, bundled)) {
    return fieldError(
      "carryoverDonorSplit",
      `${label}: 토지 면적이 건물 정착면적의 지역별 배율 한도를 넘습니다 — 초과분은 비사업용 토지로 분리해 과세하므로 「증여자 토지·건물 나눠 입력」을 켜고 토지·건물의 증여자 취득가액과 증여 신고가액을 각각 입력하세요. ` +
        "증여자가 같은 날 함께 취득해 구분 금액이 없으면 취득 당시 기준시가 비율로 나눈 금액을 입력합니다 (소득세법 §104의3①5호·시행령 §166⑥).",
    );
  }
  if (housingExcessNeedsBgStdSplit(a, transferDate, isNonPrimary)) return validateBgExcessStd(a, label, transferDate);
  if (!housingExcessNeedsLandSplit(a, transferDate, isNonPrimary)) return null;
  const excess = housingExcessAreaOfAsset(a, transferDate);
  const extensionReason = footprintExtensionSplitReason(a, transferDate, excess, isNonPrimary);
  const head = extensionReason ? `${label}: ${extensionReason} (소득세법 §89①3호·시행령 §166⑥).` :
    `${label}: 토지 면적이 건물 정착면적의 지역별 배율 한도를 ${excess.toFixed(2)}㎡ 넘습니다 — 한도 초과분은 1세대1주택 비과세에서 제외되고 비사업용 토지로 분리 과세하므로 ` +
    "토지·건물 가액을 나눌 기준시가가 필요합니다 (소득세법 §89①3호·§104의3①5호·시행령 §166⑥).";
  const kind = resolveHousingKind(a);
  // #17-5 ② — 보충적 평가 상속·증여 주택은 취득시 개별주택가격 총액을 상속·증여 평가액으로 쓴다(평가액 칸이 정본 — ⑧이 따로 요구하지 않는다).
  if (!housingExcessUsesInheritedTotal(a, transferDate, isNonPrimary) && !positive(a.standardPriceAtAcq)) {
    return fieldError(
      "standardPriceAtAcq",
      // 이름은 ⑤ 카드(`HousingExcessSplitCard`)와 같은 단일 정의 — 주택 종류 신호(`resolveHousingKind`)를 따른다
      // 공동주택은 취득일로 단정하지 않는다 — ⑤ 카드 hint와 같은 핵심 문장(`APARTMENT_ACQ_PRICE_SENTENCE`)
      kind === "apartment"
        ? `${head} ${APARTMENT_ACQ_PRICE_SENTENCE}.`
        : isBeforeHousePriceFirstDisclosure(a.acquisitionDate)
        ? `${head} 취득일이 ${housingDisclosedPriceName(kind)} 최초 공시일${housingFirstDisclosureDateNote(kind)} 전이라 영 §164⑦ 산식으로 계산한 ${housingConvertedPriceName(kind)}(부수토지 포함 총액)을 입력하세요.`
        : `${head} 취득 당시 ${housingDisclosedPriceName(kind)}(부수토지 포함 총액)을 입력하세요.`,
    );
  }
  if (!positive(a.standardPricePerSqmAtAcq)) {
    return fieldError("standardPricePerSqmAtAcq", `${head} 취득 당시 ㎡당 개별공시지가를 입력하세요.`);
  }
  if (!positive(a.buildingStandardPriceAtAcq)) {
    return fieldError("buildingStandardPriceAtAcq", `${head} 취득 당시 건물 기준시가를 입력하세요 (${housingDisclosedPriceName(kind)}을 토지 : 건물 기준시가 비율로 나눕니다).`);
  }
  // #17-6 — 취득 당시 계약서 토지·건물 구분금액(선택). 하나라도 채우면 둘 다 필수이고 합이 취득가액과 같아야 한다(자동 보정·자동 안분 금지).
  //   칸이 열리는 조건(`housingExcessNeedsAcqContract`)은 ⑤·④와 같은 술어다 — 칸이 안 열리면 잔재가 있어도 요구하지 않는다.
  if (housingExcessNeedsAcqContract(a, transferDate)) {
    const c = housingExcessAcqContractParts(a);
    if (c.entered) {
      const contractHead =
        `${label}: 취득 당시 계약서 토지·건물 구분금액을 입력하면 토지 금액과 건물 금액을 모두 입력해야 하고 합이 취득가액과 같아야 합니다 ` +
        "(소득세법 §100②·③ — 자동으로 나머지를 채우지 않습니다).";
      if (c.land === null) return fieldError("acqContractLandPrice", `${contractHead} 토지 금액을 입력하세요.`);
      if (c.building === null) return fieldError("acqContractBuildingPrice", `${contractHead} 건물 금액을 입력하세요.`);
      if (c.land + c.building !== c.total) {
        return fieldError(
          "acqContractLandPrice",
          `${contractHead} 토지 금액 ${c.land.toLocaleString("ko-KR")} + 건물 금액 ${c.building.toLocaleString("ko-KR")} = ${(c.land + c.building).toLocaleString("ko-KR")}이 취득가액 ${c.total.toLocaleString("ko-KR")}과 다릅니다.`,
        );
      }
    }
  }
  if (!(resolveLandStdAtTransfer(a) != null && (resolveLandStdAtTransfer(a) ?? 0) > 0)) {
    return fieldError("standardPricePerSqmAtTransfer", `${head} 양도 당시 ㎡당 개별공시지가를 입력하세요 (양도 당시 토지 기준시가 = 단가 × 양도 면적).`);
  }
  if (!positive(a.buildingStandardPriceAtTransfer)) {
    return fieldError("buildingStandardPriceAtTransfer", `${head} 양도 당시 건물 기준시가를 입력하세요.`);
  }
  // #17 후속 — 자산 전체 자본적지출의 토지분(건물분 = 전체 − 토지분). 분리 계산은 파트 값만 읽고, 자본적지출은 §100② 후문의 안분 대상이 아니다.
  if (housingExcessNeedsCapexSplit(a, transferDate, isNonPrimary)) {
    const { total, land, building } = housingExcessCapexParts(a);
    const capexHead =
      `${label}: 배율 초과분을 나눠 계산하므로 자본적지출 ${total.toLocaleString("ko-KR")}의 토지분·건물분 귀속이 필요합니다 — 자본적지출은 공통 비용 안분 대상이 아닙니다 (소득세법 §100② 후문 · §97②2호).`;
    if (land === null) return fieldError("housingExcessLandCapex", `${capexHead} 그중 토지분 자본적지출을 입력하세요 (전부 건물분이면 0).`);
    if (building === null) return fieldError("housingExcessLandCapex", `${capexHead} 토지분은 0 이상 ${total.toLocaleString("ko-KR")} 이하여야 합니다.`);
  }
  return null;
}

/** 부담부증여 × 같은 날 취득 — 초과분 분리의 기준시가 6칸(⑤ 카드와 ② 양도정보·§159 블록이 나눠 받는다). 순서는 취득시 → 양도시. */
function validateBgExcessStd(a: AssetForm, label: string, transferDate: string | undefined): string | null {
  const head =
    `${label}: 토지 면적이 건물 정착면적의 지역별 배율 한도를 ${housingExcessAreaOfAsset(a, transferDate).toFixed(2)}㎡ 넘습니다 — 초과분은 비사업용 토지로 분리해 과세하므로 ` +
    "토지·건물 가액을 나눌 기준시가가 필요합니다 (소득세법 §104의3①5호·시행령 §159·§166⑥).";
  const name = housingDisclosedPriceName(resolveHousingKind(a));
  if (!positive(a.standardPriceAtAcq)) return fieldError("standardPriceAtAcq", `${head} 취득 당시 ${name}(부수토지 포함 총액)을 입력하세요.`);
  if (!positive(a.standardPricePerSqmAtAcq)) return fieldError("standardPricePerSqmAtAcq", `${head} 취득 당시 ㎡당 개별공시지가를 입력하세요.`);
  if (!positive(a.buildingStandardPriceAtAcq)) return fieldError("buildingStandardPriceAtAcq", `${head} 취득 당시 건물 기준시가를 입력하세요.`);
  if (!positive(a.standardPriceAtTransfer)) return fieldError("standardPriceAtTransfer", `${head} 양도 당시 ${name}(부수토지 포함 총액)을 입력하세요.`);
  if (!((resolveLandStdAtTransfer(a) ?? 0) > 0)) return fieldError("standardPricePerSqmAtTransfer", `${head} 양도 당시 ㎡당 개별공시지가를 입력하세요.`);
  if (!positive(a.buildingStandardPriceAtTransfer)) return fieldError("buildingStandardPriceAtTransfer", `${head} 양도 당시 건물 기준시가를 입력하세요.`);
  return null;
}

/**
 * V9 — 주택 부수토지 배율 판정 필수 입력(「소득세법 시행령」 제168조의12).
 * 토지 면적이 정착면적의 **3배**(최소 배율)를 넘으면 어느 용도지역이든 한도 초과 가능성이 있으므로 소재지 구분이 필수다. 미입력 시 엔진은
 * 배율 판정 자체를 하지 않고(R-7 — 미입력 fallback 3배는 초과면적을 과다 산출해 납세자에게 불리) 초과분이 조용히 누락된다.
 * 3배 이하이면 어느 배율을 써도 초과가 없으므로 요구하지 않는다(차단 범위 최소화).
 * 토지만 본인도 요구한다 — 엔진이 그 토지의 초과분을 비사업용으로 나눈다(`resolveAppurtenantZoneInputs`). 건물만 본인은 초과 토지를 갖지 않는다.
 * 매매사례가액 분기(`validateAssetAcquisition`)는 분리 검증 전에 반환하므로 거기서도 이 함수를 부른다.
 */
export function appurtenantZoneRequiredError(
  asset: Pick<AssetForm, "assetKind" | "isMixedUseHouse" | "selfOwns" | "appurtenantLandZone" | "buildingFootprintArea" | "acquisitionArea">,
  label: string,
): string | null {
  if (
    asset.assetKind !== "housing" ||
    asset.isMixedUseHouse ||
    (effectiveSelfOwns(asset) ?? "both") === "building_only" ||
    asset.appurtenantLandZone !== undefined
  )
    return null;
  const footprint = parseDecimal(asset.buildingFootprintArea);
  const landArea = parseDecimal(asset.acquisitionArea);
  if (!(footprint > 0 && landArea > footprint * 3)) return null;
  return fieldError("appurtenantLandZone", `${label}: 토지 면적(${landArea}㎡)이 건물 정착면적의 3배를 초과합니다 — 부수토지 인정 한도 배율을 정하려면 「부수토지 소재지 구분」을 선택하세요. 한도 초과분은 1세대1주택 비과세에서 제외되고 비사업용 토지로 과세됩니다 (소득세법 §104의3①5호·시행령 §168의12).`);
}

/**
 * NBL2611-V4-HS02 — 함께 양도 부수토지 카드를 합친 소재지 구분 필수 입력. 주 자산 주택 카드가 대상이다.
 * 「주택 카드 토지(본인 소유일 때) + 같은 묶음 부수토지 카드 면적 합계」가 정착면적 × 3을 넘으면 소재지 구분이 필수다.
 * 비면 route 컴패니언 분리(`resolveCompanionSplit`)가 최소 배율(3배)을 조용한 기본값으로 써 5배·10배 지역의 한도 이내 토지를 초과분으로 과세한다.
 * ⑫ `refineAppurtenantCardsZone`이 같은 술어(`appurtenantCardsZoneShortfall`)로 직접 API도 막는다.
 * 주택 카드 자기 토지만으로 3배를 넘는 경우는 `appurtenantZoneRequiredError` · `housingExcessZonePending`이 받는다(둘 다 부수토지 카드를 세지 않는다).
 */
export function appurtenantCardsZoneError(asset: AssetForm, companions: readonly AssetForm[], label: string): string | null {
  if (!isAppurtenantCardHousePrimary(asset) || asset.appurtenantLandZone !== undefined) return null;
  const share = appurtenantLimitShareOfAssets(asset, companions);
  const shortfall = appurtenantCardsZoneShortfall({
    footprintM2: parseDecimal(asset.buildingFootprintArea),
    houseLandAreaM2: share.houseLandAreaM2,
    cardsAreaM2: share.appurtenantCardsAreaM2,
  });
  return shortfall ? fieldError("appurtenantLandZone", appurtenantCardsZoneMessage(label, shortfall)) : null;
}

/**
 * SR1225-05(Q-4 (가)) — 주 자산 주택 카드 + 함께 양도 부수토지 카드: 주택 카드의 건물 정착면적 필수(⑫ `refineAppurtenantCardsFootprint`와 같은 술어).
 * 소재지 구분 검사(`appurtenantCardsZoneError`)보다 앞이다 — 그 검사는 정착면적이 있어야 한도를 잰다.
 */
export function appurtenantCardsFootprintError(asset: AssetForm, companions: readonly AssetForm[], label: string): string | null {
  if (!isAppurtenantCardHousePrimary(asset)) return null;
  const missing = appurtenantCardsFootprintMissing({
    footprintM2: parseDecimal(asset.buildingFootprintArea),
    appurtenantCardCount: companions.filter((c) => c.assetKind === "land" && c.landNature === "appurtenant").length,
  });
  return missing ? fieldError("buildingFootprintArea", appurtenantCardsFootprintMessage(label)) : null;
}

/** SR1225-28 — 부수토지 카드의 짝이 되는 주 자산(일반 주택 · 재개발 완공 아파트). 겸용은 ⑧이 묶음 자체를 막는다(`mixedUseAppurtenantCardBundle`). */
function isAppurtenantCardHousePrimary(asset: Pick<AssetForm, "assetKind" | "isMixedUseHouse">): boolean {
  return (asset.assetKind === "housing" && !asset.isMixedUseHouse) || asset.assetKind === "redevelopment_apt";
}
