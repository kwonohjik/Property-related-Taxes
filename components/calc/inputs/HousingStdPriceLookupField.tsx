"use client";

/**
 * 주택 기준시가(공동/개별주택 공시가격) 입력 + Vworld 자동조회 필드.
 *
 * LandPriceLookupField의 주택판. **핵심 차이**:
 *   - 주택 응답 `price`는 **총 공시가격(원, 총액)** — LandPriceLookupField의 `원/㎡ × 면적` 로직을
 *     답습하지 않고 price를 **직접 세팅**한다(면적곱 금지 — 가액 과대 버그 방지).
 *   - propertyType=housing → route가 공동주택(pblntfPc) 우선 → 개별주택(housePc) 자동 fallback.
 *     응답 priceType(apart/indvd)으로 공동/개별 배지 표시.
 *   - 주소검색은 **컴포넌트 외부**(부모가 렌더) — `jibun` string prop만 주입(LandPriceLookupField 패턴).
 *
 * 사용처: 임대개시일 기준시가(RentalUnitCard) · §161① 3시점 기준시가(RentalHousingExceptionSection).
 */

import { useState } from "react";
import { useRef } from "react";
import { useEffect } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { housingPriceYearOptions, recommendHousingPriceYear } from "@/lib/utils/land-price-year";
import { currentYearNoticeDate } from "@/lib/hooks/useStandardPriceLookup";
import { isNoticeAfterReference } from "@/lib/hooks/useStandardPriceLookup";

/** 마지막 조회로 채운 값 — 연도 칸 표시·미고시 경고용(`LandPriceLookupField` LookupInfo의 주택판) */
interface FilledInfo {
  /** 채운 값 — 칸 값이 이와 다르면(직접 수정) 표시·경고하지 않는다 */
  value: string;
  /** 채운 값의 연도 */
  year: string;
  /** 채운 값의 실제 공시일(YYYYMMDD) — 추정·미상이면 "" */
  notice: string;
  /** 조회 당시 기준일 */
  referenceDate: string;
  /** 자동 모드에서 당해분으로 다시 조회해 채웠는가 */
  upgraded: boolean;
}

/** "YYYYMMDD" → "YYYY.M.D." */
const dotDate = (d: string) =>
  d.length === 8 ? `${d.slice(0, 4)}.${parseInt(d.slice(4, 6), 10)}.${parseInt(d.slice(6, 8), 10)}.` : "";

export interface HousingStdPriceLookupFieldProps {
  /** 기준시가 필드 라벨 */
  label: string;
  /** 현재 값 (원, 총액 문자열) */
  value: string;
  /** 값 변경 콜백 */
  onChange: (v: string) => void;
  /** 지번 주소 — 조회 활성화 조건(외부 주입, 컴포넌트 미내장) */
  jibun?: string;
  /** 공동주택 동(예: "324") — 지정 시 해당 세대 공시가격만 조회(임의 세대 반환 방지) */
  dong?: string;
  /** 공동주택 호(예: "1004") — 지정 시 해당 세대 공시가격만 조회 */
  ho?: string;
  /** 기준일 — 추천 연도 자동 계산 (임대 시작일·D_prior·취득일·양도일 등) */
  referenceDate?: string;
  required?: boolean;
  hint?: string;
  /** 조회 성공 시 해당 세대 전용면적(㎡) 전달 — 면적 자동채움용(공동주택 응답에만 존재). */
  onExclusiveArea?: (areaSqm: number) => void;
  /** E2E 셀렉터 prefix */
  testidPrefix: string;
  /** 검증 오류 → 입력칸 이동 앵커(`data-field`) — 기준시가 금액 칸에 단다(오류를 누르면 금액 칸에 커서). 검증의 `ValidationIssue.field`와 같은 값 */
  "data-field"?: string;
}

