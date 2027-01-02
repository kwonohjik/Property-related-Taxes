"use client";

/**
 * Pre1MonthClosingPriceTable — 「기준일 이전 1개월」 종가 표 (**양도일·취득일 두 축 공용**)
 *
 * 📌 **구 이름 `TransferDate1MonthClosingPriceTable`** — 양도일 축만 있던 시기의 것이다.
 *    취득일 축이 붙으면서 축 중립 이름으로 바꿨다(2026-09-11). `docs/`의 계획서·리뷰는
 *    **그 시점의 기록**이라 구 이름 그대로 두었으니, 이력을 찾을 때는 구 이름으로 검색할 것.
 *    형제는 `PostListingClosingPriceTable`(상장일 **이후** 1개월) — Pre/Post로 대칭이다.
 *
 * ⚠️ `axis="acquisition"`이면 §99①3 환산비율의 **분자**(취득 당시 기준시가)를 담당한다 —
 *    기간 산식(`buildOneMonthBeforeSlots`)·평균 산식·비거래일 처리가 두 축에서 **완전히 동일**하므로
 *    복제하지 않는다. 이 저장소는 「같은 산식이 두 벌」로 반복해서 데었다(아래 단일 소스 주석 참조).
 *
 * 소득세법 §99①3(법률) → 상증법 §63①1가목 준용 → 상증령 §52의2
 *   ※ §99는 **법률**이다. 종전 주석·화면 문구의 「소령 §99①3」은 오기였다.
 *   - 분모: 거래일 종가 평균 (상증령 §52의2④ 공휴일·토요일 제외)
 *   - 거래정지·관리종목 제외 (상증령 §52의2③)
 *   - 본 평균은 환산취득가 산식의 분모로 사용 (산식 본칙은 별도 — 시령 §176의2 등).
 *
 * 기간 정의: [양도일 소급 1개월, **양도일**] — **양쪽 경계일 모두 포함**.
 *   (「이전·이후」= 당일 포함 / 「전·후」= 당일 미포함 — 사용자 검증 2026-05-19)
 *   예: 2023-02-24(금) → [2023-01-24 ~ 2023-02-24]
 *       2023-03-31(금) → [2023-02-28 ~ 2023-03-31] (민법 §160② 말일 클램프)
 *   양도일이 비거래일이면 직전 거래일로 기준을 옮긴다(상증법 §63①1가목 괄호).
 *
 *   ⚠️ **2026-09-01 정정** — 종전에는 시작을 `소급 1개월 + 1일`로 잡아 경계일을 뺐다.
 *      상증령 §52의2②2호 「평가기준일 **이전 2월이 되는 날부터**」(같은 항 1·3호는 뺄 때
 *      「다음날부터」라고 명시)에 따라 포함으로 정정했다. 산식은 `lib/kiwoom/calendar.ts`의
 *      `buildOneMonthBeforeSlots`가 **단일 소스**다 — 여기서 다시 구현하지 말 것.
 *   ⚠️ 「1개월 = 31일」이 아니다 — 말일 클램프 때문에 달마다 29~32일이다.
 *
 * UI: PostListingClosingPriceTable 패턴 차용 — 2-col grid + 주말 자동 표시 + Enter 네비.
 * 색조: amber (양도일 영역, 상장일 emerald와 구분).
 *
 * Mirror 패턴: 거래일별 입력 시마다 자동 평균 산정 → `transferDatePriceAvg1Month`에 mirror.
 * (onChange 단일 호출 — useEffect 미러링 금지 정책 준수)
 *
 * 🔴 **저장값은 셀 편집·키움 자동조회 때만 갱신된다.** 아래 미리보기(`preview`)는 매 렌더
 *    재계산되므로, 셀 편집 없이 `displayDates`만 바뀌면 둘이 갈린다(제보 2026-09-01 —
 *    16,560 vs 16,559). 그 잔재는 **Step1의 양도일 변경 리셋**과 입력 방식 전환
 *    (`pre1MonthDailyModePatch`)이 막고, 그래도 갈린 저장 자료는 아래 안내와 ⑧이 알린다. 리셋 조건을 좁히면
 *    이 결함이 되살아난다 — anchor `one-month-avg-stale-mirror.anchor.test.tsx` 참조.
 *    화면 요약줄은 **여기 하나만** 둔다(실시간 재계산 쪽 — stale이 구조적으로 불가능).
 */

