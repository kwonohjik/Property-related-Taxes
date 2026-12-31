/**
 * 증여받은 주택의 「증여자와 계속 같은 세대」 사실 — 판정 메뉴 ④ 전송 · ⑧ 검증 · ⑤ 노출이 **같은 술어**를 쓰는 leaf (결정 #38).
 *
 * 이월과세 폼(`CarryoverTaxationForm.donorSameHousehold`)과 **같은 사실·같은 엔진 leaf**
 * (`lib/tax-engine/one-house/gift-household-basis.ts`)를 쓴다 — 판정 메뉴와 계산기가 같은 사실로 같은 판정을 한다.
 * 계산기 단건 일반 증여(이월과세 밖, 부담부증여 양도 포함) 화면도 **주 자산**에서 같은 위젯으로 묻는다(결정 #38-1,
 * `calcGiftHouseholdFactAsked`). 다건 계산도 건마다 주 자산에서 같은 사실을 받는다(결정 #38-3 — ④⑫⑭ 같은 빌더·같은 함수).
 * 함께 양도하는 자산·건물만 증여받은 주택(D2)에는 칸이 없다 — 엔진이 확인 필요를 고지한다.
 * 겸용주택(주 자산)은 묻는다 — 겸용 엔진의 §154① 판정이 같은 leaf로 이 사실을 읽는다(결정 #38 후속).
 * 주택을 출자한 원조합원 완공APT(증여받은 종전주택으로 원조합원이 된 경우)도 묻는다 — 엔진이 1세대1주택 판정에서 주택으로 번역해
 * 같은 leaf로 읽는다(계획서 `redev-apt-gift-household-fact.plan.md` Q-1 a).
 */
import { toOptionalDate } from "@/lib/api/date-coerce";
import { TRANSFER } from "@/lib/tax-engine/legal-codes";
import { crisisJudgmentDateInWindow } from "./crisis-origin-inheritance-hint";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { maxPriorResidenceMonthsBetween } from "@/lib/tax-engine/one-house/gift-household-basis";
import { priorResidenceCapLabel } from "@/lib/tax-engine/one-house/gift-household-basis";
import { isOneHouseExemptionAsset } from "./housing-like-asset";
import { effectiveBuildingCauseMix } from "./transfer-land-part-cause";
import { houseContributedOriginalApt } from "./redev-field-scope";
import { successorGiftHoldingConsolidationApplies } from "./redev-field-scope";
import { successorGiftHouseholdStartIssue } from "@/lib/tax-engine/one-house/redev-apt-judgment-input";

/** 세대 사실을 묻는 자산인가를 가르는 키 — 재개발 축 키는 판정 메뉴 자산에 없을 수 있어 선택이다. */
type GiftFactAssetKind = Pick<AssetForm, "acquisitionCause" | "assetKind"> &
  Partial<Pick<AssetForm, "redevSubject" | "redevIsSuccessorMember" | "redevOriginalAssetType" | "redevReceiveOnlyMode">> &
  // SR1225-144 — 자가 재건축 블록의 헐기 전 종전주택 취득일(위기 취득 판정일)
  Partial<Pick<AssetForm, "sellingHouseRebuildKind" | "sellingHouseExistingAcquisitionDate">>;

type GiftFactFields = GiftFactAssetKind &
  Pick<
    AssetForm,
    | "donorAcquisitionDate"
    | "giftDonorRelation"
    | "giftSameHousehold"
    | "giftHouseholdHoldingStartDate"
    | "giftPriorHouseholdResidenceMonths"
    | "giftDonorDeceased"
    | "giftDonorHouseholdAtGift"
  >;

/**
 * 증여 전 동일세대 거주 개월 입력(문자열)을 읽는다 — 비었으면 미답(undefined), 0 이상 정수가 아니면 NaN(⑧이 막는다).
 * 판정 메뉴·계산기 증여 칸·이월과세 폼이 **같은 파서**를 쓴다(⑤·④·⑧ 3중 패턴 — 결정 #38-7).
 */
export function parsePriorResidenceMonths(raw: string | undefined): number | undefined {
  const t = (raw ?? "").trim();
  if (t === "") return undefined;
  return /^\d+$/.test(t) ? Number(t) : Number.NaN;
}

