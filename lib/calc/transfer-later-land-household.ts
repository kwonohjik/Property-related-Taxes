/**
 * 증여·상속으로 받은 **나중 부수토지의 동일세대 질문** — ⑤ 노출·④ 전송·⑧ 필수가 함께 쓰는 한 술어 (설계 `docs/00-pm/later-land-residence-requirement.plan.md` §9).
 *
 * 질문이 열리는 자산은 두 갈래다.
 * - `split` 분리취득 주택(D1): 건물 매매·신축 + 토지 상속·증여·이월과세
 * - `card`  주 주택에 딸려 함께 양도하는 부수토지 카드
 * 둘 다 「1세대1주택 ∧ 토지 취득일이 주택보다 나중 ∧ 2017.8.3 이후 ∧ 토지 취득일에 조정대상지역」일 때만 묻는다(그 밖에는 토지분 거주요건이 없다).
 * 통째 이월과세인데 증여자의 토지·건물 취득일이 다른 경우는 새로 묻지 않고 이미 필수인 주택 질문(`carryover.donorSameHousehold`)의 답을 쓴다.
 */
import { judgeRegulatedArea } from "@/lib/regulated-area";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { sumResidenceMonthsFrom } from "@/lib/stores/calc-wizard-asset-residence";
import { isUsageConversionActive } from "@/lib/stores/calc-wizard-asset-usage-conversion";
import type { TransferFormData } from "@/lib/stores/calc-wizard-form.types";
import { ONE_HOUSE_RESIDENCE } from "@/lib/tax-engine/legal-codes/transfer";
import { effectiveSelfOwns } from "./self-owns-scope";
import { appurtenantCardAfterPrimaryHouse } from "./transfer-land-holding-residence-scope";
import { effectiveCarryoverDonorSplit, landCauseDisplay } from "./transfer-land-part-cause";
import { landRegulatedAtAcquisitionPayload, type LandLocation } from "./transfer-later-land-regulated";
import { carryoverHouseholdFactVisible, primaryAcquisitionDateOf } from "./transfer-tax-api-carryover";
import { isFullFractionalBundle, mergePrimaryBasic, primaryEnginePropertyType } from "./transfer-tax-api-helpers";
import type { IssueField } from "./transfer-tax-validate-field";

export type LandHouseholdFormContext = Pick<TransferFormData, "assets" | "assetSplitMode" | "regionCode" | "isOneHousehold">;

/** ④가 거주 겹침을 셀 때 읽는 거주 칸의 자산 — 거주를 승계하는 카드·지분은 주 자산이다. */
export type LandResidenceSource = Pick<AssetForm, "residenceInputMode" | "residencePeriods"> &
  Parameters<typeof isUsageConversionActive>[0] & { residentialUseStartDate?: string };

export interface LandHouseholdQuestion {
  cause: "gift" | "inheritance";
  answerField: "landGiftSameHousehold" | "landDecedentSameHousehold";
  answer: "" | "yes" | "no";
  host: "split" | "card";
  /** 이월과세 — 증여자와의 관계를 알아 질문 문구를 관계별로 고른다 */
  isCarryover: boolean;
  donorRelation: AssetForm["giftDonorRelation"];
  /** 토지 취득일(증여일·상속개시일) */
  landDate: string;
  /** 증여자·피상속인의 토지 취득일과 그 입력칸 */
  basisDate: string;
  basisField: IssueField;
  location: LandLocation;
  formRegionCode?: string;
}

/** 그 자산을 읽는 사본 — 축 B 지분 카드는 ④·⑧처럼 첫 카드의 기본정보를 병합한다. */
function viewOf(asset: AssetForm, form: LandHouseholdFormContext) {
  const index = form.assets.findIndex((a) => a.assetId === asset.assetId);
  const isFirst = index <= 0;
  const primary = isFirst ? asset : form.assets[0];
  const axisB = !isFirst && isFullFractionalBundle(form.assets, form.assetSplitMode);
  return { view: axisB ? mergePrimaryBasic(asset, primary) : asset, primary, isFirst, axisB };
}

const hasLocation = (a: LandLocation) => !!(a.regionCode || a.addressRoad || a.addressJibun);

