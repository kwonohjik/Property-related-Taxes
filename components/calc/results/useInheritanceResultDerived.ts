/**
 * useInheritanceResultDerived — InheritanceTaxResultView 파생 계산 로직 (순수 props 의존).
 * 800줄 정책에 따라 InheritanceTaxResultView.tsx에서 분리 (2026-06-09).
 * 컴포넌트 로컬 state에 의존하지 않으므로 훅으로 추출 가능.
 */
import { buildBesshi8Data } from "@/lib/calc/besshi-buppyo-8-data";
import { hasTaxCreditContent } from "@/components/calc/TaxCreditBreakdownCard";
import { hasCulturalDeferralContent } from "@/lib/tax-engine/inheritance-cultural-heritage-deferral";
import { useMemo } from "react";
import type { PrintSectionId } from "@/lib/print/inheritance-print-sections";
import type {
  InheritanceTaxResult,
  Heir,
  EstateItem,
  DebtItem,
  PriorGift,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import { collateralDebtDisplayRows } from "@/lib/calc/collateral-debt-display";
import { isSimpleModeUnlisted } from "@/lib/calc/unlisted-valuation-mode";
import { isInstallmentSplitEligible } from "@/lib/tax-engine/credits/installment-split";
import { hasBuildingStdReport } from "@/components/calc/results/BuildingStdPriceReportSection";
import { inheritancePayableBaseTax } from "@/lib/calc/inheritance-split-payment";
import { inheritanceInstallmentCardShown } from "@/lib/calc/inheritance-split-payment";
import { inheritancePaymentInKindApplicationDate } from "@/lib/calc/inheritance-split-payment";
import { inheritancePaymentInKindFiling } from "@/lib/calc/inheritance-split-payment";
import { getInheritanceFilingDueDates } from "@/lib/calc/inheritance-gift-filing-deadline";
import { statutoryHeirIds } from "@/lib/tax-engine/inheritance-legal-share";
import { inheritanceResidualWarnings } from "@/lib/calc/inheritance-result-warnings";
import { inheritanceAssetDisplayName } from "@/lib/calc/inheritance-result-warnings";
import { buildBesshi1Buppyo1Data } from "@/lib/calc/besshi-1-buppyo-1-data";
import { buildBuppyo32Data } from "@/lib/calc/besshi-buppyo-3-2-data";
import { buildBuppyo4Data } from "@/lib/calc/besshi-buppyo-4-data";
import { buildBuppyo5Data } from "@/lib/calc/besshi-buppyo-5-data";
import { buildInheritanceBesshi6Data } from "@/lib/calc/besshi-6-casualty-data";

interface DerivedArgs {
  result: InheritanceTaxResult;
  heirs?: Heir[];
  debtItems?: DebtItem[];
  estateItems?: EstateItem[];
  priorGifts?: PriorGift[];
  deathDate?: string;
  /** 거주자/비거주자 — §67④ 신고기한 6/9개월 분기 (IG-080) */
  decedentType?: "resident" | "non_resident";
  installmentEnabled: boolean;
  paymentInKindEnabled: boolean;
  paymentInKindIneligibleAmount: string;
  paymentInKindLaterIneligibleAmount: string;
  paymentInKindRequestedAmount: string;
  /** 물납 신청일(빈칸 가능)·기한 후 신고일 — 물납 요건·한도의 적용 시기 */
  paymentInKindApplicationDate: string;
  lateFilingDate: string;
  isUnfiled: boolean;
}

export function useInheritanceResultDerived({
  result,
  heirs,
  debtItems,
  estateItems,
  priorGifts,
  deathDate,
  decedentType,
  installmentEnabled,
  paymentInKindEnabled,
  paymentInKindIneligibleAmount, paymentInKindLaterIneligibleAmount,
  paymentInKindRequestedAmount,
  paymentInKindApplicationDate,
  lateFilingDate,
  isUnfiled,
}: DerivedArgs) {
  // §67④ 9개월 — 엔진 결과 echo를 쓴다(별지9호·PDF와 같은 값)
  const foreignAddressHeir = result.foreignAddressHeir;
  // 채무 표시(협의분할 카드·인쇄 선택)는 수동 debtItems 또는 §14 담보채무 자동도출분 중 하나만 있어도 노출
  const hasDebtOrCollateral =
    (debtItems?.length ?? 0) > 0 || (result.collateralDebtDetail?.length ?? 0) > 0;

  // 별지9호 ㊸ 물납액 (§73) — min(희망액, 허용한도). 화면 카드·⑧ 검증과 동일 헬퍼(단일 진실).
  // 기준 = 결정세액 − §74 징수유예(inheritancePayableBaseTax). 요건 미충족이면 신고서 ㊸에 물납액을 찍지 않는다 (IG-081).
  // ㊸은 분납 기준에서도 뺀다(§70①6호 — 분납 카드·㊹·split-payment 인쇄 게이트).
  const paymentInKindFiling = useMemo(() => {
    const when = { paymentInKindApplicationDate, lateFilingDate, isUnfiled, deathDate, decedentType, foreignAddressHeir };
    return {
      applicationDate: inheritancePaymentInKindApplicationDate(when),
      ...inheritancePaymentInKindFiling(result, estateItems ?? [], {
        paymentInKindEnabled,
        paymentInKindIneligibleAmount, paymentInKindLaterIneligibleAmount,
        paymentInKindRequestedAmount,
        ...when,
      }),
    };
  }, [paymentInKindEnabled, estateItems, result, paymentInKindIneligibleAmount, paymentInKindLaterIneligibleAmount, paymentInKindRequestedAmount, paymentInKindApplicationDate, lateFilingDate, isUnfiled, deathDate, decedentType, foreignAddressHeir]);
  const paymentInKindFilingAmount = paymentInKindFiling.amount;

  // 현재 결과뷰에 실제 렌더되는 leaf id (각 섹션 렌더 가드와 1:1 — 설계 §1)
  const availablePrintIds = useMemo<Set<PrintSectionId>>(() => {
    const s = new Set<PrintSectionId>();
    const hasHeirs = !!heirs && heirs.length > 0;
    const hasAlloc = !!result.heirAllocationResult && hasHeirs;
    const items = estateItems ?? [];
    s.add("tax-summary");
    if (result.exemptionDetail && result.exemptionDetail.itemResults.length > 0)
      s.add("exemption-detail");
    if (hasAlloc) s.add("heir-allocation-summary");
    s.add("deduction-breakdown");
    if (hasAlloc) s.add("allocation-breakdown");
    // 세액공제 상세 카드(PrintSection id="tax-credit")는 결과뷰에 렌더되나 availablePrintIds
    // 미등록으로 인쇄 선택이 불가했다 — 렌더 가드(hasTaxCreditContent)와 동일 조건 등록 (P-6, M-14 동형)
    if (hasTaxCreditContent(result.creditDetail)) s.add("tax-credit");
    if (hasHeirs) s.add("source-data");
    if (priorGifts && priorGifts.length > 0 && deathDate) s.add("prior-gift-filing");
    if (result.corporateExemption && result.corporateExemption.amount > 0)
      s.add("corporate-exemption");
    if (hasAlloc && hasDebtOrCollateral) s.add("debt-allocation");
    if (hasHeirs) s.add("filing-form-9"); // 상속인별 배부표가 없는 구성도 별지9호는 낸다
    if (hasAlloc) s.add("besshi-buppyo-1"); // buildBuppyo1Data가 null이 아닌 조건
    // 부표2 시트는 법정상속인·상속포기자만 둔다(buildBuppyo2Data) — 0장이면 섹션이 null이라
    //   선택해도 출력되지 않는다. 렌더 술어와 맞춘다 (RO2612 pdf-besshi-inheritance-11)
    if (
      hasAlloc &&
      (items.length > 0 || (priorGifts?.length ?? 0) > 0 || (result.presumedInheritanceDetail?.total ?? 0) > 0) &&
      statutoryHeirIds(heirs!).size > 0
    )
      s.add("besshi-buppyo-2");
    if (result.deductionDetail) s.add("deduction-besshi");
    // 별지6호 — 표시 여부는 재해손실공제액만 본다(인적사항·재산 목록과 무관)
    if (buildInheritanceBesshi6Data({ result })) s.add("besshi-6-casualty");
    // 렌더 조건과 같은 어댑터 — 표시 여부는 배우자공제 유무와 배분표만 본다(재산·증여 목록과 무관)
    if (buildBuppyo32Data({ result, heirs: heirs ?? [], estateItems: estateItems ?? [], priorGifts: priorGifts ?? [], deathDate }))
      s.add("besshi-buppyo-3-2");
    if (buildBesshi1Buppyo1Data(result, estateItems, undefined, deathDate)) {
      s.add("besshi-1-buppyo-1");
      s.add("besshi-1-buppyo-2");
    }
    if (buildBesshi8Data(estateItems, heirs, deathDate)) s.add("besshi-buppyo-8");
    if (buildBuppyo4Data(result)) s.add("besshi-buppyo-4");
    if (buildBuppyo5Data(result, heirs ?? [])) s.add("besshi-buppyo-5");
    if (result.valuationResults.length > 0) s.add("valuation-detail");
    if (hasBuildingStdReport({ estateItems: items })) s.add("building-std-report");
    if (items.some((it) => it.unlistedStockValuationV2)) s.add("unlisted-stock-besshi");
    if (items.some(isSimpleModeUnlisted)) s.add("unlisted-stock-simple");
    if (
      items.some(
        (it) =>
          it.category === "listed_stock" &&
          (it.listedStockAvgPrice ?? 0) > 0 &&
          (it.listedStockShares ?? 0) > 0
      )
    )
      s.add("listed-stock-besshi");
    // 연부연납 카드와 같은 술어(결정세액 − §74 징수유예 기준) — 100% 문화유산이면 미신청 때 카드가 없고,
    // 신청 ON이면 부적격 사유 카드가 같은 PrintSection(installment-guide)에 그려진다(RO2612 별건 4)
    if (inheritanceInstallmentCardShown(result, installmentEnabled)) s.add("installment-guide");
    // 분납 카드와 같은 술어 — 신고기한이 분납 신설(2001.1.1.) 전이면 카드가 렌더되지 않는다
    if (
      isInstallmentSplitEligible(
        inheritancePayableBaseTax(result, { paymentInKindRequested: paymentInKindFilingAmount }),
        getInheritanceFilingDueDates(deathDate, { decedentType, foreignAddressHeir }).filing,
      ) &&
      !installmentEnabled
    )
      s.add("split-payment");
    if (paymentInKindEnabled) s.add("payment-in-kind");
    // §74 문화유산 징수유예 카드(PrintSection id="cultural-heritage-deferral")는 결과뷰에 렌더되나
    // availablePrintIds 미등록으로 인쇄 선택이 불가했다 — 렌더 가드와 동일 조건으로 등록 (M-14)
    if (hasCulturalDeferralContent(result)) s.add("cultural-heritage-deferral");
    // 주의 사항 — 카드 렌더 술어와 같다(다른 카드에 없는 경고가 1건 이상)
    if (inheritanceResidualWarnings(result).length > 0) s.add("warnings");
    return s;
  }, [result, heirs, estateItems, priorGifts, deathDate, decedentType, foreignAddressHeir, installmentEnabled, paymentInKindEnabled, paymentInKindFilingAmount, hasDebtOrCollateral]);

  // 협의분할 표(3) 전용 — debtItems + §14 담보채무 merge (부표3·④카드 전달 금지: 이중 표시 방지)
  const debtItemsWithCollateral = useMemo(
    () => [...(debtItems ?? []), ...collateralDebtDisplayRows(result.collateralDebtDetail ?? [])],
    [debtItems, result.collateralDebtDetail],
  );

  // 분납기한 (§70② — 신고기한 + 2개월). 공용 헬퍼 단일 소스에 위임한다 (IG-080).
  // 종전 로컬 계산은 6개월로 고정돼 **§67④ 9개월**을 무시했고, 같은 화면의
  // 연부연납·물납 카드(둘 다 decedentType을 본다)와 날짜가 서로 어긋났다.
  const splitDueDates = useMemo(() => {
    const d = getInheritanceFilingDueDates(deathDate, { decedentType, foreignAddressHeir });
    return d.filing ? d : undefined;
  }, [deathDate, decedentType, foreignAddressHeir]);

  // 재산 평가 내역 표시명 — 자산 id → name(있으면) 또는 카테고리 한글 라벨 (내부 id 노출 방지)
  const assetNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const it of estateItems ?? []) {
      map.set(it.id, inheritanceAssetDisplayName(it));
    }
    return map;
  }, [estateItems]);

  return {
    hasDebtOrCollateral,
    availablePrintIds,
    debtItemsWithCollateral,
    paymentInKindFilingAmount,
    paymentInKindNote: paymentInKindFiling.note,
    paymentInKindApplicationDate: paymentInKindFiling.applicationDate,
    splitDueDates,
    assetNameById,
  };
}