/**
 * 증여 전 동일세대 거주 개월 칸을 **묻는가** — 증여자와 계속 같은 세대 = 「예」인 증여·이월과세 주택(결정 #38-7). ⑤(칸 노출)·④(전송)·⑧(거주 구간 오류의 안내 문구)가
 * 같은 술어를 쓴다. 거주 구간 검증이 「취득 전 거주는 제외하라」고 말할 때 이 칸으로 안내하는 데에도 쓴다(`residence-interval-validate.ts`).
 */
export function giftPriorResidenceAsked(
  asset:
    | (GiftFactAssetKind & Pick<AssetForm, "giftSameHousehold" | "giftDonorDeceased" | "carryover">)
    | undefined,
): boolean {
  if (!asset) return false;
  if (asset.acquisitionCause === "gift")
    return giftHouseholdFactVisible(asset) && asset.giftSameHousehold === "yes" && !asset.giftDonorDeceased;
  // 이월과세 카드의 칸은 재개발 완공APT에도 열린다(`carryoverHouseholdFactVisible`과 같은 자산 범위).
  if (!isOneHouseExemptionAsset(asset.assetKind)) return false;
  // 파트 이월과세(C·B)도 P5부터 세대 사실을 묻는다(건물 파트 사건 서브폼 = `carryover`) — ⑤·⑧·④와 같은 술어.
  if (asset.acquisitionCause === "carryover_gift")
    return asset.carryover?.donorSameHousehold === "yes" && !asset.carryover.donorDeceased;
  return false;
}

/**
 * 계산기(단건) 거주 구간 오류가 「증여 전 동일세대 거주기간 칸」으로 안내해도 되는가 — 일반 증여 칸은 첫 자산에서 `calcGiftHouseholdFactAsked`가 참일 때만 열린다
 * (건물만 증여받고 토지는 매수한 D2 등에서는 칸이 없다). 칸이 없는데 안내만 하면 막다른 길이므로 노출 술어와 같은 게이트를 건다.
 * 이월과세 폼의 칸은 이 게이트와 무관하게 열린다.
 */
export function calcGiftPriorResidenceAsked(asset: AssetForm | undefined): boolean {
  if (!giftPriorResidenceAsked(asset)) return false;
  return asset?.acquisitionCause !== "gift" || calcGiftHouseholdFactAsked(asset, { isPrimary: true });
}

/**
 * ⑧ 증여 전 동일세대 거주 개월 검증 — 판정 메뉴·계산기·이월과세 폼 공용. 값이 없으면 통과(필수가 아니다: 모르면 통산 없이 판정하고 결론을 가를 때만 확인 필요).
 * 상한은 세대 보유 시작일부터 증여일까지의 개월 수다 — ⑫와 같은 `maxPriorResidenceMonthsBetween`. 시작일·증여일이 비었거나 범위 밖이면 그 오류는 따로 막으므로 여기서는 보지 않는다.
 */
export function priorResidenceMonthsError(raw: string | undefined, householdStart: string, giftDate: string): string | null {
  const n = parsePriorResidenceMonths(raw);
  if (n === undefined) return null;
  if (!Number.isInteger(n)) return "증여 전 동일세대 거주기간은 0 이상의 정수(개월)로 입력하세요.";
  const start = toOptionalDate(householdStart);
  const gift = toOptionalDate(giftDate);
  if (!start || !gift || start.getTime() >= gift.getTime()) return null;
  const max = maxPriorResidenceMonthsBetween(start, gift);
  if (n <= max) return null;
  const { from, note } = priorResidenceCapLabel(householdStart, "세대 보유 시작일");
  return `증여 전 동일세대 거주기간은 ${from}부터 증여일까지(${max}개월)를 넘을 수 없습니다.${note}`;
}

/**
 * 증여받은 주택의 세대 사실을 **묻는가** — 증여로 취득한 주택(`housing`)과 주택을 출자한 원조합원 완공APT(`houseContributedOriginalApt`).
 * 입주권·분양권·토지는 이 사실이 결론을 가르지 않는다. 토지만 출자한 원조합원은 보유기간을 사용승인일부터 세어 통산할 주택 보유가 없고,
 * 승계조합원(입주권 상태 증여)은 이 묶음이 아니라 재개발 카드에서 받는다(`buildSuccessorGiftHouseholdPayload` · 계획서 redev-successor-gift-holding).
 */
