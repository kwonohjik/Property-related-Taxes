"use client";

/**
 * StandardPriceInput — 공시가격 입력 공용 컴포넌트
 *
 * - 토지·비주거건물: 단가(원/㎡) + 면적(㎡) → 총액(원) 자동계산 (isAreaMode)
 * - 주택(단독·공동):  총액 직접 입력
 *
 * 엔진에는 항상 총액(totalPrice)만 전달된다.
 * API 스키마 변경 없음.
 */

import { useEffect, useState } from "react";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { cn } from "@/lib/utils";
import { useStandardPriceLookup, getDefaultPriceYear, isNoticeAfterReference } from "@/lib/hooks/useStandardPriceLookup";
import { multiplyByArea } from "@/lib/tax-engine/area-utils";

export type PriceSource = "lookup" | "manual" | "lookup-edited";

interface Props {
  /**
   * 자산 종류 — 토지·비주거건물은 단가+면적 모드(isAreaMode=true),
   * 주택(단독·공동)은 총액 직접 입력 모드
   */
  propertyKind: "land" | "building_non_residential" | "house_individual" | "house_apart";
  /** 기준시가 총액 (원) — 엔진에 전달되는 실제 값 */
  totalPrice: string;
  onTotalPriceChange: (v: string) => void;
  /** ㎡당 단가 (원/㎡) — land/building_non_residential 전용 */
  pricePerSqm?: string;
  onPricePerSqmChange?: (v: string) => void;
  /** 면적 (㎡) — land/building_non_residential 전용 */
  area?: string;
  onAreaChange?: (v: string) => void;
  /** 지번 주소 (공시가격 자동 조회용) */
  jibun?: string;
  /** 선택한 동(예: "201동") — 공동주택 조회 시 세대 식별. 미전달 시 건물 임의 세대 반환 */
  dong?: string;
  /** 선택한 호(예: "3204") — 공동주택 조회 시 세대 식별. 미전달 시 건물 임의 세대 반환 */
  ho?: string;
  /** true면 공동주택이 세대 하나로 정해지지 않을 때 임의 세대 가격을 채우지 않고 동·호 입력을 안내한다. 기본 false */
  requireUnit?: boolean;
  /** 기준일 (양도일·취득일·과세기준일 등) — 조회 연도 기본값 계산에 사용 */
  referenceDate?: string;
  label?: string;
  /** 면적 입력 라벨 커스텀 (기본 "면적 (㎡)"). land/building_non_residential area-mode 전용. */
  areaLabel?: string;
  /** label을 시각적으로 숨기고 input aria-label로만 노출 (getByLabel·접근성). 기본 false */
  hideLabel?: boolean;
  hint?: string;
  required?: boolean;
  /** false이면 조회 버튼 영역 숨김 (기본 true) */
  enableLookup?: boolean;
  /** true이면 ㎡당 단가 입력을 비활성화 (1990.8.30 이전 취득 토지 — 토지등급 환산 자동 산정). 기본 false */
  pricePerSqmDisabled?: boolean;
  /** true이면 단가×면적 area-mode를 끄고 총액 직접 입력만 노출 (단가 산정 불가 자산 — 건물 기준시가 등). 기본 false */
  forceTotalMode?: boolean;
  /** 이력 저장용 출처 추적 (UI 미노출) */
  onSourceChange?: (source: PriceSource) => void;
  /** 조회 연도 강제 고정 (1990 이전 등) */
  forceYear?: string;
  /** 조회 성공 시 콜백 — 조회 연도·가격 전달 (직전연도 자동 조회 등 연계용) */
  onLookupSuccess?: (info: { year: string; price: number }) => void;
  /** true이면 단가칸을 넓히고(40%) 면적을 좁힘(20%) + 단가 라벨 단축 — 반폭 레이아웃(2-col) 줄바꿈 방지. 기본 false */
  unitPriceWide?: boolean;
  /** 검증 오류 → 입력칸 이동 앵커 — 총액 칸에 단다(조회 버튼·단가 칸이 아니라) */
  "data-field"?: string;
  /** 같은 앵커 — 면적 칸(`area`를 넘긴 단가×면적 모드) */
  fieldArea?: string;
  /** 같은 앵커 — ㎡당 단가 칸(`area`를 넘긴 단가×면적 모드) */
  fieldPricePerSqm?: string;
}

