"use client";

/**
 * CohabitAncillaryLandBlock — §23의2① 주택부수토지 면적한도 차감 입력 (Phase 3, G4)
 *
 * 단독주택 전용 — 건물·토지를 합친 한 주택 카드의 평가액에서 배율 초과 토지를 뺀다. 공동주택은 입력하지 않는다.
 * 다섯 칸 전부 입력 또는 전부 미입력 — 일부만 넣으면 ⑧·⑫가 막는다.
 *
 * 법령: §23의2①, 소득세 시행령 §154⑦
 *   지역별 배율: 수도권 주거·상업·공업지역(3배) / 수도권 녹지(5배) / 비수도권(5배) / 그 밖(10배)
 *   2022.1.1. 전 상속은 도시지역 5배 / 그 밖 10배 (`ancillaryLandRatio`)
 *
 * 800줄 정책: 별도 파일 분리 (HeirComposition/Step4 인라인 금지).
 */

// §154⑦ 지역별 배율은 엔진 단일 소스를 쓴다 — 종전에는 이 파일 안에서만 두 번 재선언돼
// 엔진까지 합치면 같은 표가 3벌이었다.
import {
  ANCILLARY_LAND_METRO_3X_FROM,
  ancillaryLandRatio,
} from "@/lib/tax-engine/deductions/inheritance-cohabit-helpers";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { DecimalInput, parseDecimal } from "@/components/calc/inputs/DecimalInput";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import type { AncillaryLandRegion } from "@/lib/tax-engine/types/inheritance-gift.types";

interface CohabitAncillaryLandBlockProps {
  /** 상속개시일 — 배율 시행일 판정 */
  deathDate?: string;
  ancillaryLandArea: string;
  buildingFootprintArea: string;
  ancillaryLandRegion: AncillaryLandRegion | "";
  ancillaryLandStdPrice: string;
  ancillaryBuildingStdPrice: string;
  onChange: (patch: {
    ancillaryLandArea?: string;
    buildingFootprintArea?: string;
    ancillaryLandRegion?: AncillaryLandRegion | "";
    ancillaryLandStdPrice?: string;
    ancillaryBuildingStdPrice?: string;
  }) => void;
}

/** `item` = 현행 §154⑦의 호·목 */
const REGION_OPTIONS: { value: AncillaryLandRegion; label: string; item: string }[] = [
  { value: "metro_residential_commercial_industrial", label: "수도권 주거·상업·공업", item: "1호가" },
  { value: "metro_green", label: "수도권 녹지", item: "1호나" },
  { value: "non_metro", label: "비수도권", item: "1호다" },
  { value: "other", label: "그 밖의 토지", item: "2호" },
];

/** 2022.1.1. 전 시행령에는 1호의 가·나·다목이 없어 목을 적지 않는다 */
function regionHint(value: AncillaryLandRegion, item: string, deathDate?: string): string {
  const times = `건물 정착 면적 × ${ancillaryLandRatio(value, deathDate)}배`;
  if (!deathDate || deathDate >= ANCILLARY_LAND_METRO_3X_FROM) return `${times} (§154⑦${item})`;
  return value === "other" ? `${times} (§154⑦2호)` : `${times} (도시지역 §154⑦1호 — 2021.12.31. 이전 상속)`;
}

/** 다섯 칸 중 일부만 입력한 상태 (차단 안내용). 0은 빈칸이다 — ⑧ `ancillaryLandMissingKeys`와 같다 */
function isPartial(...values: string[]): boolean {
  const filledCount = values.filter((v) => !/^[0.,]*$/.test(v)).length;
  return filledCount > 0 && filledCount < values.length;
}

