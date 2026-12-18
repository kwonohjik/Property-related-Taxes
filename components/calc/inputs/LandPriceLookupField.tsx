"use client";

/**
 * 개별공시지가 입력 + Vworld 조회 + 토지기준시가 자동 계산 필드
 *
 * 사용 규칙 (강제):
 *   모든 "개별공시지가 (원/㎡)" 입력 필드는 반드시 이 컴포넌트를 사용한다.
 *   - 기준연도 선택 드롭다운 + Vworld 조회 버튼 (위 행)
 *   - 공시지가 입력 + 면적 × 공시지가 = 토지기준시가 계산 결과 (아래 행)
 *
 * Props:
 *   - pricePerSqm / onPricePerSqmChange: 공시지가 (원/㎡) 값
 *   - area: 해당 토지 면적 (㎡) — 제공 시 토지기준시가 자동 계산
 *   - referenceDate: 기준일 (추천 연도 자동 계산용)
 *   - jibun: 지번 주소 (Vworld 조회 활성화 조건)
 *   - label: 필드 라벨 (기본 "개별공시지가")
 */

import { useState } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { landPriceYearOptions, recommendLandPriceYear } from "@/lib/utils/land-price-year";
import { multiplyByArea } from "@/lib/tax-engine/area-utils";
import { isNoticeAfterReference } from "@/lib/hooks/useStandardPriceLookup";
import { currentYearNoticeDate } from "@/lib/hooks/useStandardPriceLookup";
import type { LandPriceFill } from "@/lib/utils/land-price-year";
import { legacyLdCodeNmOf } from "@/lib/address/legacy-pnu-note";
import { legacyLookupNote } from "@/lib/address/legacy-pnu-note";

/** 마지막 조회 결과 — 칸 아래 「YYYY년분 · 공시일」 표시·경고용(리뷰 G-1) */
interface LookupInfo {
  /** 채운 값 — 칸 값이 이와 다르면(직접 수정·행 이동) 표시하지 않는다 */
  price: number;
  /** 응답 연도(stdrYear) */
  year: string;
  /** 응답 공시일 — NED 실측 형식 "YYYY-MM-DD"(2026-11-30 실호출) */
  announcedDate: string;
  /** 그 응답을 요청한 연도 */
  requestedYear: string;
  /** 조회 당시 칸의 연도(effectiveYear) */
  baseYear: string;
  /** 조회 당시 기준일·수동 여부 — 이후 바뀌면 지금 적용될 연도를 다시 판정해 채운 연도와 비교한다 */
  referenceDate: string;
  manual: boolean;
  /** 자동 모드에서 당해분으로 다시 조회해 채웠는가 */
  upgraded: boolean;
  /** 자동 모드 당해분 확인 조회의 응답(연도·공시일 YYYYMMDD) — 채우지 않았어도 남긴다 */
  probe?: { year: string; announcedDate: string };
  /** 행정구역 개편 전 PNU로 조회됐으면 그 법정동명 */
  legacyLdCodeNm?: string;
}

/** "YYYY-MM-DD" | "YYYYMMDD" → "YYYYMMDD" */
const compactDate = (d: string) => d.replace(/-/g, "");
/** "YYYYMMDD" → "YYYY.M.D." */
const dotDate = (d: string) =>
  d.length === 8 ? `${d.slice(0, 4)}.${parseInt(d.slice(4, 6), 10)}.${parseInt(d.slice(6, 8), 10)}.` : "";

/** 완성된 기준일("YYYY-MM-DD")의 연도 — 미완성이면 "" */
const refYearOf = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d.slice(0, 4) : "");

