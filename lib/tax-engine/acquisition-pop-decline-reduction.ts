/**
 * 인구감소지역 주택(§75의5④~⑥)·지방 준공 후 미분양 아파트(§33의3④⑤) 취득세 25% 경감 판정
 * (계획: docs/00-pm/acquisition-pop-decline-unsold-rural-vacant.plan.md §2.1·§2.2·D-3·D-7·D-8·D-10·D-11 · Q-1~Q-11 권고안 확정 2026-12-21)
 *
 * 감면 후보로 얹는다(D-2) — 25% 경감이라 §177의2 최소납부 85%는 해당 없다(면제가 아님). 지역은 `regionCode`(시군구)로 판정한다(Q-2):
 * 인구감소지역 분류는 `data/population-decline-areas.ts`(취득일 기준 고시 시점)·수도권은 `lib/geo/rural-house-location.ts` 재사용.
 * 필수 입력 미입력은 불성립 + 「…입력 필요」 사유(차단은 ⑧·⑫) · 범위 밖 값(가액·면적·기간)은 엔진 불성립 + 사유. 자동 안분 없음.
 * 시점 게이트는 `acquisition-regional-housing-era.ts` 단일 소스.
 */
import { ACQUISITION_REGIONAL as L, ACQUISITION_REGIONAL_CONST as C } from "./legal-codes";
import { isCapitalAreaByRegionCode } from "@/lib/geo/rural-house-location";
import { classifyPopulationDeclineArea, populationDeclineLocationExcluded, toSigunguCode } from "./data/population-decline-areas";
import { taxFilteredPopulationDeclineDesignation } from "./data/population-decline-areas";
import { round2 } from "./area-utils";
import { isLuxuryReductionExcluded } from "./acquisition-surcharge/luxury";
import { reductionExclusionBasis } from "./acquisition-surcharge/luxury";
import { calcLimited25 } from "./acquisition-limited-25";
import { applyRate } from "./tax-utils";
import { resolvePopDeclineRegime, resolveUnsoldAptRange } from "./acquisition-regional-housing-era";
import { reductionWholeHouseValue, reductionWholeHouseValueNotice } from "./acquisition-reduction-whole-value";
import type { RegionalHousingDetail, RegionalHousingReductionInput } from "./types/acquisition-regional-housing.types";
import type { AcquisitionTaxInput } from "./types/acquisition.types";
import { wholeHouseShare } from "./acquisition-reduction-whole-value";

const won = (n: number) => n.toLocaleString("ko-KR");
/** 조례율 표시(0.15 → 15) — 부동소수 곱의 꼬리(15.000000000000002)를 없앤다 */
export const pct = (rate: number) => Number((rate * 100).toFixed(2));

export interface RegionalAssessArgs {
  input: RegionalHousingReductionInput & Pick<AcquisitionTaxInput, "acquiredBy" | "areaSqm" | "acquisitionCause" | "isRegulatedArea" | "acquisitionOwnershipShare" | "isLuxuryProperty" | "luxuryType">;
  propertyType: string;
  /** 부담부증여 재정의 뒤 원인 */
  acquisitionCause: string;
  acquisitionDate: string;
  taxBase: number;
  /** 중과 반영 산출 취득세 */
  acquisitionTax: number;
}

/** 조례 추가 경감율 검사 — 없으면 0 + 확인 필요 고지, 범위 밖이면 불성립 사유 */
export function readOrdinanceRate(rate: number | undefined, clause: string, reasons: string[], warnings: string[]): number {
  if (rate === undefined) {
    warnings.push(`조례 추가 경감 미반영 — 지방자치단체 조례로 25% 범위에서 추가 경감할 수 있습니다(${clause}). 해당 지역 조례를 확인해 율을 입력하세요(확인 필요).`);
    return 0;
  }
  if (!Number.isFinite(rate) || rate < 0 || rate > C.ORDINANCE_MAX) {
    reasons.push(`조례 추가 경감율은 0~25% 범위여야 합니다(${clause}) — 입력값 ${rate}`);
    return 0;
  }
  return rate;
}

/**
 * 지방세특례제한법 §177 — 사치성 재산(고급주택·고급오락장 등)은 감면대상에서 제외(지역 4감면 본문에 「제177조에도 불구하고」 없음 · AF-03).
 * §177 1호(별장)는 「삭제<2023.3.14>」(지방세법 법률 제19230호 부칙 제16조①) — 2023.3.14. 이후 취득한 별장은 제외하지 않는다(취득일 기준 · AF-03 보완).
 */