export function giftHouseholdFactVisible(asset: GiftFactAssetKind | undefined): boolean {
  return !!asset && asset.acquisitionCause === "gift" && (asset.assetKind === "housing" || houseContributedOriginalApt(asset));
}

/**
 * 위기 취득 특례(부칙 제14조①)의 취득 경위 배제(집행기준 104-0-10)가 읽는 「증여를 받은 당시 증여자와 같은 세대」 사실 — ④의 단건 본문(`buildGiftHouseholdPayload`)과
 * 양도 주택 행(`buildHousesPayload`)이 **같은 술어**를 쓴다(엔진은 두 경로를 같은 leaf `resolveCrisisOriginBar`로 읽는다).
 *  · 「계속 같은 세대」 = 예 → 증여 당시도 같은 세대다(`same`). 이월과세 원인은 폼의 `donorSameHousehold === "yes"`만 같은 뜻이다 — 이월과세에는 이 칸의 3택을 따로 받지 않는다(결정 Q-7).
 *  · 그 밖에는 답한 3택(`same`·`separate`·`unknown`)을 그대로 싣는다. 미답(`""`)은 싣지 않는다(종전 판정 유지).
 *  · 증여받은 주택을 묻는 자산(`giftHouseholdFactVisible`)에서만 — 취득 원인을 바꾼 뒤 남은 값이 엔진에 닿지 않는다.
 */
export function giftDonorHouseholdAtGiftOf(
  primary: (GiftFactAssetKind & Partial<Pick<AssetForm, "giftSameHousehold" | "giftDonorHouseholdAtGift" | "giftDonorDeceased" | "carryover">>) | undefined,
): "same" | "separate" | "unknown" | undefined {
  if (!primary) return undefined;
  if (primary.acquisitionCause === "carryover_gift") {
    return primary.assetKind === "housing" && primary.carryover?.donorSameHousehold === "yes" && !primary.carryover.donorDeceased ? "same" : undefined;
  }
  if (!giftHouseholdFactVisible(primary)) return undefined;
  if (primary.giftSameHousehold === "yes" && !primary.giftDonorDeceased) return "same";
  return primary.giftDonorHouseholdAtGift ? primary.giftDonorHouseholdAtGift : undefined;
}

/** 위기 취득 취득 경위 질문의 노출·검증 술어가 읽는 키 — ⑤ 위젯과 ⑧ 두 곳(판정 메뉴·계산기)이 같은 leaf를 쓴다. */
type GiftCrisisOriginFields = Pick<AssetForm, "acquisitionCause" | "giftSameHousehold" | "giftDonorDeceased"> &
  Partial<Pick<AssetForm, "assetKind" | "acquisitionDate" | "giftDonorHouseholdAtGift">> &
  // SR1225-53 — 주택 출자 원조합원 완공 APT를 가르는 재개발 키(`giftHouseholdFactVisible`)
  Partial<Pick<AssetForm, "redevSubject" | "redevIsSuccessorMember" | "redevOriginalAssetType" | "redevReceiveOnlyMode">>;

/**
 * 「증여받을 당시 증여자와 같은 세대였는가」(위기 취득 특례 취득 경위 배제 · 집행기준 104-0-10) 3택을 **묻는가** — ⑤(위젯 노출)·⑧(필수 검증)이 같은 술어를 쓴다.
 *  · 세대 사실을 묻는 자산(`giftHouseholdFactVisible` — 증여받은 주택 · 주택 출자 원조합원 완공 APT)이고 취득일(증여일 — 완공 APT는 종전주택을 증여받은 날)이
 *    위기 취득 창(2009.3.16.~2012.12.31.) 안일 때만(SR1225-53). 완공 APT의 위기 취득 판정일은 본문 취득일(종전주택 취득일)이라 이 사실이 결론을 가른다.
 *    토지 출자 · 승계조합원은 준공일로 판정하고 증여 경위가 결론을 바꾸지 않아(결정 Q-31 · Q-32) 묻지 않는다.
 *    자가 재건축 블록은 헐기 전 종전주택 취득일이 판정일이라(SR1225-144) 그 날짜가 창 안이어도 묻는다(`crisisJudgmentDateInWindow`).
 *  · 「계속 같은 세대 = 예」이면 증여 당시도 같은 세대라 묻지 않는다(④가 `same`으로 읽는다). 증여자 사망이면 「계속 같은 세대」를 묻지 않으므로 이 칸이 유일한 답이다.
 * 계산기 호출부는 `calcGiftHouseholdFactAsked`(첫 자산·D2 제외)를 함께 건다. 판정 메뉴 호출부는 다주택 중과 메뉴일 때만 건다(1주택 판정은 이 특례를 읽지 않는다).
 */
