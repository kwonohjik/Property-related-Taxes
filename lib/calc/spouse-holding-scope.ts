/**
 * 「소득세법 시행령」 §167의3⑨ · §167의4⑤ — 계산기 명부의 「양도일 현재도 배우자 쪽이 보유하나요」 질문 노출·응답 요구 (결정 #47).
 *
 * ⑤(질문 노출)·⑧(응답 요구)·④(전송)이 이 파일의 술어를 **함께** 읽는다(3중 패턴). 엔진은 같은 응답을
 * `lib/tax-engine/spouse-holding-at-transfer.ts`(`readSpouseHolding`)로 읽고 확인 필요 고지는 반사실 재계산으로 낸다.
 * 주택 수는 엔진 구간의 상위집합이다(주택 수 제외 전 raw 수 — 묻는 쪽으로 틀린다). 조정대상지역은 ④와 같은 실효값
 * (`calcEffectiveIsRegulatedAtTransfer` — 주소가 있으면 주소 판정, 없으면 저장된 토글)을 읽는다. 저장된 토글만 읽으면 주소가 조정대상지역인데
 * 토글이 꺼진 폼에서 엔진은 중과하는데 질문은 숨겨져, 숨기는 쪽으로 틀린다.
 *
 * ## 질문 대상
 * - 혼인한 배우자 쪽 행(합가 전 보유자 = 「배우자 쪽」) — **필수 응답**(예/아니오/모름). 「모름」은 막지 않는다(차감 없이 계산 + 결론을 가를 때 확인 필요).
 * - 그 밖의 행(양도자 쪽 등) — 선택 응답(예/아니오, 빈칸 = 아니오). 「예」면 차감하되 해석례를 확인하지 못해 확인 필요를 고지한다.
 * - 분양권·입주권 행 — 합가 전 보유자 칸이 없어 필수로 막지 않는다. 예/아니오/모름, 기본(미응답) = 모름(차감 없음).
 *
 * 1세대1주택 판정 메뉴는 묻지 않는다(`hideSpouseOwned:true`) — 중과 축 전용 사실이다. (MHS2612-MS-61) 다주택 중과 판정 메뉴는 묻고(`hideSpouseOwned:false` — `judgment-menu-flags.ts`),
 * 계산기와 같은 술어·같은 문구 함수(`spouseHoldingUnansweredMessage`)로 ⑧이 요구한다(MHS2612-Q1).
 */
import { isSurchargeSuppressedForPrimary } from "./surcharge-holding-start";
import { sellingOriginHouseRows } from "./card-rental-house-count";
import { primaryAcquisitionDateOf } from "./transfer-tax-api-carryover";
import { calcEffectiveIsRegulatedAtTransfer, type RegulatedFlagsForm } from "./effective-regulated-at-acquisition";
import { housesOwnedAtTransfer } from "./household-house-count";
import { isOwnedAtTransfer } from "./household-house-count";
import { sameDayOrderApplies } from "./household-house-count";
import { isSameDayFirstTransferred } from "./same-day-transfer-order";
import { isOneHouseExemptionAsset } from "./housing-like-asset";
import { mergeContextOf, mergeHouseSideOf, type MergeContext } from "./merge-house-origin";
import { buildPresaleRightsPayload } from "./presale-rights-payload";
import { toDate } from "@/lib/api/date-coerce";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { mapPresaleRightsToEngine } from "@/lib/api/transfer-route-multi-house";
import { HOUSE_COUNT_EXCLUSION_RULES } from "@/lib/tax-engine/data/transfer-rate-seed";
import { presaleRightCountReason } from "@/lib/tax-engine/multi-house-surcharge-count";
import { marriageBaseAxis, marriageSubtractionGate } from "@/lib/tax-engine/multi-house-surcharge-marriage-subtraction";
import { readMarriageNewAcquisition } from "@/lib/tax-engine/spouse-holding-at-transfer";
import { readSpouseHolding } from "@/lib/tax-engine/spouse-holding-at-transfer";
import { MULTI_HOUSE } from "@/lib/tax-engine/legal-codes/transfer-house";
import { type SpouseHoldingAnswer } from "@/lib/tax-engine/spouse-holding-at-transfer";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";

type Form = Pick<
  TransferFormData,
  "marriageDate" | "parentalCareMergeDate" | "transferDate" | "houses" | "householdHousingCount" | "presaleRights" | "regionCode" | "assets"
> &
  Partial<Pick<TransferFormData, "marriageNewAcquisition">> &
  RegulatedFlagsForm;

const MERGE_ORIGINS = ["seller_side", "counterpart_side", "second_merge_side"] as const;

export { readMarriageNewAcquisition };

/**
 * MHS2612-MS-15 — ④가 명부에서 뺀 「같은 날 먼저 양도」 행 중 혼인일 < 취득일 < 양도일인 것의 취득일(`YYYY-MM-DD`).
 * 엔진이 이 날짜를 주택 단서 행(`new_acquisition_in_roster`)으로 보고 차감 창을 닫는다. 양도일 당일 취득 행·혼인 전 취득 행은 싣지 않는다.
 * ④(`marriageMergeFact`)와 클라이언트 창 술어가 **같은 함수**로 만든다.
 */
