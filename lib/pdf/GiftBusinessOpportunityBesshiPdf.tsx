"use client";

/**
 * 별지 제10호의4서식(§45의4 사업기회 증여의제 신고용) 본표·부표1~4 react-pdf 페이지 — 증여세 결과 PDF의 `filing-form-10-4`.
 *
 * 단일 출처: 화면(`BusinessOpportunityBesshiSection`)과 같은 엔진 echo(`businessOpportunityDetail`)·같은 파생(`boGiftSectionProps`·
 * `boDirectIndirectSplit`·`boStatementPreAdjust`·`boNeedsSchedule2`)을 소비한다 — PDF가 다시 계산하지 않는다(dual-truth 0).
 * 모양은 별지 제10호서식 PDF(`GiftFilingForm10PdfDocument`)처럼 «칸 번호 | 구분 | 값» 표다 — 서식의 병합 칸(rowSpan)을 그대로 그리지 않는다.
 * 인적사항·사업자등록번호·소재지·세무대리인 칸은 입력이 없어 비워 두고 안내한다(출력 후 수기).
 */

import React from "react";
import { Document, Page, View, Text } from "@react-pdf/renderer";
import { registerFonts } from "./fonts";
import { s } from "./besshi-pdf-styles";
import { GiftBoRosterPdfPages } from "./GiftBoRosterBesshiPdf";
import { boPdfBlankNote } from "./GiftBoPdfPrimitives";
import { PdfGrid } from "./GiftBoPdfPrimitives";
import { PdfRow } from "./GiftBoPdfPrimitives";
import { dot } from "./GiftBoPdfPrimitives";
import { pct } from "./GiftBoPdfPrimitives";
import { won } from "./GiftBoPdfPrimitives";
import { boDirectIndirectSplit, boGiftSectionProps, boSettlementSectionProps } from "@/lib/calc/gift-deemed-bo-besshi";
import { boMainIdentityGroups } from "@/lib/calc/gift-deemed-bo-identity";
import type { BusinessOpportunityIdentity } from "@/lib/tax-engine/gift-deemed/business-opportunity-identity";
import { boCorpKindLabel, boIdText, boIdentityOf } from "@/lib/tax-engine/gift-deemed/business-opportunity-identity";
import { boStatementPreAdjust } from "@/lib/tax-engine/gift-deemed/business-opportunity-calc";
import type { BoBesshiTaxCells } from "@/lib/calc/gift-deemed-bo-besshi";
import type { DeemedGiftResult } from "@/lib/tax-engine/gift-deemed/types";
import type { GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

registerFonts();

type Detail = NonNullable<DeemedGiftResult["businessOpportunityDetail"]>;
type Form = NonNullable<Detail["form"]>;

function Notes({ items }: { items: string[] }) {
  return (
    <>
      {items.map((t, i) => (
        <Text key={i} style={{ fontSize: 7, marginTop: 3 }}>{`※ ${t}`}</Text>
      ))}
    </>
  );
}

function MainPage({ form, props, identity }: { form: Form; props: ReturnType<typeof boGiftSectionProps> | ReturnType<typeof boSettlementSectionProps>; identity?: BusinessOpportunityIdentity }) {
  const { phase, profit, dividendDeduction, value, tax, notes } = props;
  const split = boDirectIndirectSplit(form.doneeRatio, form.doneeIndirectRatio, value);
  const t: BoBesshiTaxCells | undefined = tax;
  return (
    <Page size="A4" style={s.page}>
      <Text style={s.subtitle}>[별지 제10호의4서식] {"<개정 2025. 3. 21.>"} — 상속세 및 증여세법 시행규칙</Text>
      <Text style={s.title}>증여세과세표준신고 및 자진납부계산서</Text>
      <Text style={{ fontSize: 8, textAlign: "center", marginBottom: 4 }}>(특수관계법인으로부터 제공받은 사업기회로 발생한 증여의제이익 신고용)</Text>

      <Text style={s.sectionTitle}>신고인 인적사항</Text>
      {boMainIdentityGroups(identity, form.roster).flatMap((g) =>
        g.cells.map((c) => <PdfRow key={`${g.role}-${c.key}`} no={c.no} label={`${g.role} ${c.label}`} value={c.value} />),
      )}

      <Text style={s.sectionTitle}>증여재산가액</Text>
      <View style={s.tableHeader}>
        <Text style={[s.cellNum, { width: 34 }]}>번호</Text>
        <Text style={s.cellLabel}>구분</Text>
        <Text style={[s.cellAmount, { width: 120 }]}>값</Text>
      </View>
      <PdfRow no="⑰" label="증여일" value={dot(form.fiscalYearEndDate)} />
      <PdfRow no="⑱" label="사업연도 구분" value={phase === "initial" ? "1. 개시사업연도 ○" : "2. 2년경과연도 ○"} />
      <PdfRow no="⑲" label="세무조정후 수혜법인의 (부문별)영업이익" value={won(profit)} />
      {split ? (
        <>
          <PdfRow no="⑳" label="주식보유비율 — 직접" value={pct(split.directRatio)} />
          <PdfRow no="⑳" label="주식보유비율 — 간접" value={pct(split.indirectRatio)} />
        </>
      ) : (
        <PdfRow no="⑳" label="주식보유비율 — 직접·간접 합계" value={pct(form.doneeRatio)} />
      )}
      <PdfRow no="㉑" label="배당소득 공제" value={won(dividendDeduction)} />
      {split ? (
        <>
          <PdfRow no="㉒" label="(정산)증여재산가액 — 직접" value={won(split.directValue)} />
          <PdfRow no="㉒" label="(정산)증여재산가액 — 간접" value={won(split.indirectValue)} />
        </>
      ) : (
        <PdfRow no="㉒" label="(정산)증여재산가액 — 직접·간접 합계" value={won(value)} />
      )}

      <Text style={s.sectionTitle}>세액 계산</Text>
      <PdfRow no="㉓" label="증여세과세가액" value={won(t?.taxableValue)} />
      <PdfRow no="㉔" label="과세표준" value={won(t?.taxBase)} />
      <PdfRow no="㉕" label="세율" value={t ? `${t.ratePct}%` : ""} />
      <PdfRow no="㉖" label="산출세액" value={won(t?.computedTax)} />
      <PdfRow no="㉗" label="개시사업연도 산출세액" value={won(t?.initialComputedTax)} />
      <PdfRow no="㉘" label="신고세액공제(「상속세 및 증여세법」 제69조)" value={won(t?.filingCredit)} />
      <PdfRow no="㉙" label="신고불성실가산세" value={won(t?.underreportPenalty)} />
      <PdfRow no="㉚" label="납부지연가산세" value={won(t?.latePaymentPenalty)} />
      <PdfRow no="㉛" label="차가감 자진납부할 세액(㉖−㉗−㉘+㉙+㉚)" value={won(t?.payable)} />
      <PdfRow no="㉜" label="연부연납" value={won(t?.installment)} />
      <PdfRow no="㉝" label="분납(현금)" value={won(t?.split)} />
      <PdfRow no="㉞" label="신고납부(현금)" value={won(t?.reportPay)} />

      <Notes
        items={[
          split
            ? "㉒ 직접·간접은 (정산)증여재산가액을 수증자의 직접·간접 주식보유비율로 나눈 금액입니다(직접분 원 미만 절사, 간접분은 나머지). 세액은 직·간접 합계로 계산합니다."
            : "⑳·㉒는 간접보유비율을 입력하지 않아 수증자의 직·간접 합계 비율과 그 금액을 적었습니다 — 서식에는 직접분·간접분을 나눠 적습니다(작성방법 13).",
          ...notes,
        ]}
      />
      <Text style={s.footer}>{boPdfBlankNote(identity)}</Text>
    </Page>
  );
}

/** 부표3 — 수증자 등 및 과세가액 계산명세서(B) */
function ScheduleBPage({ detail, form, identity }: { detail: Detail; form: Form; identity?: BusinessOpportunityIdentity }) {
  const idn = boIdentityOf(identity);
  const st = detail.settlement; // 정산 신고 — ㉑·㉗은 비우고 ㉖은 정산 공제액, ㉘~㉜을 채운다(화면 `BoBesshiScheduleB`와 같다)
  const sales = detail.profitMode === "sales_ratio";
  const rows = Math.max(3, form.years.length);
  const idx = Array.from({ length: rows }, (_, i) => i);
  const yLabel = (i: number) => `${i + 1}년차`;
  const y = (i: number) => form.years[i];
  return (
    <Page size="A4" style={s.page}>
      <Text style={s.subtitle}>[별지 제10호의4서식 부표 3] {"<개정 2023. 3. 20.>"}</Text>
      <Text style={s.title}>수증자 등 및 과세가액 계산명세서(B)</Text>
      <Text style={s.sectionTitle}>Ⅱ. 증여세 과세가액 — 가. 수혜법인</Text>
      <PdfRow no="①" label="상호" value={boIdText(idn.beneficiaryName)} />
      <PdfRow no="②" label="사업자번호" value={boIdText(idn.beneficiaryBizNo)} />
      <PdfRow no="③" label="법인구분" value={boCorpKindLabel(idn.beneficiaryKind)} />
      <PdfRow no="④" label="사업연도(월수)" value={String(detail.fiscalYearMonths)} />
      <PdfRow no="⑤" label="부문별 영업이익 계산방법" value={sales ? "나" : "나-1"} />

      {sales ? (
        <>
          <Text style={s.sectionTitle}>나. 부문별 영업이익(실제이익을 계산할 수 없는 경우)</Text>
          <PdfGrid
            head={["구분", "⑥ 전체영업이익", "⑦ 세무조정(+)", "⑦ 세무조정(−)", "⑧ 세무조정후 전체영업이익", "⑨ 해당사업부분 매출액", "⑩ 전체매출액", "⑪ 부문별 이익", "⑫ 각 사업연도소득"]}
            flex={[0.7, 1.2, 1, 1, 1.3, 1.2, 1.2, 1.2, 1.2]}
            rows={idx.map((i) => [
              yLabel(i),
              won(y(i)?.statement && boStatementPreAdjust("sales_ratio", y(i)!.statement!)),
              won(y(i)?.statement?.adjustmentPlus),
              won(y(i)?.statement?.adjustmentMinus),
              won(y(i)?.totalOperatingProfit),
              won(y(i)?.divisionSales),
              won(y(i)?.totalSales),
              won(y(i)?.profit),
              won(y(i)?.corpIncome),
            ])}
          />
        </>
      ) : (
        <>
          <Text style={s.sectionTitle}>나-1. 부문별 영업이익(실제이익을 계산할 수 있는 경우)</Text>
          <PdfGrid
            head={["구분", "⑬ 부문별영업이익", "⑭ 세무조정(+)", "⑭ 세무조정(−)", "⑮ 세무조정 후 이익(⑬±⑭)", "⑯ 각 사업연도소득"]}
            flex={[0.7, 1.3, 1, 1, 1.4, 1.3]}
            rows={idx.map((i) => [
              yLabel(i),
              won(y(i)?.statement && boStatementPreAdjust("division", y(i)!.statement!)),
              won(y(i)?.statement?.adjustmentPlus),
              won(y(i)?.statement?.adjustmentMinus),
              won(y(i)?.profit),
              won(y(i)?.corpIncome),
            ])}
          />
        </>
      )}

      <Text style={s.sectionTitle}>다. 법인세 납부세액 상당액</Text>
      <PdfGrid
        head={["구분", "⑰ 산출세액", "⑱ 공제·감면세액", "⑲ 차감후세액(⑰−⑱)", "⑳ 법인세 납부세액 중 상당액"]}
        flex={[0.7, 1.2, 1.2, 1.3, 1.5]}
        rows={idx.map((i) => [yLabel(i), won(y(i)?.corpTaxComputed), won(y(i)?.corpTaxCredits), won(y(i)?.corpTaxNet), won(y(i)?.corpTaxEquivalent)])}
      />
      <PdfRow no="㉑" label="3년(추정) 정산 증여의제이익 [{(⑪ 또는 ⑮ × 수증자 지분율) − ⑳} ÷ ④ × 12] × 3" value={st ? "" : won(detail.preDividendValue)} />

      <Text style={s.sectionTitle}>라. 배당소득의 공제</Text>
      <PdfRow no="㉓" label="배당소득" value={won(form.dividendIncome)} />
      <PdfRow no="㉔" label="배당가능이익" value={won(form.distributableProfit)} />
      <PdfRow no="㉕" label="수증자의 주식보유비율" value={pct(form.doneeRatio)} />
      <PdfRow no="㉖" label="공제대상금액 [㉓×{㉑/(㉔×㉕)}]" value={won(st ? st.dividendDeduction : detail.dividendDeduction)} />
      <PdfRow no="㉗" label="차감 증여의제이익(㉑−㉖)" value={st ? "" : won(detail.preDividendValue - detail.dividendDeduction)} />

      <Text style={s.sectionTitle}>마. 실제정산 증여의제이익</Text>
      {st ? (
        <>
          <PdfRow no="㉘" label="개시사업연도부터 정산사업연도까지 수혜법인의 이익 합계액(⑪ 또는 ⑮의 합계)" value={won(st.profitTotal)} />
          <PdfRow no="㉙" label="수증자의 주식보유비율" value={pct(form.doneeRatio)} />
          <PdfRow no="㉚" label="같은 기간 법인세 납부세액 중 상당액(⑳의 합계)" value={won(st.corpTaxEquivalentTotal)} />
          <PdfRow no="㉛" label="정산증여의제이익 {(㉘×㉙)−㉚}" value={won(st.preDividendValue)} />
          <PdfRow no="㉜" label="실제 정산 증여의제이익(㉛−㉖)" value={won(st.settlementValue)} />
        </>
      ) : (
        <Text style={{ fontSize: 7.5 }}>㉘~㉜는 정산(2년경과연도) 신고에서만 적습니다 — 당초 신고에서는 비워 둡니다.</Text>
      )}
      {form.years.some((yy) => !yy.statement) && (
        <Text style={{ fontSize: 7, marginTop: 3 }}>
          ※ ⑥⑦·⑬⑭(세무조정 전 금액·세무조정 가감)는 세무조정 후 금액만 입력받아 비워 두었습니다 — 사업기회 입력에서 「손익 명세로 계산」을 고르면 채웁니다.
        </Text>
      )}
      <Text style={s.footer}>{boPdfBlankNote(identity)}</Text>
    </Page>
  );
}

/** 부표4 — 수혜법인의 부문별 영업이익 명세서(손익 명세를 입력한 사업연도마다 한 장) */
function Schedule4Pages({ detail, form, identity }: { detail: Detail; form: Form; identity?: BusinessOpportunityIdentity }) {
  const division = detail.profitMode === "division";
  return (
    <>
      {form.years.map((yy, i) => ({ yy, n: i + 1 })).filter(({ yy }) => yy.statement).map(({ yy, n }) => {
        const st = yy.statement!;
        const total = [st.totalSales, st.totalCostOfSales, st.totalSales - st.totalCostOfSales, st.totalSga, boStatementPreAdjust("sales_ratio", st)];
        const div = division
          ? [st.divisionSales, st.divisionCostOfSales, st.divisionSales - (st.divisionCostOfSales ?? 0), st.divisionSga, boStatementPreAdjust("division", st)]
          : [st.divisionSales, undefined, undefined, undefined, undefined];
        const labels = [
          ["1. 총 매출액", "1. 부문별 총매출액"],
          ["2. 총매출원가", "2. 부문별 매출원가"],
          ["3. 매출총이익", "3. 부문별 매출총이익"],
          ["4. 판매관리비", "4. 부문별 판매관리비"],
          ["5. 총영업이익", "5. 부문별 영업이익"],
        ];
        return (
          <Page key={n} size="A4" style={s.page}>
            <Text style={s.subtitle}>[별지 제10호의4서식 부표 4] {"<신설 2017. 3. 10.>"}</Text>
            <Text style={s.title}>{`수증자 및 과세가액 계산명세서(B-1) [${n}년차: ${yy.fiscalYearEndDate.slice(0, 4)}년]`}</Text>
            <Text style={{ fontSize: 8, textAlign: "center", marginBottom: 4 }}>(수혜법인의 부문별 영업이익 명세서)</Text>
            <PdfGrid
              head={["① 구분", "② 금액", "④ 부문별 구분", "⑤ 금액"]}
              flex={[1.2, 1.2, 1.4, 1.2]}
              rows={labels.map(([l, r], k) => [l, won(total[k]), r, won(div[k])])}
            />
            <Text style={{ fontSize: 7, marginTop: 4 }}>
              ※ 세부 항목(매출·매출원가·판매관리비의 1)~15))과 ③·⑥ 비율은 입력받지 않아 비워 두었습니다 — 법인세 신고 때 제출한 손익계산서로 적으세요.
              {!division ? " 매출액 비율로 안분하는 경우(부표3 나)는 부문 매출액만 적습니다." : ""}
            </Text>
            <Text style={s.footer}>{boPdfBlankNote(identity)}</Text>
          </Page>
        );
      })}
    </>
  );
}

