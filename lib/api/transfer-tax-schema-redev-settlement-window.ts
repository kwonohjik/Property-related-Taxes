/**
 * SR1225-33 ⑫ — 완공 APT 양도 × 청산금 수령 동시신고에서 두 양도일의 다주택 중과 결론이 갈리는 입력을 막는다(주 자산 · 함께 양도 컴패니언 공용).
 * 판정과 문구는 `lib/calc/redev-settlement-window.ts` — ⑧은 `redev-settlement-window-form.ts`가 같은 함수에 폼 값을 넣는다.
 */
import { z } from "zod";
import { rightsOwnedAtTransfer } from "@/lib/calc/household-house-count";
import { REDEV_LAND_SETTLEMENT_MESSAGE, redevSettlementWindowIssue } from "@/lib/calc/redev-settlement-window";
import { TaxCalculationError, TaxErrorCode } from "@/lib/tax-engine/tax-errors";
import type { SettlementWindowGracePeriod } from "@/lib/calc/redev-settlement-window";

type RedevLike = {
  subject?: string;
  settlementDirection?: string;
  settlementAmount?: number;
  settlementSaleDate?: string;
  settlementSeparate?: boolean;
  receiveOnlyMode?: boolean;
  isSuccessorMember?: boolean;
  originalAssetType?: string;
  completionDate?: string;
  householdBuilding?: { acquisitionDate: string };
} | null;

interface SettlementWindowData {
  propertyType: string;
  transferDate: string;
  isRegulatedArea: boolean;
  householdHousingCount: number;
  presaleRights?: readonly { acquisitionDate?: string }[];
  gracePeriod?: SettlementWindowGracePeriod;
  houses?: readonly { id: string; regionCode?: string }[];
  sellingHouseId?: string;
  acquisitionCause?: string;
  redevelopment?: RedevLike;
  companionAssets?: readonly { assetId?: string; assetKind: string; acquisitionCause?: string; isRegulatedArea?: boolean; redevelopment?: RedevLike }[];
}

/** 청산금 수령분을 신축주택과 한 번에 신고하는 원조합원 입력인가 */
const isSimultaneousSettlement = (rd: NonNullable<RedevLike>) =>
  rd.subject === "apt" &&
  rd.settlementDirection === "receive" &&
  (rd.settlementAmount ?? 0) > 0 &&
  rd.receiveOnlyMode !== true &&
  rd.isSuccessorMember !== true;

/**
 * 토지 출자 동시신고 — 계산이 다주택 중과로 장기보유특별공제를 배제했으면 청산금(종전 토지의 양도)까지 같은 판정을 받은 것이다.
 * 이월과세는 「소득세법」 §97의2②의 비교에서 적용하지 않는 계산이 채택되면 신축주택 보유기간이 준공일부터라 ⑫가 미리 알 수 없다
 * ⇒ 계산한 뒤 route가 부른다. 함께 양도의 A/B 시험 계산에는 걸지 않는다(채택된 결과만 본다).
 */
export function assertLandSettlementNotSurcharged(
  data: Pick<SettlementWindowData, "propertyType" | "transferDate" | "redevelopment" | "companionAssets">,
  results: readonly { propertyId?: string; lthdExclusionReason?: string }[],
): void {
  const check = (kind: string, rd: RedevLike | undefined, mine: typeof results, basePath: string) => {
    if (kind !== "redevelopment_apt" || !rd || !isSimultaneousSettlement(rd) || rd.originalAssetType !== "land") return;
    if (rd.settlementSeparate === true || rd.settlementSaleDate?.slice(0, 4) !== data.transferDate.slice(0, 4)) return;
    if (!mine.some((r) => r.lthdExclusionReason === "multi_house_surcharge")) return;
    throw new TaxCalculationError(TaxErrorCode.INVALID_INPUT, REDEV_LAND_SETTLEMENT_MESSAGE, { path: `${basePath}redevelopment.settlementSaleDate` });
  };
  const companions = data.companionAssets ?? [];
  const companionIds = new Set(companions.map((c) => c.assetId));
  check(data.propertyType, data.redevelopment, results.filter((r) => r.propertyId === undefined || !companionIds.has(r.propertyId)), "");
  companions.forEach((c, i) => check(c.assetKind, c.redevelopment, results.filter((r) => r.propertyId === c.assetId), `companionAssets.${i}.`));
}

/** 세대의 주택 수 + 양도일 현재 보유한 조합원입주권 · 분양권 수 — 완공 APT 카드가 있는 요청에서만 쓴다(⑧ `housingPlusRightsAtTransfer`와 같다) */
export function bodyHousePlusRights(data: Pick<SettlementWindowData, "householdHousingCount" | "presaleRights" | "transferDate">): number {
  return data.householdHousingCount + rightsOwnedAtTransfer(data.presaleRights, data.transferDate).length;
}

export function refineRedevSettlementWindow(data: SettlementWindowData, ctx: z.RefinementCtx): void {
  const check = (kind: string, rd: RedevLike | undefined, acquisitionCause: string | undefined, isRegulatedArea: boolean, basePath: (string | number)[]) => {
    if (kind !== "redevelopment_apt" || !rd) return;
    const message = redevSettlementWindowIssue({
      simultaneous: isSimultaneousSettlement(rd),
      landContributed: rd.originalAssetType === "land",
      settlementSaleDate: rd.settlementSaleDate,
      transferDate: data.transferDate,
      separate: rd.settlementSeparate === true,
      isRegulatedArea,
      housePlusRights: bodyHousePlusRights(data),
      landHoldingStart: acquisitionCause === "carryover_gift" ? undefined : (rd.householdBuilding?.acquisitionDate ?? rd.completionDate), // ⑧ `redevSurchargeHoldingStartDate`와 같다
      gracePeriod: data.gracePeriod,
      regionCode: data.houses?.find((h) => h.id === (data.sellingHouseId ?? data.houses![0].id))?.regionCode, // 엔진과 같은 양도 주택 행
    });
    if (message) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [...basePath, "redevelopment", "settlementSaleDate"], message });
  };
  check(data.propertyType, data.redevelopment, data.acquisitionCause, data.isRegulatedArea, []);
  (data.companionAssets ?? []).forEach((c, i) => check(c.assetKind, c.redevelopment, c.acquisitionCause, c.isRegulatedArea ?? data.isRegulatedArea, ["companionAssets", i]));
}
