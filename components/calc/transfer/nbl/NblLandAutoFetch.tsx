"use client";

/**
 * 비사업용 토지(NBL) 자동조회 버튼 — vWorld 개별공시지가·용도지역.
 *
 * - NblLandValueAutoFetchButton: 당해·직전 토지가액 = 공시지가 × 면적 × 지분
 * - NblUrbanZoneCheckButton: 도시지역 여부 자동감지 (편입일 값은 수동 입력)
 */

import { useState } from "react";
import { recommendLandPriceYear } from "@/lib/utils/land-price-year";
import { lookupLandPrice, isUrbanZone, resolveNblLandValueYears } from "@/lib/calc/nbl-land-zone";
import { lookupNblCurrentLandPrice } from "@/lib/calc/nbl-land-zone";
import { multiplyByAreaShare } from "@/lib/tax-engine/area-utils";
import { isNoticeAfterReference } from "@/lib/hooks/useStandardPriceLookup";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { parseAmount } from "@/lib/calc/number-parse";

const BTN_CLASS =
  "h-8 shrink-0 rounded-md border border-border bg-background px-3 text-xs font-medium hover:bg-muted/60 disabled:opacity-40 transition-colors";

// ──────────────────────────────────────────────────
// 토지가액 (당해·직전) 자동조회
// ──────────────────────────────────────────────────

interface ValueButtonProps {
  /** 자산 소재지 지번 */
  jibun: string;
  /** 취득 면적 (㎡) */
  area: number;
  /** 공동소유 지분 (1 = 단독) */
  ratio: number;
  /** 양도일 (당해/직전 연도 결정) */
  transferDate: string;
  /** 당해·직전 토지가액(원, 문자열) 채움 콜백 */
  onResult: (currentValue: string, priorValue: string) => void;
  /** 지금 당해 토지가액 칸 값 — 채운 값과 다르면(직접 고침) 공시 전 경고·다시 조회 안내를 숨긴다 */
  currentValue?: string;
  /** 지금 직전 토지가액 칸 값 — 채운 값과 다르면(직접 고침) 직전분 다시 조회 안내를 숨긴다 */
  priorValue?: string;
}

/** 직전 조회로 채운 값(당해·직전) — 경고·안내는 렌더 때 지금 양도일·칸 값으로 판정한다(늦은 응답·양도일 변경에 낡지 않게) */
interface CurrentFill {
  value: number;
  year: string;
  /** 채운 당해분의 실제 공시일 `YYYYMMDD` — 모르면 undefined(경고하지 않는다). 양도일을 그 해 안으로 옮겼을 때 적용 연도 판정에도 쓴다 */
  notice?: string;
  /** 조회 당시 양도일 — 이후 바뀌면 지금 적용될 연도를 다시 판정해 채운 연도와 비교한다 */
  transferDate: string;
  /** 당해분 확인 조회 응답(연도·실제 공시일 `YYYYMMDD`) — 채우지 않았어도 남긴다(`lookupNblCurrentLandPrice`) */
  probe?: { year: string; notice: string };
  /** 채운 직전 토지가액·그 공시연도 */
  priorValue: number;
  priorYear: string;
}

/**
 * 지금 양도일(`YYYY-MM-DD`)로 당해 토지가액에 적용될 공시연도 — 조회 없이 `lookupNblCurrentLandPrice`와 같은 규칙으로 다시 판정한다.
 * 고정 경계(5/31) 연도가 양도연도보다 앞이면 조회 때 확인된 그 해 분 실제 공시일로만 상향하고, 모르면 null(→ 다시 조회 안내).
 * 확인된 공시일 = 당해분 확인 조회 응답(probe) 또는 채운 값 자체가 그 해 분일 때 그 공시일 — 다시 조회해도 같은 해 분 응답을
 * 같은 규칙(`isNoticeAfterReference`)으로 판정하므로 결과가 같다. 양도시 토지 공시지가 칸(`LandPriceLookupField` `applicableYear`)은
 * probe만 쓴다 — 5/31 뒤 채움을 같은 해 공시일 이후·5/31 전으로 옮기면 그 칸은 안내하고 이 버튼은 안내하지 않는다.
 */
function applicableCurrentYear(fill: CurrentFill, transferDate: string): string | null {
  if (fill.transferDate === transferDate) return fill.year;
  const fixed = String(resolveNblLandValueYears(transferDate).currentYear);
  const refYear = transferDate.slice(0, 4);
  if (Number(fixed) >= Number(refYear)) return fixed;
  const notice = fill.probe?.year === refYear ? fill.probe.notice : fill.year === refYear ? fill.notice : undefined;
  if (notice) return isNoticeAfterReference(notice, transferDate) ? fixed : refYear;
  return null;
}