import { useMemo } from "react";
import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { Button } from "@/components/ui/button";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { dayOfWeek, resolvePreTransferAnchor } from "./PostListingClosingPriceTable";
import {
  calcPre1MonthAverage,
  pre1MonthClosingIssue,
  resolvePre1MonthClosings,
} from "@/lib/calc/stock-pre1-month-window";
import { isKrxTradingDay, nonTradingLabel } from "@/lib/kiwoom/calendar";
import { YEAR_END_CONFIRMED_FROM } from "@/lib/kiwoom/year-end-holiday";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";

interface Pre1MonthClosingPriceTableProps {
  form: Pick<
    StockTransferFormData,
    | "transferDate"
    | "transferPriceDates"
    | "transferPriceClosing"
    | "transferDatePriceAvg1Month"
    | "acquisitionDate"
    | "acquisitionPriceDates"
    | "acquisitionPriceClosing"
    | "acquisitionDatePriceAvg1Month"
  >;
  onChange: (patch: Partial<StockTransferFormData>) => void;
  /** 기본은 양도일 축 = §99①3 **분모** (기존 호출부 무변경) */
  axis?: "transfer" | "acquisition";
  /** 「일자별 입력」으로 바꾸면서 표 평균으로 덮은 직접 입력 평균 */
  replacedAvg?: string;
}

/** 저장 날짜가 없을 때의 고정 참조 — useMemo 의존값이 매 렌더 바뀌지 않게 */
const NO_DATES: string[] = [];

/** 연말 휴장일을 확인하지 못한 해의 12월 27~31일 평일인가 */
function isUnconfirmedYearEnd(iso: string): boolean {
  return Number(iso.slice(0, 4)) < YEAR_END_CONFIRMED_FROM && /-12-(2[7-9]|3[01])$/.test(iso) && isKrxTradingDay(iso);
}