export function landHouseholdQuestion(asset: AssetForm, form: LandHouseholdFormContext): LandHouseholdQuestion | null {
  if (form.isOneHousehold !== true) return null; // 1세대1주택이 아니면 거주요건 자체가 없다
  const { view, primary, isFirst, axisB } = viewOf(asset, form);
  if (view.transferType === "burdened_gift") return null;

  const isCard = !isFirst && appurtenantCardAfterPrimaryHouse(view, primary);
  let cause: string;
  if (isCard) {
    cause = view.acquisitionCause;
    // 수유자(상속인이 아닌 사람)의 유증은 §154⑧3호의 「상속인」이 아니다
    if (cause === "inheritance" && view.nonHeirBequest) return null;
  } else {
    if (primaryEnginePropertyType(view) !== "housing" || effectiveSelfOwns(view) === "building_only") return null;
    cause = landCauseDisplay(view);
  }
  if (cause !== "inheritance" && cause !== "gift" && cause !== "carryover_gift") return null;

  const isCarryover = cause === "carryover_gift";
  const carry = isCarryover ? (isCard ? view.carryover : view.landCarryover) : undefined;
  if (carry?.donorDeceased) return null;

  const inherited = cause === "inheritance";
  const landDate = isCard ? primaryAcquisitionDateOf(view) : isCarryover ? view.landCarryover?.giftRegistryDate : view.landAcquisitionDate;
  const houseDate = isCard ? primaryAcquisitionDateOf(primary) : primaryAcquisitionDateOf(view);
  if (!landDate || landDate < ONE_HOUSE_RESIDENCE.prePolicyDate) return null;

  // 소재지 — ④와 같은 쪽: 카드는 짝 주택(없으면 자신), 축 B 지분은 첫 카드, 그 밖은 자신. 폼-전역 법정동코드는 첫 자산의 값이다.
  const location: LandLocation = isCard ? (hasLocation(primary) ? primary : view) : axisB ? primary : view;
  const formRegionCode = isCard || isFirst || axisB ? form.regionCode : undefined;
  if (landRegulatedAtAcquisitionPayload(location, { landDate, houseDate }, formRegionCode).landWasRegulatedAtAcquisition !== true) return null;

  const answerField = inherited ? "landDecedentSameHousehold" : "landGiftSameHousehold";
  const basisDate = isCarryover
    ? carry?.donorAcquisitionDate
    : isCard
      ? inherited ? view.decedentAcquisitionDate : view.donorAcquisitionDate
      : inherited ? view.landDecedentAcquisitionDate : view.landDonorAcquisitionDate;
  const basisField: IssueField = isCarryover
    ? isCard ? "carryover.donorAcquisitionDate" : "landCarryover.donorAcquisitionDate"
    : isCard
      ? inherited ? "decedentAcquisitionDate" : "donorAcquisitionDate"
      : inherited ? "landDecedentAcquisitionDate" : "landDonorAcquisitionDate";
  return {
    cause: inherited ? "inheritance" : "gift",
    answerField,
    answer: view[answerField] ?? "",
    host: isCard ? "card" : "split",
    isCarryover,
    donorRelation: (carry?.donorRelation ?? "") as AssetForm["giftDonorRelation"],
    landDate,
    basisDate: basisDate ?? "",
    basisField,
    location,
    formRegionCode,
  };
}

/**
 * 통째 이월과세인데 증여자의 토지·건물 취득일을 나눠 입력한 첫 자산 — 엔진이 토지·건물을 별개 취득으로 계산해 토지분 거주요건이 설 수 있다.
 * 증여자 토지 취득일이 건물보다 빠르거나 같아도, 이월과세를 적용하지 않은 계산(토지 = 증여일)은 토지가 세대 보유 개시보다 나중이다. 선후는 엔진이 가른다.
 */
function wholeCarryoverDates(asset: AssetForm, form: LandHouseholdFormContext) {
  const { isFirst } = viewOf(asset, form);
  if (!effectiveCarryoverDonorSplit(asset, { isNonPrimary: !isFirst })) return null;
  const landDonor = asset.landCarryover?.donorAcquisitionDate ?? "";
  const giftDate = asset.carryover?.giftRegistryDate ?? "";
  if (!giftDate) return null;
  return { landDonor, giftDate };
}

function regulatedOn(location: LandLocation, date: string, formRegionCode: string | undefined): boolean | undefined {
  const regionCode = location.regionCode || formRegionCode || undefined;
  const address = location.addressRoad || location.addressJibun || undefined;
  if (!regionCode && !address) return undefined;
  return judgeRegulatedArea({ address, regionCode, inDistrict: location.regionCode ? location.regionInDesignatedDistrict : undefined }, date).isRegulated;
}