/** 지금 양도일(`YYYY-MM-DD`)로 직전 토지가액에 적용될 공시연도 — 직전 과세기간 종료일(전년 12.31.) 기준이라 양도연도로 정해진다 */
function applicablePriorYear(fill: CurrentFill, transferDate: string): string {
  if (fill.transferDate === transferDate) return fill.priorYear;
  return String(resolveNblLandValueYears(transferDate).priorYear);
}

/** "YYYYMMDD" → "YYYY.M.D." (`LandPriceLookupField`와 같은 표기) */
const dotDate = (d: string) =>
  d.length === 8 ? `${d.slice(0, 4)}.${parseInt(d.slice(4, 6), 10)}.${parseInt(d.slice(6, 8), 10)}.` : "";

export function NblLandValueAutoFetchButton({
  jibun,
  area,
  ratio,
  transferDate,
  onResult,
  currentValue,
  priorValue,
}: ValueButtonProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [fill, setFill] = useState<CurrentFill | null>(null);

  const disabledReason = !jibun
    ? "자산 소재지(지번)를 먼저 입력하세요"
    : !(area > 0)
      ? "자산의 취득 면적(㎡)을 먼저 입력하세요"
      : !transferDate
        ? "양도일을 먼저 입력하세요"
        : null;

  async function handleFetch() {
    if (disabledReason) return;
    setLoading(true);
    setError(null);
    setInfo(null);
    // fill은 성공할 때만 덮어쓴다 — 실패하면 칸에 앞 조회분이 남으므로 그 경고도 남긴다(`LandPriceLookupField` 실패 분기와 같다)
    try {
      // NBL2611-V6-PU07 — 직전 과세기간 종료일(전년 12.31.) 기준시가의 공시연도. 종전 `curYear - 1`은 1~5월 양도분에 전전년을 채웠다.
      const { priorYear } = resolveNblLandValueYears(transferDate);
      // 당해 = 양도일 현재 공시분 — 양도시 토지 공시지가 칸과 같은 당해분 재조회 판정(결정 5 · `lookupNblCurrentLandPrice`)
      const [cur, prior] = await Promise.all([
        lookupNblCurrentLandPrice(jibun, transferDate),
        lookupLandPrice(jibun, String(priorYear)),
      ]);
      // floor 1회·순서 그대로, 부동소수 1원 과소산정만 제거 (`multiplyByAreaShare` 주석)
      const curVal = multiplyByAreaShare(cur.pricePerSqm, area, ratio);
      const priorVal = multiplyByAreaShare(prior.pricePerSqm, area, ratio);
      onResult(String(curVal), String(priorVal));
      setFill({
        value: curVal,
        year: cur.year,
        notice: cur.announcedDate,
        transferDate,
        probe: cur.probe,
        priorValue: priorVal,
        priorYear: prior.year,
      });
      setInfo(
        `당해 ${cur.year}년 ${cur.pricePerSqm.toLocaleString()}원/㎡ · ` +
          `직전 ${prior.year}년 ${prior.pricePerSqm.toLocaleString()}원/㎡ × ${area}㎡` +
          (ratio !== 1 ? ` × 지분 ${ratio}` : ""),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "조회 실패");
    } finally {
      setLoading(false);
    }
  }

  // 당해분 공시일이 양도일보다 늦으면 양도일 현재 공시되지 않은 공시지가다(§164③ 고시 전 양도 = 직전 기준시가) —
  // 양도시 토지 공시지가 칸(`LandPriceLookupField`)과 같은 판정·같은 취지. 값은 바꾸지 않는다(사용자 결정 2026-11-30).
  // 직전 토지가액은 전년 12.31. 기준이고, 전년 공시분(공시기준일 그 해 1.1.·7.1.)의 법정 공시기한은 그 해 5.31.·10.31.이라
  // (「부동산 가격공시에 관한 법률 시행령」 §21①·§16②1호) 해당 없다.
  // 조회 중에는 앞 조회의 경고를 보이지 않는다.
  const noticeWarning =
    !loading &&
    fill?.notice &&
    (currentValue === undefined || parseAmount(currentValue) === fill.value) &&
    isNoticeAfterReference(fill.notice, transferDate)
      ? `당해 ${fill.year}년분 공시일(${dotDate(fill.notice)})이 양도일(${dotDate(transferDate.replace(/-/g, ""))})보다 늦습니다 — 양도일 현재 공시되지 않은 공시지가입니다.`
      : null;

  // 양도일이 바뀌어 채운 값의 공시연도가 지금 양도일에 적용될 연도와 달라지면 다시 조회를 안내한다 — 양도시 토지 공시지가 칸의
  // 「채운 값은 N년분입니다 — 연도·기준일이 바뀌었으면 다시 조회하세요」와 같은 취지(사용자 결정 2026-11-30). 값은 바꾸지 않는다.
  // 직전 토지가액도 대상이다 — 직전 과세기간 종료일(전년 12.31.) 기준시가라 양도연도가 바뀌면 공시연도가 바뀐다(`resolveNblLandValueYears`).
  // 칸을 직접 고쳤으면 그 칸은 채운 값이 아니라 안내하지 않는다. 조회 중·양도일을 지운 동안(지금 적용될 연도를 정할 수 없다)에는 보이지 않는다.
  const edited = (v: string | undefined, filled: number) => v !== undefined && parseAmount(v) !== filled;
  const staleParts: string[] = [];
  if (!loading && fill && /^\d{4}-\d{2}-\d{2}$/.test(transferDate)) {
    if (!edited(currentValue, fill.value) && applicableCurrentYear(fill, transferDate) !== fill.year) {
      staleParts.push(`당해 토지가액은 ${fill.year}년분`);
    }
    if (!edited(priorValue, fill.priorValue) && applicablePriorYear(fill, transferDate) !== fill.priorYear) {
      staleParts.push(`직전 토지가액은 ${fill.priorYear}년분`);
    }
  }
  const staleNotice = staleParts.length
    ? `채운 ${staleParts.join(", ")} 공시지가로 계산한 값입니다 — 양도일이 바뀌었으면 다시 조회하세요.`
    : null;

  return (
    <div className="space-y-1">
      <button
        type="button"
        onClick={handleFetch}
        disabled={!!disabledReason || loading}
        title={disabledReason ?? undefined}
        className={BTN_CLASS}
      >
        {loading ? "조회 중…" : "🔍 토지가액 자동조회 (당해·직전)"}
      </button>
      {disabledReason && (
        <p className="text-caption text-muted-foreground">{disabledReason}</p>
      )}
      {info && <p className="text-caption text-emerald-700 dark:text-emerald-400">{info}</p>}
      {error && <p className="text-caption text-destructive">{error}</p>}
      {(noticeWarning || staleNotice) && (
        <ToneCard tone="amber">
          {noticeWarning && (
            <p className="text-xs text-amber-700 dark:text-amber-300" data-testid="nbl-land-value-notice-warning">
              {noticeWarning}
            </p>
          )}
          {staleNotice && (
            <p className="text-xs text-amber-700 dark:text-amber-300" data-testid="nbl-land-value-stale-year">
              {staleNotice}
            </p>
          )}
        </ToneCard>
      )}
    </div>
  );
}

