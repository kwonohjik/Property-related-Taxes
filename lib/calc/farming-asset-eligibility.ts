/**
 * 영농 분류 자산을 영농상속재산가액에 넣는지 (§18의3 · 시행령 §16⑤).
 *
 * 자동 합산(④ suggestFarmingAssetValue) · 자산 카드 배지(⑤) · 결과 고지(⑦ farmingNotices)가 함께 쓴다.
 */
import { farmingDecreeText } from "@/lib/tax-engine/data/farming-decree-article";
import type { EstateItem, Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { FarmingInheritanceInput } from "@/lib/tax-engine/types/inheritance-farming.types";
import { farmingItemAmounts } from "@/lib/calc/farming-item-amounts";
import { computeLegalShares, statutoryHeirIds } from "@/lib/tax-engine/inheritance-legal-share";

/** 염전이 영농상속재산에 든 날 — 상증령 §16⑤1호사목 (대통령령 제30391호 부칙 §2: 시행 이후 상속개시분) */
export const SALT_FIELD_FARMING_FROM = "2020-02-11";
export const isSaltFieldBeforeEra = (deathDate?: string): boolean => !!deathDate && deathDate < SALT_FIELD_FARMING_FROM;

/** 이 날 전 상속은 구 상증령 §16①·③2호의 「전부」 요건 (대통령령 제26960호 부칙 §2·§8) */
export const FARMING_WHOLE_TRANSFER_UNTIL = "2016-02-05";
export const farmingRequiresWholeTransfer = (deathDate?: string): boolean =>
  !!deathDate && deathDate < FARMING_WHOLE_TRANSFER_UNTIL;

export const FARMING_WHOLE_TRANSFER_INFO =
  "2016.2.5. 전 상속은 영농상속재산 전부를 영농에 종사하는 상속인이 받아야 공제됩니다(구 상증령 §16①, 법인 영농 주식은 1명).";

/**
 * 상속개시일 기준 "2년 전" 날짜 문자열 반환 (§16⑤1호 자동판정 전용).
 *
 * string 조작만 사용 — Date·parseISO·new Date 금지 ([[feedback_api_date_serialize]]).
 * 윤년 2/29 edge(2024-02-29 → 2022-02-29): 드물어 무시 (실무상 2/28 또는 3/1로 보정 필요 시
 * 사용자가 수동 입력하면 됨 — 자동판정은 근사값으로 충분).
 *
 * @param deathDate YYYY-MM-DD 상속개시일
 * @returns YYYY-MM-DD (연도만 -2)
 */
export function twoYearsBefore(deathDate: string): string {
  const [y, m, d] = deathDate.split("-");
  return `${Number(y) - 2}-${m}-${d}`;
}

export type FarmingAssetExclusion =
  /** 상속개시 당시에는 영농상속재산에 없던 종류 (염전 — 2020.2.11. 전) */
  | "category_not_yet"
  /** 고른 영농 유형(개인·법인)과 다른 종류의 자산 — §16⑤ 「다음 각 호의 구분에 따라」 */
  | "type_mismatch"
  /** §16⑤1호마목 — 마을어업·협동양식업 면허 */
  | "village_fishery"
  /** 취득한 지 2년 안 됨 (조심2014중4319) */
  | "recent_acquisition"
  /** 영농에 쓰기 시작한 지 2년 안 됨 */
  | "recent_use"
  /** 2년 사용을 직접 끈 자산 */
  | "use_unchecked";

/**
 * 넣지 않는 사유. 넣는 자산이면 null.
 *
 * 2년 요건은 §16⑤1호(개인 영농 자산)에만 있다 — 2호(법인 주식)에는 없다.
 * 1호는 「상속개시일 2년 전부터 영농에 사용한 자산」이라 취득일과 사용 개시일 중 늦은 날로 본다.
 *
 * @param type 요건 입력을 켠 경우의 영농 유형. 안 켰으면 undefined — 유형을 가리지 않는다.
 */
export function farmingAssetExclusion(
  item: EstateItem,
  type: FarmingInheritanceInput["type"] | undefined,
  deathDate: string | undefined,
): FarmingAssetExclusion | null {
  const isStock = item.farmingCategory === "corporate_stock";
  if (type !== undefined && (type === "corporate") !== isStock) return "type_mismatch";
  if (isStock) return null;
  if (item.farmingCategory === "salt_field" && isSaltFieldBeforeEra(deathDate)) return "category_not_yet";
  if (item.farmingCategory === "fishing_right" && item.fishingLicenseExcluded === true) return "village_fishery";
  const limit = deathDate ? twoYearsBefore(deathDate) : undefined;
  if (limit !== undefined) {
    if (item.farmingAcquisitionDate !== undefined && item.farmingAcquisitionDate > limit) return "recent_acquisition";
    if (item.farmingUseStartDate !== undefined) return item.farmingUseStartDate > limit ? "recent_use" : null;
  }
  return item.farmingUsedTwoYears === false ? "use_unchecked" : null;
}

/**
 * 누가 받았는지 확인되지 않는 금액이 있는가 — 2016.2.5. 전 상속인데 영농상속재산가액이 합산에 넣는 영농 분류 자산의
 * 평가액 합계를 넘는다(분류 자산이 없거나 모두 빠지면 합계 0). 이때는 전부를 영농 상속인이 받았다는 확인
 * (`farmingWholeReceiptConfirmed`)이 있어야 공제한다(사용자 결정). 화면·엔진 공용.
 */
export function needsFarmingWholeReceiptConfirm(
  estateItems: readonly EstateItem[],
  type: FarmingInheritanceInput["type"] | undefined,
  deathDate: string | undefined,
  farmingAssetValue: number,
): boolean {
  if (!farmingRequiresWholeTransfer(deathDate)) return false;
  const classifiedTotal = estateItems
    .filter((i) => i.farmingCategory !== undefined && farmingAssetExclusion(i, type, deathDate) === null)
    .reduce((sum, i) => sum + farmingItemAmounts(i, deathDate).adjusted, 0);
  return farmingAssetValue > classifiedTotal;
}

export const FARMING_WHOLE_RECEIPT_UNCONFIRMED_REASON =
  "2016.2.5. 전 상속 — 영농상속재산가액이 공제 요건을 갖춘 영농 분류 재산의 평가액 합계보다 커서, 넘는 부분은 누가 받았는지 알 수 없습니다. 영농상속재산 전부를 영농에 종사하는 상속인이 받았으면 5단계 「영농상속재산가액」 아래 확인 칸을 켜세요 (구 상증령 §16①)";

/** 빠진 자산의 사유별 안내. `items`는 영농 분류가 있는 자산. */
export function farmingExclusionNotes(
  items: EstateItem[],
  type: FarmingInheritanceInput["type"] | undefined,
  deathDate: string | undefined,
): string[] {
  const excluded = items.map((item) => ({ item, reason: farmingAssetExclusion(item, type, deathDate) }));
  const of = (reason: FarmingAssetExclusion) => excluded.filter((e) => e.reason === reason).map((e) => e.item);
  const notes: string[] = [];
  const mismatched = of("type_mismatch").length;
  if (mismatched > 0) {
    const [chosen, dropped, other] =
      type === "personal" ? ["개인 영농", "영농법인 주식", "영농법인"] : ["법인 영농", "개인 영농 자산", "개인 영농"];
    // 영농법인 주식을 손으로 넣으면 §22② 최대주주 검사가 걸리지 않는다 — 주식 카드의 답을 안내한다
    const stockNote =
      type === "personal" ? " 주식을 넣었다면 주식 카드에서 금융재산공제의 최대주주 여부(상증법 §22②)도 답하세요." : "";
    notes.push(
      `영농 유형을 「${chosen}」으로 골라 ${dropped} ${mismatched}건 제외 (§16⑤). ${other}도 함께 했다면 두 요건을 각각 확인한 뒤 영농상속재산가액을 직접 입력하세요 — 함께 적용한 해석례는 찾지 못했습니다(확인 필요).${stockNote}`,
    );
  }
  const notYet = of("category_not_yet").length;
  if (notYet > 0) {
    notes.push(`염전 ${notYet}건 제외 — 2020.2.11. 이후 상속개시분부터 영농상속재산입니다 (상증령 §16⑤1호사목)`);
  }
  const acquired = of("recent_acquisition");
  if (acquired.length > 0) {
    notes.push(`취득일이 상속개시 2년 이내인 자산 ${acquired.length}건 제외 (§16⑤1호)`);
    const limit = twoYearsBefore(deathDate!);
    if (acquired.some((i) => i.farmingUseStartDate !== undefined && i.farmingUseStartDate <= limit)) {
      notes.push(
        "취득 전에 경작한 기간은 넣지 않았습니다 (조심2014중4319). 빌려 경작하다 산 경우를 직접 다룬 자료는 찾지 못했습니다(확인 필요).",
      );
    }
  }
  const used = of("recent_use").length;
  if (used > 0) notes.push(`영농 사용 개시일이 상속개시 2년 이내인 자산 ${used}건 제외 (§16⑤1호 자동판정)`);
  const unchecked = of("use_unchecked").length;
  if (unchecked > 0) notes.push(`'상속개시일 2년 전부터 영농 사용' 미충족 ${unchecked}건 제외 (§16⑤1호, 수동 설정)`);
  const village = of("village_fishery").length;
  if (village > 0) notes.push(`마을어업·협동양식업 면허 ${village}건 제외 (§16⑤1호마목)`);
  return notes.map((n) => farmingDecreeText(n, deathDate));
}

/**
 * 2년 요건이 없어 넣은 법인 영농 주식 가운데, 「2년 사용」을 끄거나 최근 개시일을 넣어 둔 것 (§16⑤2호).
 * 주식 카드에는 그 칸이 없어 안내하지 않으면 왜 들어갔는지 알 수 없다. 없으면 null.
 */
export function farmingStockTwoYearNote(
  items: EstateItem[],
  type: FarmingInheritanceInput["type"] | undefined,
  deathDate: string | undefined,
): string | null {
  const limit = deathDate ? twoYearsBefore(deathDate) : undefined;
  const count = items.filter(
    (i) =>
      i.farmingCategory === "corporate_stock" &&
      farmingAssetExclusion(i, type, deathDate) === null &&
      (i.farmingUsedTwoYears === false ||
        (limit !== undefined && i.farmingUseStartDate !== undefined && i.farmingUseStartDate > limit)),
  ).length;
  return count > 0
    ? farmingDecreeText(`법인 영농 주식에는 「2년 전부터 영농에 사용」 요건이 없어 ${count}건을 넣었습니다 (§16⑤2호). 빼려면 영농 분류를 해제하세요.`, deathDate)
    : null;
}

/** 넣은 자산 가운데 취득일을 비운 것 — 취득 2년 요건을 확인하지 못했다는 안내. 없으면 null. */
export function farmingMissingAcquisitionNote(
  items: EstateItem[],
  type: FarmingInheritanceInput["type"] | undefined,
  deathDate: string | undefined,
): string | null {
  const count = items.filter(
    (i) =>
      i.farmingCategory !== "corporate_stock" &&
      i.farmingAcquisitionDate === undefined &&
      farmingAssetExclusion(i, type, deathDate) === null,
  ).length;
  return count > 0
    ? `취득일을 넣지 않은 영농 자산 ${count}건 — 취득한 지 2년이 안 된 자산은 영농상속재산이 아닙니다 (조심2014중4319). 자산 카드에서 취득일을 확인하세요.`
    : null;
}

/**
 * 2016.2.5. 전 상속의 「전부」 요건 — 협의분할을 받은 사람과, 입력하지 않은 영농상속재산의 법정상속인을 본다.
 *   - 구 §16①: 상속인이 아닌 사람(수유자 등)·태아·자격자가 아닌 상속인이 일부라도 받으면 배제
 *   - 구 §16③2호: 법인 영농 주식은 상속인 1명이 전부. 영농후계자에게도 적용되는지는 확인 필요라 알리기만 한다
 *
 * 자격자를 정하지 않았는데 2명 이상이 받으면 판정할 수 없다(`needsQualification`) — 입력 게이트
 * `farmingQualificationRequiredIssue`가 계산을 막는다.
 *
 * @param qualifiedIds `resolveEffectiveQualifiedHeirIds` — 자격자를 정하지 않았으면 undefined
 */
export function farmingWholeTransferCheck(
  estateItems: EstateItem[],
  farming: FarmingInheritanceInput | undefined,
  deathDate: string | undefined,
  heirs: Heir[] | undefined,
  qualifiedIds: string[] | undefined,
): { reason: string | null; notice: string | null; needsQualification: boolean } {
  const pass = { reason: null, notice: null, needsQualification: false };
  if (!farmingRequiresWholeTransfer(deathDate)) return pass;
  const targets = estateItems.filter(
    (i) => i.farmingCategory !== undefined && farmingAssetExclusion(i, farming?.type, deathDate) === null,
  );
  const recipients = (items: EstateItem[]) =>
    items.flatMap((i) => (i.heirAllocations ?? []).filter((a) => a.amount > 0).map((a) => a.heirId));
  // 협의분할을 입력하지 않은 재산은 법정상속분대로 받는 것으로 본다
  const isUndivided = (i: EstateItem) => !i.heirAllocations?.length;
  const legalIds =
    heirs?.length && targets.some(isUndivided)
      ? computeLegalShares(heirs).shares.filter((s) => s.numerator > 0).map((s) => s.heirId)
      : [];
  const statutory = heirs?.length ? statutoryHeirIds(heirs) : undefined;
  const fetus = new Set(heirs?.filter((h) => h.isFetus).map((h) => h.id));
  /** 영농에 종사하는 상속인이 아닌 것이 확정된 상속인 */
  const unqualified = (id: string) => fetus.has(id) || qualifiedIds?.includes(id) === false;
  const allocated = recipients(targets);
  if (allocated.some((id) => statutory?.has(id) === false || unqualified(id))) {
    return { ...pass, reason: "2016.2.5. 전 상속 — 영농상속재산 전부를 영농에 종사하는 상속인이 받지 않았습니다 (구 상증령 §16①)" };
  }
  // 자격자 0명은 호출부의 「0명」 사유가 맡는다
  if (qualifiedIds?.length !== 0 && legalIds.some(unqualified)) {
    return {
      ...pass,
      reason:
        "2016.2.5. 전 상속 — 협의분할을 입력하지 않은 영농상속재산에 영농에 종사하지 않는 상속인의 법정상속분이 있어 전부를 영농 상속인이 받은 것으로 볼 수 없습니다 (구 상증령 §16①). 실제 분할 내용을 2단계 자산 카드의 「협의분할 직접 입력」에 입력하세요.",
    };
  }
  if (qualifiedIds === undefined) {
    return { ...pass, needsQualification: new Set([...allocated, ...legalIds]).size >= 2 };
  }
  const stocks = targets.filter((i) => i.farmingCategory === "corporate_stock");
  const owners = [...new Set([...recipients(stocks), ...(stocks.some(isUndivided) ? legalIds : [])])];
  if (owners.length < 2) return pass;
  const isSuccessor = (heirId: string) =>
    farming?.heirAssessments
      ? farming.heirAssessments.some((a) => a.heirId === heirId && a.isDesignatedSuccessor === true)
      : farming?.isDesignatedSuccessor === true;
  if (owners.some(isSuccessor)) {
    return {
      ...pass,
      notice:
        "확인 필요 — 2016.2.5. 전 법인 영농의 「상속인 1명이 전부」 요건(구 상증령 §16③2호)이 영농후계자에게도 적용되는지 불분명해, 이 요건으로는 배제하지 않았습니다.",
    };
  }
  // 미분할은 법정상속분대로 본 것이라, 실제로 1명이 받았다면 입력으로 풀 수 있다고 알린다
  const howTo = stocks.some(isUndivided) ? " — 1명이 전부 받았다면 2단계 자산 카드의 「협의분할 직접 입력」에 입력하세요" : "";
  return { ...pass, reason: `2016.2.5. 전 상속 — 법인 영농 주식 전부를 상속인 1명이 받지 않았습니다 (구 상증령 §16③2호)${howTo}` };
}
