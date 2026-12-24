/**
 * 비상장주식 평가서(별지 제4호 부표3) PDF — 제2쪽 4.순자산가액 · 제4쪽 5.평가차액.
 * `UnlistedStockBesshiPdfDocument.tsx`(800줄 정책)에서 쪽 단위로 분리 — 화면 `Page2NetAssetTable`·`Page4ValuationDeltaTable`과 짝.
 */
import { Page, View, Text } from "@react-pdf/renderer";
import { C, s } from "./besshi-pdf-styles";
import { fmt } from "./besshi-pdf-format";
import { renderDelta } from "./besshi-pdf-format";
import {
  BESSHI_P2_SECTION4,
  BESSHI_P2_ASSET_ROWS,
  BESSHI_P2_LIABILITY_ROWS,
  BESSHI_P2_RESERVE_ROWS,
  BESSHI_P2_ADJUSTMENT_ROWS,
  besshiAdjustmentGroups,
  besshiNetAssetRowRef,
  BESSHI_P4_SECTION5,
  sumNetAssetRows,
} from "@/components/calc/inheritance/unlisted-stock-v2/besshi/besshi-form-constants";
import {
  resolveBesshiEvaluationDelta,
} from "@/lib/tax-engine/property-valuation/evaluation-delta";
import { withResolvedNetAssetRows } from "@/lib/tax-engine/property-valuation/net-asset-adjustment-rows";
import type { CrossHoldingDeltaSource } from "@/lib/tax-engine/property-valuation/evaluation-delta";
import {
  resolveCorpTaxReserved,
  type CorpTaxReservedResolution,
} from "@/lib/tax-engine/property-valuation/corp-tax-reserved";
import { bookFloorAppliedNote } from "@/lib/calc/book-floor-display";
import type { UnlistedNetAssetCalculation } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

// ─────────────────────────────────────────────────────────────────
// 제2쪽 — 4. 순자산가액
// ─────────────────────────────────────────────────────────────────

export function Page2NetAsset({
  raw,
  netAssetTotal,
  goodwillFinal,
  crossHolding,
  evaluationDate,
}: {
  raw: UnlistedNetAssetCalculation;
  netAssetTotal: number;
  goodwillFinal: number;
  crossHolding?: readonly CrossHoldingDeltaSource[];
  /** 평가기준일 — 부채 현가 방식 행(상증령 §58②) 도출 */
  evaluationDate?: Date | string;
}) {
  // ② 평가차액: 행 단위 입력 시 resolveEvaluationDelta 보정값으로 치환 (raw 직접 사용 시 행 모드 stale)
  //   + 10% 초과 보유주식 주입액(엔진 STEP 6과 같은 ②, U-13) — 화면 Page2NetAssetTable과 같다.
  //   + ③ 유보금액 행 단위 입력이면 「포함」 행 합(PR-0c) — 화면 Page2NetAssetTable과 같다.
  const eff = withResolvedNetAssetRows(raw, crossHolding, evaluationDate);
  const reserve = resolveCorpTaxReserved(raw);
  // 화면·엔진(`net-asset-calc`)과 동일 부호 — ⑮(otherProvision)은 가산 (§17의2 3호 가)
  const assetSubtotal = sumNetAssetRows(BESSHI_P2_ASSET_ROWS, eff);
  const liabilitySubtotal = sumNetAssetRows(BESSHI_P2_LIABILITY_ROWS, eff);
  // 「다」는 사실값 — §55① 전단 0원 하한은 영업권 합산 뒤 「마」에 건다(§55③ · Q-1). 화면 Page2NetAssetTable과 같다.
  const preGoodwill = assetSubtotal - liabilitySubtotal;
  const zeroFloored = preGoodwill + goodwillFinal < 0;

  return (
    <Page size="A4" style={s.page}>
      <View style={s.p2UnitRow}>
        <Text style={s.p2Unit}>{BESSHI_P2_SECTION4.unitNote}</Text>
        <Text style={s.p2Unit}>{BESSHI_P2_SECTION4.pageNote}</Text>
      </View>
      <Text style={s.sectionTitle}>{BESSHI_P2_SECTION4.header}</Text>

      {/* 가. 자산총액 */}
      <View style={[s.tableRow, s.groupRow]}>
        <Text style={{ ...s.cellLabel, flex: 0, width: "100%", padding: 3 }}>{BESSHI_P2_SECTION4.assetGroup}</Text>
      </View>
      {BESSHI_P2_ASSET_ROWS.map((r) => (
        <P2Row
          key={r.cellNum}
          cellNum={r.cellNum}
          label={r.label}
          amount={eff[r.field]}
          refText={besshiNetAssetRowRef(r, raw)}
        />
      ))}
      <P2Row cellNum="⑧" label={BESSHI_P2_SECTION4.assetSubtotalFormula} amount={assetSubtotal} variant="emphasized" />

      {/* 나. 부채총액 */}
      <View style={[s.tableRow, s.groupRow]}>
        <Text style={{ ...s.cellLabel, flex: 0, width: "100%", padding: 3 }}>{BESSHI_P2_SECTION4.liabilityGroup}</Text>
      </View>
      {BESSHI_P2_LIABILITY_ROWS.map((r) => {
        const amount = eff[r.field] ?? 0;
        // 보험준비금(cellNum="*")은 값이 0이면 PDF 행 생략 (비보험사 불필요 행 방지)
        if (r.cellNum === "*" && amount === 0) return null;
        return (
          <P2Row key={`${r.cellNum}-${r.field}`} cellNum={r.cellNum} label={r.label} amount={amount} refText={besshiNetAssetRowRef(r, raw)} />
        );
      })}
      <P2Row cellNum="⑲" label={BESSHI_P2_SECTION4.liabilitySubtotalFormula(eff)} amount={liabilitySubtotal} variant="emphasized" />

      {/* 다·라·마 */}
      <P2Row cellNum="다" label={BESSHI_P2_SECTION4.preGoodwillLabel} amount={preGoodwill} variant="top" />
      <P2Row cellNum="라" label={BESSHI_P2_SECTION4.goodwillLabel} amount={goodwillFinal} refText={BESSHI_P2_SECTION4.goodwillRef} />
      <P2Row cellNum="마" label={BESSHI_P2_SECTION4.netAssetLabel} amount={netAssetTotal} refText={zeroFloored ? BESSHI_P2_SECTION4.netAssetZeroFloorRef : undefined} variant="final" />
      {reserve.source === "rows" && <ReserveRowsPdf reserve={reserve} />}
      <AdjustmentRowsPdf raw={raw} />
    </Page>
  );
}