/** 증여세 결과 PDF의 별지 제10호의4서식 — 본표 + (명부면 부표1·2) + 부표3 + (손익 명세면 부표4). 정산 건·이관 이력 없음이면 null */
export function BoBesshiGiftPdfPages({ detail, result, singleItem, identity }: { detail: Detail; result: GiftTaxResult; singleItem: boolean; identity?: BusinessOpportunityIdentity }) {
  const form = detail.form;
  if (!form || detail.settlement) return null;
  return (
    <>
      <MainPage form={form} props={boGiftSectionProps(detail, result, singleItem)} identity={identity} />
      {form.roster && <GiftBoRosterPdfPages detail={detail} form={form} roster={form.roster} identity={identity} />}
      <ScheduleBPage detail={detail} form={form} identity={identity} />
      <Schedule4Pages detail={detail} form={form} identity={identity} />
    </>
  );
}

/** 사업기회 결과 화면 정산 신고의 별지 제10호의4서식 — 본표(㉓~㉞ 세액 칸 포함) + (명부면 부표1·2) + 부표3(㉘~㉜) + (손익 명세면 부표4). 정산 건이 아니면 null */
export function BoBesshiSettlementPdfPages({ detail, identity }: { detail: Detail; identity?: BusinessOpportunityIdentity }) {
  const form = detail.form;
  const st = detail.settlement;
  if (!form || !st) return null;
  return (
    <>
      <MainPage form={form} props={boSettlementSectionProps(st)} identity={identity} />
      {form.roster && <GiftBoRosterPdfPages detail={detail} form={form} roster={form.roster} identity={identity} />}
      <ScheduleBPage detail={detail} form={form} identity={identity} />
      <Schedule4Pages detail={detail} form={form} identity={identity} />
    </>
  );
}

/** 정산 신고 별지 제10호의4서식 PDF 한 벌 — 사업기회 결과 화면의 「정산 신고서 PDF」 버튼이 만든다 */
export function BoBesshiSettlementPdfDocument({ detail, identity }: { detail: Detail; identity?: BusinessOpportunityIdentity }) {
  return (
    <Document title="별지 제10호의4서식 — 정산 신고(사업기회 증여의제)">
      <BoBesshiSettlementPdfPages detail={detail} identity={identity} />
    </Document>
  );
}

export const boSettlementPdfFilename = (detail: Detail): string =>
  `별지제10호의4_정산신고_${(detail.settlement?.settlementYearEnd ?? detail.form?.fiscalYearEndDate ?? "").slice(0, 10)}.pdf`;