export function sameDayPriorAcquisitionDates(
  houses: readonly HouseEntry[] | undefined,
  transferDate: string | undefined,
  primaryKind: string | undefined,
  marriageDate: string | undefined,
): string[] {
  if (!marriageDate || !transferDate || !sameDayOrderApplies(primaryKind)) return [];
  return (houses ?? []).flatMap((h) =>
    isSameDayFirstTransferred(h) &&
    !!h.acquisitionDate &&
    isOwnedAtTransfer(h.acquisitionDate, transferDate) &&
    h.acquisitionDate > marriageDate
      ? [h.acquisitionDate]
      : [],
  );
}

/**
 * 질문이 열리는가 — 혼인 5년 안 양도 · 혼인한 날 현재 3 이상 · 혼인 뒤 새 취득 없음 · 양도일 현재 3 이상 · 중과가 걸리는 양도(조정대상지역, 한시배제 밖).
 *
 * MHS2612-MS-14·MS-13 — 혼인일 현재 수와 단서(혼인 뒤 취득 주택, ⑤ 경로면 2021.1.1. 이후 분양권·입주권)는 엔진 Step 1.5와 **같은 leaf**
 * (`marriageSubtractionGate`)가 같은 행(④ 명부 = 양도일 현재 보유분)·같은 권리 매퍼(⑭ `mapPresaleRightsToEngine`)로 본다.
 * 수 조건은 주택 수 제외분을 빼지 않아 엔진보다 넓다 — 「클라이언트 창 닫힘 ⇒ 엔진 창 닫힘」(묻는 쪽으로 틀린다).
 * 출처를 모르는 행·권리는 묻는 쪽으로 센다. 호출부는 세대 기준 폼 뷰(`householdFactsFormView`)를 넘긴다.
 */
export function marriageWindowQuestionApplies(form: Form): boolean {
  const primary = form.assets?.[0];
  if (!isOneHouseExemptionAsset(primary?.assetKind)) return false;
  const marriage = toOptionalDate(form.marriageDate);
  const transfer = toOptionalDate(form.transferDate);
  if (!marriage || !transfer) return false;
  if (!calcEffectiveIsRegulatedAtTransfer(form)) return false;
  const primaryAcquisition = primaryAcquisitionDateOf(primary);
  // MHS2612-MS-16·MS-24 — 한시 유예 보유기간 기산일은 엔진·④와 같은 leaf. 혼인 창 계산(아래 취득일 목록)은 행 취득일 그대로다.
  if (isSurchargeSuppressedForPrimary(form.transferDate, primary, sellingOriginHouseRows(form))) return false;
  const held = housesOwnedAtTransfer(form.houses ?? [], form.transferDate, primary?.assetKind);
  const rights = form.presaleRights ?? [];
  // MHS2612-MS-12 — §155⑳ 카드의 임대 호는 엔진 STEP 0.5가 카드마다 1행으로 더하고 Step 1.5가 혼인일 현재 보유로 센다(`cardRentalHouseIds`).
  // 호수는 카드 입력 수 그대로 센다 — 명부에 「장기임대」로 표시한 같은 호와 겹치면 엔진보다 넓다(묻는 쪽으로 틀린다).
  const rhe = primary?.rentalHousingException;
  const cardUnitCount = rhe?.applyException === true ? (rhe.rentalUnits?.length ?? 0) : 0;
  if (1 + held.length + rights.length + cardUnitCount < 3) return false;

  const presaleStart = toDate(HOUSE_COUNT_EXCLUSION_RULES.presaleRightStartDate, "presaleRightStartDate");
  const gate = marriageSubtractionGate({
    marriageDate: marriage,
    parentalCareMergeDate: toOptionalDate(form.parentalCareMergeDate),
    transferDate: transfer,
    sellingHouseId: "selling",
    houses: [
      // 양도 주택 취득일이 비어 있으면 혼인일 현재 보유로 본다(묻는 쪽).
      { id: "selling", acquisitionDate: toOptionalDate(primaryAcquisition) ?? marriage },
      ...held.flatMap((h) => {
        const acquisitionDate = toOptionalDate(h.acquisitionDate);
        return acquisitionDate
          ? [{ id: h.id, acquisitionDate, mergeOrigin: MERGE_ORIGINS.find((o) => o === h.mergeOrigin) }]
          : [];
      }),
      // 카드 임대 호 — 취득일은 양도일 자리값(엔진 `rentalCardSurchargeRows`와 같다)이라 `cardRentalHouseIds`로 단서가 아니라 혼인일 현재 보유로 센다.
      ...Array.from({ length: cardUnitCount }, (_, i) => ({ id: `card-${i}`, acquisitionDate: transfer })),
    ],
    cardRentalHouseIds: new Set(Array.from({ length: cardUnitCount }, (_, i) => `card-${i}`)),
    // ⑭와 같은 매퍼 — 양도일 현재 보유분만, 상속 분양권 취득일 키도 route와 같다. 와이어 payload는 enum 필드를 string으로 넓게 들고 있어(⑫가 검증)
    // 매퍼 입력 타입으로 단언한다 — 이 술어가 읽는 필드(취득일·종류·지역·가액·상속 취득일)는 두 타입이 같다.
    rights: (
      mapPresaleRightsToEngine(
        buildPresaleRightsPayload(primary?.assetKind, rights) as Parameters<typeof mapPresaleRightsToEngine>[0],
        form.transferDate,
      ) ?? []
    ).map((r) => ({
      id: r.id,
      acquisitionDate: r.acquisitionDate,
      countReason: presaleRightCountReason(r, presaleStart),
    })),
    sameDayPriorAcquisitionDates: sameDayPriorAcquisitionDates(
      form.houses,
      form.transferDate,
      primary?.assetKind,
      form.marriageDate,
    ).flatMap((d) => toOptionalDate(d) ?? []),
    includeUnknownOrigin: true,
  });
  const base = marriageBaseAxis(gate);
  return gate.within5y && base.provisoRows.length === 0 && base.marriageDateCount >= 3;
}