export interface LandSameHouseholdWire {
  cause: "gift" | "inheritance";
  basisDate: string;
  residenceMonths?: number;
  wasRegulatedAtBasisDate?: boolean;
}

function toWire(
  cause: "gift" | "inheritance",
  basisDate: string,
  location: LandLocation,
  formRegionCode: string | undefined,
  residence: LandResidenceSource | undefined,
): LandSameHouseholdWire {
  const regulated = regulatedOn(location, basisDate, formRegionCode);
  let residenceMonths: number | undefined;
  if (residence?.residenceInputMode === "interval") {
    // 용도변경 주택은 주거용 사용일 이전 거주를 합계에서 이미 잘랐다 — 겸침도 같은 시작일로 자른다.
    const conv = isUsageConversionActive(residence) ? residence.residentialUseStartDate : undefined;
    residenceMonths = sumResidenceMonthsFrom(residence.residencePeriods ?? [], conv && conv > basisDate ? conv : basisDate);
  }
  return {
    cause,
    basisDate,
    ...(residenceMonths !== undefined ? { residenceMonths } : {}),
    ...(regulated !== undefined ? { wasRegulatedAtBasisDate: regulated } : {}),
  };
}

/** ④ — 「예」로 답했고 기준일이 있을 때만 동일세대 사실을 싣는다. 질문이 닫힌 자산에 남은 답은 읽지 않는다. */
export function landHouseholdPayload(
  asset: AssetForm,
  form: LandHouseholdFormContext,
  residence: LandResidenceSource | undefined,
): { landSameHousehold?: LandSameHouseholdWire; landWasRegulatedAtAcquisition?: boolean } {
  const q = landHouseholdQuestion(asset, form);
  if (q) {
    if (q.answer !== "yes" || !q.basisDate || q.basisDate >= q.landDate) return {};
    return { landSameHousehold: toWire(q.cause, q.basisDate, q.location, q.formRegionCode, residence) };
  }
  const whole = wholeCarryoverDates(asset, form);
  if (!whole) return {};
  // 통째 이월과세는 본문의 토지일 = 건물일(증여일)이라 일반 술어가 조정 여부를 싣지 않는다 — 법정동코드가 없는 자산도 증여일 기준 값을 보낸다.
  const giftRegulated = regulatedOn(asset, whole.giftDate, form.regionCode);
  const sameHousehold =
    !!asset.carryover && carryoverHouseholdFactVisible(asset) && asset.carryover.donorSameHousehold === "yes" && !!whole.landDonor && whole.landDonor < whole.giftDate;
  return {
    ...(giftRegulated !== undefined ? { landWasRegulatedAtAcquisition: giftRegulated } : {}),
    ...(sameHousehold ? { landSameHousehold: toWire("gift", whole.landDonor, asset, form.regionCode, residence) } : {}),
  };
}

/** ⑧ — 질문이 열렸으면 답이 있어야 하고, 「예」면 다시 판정할 기준일이 토지 취득일보다 앞이어야 한다. */
export function landHouseholdIssue(asset: AssetForm, form: LandHouseholdFormContext): { field: IssueField; message: string } | null {
  const q = landHouseholdQuestion(asset, form);
  if (!q) return null;
  const gift = q.cause === "gift";
  if (q.answer === "") {
    return {
      field: q.answerField,
      message: gift
        ? "토지를 증여한 사람과 증여일부터 양도일까지 계속 같은 세대였는지 선택하세요 — 토지분 거주요건 적용이 달라집니다."
        : "토지를 상속받을 당시 피상속인과 동일세대였는지 선택하세요 — 토지분 거주요건 적용이 달라집니다.",
    };
  }
  if (q.answer !== "yes") return null;
  if (!q.basisDate) {
    return {
      field: q.basisField,
      message: `토지 ${gift ? "증여자" : "피상속인"} 취득일을 입력하세요 — 같은 세대면 이 날부터 거주요건을 판정합니다.`,
    };
  }
  if (q.basisDate >= q.landDate) {
    return { field: q.basisField, message: gift ? "토지 증여자 취득일은 증여일보다 이전이어야 합니다." : "토지 피상속인 취득일은 상속개시일보다 이전이어야 합니다." };
  }
  return null;
}