export function CohabitAncillaryLandBlock({
  deathDate,
  ancillaryLandArea,
  buildingFootprintArea,
  ancillaryLandRegion,
  ancillaryLandStdPrice,
  ancillaryBuildingStdPrice,
  onChange,
}: CohabitAncillaryLandBlockProps) {
  const partial = isPartial(
    ancillaryLandArea,
    buildingFootprintArea,
    ancillaryLandRegion,
    ancillaryLandStdPrice,
    ancillaryBuildingStdPrice,
  );

  // 한도 면적 미리보기
  const limitAreaPreview = (() => {
    const area = parseDecimal(buildingFootprintArea);
    const region = ancillaryLandRegion as AncillaryLandRegion | "";
    if (!area || !region) return null;
    return area * ancillaryLandRatio(region, deathDate);
  })();

  return (
    <div
      className="rounded-lg border border-sky-200 bg-sky-50/40 dark:border-sky-700 dark:bg-sky-900/20 p-3 space-y-3"
      data-testid="cohabit-ancillary-land-block"
    >
      <div className="flex items-center gap-2">
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-sky-200 dark:bg-sky-800 text-micro font-bold text-sky-800 dark:text-sky-200 select-none">
          G4
        </span>
        <p className="text-xs font-semibold text-sky-700 dark:text-sky-300">
          §23의2① 주택부수토지 면적한도 차감 (선택 입력)
        </p>
      </div>

      {/* 아파트·공동주택 안내 */}
      <div className="rounded-md border border-sky-100 bg-sky-50 dark:border-sky-800 dark:bg-sky-900/10 p-2 text-micro text-sky-700 dark:text-sky-400 leading-relaxed">
        <strong>아파트 등 공동주택</strong>은 입력하지 않습니다. <strong>단독주택</strong>은 건물과 토지를 합친 금액을
        주택 카드 하나에 넣고, 토지가 아래 배율 한도를 넘으면 다섯 항목을 모두 입력하세요. 토지를 다른 카드로 나누면 그
        가액이 상속주택가액에 들어가지 않습니다. 초과분은 주택 평가액 중 토지 몫에서만 뺍니다.
      </div>

      {/* 부수토지 실제 면적 */}
      <div className="space-y-1" data-testid="ancillary-land-area-input">
        <label className="block text-xs font-medium text-gray-600 dark:text-gray-400">
          부수토지 실제 면적 (㎡)
        </label>
        <DecimalInput
          value={ancillaryLandArea}
          onChange={(v) => onChange({ ancillaryLandArea: v })}
          placeholder="실제 부수토지 면적 입력 (㎡)"
        />
      </div>

      {/* 건물 정착 면적 */}
      <div className="space-y-1" data-testid="building-footprint-area-input">
        <label className="block text-xs font-medium text-gray-600 dark:text-gray-400">
          건물 정착 면적 (㎡)
        </label>
        <DecimalInput
          value={buildingFootprintArea}
          onChange={(v) => onChange({ buildingFootprintArea: v })}
          placeholder="건물이 실제로 정착된 면적 입력 (㎡)"
        />
      </div>

      {/* 부수토지 공시가격 (토지분) */}
      <div className="space-y-1" data-testid="ancillary-land-std-price-input">
        <CurrencyInput
          label="부수토지 기준시가 (전체 면적, 원)"
          value={ancillaryLandStdPrice}
          onChange={(v) => onChange({ ancillaryLandStdPrice: v })}
          hint="개별공시지가 × 부수토지 면적. 토지·건물을 나눠 감정했으면 토지 감정가액을 넣으세요."
        />
      </div>

      {/* 건물 기준시가 — 주택 평가액 중 토지 몫을 정하는 비율의 나머지 */}
      <div className="space-y-1" data-testid="ancillary-building-std-price-input">
        <CurrencyInput
          label="건물 기준시가 (원)"
          value={ancillaryBuildingStdPrice}
          onChange={(v) => onChange({ ancillaryBuildingStdPrice: v })}
          hint="국세청 건물 기준시가. 주택 평가액을 두 금액의 비율로 나눠 토지 몫을 구합니다. 건물을 따로 감정했으면 건물 감정가액을 넣으세요."
        />
      </div>

      {/* 지역 구분 — 소득세 시행령 §154⑦ 배율 */}
      <div className="space-y-1.5">
        <label className="block text-xs font-medium text-gray-600 dark:text-gray-400">
          지역 구분 (소득세 시행령 §154⑦ 배율)
        </label>
        <RadioCardGroup
          lawLinks="소득세법 시행령"
          name="ancillaryLandRegion"
          tone="sky"
          layout="stack"
          value={ancillaryLandRegion}
          onChange={(v) =>
            onChange({ ancillaryLandRegion: v as AncillaryLandRegion | "" })
          }
          options={REGION_OPTIONS.map((opt) => ({
            value: opt.value,
            label: opt.label,
            description: regionHint(opt.value, opt.item, deathDate),
          }))}
        />
      </div>

      {/* 한도 면적 미리보기 */}
      {limitAreaPreview !== null && (
        <div className="rounded-md border border-sky-200 bg-sky-100/60 dark:border-sky-700 dark:bg-sky-800/20 p-2 text-xs text-sky-700 dark:text-sky-300">
          한도 면적:{" "}
          <strong>
            {limitAreaPreview.toLocaleString("ko-KR", { maximumFractionDigits: 2 })}㎡
          </strong>{" "}
          (건물 정착 면적 {parseDecimal(buildingFootprintArea).toLocaleString("ko-KR", { maximumFractionDigits: 2 })}㎡ ×{" "}
          {ancillaryLandRatio(ancillaryLandRegion as AncillaryLandRegion, deathDate)}
          배)
          {parseDecimal(ancillaryLandArea) > limitAreaPreview && (
            <span className="ml-1 text-rose-700 dark:text-rose-400 font-semibold">
              — 초과 {(parseDecimal(ancillaryLandArea) - limitAreaPreview).toLocaleString("ko-KR", { maximumFractionDigits: 2 })}㎡ 차감 적용
            </span>
          )}
        </div>
      )}

      {/* 부분 입력 경고 */}
      {partial && (
        <div
          className="rounded-md border border-rose-200 bg-rose-50/60 dark:border-rose-700 dark:bg-rose-900/20 p-2 text-micro text-rose-700 dark:text-rose-400"
          data-testid="ancillary-land-partial-warning"
        >
          ⚠ 부수토지 면적·건물 정착 면적·지역 구분·부수토지 기준시가·건물 기준시가 다섯 항목을 모두 입력하거나 모두
          비워야 합니다(0은 빈칸으로 봅니다). 일부만 입력하면 계산하지 않습니다.
        </div>
      )}
    </div>
  );
}
