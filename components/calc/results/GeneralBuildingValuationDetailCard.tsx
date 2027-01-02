"use client";

/**
 * GeneralBuildingValuationDetailCard
 *
 * 일반건물(토지+건물 일괄) 환산취득가 산정 근거 + 자산별 통산 결과 카드.
 * result.generalBuildingValuationDetail 이 있을 때만 렌더.
 *
 * 산식 표기 규칙 (강제):
 *  - 변수 약어(P_F, Sum_A) 금지 → 한국어 풀어쓰기
 *  - 숫자 옆 변수명 라벨 표시 (양도가액 xxx - 환산취득가 yyy)
 *  - "원" 단위 표기 금지 (feedback_no_won_suffix.md)
 *  - floor() / Math.floor() 표기 금지 — 묵시 처리
 *  - 개산공제 = 취득시 기준시가 × 개산공제율(§163⑥ 3% · 미등기 0.3%) — 취득가액 합산 금지
 *  - 건물 차손 → 장특 0 명시
 *  - §102② 통산 표 (차손 → 토지 흡수)
 *
 * ## ⚠️ 현재 이 컴포넌트는 **어디에서도 렌더되지 않는다** (참조 0건 — 주석 언급만 있다)
 *
 * 단건 결과뷰가 `(result as any).generalBuildingValuationDetail`로 게이트하고 있었으나 그
 * 필드는 **집계 객체에만** 대입되고, 일반건물은 route가 `mode:"bundled"`로 분기해 그 뷰 자체가
 * 뜨지 않았다 — 어떤 입력으로도 도달 불가한 블록이라 제거했다(결과탭 코드리뷰 #066).
 *
 * ## 왜 일괄 뷰에 배선하지 않았나 — 실측으로 **중복**임을 확인했다
 *
 * 일괄 뷰는 ①saleSplitJudgment·②상속취득·③환산주택가격을 인라인으로 재구현해 두었고,
 * 남은 ④·⑤는 **일괄 신고서 양식 표가 이미 같은 값을 토지·건물 열로 보여준다**.
 * 실측(일반건물 실가 일괄, 양도 10억):
 *
 * | ④ 카드 행 | 일괄 신고서 표 (토지 / 건물) |
 * |---|---|
 * | 양도가액 | 750,000,000 / 250,000,000 |
 * | 환산취득가 | 취득가액 200,000,000 / 200,000,000 |
 * | 기타필요경비(개산공제) | 필요경비 0 / 0 |
 * | 양도차익 | 전체 양도차익 550,000,000 / 50,000,000 |
 * | 장기보유특별공제 | 110,000,000 / 10,000,000 |
 * | 양도소득금액(통산 전) | 440,000,000 / 40,000,000 |
 *
 * ⑤(§102② 통산)도 마찬가지다 — 건물 차손 격자에서 신고서 표가
 * 「양도소득금액 456,000,000 / −470,000,000 → 감면후 소득금액 0 / 0」을 보여주고,
 * 그 감소분에 §102② 근거 note가 붙는다(`FilingFormTableAggregateHelpers`).
 *
 * ⇒ 배선하면 같은 숫자를 두 표로 보여줄 뿐이고, 카드가 요구하는 prop 8개
 *   (`lthdRateLand`·`incomeLandPreOffset`·`offsetAmount` 등)를 집계 결과에서 새로 도출해야 해
 *   **오표시를 새로 만들 위험만 진다**. 그 중복을 `gb-bundled-filing-table-parity.anchor.test.ts`가
 *   고정한다 — 그 anchor가 깨지면 그때 이 카드를 되살릴 근거가 생긴다.
 *
 * ⛔ 되살리려면 위 anchor를 먼저 확인할 것. 「카드가 있으니 배선하자」는 중복을 만든다.
 */

import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { ESTIMATED_DEDUCTION_RATE } from "@/lib/tax-engine/legal-codes";
import type { GeneralBuildingOutput } from "@/lib/tax-engine/general-building-valuation";
import { SaleSplitJudgmentBlock } from "@/components/calc/results/transfer/SaleSplitJudgmentBlock";

