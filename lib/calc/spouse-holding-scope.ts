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
 * 1주택 판정 메뉴는 묻지 않는다(`hideSpouseOwned:true`) — 중과 축 전용 사실이다. 다주택 중과 판정 메뉴는 `hideSpouseOwned:false`라 묻는다(`judgment-menu-flags.ts`).
 */
import { isMultiHouseSurchargeSuppressed } from "./transfer-tax-api-helpers";
import { calcEffectiveIsRegulatedAtTransfer, type RegulatedFlagsForm } from "./effective-regulated-at-acquisition";
import { housesOwnedAtTransfer } from "./household-house-count";
import { isOneHouseExemptionAsset } from "./housing-like-asset";
import { mergeContextOf, mergeHouseSideOf, type MergeContext } from "./merge-house-origin";
import { buildPresaleRightsPayload } from "./presale-rights-payload";
import { primaryAcquisitionDateOf } from "./transfer-tax-api-carryover";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { mapPresaleRightsToEngine } from "@/lib/api/transfer-route-multi-house";
import { HOUSE_COUNT_EXCLUSION_RULES } from "@/lib/tax-engine/data/transfer-rate-seed";
import { presaleRightCountReason } from "@/lib/tax-engine/multi-house-surcharge-count";
import { marriageBaseAxis, marriageSubtractionGate } from "@/lib/tax-engine/multi-house-surcharge-marriage-subtraction";
import { readSpouseHolding, type SpouseHoldingAnswer } from "@/lib/tax-engine/spouse-holding-at-transfer";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";

type Form = Pick<
  TransferFormData,
  "marriageDate" | "parentalCareMergeDate" | "transferDate" | "houses" | "presaleRights" | "regionCode" | "assets"
> &
  RegulatedFlagsForm;

const MERGE_ORIGINS = ["seller_side", "counterpart_side", "second_merge_side"] as const;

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
  if (isMultiHouseSurchargeSuppressed(form.transferDate, primaryAcquisition)) return false;
  const held = housesOwnedAtTransfer(form.houses ?? [], form.transferDate, primary?.assetKind);
  const rights = form.presaleRights ?? [];
  if (1 + held.length + rights.length < 3) return false;

  const presaleStart = new Date(HOUSE_COUNT_EXCLUSION_RULES.presaleRightStartDate);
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
    ],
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
    includeUnknownOrigin: true,
  });
  const base = marriageBaseAxis(gate);
  return gate.within5y && base.provisoRows.length === 0 && base.marriageDateCount >= 3;
}

/** 배우자 보유 질문(⑤)·응답 요구(⑧)이 열리는가 — 현재는 창 질문과 같다(응답 분기는 P-02-b). */
export function spouseHoldingQuestionApplies(form: Form): boolean {
  return marriageWindowQuestionApplies(form);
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
