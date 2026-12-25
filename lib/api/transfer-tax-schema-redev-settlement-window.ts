/**
 * SR1225-33 ⑫ — 완공 APT 양도 × 청산금 수령 동시신고에서 두 양도일의 다주택 중과 결론이 갈리는 입력을 막는다(주 자산 · 함께 양도 컴패니언 공용).
 * 판정과 문구는 `lib/calc/redev-settlement-window.ts` — ⑧은 `redev-settlement-window-form.ts`가 같은 함수에 폼 값을 넣는다.
 */
import { z } from "zod";
import { rightsOwnedAtTransfer } from "@/lib/calc/household-house-count";
import { redevSettlementWindowIssue } from "@/lib/calc/redev-settlement-window";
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
  companionAssets?: readonly { assetKind: string; acquisitionCause?: string; isRegulatedArea?: boolean; redevelopment?: RedevLike }[];
}

/** 세대의 주택 수 + 양도일 현재 보유한 조합원입주권 · 분양권 수 — 완공 APT 카드가 있는 요청에서만 쓴다(⑧ `housingPlusRightsAtTransfer`와 같다) */
export function bodyHousePlusRights(data: Pick<SettlementWindowData, "householdHousingCount" | "presaleRights" | "transferDate">): number {
  return data.householdHousingCount + rightsOwnedAtTransfer(data.presaleRights, data.transferDate).length;
}

export function refineRedevSettlementWindow(data: SettlementWindowData, ctx: z.RefinementCtx): void {
  const check = (kind: string, rd: RedevLike | undefined, acquisitionCause: string | undefined, isRegulatedArea: boolean, basePath: (string | number)[]) => {
    if (kind !== "redevelopment_apt" || !rd) return;
    const message = redevSettlementWindowIssue({
      simultaneous:
        rd.subject === "apt" &&
        rd.settlementDirection === "receive" &&
        (rd.settlementAmount ?? 0) > 0 &&
        rd.receiveOnlyMode !== true &&
        rd.isSuccessorMember !== true,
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
