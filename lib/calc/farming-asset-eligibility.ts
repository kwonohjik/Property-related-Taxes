/**
 * 영농 분류 자산을 영농상속재산가액에 넣는지 (§18의3 · 시행령 §16⑤).
 *
 * 자동 합산(④ suggestFarmingAssetValue) · 자산 카드 배지(⑤) · 결과 고지(⑦ farmingNotices)가 함께 쓴다.
 */
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { FarmingInheritanceInput } from "@/lib/tax-engine/types/inheritance-farming.types";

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
  if (item.farmingCategory === "fishing_right" && item.fishingLicenseExcluded === true) return "village_fishery";
  const limit = deathDate ? twoYearsBefore(deathDate) : undefined;
  if (limit !== undefined) {
    if (item.farmingAcquisitionDate !== undefined && item.farmingAcquisitionDate > limit) return "recent_acquisition";
    if (item.farmingUseStartDate !== undefined) return item.farmingUseStartDate > limit ? "recent_use" : null;
  }
  return item.farmingUsedTwoYears === false ? "use_unchecked" : null;
}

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
  return notes;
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
    ? `법인 영농 주식에는 「2년 전부터 영농에 사용」 요건이 없어 ${count}건을 넣었습니다 (§16⑤2호). 빼려면 영농 분류를 해제하세요.`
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