export function giftCrisisOriginAsked(asset: GiftCrisisOriginFields | undefined): boolean {
  if (!asset?.assetKind || !giftHouseholdFactVisible({ ...asset, assetKind: asset.assetKind })) return false; // SR1225-53
  if (!crisisJudgmentDateInWindow(asset)) return false; // SR1225-144 — 자가 재건축은 종전주택 취득일도 본다
  return asset.giftSameHousehold !== "yes" || asset.giftDonorDeceased;
}

/**
 * ⑧ 위 질문이 열려 있는데 미답(`""`)이면 막는다 — 미답을 특례 유지로 조용히 읽지 않는다(자동 fallback 금지). 「모름」은 답이다(엔진이 배제 + 확인 필요로 읽는다).
 * `giftHouseholdFactErrors`와 따로 둔다: 그 함수가 비어야 증여 세대 basis가 만들어지므로(`effective-regulated-at-acquisition.ts`) 이 칸의 미답이 비과세·조정지역 판정을 흔들지 않게 한다.
 */
export function giftCrisisOriginErrors(asset: GiftCrisisOriginFields | undefined): { field: string; message: string }[] {
  if (!giftCrisisOriginAsked(asset) || asset?.giftDonorHouseholdAtGift) return [];
  return [{ field: "giftDonorHouseholdAtGift", message: "증여받을 당시 증여자와 같은 세대였는지 선택하세요. 알 수 없으면 「모름」을 선택하세요. (위기 취득 특례 — 집행기준 104-0-10)" }];
}

/**
 * ④ 전송 조각. 묻는 경우에만, 답한 값만 싣는다 — 취득 원인을 바꾼 뒤 남은 값이 엔진에 닿지 않는다.
 * 증여자 취득일은 기존 최상위 `donorAcquisitionDate`로 간다(⑫는 이미 받는다).
 */
export function buildGiftHouseholdPayload(primary: GiftFactFields | undefined): {
  acquisitionCause?: "gift";
  donorAcquisitionDate?: string;
  giftSameHouseholdContinuous?: boolean;
  giftHouseholdHoldingStartDate?: string;
  giftPriorHouseholdResidenceMonths?: number;
  giftDonorDeceased?: boolean;
  giftRejoinedAfterDivorce?: boolean;
  /** MHS2612-MS-02 — 증여자와의 관계(이월과세 대상 여부 반사실용). 답했을 때만 싣는다. */
  giftDonorRelation?: "spouse" | "lineal" | "other";
  /** 위기 취득 특례 취득 경위 배제(집행기준 104-0-10) — 증여 당시 증여자와 같은 세대였는가. 답했을 때만 싣는다(`giftDonorHouseholdAtGiftOf`). */
  giftDonorHouseholdAtGift?: "same" | "separate" | "unknown";
} {
  if (!primary || !giftHouseholdFactVisible(primary)) return {};
  // MHS2612-MS-02 — 사망 분기를 포함한 두 반환 분기가 같은 관계 조각을 싣는다(중과 메뉴 `judgeCarryoverEligibility` 반사실이 관계·사망을 함께 읽는다).
  const relation = primary.giftDonorRelation ? { giftDonorRelation: primary.giftDonorRelation } : {};
  // 증여 당시 세대 — 사망 분기를 포함한 두 반환 분기가 같은 술어로 싣는다(사망 여부와 증여 당시 세대는 별개 사실이다).
  //   「계속 같은 세대 = 예」에서 파생되는 `same`은 본문의 `giftSameHouseholdContinuous: true`가 이미 싣는다 — 여기는 명시 답만 싣는다(명부 양도 행은 파생값을 싣는다).
  const atGift = primary.giftSameHousehold === "yes" && !primary.giftDonorDeceased ? undefined : giftDonorHouseholdAtGiftOf(primary);
  const atGiftFact = atGift ? { giftDonorHouseholdAtGift: atGift } : {};
  // 결정 #34 조건 · #38-6 — 증여자 사망은 「계속 같은 세대」 질문을 띄우지 않으므로 그 답(남아 있는 stale 값 포함)을 싣지 않는다.
  //   엔진은 통산 없이 계산하고 확인 필요를 고지한다(`GiftHouseholdBasis.donorDeceased`).
  if (primary.giftDonorDeceased) {
    return {
      acquisitionCause: "gift",
      donorAcquisitionDate: primary.donorAcquisitionDate || undefined,
      giftDonorDeceased: true,
      ...relation,
      ...atGiftFact,
    };
  }
  // 결정 #38-7 — 증여 전 동일세대 거주 개월은 「계속 같은 세대 = 예」일 때만 싣는다(⑤가 그때만 묻는다). 비었으면 미답이라 싣지 않는다.
  const priorMonths = primary.giftSameHousehold === "yes" ? parsePriorResidenceMonths(primary.giftPriorHouseholdResidenceMonths) : undefined;
  return {
    acquisitionCause: "gift",
    donorAcquisitionDate: primary.donorAcquisitionDate || undefined,
    ...relation,
    ...atGiftFact,
    ...(primary.giftSameHousehold === "no" ? { giftSameHouseholdContinuous: false } : {}),
    // 재결합은 배우자 증여의 사실이다 — 관계가 배우자가 아니면(⑧이 막는다) 싣지 않는다. 「아니오」로 계산한다.
    ...(primary.giftSameHousehold === "rejoined" && primary.giftDonorRelation === "spouse"
      ? { giftSameHouseholdContinuous: false, giftRejoinedAfterDivorce: true }
      : {}),
    ...(primary.giftSameHousehold === "yes"
      ? {
          giftSameHouseholdContinuous: true,
          ...(primary.giftHouseholdHoldingStartDate
            ? { giftHouseholdHoldingStartDate: primary.giftHouseholdHoldingStartDate }
            : {}),
          ...(priorMonths !== undefined && Number.isInteger(priorMonths) ? { giftPriorHouseholdResidenceMonths: priorMonths } : {}),
        }
      : {}),
  };
}