export function Pre1MonthClosingPriceTable({
  form,
  onChange,
  axis = "transfer",
  replacedAvg = "",
}: Pre1MonthClosingPriceTableProps) {
  const isAcq = axis === "acquisition";
  const dateLabel = isAcq ? "취득일" : "양도일";
  /** 환산비율에서 이 축이 앉는 자리 — 취득일 = 분자 / 양도일 = 분모 */
  const roleLabel = isAcq ? "분자" : "분모";
  const targetLabel = isAcq ? "취득시 1주당 기준시가" : "양도시 1주당 기준시가";
  const baseDate = isAcq ? form.acquisitionDate : form.transferDate;
  const storedCells = isAcq ? form.acquisitionPriceClosing : form.transferPriceClosing;
  const storedDates = (isAcq ? form.acquisitionPriceDates : form.transferPriceDates) ?? NO_DATES;

  // 기준일 기반 일자 자동 채움 (UTC + 윤년 처리) · 저장 종가는 순번이 아니라 **날짜**로 맞춘다
  const preview = useMemo(
    () => resolvePre1MonthClosings(storedDates, storedCells, baseDate),
    [storedDates, storedCells, baseDate],
  );
  const { dates: displayDates, cells: closingCells } = preview;
  // 낡은 구간이거나 표 평균이 저장 평균과 다르다 — ⑧ 오류와 같은 판정·문구
  const issue = pre1MonthClosingIssue(form, axis, baseDate, true);

  // 저장 구간을 그대로 그릴 때(키움의 참조 달력 보정)는 그 끝날이 기산점이다
  const staticAnchor = useMemo(() => resolvePreTransferAnchor(baseDate), [baseDate]);
  const lastDate = displayDates[displayDates.length - 1] ?? "";
  const anchor = lastDate !== "" && lastDate < staticAnchor ? lastDate : staticAnchor;
  const anchorShifted = anchor !== "" && anchor !== baseDate;
  const total = displayDates.length;
  const leftCount = Math.ceil(total / 2);

  // 표시 순서 — **기준일(양도일)이 왼쪽 맨 위**에 오도록 최신 → 과거 «역순»으로 렌더한다.
  // 데이터 인덱스(`displayDates[idx]` ↔ `closingCells[idx]`)는 **오름차순 그대로**다 —
  // 키움 자동조회(`KiwoomAutoFetchButton`)·엔진 전달 배열이 그 순서에 묶여 있으므로
  // 여기서 뒤집는 것은 화면 배치뿐이다. 화면 번호는 표시 위치(pos+1)를 따른다.
  const renderOrder = useMemo(() => Array.from({ length: total }, (_, pos) => total - 1 - pos), [total]);

  // 비어 있는 거래일 — 종전 휴장일 기준으로 조회한 값에는 새 거래일이 비어 있다(차단하지 않고 알린다)
  const emptyTradingDays = displayDates.filter(
    (d, i) => isKrxTradingDay(d) && parseAmount(closingCells[i] || "0") <= 0,
  ).length;

  // Enter 키 → 다음 거래일 셀로 포커스 이동
  const handleGridKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Enter") return;
    const target = e.target as HTMLElement;
    const slot = target.closest("[data-slot-idx]") as HTMLElement | null;
    if (!slot) return;
    const currentIdx = Number(slot.getAttribute("data-slot-idx"));
    if (Number.isNaN(currentIdx)) return;
    e.preventDefault();
    // 표시가 역순이므로 «화면상 아래 칸»은 데이터 인덱스가 하나 **작은** 쪽이다.
    for (let next = currentIdx - 1; next >= 0; next--) {
      const dow = dayOfWeek(displayDates[next] ?? "");
      if (dow === 0 || dow === 6) continue;
      const nextInput = e.currentTarget.querySelector<HTMLInputElement>(`[data-slot-idx="${next}"] input`);
      if (nextInput) { nextInput.focus(); return; }
    }
  };

  /** 셀·평균·날짜를 한 번에 저장한다(onChange 단일 호출 — useEffect 미러링 금지) */
  const commitClosings = (cells: string[]) => {
    // 비거래일 셀은 비운다
    const next = cells.map((v, i) => (isKrxTradingDay(displayDates[i]) ? v : ""));
    const { avg } = calcPre1MonthAverage(displayDates, next);
    const avgText = avg > 0 ? String(avg) : "";
    onChange(
      isAcq
        ? {
            acquisitionPriceClosing: next,
            acquisitionPriceDates: displayDates,
            acquisitionDatePriceAvg1Month: avgText,
          }
        : {
            transferPriceClosing: next,
            transferPriceDates: displayDates,
            transferDatePriceAvg1Month: avgText,
          },
    );
  };

  const handleCloseChange = (idx: number, value: string) => {
    const next = [...closingCells];
    next[idx] = value;
    commitClosings(next);
  };

  if (!baseDate) {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50/50 px-4 py-3 text-sm text-amber-800 dark:text-amber-200 dark:bg-amber-950/40">
        <p className="font-semibold mb-1">{dateLabel}을 먼저 입력하세요 (Step 1).</p>
        <p className="text-xs">{dateLabel}을 포함한 이전 1개월 일자가 자동 채워집니다.</p>
      </div>
    );
  }

  return (
    <ToneCard
      tone="amber"
      bodyClassName="space-y-3"
      title={
        <>
          {dateLabel} 이전 1개월 종가 (소득세법 §99①3 {roleLabel} — {displayDates[0]} ~ {displayDates[total - 1]} · 총 {total}일, 휴일·주말은 빈칸으로 두면 자동 제외)
        </>
      }
    >
      {issue && (
        <div
          role="alert"
          data-testid={`pre1-month-stale-${axis}`}
          className="rounded border border-amber-300 bg-amber-100/60 px-3 py-2 text-xs text-amber-900 space-y-2 dark:bg-amber-900/40 dark:text-amber-200"
        >
          <p>{issue.message}</p>
          <Button type="button" variant="outline" size="sm" onClick={() => commitClosings(closingCells)}>
            현재 구간으로 평균 다시 계산
          </Button>
        </div>
      )}

      {replacedAvg !== "" && (
        <p
          role="status"
          data-testid={`pre1-month-replaced-avg-${axis}`}
          className="text-caption text-amber-700 leading-relaxed dark:text-amber-300/90"
        >
          직접 입력했던 평균 {parseAmount(replacedAvg).toLocaleString("ko-KR")}원 대신 아래 일자별 종가의 평균을 씁니다.
        </p>
      )}

      {anchorShifted && (
        <p className="text-caption text-amber-700 leading-relaxed dark:text-amber-300/90">
          {dateLabel} <strong>{baseDate}</strong>이(가) 휴장일이므로 직전 거래일{" "}
          <strong>{anchor}</strong>을(를) 기산점으로 1개월 범위를 산정했습니다.
        </p>
      )}

      {displayDates.some(isUnconfirmedYearEnd) && (
        <p data-testid={`pre1-month-year-end-unknown-${axis}`} className="text-caption text-amber-700 leading-relaxed dark:text-amber-300/90">
          {YEAR_END_CONFIRMED_FROM - 1}년 이전의 연말 휴장일은 확인하지 못했습니다. 거래가 없던 날은 빈칸으로 두세요.
          기준일이 휴장일이었다면 직전 거래일을 기준으로 계산한 평균을 「직접 입력」에 적으세요.
        </p>
      )}

      {/* 2-col grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs" onKeyDown={handleGridKeyDown} data-enter-nav="off">
        {[0, 1].map((col) => {
          const start = col === 0 ? 0 : leftCount;
          const end = col === 0 ? leftCount : total;
          return (
            <div key={col} className="space-y-1">
              {Array.from({ length: end - start }, (_, i) => {
                const pos = start + i;
                const idx = renderOrder[pos];
                const iso = displayDates[idx] ?? "";
                return (
                  <div key={idx} data-slot-idx={idx} className="grid grid-cols-[110px_1fr] gap-2 items-center">
                    <span className="text-muted-foreground tabular-nums">
                      {pos + 1}. {displayDates[idx] || "-"}
                    </span>
                    {!isKrxTradingDay(iso) ? (
                      <div className="rounded-md border border-amber-200/60 bg-amber-100/40 px-3 py-2 text-caption text-amber-700 select-none dark:text-amber-300 dark:bg-amber-900/40">
                        {nonTradingLabel(iso)}
                      </div>
                    ) : (
                      <CurrencyInput
                        label=""
                        hideUnit
                        value={closingCells[idx] ?? ""}
                        onChange={(v) => handleCloseChange(idx, v)}
                        placeholder="종가"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>

      {/* 평균 미리보기 */}
      {preview.tradingDays > 0 && (
        <div className="rounded border border-amber-300 bg-amber-100/60 px-3 py-2 text-xs text-amber-800 dark:text-amber-200 dark:bg-amber-900/40">
          거래일 <strong>{preview.tradingDays}</strong>일 · 종가합계{" "}
          <strong>{preview.sum.toLocaleString("ko-KR")}</strong> · 1개월 종가평균{" "}
          <strong className="text-amber-900 dark:text-amber-200">{preview.avg.toLocaleString("ko-KR")}</strong>
          {" "}→ 「{targetLabel}」로 자동 입력됩니다 (§99①3 환산 {roleLabel})
          {emptyTradingDays > 0 && (
            <p data-testid={`pre1-month-empty-days-${axis}`}>
              종가가 빈 거래일 <strong>{emptyTradingDays}</strong>일 — 거래가 있었던 날이면 종가를 조회하거나 입력하세요.
            </p>
          )}
        </div>
      )}
    </ToneCard>
  );
}
