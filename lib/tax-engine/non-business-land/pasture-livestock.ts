/**
 * 목장용지 축산용 토지 기준면적 — 축종별 산출·합산과 입력 결함 판정 (영 §168의10③ · [별표 1의3]).
 * 계획서: docs/00-pm/nbl-unapproved-building-and-pasture-area.plan.md §3
 *
 * 기준면적은 «별표 1의3에 규정된 가축별 기준면적과 가축두수를 적용하여 계산한 토지의 면적»이라 면적을 직접 받지 않는다(사용자 결정 Q-3 (가)).
 * 축종이 둘 이상이면 축종별 기준면적을 더한다(Q-5 (가) — 별표에 합산을 막는 문언이 없고, 직접 다룬 해석례는 찾지 못해 «확인 필요»를 붙인다).
 * 시설(부대시설·초지·사료포)은 축종마다 본다 — 별표의 열은 항목별 인정 한도다(`livestock-standard-area.ts`).
 *
 * 순수 함수. ⑧·⑫가 `pastureLivestockIssue`를 함께 쓴다.
 */
import { sumAreas } from "../area-limit";
import { NBL_PASTURE_COUNT_UNAVAILABLE_NOTICE, NBL_PASTURE_MULTI_LIVESTOCK_NOTICE } from "../nbl-confirm-notices";
import { computeLivestockStandardArea, includedFacilityLabels, LIVESTOCK_STANDARD, livestockCountUnit, livestockDisplayName } from "../livestock-standard-area";
import type { PastureLivestock, PastureUsage } from "./land-usage.types";

/** 추가 축종 행 상한 — 별표 1의3은 9종(첫 축종 + 8). */
export const PASTURE_EXTRA_LIVESTOCK_MAX = Object.keys(LIVESTOCK_STANDARD).length - 1;

export interface PastureStandardAreaResult {
  /** 기준면적(㎡). 산출하지 못했으면 `undefined` — 면적기준을 적용하지 않는다(0으로 접으면 토지 전량이 초과분이 된다). */
  area?: number;
  warnings: string[];
}

function rowText(r: PastureLivestock, area: number): string {
  const facilities = { hasFacility: r.hasFacility ?? false, hasGrassland: r.hasGrassland ?? false, hasFodder: r.hasFodder ?? false };
  const type = r.livestockType ?? "";
  return `축종(${livestockDisplayName(type)}) × 사육두수(${r.livestockCount}${livestockCountUnit(type)}) × 보유시설(${includedFacilityLabels(facilities).join("·")}) = ${area}㎡`;
}

/** 기준면적 결정 — 직접 호출의 `standardArea`(화면·API 경로에는 없다) > 두수 산정 불가 > 축종별 산출 합. */
export function resolvePastureStandardArea(p: PastureUsage | undefined): PastureStandardAreaResult {
  if (!p) return { warnings: [] };
  if (p.standardArea !== undefined) return { area: p.standardArea, warnings: [] };
  if (p.livestockCountUnavailable) return { warnings: [NBL_PASTURE_COUNT_UNAVAILABLE_NOTICE] };

  const rows: PastureLivestock[] = [p, ...(p.extraLivestock ?? [])];
  const areas = rows.map((r) =>
    r.livestockType && r.livestockCount !== undefined
      ? computeLivestockStandardArea(r.livestockType, r.livestockCount, { hasFacility: r.hasFacility ?? false, hasGrassland: r.hasGrassland ?? false, hasFodder: r.hasFodder ?? false })
      : 0,
  );
  // ⑧·⑫가 먼저 막는다 — 직접 호출 안전망. 산출하지 못한 행이 하나라도 있으면 일부만 더하지 않는다.
  const missing = areas.findIndex((a) => !(a > 0));
  if (missing >= 0) {
    const r = rows[missing];
    return {
      warnings: [
        `축산용 토지 기준면적을 산출하지 못했습니다(축종 ${r.livestockType ? livestockDisplayName(r.livestockType) : "미입력"} · 사육두수 ${r.livestockCount === undefined ? "미입력" : `${r.livestockCount}${livestockCountUnit(r.livestockType ?? "")}`}) — ` +
          "면적기준을 적용하지 않았습니다. 축종·사육두수를 확인하세요 (소득세법 시행령 별표 1의3) — 확인 필요.",
      ],
    };
  }

  const area = areas.length === 1 ? areas[0] : sumAreas(...areas);
  const formula = rows.map((r, i) => rowText(r, areas[i])).join(" + ");
  return {
    area,
    warnings: [
      // E2-08 — 두수는 기준면적에 선형으로 곱해지므로 산정방법이 곧 한도를 가른다. 별표 1의3 제2호는 3가지 중 납세자가 선택하도록 정하는데 엔진은 입력값을 그대로 쓴다 — 그 전제를 드러낸다.
      `축산용 토지 기준면적 — ${formula}${rows.length > 1 ? ` → 합계 ${area}㎡` : ""} 자동 산출 (소득세법 시행령 별표 1의3 §168조의10③). ` +
        "사육두수는 입력값을 그대로 사용했습니다 — 별표 1의3 제2호의 3가지 산정방법(6과세기간 중 3 · " +
        "4과세기간 중 2 · 영위기간 2년 이하) 중 납세자가 선택한 방법으로 산정한 값인지 확인하세요.",
      ...(rows.length > 1 ? [NBL_PASTURE_MULTI_LIVESTOCK_NOTICE] : []),
    ],
  };
}

/** ⑧·⑫ 입력 — 폼·raw의 문자열 값. 두수는 호출자가 숫자로 바꿔 넘긴다(⑭와 같은 파서). */
export interface PastureLivestockRowInput {
  livestockType: string | undefined;
  livestockCount: number | undefined;
}

export interface PastureLivestockIssue {
  /** 0 = 첫 축종 칸 · 1부터 = 추가 행(`index − 1`번째) */
  index: number;
  part: "livestockType" | "livestockCount";
  message: string;
}

/**
 * 기준면적 계산에 필요한 축종·두수가 빠졌는가 — 첫 문제 하나만. 호출자는 **엔진이 기준면적을 읽을 때만** 부른다(`pastureAreaIsRead`).
 * 비우면 면적기준이 조용히 생략돼 전량 사업용이 되던 것을 막는다.
 */
export function pastureLivestockIssue(rows: readonly PastureLivestockRowInput[], countUnavailable: boolean): PastureLivestockIssue | null {
  if (countUnavailable) return null;
  for (const [index, r] of rows.entries()) {
    const what = index === 0 ? "목장용지" : `목장용지 추가 축종 ${index}번째`;
    if (!r.livestockType || !LIVESTOCK_STANDARD[r.livestockType])
      return { index, part: "livestockType", message: `${what} — 축종을 선택하세요. 축산용 토지 기준면적(「소득세법 시행령」 별표 1의3)을 계산하는 값입니다.` };
    if (!(r.livestockCount !== undefined && r.livestockCount > 0))
      return {
        index,
        part: "livestockCount",
        message: `${what} — 사육 두수를 입력하세요. 축산용 토지 기준면적(「소득세법 시행령」 별표 1의3)을 계산하는 값입니다.${index === 0 ? " 두수를 산정할 수 없으면 「가축두수를 산정할 수 없음」을 켜세요." : ""}`,
      };
  }
  return null;
}