/** D2 판정에 필요한 키 — 건물만 증여받고 토지는 매수한 주택인가(`effectiveBuildingCauseMix`). */
type BuildingCauseMixFields = Partial<
  Pick<AssetForm, "isMixedUseHouse" | "landAcquisitionCause" | "hasSeperateLandAcquisitionDate" | "landCauseHost" | "transferType">
>;

/**
 * 계산기 단건 **주 자산**에서 세대 사실을 묻는가 — ⑤(`CompanionAcquisitionCauseSection`)·⑧(`validateAssetEntry`)·④가 같은 술어를 쓴다.
 *
 * 증여 주택(`giftHouseholdFactVisible`)이면서 건물만 증여받고 토지는 매수한 주택(D2)이 **아닌** 경우다 — D2는 증여 블록 대신 매매 블록이
 * 마운트되어 이 칸이 없고, 건물만 증여받은 주택의 통산 범위는 이 묶음에서 정하지 않았다(범위 밖 — 엔진이 확인 필요를 고지한다).
 * 겸용주택(`isMixedUseHouse`)도 묻는다 — 겸용 엔진의 §154① 판정(`transfer-tax-mixed-use-exemption.ts` `exemptionReqInput`)이 단건과 같은
 * leaf로 `giftHouseholdBasis`를 읽는다(결정 #38 후속 — anchor GC-5).
 * 첫 자산인지는 호출부가 가른다(`calcGiftHouseholdFactAsked` — ⑤·⑧. ④는 `form.assets[0]`만 싣는다).
 */
export function calcGiftHouseholdFactVisible(
  asset: (Pick<AssetForm, "acquisitionCause" | "assetKind"> & BuildingCauseMixFields) | undefined,
): boolean {
  return !!asset && giftHouseholdFactVisible(asset) && !effectiveBuildingCauseMix(asset);
}

/**
 * ⑤ 위젯 노출 · ⑧ 필수 검증의 게이트 — 계산기의 **첫 자산**일 때만 묻는다.
 *
 * 다건 편집은 같은 단건 마법사를 임베드하고 다건 ④(`buildPropertyPayload`)가 같은 빌더(`buildCalcGiftHouseholdPayload`)로 건마다 주 자산의
 * 사실을 싣는다(#38-3) — 그래서 단건과 다건이 같은 게이트·같은 사실로 같은 판정을 한다(anchor GC-6). 함께 양도하는 두 번째 이후 자산은
 * 칸이 없다(다건은 컴패니언을 막는다).
 */
