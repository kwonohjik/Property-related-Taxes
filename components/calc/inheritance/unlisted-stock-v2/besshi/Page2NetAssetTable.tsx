"use client";

/**
 * Page2NetAssetTable — 별지 부표3 제2쪽 4.순자산가액 (공식 2025.07.10 양식)
 *
 * 공식 레이아웃: [번호+라벨][값 1열][회색 참조열]
 *   가. 자산총액 ①~⑧ (⑥⑦ 차감)        ⑧ = ①+②+③+④+⑤−⑥−⑦
 *   나. 부채총액 ⑨~⑲ (⑮ 가산, ⑯⑰⑱ 차감)  ⑲ = ⑨+⑩+⑪+⑫+⑬+⑭+⑮−⑯−⑰−⑱
 *   다. 영업권포함전 순자산가액 (⑧ − ⑲)
 *   라. 영업권 (회색 참조 → 제5쪽 6. 영업권 「자」)
 *   마. 순자산가액 (다 + 라)
 *
 * 라벨·참조·부호는 `besshi-form-constants.ts`에 단일 출처화 (PDF `Page2NetAsset`와 공유).
 *
 * 법령: 상증령 §55① + §17의2 (⑮ = §17의2 3호 가 → 가산)
 * PDF: ~/Downloads/비상장주식 평가 사례.pdf page=8 좌측 (사례 6)
 */

import { Fragment } from "react";
import type { UnlistedNetAssetCalculation } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import { withResolvedNetAssetRows } from "@/lib/tax-engine/property-valuation/net-asset-adjustment-rows";
import type { CrossHoldingDeltaSource } from "@/lib/tax-engine/property-valuation/evaluation-delta";
import {
  resolveCorpTaxReserved,
  type CorpTaxReservedResolution,
} from "@/lib/tax-engine/property-valuation/corp-tax-reserved";
import { fmt, SectionTitle } from "./BesshiSharedAtoms";
import { renderDelta } from "./BesshiSharedAtoms";
import {
  BESSHI_P2_SECTION4,
  BESSHI_P2_ASSET_ROWS,
  BESSHI_P2_LIABILITY_ROWS,
  BESSHI_P2_RESERVE_ROWS,
  BESSHI_P2_ADJUSTMENT_ROWS,
  besshiAdjustmentGroups,
  besshiNetAssetRowRef,
  sumNetAssetRows,
} from "./besshi-form-constants";

export interface Page2NetAssetTableProps {
  raw: UnlistedNetAssetCalculation;
  netAssetTotal: number; // 마. (= 다 + 라)
  goodwillFinal: number; // 라. 영업권 평가액
  /** 엔진이 ②에 주입한 10% 초과 보유주식 평가차액 내역(result.crossHoldingReflection.appliedHoldings) — U-13 */
  crossHolding?: readonly CrossHoldingDeltaSource[];
  /** 평가기준일 — 부채 현가 방식 행(상증령 §58②) 도출 */
  evaluationDate?: Date | string;
}