interface Props {
  detail: GeneralBuildingOutput;
  totalTransferPrice: number;
  holdingYears?: number;
  holdingMonths?: number;
  /** 토지 장특공제율 */
  lthdRateLand?: number;
  /** 토지 장특공제액 */
  lthdLand?: number;
  /** 건물 장특공제액 (차손 시 0) */
  lthdBuilding?: number;
  /** 토지 양도소득금액 (통산 전) */
  incomeLandPreOffset?: number;
  /** 건물 양도소득금액 (통산 전, 차손 시 음수) */
  incomeBuildingPreOffset?: number;
  /** §102② 흡수액 */
  offsetAmount?: number;
  /** 토지 양도소득금액 (통산 후) */
  incomeLandPostOffset?: number;
  /** 합계 양도소득금액 */
  totalIncome?: number;
}

function SectionTitle({ number, text, tone }: { number: string; text: string; tone: "emerald" | "amber" | "sky" | "violet" }) {
  const toneClass = {
    emerald: "bg-emerald-200 text-emerald-800 border-emerald-300 text-emerald-700",
    amber:   "bg-amber-200 text-amber-800 border-amber-300 text-amber-700",
    sky:     "bg-sky-200 text-sky-800 border-sky-300 text-sky-700",
    violet:  "bg-violet-200 text-violet-800 border-violet-300 text-violet-700",
  }[tone];
  const bgClass = {
    emerald: "bg-emerald-50/40 border-emerald-200 dark:bg-emerald-950/40",
    amber:   "bg-amber-50/40 border-amber-200 dark:bg-amber-950/40",
    sky:     "bg-sky-50/40 border-sky-200 dark:bg-sky-950/40",
    violet:  "bg-violet-50/40 border-violet-200 dark:bg-violet-950/40",
  }[tone];
  const textClass = {
    emerald: "text-emerald-700 dark:text-emerald-300",
    amber:   "text-amber-700 dark:text-amber-300",
    sky:     "text-sky-700 dark:text-sky-300",
    violet:  "text-violet-700 dark:text-violet-300",
  }[tone];
  return (
    <div className={`flex items-center gap-2 rounded-lg border px-3 py-2 ${bgClass}`}>
      <span className={`flex h-5 w-5 items-center justify-center rounded-full text-micro font-bold select-none ${toneClass.split(" ").slice(0, 2).join(" ")}`}>
        {number}
      </span>
      <p className={`text-xs font-semibold ${textClass}`}>{text}</p>
    </div>
  );
}

function TableRow({ label, land, building, total, highlight = false, sub = false }: {
  label: string;
  land?: number | string | null;
  building?: number | string | null;
  total?: number | string | null;
  highlight?: boolean;
  sub?: boolean;
}) {
  const fmt = (v: number | string | null | undefined) => {
    if (v === null || v === undefined) return "—";
    if (typeof v === "number") return formatKRW(v);
    return v;
  };
  return (
    <tr className={highlight ? "bg-muted/40 font-semibold" : ""}>
      <td className={`py-1 pr-3 text-xs ${sub ? "pl-4 text-muted-foreground" : "font-medium"}`}>{label}</td>
      <td className="py-1 text-right text-xs tabular-nums">{fmt(land)}</td>
      <td className="py-1 text-right text-xs tabular-nums">{fmt(building)}</td>
      <td className="py-1 text-right text-xs tabular-nums">{fmt(total)}</td>
    </tr>
  );
}

function Divider() {
  return <tr><td colSpan={4} className="py-0"><div className="border-t border-border/60" /></td></tr>;
}