export function calcGiftHouseholdFactAsked(
  asset: Parameters<typeof calcGiftHouseholdFactVisible>[0],
  where: { isPrimary: boolean },
): boolean {
  return where.isPrimary && calcGiftHouseholdFactVisible(asset);
}

/**
 * 단건 계산기 ④ 전송 조각 — 주 자산 증여 주택의 세대 사실을 일반 증여(`gift`) 계산에 싣는다(결정 #38 조건: 판정 메뉴와 계산기
 * 단건이 같은 사실로 같은 판정을 한다).
 *
 * 값은 계산기 화면의 위젯(⑤) 입력이거나 판정 메뉴가 넘긴 것(`toTransferFormPatch`)이다 — 같은 키다. 이월과세로 바뀌지 않는
 * 증여(그 밖의 친족 · 10년(5년) 밖 · 세대 사실이 이월과세 배제를 가르지 않는 경우)도 이 사실이 §154① 보유·「취득 당시」를 가르므로
 * 버리지 않는다. 칸이 없는 D2는 싣지 않는다(⑤·⑧과 같은 술어 `calcGiftHouseholdFactVisible`). **불완전·불일치 사실은 보내지 않는다** —
 * ⑧이 같은 규칙으로 막으므로 계산 경로에서는 닿지 않지만, ⑧을 거치지 않고 ④만 부르는 호출이 ⑫ 400을 받지 않게 남겨 둔다.
 */
export function buildCalcGiftHouseholdPayload(
  primary: (GiftFactFields & Pick<AssetForm, "acquisitionDate"> & BuildingCauseMixFields) | undefined,
): ReturnType<typeof buildGiftHouseholdPayload> {
  if (!primary || (!primary.giftSameHousehold && !primary.giftDonorDeceased) || !calcGiftHouseholdFactVisible(primary)) return {};
  if (giftHouseholdFactErrors(primary).length > 0) return {};
  return buildGiftHouseholdPayload(primary);
}

/**
 * ④ 재개발 **승계조합원 증여 승계**의 세대 사실 — 증여자가 관리처분계획 인가 전부터 종전주택을 보유한 원조합원이고 계속 같은 세대일 때만
 * 세대 보유 시작일을 싣는다(계획서 `redev-successor-gift-holding.plan.md` Q-1 a). 증여자 취득일·취득원인은 위 일반 키로 이미 간다.
 * 증여 전 거주 개월은 싣지 않는다 — 종전주택 거주 칸(`redevelopment.priorHouseResidenceMonths` · 사전-2020-법령해석재산-0691)이 같은 사실을 받는다(Q-2 a).
 * ⑧과 같은 leaf(`successorGiftHouseholdStartIssue`)를 통과하지 못한 사실은 보내지 않는다(⑧을 거치지 않는 ④ 호출이 ⑫ 400을 받지 않게).
 */
export function buildSuccessorGiftHouseholdPayload(
  primary:
    | Pick<
        AssetForm,
        | "assetKind"
        | "redevSubject"
        | "redevIsSuccessorMember"
        | "acquisitionCause"
        | "acquisitionDate"
        | "donorAcquisitionDate"
        | "redevApprovalDate"
        | "redevSuccessorGiftSameHousehold"
        | "redevSuccessorGiftDonorHouseMember"
        | "redevSuccessorGiftHouseholdStartDate"
      >
    | undefined,
): { giftSameHouseholdContinuous?: true; giftHouseholdHoldingStartDate?: string } {
  if (!primary || !successorGiftHoldingConsolidationApplies(primary)) return {};
  const issue = successorGiftHouseholdStartIssue({
    householdStartDate: primary.redevSuccessorGiftHouseholdStartDate,
    donorAcquisitionDate: primary.donorAcquisitionDate,
    approvalDate: primary.redevApprovalDate,
    giftDate: primary.acquisitionDate,
  });
  if (issue !== null) return {};
  return { giftSameHouseholdContinuous: true, giftHouseholdHoldingStartDate: primary.redevSuccessorGiftHouseholdStartDate };
}