export function Page2NetAssetTable({
  raw,
  netAssetTotal,
  goodwillFinal,
  crossHolding,
  evaluationDate,
}: Page2NetAssetTableProps) {
  // ② 평가차액: 행 단위 입력 시 resolveEvaluationDelta 보정값으로 치환 (raw.assetValuationDelta 직접 사용 시 행 모드 stale)
  //   + 10% 초과 보유주식 주입액(엔진 STEP 6과 같은 ②) — 빠지면 다+라≠마(U-13)
  //   + ③ 유보금액 행 단위 입력이면 「포함」 행 합(PR-0c — 엔진 net-asset-calc와 같은 함수)
  //   + ⑤~⑰ 칸별 행 단위 입력이면 행 합
  const eff = withResolvedNetAssetRows(raw, crossHolding, evaluationDate);
  const reserve = resolveCorpTaxReserved(raw);
  // 화면·PDF·엔진(`net-asset-calc`) 동일 부호 — ⑮은 가산
  const assetSubtotal = sumNetAssetRows(BESSHI_P2_ASSET_ROWS, eff);
  const liabilitySubtotal = sumNetAssetRows(BESSHI_P2_LIABILITY_ROWS, eff);
  // 「다」는 사실값(⑧ − ⑲, 음수 가능) — 엔진 `calcNetAssetTotal`·PDF와 같다.
  // §55① 전단 0원 하한은 §55③에 따라 영업권을 합산한 뒤 「마」에 건다(Q-1 2026-11-28 · IG-062 대체).
  // 하한이 걸리면 «마 = 다 + 라»가 깨지므로 「마」 참조열에 그 사유를 적는다.
  const preGoodwill = assetSubtotal - liabilitySubtotal;
  const zeroFloored = preGoodwill + goodwillFinal < 0;

  return (
    <section aria-label="제2쪽 4. 순자산가액">
      <div className="flex items-center justify-between text-micro text-gray-600">
        <span>{BESSHI_P2_SECTION4.unitNote}</span>
        <span>{BESSHI_P2_SECTION4.pageNote}</span>
      </div>
      <SectionTitle>{BESSHI_P2_SECTION4.header}</SectionTitle>
      <table className="w-full border-collapse border border-black mb-3 text-micro">
        <tbody>
          {/* 가. 자산총액 */}
          <tr className="bg-gray-50 font-bold print:bg-gray-50">
            <td colSpan={4} className="border border-black p-1">
              {BESSHI_P2_SECTION4.assetGroup}
            </td>
          </tr>
          {BESSHI_P2_ASSET_ROWS.map((row) => (
            <NetAssetTr
              key={row.cellNum}
              cellNum={row.cellNum}
              label={row.label}
              amount={eff[row.field] ?? 0}
              refText={besshiNetAssetRowRef(row, raw)}
              testid={row.cellNum}
            />
          ))}
          <NetAssetTr cellNum="⑧" label={BESSHI_P2_SECTION4.assetSubtotalFormula} amount={assetSubtotal} testid="⑧" emphasis />

          {/* 나. 부채총액 */}
          <tr className="bg-gray-50 font-bold print:bg-gray-50">
            <td colSpan={4} className="border border-black p-1">
              {BESSHI_P2_SECTION4.liabilityGroup}
            </td>
          </tr>
          {BESSHI_P2_LIABILITY_ROWS.map((row) => {
            const amount = eff[row.field] ?? 0;
            // 보험준비금(cellNum="*")은 값이 0이면 별지 표시 생략 (비보험사 불필요 행 방지)
            if (row.cellNum === "*" && amount === 0) return null;
            // testid: 기존 행은 cellNum(앵커 보존), 보험준비금 행은 field(중복 방지)
            const testid = row.cellNum === "*" ? row.field : row.cellNum;
            return (
              <NetAssetTr
                key={`${row.cellNum}-${row.field}`}
                cellNum={row.cellNum}
                label={row.label}
                amount={amount}
                refText={besshiNetAssetRowRef(row, raw)}
                testid={testid}
              />
            );
          })}
          <NetAssetTr cellNum="⑲" label={BESSHI_P2_SECTION4.liabilitySubtotalFormula(eff)} amount={liabilitySubtotal} testid="⑲" emphasis />

          {/* 다·라·마 */}
          <NetAssetTr cellNum="다" label={BESSHI_P2_SECTION4.preGoodwillLabel} amount={preGoodwill} testid="다" topBorder />
          <NetAssetTr cellNum="라" label={BESSHI_P2_SECTION4.goodwillLabel} amount={goodwillFinal} refText={BESSHI_P2_SECTION4.goodwillRef} testid="라" />
          <NetAssetTr cellNum="마" label={BESSHI_P2_SECTION4.netAssetLabel} amount={netAssetTotal} refText={zeroFloored ? BESSHI_P2_SECTION4.netAssetZeroFloorRef : undefined} testid="마" final />
        </tbody>
      </table>
      {reserve.source === "rows" && <ReserveRowsSpecTable reserve={reserve} />}
      <AdjustmentRowsSpecTable raw={raw} />
    </section>
  );
}