/**
 * 배우자 보유 질문(⑤)·응답 요구(⑧)이 열리는가 — 창이 열려 있고 새 취득 응답이 「예」가 아니다(0-7).
 * 「예」면 엔진이 단서로 차감하지 않아 배우자 보유 응답이 결론에 쓰이지 않는다.
 */
export function spouseHoldingQuestionApplies(form: Form): boolean {
  return marriageWindowQuestionApplies(form) && readMarriageNewAcquisition(form.marriageNewAcquisition) !== "yes";
}

/** ⑧ — 새 취득 응답이 필요한데 비어 있다(미선택·깨진 값). 「모름」은 막지 않는다. 호출부는 세대 기준 폼 뷰를 넘긴다(0-15). */
export function marriageNewAcquisitionUnanswered(form: Form): boolean {
  return marriageWindowQuestionApplies(form) && readMarriageNewAcquisition(form.marriageNewAcquisition) === undefined;
}

/** 혼인한 배우자 쪽 행의 `mergeOrigin` — 엔진 `spouseSideOriginOf`와 같은 규약(`MergeContext`는 먼저 합친 쪽이 `kind`). */
function spouseOriginOfContext(ctx: MergeContext) {
  if (ctx.kind === "marriage") return "counterpart_side" as const;
  return ctx.secondMergeDate ? ("second_merge_side" as const) : undefined;
}

export type SpouseHoldingRole = "spouse_side" | "other";

export function spouseHoldingRowRole(
  house: Pick<HouseEntry, "acquisitionDate" | "mergeOrigin">,
  form: Pick<TransferFormData, "marriageDate" | "parentalCareMergeDate">,
): SpouseHoldingRole {
  const ctx = mergeContextOf(form);
  const spouseOrigin = ctx ? spouseOriginOfContext(ctx) : undefined;
  return ctx && spouseOrigin && mergeHouseSideOf(house, ctx) === spouseOrigin ? "spouse_side" : "other";
}

/** ⑤ 표시값 — ④·⑧과 같은 읽기. 배우자 쪽 이외 행은 미응답을 「아니오」로 보여 준다(빈칸 = 아니오). */
export function spouseHoldingDisplayValue(
  row: Pick<HouseEntry, "spouseHeldAtTransfer" | "isSpouseOwned">,
  role: SpouseHoldingRole,
): SpouseHoldingAnswer | undefined {
  return readSpouseHolding(row) ?? (role === "other" ? "no" : undefined);
}

/** ⑧ — 응답이 필요한데 비어 있는 배우자 쪽 행의 인덱스. 질문이 닫혀 있으면 없다. */
export function spouseHoldingUnansweredIndexes(form: Form): number[] {
  if (!spouseHoldingQuestionApplies(form)) return [];
  const out: number[] = [];
  (form.houses ?? []).forEach((h, i) => {
    if (spouseHoldingRowRole(h, form) === "spouse_side" && readSpouseHolding(h) === undefined) out.push(i);
  });
  return out;
}

/**
 * MHS2612-Q1 — ⑧ 문구. 계산기 ⑧과 다주택 중과 판정 메뉴 ⑧이 같은 문장을 쓴다(사본 금지).
 * §167의3⑨ 본문 요건(혼인한 날 현재 1세대3주택 이상 · 혼인한 날부터 5년 이내)에 맞춰, 혼인일 현재 3주택 요건을 빼고 단정하지 않는다.
 */
export function spouseHoldingUnansweredMessage(label: string): string {
  return `${label}: 양도일 현재도 배우자 쪽이 이 주택을 보유하는지 고르세요 — 혼인한 날 현재 3주택 이상이고 혼인 5년 안 양도라면 ${MULTI_HOUSE.MARRIAGE_SUBTRACT_3HOUSE_BASIS}에 따라 양도일 현재 배우자가 보유한 주택을 주택 수에서 뺍니다(모르면 「모름」을 고르세요).`;
}
