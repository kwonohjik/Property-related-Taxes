"use client";

/**
 * GiftSelectedBesshiPages — 통합 결과 PDF(ResultPdfDocument)의 증여세 별지 선택 출력.
 *
 * selectedSectionIds(POST 선택 출력)에 따라 별지 Page를 조건부 렌더:
 *   filing-form-10(별지10호)·simultaneous-filing-10(동시증여 건 1..N 별지10호 + 수증자 합계)·filing-form-10-4(§45의4 사업기회)·filing-form-10-3(§45의3 일감몰아주기)·besshi-6-casualty(별지6호 재해손실)·valuation-form(부표1)·listed/unlisted-stock-besshi(주식, 재사용).
 * 데이터는 화면 결과뷰(GiftTaxResultView)와 동일 — besshi10Rows·valuationResults·estateItems 합성 → dual-truth 0.
 * 저장 input_data(=raw form)에서 화면과 동일 가공(estateItems = giftItems + stockItems).
 *
 * 설계: docs/02-design/features/selective-print-6tax.ui.design.md §4
 */

import { isOrdinaryGiftStreamEmpty } from "@/lib/calc/gift-ordinary-stream-empty";
import { FilingForm10PdfPage } from "./GiftFilingForm10PdfDocument";
import { Page } from "@react-pdf/renderer";
import { s } from "./besshi-pdf-styles";
import { GiftSimultaneousTotalPdf } from "./sections/gift-simultaneous-total";
import { GIFT_DONOR_LABELS } from "@/components/calc/prior-gift/meta";
import { BoBesshiGiftPdfPages } from "./GiftBusinessOpportunityBesshiPdf";
import { RcBesshiGiftPdfPages } from "./GiftRelatedCorpBesshiPdf";
import { hasRcBesshiForm } from "@/lib/calc/gift-deemed-rc-form";
import { GiftValuationFormPdfPage } from "./GiftValuationFormPdfDocument";
import { ListedStockBesshiPages } from "./ListedStockBesshiPdfDocument";
import { Besshi6CasualtyPages } from "./Besshi6CasualtyLossPdfDocument";
import { buildGiftBesshi6Sheets } from "@/lib/calc/besshi-6-casualty-data";
import { UnlistedStockBesshiPages } from "./UnlistedStockBesshiPdfDocument";
import { resolveActiveUnlistedValuation } from "@/lib/calc/unlisted-valuation-mode";
import { injectUnlistedV2EvaluationDate } from "@/lib/calc/unlisted-valuation-mode";
import { evaluateListedStock } from "@/lib/tax-engine/property-valuation-stock";
import type {
  GiftTaxResult,
  EstateItem,
  PriorGift,
  FilingFormRow,
  PropertyValuationResult,
  GiftDonorRelation,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import { currentPriorRows } from "@/lib/calc/gift-donee-minor";

type R = Record<string, unknown>;

function str(v: unknown): string | undefined {
  return typeof v === "string" ? v : undefined;
}

export function GiftSelectedBesshiPages({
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

  const giftResult = r as unknown as GiftTaxResult;
  // 화면 결과뷰와 동일 합성: estateItems = form.giftItems + form.stockItems + 활성 모드 정제(간편평가의 잔존 V2 제외 — U-05)
  const estateItemsArr: EstateItem[] = [
    ...((inputData?.giftItems as unknown as EstateItem[]) ?? []),
    ...((inputData?.stockItems as unknown as EstateItem[]) ?? []),
  ].map(resolveActiveUnlistedValuation);
  // 합산할 재산이 없어 엔진이 가산하지 않은 앞 증여는 싣지 않는다(화면과 같다)
  const priorGiftsArr = giftResult.priorGiftsNotAggregated
    ? []
    : currentPriorRows({
        priorGifts: (inputData?.priorGifts as unknown as PriorGift[]) ?? [],
        giftItems: inputData?.giftItems,
        giftDate: str(inputData?.giftDate),
        doneeResidentNumber: str(inputData?.doneeResidentNumber),
        isMinorDonee: inputData?.isMinorDonee === true,
      });
  const giftDateStr = str(inputData?.giftDate);
  // 현 증여자 — 폼 키 `donor`(부표1 A24 행 §47② 합산 판정, 화면과 같다)
  const currentDonor = str(inputData?.donor) as GiftDonorRelation | undefined;

  const besshi10Rows = (giftResult.besshi10Rows ?? []) as FilingFormRow[];
  const valuationResults = (giftResult.valuationResults ?? []) as PropertyValuationResult[];

  // 동시증여 추가 건 결과 배열 (⑦-f 지점) — 결과뷰 PDF 버튼이 resultData에 함께 싣는다(건 0 result + simultaneousResults·Labels).
  // 이력 자동 저장도 같은 모양(withGiftSimultaneousResults)이지만, 이 키가 생기기 전 이력·단건에는 없다 — 그때는 추가 건 쪽을 싣지 않는다.
  const simultaneousResults = (r.simultaneousResults as unknown as GiftTaxResult[] | undefined) ?? [];
  const simultaneousLabels = (r.simultaneousResultLabels as unknown as string[] | undefined) ?? [];

  // 별지10호 (증여세과세표준신고 및 자진납부계산서)
  // 이관 항목뿐이면 금액이 전부 0원 — 화면·인쇄 가용 id와 같은 술어로 쪽을 싣지 않는다(Q-1)
  const ff10 = want("filing-form-10") && besshi10Rows.length > 0 && !isOrdinaryGiftStreamEmpty(estateItemsArr, priorGiftsArr.length);

  // 별지 제10호의4서식 (§45의4 사업기회) — 화면 GiftTaxResultView와 같이 이관된 첫 항목의 echo를 그린다
  const boItem = want("filing-form-10-4") ? estateItemsArr.find((it) => it.businessOpportunityDetail?.form) : undefined;

  // 별지 제10호의3서식 (§45의3 일감몰아주기) — 화면 GiftTaxResultView와 같이 echo가 있는 첫 항목(`hasRcBesshiForm`)을 그린다
  const rcItem = want("filing-form-10-3") ? estateItemsArr.find(hasRcBesshiForm) : undefined;

  // 동시증여 별지10호 (건 1..N) + 수증자 합계 — 화면 simultaneous-filing-10 섹션(건별 표 + 합계 카드)과 같은 묶음.
  // 합계는 별지가 그려진 마지막 건 쪽 아래에, 그려진 건이 없으면 합계만 한 쪽에 싣는다.
  const simFF10 = want("simultaneous-filing-10") && simultaneousResults.length > 0;
  const simRows = simultaneousResults.map((sr) => (sr.besshi10Rows ?? []) as FilingFormRow[]);
  const lastSimPage = simRows.reduce((last, rows, i) => (rows.length > 0 ? i : last), -1);
  const simTotal = (
    <GiftSimultaneousTotalPdf
      main={giftResult}
      extra={simultaneousResults}
      mainLabel={currentDonor ? (GIFT_DONOR_LABELS[currentDonor] ?? currentDonor) : undefined}
      extraLabels={simultaneousLabels}
    />
  );

  // 별지 제6호서식 (§54 재해손실) — 화면 GiftCasualtyBesshiSections와 같은 빌더
  const subForms = (inputData?.simultaneousGiftForms as { giftItems?: EstateItem[]; stockItems?: EstateItem[] }[] | undefined) ?? [];
  const casualtySheets = want("besshi-6-casualty")
    ? buildGiftBesshi6Sheets({
        result: giftResult,
        estateItems: estateItemsArr,
        simultaneousResults,
        simultaneousItems: subForms.map((sub) => [...(sub.giftItems ?? []), ...(sub.stockItems ?? [])]),
        simultaneousLabels,
      })
    : [];

  // 부표1 (증여재산 및 평가명세서)
  const valForm = want("valuation-form") && valuationResults.length > 0;

  // 상장주식 평가조서(갑·을) — 화면 ListedStockBesshiResultSection 로직 재현
  const listed = want("listed-stock-besshi")
    ? estateItemsArr
        .filter(
          (it) =>
            it.category === "listed_stock" &&
            (it.listedStockAvgPrice ?? 0) > 0 &&
            (it.listedStockShares ?? 0) > 0,
        )
        .map((it) => {
          try {
            return evaluateListedStock(it, { valuationDate: giftDateStr }).besshiData ?? null;
          } catch {
            return null;
          }
        })
        .filter((b): b is NonNullable<typeof b> => b !== null)
    : [];

  // 비상장주식 별지4 부표3 — 정식평가 V2 자산만
  const unlisted = want("unlisted-stock-besshi")
    ? estateItemsArr
        .filter((it) => it.unlistedStockValuationV2)
        // 평가기준일 칸을 비운 V2는 ④와 같은 헬퍼로 증여일을 싣는다 — 엔진이 그 날로 평가했다 (RO2612 B2-01)
        .map((it) => injectUnlistedV2EvaluationDate(it, giftDateStr).unlistedStockValuationV2!)
    : [];

  return (
    <>
      {ff10 && <FilingForm10PdfPage rows={besshi10Rows} />}
      {boItem?.businessOpportunityDetail && (
        <BoBesshiGiftPdfPages detail={boItem.businessOpportunityDetail} result={giftResult} singleItem={estateItemsArr.length === 1} identity={boItem.businessOpportunityIdentity} />
      )}
      {rcItem && <RcBesshiGiftPdfPages item={rcItem} result={giftResult} singleItem={estateItemsArr.length === 1} giftDate={giftDateStr} />}
      {simFF10 &&
        simRows.map((rows, i) =>
          rows.length > 0 ? (
            <FilingForm10PdfPage
              key={`sim-${i}`}
              rows={rows}
              caseLabel={`동시증여 건 ${i + 1}${simultaneousLabels[i] ? ` — ${simultaneousLabels[i]}` : ""}`}
            >
              {i === lastSimPage && simTotal}
            </FilingForm10PdfPage>
          ) : null,
        )}
      {simFF10 && lastSimPage < 0 && (
        <Page size="A4" style={s.page}>
          {simTotal}
        </Page>
      )}
      {casualtySheets.map((sheet) => (
        <Besshi6CasualtyPages key={sheet.key} data={sheet.data} caseLabel={sheet.caseLabel} />
      ))}
      {valForm && (
        <GiftValuationFormPdfPage
          valuationResults={valuationResults}
          estateItems={estateItemsArr}
          grossGiftValue={giftResult.grossGiftValue}
          exemptAmount={giftResult.exemptAmount}
          aggregatedGiftValue={giftResult.aggregatedGiftValue}
          debtAssumed={giftResult.debtAssumed}
          donorPaidTax={giftResult.donorPaidTaxGrossUp?.donorPaidTax}
          besshi10Rows={besshi10Rows}
          specialStreamItemIds={giftResult.specialStreamItemIds}
          familyBusinessNonBusinessPortion={giftResult.familyBusinessNonBusinessPortion}
          publicInterestExclusion={giftResult.publicInterestExclusion}
          publicTrustExclusion={giftResult.publicTrustExclusion}
          disabledTrustExclusion={giftResult.disabledTrustExclusion}
          priorGifts={priorGiftsArr}
          giftDate={giftDateStr}
          currentDonor={currentDonor}
        />
      )}
      {listed.map((besshi, i) => (
        <ListedStockBesshiPages key={`ls-${i}`} besshi={besshi} />
      ))}
      {unlisted.map((input, i) => (
        <UnlistedStockBesshiPages key={`us-${i}`} input={input} taxKind="gift" />
      ))}
    </>
  );
}