/**
 * propertyKind를 훅용 propertyType으로 변환
 */
function toPropertyType(kind: Props["propertyKind"]): string {
  return kind === "house_individual" || kind === "house_apart" ? "housing" : "land";
}

export function StandardPriceInput({
  propertyKind,
  totalPrice,
  onTotalPriceChange,
  pricePerSqm,
  onPricePerSqmChange,
  area,
  onAreaChange,
  jibun,
  dong,
  ho,
  requireUnit = false,
  referenceDate,
  label,
  areaLabel,
  hideLabel = false,
  hint,
  required = false,
  enableLookup = true,
  pricePerSqmDisabled = false,
  forceTotalMode = false,
  onSourceChange,
  forceYear,
  onLookupSuccess,
  unitPriceWide = false,
  "data-field": dataField,
  fieldArea,
  fieldPricePerSqm,
}: Props) {
  const isAreaMode =
    !forceTotalMode &&
    (propertyKind === "land" || propertyKind === "building_non_residential");
  const propertyType = toPropertyType(propertyKind);

  // 면적은 totalPrice(단가×면적) 계산 입력일 뿐 — 엔진엔 총액만 전달된다.
  // 호출부가 area/onAreaChange를 제어하지 않으면 내부 state로 관리(uncontrolled fallback).
  const [internalArea, setInternalArea] = useState("");
  const areaValue = area ?? internalArea;
  // 단가도 동일 uncontrolled fallback — 호출부가 pricePerSqm/onPricePerSqmChange를 제어하지 않아도
  // 조회·수동입력 단가가 칸에 표시되고 단가×면적 총액 자동계산이 동작하게 한다.
  const [internalPricePerSqm, setInternalPricePerSqm] = useState("");
  const pricePerSqmValue = pricePerSqm ?? internalPricePerSqm;

  const { loading, msg, year, setYear, yearOptions, announcedLabel, noticeDate, lastAreaRef, lastYearRef, lookup, invalidate } =
    useStandardPriceLookup(propertyType);

  // 조회된 공시가격의 실제 고시일이 평가기준일보다 늦으면(= 평가기준일 시점 미고시) 경고.
  // 실측 데이터 없이 한 번의 조회로 공시연도 과대선택을 정확히 검증한다.
  const noticeAfterReference =
    msg?.kind === "ok" && isNoticeAfterReference(noticeDate, referenceDate ?? "");

  // 기준일이 바뀌면 조회 연도 자동 갱신 (forceYear 우선) — 진행 중 조회의 응답은 버린다(옛 기준일로 받은 값·연도가
  // 새 기준일로 정한 연도를 덮지 않게 · 훅 `invalidate`).
  useEffect(() => {
    invalidate();
    if (forceYear) {
      setYear(forceYear);
    } else {
      setYear(getDefaultPriceYear(referenceDate ?? "", propertyType));
    }
  }, [referenceDate, propertyType, forceYear, setYear, invalidate]);

  // ── 단가 변경 → 총액 자동계산 ──────────────────────────────────
  function handlePricePerSqmChange(v: string) {
    if (onPricePerSqmChange) onPricePerSqmChange(v);
    else setInternalPricePerSqm(v);
    const sqm = parseFloat(v.replace(/,/g, "") || "0");
    const areaNum = parseFloat(areaValue.replace(/,/g, "") || "0");
    if (sqm > 0 && areaNum > 0) {
      const computed = String(multiplyByArea(sqm, areaNum));
      onTotalPriceChange(computed);
      onSourceChange?.("manual");
    }
  }

  // ── 면적 변경 → 총액 자동계산 ──────────────────────────────────
  function handleAreaChange(v: string) {
    if (onAreaChange) onAreaChange(v);
    else setInternalArea(v);
    const areaNum = parseFloat(v || "0");
    const sqm = parseFloat(pricePerSqmValue.replace(/,/g, "") || "0");
    if (sqm > 0 && areaNum > 0) {
      const computed = String(multiplyByArea(sqm, areaNum));
      onTotalPriceChange(computed);
      onSourceChange?.("manual");
    }
  }

  // ── 총액 수동 편집 ───────────────────────────────────────────────
  function handleTotalPriceChange(v: string) {
    onTotalPriceChange(v);
    onSourceChange?.("lookup-edited");
  }

  // ── 조회 버튼 클릭 ─────────────────────────────────────────────
  async function handleLookup() {
    // 자동 모드(기준일로 정한 연도 그대로)면 당해분 재조회(리뷰 G-1 (나) — `LandPriceLookupField`와 같은 처리).
    // 토지(결정 2)·주택(결정 4 — 경계 4/30, `HousingStdPriceLookupField`와 같은 판정) 모두. 추정 공시일(개별주택
    // pblntfDe 없음)은 확인 불가라 바꾸지 않는다(`currentYearNoticeDate`). 수동(연도를 바꿨거나 forceYear)이면 고른 연도 그대로 — 경고만.
    const isAuto = !forceYear && year === getDefaultPriceYear(referenceDate ?? "", propertyType);
    const price = await lookup({
      jibun: jibun ?? "", propertyType, year, dong, ho, requireUnit,
      currentYearIfPublishedBy: isAuto ? referenceDate : undefined,
    });
    if (price === null) return;

    if (isAreaMode) {
      // 단가 저장 (controlled면 콜백, uncontrolled면 내부 state)
      if (onPricePerSqmChange) onPricePerSqmChange(String(price));
      else setInternalPricePerSqm(String(price));
      // 면적 자동 채움 — 빈 칸일 때만(사용자 입력 보호). 조회된 필지면적(lndpclAr, ㎡).
      let areaNum = parseFloat(areaValue.replace(/,/g, "") || "0");
      const fetchedArea = lastAreaRef.current;
      if (!(areaNum > 0) && fetchedArea && fetchedArea > 0) {
        if (onAreaChange) onAreaChange(String(fetchedArea));
        else setInternalArea(String(fetchedArea));
        areaNum = fetchedArea;
      }
      // 면적이 있으면 총액 자동계산
      if (areaNum > 0) {
        onTotalPriceChange(String(multiplyByArea(price, areaNum)));
      }
    } else {
      // 주택: 총액 직접 저장
      onTotalPriceChange(String(price));
    }
    onSourceChange?.("lookup");
    onLookupSuccess?.({ year: lastYearRef.current || year, price });
  }

  const showLookupArea = enableLookup;

  // ── 단가·면적이 모두 입력된 경우만 힌트 표시 ─────────────────────
  const autoCalcHint =
    isAreaMode &&
    parseFloat(pricePerSqmValue.replace(/,/g, "") || "0") > 0 &&
    parseFloat(areaValue.replace(/,/g, "") || "0") > 0
      ? "단가 × 면적 자동계산"
      : undefined;

  const effectiveHint = autoCalcHint ?? hint;

  // 총액칸 라벨 — 단가·면적칸과 같은 라벨 높이를 확보해 3칸 input을 같은 라인에 정렬한다.
  // 호출부가 label=""(빈 라벨)을 주면 라벨 줄이 붕괴해 총액 input만 위로 뜨므로,
  // area-mode 넓은 레이아웃(unitPriceWide)에서는 빈 라벨을 "금액 (원)"으로 보정한다.
  const totalPriceLabel =
    label === undefined
      ? "공시가격 총액 (원)"
      : label === "" && unitPriceWide
        ? "금액 (원)"
        : label;

  return (
    <div className="space-y-2">
      {/* 연도 선택 + 조회 버튼 */}
      {showLookupArea && (
        <div className="flex items-center gap-2">
          <select
            value={year}
            onChange={(e) => setYear(e.target.value)}
            className="border rounded-md px-2 py-1.5 text-sm bg-background"
          >
            {yearOptions.map((y) => (
              <option key={y} value={y}>
                {y}년
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleLookup}
            disabled={loading}
            className="px-3 py-1.5 rounded-md text-sm border border-border bg-background hover:bg-muted disabled:opacity-50 transition-colors"
          >
            {loading ? "조회 중…" : "공시가격 조회"}
          </button>
        </div>
      )}

      {/* 단가 + 면적 + 총액 — 1행 (isAreaMode). 단가·면적은 좁게(각 1/4), 총액은 넓게(2/4).
          상단 정렬(items-start): 라벨이 한 줄로 높이가 같아 세 입력칸이 같은 라인에 오고,
          총액 아래 hint(자동계산 안내)가 입력칸 정렬을 밀어올리지 않게 한다. */}
      {isAreaMode ? (
        <div className={cn("grid items-start gap-3", unitPriceWide ? "grid-cols-5" : "grid-cols-4")}>
          <div className={unitPriceWide ? "col-span-2" : undefined}>
            <CurrencyInput
              label={unitPriceWide ? "㎡당 단가" : "㎡당 단가 (원/㎡)"}
              data-field={fieldPricePerSqm}
              value={pricePerSqmValue}
              onChange={handlePricePerSqmChange}
              placeholder={pricePerSqmDisabled ? "토지등급 환산 자동" : "공시지가 단가"}
              disabled={pricePerSqmDisabled}
            />
          </div>
          <div className="space-y-1.5" data-field={fieldArea}>
            <label className="block text-sm font-medium">{areaLabel ?? "면적 (㎡)"}</label>
            <input
              type="number"
              step="0.01"
              min={0}
              value={areaValue}
              onChange={(e) => handleAreaChange(e.target.value)}
              placeholder="면적 입력"
              className="w-full border rounded-md px-3 py-2 text-sm bg-background"
            />
          </div>
          <div className="col-span-2">
            <CurrencyInput
              label={totalPriceLabel}
              hideLabel={hideLabel}
              data-field={dataField}
              value={totalPrice}
              onChange={handleTotalPriceChange}
              required={required}
              hint={effectiveHint}
            />
          </div>
        </div>
      ) : (
        /* 주택 등 — 단가·면적 없이 총액 직접 입력 (전폭) */
        <CurrencyInput
          label={label ?? "공시가격 (원)"}
          hideLabel={hideLabel}
          data-field={dataField}
          value={totalPrice}
          onChange={handleTotalPriceChange}
          required={required}
          hint={effectiveHint}
        />
      )}

      {/* 조회 결과 메시지 */}
      {msg && (
        <p
          className={cn(
            "text-xs",
            msg.kind === "ok"
              ? "text-green-700 dark:text-green-400"
              : "text-destructive",
          )}
        >
          {msg.text}
        </p>
      )}

      {/* 실제 고시일 표시 (조회 성공 시) */}
      {msg?.kind === "ok" && announcedLabel && (
        <p className="text-xs text-muted-foreground">{announcedLabel}</p>
      )}

      {/* 평가기준일 경계 경고 — 선택 공시연도가 평가기준일 시점에 미고시 */}
      {noticeAfterReference && (
        <p className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/20 rounded px-2 py-1">
          ⚠️ 평가기준일 시점에 이 공시가격은 아직 고시 전이었습니다. 직전 연도를 선택해 다시 조회하세요.
        </p>
      )}

      {/* 단가만 있고 면적이 없을 때 안내 */}
      {isAreaMode &&
        parseFloat(pricePerSqmValue.replace(/,/g, "") || "0") > 0 &&
        !parseFloat(areaValue.replace(/,/g, "") || "0") && (
          <p className="text-xs text-muted-foreground">
            면적(㎡)을 입력하면 총액이 자동 계산됩니다.
          </p>
        )}
    </div>
  );
}