export interface LandPriceLookupFieldProps {
  /** 공시지가 (원/㎡) 현재 값 */
  pricePerSqm: string;
  /** 공시지가 변경 콜백 */
  onPricePerSqmChange: (v: string) => void;
  /** 토지 면적 (㎡) — 제공 시 토지기준시가 = pricePerSqm × area 자동 표시 */
  area?: number;
  /** 면적 변경 콜백 — 지정 시 공시가격 조회 성공 시 필지면적(lndpclAr)을 빈 칸에 한해 자동 채움 */
  onAreaChange?: (v: string) => void;
  /** 기준일 (양도일 또는 취득일) — 추천 연도 자동 계산 */
  referenceDate?: string;
  /** 지번 주소 — Vworld 조회 활성화 조건 */
  jibun?: string;
  /** 필드 라벨 */
  label?: string;
  /** 부가 hint */
  hint?: string;
  /** 입력 placeholder */
  placeholder?: string;
  /**
   * 조회 연도 고정 — referenceDate 구동 대신 이 연도로 고정한다(선택 불가, 읽기전용 표시).
   * 예: PHD 모달 취득시 pre-2001 = 2001.1.1 기준(§164⑤). effectiveYear·canLookup·조회 연도·Select 표시를 모두 이 값으로 우회.
   */
  fixedYear?: number;
  /** 토지기준시가(③열) 미렌더 — ㎡당 공시지가만 필요한 컨텍스트(면적·토지기준시가 무관)에서 2열로 축소. */
  hideLandStdPrice?: boolean;
  /**
   * 토지기준시가(③열) 표시값의 testid. 한 화면에 취득시·양도시 두 인스턴스가 뜨므로
   * 고정 testid를 박으면 중복된다 — 호출부가 필요할 때만 부여한다.
   */
  landStdPriceTestId?: string;
  /**
   * ㎡당 공시지가 **입력 칸**의 testid. 취득시·양도시 두 인스턴스가 같은 섹션에 공존하면
   * 기본 placeholder("원/㎡")로는 셀렉터가 중복 매칭된다 — 필요할 때만 호출부가 부여한다.
   */
  pricePerSqmTestId?: string;
  /** 검증 오류 → 입력칸 이동 앵커(`validation-jump.ts`) — ㎡당 공시지가 입력 칸에 단다 */
  "data-field"?: string;
  /**
   * 조회로 채울 때 값과 그 조회 기록(채운 연도·실제 공시일)을 함께 받는다 — 지정하면 조회 채움은 `onPricePerSqmChange`
   * 대신 이것으로 온다(호출부가 값·기록을 한 patch로 남긴다 · `landPriceFillPatch`). 직접 입력은 그대로 `onPricePerSqmChange`.
   * 형제 경로가 고정 경계 대신 칸이 실제로 채운 연도를 읽게 하는 출처다(결정 5).
   */
  onLookupFill?: (pricePerSqm: string, fill: LandPriceFill) => void;
}

