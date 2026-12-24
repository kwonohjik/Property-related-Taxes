/**
 * 비상장주식 평가서(별지 제4호 부표3) react-pdf Document — 5쪽 PDF 출력
 *
 * HTML 재현(`components/calc/inheritance/unlisted-stock-v2/BesshiForm4Buppyo3PrintView.tsx`)과
 * 동일한 표 구조·셀 번호·숫자를 PDF로 변환.
 *
 * 페이지 구성 (사례 6 기준 5쪽 — 제3쪽 미사용):
 *   제1쪽: 1.평가대상 + 2.순자산 단독 + 3.1주당 가액 ③~⑨
 *   제2쪽: 4.순자산가액 (자산 ①~⑧ + 부채 ⑨~⑲ + 다·라·마)
 *   제4쪽: 5.평가차액 (조건부 — evaluationDeltaRows 있을 때만)
 *   제5쪽: 6.영업권 (가~자 9행)
 *   제6쪽: 7.순손익액 (3년치)
 *
 * Plan: docs/00-pm/inheritance-unlisted-stock-besshi-pdf-export.plan.md
 * 법령: 상증법 §63 + 상증령 §54·§55·§56·§59 + 상증규 §17·§17의2·§17의3·§19
 */
import { netAssetOnlyReasonsOf } from "@/lib/tax-engine/property-valuation/net-asset-only-reasons";
import {
  Document,
  Page,
  View,
  Text,
} from "@react-pdf/renderer";
import { registerFonts } from "./fonts";
import { fmt } from "./besshi-pdf-format";
import { renderDelta } from "./besshi-pdf-format";
import { Page2NetAsset, Page4ValuationDelta } from "./UnlistedStockBesshiPdfNetAssetPages";
import { C, s } from "./besshi-pdf-styles";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { GOODWILL_EXCLUSION_LABELS } from "@/lib/tax-engine/data/goodwill-exclusion-labels";
import { reviveUnlistedV2Dates } from "@/lib/calc/unlisted-v2-restore-dates";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import {
  NET_ASSET_REASON_ROWS,
  BESSHI_P1_SECTION3,
  BESSHI_P5_SECTION6,
  BESSHI_P6_SECTION7,
  P6_ADD_ROWS,
  P6_SUB_ROWS,
  resolveCapitalDisplay,
} from "@/components/calc/inheritance/unlisted-stock-v2/besshi/besshi-form-constants";
import { resolveNonPremiumRow7Label } from "@/components/calc/inheritance/unlisted-stock-v2/besshi/besshi-form-constants";
import { resolveP5FiscalYearRows } from "@/components/calc/inheritance/unlisted-stock-v2/besshi/besshi-form-constants";
import { preIpoFinalPerShareNote } from "@/components/calc/inheritance/unlisted-stock-v2/besshi/besshi-form-constants";
import { buildTreasuryFormNotes } from "@/components/calc/inheritance/unlisted-stock-v2/besshi/besshi-treasury-notes";
import { resolveIssuedSharesDisplay } from "@/components/calc/inheritance/unlisted-stock-v2/besshi/besshi-treasury-notes";
import type {
  UnlistedStockValuationInput,
  UnlistedStockValuationResult,
  UnlistedGoodwillResult,
  FiscalYearBreakdown,
} from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import type { MergerNetIncomeResult } from "@/lib/tax-engine/types/merger-net-income.types";
import { resolvePremiumPercent } from "@/lib/calc/max-shareholder-premium-display";

registerFonts();

// 색상·스타일은 ./besshi-pdf-styles 로 추출 (800줄 정책 — Page5 정합 선행 분리)

// ─────────────────────────────────────────────────────────────────
// 유틸리티
// ─────────────────────────────────────────────────────────────────

// fmt·renderDelta는 ./besshi-pdf-format (제2·4쪽 파일 분리와 공유)

// ─────────────────────────────────────────────────────────────────
// 제1쪽 — 평가대상 + 1주당 가액
// ─────────────────────────────────────────────────────────────────