export function pushLuxuryExclusion(input: RegionalAssessArgs["input"], acquisitionDate: string, reasons: string[], legalBasis: string[]): void {
  if (!isLuxuryReductionExcluded(input, acquisitionDate)) return;
  reasons.push(`고급주택·골프장·고급오락장·고급선박 등 사치성 재산은 ${reductionExclusionBasis(acquisitionDate)}에 따라 감면 대상에서 제외됩니다.`);
  legalBasis.push(reductionExclusionBasis(acquisitionDate));
}

function shareOf(input: RegionalAssessArgs["input"]): number | undefined {
  const s = input.acquisitionOwnershipShare;
  return s !== undefined && s > 0 && s < 1 ? s : undefined;
}

// ───────────────────────── §75의5④~⑥ ─────────────────────────

export function assessPopDeclineReduction(args: RegionalAssessArgs): RegionalHousingDetail {
  const { input, acquisitionDate, taxBase, acquisitionTax } = args;
  const acq = acquisitionDate.slice(0, 10);
  const regime = resolvePopDeclineRegime(acq);
  const clause = regime.clause4 ? L.SECTION_75_5_4 : "지방세특례제한법 §75의5③(2025.12.31. 이전 시행본)";
  const legalBasis: string[] = [L.SECTION_75_5_4, L.DECREE_35_6_3, L.DECREE_35_6_4];
  const reasons: string[] = [];
  const warnings: string[] = [];
  const fail = (): RegionalHousingDetail => ({ isEligible: false, amount: 0, warnings, ineligibleReasons: reasons, legalBasis });

  if (regime.outOfRange === "before_start") {
    reasons.push(`취득일(${acq})이 2025.1.1. 전입니다 — ${L.SECTION_75_5_4}의 전신 규정은 2025.1.1. 이후 납세의무가 성립하는 경우부터 적용합니다.`);
    return fail();
  }
  if (regime.outOfRange === "sunset") {
    reasons.push(`감면 기한 경과 — ${L.SECTION_75_5_4}는 2028년 12월 31일까지 경감합니다 (취득일 ${acq})`);
    return fail();
  }
  if (input.acquiredBy !== "individual") reasons.push(`${clause}는 무주택자 또는 1가구 1주택을 소유한 개인에게 적용합니다.`);
  if (args.propertyType !== "housing") reasons.push(`${clause}는 「지방세법」 §11①8호 주택이 대상입니다 — 물건 유형 「주택」으로 계산해야 합니다.`);
  pushLuxuryExclusion(input, acq, reasons, legalBasis);

  // 취득 원인(D-10 · Q-8) — 유상거래(부담부증여 제외) · 2026.1.1.부터 신축 추가
  const cause = args.acquisitionCause;
  const onerous = cause === "purchase" || cause === "auction" || cause === "exchange";
  if (input.acquisitionCause === "burdened_gift" || cause === "burdened_gift") {
    reasons.push(`${clause}는 유상거래에서 부담부증여를 제외합니다.`);
  } else if (cause === "new_construction") {
    if (!regime.clause4) reasons.push(`2025년 취득분(③)은 유상거래만 대상이고 신축은 2026.1.1. 이후 취득분부터 대상입니다 (취득일 ${acq}).`);
  } else if (cause === "extension" || cause === "reconstruction") {
    reasons.push(`${clause}는 「신축하여 취득」하는 경우만 문언에 있어 증축·개축은 대상으로 보지 않고 계산했습니다 — 증축·개축 포함 여부는 해석례를 찾지 못했습니다(확인 필요).`);
  } else if (!onerous) {
    reasons.push(`${clause}는 유상거래(매매·교환·공매·경매) 또는 신축 취득이 대상입니다 — 현재 취득 원인은 대상이 아닙니다.`);
  }

  // 지역(D-8)
  const sgg = toSigunguCode(input.regionCode);
  let isCapital = false;
  if (sgg === null) {
    reasons.push(`(확인 필요) 소재지(시군구 코드)가 입력되지 않아 인구감소지역 여부를 판정할 수 없습니다 — 주소를 검색하세요.`);
  } else {
    const area = classifyPopulationDeclineArea(sgg, acq);
    // 두 집합은 세법 단서를 미리 거른 것이라, 지정 고시엔 있으나 수도권·광역시로 빠진 곳은 따로 찾아 사유를 단다(AF-18)
    const filtered = area.kind === null ? taxFilteredPopulationDeclineDesignation(sgg, acq) : null;
    const kind = area.kind ?? filtered?.kind ?? null;
    isCapital = isCapitalAreaByRegionCode(sgg) === true;
    if (kind === null) {
      reasons.push(`소재지(${sgg})는 취득일(${acq}) 기준 인구감소지역·인구감소관심지역이 아닙니다.`);
    } else if (kind === "interest" && !regime.clause4) {
      // 2025년에는 관심지역 지정 고시가 없다(첫 관심지역 고시 제2025-78호 2026.1.1. 시행) — 「관심지역」이라 쓰지 않는다(AF-17 보완)
      reasons.push(`2025년 취득분(③)은 인구감소지역만 대상입니다 — 소재지(${sgg})는 취득일(${acq}) 기준 인구감소지역이 아닙니다.`);
    } else {
      const excluded = filtered?.excluded ?? populationDeclineLocationExcluded(sgg, kind, acq);
      const designated = `소재지(${sgg})는 취득일(${acq}) 기준 ${kind === "decline" ? "인구감소지역" : "인구감소관심지역"}으로 지정된 곳이지만`;
      if (excluded === "capital") reasons.push(`${designated} 수도권${kind === "decline" ? "(접경지역 제외)" : ""}에 있어 대상이 아닙니다 (${L.DECREE_35_6_4}2호).`);
      if (excluded === "metro_district") reasons.push(`${designated} 광역시${kind === "decline" ? "(군 지역 제외)" : ""}에 있어 대상이 아닙니다 (${L.DECREE_35_6_4}2호).`);
      if (!excluded) {
        // 가액 한도(영 §35의6④1호) — 12억원은 2026.1.1. 시행본부터, 수도권을 제외한 인구감소지역만
        const cap = regime.clause4 && kind === "decline" && !isCapital ? C.POP_PRICE_CAP_NON_CAPITAL_DECLINE : C.POP_PRICE_CAP;
        const whole = reductionWholeHouseValue(taxBase, wholeHouseShare(input));
        if (whole > cap) {
          reasons.push(`취득당시가액 ${won(whole)}원이 ${won(cap)}원을 넘습니다 — 영 §35의6④1호는 ${won(C.POP_PRICE_CAP)}원(수도권을 제외한 인구감소지역은 2026.1.1. 취득분부터 ${won(C.POP_PRICE_CAP_NON_CAPITAL_DECLINE)}원) 이하 주택만 대상입니다 (${L.DECREE_35_6_4})`);
        }
        const note = reductionWholeHouseValueNotice({ reductionName: "인구감소지역 주택 감면", legalBasis: L.DECREE_35_6_4, shareValue: taxBase, share: wholeHouseShare(input), byAnalogy: true });
        if (note) warnings.push(note);
      }
    }
  }

  // 조정대상지역 제외 — 2026.1.1. 이후 시행본(영 §35의6④3호)부터
  if (regime.clause4 && input.isRegulatedArea === true) reasons.push(`조정대상지역에 소재하는 주택은 대상이 아닙니다 (${L.DECREE_35_6_4}) — 2026.1.1. 이후 취득분부터 적용합니다.`);

  // 세대(영 §35의6③)
  if (!input.popDeclineHousehold) {
    reasons.push(`(확인 필요) 세대 구분(무주택 · 1가구 1주택 · 그 밖)이 선택되지 않았습니다 (${L.DECREE_35_6_3})`);
  } else if (input.popDeclineHousehold === "other") {
    reasons.push(`무주택자 또는 1가구 1주택을 소유한 사람이 아닙니다 — 취득일 현재 세대가 국내에 1개의 주택(부속토지만·조합원입주권·주택분양권도 주택)만 소유해야 합니다 (${L.DECREE_35_6_3})`);
  } else if (input.popDeclineHousehold === "one_house") {
    if (input.popDeclineExistingSameSigungu === undefined) {
      reasons.push(`(확인 필요) 기존 1주택이 취득 주택과 같은 시·군·구에 있는지 입력되지 않았습니다 (${L.DECREE_35_6_4})`);
    } else if (input.popDeclineExistingSameSigungu) {
      reasons.push(`기존 1주택이 취득 주택과 같은 시·군·구에 소재해 대상이 아닙니다 (${L.DECREE_35_6_4})`);
    }
  }

  const ordinance = readOrdinanceRate(input.popDeclineOrdinanceRate, L.SECTION_75_5_5, reasons, warnings);
  if (reasons.length > 0) return fail();

  const share = shareOf(input);
  const r = calcLimited25(acquisitionTax, { ordinanceRate: ordinance, share, capped: regime.clause4 });
  if (regime.clause4) {
    legalBasis.push(L.SECTION_75_5_5, L.SECTION_75_5_6);
    if (share !== undefined) {
      warnings.push(`공동명의(지분 ${share}) — 75만원·150만원 한도에 취득 지분율을 곱해 계산했습니다. 공동명의 한도 단위는 해석례를 찾지 못했습니다(확인 필요 · 생애최초 한도와 같은 방식 유추).`);
    }
  } else {
    // 2025년 내내 효력이 있던 지정은 제2024-15호뿐이다(다음 인구감소지역 지정은 제2026-61호 · 2026.10.20.) — 89곳에 영 §35의6④2호를 거친 84곳이 엔진 집합과 같다(AF-17)
    warnings.push("2025년 취득분(③) — 인구감소지역은 2025년에 효력이 있던 행정안전부 고시 제2024-15호(인구감소지역 지정 변경 고시 · 2023.7.1.부터 적용)의 지정으로 판정했습니다.");
  }
  warnings.push(
    `인구감소지역 주택 감면 적용 — ${clause}. 취득일부터 3년 이내에 해당 주택을 매각·증여하면 경감된 취득세를 추징합니다(${L.SECTION_75_5_6}). ` +
    "이 조문의 무주택 판단 단위·신축 범위·조례 한도 계산에 대한 해석례는 찾지 못했습니다(확인 필요).",
  );
  const cap1 = regime.clause4 ? `한도 ${won(share ? applyRate(C.LIMIT_1, share) : C.LIMIT_1)}원` : "한도 없음";
  const formula = regime.clause4
    ? `취득세 ${won(acquisitionTax)}원 × 25% = ${won(r.baseUncapped)}원${r.baseUncapped > r.base ? ` → ${cap1} 적용 ${won(r.base)}원` : ""}` +
      `${ordinance > 0 ? ` · 조례 추가 ${won(r.extra)}원(${pct(ordinance)}%) · 합산 ${won(r.base + r.extra)}원${r.capApplied && r.base + r.extra > r.amount ? ` → 합산 한도 ${won(share ? applyRate(C.LIMIT_2, share) : C.LIMIT_2)}원 적용 ${won(r.amount)}원` : ""}` : ""}`
    : `취득세 ${won(acquisitionTax)}원 × 25% = ${won(r.base)}원${ordinance > 0 ? ` + 조례 추가 ${won(r.extra)}원(${pct(ordinance)}%) = ${won(r.amount)}원` : ""} (한도 없음)`;
  return {
    isEligible: true, amount: r.amount, baseAmount: r.base, baseUncapped: r.baseUncapped, ordinanceExtra: r.extra, capApplied: r.capApplied,
    reductionRate: C.RATE_25 + ordinance, formula, warnings, ineligibleReasons: [], legalBasis,
  };
}