// ──────────────────────────────────────────────────
// 도시지역 여부 자동감지 (편입일은 수동)
// ──────────────────────────────────────────────────

interface ZoneButtonProps {
  jibun: string;
  /** 양도일 — 조회 기준연도 (미입력 시 최신 연도) */
  transferDate: string;
}

export function NblUrbanZoneCheckButton({ jibun, transferDate }: ZoneButtonProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ zone?: string; urban: boolean } | null>(null);

  const disabledReason = !jibun ? "자산 소재지(지번)를 먼저 입력하세요" : null;

  async function handleFetch() {
    if (disabledReason) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const year = transferDate
        ? recommendLandPriceYear(transferDate)
        : new Date().getFullYear();
      const r = await lookupLandPrice(jibun, String(year));
      if (!r.zoneName) {
        setError("용도지역 정보를 가져오지 못했습니다");
        return;
      }
      setResult({ zone: r.zoneName, urban: isUrbanZone(r.zoneName) });
    } catch (e) {
      setError(e instanceof Error ? e.message : "조회 실패");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mt-1.5 space-y-1">
      <button
        type="button"
        onClick={handleFetch}
        disabled={!!disabledReason || loading}
        title={disabledReason ?? undefined}
        className={BTN_CLASS}
      >
        {loading ? "조회 중…" : "🔍 도시지역 여부 조회"}
      </button>
      {disabledReason && (
        <p className="text-caption text-muted-foreground">{disabledReason}</p>
      )}
      {error && <p className="text-caption text-destructive">{error}</p>}
      {result && (
        <p className="text-caption text-muted-foreground">
          현재 용도지역: <span className="font-medium text-foreground">{result.zone}</span>
          {" — "}
          {result.urban ? (
            <span className="text-amber-700 dark:text-amber-400">
              도시지역 ✓ 편입일을 확인해 직접 입력하세요 (편입일은 자동조회 불가)
            </span>
          ) : (
            <span className="text-emerald-700 dark:text-emerald-400">
              비도시지역 — 도시편입 유예 대상 아님
            </span>
          )}
        </p>
      )}
    </div>
  );
}
