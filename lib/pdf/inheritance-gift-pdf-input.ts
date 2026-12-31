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
  GiftDonorRelation,
  Heir,
  PriorGift,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import type { FamilyBusinessInheritanceInput } from "@/lib/tax-engine/types/inheritance-family-business.types";
import type { FarmingInheritanceInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { AddressValue } from "@/components/ui/address-search";
import type { LegacyFuneralDebtInput } from "@/lib/calc/inheritance-legacy-funeral-debt";
import type { CollateralFormData } from "@/lib/calc/collateral-form-data";
import type { Besshi11Data } from "@/lib/calc/besshi-11-installment-data";
import { extractRelevantBuildingStdSnapshots } from "@/lib/storage/use-auto-save-calculation";

export function buildInheritancePdfInputData(p: {
  heirs?: Heir[];
  estateItems?: EstateItem[];
  debtItems?: DebtItem[];
  priorGifts?: PriorGift[];
  exemptions?: ExemptionCheckedItem[];
  deathDate?: string;
  familyBusinessInput?: FamilyBusinessInheritanceInput;
  /** 별지2호 영농 요건 입력 — 화면 서식과 같은 값 */
  farmingInput?: FarmingInheritanceInput;
  /** 별지9호 ⑧⑨⑪·별지5호·별지1호 피상속인 인적사항 — 화면 서식과 같은 값(키는 폼 이름) */
  decedentName?: string;
  decedentResidentNumber?: string;
  decedentAddress?: AddressValue;
  /** 별지9호 ㊹ 분납액·㊸ 물납액 — 결과뷰가 화면 서식에 넘기는 확정값(연부연납 ON이면 분납 없음) */
  splitPaymentFilingAmount?: number;
  /** 별지9호 ㊹를 비운 이유(기한 후 신고) */
  splitPaymentNote?: string;
  paymentInKindFilingAmount?: number;
  /** 별지9호 ㊷ 연부연납 신청세액 */
  installmentFilingAmount?: number;
  /** 납세담보제공서 — 화면 서식과 같은 값 */
  collateralForm?: CollateralFormData;
  /** 별지 제11호서식 — 화면 서식과 같은 값 */
  installmentApplication?: Besshi11Data | null;
  /** ㊸ 계산 상세 주석 (비상장주식 한도) */
  paymentInKindNote?: string;
  /** 부표3 기본 입력 모드(협의분할 OFF) 장례비·「공과금+채무」 — 화면 서식과 같은 값 */
  legacyFuneralDebt?: LegacyFuneralDebtInput;
}): Record<string, unknown> {
  return {
    heirs: p.heirs,
    estateItems: p.estateItems,
    debtItems: p.debtItems,
    priorGifts: p.priorGifts,
    exemptions: p.exemptions,
    deathDate: p.deathDate,
    familyBusiness: p.familyBusinessInput,
    farming: p.farmingInput,
    decedentName: p.decedentName,
    decedentResidentNumber: p.decedentResidentNumber,
    decedentAddress: p.decedentAddress,
    splitPaymentFilingAmount: p.splitPaymentFilingAmount,
    splitPaymentNote: p.splitPaymentNote,
    paymentInKindFilingAmount: p.paymentInKindFilingAmount,
    installmentFilingAmount: p.installmentFilingAmount,
    paymentInKindNote: p.paymentInKindNote,
    installmentApplication: p.installmentApplication,
    collateralForm: p.collateralForm,
    legacyFuneralDebt: p.legacyFuneralDebt,
    buildingStdSnapshots: extractRelevantBuildingStdSnapshots({ estateItems: p.estateItems }),
  };
}

export function buildGiftPdfInputData(p: {
  estateItems: EstateItem[];
  priorGifts: unknown[];
  giftDate?: string;
  /** 현 증여자 — 부표1 A24 행을 §47② 합산 회차로 좁히는 판정 입력(화면과 같다). 키는 폼 이름 `donor`. */
  mainDonor?: GiftDonorRelation;
  /** 별지 제6호서식 동시증여 건별 재산 — 키는 폼 이름 */
  simultaneousEstateItems?: EstateItem[][];
}): Record<string, unknown> {
  return {
    simultaneousGiftForms: p.simultaneousEstateItems?.map((items) => ({ giftItems: items })),
    giftItems: p.estateItems,
    priorGifts: p.priorGifts,
    giftDate: p.giftDate,
    donor: p.mainDonor,
    buildingStdSnapshots: extractRelevantBuildingStdSnapshots({ estateItems: p.estateItems }),
  };
}