// 제1쪽 1번 6셀 메타 행 스타일 (인라인)
const m6Label = {
  width: 80, fontSize: 8, fontWeight: 700 as const, backgroundColor: C.gray100,
  padding: 4, borderWidth: 0.3, borderColor: C.black, borderStyle: "solid" as const,
};
const m6Value = {
  flex: 1, fontSize: 8, padding: 4,
  borderWidth: 0.3, borderColor: C.black, borderStyle: "solid" as const,
};
// 제1쪽 2번 6행 체크 표 스타일
const reasonCode = { ...s.cellNum, width: 28 };
const reasonCheck = {
  width: 36, padding: 3, fontSize: 8, textAlign: "center" as const,
};

function Page1Cover({ input, result, taxKind }: { input: UnlistedStockValuationInput; result?: UnlistedStockValuationResult; taxKind?: "inheritance" | "gift" }) {
  const evalDate = toOptionalDate(input.evaluationDate);
  const evalDateStr =
    evalDate instanceof Date && !isNaN(evalDate.getTime()) ? evalDate.toISOString().slice(0, 10) : "-";
  const pct = resolvePremiumPercent({ percent: result?.premiumPercent, rate: result?.premiumRate });
  const capitalDisplay = resolveCapitalDisplay(input.capital, input.faceValuePerShare, input.totalShares);

  return (
    <Page size="A4" style={s.page}>
      <Text style={s.title}>비상장주식 등 평가서</Text>
      <Text style={s.subtitle}>평가심의위원회 운영규정 별지 제4호 서식 부표3 (2025.07.10. 개정)</Text>

      {/* 1. 평가대상 비상장법인 — 3행 6셀 */}
      <Text style={s.sectionTitle}>1. 평가대상 비상장법인</Text>
      <View>
        <View style={{ flexDirection: "row" }}>
          <Text style={m6Label}>법인명</Text>
          <Text style={m6Value}>{input.corpName || "-"}</Text>
          <Text style={m6Label}>사업자등록번호</Text>
          <Text style={m6Value}>{input.businessRegistrationNumber || "-"}</Text>
          <Text style={m6Label}>대표자 성명</Text>
          <Text style={m6Value}>{input.representative || "-"}</Text>
        </View>
        <View style={{ flexDirection: "row" }}>
          <Text style={m6Label}>① 발행주식총수</Text>
          <Text style={m6Value}>{fmt(resolveIssuedSharesDisplay(input, result))}주</Text>
          <Text style={m6Label}>1주당 액면가</Text>
          <Text style={m6Value}>{fmt(input.faceValuePerShare)}</Text>
          <Text style={m6Label}>자본금</Text>
          <Text style={m6Value}>{capitalDisplay ? fmt(capitalDisplay) : "-"}</Text>
        </View>
        <View style={{ flexDirection: "row" }}>
          <Text style={m6Label}>평가기준일</Text>
          <Text style={m6Value}>{evalDateStr}</Text>
          <Text style={m6Label}>② 부동산과다보유법인</Text>
          <Text style={{ ...m6Value, flex: 3 }}>{input.isRealEstateHeavy ? "예 (가중치 반전)" : "아니오"}</Text>
        </View>
      </View>

      {/* 2. 순자산가치로만 평가하는 경우 [v] — 6행 상시 표시 */}
      <Text style={s.sectionTitle}>2. 순자산가치로만 평가하는 경우 [v] 표시 (상증령 §54④)</Text>
      <View style={{ borderTopWidth: 0.5, borderTopColor: C.black, borderTopStyle: "solid" }}>
        {NET_ASSET_REASON_ROWS.map((row) => (
          <View
            key={row.code}
            style={[s.tableRow, row.deleted ? { backgroundColor: C.gray50 } : {}]}
          >
            <Text style={reasonCode}>{row.code}</Text>
            <Text style={{ ...s.cellLabel, color: row.deleted ? "#9ca3af" : C.black }}>{row.label}</Text>
            <Text style={reasonCheck}>
              {row.deleted
                ? "—"
                : (row.reason && netAssetOnlyReasonsOf(input).includes(row.reason)) ||
                    (row.reason === "lt3y" && !!result?.section54_4_2ByBusinessStart) // U-10 사업개시일 기준 2호
                  ? "[v]"
                  : "[ ]"}
            </Text>
          </View>
        ))}
      </View>

      {result && (
        <>
          <Text style={s.sectionTitle}>3. 1주당 가액의 평가</Text>
          <View>
            <ResultRow cellNum="③" label={BESSHI_P1_SECTION3.netAssetTotal} value={result.netAssetTotal} />
            <ResultRow cellNum="④" label={BESSHI_P1_SECTION3.netAssetPerShare} value={result.netAssetPerShare} />
            <ResultRow cellNum="⑤" label={BESSHI_P1_SECTION3.netIncomeValue} value={result.netIncomePerShare} />
            {/* 공식 순서: ⑥ 헤더(많은 금액) → ㉮(가중평균) → ㉯(80%) */}
            <ResultRow cellNum="⑥" label={BESSHI_P1_SECTION3.finalPerShareHeader} value={result.finalPerShareValue} emphasized />
            <ResultRow
              cellNum="⑥㉮"
              label={
                input.isRealEstateHeavy
                  ? `${BESSHI_P1_SECTION3.weightedAvgNormal} ${BESSHI_P1_SECTION3.weightedAvgRealEstateNote}`
                  : BESSHI_P1_SECTION3.weightedAvgNormal
              }
              value={result.weightedAvgPerShare}
            />
            <ResultRow cellNum="⑥㉯" label={BESSHI_P1_SECTION3.netAssetFloor80(result.netAssetFloorRate)} value={result.netAssetFloor80} />
            {/* 공식 순서: ⑦ 헤더 → ㉮(⑥×할증율) → ㉯(⑥+㉮) */}
            {result.premiumRate > 0 ? (
              <>
                <ResultRow cellNum="⑦" label={BESSHI_P1_SECTION3.maxShareholderHeader} value={result.premiumPerShare} emphasized />
                <ResultRow
                  cellNum="⑦㉮"
                  label={BESSHI_P1_SECTION3.premiumSurcharge(String(pct))}
                  value={result.premiumPerShare - result.finalPerShareValue}
                />
                <ResultRow cellNum="⑦㉯" label={BESSHI_P1_SECTION3.premiumTotal} value={result.premiumPerShare} emphasized />
              </>
            ) : (
              <ResultRow cellNum="⑦" label={resolveNonPremiumRow7Label(result.premiumExclusionReason, result.premiumSmeExcludedBy)} value={result.perShareValueNonMaxShareholder} />
            )}
            <ResultRow cellNum="⑨" label={BESSHI_P1_SECTION3.reportingValue} value={result.finalPerShareForReporting} emphasized />
            <ResultRow cellNum="총" label={BESSHI_P1_SECTION3.total(fmt(input.ownedShares), taxKind)} value={result.totalValuation} emphasized />
          </View>
          {/* §63② 공모가 MAX 반영 안내 — 화면 besshi-pre-ipo-note와 같은 문구 (RO2612 B2-08) */}
          {preIpoFinalPerShareNote(result.preIpoListingResult) && (
            <Text style={{ fontSize: 7, marginTop: 2 }}>※ {preIpoFinalPerShareNote(result.preIpoListingResult)}</Text>
          )}
          {buildTreasuryFormNotes(input, result).map((note) => (
            <Text key={note} style={{ fontSize: 7, marginTop: 2 }}>※ {note}</Text>
          ))}
        </>
      )}
    </Page>
  );
}