// ───────────────────────── §33의3④⑤ ─────────────────────────

export function assessUnsoldAptReduction(args: RegionalAssessArgs): RegionalHousingDetail {
  const { input, acquisitionDate, taxBase, acquisitionTax } = args;
  const acq = acquisitionDate.slice(0, 10);
  const legalBasis: string[] = [L.SECTION_33_3_4, L.SECTION_33_3_5];
  const reasons: string[] = [];
  const warnings: string[] = [];
  const fail = (): RegionalHousingDetail => ({ isEligible: false, amount: 0, warnings, ineligibleReasons: reasons, legalBasis });

  const range = resolveUnsoldAptRange(acq);
  if (range === "before_start") {
    reasons.push(`취득일(${acq})이 2025.12.31. 전입니다 — ${L.SECTION_33_3_4}는 2025.12.31. 이후 납세의무가 성립하는 경우부터 적용합니다.`);
    return fail();
  }
  if (range === "sunset") {
    reasons.push(`감면 기한 경과 — ${L.SECTION_33_3_4}는 2027년 12월 31일까지 경감합니다 (취득일 ${acq})`);
    return fail();
  }
  if (input.acquiredBy !== "individual") reasons.push(`${L.SECTION_33_3_4} 2호는 법인·단체가 취득하는 경우를 제외합니다.`);
  if (args.propertyType !== "housing") reasons.push(`${L.SECTION_33_3_4}는 아파트가 대상입니다 — 물건 유형 「주택」으로 계산해야 합니다.`);
  pushLuxuryExclusion(input, acq, reasons, legalBasis);
  if (input.acquisitionCause === "burdened_gift" || args.acquisitionCause === "burdened_gift") {
    reasons.push(`${L.SECTION_33_3_4} 2호는 유상거래에서 부담부증여를 제외합니다.`);
  } else if (args.acquisitionCause !== "purchase") {
    reasons.push(`${L.SECTION_33_3_4} 2호는 사업주체로부터 최초로 유상거래(분양·매매)로 취득하는 경우가 대상입니다 — 현재 취득 원인은 대상이 아닙니다.`);
  }
  const need = (v: boolean | undefined, label: string) => {
    if (v === undefined) reasons.push(`(확인 필요) ${label} 여부가 입력되지 않았습니다 (${L.SECTION_33_3_4})`);
    else if (!v) reasons.push(`${label} 요건을 충족하지 않습니다 (${L.SECTION_33_3_4})`);
  };
  need(input.unsoldAptIsApartment, "아파트");
  need(input.unsoldAptConfirmed, "사용검사·사용승인(임시사용승인 포함) 후 분양되지 아니한 아파트");
  need(input.unsoldAptFirstFromBuilder, "사업주체로부터 최초로 유상거래로 직접 취득");
  need(input.unsoldAptOccupiedUnderYear, "실제 입주한 기간 1년 미만");

  // 수도권 외(3호)
  const sgg = toSigunguCode(input.regionCode);
  if (sgg === null) {
    reasons.push("(확인 필요) 소재지(시군구 코드)가 입력되지 않아 수도권 외 여부를 판정할 수 없습니다 — 주소를 검색하세요.");
  } else if (isCapitalAreaByRegionCode(sgg) === true) {
    reasons.push(`소재지(${sgg})가 수도권(서울·인천·경기)입니다 — ${L.SECTION_33_3_4} 3호는 수도권 외의 지역에 있는 아파트만 대상입니다.`);
  }
  // 전용면적 85㎡ 이하 · 가액 6억원 이하(4호)
  if (input.areaSqm === undefined || input.areaSqm <= 0) {
    reasons.push(`(확인 필요) 전용면적이 입력되지 않아 85㎡ 이하 요건을 판정할 수 없습니다 (${L.SECTION_33_3_4})`);
  } else if (round2(input.areaSqm) > C.UNSOLD_MAX_AREA_SQM) {
    reasons.push(`전용면적 ${input.areaSqm}㎡는 85㎡ 이하가 아닙니다 (${L.SECTION_33_3_4})`);
  }
  const whole = reductionWholeHouseValue(taxBase, wholeHouseShare(input));
  if (whole > C.UNSOLD_PRICE_CAP) {
    reasons.push(`취득 당시의 가액 ${won(whole)}원이 6억원을 넘습니다 (${L.SECTION_33_3_4})`);
  }
  const note = reductionWholeHouseValueNotice({ reductionName: "지방 미분양 아파트 감면", legalBasis: L.SECTION_33_3_4, shareValue: taxBase, share: wholeHouseShare(input), byAnalogy: true });
  if (note) warnings.push(note);

  const ordinance = readOrdinanceRate(input.unsoldAptOrdinanceRate, L.SECTION_33_3_5, reasons, warnings);
  if (reasons.length > 0) return fail();

  const r = calcLimited25(acquisitionTax, { ordinanceRate: ordinance, capped: false });
  warnings.push(
    "지방 미분양 아파트 감면 적용 — 사업주체로부터 최초로 유상거래로 직접 취득한 아파트여야 합니다(분양권 승계 후 잔금 취득은 최초 분양이 아니라는 심판례 조심 2009지0852가 있습니다 · 신탁회사 경유·대물변제 취득은 확인 필요). " +
    (acq >= C.UNSOLD_CLAWBACK_FROM
      ? `취득일부터 3년 이내에 해당 아파트를 매각·증여하면 경감된 취득세를 추징합니다(${L.SECTION_33_3_6}). `
      : "④⑤에는 추징 규정이 없습니다. ") +
    "「실제 입주 1년 미만」·미분양 확인 절차에 대한 해석례는 찾지 못했습니다(확인 필요).",
  );
  return {
    isEligible: true, amount: r.amount, baseAmount: r.base, baseUncapped: r.baseUncapped, ordinanceExtra: r.extra, capApplied: false,
    reductionRate: C.RATE_25 + ordinance,
    formula: `취득세 ${won(acquisitionTax)}원 × 25% = ${won(r.base)}원${ordinance > 0 ? ` + 조례 추가 ${won(r.extra)}원(${pct(ordinance)}%) = ${won(r.amount)}원` : ""} (⑤ 합산 한도 없음)`,
    warnings, ineligibleReasons: [], legalBasis,
  };
}
