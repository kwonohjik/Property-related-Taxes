"use client";

/**
 * 상속세·증여세 결과 PDF의 `inputData` — 결과뷰가 화면 서식에 넘기는 값을 PDF 별지 빌더가 읽는 키 이름으로 싣는다.
 *
 * 🔴 PDF 별지(`inheritance-besshi-pages.tsx`·`gift-besshi-pages.tsx`)·상속인별 집계표·건물 기준시가 계산서는
 *    재산·상속인 목록을 `inputData`에서만 읽는다. 결과뷰가 이 값을 넘기지 않던 동안(서버 PDF → 클라이언트 PDF 전환 뒤)
 *    비상장 별지4 부표3·상장 평가조서·별지9호·부표2·건물 기준시가 계산서를 골라도 PDF에 한 쪽도 실리지 않았다(U-12).
 *
 * 키 이름은 PDF 빌더가 읽는 이름이다(폼 키와 다를 수 있다 — 상속 비과세는 폼 `exemptionItems`, PDF `exemptions`).
 * 재산은 결과뷰가 이미 합친 목록(상속 estateItems + stockItems, 증여 giftItems + stockItems)을 한 키에 싣는다 —
 * 빌더가 두 키를 이어 붙이므로 결과는 같다.
 * 건물 기준시가 스냅샷은 화면 섹션(`BuildingStdPriceReportSection inputData={{ estateItems }}`)과 같은 인자로 고른다.
 */

import type {
  DebtItem,
  EstateItem,
  ExemptionCheckedItem,
  Heir,
  PriorGift,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import type { FamilyBusinessInheritanceInput } from "@/lib/tax-engine/types/inheritance-family-business.types";
import { extractRelevantBuildingStdSnapshots } from "@/lib/storage/use-auto-save-calculation";

export function buildInheritancePdfInputData(p: {
  heirs?: Heir[];
  estateItems?: EstateItem[];
  debtItems?: DebtItem[];
  priorGifts?: PriorGift[];
  exemptions?: ExemptionCheckedItem[];
  deathDate?: string;
  familyBusinessInput?: FamilyBusinessInheritanceInput;
}): Record<string, unknown> {
  return {
    heirs: p.heirs,
    estateItems: p.estateItems,
    debtItems: p.debtItems,
    priorGifts: p.priorGifts,
    exemptions: p.exemptions,
    deathDate: p.deathDate,
    familyBusiness: p.familyBusinessInput,
    buildingStdSnapshots: extractRelevantBuildingStdSnapshots({ estateItems: p.estateItems }),
  };
}

export function buildGiftPdfInputData(p: {
  estateItems: EstateItem[];
  priorGifts: unknown[];
  giftDate?: string;
}): Record<string, unknown> {
  return {
    giftItems: p.estateItems,
    priorGifts: p.priorGifts,
    giftDate: p.giftDate,
    buildingStdSnapshots: extractRelevantBuildingStdSnapshots({ estateItems: p.estateItems }),
  };
}