export function GeneralBuildingValuationDetailCard({
  detail,
  totalTransferPrice,
  holdingYears,
  holdingMonths,
  lthdRateLand,
  lthdLand,
  lthdBuilding,
  incomeLandPreOffset,
  incomeBuildingPreOffset,
  offsetAmount,
  incomeLandPostOffset,
  totalIncome,
}: Props) {
  const { allocation, acquisition, estimatedDeduction } = detail;
  /**
   * 개산공제율 라벨 — **엔진 echo를 읽는다**(§163⑥ 3/100 · 1호 단서 미등기 3/1000).
   * 종전에는 「3%」를 박아 미등기 자산에서 적힌 산식이 적힌 값을 만들지 못했다(10배 어긋남).
   * echo가 없는 옛 결과(이력)는 등기 3%로 떨어진다 — 종전과 같은 표시다.
   */
  const pct = (rate: number | undefined) =>
    `${((rate ?? ESTIMATED_DEDUCTION_RATE.LAND_BUILDING) * 100).toFixed(1).replace(/\.0$/, "")}%`;
  const landDedPct = pct(estimatedDeduction.landRate);
  const buildingDedPct = pct(estimatedDeduction.buildingRate);
  const sameDedPct = landDedPct === buildingDedPct;
  // §163⑨ 상속 취득가액 직접 산정 (Phase 1 = C1 토지·건물 모두 상속) — 라벨·산식 분기.
  const isInherited =
    !!detail.acquisitionByInheritance && !!detail.buildingAcquisitionByInheritance;
  // §164⑨ 1호 공익수용 특례 (토지 전용 — 게이트 미충족 시 undefined)
  const exprVal = detail.expropriationValuationDetail;

  // 양도시 기준시가 합계 (안분 분모)
  // transferLandStd는 엔진이 safeMultiplyThenDivide로 계산 — UI에서는 표시용만
  // GeneralBuildingOutput에 입력값이 없으므로 assetCards에서 역산 불가 → 별도 prop 불필요
  // 결과 카드에서 분모/분자 표시는 가용 정보로 최선 표시

  // 차익 계산 (양도가 - 환산취득가 - 개산공제)
  const gainLand = allocation.land - acquisition.land - estimatedDeduction.land;
  const gainBuilding = allocation.building - acquisition.building - estimatedDeduction.building;
  const gainTotal = gainLand + gainBuilding;

  // 보유기간 텍스트
  const holdingText = holdingYears !== undefined && holdingMonths !== undefined
    ? `만 ${holdingYears}년 ${holdingMonths}개월 → 1년 미만 절사 → 만 ${holdingYears}년`
    : null;

  const lthdRatePct = lthdRateLand !== undefined ? `${Math.round(lthdRateLand * 100)}%` : null;

  // 장특공제액 (없으면 양도차익 × 율 추정)
  const lthdLandValue = lthdLand ?? (lthdRateLand !== undefined && gainLand > 0 ? Math.floor(gainLand * lthdRateLand) : undefined);
  const lthdBuildingValue = lthdBuilding ?? (gainBuilding < 0 ? 0 : undefined);

  // 양도소득금액 표시값
  const incomeLandPre = incomeLandPreOffset ?? (lthdLandValue !== undefined ? gainLand - lthdLandValue : undefined);
  const incomeBuildingPre = incomeBuildingPreOffset ?? gainBuilding;
  const offset = offsetAmount ?? (incomeBuildingPre !== undefined && incomeBuildingPre < 0 ? Math.abs(incomeBuildingPre) : undefined);
  const incomeLandPost = incomeLandPostOffset ?? (incomeLandPre !== undefined && offset !== undefined ? incomeLandPre - offset : undefined);
  const incomeTotal = totalIncome ?? incomeLandPost;

  return (
    <div className="rounded-xl border border-violet-200 bg-violet-50/20 p-4 space-y-4 dark:bg-violet-950/40">
      <h3 className="text-sm font-bold text-violet-900 dark:text-violet-200">
        일반건물(토지+건물 일괄) 환산취득가 산정 근거
        <span className="ml-2 text-micro font-normal text-violet-700 dark:text-violet-400">
          (소득세법 시행령 §176의2② · §163⑥ · §102②)
        </span>
      </h3>

      {/* ① 양도가액 안분 */}
      <div className="space-y-2">
        <SectionTitle number="①" text="양도가액 안분 (양도시 기준시가 비율 — 시행령 §166⑥)" tone="emerald" />
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border/60">
                <th className="py-1 pr-3 text-left font-medium text-muted-foreground">구분</th>
                <th className="py-1 text-right font-medium text-muted-foreground">토지</th>
                <th className="py-1 text-right font-medium text-muted-foreground">건물</th>
                <th className="py-1 text-right font-medium text-muted-foreground">합계</th>
              </tr>
            </thead>
            <tbody>
              <TableRow
                label="양도가액 안분"
                land={allocation.land}
                building={allocation.building}
                total={totalTransferPrice}
                highlight
              />
            </tbody>
          </table>
        </div>
        {/*
          🔴 구분 기재가 **인정된** 경우에는 안분 산식을 보여주면 안 된다 — 화면의 산식과 실제
             적용값이 어긋난다(메모리 `feedback_engine_result_display_drift`). 발동해서 안분값으로
             되돌아간 경우는 산식이 다시 맞으므로 종전 표시를 그대로 쓴다.
        */}
        {detail.saleSplitJudgment && !detail.saleSplitJudgment.deemedUnclear ? (
          <div className="rounded bg-emerald-50/60 border border-emerald-200 px-3 py-2 text-xs text-emerald-800 space-y-1 dark:text-emerald-200 dark:bg-emerald-950/40">
            <p className="font-medium">산식</p>
            <p>계약서에 구분 기재된 금액을 그대로 적용했습니다 (소득세법 §100② — 안분은 구분이 불분명할 때의 예외).</p>
            <p className="pl-2">
              토지 <span className="font-semibold tabular-nums">{formatKRW(allocation.land)}</span>
              {" · "}건물 <span className="font-semibold tabular-nums">{formatKRW(allocation.building)}</span>
            </p>
          </div>
        ) : (
          <div className="rounded bg-emerald-50/60 border border-emerald-200 px-3 py-2 text-xs text-emerald-800 space-y-1 dark:text-emerald-200 dark:bg-emerald-950/40">
            <p className="font-medium">산식</p>
            <p>토지 양도가액 = INT(총양도가 {formatKRW(totalTransferPrice)} × 토지 기준시가 / 합계 기준시가)</p>
            <p className="pl-2">= <span className="font-semibold tabular-nums">{formatKRW(allocation.land)}</span></p>
            <p>건물 양도가액 = 총양도가 {formatKRW(totalTransferPrice)} − 토지 양도가액 {formatKRW(allocation.land)}</p>
            <p className="pl-2">= <span className="font-semibold tabular-nums">{formatKRW(allocation.building)}</span> (잔액 보정)</p>
          </div>
        )}

        {/* §100③ 판정 — 구분 기재가 있을 때만 채워진다. split 경로와 **같은 컴포넌트**를 쓴다. */}
        {detail.saleSplitJudgment && <SaleSplitJudgmentBlock j={detail.saleSplitJudgment} />}
      </div>

      {/* ② 취득가액 (환산 or 상속개시일 평가액) */}
      <div className="space-y-2">
        <SectionTitle
          number="②"
          text={
            isInherited
              ? "취득가액 (상속개시일 평가액 — 소득세법 시행령 §163⑨)"
              : "환산취득가 (시행령 §176의2②)"
          }
          tone="amber"
        />
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border/60">
                <th className="py-1 pr-3 text-left font-medium text-muted-foreground">구분</th>
                <th className="py-1 text-right font-medium text-muted-foreground">토지</th>
                <th className="py-1 text-right font-medium text-muted-foreground">건물</th>
                <th className="py-1 text-right font-medium text-muted-foreground">합계</th>
              </tr>
            </thead>
            <tbody>
              <TableRow
                label={isInherited ? "취득가액" : "환산취득가"}
                land={acquisition.land}
                building={acquisition.building}
                total={acquisition.land + acquisition.building}
                highlight
              />
            </tbody>
          </table>
        </div>
        <div className="rounded bg-amber-50/60 border border-amber-200 px-3 py-2 text-xs text-amber-800 space-y-1 dark:text-amber-200 dark:bg-amber-950/40">
          <p className="font-medium">산식</p>
          {isInherited ? (
            <>
              <p>토지 취득가액 = 상속개시일 토지 평가액(상증법 §60~66, 신고가액 또는 보충적평가)</p>
              <p className="pl-2">= <span className="font-semibold tabular-nums">{formatKRW(acquisition.land)}</span></p>
              <p>건물 취득가액 = 상속개시일 건물 신고가액(상증법 §60~66)</p>
              <p className="pl-2">= <span className="font-semibold tabular-nums">{formatKRW(acquisition.building)}</span></p>
              <p className="text-amber-700 dark:text-amber-400">취득당시 실지거래가액으로 의제(소득세법 시행령 §163⑨) — 환산·개산공제 미적용</p>
            </>
          ) : (
            <>
              {exprVal ? (
                <>
                  <p>토지 환산취득가 = INT(토지 양도가액 {formatKRW(allocation.land)} × 취득시 토지 기준시가 / <span className="font-semibold">양도시 토지 기준시가(§164⑨ 적용 후 {formatKRW(exprVal.denominator)})</span>)</p>
                  <p className="pl-2 text-amber-700 dark:text-amber-300">
                    └ 공익수용 특례(소득세법 시행령 §164⑨ 1호) — 양도시 토지 기준시가를
                    min[기준시가 {formatKRW(exprVal.perSqmCandidates.standard)}, 보상가액 {formatKRW(exprVal.perSqmCandidates.compensation)}, 보상기초 {formatKRW(exprVal.perSqmCandidates.basis)}]
                    = {formatKRW(exprVal.chosenPerSqm)} 원/㎡ × {exprVal.area}㎡ 로 낮춤(토지분만)
                  </p>
                </>
              ) : (
                <p>토지 환산취득가 = INT(토지 양도가액 {formatKRW(allocation.land)} × 취득시 토지 기준시가 / 양도시 토지 기준시가)</p>
              )}
              <p className="pl-2">= <span className="font-semibold tabular-nums">{formatKRW(acquisition.land)}</span></p>
              <p>건물 환산취득가 = INT(건물 양도가액 {formatKRW(allocation.building)} × 취득시 건물기준시가 / 양도시 건물기준시가)</p>
              <p className="pl-2">= <span className="font-semibold tabular-nums">{formatKRW(acquisition.building)}</span></p>
            </>
          )}
        </div>
      </div>

      {/* ③ 개산공제 */}
      <div className="space-y-2">
        <SectionTitle
          number="③"
          text={
            isInherited
              ? "기타필요경비 — 개산공제 미적용 (소령 §163⑨ 실지거래가액 의제)"
              : `기타필요경비 — 개산공제 (시행령 §163⑥${sameDedPct ? `, ${landDedPct}` : ""})`
          }
          tone="sky"
        />
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border/60">
                <th className="py-1 pr-3 text-left font-medium text-muted-foreground">구분</th>
                <th className="py-1 text-right font-medium text-muted-foreground">토지</th>
                <th className="py-1 text-right font-medium text-muted-foreground">건물</th>
                <th className="py-1 text-right font-medium text-muted-foreground">합계</th>
              </tr>
            </thead>
            <tbody>
              <TableRow
                label="개산공제"
                land={estimatedDeduction.land}
                building={estimatedDeduction.building}
                total={estimatedDeduction.land + estimatedDeduction.building}
                highlight
              />
            </tbody>
          </table>
        </div>
        <div className="rounded bg-sky-50/60 border border-sky-200 px-3 py-2 text-xs text-sky-800 space-y-1 dark:text-sky-200 dark:bg-sky-950/40">
          {isInherited ? (
            <p>상속개시일 평가액을 취득당시 실지거래가액으로 보므로(소령 §163⑨), 환산취득가 전용 개산공제(§163⑥)는 적용하지 않습니다.</p>
          ) : (
            <>
              <p className="font-medium">산식 (취득시 기준시가 × 개산공제율)</p>
              <p>토지 개산공제 = INT(취득시 토지 기준시가 × {landDedPct}) = <span className="font-semibold tabular-nums">{formatKRW(estimatedDeduction.land)}</span></p>
              <p>건물 개산공제 = INT(취득시 건물기준시가 × {buildingDedPct}) = <span className="font-semibold tabular-nums">{formatKRW(estimatedDeduction.building)}</span></p>
            </>
          )}
        </div>
      </div>

      {/* ④ 자산별 양도차익·장특공제·양도소득금액 */}
      <div className="space-y-2">
        <SectionTitle number="④" text="자산별 양도차익 · 장기보유특별공제 · 양도소득금액" tone="violet" />
        {holdingText && (
          <div className="text-xs text-muted-foreground px-1">
            보유기간: {holdingText}
            {lthdRatePct && ` / 장특율: ${lthdRatePct} (표1 일반자산, 15년 이상 상한 30%)`}
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border/60">
                <th className="py-1 pr-3 text-left font-medium text-muted-foreground">구분</th>
                <th className="py-1 text-right font-medium text-muted-foreground">토지</th>
                <th className="py-1 text-right font-medium text-muted-foreground">건물</th>
                <th className="py-1 text-right font-medium text-muted-foreground">합계</th>
              </tr>
            </thead>
            <tbody>
              <TableRow label="양도가액" land={allocation.land} building={allocation.building} total={totalTransferPrice} />
              <TableRow label="환산취득가" land={acquisition.land} building={acquisition.building} total={acquisition.land + acquisition.building} sub />
              <TableRow label="기타필요경비(개산공제)" land={estimatedDeduction.land} building={estimatedDeduction.building} total={estimatedDeduction.land + estimatedDeduction.building} sub />
              <Divider />
              <TableRow label="양도차익" land={gainLand} building={gainBuilding} total={gainTotal} highlight />
              {lthdLandValue !== undefined && (
                <TableRow
                  label={`장기보유특별공제${lthdRatePct ? ` (${lthdRatePct})` : ""}`}
                  land={lthdLandValue}
                  building={gainBuilding < 0 ? "0 (차손 미적용)" : lthdBuildingValue}
                  total={lthdLandValue + (lthdBuildingValue ?? 0)}
                  sub
                />
              )}
              <Divider />
              {incomeLandPre !== undefined && incomeBuildingPre !== undefined && (
                <TableRow
                  label="양도소득금액 (통산 전)"
                  land={incomeLandPre}
                  building={incomeBuildingPre}
                  total={incomeLandPre + incomeBuildingPre}
                  highlight
                />
              )}
            </tbody>
          </table>
        </div>
        {gainBuilding < 0 && (
          <div className="rounded bg-rose-50/60 border border-rose-200 px-3 py-2 text-xs text-rose-700 dark:text-rose-300 dark:bg-rose-950/40">
            건물 양도차익 {formatKRW(gainBuilding)} (차손) → 장기보유특별공제 미적용 (소득세법 §95①: 양도차익에서 차감)
          </div>
        )}
      </div>

      {/* ⑤ §102② 1차 통산 */}
      {offset !== undefined && offset > 0 && (
        <div className="space-y-2">
          <SectionTitle number="⑤" text="§102② 결손금 1차 통산 (건물 차손 → 토지 흡수)" tone="violet" />
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border/60">
                  <th className="py-1 pr-3 text-left font-medium text-muted-foreground">구분</th>
                  <th className="py-1 text-right font-medium text-muted-foreground">토지</th>
                  <th className="py-1 text-right font-medium text-muted-foreground">건물</th>
                  <th className="py-1 text-right font-medium text-muted-foreground">합계</th>
                </tr>
              </thead>
              <tbody>
                {incomeLandPre !== undefined && incomeBuildingPre !== undefined && (
                  <TableRow label="통산 전" land={incomeLandPre} building={incomeBuildingPre} total={incomeLandPre + incomeBuildingPre} />
                )}
                <TableRow label="§102② 흡수" land={`−${formatKRW(offset)}`} building={`+${formatKRW(offset)}`} total={null} sub />
                <Divider />
                <TableRow
                  label="양도소득금액 (통산 후)"
                  land={incomeLandPost}
                  building={0}
                  total={incomeTotal}
                  highlight
                />
              </tbody>
            </table>
          </div>
          <div className="rounded bg-violet-50/60 border border-violet-200 px-3 py-2 text-xs text-violet-800 dark:text-violet-200 dark:bg-violet-950/40">
            <p>흡수액 = 건물 차손 절댓값 <span className="font-semibold tabular-nums">{formatKRW(offset)}</span></p>
            <p>토지 양도소득금액 = 통산 전 {incomeLandPre !== undefined ? formatKRW(incomeLandPre) : "—"} − 흡수액 {formatKRW(offset)} = <span className="font-semibold tabular-nums">{incomeLandPost !== undefined ? formatKRW(incomeLandPost) : "—"}</span></p>
          </div>
        </div>
      )}

      {/* NBL 판정 결과
          🔴 면적 2필드는 **가드 없이 읽으면 화면이 통째로 죽는다**(`toFixed` of undefined).
             타입상 필수라 tsc가 잡지 못하는데, 실가 경로가 명세를 부분적으로만 채우는 조합이
             있어 런타임에 undefined가 도달할 수 있다. 값이 없으면 이 블록을 통째로 건너뛴다 —
             판정 근거를 반쪽만 보여주는 것보다 낫다. */}
      {typeof detail.buildingFootprintArea === "number" &&
       typeof detail.allowedLandArea === "number" && (
      <div className="rounded bg-sky-50/60 border border-sky-200 px-3 py-2 text-xs text-sky-800 space-y-1 dark:text-sky-200 dark:bg-sky-950/40">
        <p className="font-semibold">비사업용토지 판정 (§104의3·§168의12)</p>
        <p>건물 수평투영면적 = <span className="tabular-nums font-medium">{detail.buildingFootprintArea.toFixed(2)} ㎡</span></p>
        {'multiplierDetail' in detail && (
          <p>적용 배율: <span className="font-medium">{(detail as { multiplierDetail?: string }).multiplierDetail ?? '-'}</span></p>
        )}
        <p>인정 한도 = {detail.buildingFootprintArea.toFixed(2)}㎡ × {('appliedMultiplier' in detail ? (detail as { appliedMultiplier?: number }).appliedMultiplier ?? 3 : 3)}배 = <span className="tabular-nums font-medium">{detail.allowedLandArea.toFixed(2)} ㎡</span></p>
        {detail.isWithinNblRatio
          ? <p className="text-emerald-700 font-semibold dark:text-emerald-300">→ 사업용 (배율 내 — 중과 미발동)</p>
          : <>
              <p className="text-rose-700 font-semibold dark:text-rose-300">
                → 초과분 <span className="tabular-nums">
                  {('nonBusinessArea' in detail ? (detail as { nonBusinessArea?: number }).nonBusinessArea ?? 0 : 0).toFixed(2)}㎡
                </span>
                {' '}({Math.round(('nonBusinessRatio' in detail ? (detail as { nonBusinessRatio?: number }).nonBusinessRatio ?? 0 : 0) * 100)}%) 비사업용 — 비사업용 토지 중과
              </p>
              <p className="text-micro text-rose-700 dark:text-rose-400">토지 카드 사업용·비사업용 분리 계산</p>
            </>
        }
      </div>
      )}
    </div>
  );
}
