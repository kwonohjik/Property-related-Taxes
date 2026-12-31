/**
 * InheritanceSelectedBesshiPages — 통합 결과 PDF(ResultPdfDocument)의 상속세 별지 선택 출력.
 *
 * selectedSectionIds(POST 선택 출력)에 따라 별지 Page를 조건부 렌더.
 * 데이터는 모두 화면 결과뷰와 동일 어댑터를 재사용 → dual-truth 0.
 * 저장 input_data(=raw form)에서 화면과 동일 가공(estateItems 합성·familyBusiness 매핑) 재현.
 *
 * 설계: docs/02-design/features/selective-print.design.md §10-3 (PR-3a/3b)
 */
import { Buppyo8Pages } from "./InheritanceBuppyo8PdfDocument";
import { buildBesshi8Data } from "@/lib/calc/besshi-buppyo-8-data";
import { FilingForm9PdfPage } from "./InheritanceFilingForm9PdfDocument";
import { buildFilingForm9Data } from "@/lib/calc/filing-form-9-data";
import { Buppyo1Pages } from "./InheritanceBuppyo1PdfDocument";
import { buildBuppyo1Data } from "@/lib/calc/besshi-buppyo-1-data";
import { Buppyo2Pages } from "./InheritanceBuppyo2PdfDocument";
import { buildBuppyo2Data } from "@/lib/calc/besshi-buppyo-2-data";
import { Buppyo32Pages } from "./InheritanceBuppyo32PdfDocument";
import { buildBuppyo32Data } from "@/lib/calc/besshi-buppyo-3-2-data";
import { Fb1Buppyo2Pages } from "./InheritanceFb1Buppyo2PdfDocument";
import { buildBesshi1Buppyo2Data } from "@/lib/calc/besshi-1-buppyo-2-data";
import { Fb1Buppyo1Pages } from "./InheritanceFb1Buppyo1PdfDocument";
import { buildBesshi1Buppyo1Data } from "@/lib/calc/besshi-1-buppyo-1-data";
import { CollateralPages } from "./InheritanceCollateralPdfDocument";
import type { CollateralFormData } from "@/lib/calc/collateral-form-data";
import { Besshi11Pages } from "./InheritanceBesshi11PdfDocument";
import type { Besshi11Data } from "@/lib/calc/besshi-11-installment-data";
import { Buppyo4Pages } from "./InheritanceBuppyo4PdfDocument";
import { buildBuppyo4Data } from "@/lib/calc/besshi-buppyo-4-data";
import { Buppyo5Pages } from "./InheritanceBuppyo5PdfDocument";
import { buildBuppyo5Data } from "@/lib/calc/besshi-buppyo-5-data";
import { DeductionBesshiPages } from "./InheritanceDeductionBesshiPdf";
import {
  buildBuppyo3Data,
  buildBesshi5Data,
  buildBesshi1Data,
} from "@/lib/calc/deduction-besshi-data";
import { buildBesshi2Data } from "@/lib/calc/besshi-2-farming-data";
import { buildBesshi6_2Data } from "@/lib/calc/cohabit-besshi-data";
import { buildInheritanceBesshi6Data } from "@/lib/calc/besshi-6-casualty-data";
import { Besshi6CasualtyPages } from "./Besshi6CasualtyLossPdfDocument";
import { ListedStockBesshiPages } from "./ListedStockBesshiPdfDocument";
import { UnlistedStockBesshiPages } from "./UnlistedStockBesshiPdfDocument";
import { resolveActiveUnlistedValuation } from "@/lib/calc/unlisted-valuation-mode";
import { injectUnlistedV2EvaluationDate } from "@/lib/calc/unlisted-valuation-mode";
import { evaluateListedStock } from "@/lib/tax-engine/property-valuation-stock";
import type {
  Heir,
  InheritanceTaxResult,
  EstateItem,
  PriorGift,
  DebtItem,
  ExemptionCheckedItem,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import type { FamilyBusinessInheritanceInput } from "@/lib/tax-engine/types/inheritance-family-business.types";
import type { FarmingInheritanceInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { AddressValue } from "@/components/ui/address-search";
import type { LegacyFuneralDebtInput } from "@/lib/calc/inheritance-legacy-funeral-debt";

type R = Record<string, unknown>;

function str(v: unknown): string | undefined {
  return typeof v === "string" ? v : undefined;
}

function num(v: unknown): number | undefined {
  return typeof v === "number" ? v : undefined;
}

export function InheritanceSelectedBesshiPages({
  resultData: r,
  inputData,
  selectedSectionIds,
}: {
  resultData: R;
  inputData?: R;
  selectedSectionIds?: string[];
}) {
  if (!Array.isArray(selectedSectionIds)) return null;
  const want = (id: string): boolean => selectedSectionIds.includes(id);

  const inhResult = r as unknown as InheritanceTaxResult;
  const heirsArr = Array.isArray(inputData?.heirs)
    ? (inputData!.heirs as unknown as Heir[])
    : [];
  // 화면 결과뷰와 동일 합성: estateItems = form.estateItems + form.stockItems + 활성 모드 정제(간편평가의 잔존 V2 제외 — U-05)
  const estateItemsArr: EstateItem[] = [
    ...((inputData?.estateItems as unknown as EstateItem[]) ?? []),
    ...((inputData?.stockItems as unknown as EstateItem[]) ?? []),
  ].map(resolveActiveUnlistedValuation);
  const priorGiftsArr = (inputData?.priorGifts as unknown as PriorGift[]) ?? [];
  const exemptionsArr =
    (inputData?.exemptions as unknown as ExemptionCheckedItem[]) ?? [];
  const debtItemsArr = (inputData?.debtItems as unknown as DebtItem[]) ?? [];
  const deathDateStr = str(inputData?.deathDate);
  // 피상속인 인적사항·㊷㊸㊹ — 화면 서식(FilingForm9CoverSection·DeductionBesshiFormsSection)과 같은 인자
  const decedentName = str(inputData?.decedentName);
  const decedentResidentNumber = str(inputData?.decedentResidentNumber);
  const decedentAddress = inputData?.decedentAddress as AddressValue | undefined;
  const splitPaymentAmount = num(inputData?.splitPaymentFilingAmount);
  const paymentInKindAmount = num(inputData?.paymentInKindFilingAmount);
  const installmentFilingAmount = num(inputData?.installmentFilingAmount);
  // 부표3 기본 입력 모드(협의분할 OFF) 장례비·「공과금+채무」 — 화면(DeductionBesshiFormsSection)과 같은 인자
  const legacyFuneralDebt =
    inputData?.legacyFuneralDebt && typeof inputData.legacyFuneralDebt === "object"
      ? (inputData.legacyFuneralDebt as LegacyFuneralDebtInput)
      : undefined;
  const hasAlloc = !!inhResult.heirAllocationResult && heirsArr.length > 0;

  // 별지 제9호 (PR-3a) — 상속인별 배부표가 없는 구성도 낸다
  const ff9 = want("filing-form-9") && heirsArr.length > 0
    ? buildFilingForm9Data(inhResult, heirsArr, deathDateStr, decedentName, decedentResidentNumber, splitPaymentAmount, paymentInKindAmount, decedentAddress, str(inputData?.paymentInKindNote) || undefined, installmentFilingAmount, str(inputData?.splitPaymentNote))
    : null;

  // 부표1 — 과세가액 계산명세(화면 BesshiBuppyo1Section과 같은 인자)
  const bp1 = want("besshi-buppyo-1") && hasAlloc
    ? buildBuppyo1Data({
        result: inhResult,
        heirs: heirsArr,
        estateItems: estateItemsArr,
        priorGifts: priorGiftsArr,
        debtItems: debtItemsArr,
        legacyFuneralDebt,
        deathDate: deathDateStr,
      })
    : null;

  // 부표2 — 상속인별 N장
  const bp2 = want("besshi-buppyo-2") && hasAlloc
    ? buildBuppyo2Data(inhResult, heirsArr, estateItemsArr, priorGiftsArr, exemptionsArr, deathDateStr)
    : null;

  // 부표3·별지5호·별지1호·별지2호·별지6호의2
  const dedu = want("deduction-besshi") && inhResult.deductionDetail
    ? {
        bp3: buildBuppyo3Data(inhResult, debtItemsArr, legacyFuneralDebt),
        b5: buildBesshi5Data(inhResult, estateItemsArr, debtItemsArr, heirsArr, decedentName, decedentResidentNumber, deathDateStr),
        b1: buildBesshi1Data(
          inhResult,
          estateItemsArr,
          inputData?.familyBusiness as unknown as FamilyBusinessInheritanceInput | undefined,
          heirsArr,
          decedentName,
          decedentResidentNumber,
          deathDateStr,
        ),
        b2: buildBesshi2Data(
          inhResult,
          estateItemsArr,
          inputData?.farming as unknown as FarmingInheritanceInput | undefined,
          heirsArr,
          decedentName,
          decedentResidentNumber,
          deathDateStr,
        ),
        b6_2: buildBesshi6_2Data(inhResult, heirsArr, decedentName, decedentResidentNumber, deathDateStr),
      }
    : null;

  // 별지 6호 — 재해손실공제가 있을 때(화면 BesshiCasualtyLossSection과 같은 인자)
  const b6c = want("besshi-6-casualty")
    ? buildInheritanceBesshi6Data({
        result: inhResult,
        estateItems: estateItemsArr,
        heirs: heirsArr,
        decedentName,
        decedentResidentNumber,
        deathDate: deathDateStr,
      })
    : null;

  // 부표3의2 — 배우자공제가 있을 때(화면 BesshiBuppyo32Section과 같은 인자)
  const bp32 = want("besshi-buppyo-3-2") && hasAlloc
    ? buildBuppyo32Data({
        result: inhResult,
        heirs: heirsArr,
        estateItems: estateItemsArr,
        priorGifts: priorGiftsArr,
        debtItems: debtItemsArr,
        legacyFuneralDebt,
        deathDate: deathDateStr,
      })
    : null;

  // 별지 1호 부표1 — 가업상속공제가 있을 때
  const fbb1 = want("besshi-1-buppyo-1")
    ? buildBesshi1Buppyo1Data(
        inhResult,
        estateItemsArr,
        inputData?.familyBusiness as unknown as FamilyBusinessInheritanceInput | undefined,
        deathDateStr,
      )
    : null;
  const fbb2 = want("besshi-1-buppyo-2")
    ? buildBesshi1Buppyo2Data(
        inhResult,
        estateItemsArr,
        inputData?.familyBusiness as unknown as FamilyBusinessInheritanceInput | undefined,
        deathDateStr,
      )
    : null;

  // 별지 11호 — 결과뷰가 화면 서식에 쓴 확정값(연부연납 신청 내용은 폼에만 있다)
  const b11 = want("besshi-11-installment")
    ? (inputData?.installmentApplication as unknown as Besshi11Data | null | undefined)
    : null;

  const collateral = want("collateral-form") ? (inputData?.collateralForm as unknown as CollateralFormData | undefined) : undefined;

  const bp8 = want("besshi-buppyo-8")
    ? buildBesshi8Data(
        inputData?.estateItems as unknown as Parameters<typeof buildBesshi8Data>[0],
        inputData?.heirs as unknown as Parameters<typeof buildBesshi8Data>[1],
        inputData?.deathDate as unknown as string | undefined,
      )
    : null;

  // 부표4(갑·을) — 추정상속재산이 있을 때
  const bp4 = want("besshi-buppyo-4") ? buildBuppyo4Data(inhResult) : null;

  // 부표5 — 유증받은 영리법인마다 1장
  const bp5 = want("besshi-buppyo-5") ? buildBuppyo5Data(inhResult, heirsArr) : null;

  // 상장주식 평가조서(갑·을) — 종목 N (화면 ListedStockBesshiResultSection 로직 재현)
  const listed = want("listed-stock-besshi")
    ? estateItemsArr
        .filter(
          (it) =>
            it.category === "listed_stock" &&
            (it.listedStockAvgPrice ?? 0) > 0 &&
            (it.listedStockShares ?? 0) > 0
        )
        .map((it) => {
          try {
            return evaluateListedStock(it, { valuationDate: deathDateStr }).besshiData ?? null;
          } catch {
            return null;
          }
        })
        .filter((b): b is NonNullable<typeof b> => b !== null)
    : [];

  // 비상장주식 별지4 부표3 — 법인 N (정식평가 V2 자산만)
  const unlisted = want("unlisted-stock-besshi")
    ? estateItemsArr
        .filter((it) => it.unlistedStockValuationV2)
        // 평가기준일 칸을 비운 V2는 ④와 같은 헬퍼로 상속개시일을 싣는다 — 엔진이 그 날로 평가했다 (RO2612 B2-01)
        .map((it) => injectUnlistedV2EvaluationDate(it, deathDateStr).unlistedStockValuationV2!)
    : [];

  return (
    <>
      {ff9 && <FilingForm9PdfPage data={ff9} />}
      {bp1 && <Buppyo1Pages data={bp1} />}
      {bp2 && <Buppyo2Pages data={bp2} />}
      {dedu && <DeductionBesshiPages {...dedu} />}
      {b6c && <Besshi6CasualtyPages data={b6c} />}
      {bp32 && <Buppyo32Pages data={bp32} />}
      {fbb1 && <Fb1Buppyo1Pages data={fbb1} />}
      {fbb2 && <Fb1Buppyo2Pages data={fbb2} />}
      {bp4 && <Buppyo4Pages data={bp4} />}
      {bp5 && <Buppyo5Pages data={bp5} />}
      {bp8 && <Buppyo8Pages data={bp8} />}
      {b11 && <Besshi11Pages data={b11} />}
      {collateral && <CollateralPages data={collateral} />}
      {listed.map((besshi, i) => (
        <ListedStockBesshiPages key={`ls-${i}`} besshi={besshi} />
      ))}
      {unlisted.map((input, i) => (
        <UnlistedStockBesshiPages key={`us-${i}`} input={input} />
      ))}
    </>
  );
}