/** 제2쪽 순자산가액 행 — [번호][라벨][값 1열][회색 참조열] 공식 2단 레이아웃 */
function P2Row({
  cellNum,
  label,
  amount,
  refText,
  variant,
}: {
  cellNum: string;
  label: string;
  amount?: number;
  refText?: string;
  variant?: "emphasized" | "final" | "top";
}) {
  const rowStyle =
    variant === "emphasized"
      ? [s.tableRow, s.emphasized]
      : variant === "final"
        ? [s.tableRow, s.finalRow]
        : variant === "top"
          ? [s.tableRow, s.p2TopBorder]
          : s.tableRow;
  return (
    <View style={rowStyle}>
      <Text style={s.cellNum}>{cellNum}</Text>
      <Text style={s.cellLabel}>{label}</Text>
      <Text style={s.p2Value}>{amount === undefined ? "" : fmt(amount)}</Text>
      <Text style={s.p2Ref}>{refText ?? ""}</Text>
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────
// 제4쪽 — 5. 평가차액 (항상 표시 · 공식 좌우 2블록)
// ─────────────────────────────────────────────────────────────────

type P4RowCells = [string, string, string, string];

/** 제4쪽 한 행 — 자산 4열 + 부채 4열 (5번째 셀에 블록 구분선) */
function P4Row({ left, right, variant }: { left: P4RowCells; right: P4RowCells; variant?: "head" | "total" }) {
  const rowStyle =
    variant === "head" ? [s.tableRow, s.groupRow] : variant === "total" ? [s.tableRow, s.emphasized] : s.tableRow;
  return (
    <View style={rowStyle}>
      <Text style={s.p4Name}>{left[0]}</Text>
      <Text style={s.p4Amt}>{left[1]}</Text>
      <Text style={s.p4Amt}>{left[2]}</Text>
      <Text style={s.p4Amt}>{left[3]}</Text>
      <Text style={s.p4NameDiv}>{right[0]}</Text>
      <Text style={s.p4Amt}>{right[1]}</Text>
      <Text style={s.p4Amt}>{right[2]}</Text>
      <Text style={s.p4Amt}>{right[3]}</Text>
    </View>
  );
}

export function Page4ValuationDelta({
  raw,
  crossHolding,
  evaluationDate,
}: {
  raw: UnlistedNetAssetCalculation;
  crossHolding?: readonly CrossHoldingDeltaSource[];
  evaluationDate?: Date | string;
}) {
  // ★ 「①·②·가」는 엔진 resolveEvaluationDelta 단일 도출 (raw.assetValuationDelta 직접 사용 금지 — 행 모드 stale)
  const resolved = resolveBesshiEvaluationDelta(raw, crossHolding, evaluationDate);
  const assetRows = resolved.assetRows;
  const liabilityRows = resolved.liabilityRows;
  const isTotalMode = resolved.source === "total";
  const floorNote = bookFloorAppliedNote(assetRows);

  const assetEvalSum = assetRows.reduce((sum, r) => sum + r.evaluationAmount, 0);
  const assetBookSum = assetRows.reduce((sum, r) => sum + r.bookAmount, 0);
  const liabEvalSum = liabilityRows.reduce((sum, r) => sum + r.evaluationAmount, 0);
  const liabBookSum = liabilityRows.reduce((sum, r) => sum + r.bookAmount, 0);

  const bodyCount = Math.max(assetRows.length, liabilityRows.length);
  const renderCount = bodyCount > 0 ? bodyCount : BESSHI_P4_SECTION5.emptyTemplateRows;
  const C5 = BESSHI_P4_SECTION5;

  return (
    <Page size="A4" style={s.page}>
      <View style={s.p2UnitRow}>
        <Text style={s.p2Unit}>{C5.unitNote}</Text>
        <Text style={s.p2Unit}>{C5.pageNote}</Text>
      </View>
      <Text style={s.sectionTitle}>{C5.header}</Text>

      {/* 헤더 바 — 가.평가차액 계산 | 제2쪽 cross-ref */}
      <View style={s.p4HeaderBar}>
        <Text style={s.p4HeaderL}>{C5.calcTitle}</Text>
        <Text style={s.p4HeaderR}>{C5.crossRef}</Text>
      </View>

      {/* 블록 헤더 자산금액 | 부채금액 */}
      <View style={s.tableRow}>
        <Text style={s.p4BlockTitle}>{C5.assetBlock}</Text>
        <Text style={[s.p4BlockTitle, { borderLeftWidth: 1.5, borderLeftColor: C.black, borderLeftStyle: "solid" }]}>
          {C5.liabilityBlock}
        </Text>
      </View>

      {/* 컬럼 헤더 ×2 */}
      <P4Row variant="head" left={[...C5.columns]} right={[...C5.columns]} />

      {/* ① 합계 / ② 합계 (맨 위) */}
      <P4Row
        variant="total"
        left={[C5.assetTotalLabel, fmt(assetEvalSum), fmt(assetBookSum), renderDelta(resolved.assetDelta)]}
        right={[C5.liabilityTotalLabel, fmt(liabEvalSum), fmt(liabBookSum), renderDelta(resolved.liabilityDelta)]}
      />

      {/* 데이터 행 (좌우 병치, 짧은 쪽 빈칸 / 데이터 없으면 빈 양식 N행) */}
      {Array.from({ length: renderCount }).map((_, i) => {
        const a = assetRows[i];
        const l = liabilityRows[i];
        return (
          <P4Row
            key={i}
            left={a ? [a.accountName, fmt(a.evaluationAmount), fmt(a.bookAmount), renderDelta(a.delta)] : ["", "", "", ""]}
            right={l ? [l.accountName, fmt(l.evaluationAmount), fmt(l.bookAmount), renderDelta(l.delta)] : ["", "", "", ""]}
          />
        );
      })}

      {/* 가. 평가차액 (① − ②) */}
      <View style={[s.tableRow, s.finalRow]}>
        <Text style={{ ...s.cellLabel, flex: 1 }}>{C5.deltaLabel}</Text>
        <Text style={{ ...s.cellAmount, width: 120 }}>{renderDelta(resolved.evaluationDelta)}</Text>
      </View>
      {floorNote && <Text style={s.amberFooter}>{floorNote}</Text>}
      {/* 사용자 총액분만 본다 — 주입된 보유주식 행은 명세가 있다(화면 Page4ValuationDeltaTable과 같은 조건, U-13 후속) */}
      {isTotalMode && raw.assetValuationDelta !== 0 && (
        <Text style={s.amberFooter}>{C5.totalModeNote}</Text>
      )}

      {/* 작성방법 */}
      <Text style={s.p4GuideTitle}>{C5.guideTitle}</Text>
      <Text style={s.p4GuideBody}>{C5.guideBody}</Text>
      {C5.guideItems.map((item, i) => (
        <Text key={i} style={s.p4GuideItem}>{`${i + 1}. ${item}`}</Text>
      ))}
    </Page>
  );
}

/** ③ 유보금액 행 명세 (별지 서식 외 부속 — PR-0c). 화면 `ReserveRowsSpecTable`과 같은 열·문구 */
function ReserveRowsPdf({ reserve }: { reserve: CorpTaxReservedResolution }) {
  const R = BESSHI_P2_RESERVE_ROWS;
  const row = (cells: [string, string, string, string], key: string | number, variant?: "head" | "total" | "final") => (
    <View
      key={key}
      style={
        variant === "head"
          ? [s.tableRow, s.groupRow]
          : variant === "total"
            ? [s.tableRow, s.emphasized]
            : variant === "final"
              ? [s.tableRow, s.finalRow]
              : s.tableRow
      }
      wrap={false}
    >
      <Text style={s.cellLabel}>{cells[0]}</Text>
      <Text style={{ ...s.cellAmount, width: 90 }}>{cells[1]}</Text>
      <Text style={{ ...s.cellLabel, flex: 0, width: 120 }}>{cells[2]}</Text>
      <Text style={{ ...s.cellAmount, width: 90 }}>{cells[3]}</Text>
    </View>
  );
  return (
    // 표 전체에 wrap={false}를 걸면 행이 많을 때 한 쪽에 눌려 글자가 겹친다 — 행 단위로만 묶는다
    <View style={{ marginTop: 10 }}>
      <Text style={s.p4GuideTitle} minPresenceAhead={40}>{R.title}</Text>
      {row([...R.columns], "head", "head")}
      {reserve.rows.map((r, i) =>
        row(
          [
            r.accountName,
            renderDelta(r.endingBalance),
            r.treatment ? R.treatmentLabels[r.treatment] : R.untreatedLabel,
            r.counted ? renderDelta(r.endingBalance) : "",
          ],
          i,
        ),
      )}
      {row([R.totalLabel, renderDelta(reserve.rowsTotal), "", ""], "total", "total")}
      {row([R.excludedLabel, renderDelta(reserve.excludedTotal), "", ""], "excluded")}
      {row([R.amountLabel, "", "", renderDelta(reserve.amount)], "amount", "final")}
    </View>
  );
}

/** ⑤~⑰ 행 명세 (별지 서식 외 부속). 화면 `AdjustmentRowsSpecTable`과 같은 열·문구. 행이 많으면 쪽을 넘긴다 */
function AdjustmentRowsPdf({ raw }: { raw: UnlistedNetAssetCalculation }) {
  const groups = besshiAdjustmentGroups(raw);
  if (groups.length === 0) return null;
  const R = BESSHI_P2_ADJUSTMENT_ROWS;
  const row = (cells: readonly string[], key: string, variant?: "head" | "total") => (
    <View
      key={key}
      style={variant === "head" ? [s.tableRow, s.groupRow] : variant === "total" ? [s.tableRow, s.emphasized] : s.tableRow}
      wrap={false}
    >
      <Text style={{ ...s.cellLabel, flex: 0, width: 24 }}>{cells[0]}</Text>
      <Text style={s.cellLabel}>{cells[1]}</Text>
      <Text style={{ ...s.cellAmount, width: 90 }}>{cells[2]}</Text>
      <Text style={{ ...s.cellAmount, width: 90 }}>{cells[3]}</Text>
      <Text style={{ ...s.cellAmount, width: 90 }}>{cells[4]}</Text>
    </View>
  );
  return (
    <View style={{ marginTop: 10 }}>
      <Text style={s.p4GuideTitle} minPresenceAhead={40}>{R.title}</Text>
      {row(R.columns, "head", "head")}
      {groups.flatMap((g) => [
        ...g.rows.map((r) =>
          row([g.cellNum, r.accountName, fmt(r.amount), r.excludedAmount ? fmt(r.excludedAmount) : "", fmt(r.counted)], r.rowId),
        ),
        row([g.cellNum, `${g.name} ${R.totalLabel}`, "", "", fmt(g.total)], `${g.cell}-total`, "total"),
      ])}
    </View>
  );
}