export function HousingStdPriceLookupField({
  label,
  value,
  onChange,
  jibun,
  dong,
  ho,
  referenceDate,
  required = false,
  hint,
  onExclusiveArea,
  testidPrefix,
  "data-field": dataField,
}: HousingStdPriceLookupFieldProps) {
  const [selectedYear, setSelectedYear] = useState("");
  const [isManual, setIsManual] = useState(false);
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [priceType, setPriceType] = useState<string | null>(null);
  const [filled, setFilled] = useState<FilledInfo | null>(null);
  /**
   * 조회 순번 — 조회를 시작할 때와 기준일이 바뀔 때 올린다. await 뒤 순번이 바뀌었으면 그 응답은 옛 기준일로 받은
   * 것이라 칸에 채우지 않는다(`useStandardPriceLookup` seqRef·invalidate와 같은 처리 — 같은 기준일에 두 주택 위젯이
   * 같은 결과를 내도록 · 결정 4). store가 아니라 ref만 올린다.
   */
  const seqRef = useRef(0);
  useEffect(() => {
    seqRef.current += 1;
  }, [referenceDate]);

  // 주택가격은 4/30까지 공시 — 토지용(5/31) 추천을 쓰면 5월 기준일에 전년도가 「자동」으로 잡힌다 (US-32)
  const options = referenceDate ? housingPriceYearOptions(referenceDate) : [];
  const recommendedYear = referenceDate ? String(recommendHousingPriceYear(referenceDate)) : "";
  const effectiveYear = selectedYear || recommendedYear;
  const canLookup = !!jibun && !!effectiveYear;

  function handleYearSelect(v: string | null) {
    if (!v) return;
    setSelectedYear(v);
    setIsManual(v !== recommendedYear);
  }
  function handleResetToAuto() {
    setSelectedYear(recommendedYear);
    setIsManual(false);
  }

  async function fetchHousingPrice(year: string) {
    const params = new URLSearchParams({ jibun: jibun ?? "", propertyType: "housing", year });
    if (dong) params.set("dong", dong);
    if (ho) params.set("ho", ho);
    const res = await fetch(`/api/address/standard-price?${params}`);
    return { res, json: await res.json() };
  }

  async function handleLookup() {
    if (!jibun || !effectiveYear) return;
    const seq = ++seqRef.current;
    setIsLookingUp(true);
    setLookupError(null);
    try {
      const { res, json: first } = await fetchHousingPrice(effectiveYear);
      if (!res.ok || first.error) {
        setLookupError(first.error?.message ?? "조회 실패");
        return;
      }
      if (first.price && first.price > 0) {
        let json = first;
        let filledYear = effectiveYear;
        let upgraded = false;
        /**
         * 자동 모드 · 앞 연도 추천인데 당해분이 기준일 현재 이미 공시됐으면 당해분을 쓴다(결정 4 — 결정 2 토지와 같은 처리).
         * 고정 경계(4/30, 결정 3)는 법정기한일 뿐이라 실제 공시일이 이른 해(예: 4/28)는 그 사이 기준일에 전년도가 추천된다.
         * `StandardPriceInput` 주택 칸(useStandardPriceLookup)과 같은 판정(`currentYearNoticeDate`) — 같은 기준일에 같은
         * 연도를 고른다. 개별주택 추정 공시일은 확인 불가라 바꾸지 않는다. 수동 모드는 고른 연도 그대로(경고만).
         */
        const refYear = referenceDate && /^\d{4}-\d{2}-\d{2}$/.test(referenceDate) ? referenceDate.slice(0, 4) : "";
        if (!isManual && refYear && Number(effectiveYear) < Number(refYear)) {
          try {
            const cur = await fetchHousingPrice(refYear);
            const d = currentYearNoticeDate(cur.res.ok, cur.json, refYear);
            if (d && !isNoticeAfterReference(d, referenceDate!)) {
              json = cur.json;
              filledYear = refYear;
              upgraded = true;
            }
          } catch { /* 당해분 확인 실패 — 앞 연도 값을 그대로 쓴다 */ }
        }
        if (seq !== seqRef.current) {
          setLookupError("조회하는 사이 기준일이 바뀌어 결과를 채우지 않았습니다 — 다시 조회하세요.");
          return;
        }
        // ⚠️ 총액(원) 직접 세팅 — 면적곱 금지 (주택 공시가격은 총액)
        onChange(String(json.price));
        setFilled({
          value: String(json.price),
          year: String(json.year ?? "") || filledYear,
          notice: json.announcedDateEstimated ? "" : String(json.announcedDate ?? "").replace(/-/g, ""),
          referenceDate: referenceDate ?? "",
          upgraded,
        });
        setPriceType(json.priceType ?? null);
        setLookupError(null);
        // 공동주택 응답의 전용면적(㎡) 전달 — 면적 자동채움(있을 때만).
        if (typeof json.exclusiveArea === "number" && json.exclusiveArea > 0) {
          onExclusiveArea?.(json.exclusiveArea);
        }
      } else {
        setLookupError("해당 연도 공시가격 없음");
      }
    } catch {
      setLookupError("네트워크 오류");
    } finally {
      setIsLookingUp(false);
    }
  }

  // 칸 값이 조회값 그대로일 때만 조회 정보를 쓴다(직접 고쳤으면 그 값의 연도·공시일이 아니다)
  const info = filled && filled.value === value ? filled : null;
  // 당해분으로 채운 동안(같은 기준일) 연도 칸도 채운 연도를 보인다 — `LandPriceLookupField` shownYear와 같은 처리
  const shownYear = !isManual && info?.upgraded && info.referenceDate === (referenceDate ?? "") ? info.year : effectiveYear;
  // 채운 값의 실제 공시일이 기준일보다 늦으면(기준일 현재 미공시) 경고만 — 수동으로 고른 연도도 그대로 둔다
  const noticeAfterReference = !!info && !!referenceDate && isNoticeAfterReference(info.notice, referenceDate);

  const priceTypeLabel =
    priceType === "apart_housing_price" ? "공동주택" : priceType === "indvd_housing_price" ? "개별주택" : null;

  const yearBadge = isManual ? (
    <span className="flex items-center gap-1">
      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-micro font-medium text-amber-700">수동</span>
      <button
        type="button"
        onClick={handleResetToAuto}
        className="text-micro text-primary underline underline-offset-2 hover:no-underline"
      >
        ↻ 자동
      </button>
    </span>
  ) : effectiveYear ? (
    <span className="rounded bg-green-100 px-1.5 py-0.5 text-micro font-medium text-green-800">자동</span>
  ) : null;

  return (
    <div className="space-y-1.5" data-testid={`${testidPrefix}-root`}>
      {/* 묶음 라벨 — 두 필드(공시가격 연도 + 기준시가) 공통 헤더 */}
      <div className="flex items-start gap-1 text-sm font-medium">
        {required && (
          <span className="text-destructive" aria-hidden>
            *
          </span>
        )}
        <span className="leading-tight">{label}</span>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {/* ① 공시가격 연도 — Select + 조회 버튼 인라인 */}
      <FieldCard label="공시가격 연도" badge={yearBadge} stacked>
        <div className="flex items-center gap-2">
          <div className="flex-1 min-w-0">
            <Select value={shownYear} onValueChange={handleYearSelect} disabled={!referenceDate}>
              <SelectTrigger className="h-9 w-full" data-testid={`${testidPrefix}-year-select`}>
                <span>
                  {shownYear ? `${shownYear}년${!isManual ? " (자동)" : ""}` : "기준일 미입력"}
                </span>
              </SelectTrigger>
              <SelectContent>
                {options.map((opt) => (
                  <SelectItem key={opt.year} value={String(opt.year)}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <button
            type="button"
            onClick={handleLookup}
            disabled={!canLookup || isLookingUp}
            data-testid={`${testidPrefix}-lookup-btn`}
            className="h-9 shrink-0 rounded-md border border-border bg-background px-3 text-xs font-medium hover:bg-muted/60 disabled:opacity-40 transition-colors"
          >
            {isLookingUp ? "조회 중…" : "공시가격 조회"}
          </button>
        </div>
        {lookupError ? (
          <p className="mt-1 text-xs text-destructive" data-testid={`${testidPrefix}-status`}>
            {lookupError}
          </p>
        ) : !jibun ? (
          <p className="mt-1 text-caption text-muted-foreground">지번 주소 입력 후 조회 가능합니다.</p>
        ) : null}
        {info?.upgraded && shownYear === info.year && (
          <p className="mt-1 text-caption text-muted-foreground" data-testid={`${testidPrefix}-upgraded`}>
            기준일 현재 {info.year}년분이 공시되어 있어({dotDate(info.notice)}) {info.year}년분을 채웠습니다.
          </p>
        )}
        {noticeAfterReference && (
          <p className="mt-1 text-caption text-amber-700 dark:text-amber-300" data-testid={`${testidPrefix}-notice-after-ref`}>
            공시일({dotDate(info!.notice)})이 기준일({dotDate(referenceDate!.replace(/-/g, ""))})보다 늦습니다 — 기준일 현재 공시되지 않은 공시가격입니다.
          </p>
        )}
      </FieldCard>

      {/* ② 기준시가 (총액, 원) — 조회 결과 직접 세팅·수동수정 가능 */}
      <FieldCard
        label="기준시가"
        hint={hint}
        unit="원"
        badge={
          priceTypeLabel ? (
            <span
              className="rounded bg-emerald-100 px-1.5 py-0.5 text-micro font-medium text-emerald-700"
              data-testid={`${testidPrefix}-pricetype-badge`}
            >
              {priceTypeLabel}
            </span>
          ) : null
        }
        stacked
      >
        <div data-testid={`${testidPrefix}-price-input`}>
          {/* 앵커는 금액 칸에 단다 — 묶음 루트에 달면 입력칸 이동이 첫 포커스 요소(공시가격 연도 선택)로 간다. `LandPriceLookupField`와 같은 규약 */}
          <CurrencyInput label="" value={value} onChange={onChange} hideUnit data-field={dataField} />
        </div>
      </FieldCard>
      </div>
    </div>
  );
}