/** ③ 유보금액 행 명세 (별지 서식 외 부속 — PR-0c). PDF `ReserveRowsPdf`와 같은 열·문구 */
function ReserveRowsSpecTable({ reserve }: { reserve: CorpTaxReservedResolution }) {
  const R = BESSHI_P2_RESERVE_ROWS;
  const amt = "border border-black p-1 text-right font-mono tabular-nums whitespace-nowrap w-32";
  return (
    <div className="mb-3 print:break-inside-avoid" data-testid="p2-reserve-rows">
      <p className="text-micro font-bold mb-1">{R.title}</p>
      <table className="w-full border-collapse border border-black text-micro">
        <thead>
          <tr className="bg-gray-50 font-bold print:bg-gray-50">
            {R.columns.map((c) => (
              <th key={c} className="border border-black p-1">{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {reserve.rows.map((r) => (
            <tr key={r.rowId} data-testid={`p2-reserve-row-${r.rowId}`}>
              <td className="border border-black p-1">{r.accountName}</td>
              <td className={amt}>{renderDelta(r.endingBalance)}</td>
              <td className="border border-black p-1 w-40">{r.treatment ? R.treatmentLabels[r.treatment] : R.untreatedLabel}</td>
              <td className={amt}>{r.counted ? renderDelta(r.endingBalance) : ""}</td>
            </tr>
          ))}
          <tr className="bg-yellow-50 font-bold print:bg-yellow-50 dark:bg-yellow-950/40">
            <td className="border border-black p-1">{R.totalLabel}</td>
            <td className={amt} data-testid="p2-reserve-total">{renderDelta(reserve.rowsTotal)}</td>
            <td className="border border-black p-1" />
            <td className="border border-black p-1" />
          </tr>
          <tr>
            <td className="border border-black p-1">{R.excludedLabel}</td>
            <td className={amt} data-testid="p2-reserve-excluded">{renderDelta(reserve.excludedTotal)}</td>
            <td className="border border-black p-1" />
            <td className="border border-black p-1" />
          </tr>
          <tr className="bg-emerald-50 font-bold print:bg-emerald-50 dark:bg-emerald-950/40">
            <td className="border border-black p-1">{R.amountLabel}</td>
            <td className="border border-black p-1" />
            <td className="border border-black p-1" />
            <td className={amt} data-testid="p2-reserve-amount">{renderDelta(reserve.amount)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/** ⑤~⑰ 행 명세 (별지 서식 외 부속). PDF `AdjustmentRowsPdf`와 같은 열·문구 */
function AdjustmentRowsSpecTable({ raw }: { raw: UnlistedNetAssetCalculation }) {
  const groups = besshiAdjustmentGroups(raw);
  if (groups.length === 0) return null;
  const R = BESSHI_P2_ADJUSTMENT_ROWS;
  const amt = "border border-black p-1 text-right font-mono tabular-nums whitespace-nowrap w-32";
  return (
    <div className="mb-3" data-testid="p2-adjustment-rows">
      <p className="text-micro font-bold mb-1">{R.title}</p>
      <table className="w-full border-collapse border border-black text-micro">
        <thead>
          <tr className="bg-gray-50 font-bold print:bg-gray-50">
            {R.columns.map((c) => (
              <th key={c} className="border border-black p-1">{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => (
            <Fragment key={g.cell}>
              {g.rows.map((r) => (
                <tr key={r.rowId} className="print:break-inside-avoid">
                  <td className="border border-black p-1 text-center font-mono w-10">{g.cellNum}</td>
                  <td className="border border-black p-1">{r.accountName}</td>
                  <td className={amt}>{fmt(r.amount)}</td>
                  <td className={amt}>{r.excludedAmount ? fmt(r.excludedAmount) : ""}</td>
                  <td className={amt}>{fmt(r.counted)}</td>
                </tr>
              ))}
              <tr className="bg-yellow-50 font-bold print:bg-yellow-50 dark:bg-yellow-950/40 print:break-inside-avoid">
                <td className="border border-black p-1 text-center font-mono">{g.cellNum}</td>
                <td className="border border-black p-1" colSpan={3}>{g.name} {R.totalLabel}</td>
                <td className={amt} data-testid={`p2-adjustment-total-${g.cell}`}>{fmt(g.total)}</td>
              </tr>
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** 제2쪽 행 — [번호][라벨][값][회색 참조열]. testid=`p2-{testid}` (anchor 보존) */
function NetAssetTr({
  cellNum,
  label,
  amount,
  refText,
  testid,
  emphasis,
  final: isFinal,
  topBorder,
}: {
  cellNum: string;
  label: string;
  amount: number;
  refText?: string;
  testid: string;
  emphasis?: boolean;
  final?: boolean;
  topBorder?: boolean;
}) {
  const rowClass = emphasis
    ? "bg-yellow-50 font-bold print:bg-yellow-50 dark:bg-yellow-950/40"
    : isFinal
      ? "bg-emerald-50 font-bold print:bg-emerald-50 dark:bg-emerald-950/40"
      : topBorder
        ? "border-t-2 border-black"
        : "";
  return (
    <tr className={rowClass} data-besshi-cell={`p2-${testid}`} data-testid={`p2-${testid}`}>
      <td className="border border-black p-1 text-center font-mono w-10">{cellNum}</td>
      <td className="border border-black p-1">{label}</td>
      <td className="border border-black p-1 text-right font-mono tabular-nums w-36">{fmt(amount)}</td>
      <td className="border border-black p-1 text-micro text-gray-500 bg-gray-100 print:bg-gray-100 w-44">
        {refText ?? ""}
      </td>
    </tr>
  );
}