export function LandPriceLookupField({
  pricePerSqm,
  onPricePerSqmChange,
  area,
  onAreaChange,
  referenceDate,
  jibun,
  label = "개별공시지가 (원/㎡)",
  hint,
  placeholder = "원/㎡",
  fixedYear,
  hideLandStdPrice = false,
  landStdPriceTestId,
  pricePerSqmTestId,
  "data-field": dataField,
  onLookupFill,
}: LandPriceLookupFieldProps) {
  /** 사용자가 고른 연도. "" = 자동(항상 현재 추천 연도를 따른다 — 리뷰 G-2) */
  const [selectedYear, setSelectedYear] = useState("");
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupInfo, setLookupInfo] = useState<LookupInfo | null>(null);

  const options = referenceDate ? landPriceYearOptions(referenceDate) : [];
  const recommendedYear = referenceDate
    ? String(recommendLandPriceYear(referenceDate))
    : "";
  // fixedYear 주입 시 referenceDate 구동을 우회하고 해당 연도로 고정(선택 불가).
  const effectiveYear =
    fixedYear != null ? String(fixedYear) : selectedYear || recommendedYear;
  // 추천 연도를 고른 것은 자동과 같다 — selectedYear에 고정하면 기준일이 바뀌어도 옛 연도가 「(자동)」으로 남는다(G-2)
  const isManual = fixedYear == null && selectedYear !== "";

  function handleYearSelect(value: string | null) {
    if (!value) return;
    setSelectedYear(value === recommendedYear ? "" : value);
  }

  function handleResetToAuto() {
    setSelectedYear("");
  }

  async function fetchLandPrice(year: string) {
    const params = new URLSearchParams({ jibun: jibun ?? "", propertyType: "land", year });
    const res = await fetch(`/api/address/standard-price?${params}`);
    return { res, json: await res.json() };
  }

  async function handleLookup() {
    if (!jibun || !effectiveYear) return;
    setIsLookingUp(true);
    setLookupError(null);
    try {
      const { res, json } = await fetchLandPrice(effectiveYear);
      if (!res.ok || json.error) {
        setLookupError(json.error?.message ?? "조회 실패");
        return;
      }
      if (json.price && json.price > 0) {
        let hit = json;
        let requestedYear = effectiveYear;
        let upgraded = false;
        let probe: LookupInfo["probe"];
        /**
         * 자동 모드 · 앞 연도 추천인데 당해분이 기준일 현재 이미 공시됐으면 당해분을 쓴다(리뷰 G-1 (나)).
         * 고정 경계(5/31)는 근사라 실제 공시일이 빠른 해(예: 2025.4.30.)는 그 사이 기준일에 전년도가 추천된다.
         * 해설 p.33 적용요령 (1)·(2) 「양도·취득·상속·증여일 현재 결정·공시되어 있는 … 가장 가까운 시점에
         * 기 공시된 공시지가」. 응답 공시일 ≤ 기준일로 **확인될 때만** 바꾼다 — 수동 모드는 경고만.
         */
        const refYear = refYearOf(referenceDate);
        if (!isManual && fixedYear == null && refYear && Number(effectiveYear) < Number(refYear)) {
          try {
            const cur = await fetchLandPrice(refYear);
            // 판정은 `StandardPriceInput`(useStandardPriceLookup)과 같은 단일 소스 — 같은 기준일에 같은 연도를 고른다
            const d = currentYearNoticeDate(cur.res.ok, cur.json, refYear);
            if (d) probe = { year: refYear, announcedDate: d };
            if (d && !isNoticeAfterReference(d, referenceDate!)) {
              hit = cur.json;
              requestedYear = refYear;
              upgraded = true;
            }
          } catch { /* 당해분 확인 실패 — 앞 연도 값을 그대로 쓴다 */ }
        }
        if (onLookupFill) {
          onLookupFill(String(hit.price), {
            price: String(hit.price),
            year: String(hit.year ?? "") || requestedYear,
            notice: compactDate(String(hit.announcedDate ?? "")),
            ...(probe ? { probe: { year: probe.year, notice: probe.announcedDate } } : {}),
          });
        } else {
          onPricePerSqmChange(String(hit.price));
        }
        // 면적 자동 채움 — 빈 값일 때만 (조회된 필지면적 lndpclAr, ㎡)
        if (onAreaChange && typeof hit.area === "number" && hit.area > 0 && !(area && area > 0)) {
          onAreaChange(String(hit.area));
        }
        setLookupInfo({
          price: Number(hit.price),
          year: String(hit.year ?? ""),
          announcedDate: String(hit.announcedDate ?? ""),
          requestedYear,
          baseYear: effectiveYear,
          referenceDate: referenceDate ?? "",
          manual: isManual,
          upgraded,
          probe,
          legacyLdCodeNm: legacyLdCodeNmOf(hit),
        });
        setLookupError(null);
      } else {
        setLookupError("해당 연도 공시지가 없음");
      }
    } catch {
      setLookupError("네트워크 오류");
    } finally {
      setIsLookingUp(false);
    }
  }

  // 토지기준시가 = 공시지가(원/㎡) × 면적(㎡)
  const numericPrice = parseAmount(pricePerSqm);
  const landStdPrice =
    numericPrice > 0 && area && area > 0
      ? multiplyByArea(numericPrice, area)
      : null;

  const canLookup = !!jibun && !!effectiveYear;

  // 조회 정보 — 칸 값이 조회값 그대로일 때만(직접 고쳤으면 그 값의 연도·공시일이 아니다)
  const info = lookupInfo && lookupInfo.year && lookupInfo.price === numericPrice ? lookupInfo : null;
  const infoNotice = info ? compactDate(info.announcedDate) : "";
  /**
   * 지금 조회하면 채워질 연도(리뷰 G-1 보정) — 조회 당시 칸 연도만 비교하면 당해분으로 채운 뒤 기준일이
   * 6월로 가도 오경고하고, 앞 연도를 둔 뒤 기준일이 당해 공시일을 넘어도 경고가 없었다.
   * 조회 입력(연도·기준일·수동)이 그대로면 채운 연도 그대로. 자동 모드에서 앞 연도 추천 구간이면 그 해(기준일 연도) 분의
   * 확인된 공시일 = 당해분 확인 조회(probe)가 그 해 분이면 그 공시일, 아니면 채운 값이 그 해 분일 때 그 실제 공시일로 판정하고,
   * 모르면 null(→ 다시 조회 안내). 다시 조회해도 그 해 분 응답을 같은 규칙(`currentYearNoticeDate`·`isNoticeAfterReference`)으로
   * 판정하므로 결과가 같다 — 비사업용 토지 당해 토지가액 버튼(`NblLandAutoFetch` `applicableCurrentYear`)과 같은 규칙(사용자 결정 2026-12-01).
   */
  let applicableYear: string | null = info?.year ?? null;
  /** 지금 기준일로도 앞 연도 추천 대신 당해분이 적용되는가 — 연도 칸 표시용 */
  let currentYearApplies = info?.upgraded ?? false;
  if (info && (info.baseYear !== effectiveYear || info.referenceDate !== (referenceDate ?? "") || info.manual !== isManual)) {
    const refYear = refYearOf(referenceDate);
    currentYearApplies = false;
    if (isManual || fixedYear != null || !refYear || Number(effectiveYear) >= Number(refYear)) {
      applicableYear = effectiveYear;
    } else {
      const notice =
        info.probe?.year === refYear
          ? info.probe.announcedDate
          : currentYearNoticeDate(true, { price: info.price, year: info.year, announcedDate: info.announcedDate }, refYear);
      if (notice) {
        currentYearApplies = !isNoticeAfterReference(notice, referenceDate!);
        applicableYear = currentYearApplies ? refYear : effectiveYear;
      } else {
        applicableYear = null;
      }
    }
  }
  // 당해분이 적용되는 동안 연도 칸도 채운 연도를 보인다(앞 연도 「(자동)」으로 보이던 표시 결함) — 5/31 뒤 채운 당해분을 옮긴 때도 같다
  const shownYear = !isManual && info && currentYearApplies && applicableYear === info.year ? info.year : effectiveYear;
  const lookupWarnings: string[] = [];
  if (info) {
    if (info.year !== info.requestedYear) {
      lookupWarnings.push(`${info.requestedYear}년분을 요청했으나 ${info.year}년분이 조회되었습니다 — 연도를 확인하세요.`);
    }
    if (referenceDate && isNoticeAfterReference(infoNotice, referenceDate)) {
      lookupWarnings.push(
        `공시일(${dotDate(infoNotice)})이 기준일(${dotDate(compactDate(referenceDate))})보다 늦습니다 — 기준일 현재 공시되지 않은 공시지가입니다.`,
      );
    }
    if (applicableYear !== info.year) {
      lookupWarnings.push(`채운 값은 ${info.year}년분입니다 — 연도·기준일이 바뀌었으면 다시 조회하세요.`);
    }
  }

  const yearBadge = fixedYear != null ? null : isManual ? (
    <span className="flex items-center gap-1">
      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-micro font-medium text-amber-700">
        수동
      </span>
      <button
        type="button"
        onClick={handleResetToAuto}
        className="text-micro text-primary underline underline-offset-2 hover:no-underline"
      >
        ↻ 자동
      </button>
    </span>
  ) : effectiveYear ? (
    <span className="rounded bg-green-100 px-1.5 py-0.5 text-micro font-medium text-green-800">
      자동
    </span>
  ) : null;

  return (
    // 컴팩트 3열 — 공시지가 연도(Select+조회 인라인) | 개별공시지가 | 토지기준시가
    // (ThreePointStandardPriceInput PointBlock 레이아웃과 통일)
    <div className={`grid grid-cols-1 gap-2 ${hideLandStdPrice ? "sm:grid-cols-2" : "sm:grid-cols-3"}`}>
      {/* ① 공시지가 연도 — Select + 조회 버튼 인라인 */}
      <FieldCard label="공시지가 연도" badge={yearBadge} stacked>
        {/* 연도 칸이 8rem보다 좁아지면 조회 버튼이 아래 줄로 내려간다 — 한 줄로 묶으면 값이 잘리거나 화살표·버튼이 카드 밖으로 밀린다.
            최소 폭은 카드 폭을 넘지 않는다(중첩이 깊은 화면은 375에서 카드가 125px). */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex-1 min-w-[min(8rem,100%)]">
            <Select
              value={effectiveYear}
              onValueChange={handleYearSelect}
              disabled={fixedYear != null || !referenceDate}
            >
              <SelectTrigger className="h-9 w-full">
                <span>
                  {fixedYear != null
                    ? `${fixedYear}년 (기준)`
                    : shownYear
                      ? `${shownYear}년${!isManual ? " (자동)" : ""}`
                      : "기준일 미입력"}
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
            className="h-9 shrink-0 rounded-md border border-border bg-background px-3 text-xs font-medium hover:bg-muted/60 disabled:opacity-40 transition-colors"
          >
            {isLookingUp ? "조회 중…" : "공시지가 조회"}
          </button>
        </div>
        {lookupError && (
          <p className="mt-1 text-xs text-destructive">{lookupError}</p>
        )}
        {info && (
          <p className="mt-1 text-xs text-muted-foreground" data-testid="land-price-lookup-info">
            {info.year}년분{infoNotice.length === 8 ? ` · 공시일 ${dotDate(infoNotice)}` : ""}
            {info.upgraded && " — 기준일 현재 당해분이 공시되어 있어 당해분을 채웠습니다."}
            {info.legacyLdCodeNm && ` — ${legacyLookupNote(info.legacyLdCodeNm)}`}
          </p>
        )}
        {lookupWarnings.length > 0 && (
          <p className="mt-1 text-xs text-amber-700 dark:text-amber-400" data-testid="land-price-lookup-warning">
            {lookupWarnings.join(" ")}
          </p>
        )}
      </FieldCard>

      {/* ② 개별공시지가 */}
      <FieldCard label={label} hint={hint} unit="원/㎡" stacked>
        <CurrencyInput
          label=""
          value={pricePerSqm}
          onChange={onPricePerSqmChange}
          placeholder={placeholder}
          hideUnit
          data-testid={pricePerSqmTestId}
          data-field={dataField}
        />
      </FieldCard>

      {/* ③ 토지기준시가 (자동 계산) — hideLandStdPrice 시 미렌더(㎡당 공시지가만 필요한 컨텍스트) */}
      {!hideLandStdPrice && (
        <FieldCard
          label="토지기준시가"
          hint={area ? `${area.toFixed(2)}㎡ × 공시지가` : "면적 입력 후 자동 계산"}
          unit="원"
          stacked
        >
          <div
            className="flex h-9 items-center rounded-md border border-input bg-muted/40 px-3 text-sm tabular-nums text-muted-foreground"
            data-testid={landStdPriceTestId}
          >
            {landStdPrice !== null
              ? landStdPrice.toLocaleString("ko-KR")
              : <span className="text-muted-foreground text-xs">면적 입력 후 자동 계산</span>}
          </div>
        </FieldCard>
      )}
    </div>
  );
}