/**
 * 배우자는 혼인 유지, 그 밖의 친족은 같은 주소·생계 계속 — 질문 문구가 관계별로 다르다(결정 #38 조건).
 * 「그 밖의 친족」은 1세대 범위(소득세법 §88 6호 — 직계존비속(그 배우자 포함)·형제자매) 안이어야 같은 세대라 그 범위를 덧붙인다(2026-11 리뷰 I-24 ·
 * 결정 #34 조건 1). 해석례를 확인하지 않은 관계는 예시로 들지 않는다. 판정 메뉴·계산기가 같은 문구를 쓴다(`GiftedSameHouseholdField`).
 */
export function giftHouseholdQuestionText(relation: AssetForm["giftDonorRelation"]): string {
  if (relation === "spouse") {
    return "증여일부터 양도일까지 혼인이 유지되었습니까? (법률상 이혼했어도 생계를 같이 하는 등 사실상 이혼으로 보기 어려우면 「예」)";
  }
  const base = "증여일부터 양도일까지 증여자와 같은 주소에서 생계를 같이 하는 같은 세대였습니까?";
  return relation === "other"
    ? `${base} (1세대는 본인·배우자와 그 직계존비속(그 배우자 포함)·형제자매로 구성됩니다 — ${TRANSFER.ONE_HOUSEHOLD_STATUTE_88_6}. 이 범위 밖의 친족이면 「아니오」)`
    : base;
}

/**
 * ⑧ 판정 메뉴 검증 — 결론이 아니라 **사실**을 필수로 묻는다(같은 세대면 통산, 아니면 증여일 기준이라 한쪽 기본값으로는
 * 원칙 1을 지킬 수 없다). ⑫ refine(`giftSameHouseholdContinuous === true`이면 시작일 필수 · 순서)의 거울이다.
 * 게이트(`judgmentSaleIsHousing`)는 호출부가 건다.
 */
export function giftHouseholdFactErrors(primary: GiftFactFields & Pick<AssetForm, "acquisitionDate">): { field: string; message: string }[] {
  if (!giftHouseholdFactVisible(primary)) return [];
  const out: { field: string; message: string }[] = [];
  if (!primary.donorAcquisitionDate) {
    out.push({ field: "donorAcquisitionDate", message: "증여받은 주택이면 증여자 취득일을 입력하세요." });
  } else if (primary.acquisitionDate && primary.donorAcquisitionDate >= primary.acquisitionDate) {
    out.push({ field: "donorAcquisitionDate", message: "증여자 취득일은 증여일보다 이전이어야 합니다." });
  }
  if (!primary.giftDonorRelation) out.push({ field: "giftDonorRelation", message: "증여자와의 관계를 선택하세요." });
  // 증여자 사망이면 질문을 띄우지 않는다 — 화면에 없는 질문을 요구하면 막다른 오류다(⑤·④와 같은 술어).
  if (primary.giftDonorDeceased) return out;
  if (!primary.giftSameHousehold) {
    out.push({ field: "giftSameHousehold", message: "증여일부터 양도일까지 증여자와 계속 같은 세대였는지 선택하세요." });
  } else if (primary.giftSameHousehold === "rejoined" && primary.giftDonorRelation !== "spouse") {
    out.push({
      field: "giftSameHousehold",
      message: "「이혼 후 같은 사람과 재결합」은 배우자에게서 증여받은 경우에만 선택할 수 있습니다. 계속 같은 세대였는지 다시 선택하세요.",
    });
  } else if (primary.giftSameHousehold === "yes") {
    const start = primary.giftHouseholdHoldingStartDate;
    if (!start) {
      out.push({ field: "giftHouseholdHoldingStartDate", message: "세대가 이 주택 보유를 시작한 날을 입력하세요. (§154① 통산)" });
    } else if (
      (primary.acquisitionDate && start >= primary.acquisitionDate) ||
      (primary.donorAcquisitionDate && start < primary.donorAcquisitionDate)
    ) {
      out.push({ field: "giftHouseholdHoldingStartDate", message: "세대 보유 시작일은 증여자 취득일 이후, 증여일 이전이어야 합니다." });
    } else {
      const monthsErr = priorResidenceMonthsError(primary.giftPriorHouseholdResidenceMonths, start, primary.acquisitionDate);
      if (monthsErr) out.push({ field: "giftPriorHouseholdResidenceMonths", message: monthsErr });
    }
  }
  return out;
}
