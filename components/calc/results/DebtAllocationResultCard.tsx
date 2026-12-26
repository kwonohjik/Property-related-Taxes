"use client";

/**
 * DebtAllocationResultCard — 채무·공과·장례비 협의분할 결과 카드 (디자인 §5)
 *
 * 표시:
 *  ① 카테고리별 입력 합계 (financial·tax·personal·funeral) — §5.2
 *  ② 장례비 한도 적용 결과 (§14①2호 · 한도는 §14③ 위임을 받은 상증령 §9②) — §5.3
 *  ③ 상속인별 채무·공과·장례비 분담 표 — §5.4
 *
 * 진입 조건: `result.heirAllocationResult !== undefined` AND `debtItems !== undefined`.
 * 상속인별 산출세액 배부는 HeirAllocationSummaryTable이 담당 — 본 카드는 채무 정보에 집중.
 *
 * 정책:
 *  - feedback_no_won_suffix — "원" 단위 미표기 (formatKRW 콤마만)
 *  - feedback_ui_engine_dual_truth_avoidance — 사이드바 컴퓨팅 함수가 아닌 자체 합산 OK (UI display용, 엔진 매트릭스 무관)
 */

import { calcFuneralExpenseDeduction } from "@/lib/tax-engine/inheritance-gift-common";
import { isFuneralBonganSeparateEra } from "@/lib/tax-engine/inheritance-gift-common";
import { isNonResidentExcludedDebt } from "@/lib/tax-engine/inheritance-tax-estate-steps";
import { useState } from "react";
import type {
  DebtItem,
  Heir,
  HeirAllocationResult,
  DerivedCollateralDebt,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { ExpandToggleButton } from "./shared/ExpandToggleButton";

interface Props {
  debtItems: DebtItem[];
  heirAllocationResult: HeirAllocationResult;
  heirs: Heir[];
  /** §14 자동공제 담보채무 상세 (결과 echo — 설계 §3-3 B7) */
  collateralDebtDetail?: DerivedCollateralDebt[];
  /** 피상속인 거주 구분 — 비거주자는 §14②로 장례비·무담보 채무(금융·사적)가 공제되지 않는다 */
  decedentType?: "resident" | "non_resident";
  /** 상속개시일 — 2001.12.31. 이전이면 봉안시설 비용을 따로 더하지 않는다 */
  deathDate?: string;
}


export function DebtAllocationResultCard({
  debtItems,
  heirs,
  collateralDebtDetail,
  decedentType,
  deathDate,
}: Props) {
  // 기본 접힘 — 인쇄 시 CSS로 자동 펼침 (print-only-css-toggle)
  const [open, setOpen] = useState(false);

  // ── 카테고리별 합계 ──
  const totals = {
    financial: 0,
    tax: 0,
    personal: 0,
    funeral: 0,
  };
  let funeralMeal = 0;
  let funeralBongan = 0;
  for (const di of debtItems) {
    totals[di.category] += di.amount;
    if (di.category === "funeral") {
      if (di.isBongan) funeralBongan += di.amount;
      else funeralMeal += di.amount;
    }
  }
  // 엔진 단일 진실 — 상증령 §9②1호는 식대를 clamp[500만, 1천만]으로 «하한까지» 둔다.
  // 종전 로컬 재구현은 상한만 적용해 지출이 500만 미만이면 카드 합계가 엔진 공제액보다 작았다.
  const funeralCalc = calcFuneralExpenseDeduction(funeralMeal, funeralBongan, deathDate);
  const bonganSeparate = isFuneralBonganSeparateEra(deathDate);
  // §14② 비거주자: 장례비(§14①2호)·무담보 일반채무(금융·사적)는 빼지 않는다 — 공과금만 공제(엔진 estate-steps STEP 3과 같다).
  const isNonResident = decedentType === "non_resident";
  const funeralMealApplied = funeralCalc.mealApplied;
  const funeralBonganApplied = funeralCalc.bonganApplied;
  const funeralApplied = isNonResident ? 0 : funeralCalc.deduction;
  // 하한이 걸리면 인정액 > 지출액이라 초과분은 음수가 된다 — 0으로 바닥을 깐다.
  const funeralExcess = Math.max(
    0,
    (funeralMeal - funeralMealApplied) + (funeralBongan - funeralBonganApplied),
  );

  const totalInput = totals.financial + totals.tax + totals.personal + totals.funeral;
  // 비거주자의 금융·사적채무 중 국내사업장 장부채무(§14②3호)로 표시한 것은 뺀다
  const business = { financial: 0, personal: 0 };
  for (const di of debtItems) {
    if (!di.isDomesticBusinessDebt || (di.category !== "financial" && di.category !== "personal")) continue;
    business[di.category] += di.amount;
  }
  const businessTotal = business.financial + business.personal;
  const nonResidentExcluded = isNonResident ? totals.financial + totals.personal + totals.funeral - businessTotal : 0;
  const totalAfterLimit = isNonResident
    ? totals.tax + businessTotal
    : totals.financial + totals.tax + totals.personal + funeralApplied;

  // ── 상속인별 채무 분담 (UI display — 카테고리별 sum) ──
  // 엔진 진실: 상속인별 산출세액은 HeirAllocationSummaryTable (heirAllocationResult)에 노출.
  // 여기서는 사용자 입력 debtItems.heirAllocations 자체를 카테고리별 합산.
  // 비거주자는 §14②로 공제되는 항목만 싣는다 — 엔진 상속인별 배부(isNonResidentExcludedDebt)와 같은 술어 +
  //   장례비는 엔진이 0으로 처리하므로 제외. 그래야 아래 집계표 ㉡와 숫자가 같다.
  const isAllocated = (di: DebtItem) =>
    !isNonResident || (!isNonResidentExcludedDebt(di) && di.category !== "funeral");
  const allocTotals = isNonResident
    ? { financial: business.financial, tax: totals.tax, personal: business.personal, funeral: 0 }
    : totals;
  const allocTotalInput = allocTotals.financial + allocTotals.tax + allocTotals.personal + allocTotals.funeral;
  const heirSums = new Map<
    string,
    { financial: number; tax: number; personal: number; funeral: number }
  >();
  for (const h of heirs) {
    heirSums.set(h.id, { financial: 0, tax: 0, personal: 0, funeral: 0 });
  }
  for (const di of debtItems) {
    if (!isAllocated(di)) continue;
    if (!di.heirAllocations || di.heirAllocations.length === 0) continue;
    for (const a of di.heirAllocations) {
      const s = heirSums.get(a.heirId);
      if (!s) continue;
      s[di.category] += a.amount;
    }
  }

  return (
    <section className="rounded-lg border border-violet-200 bg-violet-50/30 dark:bg-violet-950/20 dark:border-violet-900 p-4 space-y-4">
      <header className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-violet-900 dark:text-violet-200">
          채무·공과·장례비 협의분할 결과 (§14①1·2·3호)
        </h3>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-micro font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
            협의분할 모드
          </span>
          <ExpandToggleButton open={open} onClick={() => setOpen((v) => !v)} tone="violet" />
        </div>
      </header>

      {/* 본문 ①②③④ — 기본 접힘, 인쇄 시 자동 펼침 */}
      <div className={`space-y-4 ${open ? "block" : "hidden print:block"}`}>

      {/* ① 카테고리별 합계 — rose. debtItems 없이 §14 담보채무만 있으면 0원 표 숨김(④ 섹션만 표시) */}
      {totalInput > 0 && (
      <div className="rounded-md border border-rose-200 dark:border-rose-900 bg-white dark:bg-rose-950/10 p-3 space-y-1.5">
        <p className="text-xs font-semibold text-rose-700 dark:text-rose-300">
          ① 카테고리별 입력 합계
        </p>
        <dl className="text-xs space-y-1 text-gray-800 dark:text-gray-200">
          <div className="flex justify-between">
            <dt>금융채무</dt>
            <dd className="font-mono tabular-nums">{formatKRW(totals.financial)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>공과금</dt>
            <dd className="font-mono tabular-nums">{formatKRW(totals.tax)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>사적채무</dt>
            <dd className="font-mono tabular-nums">{formatKRW(totals.personal)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>장례비 (한도 적용 전)</dt>
            <dd className="font-mono tabular-nums">{formatKRW(totals.funeral)}</dd>
          </div>
          <div className="flex justify-between border-t border-rose-200 dark:border-rose-900 pt-1.5 font-semibold">
            <dt>입력 합계 (한도 적용 전)</dt>
            <dd className="font-mono tabular-nums">{formatKRW(totalInput)}</dd>
          </div>
          {isNonResident && (
            <div className="flex justify-between text-amber-700 dark:text-amber-400">
              <dt>비거주자 §14② 공제 제외 (장례비 · 장부채무가 아닌 금융·사적채무)</dt>
              <dd className="font-mono tabular-nums" data-testid="debt-card-nonresident-excluded">{formatKRW(nonResidentExcluded)}</dd>
            </div>
          )}
          <div className="flex justify-between font-semibold text-rose-700 dark:text-rose-300">
            <dt>{isNonResident ? "공제 합계 (§14②1호 공과금 · 3호 국내사업장 장부채무)" : "한도 적용 후 합계"}</dt>
            <dd className="font-mono tabular-nums" data-testid="debt-card-total-after-limit">{formatKRW(totalAfterLimit)}</dd>
          </div>
        </dl>
      </div>
      )}

      {/* ② 장례비 한도 — emerald */}
      {totals.funeral > 0 && (
        <div className="rounded-md border border-emerald-200 dark:border-emerald-900 bg-white dark:bg-emerald-950/10 p-3 space-y-1.5">
          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            ② 장례비 한도 적용 (§14①2호 · 상증령 §9②)
          </p>
          <dl className="text-xs space-y-1 text-gray-800 dark:text-gray-200">
            <div className="flex justify-between">
              <dt>식대 입력</dt>
              <dd className="font-mono tabular-nums">{formatKRW(funeralMeal)}</dd>
            </div>
            {!isNonResident && (
              <div className="flex justify-between text-emerald-700 dark:text-emerald-300">
                <dt className="pl-3">{bonganSeparate ? "→ 한도 적용 (최대 10,000,000)" : "→ 봉안 포함 합산 한도 적용 (최대 10,000,000)"}</dt>
                <dd className="font-mono tabular-nums">{formatKRW(funeralMealApplied)}</dd>
              </div>
            )}
            <div className="flex justify-between">
              <dt>봉안 입력</dt>
              <dd className="font-mono tabular-nums">{formatKRW(funeralBongan)}</dd>
            </div>
            {!isNonResident && bonganSeparate && (
              <div className="flex justify-between text-emerald-700 dark:text-emerald-300">
                <dt className="pl-3">→ 한도 적용 (최대 5,000,000)</dt>
                <dd className="font-mono tabular-nums">{formatKRW(funeralBonganApplied)}</dd>
              </div>
            )}
            <div className="flex justify-between border-t border-emerald-200 dark:border-emerald-900 pt-1.5 font-semibold">
              <dt>{isNonResident ? "장례비 공제 (비거주자 §14② — 장례비 호 없음)" : "장례비 한도 적용 합계"}</dt>
              <dd className="font-mono tabular-nums">{formatKRW(funeralApplied)}</dd>
            </div>
            {!isNonResident && funeralExcess > 0 && (
              <div className="flex justify-between text-amber-700 dark:text-amber-400">
                <dt>미적용분 (한도 초과)</dt>
                <dd className="font-mono tabular-nums">{formatKRW(funeralExcess)}</dd>
              </div>
            )}
          </dl>
        </div>
      )}

      {/* ③ 상속인별 채무 분담 표 — sky (모바일 가로 스크롤) */}
      {heirs.length > 0 && (
        <div className="rounded-md border border-sky-200 dark:border-sky-900 bg-white dark:bg-sky-950/10 p-3 space-y-2">
          <p className="text-xs font-semibold text-sky-700 dark:text-sky-300">
            ③ 상속인별 채무·공과·장례비 분담
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-gray-800 dark:text-gray-200">
              <thead>
                <tr className="border-b border-sky-200 dark:border-sky-900">
                  <th className="text-left py-1.5 pr-2 font-semibold">상속인</th>
                  <th className="text-right py-1.5 px-2 font-semibold">금융채무</th>
                  <th className="text-right py-1.5 px-2 font-semibold">공과금</th>
                  <th className="text-right py-1.5 px-2 font-semibold">사적채무</th>
                  <th className="text-right py-1.5 px-2 font-semibold">장례비</th>
                  <th className="text-right py-1.5 pl-2 font-semibold">합계</th>
                </tr>
              </thead>
              <tbody>
                {heirs.map((h) => {
                  const s = heirSums.get(h.id) ?? {
                    financial: 0,
                    tax: 0,
                    personal: 0,
                    funeral: 0,
                  };
                  const sum = s.financial + s.tax + s.personal + s.funeral;
                  return (
                    <tr
                      key={h.id}
                      className="border-b border-sky-100 dark:border-sky-950"
                    >
                      <td className="py-1.5 pr-2">{h.name}</td>
                      <td className="text-right py-1.5 px-2 font-mono tabular-nums">
                        {s.financial > 0 ? formatKRW(s.financial) : "-"}
                      </td>
                      <td className="text-right py-1.5 px-2 font-mono tabular-nums">
                        {s.tax > 0 ? formatKRW(s.tax) : "-"}
                      </td>
                      <td className="text-right py-1.5 px-2 font-mono tabular-nums">
                        {s.personal > 0 ? formatKRW(s.personal) : "-"}
                      </td>
                      <td className="text-right py-1.5 px-2 font-mono tabular-nums">
                        {s.funeral > 0 ? formatKRW(s.funeral) : "-"}
                      </td>
                      <td className="text-right py-1.5 pl-2 font-mono tabular-nums font-semibold">
                        {sum > 0 ? formatKRW(sum) : "-"}
                      </td>
                    </tr>
                  );
                })}
                <tr className="font-semibold bg-sky-50 dark:bg-sky-950/30">
                  <td className="py-1.5 pr-2">합계</td>
                  <td className="text-right py-1.5 px-2 font-mono tabular-nums">
                    {formatKRW(allocTotals.financial)}
                  </td>
                  <td className="text-right py-1.5 px-2 font-mono tabular-nums">
                    {formatKRW(allocTotals.tax)}
                  </td>
                  <td className="text-right py-1.5 px-2 font-mono tabular-nums">
                    {formatKRW(allocTotals.personal)}
                  </td>
                  <td className="text-right py-1.5 px-2 font-mono tabular-nums">
                    {formatKRW(allocTotals.funeral)}
                  </td>
                  <td className="text-right py-1.5 pl-2 font-mono tabular-nums">
                    {formatKRW(allocTotalInput)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="text-micro text-gray-600 dark:text-gray-400 italic" data-testid="debt-card-heir-share-note">
            {isNonResident
              ? "비거주자는 §14②로 공제되는 공과금·국내사업장 장부채무만 싣습니다(그 밖의 금융·사적채무와 장례비 제외 — 상속인별 상속세부담액 집계 ㉡와 같은 기준)."
              : "장례비는 한도 적용 전 입력값 기준."}
            {" "}상속인별 산출세액 배부는 아래 상속인별 배부 표 참조.
          </p>
        </div>
      )}

      {/* ④ 담보채무 §14 자동공제 상세 (B7 — collateralDebtDetail echo) */}
      {collateralDebtDetail && collateralDebtDetail.length > 0 && (
        <div className="rounded-md border border-amber-200 dark:border-amber-900 bg-white dark:bg-amber-950/10 p-3 space-y-1.5">
          <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
            ④ 담보채무 §14 자동공제 (자산 평가 연동)
          </p>
          <dl className="text-xs space-y-1.5 text-gray-800 dark:text-gray-200">
            {collateralDebtDetail.map((d) => {
              // 상속인별 분배 한국어 풀어쓰기
              const allocationText =
                d.heirAllocations && d.heirAllocations.length > 0
                  ? d.heirAllocations
                      .map((a) => {
                        const h = heirs.find((heir) => heir.id === a.heirId);
                        return `${h?.name ?? a.heirId} ${formatKRW(a.amount)}`;
                      })
                      .join(", ")
                  : "법정상속분";
              return (
                <div key={d.estateItemId} className="space-y-0.5">
                  <div className="flex justify-between items-start gap-2">
                    <dt className="flex items-center gap-1.5">
                      <span className="font-medium">{d.creditorName}</span>
                      {d.financialDebtAmount > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full text-micro font-semibold bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                          금융채무 {formatKRW(d.financialDebtAmount)} (§22 차감)
                        </span>
                      )}
                    </dt>
                    <dd className="font-mono tabular-nums font-semibold">{formatKRW(d.amount)}</dd>
                  </div>
                  <p className="text-micro text-gray-600 dark:text-gray-400 pl-0">
                    분배: {allocationText}
                  </p>
                </div>
              );
            })}
            <div className="flex justify-between border-t border-amber-200 dark:border-amber-900 pt-1.5 font-semibold text-amber-700 dark:text-amber-300">
              <dt>담보채무 §14 자동공제 합계</dt>
              <dd className="font-mono tabular-nums">
                {formatKRW(
                  collateralDebtDetail.reduce((s, d) => s + d.amount, 0),
                )}
              </dd>
            </div>
          </dl>
          <p className="text-micro text-gray-600 dark:text-gray-400 italic">
            재산평가 담보채권액(저당 + 임대보증금)이 §14①3호 「피상속인의 채무」로 과세가액에서 공제됩니다.
          </p>
        </div>
      )}
      </div>
    </section>
  );
}