function ResultRow({ cellNum, label, value, emphasized }: { cellNum: string; label: string; value: number; emphasized?: boolean }) {
  return (
    <View style={[s.tableRow, emphasized ? s.emphasized : {}]}>
      <Text style={s.cellNum}>{cellNum}</Text>
      <Text style={s.cellLabel}>{label}</Text>
      <Text style={s.cellAmount}>{fmt(value)}</Text>
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────
// 제5쪽 — 6. 영업권
// ─────────────────────────────────────────────────────────────────

function Page5Goodwill({
  goodwill,
  fyb,
  estimatedProfitApplied,
  estimatedProfitAverage,
  annualizationApplied,
  annualizedCompanyNetIncome,
  mergerResult,
}: {
  goodwill: UnlistedGoodwillResult;
  fyb: [FiscalYearBreakdown, FiscalYearBreakdown, FiscalYearBreakdown];
  estimatedProfitApplied?: boolean;
  estimatedProfitAverage?: number;
  annualizationApplied?: [boolean, boolean, boolean];
  annualizedCompanyNetIncome?: [number, number, number];
  mergerResult?: MergerNetIncomeResult;
}) {
  const P5 = BESSHI_P5_SECTION6;
  const fyRows = resolveP5FiscalYearRows(fyb, annualizationApplied, annualizedCompanyNetIncome, mergerResult);
  const naMinusMa = goodwill.weightedAvgHalf - goodwill.selfCapitalRate;
  const showZeroAnomalyFooter = naMinusMa > 0 && goodwill.goodwillFinal === 0 && !goodwill.excludedByLaw;

  return (
    <Page size="A4" style={s.page}>
      <View style={s.p2UnitRow}>
        <Text style={s.p2Unit}>{P5.unitNote}</Text>
        <Text style={s.p2Unit}>{P5.pageNote}</Text>
      </View>
      <Text style={s.sectionTitle}>{P5.header}</Text>

      <P5Row cellNum="가" labelLines={[P5.weightedAvgLabel]} amount={goodwill.weightedAvg3y} col3={P5.weightedAvgFormula} variant="head" />
      <P5Row cellNum="①" labelLines={[P5.fy1Label, `(${fyb[0].label})`, ...fyRows[0].extraLines]} amount={fyRows[0].amount} />
      <P5Row cellNum="②" labelLines={[P5.fy2Label, `(${fyb[1].label})`, ...fyRows[1].extraLines]} amount={fyRows[1].amount} />
      <P5Row cellNum="③" labelLines={[P5.fy3Label, `(${fyb[2].label})`, ...fyRows[2].extraLines]} amount={fyRows[2].amount} />
      <P5Row cellNum="나" labelLines={[P5.halfLabel]} amount={goodwill.weightedAvgHalf} />
      <P5Row cellNum="다" labelLines={[P5.selfCapitalLabel]} amount={goodwill.selfCapital} />
      {/* 라·바는 금액 아닌 파라미터 → col2 빈칸, 값은 col3 */}
      <P5Row cellNum="라" labelLines={[P5.rateLabel]} col3={P5.ratePct(goodwill.rate)} />
      <P5Row cellNum="마" labelLines={[P5.selfCapitalRateLabel]} amount={goodwill.selfCapitalRate} />
      <P5Row cellNum="바" labelLines={[P5.durationLabel]} col3={P5.durationLabel2(goodwill.durationYears)} />
      <P5Row cellNum="사" labelLines={[P5.goodwillCalcLabel, P5.goodwillCalcFormula, P5.goodwillCalcNote]} amount={goodwill.goodwillCalc} />
      <P5Row cellNum="아" labelLines={[P5.intangibleLabel]} amount={goodwill.intangibleDeduction} />
      <P5Row cellNum="자" labelLines={[P5.finalLabel]} amount={goodwill.goodwillFinal} col3={P5.finalCrossRef} variant="final" />

      {estimatedProfitApplied && goodwill.goodwillFinal > 0 && (
        <Text style={[s.p6TextLine, { color: "#5b21b6" }]}>
          ※ 가.(최근 3년 순손익액 가중평균)은 §59③ 준용 §56②에 따라 추정이익 평균가액
          {estimatedProfitAverage !== undefined ? ` ${fmt(estimatedProfitAverage)}` : ""} × 발행주식총수로 환산됨.
        </Text>
      )}
      {goodwill.excludedByLaw && (
        <Text style={s.badge}>※ {GOODWILL_EXCLUSION_LABELS[goodwill.excludedByLaw]}</Text>
      )}
      {showZeroAnomalyFooter && (
        <Text style={s.amberFooter}>
          ※ 나(가 × 50%) − 마(다 × 라) = {fmt(naMinusMa)} 양수이나 5년 PV 산식 적용 후 영업권 평가액이 0으로 산출됨.
        </Text>
      )}
    </Page>
  );
}

/** 제5쪽 행 — [번호][라벨(다단)][금액 col2][산식·참조·회색 col3]. 라·바는 amount 미지정(col2 빈칸) */
function P5Row({
  cellNum,
  labelLines,
  amount,
  col3,
  variant,
}: {
  cellNum: string;
  labelLines: string[];
  amount?: number;
  col3?: string;
  variant?: "head" | "final";
}) {
  const rowStyle = variant === "head" ? [s.tableRow, s.emphasized] : variant === "final" ? [s.tableRow, s.finalRow] : s.tableRow;
  return (
    <View style={rowStyle}>
      <Text style={s.cellNum}>{cellNum}</Text>
      <View style={s.p5LabelCell}>
        {labelLines.map((ln, i) => (
          <Text key={i} style={i === 0 ? s.p5LabelMain : s.p5LabelSub}>{ln}</Text>
        ))}
      </View>
      <Text style={s.p5Amt}>{amount === undefined ? "" : renderDelta(amount)}</Text>
      <Text style={col3 ? s.p5Col3 : s.p5Col3Gray}>{col3 ?? ""}</Text>
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────
// 제6쪽 — 7. 순손익액 (3년치)
// ─────────────────────────────────────────────────────────────────

function Page6NetIncomeBreakdown({ result }: { result: UnlistedStockValuationResult }) {
  const P6 = BESSHI_P6_SECTION7;
  const fyb = result.fiscalYearBreakdowns;
  const yrCells = (vals: number[], unit = "") =>
    vals.map((v, i) => (
      <Text key={i} style={s.p6FyCol}>
        {renderDelta(v)}
        {unit}
      </Text>
    ));
  const echo = (key: keyof FiscalYearBreakdown) =>
    fyb.map((fy) => (fy[key] as number | undefined) ?? 0);
  // U-31: §17의3② 연환산 echo — 화면 Page6NetIncomeBreakdown과 같은 조건·문구
  const appliedFlags = result.annualizationApplied;
  const annualizedValues = result.annualizedPerShareNetIncome;
  const hasAnnualization = appliedFlags?.some((a) => a) ?? false;
  // 합병 합산 1주당(상증통 63-56…12) — 아.의 입력값. 화면 Page6NetIncomeBreakdown과 같은 조건·문구
  const merger = result.mergerApplied ? result.mergerResult : undefined;

  return (
    <Page size="A4" style={s.page}>
      <View style={s.p2UnitRow}>
        <Text style={s.p2Unit}>{P6.unitNote}</Text>
        <Text style={s.p2Unit}>{P6.pageNote}</Text>
      </View>
      <Text style={s.sectionTitle}>{P6.header}</Text>

      {/* 사업연도 헤더 */}
      <View style={[s.tableRow, s.groupRow]}>
        <Text style={s.p6Spacer}> </Text>
        <Text style={s.p6Item}>{P6.fyHeaderLabel}</Text>
        {fyb.map((fy, i) => (
          <Text key={i} style={s.p6FyCol}>
            {fy.label} (×{i === 0 ? 3 : i === 1 ? 2 : 1})
          </Text>
        ))}
      </View>

      {/* ① 각 사업연도 소득금액 */}
      <View style={s.tableRow}>
        <Text style={s.p6Spacer}> </Text>
        <Text style={s.p6Item}>{P6.incomeLabel}</Text>
        {yrCells(fyb.map((fy) => fy.taxableIncome))}
      </View>

      {/* 소득에 가산할 금액 ②~⑦ (좌측 그룹 라벨) */}
      <View style={{ flexDirection: "row" }}>
        <View style={s.p6GroupLabel}>
          <Text>{P6.addGroupLabel}</Text>
        </View>
        <View style={{ flex: 1 }}>
          {P6_ADD_ROWS.map((r) => (
            <View key={r.num} style={s.tableRow}>
              <Text style={s.p6Item}>{`${r.num} ${r.label}`}</Text>
              {yrCells(echo(r.key))}
            </View>
          ))}
        </View>
      </View>
      {/* 가. 소계 */}
      <View style={[s.tableRow, s.emphasized]}>
        <Text style={s.p6Spacer}> </Text>
        <Text style={s.p6Item}>{P6.addSubtotalLabel}</Text>
        {yrCells(fyb.map((fy) => fy.taxableIncome + fy.addTotal))}
      </View>

      {/* 소득에서 차감할 금액 ⑧~㉒ (좌측 그룹 라벨) */}
      <View style={{ flexDirection: "row" }}>
        <View style={s.p6GroupLabel}>
          <Text>{P6.subGroupLabel}</Text>
        </View>
        <View style={{ flex: 1 }}>
          {P6_SUB_ROWS.map((r) => (
            <View key={r.num} style={s.tableRow}>
              <Text style={s.p6Item}>{`${r.num} ${r.label}`}</Text>
              {yrCells(echo(r.key))}
            </View>
          ))}
        </View>
      </View>
      {/* 나. 소계 */}
      <View style={[s.tableRow, s.emphasized]}>
        <Text style={s.p6Spacer}> </Text>
        <Text style={s.p6Item}>{P6.subSubtotalLabel}</Text>
        {yrCells(fyb.map((fy) => fy.subTotal))}
      </View>

      {/* 다·라·마·바·사 */}
      <View style={[s.tableRow, s.emphasized]}>
        <Text style={s.p6Spacer}> </Text>
        <Text style={s.p6Item}>{P6.netLabel}</Text>
        {yrCells(fyb.map((fy) => fy.adjustedNetIncome))}
      </View>
      <View style={s.tableRow}>
        <Text style={s.p6Spacer}> </Text>
        <Text style={s.p6Item}>{P6.capAdjLabel}</Text>
        {yrCells(fyb.map((fy) => fy.capitalIncreaseAdjustment))}
      </View>
      <View style={[s.tableRow, s.emphasized]}>
        <Text style={s.p6Spacer}> </Text>
        <Text style={s.p6Item}>{P6.finalLabel}</Text>
        {yrCells(fyb.map((fy) => fy.finalNetIncome))}
      </View>
      <View style={s.tableRow}>
        <Text style={s.p6Spacer}> </Text>
        <Text style={s.p6Item}>{P6.sharesLabel}</Text>
        {yrCells(fyb.map((fy) => fy.convertedShares), "주")}
      </View>
      <View style={s.tableRow}>
        <Text style={s.p6Spacer}> </Text>
        <Text style={s.p6Item}>{`${P6.perShareLabel} ${P6.perShareMarkers.join("")}`}</Text>
        {yrCells(fyb.map((fy) => fy.perShareNetIncome))}
      </View>
      {hasAnnualization && annualizedValues && appliedFlags && (
        <View style={s.tableRow}>
          <Text style={s.p6Spacer}> </Text>
          <Text style={s.p6Item}>{P6.annualizedLabel}</Text>
          {annualizedValues.map((val, i) => (
            <Text key={i} style={s.p6FyCol}>
              {appliedFlags[i] ? `${fmt(fyb[i]?.perShareNetIncome ?? 0)} → ${fmt(val)}` : P6.notAnnualizedLabel}
            </Text>
          ))}
        </View>
      )}
      {merger && (
        <View style={s.tableRow}>
          <Text style={s.p6Spacer}> </Text>
          <Text style={s.p6Item}>{P6.mergerLabel}</Text>
          {merger.breakdown.map((b, i) => (
            <Text key={i} style={s.p6FyCol}>
              {`${renderDelta(fyb[i]?.perShareNetIncome ?? 0)} → ${renderDelta(b.perShare)}\n${P6.mergerSubNote(b)}`}
            </Text>
          ))}
        </View>
      )}

      {/* 아·자·차 */}
      <Text style={s.p6TextLine}>
        <Text style={{ fontWeight: 700 }}>{P6.weightedAvgLabel}</Text> = {fmt(result.weightedNetIncomePerShare)}
      </Text>
      {hasAnnualization && <Text style={s.p6TextLine}>{P6.annualizedWeightedNote}</Text>}
      {merger && <Text style={s.p6TextLine}>{P6.mergerWeightedNote}</Text>}
      <Text style={s.p6TextLine}>
        <Text style={{ fontWeight: 700 }}>{P6.rateLabel}</Text> = {(result.capitalizationRate * 100).toFixed(0)}% (상증규 §17)
      </Text>
      <Text style={s.p6TextLine}>
        <Text style={{ fontWeight: 700 }}>{P6.finalPerShareLabel}</Text> = {fmt(result.netIncomePerShare)} (제1쪽 ⑤)
      </Text>
      {result.estimatedProfitResult?.applied && (
        <Text style={[s.p6TextLine, { color: "#6d28d9" }]}>
          ※ §56② 추정이익 갈음 적용 — 가중평균(아.) 대신 2 이상 신용평가기관 추정이익 평균가액{" "}
          {fmt(result.estimatedProfitResult.estimatedProfitAverage)} ÷ 환원율로 산출
        </Text>
      )}

      <Text style={s.footer}>
        ※ 본 양식은 평가심의위원회 운영규정 별지 제4호 서식 부표3을 기준으로 작성되었습니다.{"\n"}
        KoreanLaw MCP 검증: 상증법 §63·시행령 §54·§55·§56·§59 + 시행규칙 §17·§17의2·§17의3·§19
      </Text>
    </Page>
  );
}

// ─────────────────────────────────────────────────────────────────
// 진입점: UnlistedStockBesshiPdfDocument
// ─────────────────────────────────────────────────────────────────

export interface UnlistedStockBesshiPdfDocumentProps {
  input: UnlistedStockValuationInput;
  /** 제1쪽 총계 행 라벨(상속/증여재산가액) 분기. 미지정 시 상속 — 화면과 같은 계약. */
  taxKind?: "inheritance" | "gift";
}

/** 비상장주식 별지4 부표3 Page 배열 — 통합 결과 PDF에서 재사용 (법인 1건) */
export function UnlistedStockBesshiPages({ input: rawInput, taxKind }: UnlistedStockBesshiPdfDocumentProps) {
  // U-33: JSON 왕복 입력(ISO 문자열 날짜) 방어 — 화면 별지와 같은 단일 소스 헬퍼로 읽을 때만 복원(저장값 불변)
  const input = reviveUnlistedV2Dates(rawInput);
  let result: UnlistedStockValuationResult | undefined;
  try {
    if (input.totalShares > 0 && input.ownedShares > 0) {
      result = evaluateUnlistedStockV2(input);
    }
  } catch {
    result = undefined;
  }

  return (
    <>
      <Page1Cover input={input} result={result} taxKind={taxKind} />
      {result && (
        <Page2NetAsset
          raw={input.netAssetValueRaw}
          netAssetTotal={result.netAssetTotal}
          goodwillFinal={result.goodwillCalculation.goodwillFinal}
          crossHolding={result.crossHoldingReflection?.appliedHoldings}
          evaluationDate={input.evaluationDate}
        />
      )}
      {/* 제4쪽 평가차액 — raw만 필요 → 항상 표시 (화면 BesshiForm4Buppyo3PrintView와 동일 ungated) */}
      <Page4ValuationDelta
        raw={input.netAssetValueRaw}
        crossHolding={result?.crossHoldingReflection?.appliedHoldings}
        evaluationDate={input.evaluationDate}
      />
      {result && (
        <Page5Goodwill
          goodwill={result.goodwillCalculation}
          fyb={result.fiscalYearBreakdowns}
          estimatedProfitApplied={result.estimatedProfitResult?.applied}
          estimatedProfitAverage={result.estimatedProfitResult?.estimatedProfitAverage}
          annualizationApplied={result.annualizationApplied}
          annualizedCompanyNetIncome={result.annualizedCompanyNetIncome}
          mergerResult={result.mergerResult}
        />
      )}
      {result && <Page6NetIncomeBreakdown result={result} />}
    </>
  );
}

export function UnlistedStockBesshiPdfDocument({ input, taxKind }: UnlistedStockBesshiPdfDocumentProps) {
  return (
    <Document>
      <UnlistedStockBesshiPages input={input} taxKind={taxKind} />
    </Document>
  );
}

// ─────────────────────────────────────────────────────────────────
// 파일명 generator — `비상장주식평가서_{corpName}_{YYYY-MM-DD}.pdf`
// ─────────────────────────────────────────────────────────────────

export function generateBesshiPdfFilename(input: UnlistedStockValuationInput): string {
  const corp = (input.corpName || "법인미입력").replace(/[/\\:*?"<>|]/g, "_");
  const evalDate = toOptionalDate(input.evaluationDate);
  const date = evalDate ? evalDate.toISOString().slice(0, 10) : "날짜미상";
  return `비상장주식평가서_${corp}_${date}.pdf`;
}
