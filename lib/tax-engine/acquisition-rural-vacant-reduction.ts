/**
 * 농어촌 주택개량(§16)·빈집 정비(§75의6) 취득세 감면 판정
 * (계획: docs/00-pm/acquisition-pop-decline-unsold-rural-vacant.plan.md §2.3·§2.4·D-6·D-9·D-10·D-11 · Q-5~Q-9 권고안 확정 2026-12-21)
 *
 * §16: 취득세액 280만원 이하 전액 면제 · 초과 280만원 공제(`calcFixedDeductionAmount`) · 최소납부 85% 제외(§177의2①2호) · 감면분 농특세 비과세(영 §4⑦5호).
 * §75의6: 25% 경감(한도형 — `acquisition-limited-25.ts`). 필수 입력 미입력은 불성립 + 「…입력 필요」(차단은 ⑧·⑫) · 범위 밖 값은 엔진 불성립 + 사유.
 * 시점 게이트는 `acquisition-regional-housing-era.ts`, 기간은 `civil-period`.
 */
import { ACQUISITION_REGIONAL as L, ACQUISITION_REGIONAL_CONST as C } from "./legal-codes";
import { ACQUISITION } from "./legal-codes";
import { round2 } from "./area-utils";
import { calcFixedDeductionAmount } from "./acquisition-fixed-deduction-reductions";
import { calcLimited25 } from "./acquisition-limited-25";
import { applyRate } from "./tax-utils";
import { readOrdinanceRate, pct, type RegionalAssessArgs } from "./acquisition-pop-decline-reduction";
import { pushLuxuryExclusion } from "./acquisition-pop-decline-reduction";
import type { RegionalHousingReductionInput } from "./types/acquisition-regional-housing.types";
import type { AcquisitionTaxInput } from "./types/acquisition.types";
import { resolveRuralHousingRegime, resolveVacantHouseRange } from "./acquisition-regional-housing-era";
import { isRealIsoDate } from "./utc-date";
import { ruralDecreeListBasis } from "./acquisition-rural-decree-era";
import type { RegionalHousingDetail } from "./types/acquisition-regional-housing.types";

const won = (n: number) => n.toLocaleString("ko-KR");

// ───────────────────────── §16 ─────────────────────────

/**
 * 농어촌특별세 국민주택 규모(6호 비과세 · 감면분 비과세) 판정 면적 — Q-1 (b) 사용자 결정 2026-12-22 · 계획서 acquisition-seomin-land-ratio §15 Q10.
 * §16 카드를 켠 증축은 증축 후 전체 연면적(기존 연면적 + §16 카드의 「새로 증축한 연면적」 칸)으로 판정하고 판정 단위 「확인 필요」를 고지한다.
 * 1단계 면적 칸은 주거전용면적(다가구는 가장 큰 가구)이라 연면적과 더하지 않는다 — 연면적 칸을 보내지 않은 직접 API만 종전처럼 1단계 면적을 증축분으로 읽는다.
 * 그 밖(§16을 끈 증축 · 신축 등)은 입력 면적 그대로. 기존 연면적은 ④가 §16 증축 칸이 열렸을 때만 싣는다.
 */
export function resolveNationalHousingScaleArea(
  input: Pick<AcquisitionTaxInput, "areaSqm" | "acquisitionCause"> & Pick<RegionalHousingReductionInput, "isRuralHousingReduction" | "ruralHousingExistingArea" | "ruralHousingGrossArea">,
): { areaSqm?: number; notice?: string } {
  const existing = input.ruralHousingExistingArea;
  if (input.isRuralHousingReduction !== true || input.acquisitionCause !== "extension" || input.areaSqm === undefined || existing === undefined || !(existing >= 0)) {
    return { areaSqm: input.areaSqm };
  }
  const added = input.ruralHousingGrossArea ?? input.areaSqm;
  const total = round2(existing + added);
  return {
    areaSqm: total,
    notice:
      `농어촌 주택개량 감면(증축) — 농어촌특별세 비과세 국민주택 규모(${ACQUISITION.RURAL_RURAL_REGION_EXEMPT} → 「주택법」 제2조제6호 「1호(戶) 또는 1세대당 85제곱미터 이하」, 수도권 외 도시지역이 아닌 읍·면은 100제곱미터)는 ` +
      `증축 후 연면적 ${total}㎡(기존 ${existing}㎡ + 증축 ${added}㎡)로 판정했습니다. 증축 취득의 판정 단위(증축분인지 증축 후 주택 전체인지)와 연면적·주거전용면적 중 어느 면적으로 볼지에 대한 해석례는 찾지 못했습니다(확인 필요).`,
  };
}

export function assessRuralHousingReduction(args: RegionalAssessArgs): RegionalHousingDetail {
  const { input, acquisitionDate, acquisitionTax } = args;
  const acq = acquisitionDate.slice(0, 10);
  const legalBasis: string[] = [L.SECTION_16_1, L.SECTION_16_2, L.DECREE_7];
  const reasons: string[] = [];
  const warnings: string[] = [];
  const fail = (): RegionalHousingDetail => ({ isEligible: false, amount: 0, warnings, ineligibleReasons: reasons, legalBasis });

  const regime = resolveRuralHousingRegime(acq);
  if (regime.outOfRange === "before_start") {
    reasons.push(`취득일(${acq})이 2019.1.1. 전입니다 — 이 계산기는 연면적 150㎡·280만원 기준(2019.1.1. 이후)만 판정합니다. 종전 규정(전용 100㎡ 이하·부속토지 7배·전액 면제)은 계산하지 않습니다(확인 필요).`);
    return fail();
  }
  if (regime.outOfRange === "sunset") {
    reasons.push(`감면 기한 경과 — ${L.SECTION_16_1}는 2027년 12월 31일까지 감면합니다 (취득일 ${acq})`);
    return fail();
  }
  if (input.acquiredBy !== "individual") reasons.push(`${L.SECTION_16_1}는 주택개량 대상자로 선정된 사람(개인)에게 적용합니다.`);
  if (args.propertyType !== "housing") reasons.push(`${L.SECTION_16_1}는 주거용 건축물이 대상입니다 — 물건 유형 「주택」으로 계산해야 합니다.`);
  pushLuxuryExclusion(input, acq, reasons, legalBasis);
  const cause = args.acquisitionCause;
  if (!["new_construction", "extension", "reconstruction"].includes(cause)) {
    reasons.push(`${L.SECTION_16_1}는 주택개량 사업계획에 따라 신축·증축·개축하여 취득하는 경우가 대상입니다 — 현재 취득 원인은 대상이 아닙니다.`);
  }
  if (input.ruralHousingSelected === undefined) reasons.push(`(확인 필요) 주택개량 대상자 선정 여부가 입력되지 않았습니다 (${L.DECREE_7})`);
  else if (!input.ruralHousingSelected) reasons.push(`농어촌정비법 생활환경정비사업의 주택개량 대상자로 선정된 사람이 아닙니다 — 선정되지 않으면 감면할 수 없습니다 (${L.DECREE_7} · 조심 2020지3605)`);
  if (input.ruralHousingResideIntent === undefined) reasons.push(`(확인 필요) 본인과 그 가족의 상시 거주 목적 여부가 입력되지 않았습니다 (${L.SECTION_16_1})`);
  else if (!input.ruralHousingResideIntent) reasons.push(`본인과 그 가족이 상시 거주(전입신고 후 계속 거주)할 목적이 아닙니다 (${L.SECTION_16_1})`);

  // 연면적 150㎡ 이하 — 증축은 기존 주거용 건축물 연면적과 합산(V-6: 건축물 연면적만)
  // 150㎡는 연면적 기준이다. 1단계 면적 칸(`areaSqm`)은 농특세 서민주택 판정용 주거전용면적이라 §16은 전용 칸(`ruralHousingGrossArea`)을 읽는다(계획서 §15 Q10 · 반증 R-4).
  // 칸을 보내지 않은 직접 API는 종전처럼 `areaSqm`을 연면적으로 읽고 「확인 필요」를 고지한다(하위호환 — 화면 ⑧은 §16 선택 시 연면적 칸을 필수로 막는다)
  const grossArea = input.ruralHousingGrossArea ?? input.areaSqm;
  let judgedArea = grossArea;
  if (input.ruralHousingGrossArea === undefined && input.areaSqm !== undefined && input.areaSqm > 0) {
    warnings.push(`연면적 칸(ruralHousingGrossArea)이 입력되지 않아 1단계 면적(${input.areaSqm}㎡)을 연면적으로 보고 150㎡ 요건을 판정했습니다 — 1단계 면적은 농어촌특별세 판정용 주거전용면적이라 연면적과 다를 수 있습니다(확인 필요).`);
  }
  if (grossArea === undefined || grossArea <= 0) {
    reasons.push(`(확인 필요) 연면적이 입력되지 않아 150㎡ 이하 요건을 판정할 수 없습니다 (${L.SECTION_16_1})`);
  } else if (cause === "extension") {
    if (input.ruralHousingExistingArea === undefined || input.ruralHousingExistingArea < 0) {
      reasons.push(`(확인 필요) 증축은 기존 주거용 건축물 연면적과 합산해 판정합니다 — 기존 연면적이 입력되지 않았습니다 (${L.SECTION_16_1})`);
    } else {
      const total = round2(input.ruralHousingExistingArea + grossArea);
      judgedArea = total;
      if (total > C.RURAL_MAX_AREA_SQM) reasons.push(`증축 후 연면적 합계 ${total}㎡(기존 ${input.ruralHousingExistingArea}㎡ + 취득 ${grossArea}㎡)가 150㎡를 넘습니다 (${L.SECTION_16_1})`);
    }
  } else if (round2(grossArea) > C.RURAL_MAX_AREA_SQM) {
    reasons.push(`연면적 ${grossArea}㎡가 150㎡를 넘습니다 (${L.SECTION_16_1})`);
  }
  // 부칙 제16041호 제9조① 종전 기준 고지 — 증축은 합산 면적으로 대조(AF-20)
  if (judgedArea !== undefined && round2(judgedArea) > C.RURAL_MAX_AREA_SQM) {
    warnings.push("2018년 이전 사업계획으로 선정된 사람이 2019.1.1. 이후 취득하면 법률 제16041호 부칙 제9조①에 따라 종전 면적 기준(전용 100㎡ 이하·부속토지 바닥면적 7배)과 현행 기준 중 유리한 규정을 적용합니다 — 이 계산기는 종전 기준을 계산하지 않습니다(확인 필요).");
  }

  // 과밀억제권역 — 취득일 현재 해당 시·군·구 1년 이상 계속 거주
  if (input.ruralHousingOvercrowded === undefined) {
    reasons.push(`(확인 필요) 과밀억제권역 소재 여부가 입력되지 않았습니다 (${L.SECTION_16_1})`);
  } else if (input.ruralHousingOvercrowded) {
    if (input.ruralHousingResided1Year === undefined) reasons.push(`(확인 필요) 과밀억제권역은 취득일 현재 해당 시·군·구에 1년 이상 계속 거주한 사실이 필요합니다 — 거주 여부가 입력되지 않았습니다 (${L.SECTION_16_1})`);
    else if (!input.ruralHousingResided1Year) reasons.push(`과밀억제권역에서는 취득일 현재 해당 시·군·구에 1년 이상 계속 거주한 사실이 주민등록표 등으로 증명돼야 합니다 (${L.SECTION_16_1})`);
  }
  if (regime.residentRequired) {
    if (input.ruralHousingResidentAtAcq === undefined) reasons.push(`(확인 필요) 2019.1.1.~2021.12.31. 취득분은 취득일 현재 해당 시·군·구 거주 요건이 있습니다 — 거주 여부가 입력되지 않았습니다 (${L.SECTION_16_1})`);
    else if (!input.ruralHousingResidentAtAcq) reasons.push(`2019.1.1.~2021.12.31. 취득분은 취득일 현재 해당 시·군·구에 거주해야 합니다 (${L.SECTION_16_1})`);
  }
  if (reasons.length > 0) return fail();

  // 취득세액 = 엔진 산출 취득세(중과 반영 · Q-7) — 280만원 이하 면제 · 초과 280만원 공제
  const d = calcFixedDeductionAmount({ assessedTax: acquisitionTax, acquisitionTax, cap: C.RURAL_CAP });
  legalBasis.push(L.MIN_TAX_EXCLUDED_177_2_16, ruralDecreeListBasis(acq, L.RURAL_EXEMPT_DECREE_4_7_5_16, L.RURAL_EXEMPT_DECREE_4_6_5_16));
  const share = input.acquisitionOwnershipShare;
  if (share !== undefined && share > 0 && share < 1) {
    warnings.push("공동취득 — 지분 취득 세액 기준으로 계산했습니다. 주택개량 대상자로 선정된 사람의 지분만 감면 대상이므로 이 계산의 취득자가 선정된 사람이어야 합니다(조심 2017지1037).");
  }
  warnings.push(
    `농어촌 주택개량 감면 적용 — ${L.SECTION_16_1}(최소납부 85% 적용 제외 — ${L.MIN_TAX_EXCLUDED_177_2_16}). ` +
    "정당한 사유 없이 취득일부터 3개월이 지날 때까지 상시 거주를 시작하지 않거나, 상시 거주 2년 전에 거주하지 않게 되거나, 2년 미만 거주 상태에서 매각·증여(수용된 협의취득 포함 — 조심 2022지0641)·다른 용도(임대 포함)로 사용하면 감면된 취득세를 추징합니다(§16②). " +
    "「취득세액 280만원」이 중과세율 세액인지에 대한 해석례는 찾지 못했습니다 — 계산된 취득세(중과 반영)로 판정했습니다(확인 필요).",
  );
  return {
    isEligible: true, amount: d.amount, reductionRate: d.reductionRate,
    formula: d.reductionRate === 1
      ? `취득세 ${won(acquisitionTax)}원 — 280만원 이하라 전액 면제(최소납부 적용 제외)`
      : `취득세 ${won(acquisitionTax)}원 − 280만원 공제 = ${won(acquisitionTax - d.amount)}원 (감면액 ${won(d.amount)}원)`,
    warnings, ineligibleReasons: [], legalBasis,
  };
}

// ───────────────────────── §75의6 ─────────────────────────

export function assessVacantHouseReduction(args: RegionalAssessArgs): RegionalHousingDetail {
  const { input, acquisitionDate, acquisitionTax } = args;
  const acq = acquisitionDate.slice(0, 10);
  const legalBasis: string[] = [L.SECTION_75_6_1, L.SECTION_75_6_2];
  const reasons: string[] = [];
  const warnings: string[] = [];
  const fail = (): RegionalHousingDetail => ({ isEligible: false, amount: 0, warnings, ineligibleReasons: reasons, legalBasis });

  if (args.propertyType !== "housing" && args.propertyType !== "building") {
    reasons.push(`${L.SECTION_75_6_1}는 주택 또는 건축물이 대상입니다.`);
  }
  pushLuxuryExclusion(input, acq, reasons, legalBasis);
  if (args.acquisitionCause !== "new_construction") {
    reasons.push(`${L.SECTION_75_6_1}는 빈집을 철거 후 신축하여 취득하는 경우가 대상입니다 — 현재 취득 원인은 신축이 아닙니다.`);
  }
  if (input.vacantHouseConfirmed === undefined) reasons.push(`(확인 필요) 빈집 해당 여부가 입력되지 않았습니다 (${L.SECTION_75_6_1})`);
  else if (!input.vacantHouseConfirmed) reasons.push(`「빈집 및 소규모주택 정비에 관한 특례법」 §2①1호 또는 「농어촌정비법」 §2 12호의 빈집이 아닙니다 (${L.SECTION_75_6_1})`);
  if (input.vacantHouseMultiUnit === undefined) {
    reasons.push(`(확인 필요) 철거한 빈집이 공동주택·오피스텔인지 입력되지 않았습니다 — 공동주택·오피스텔은 모든 세대가 빈집이어야 합니다 (${L.SECTION_75_6_1})`);
  } else if (input.vacantHouseMultiUnit) {
    if (input.vacantHouseAllUnitsVacant === undefined) {
      reasons.push(`(확인 필요) 공동주택·오피스텔은 모든 세대가 빈집인 경우로 한정합니다 — 모든 세대가 빈집이었는지 입력되지 않았습니다 (${L.SECTION_75_6_1})`);
    } else if (!input.vacantHouseAllUnitsVacant) {
      reasons.push(`공동주택·오피스텔은 모든 세대가 빈집인 경우로 한정합니다 — 일부 세대만 빈집이면 대상이 아닙니다 (${L.SECTION_75_6_1})`);
    }
  }

  const demolish = input.vacantHouseDemolishDate?.slice(0, 10);
  if (!demolish) {
    reasons.push(`(확인 필요) 빈집이 사실상 철거된 날(알 수 없으면 공부상 철거된 날)이 입력되지 않았습니다 (${L.SECTION_75_6_1})`);
  } else if (!isRealIsoDate(demolish)) {
    reasons.push(`철거일(${demolish})이 달력에 없는 날짜입니다.`);
  } else {
    const range = resolveVacantHouseRange(demolish, acq);
    if (range.failure === "demolished_before_start") {
      reasons.push(`철거일(${demolish})이 2026.1.1. 전입니다 — ${L.SECTION_75_6_1}는 개정규정 시행(2026.1.1.) 이후 빈집이 철거되는 경우부터 적용합니다.`);
    } else if (range.failure === "acquired_before_demolition") {
      reasons.push(`취득일(${acq})이 철거일(${demolish})보다 앞섭니다 — 빈집을 철거한 뒤 신축하여 취득해야 합니다 (${L.SECTION_75_6_1})`);
    } else if (range.failure === "after_three_years") {
      reasons.push(`취득일(${acq})이 철거일(${demolish})부터 3년 이내(${range.periodEnd}까지)가 아닙니다 (${L.SECTION_75_6_1})`);
    } else if (range.failure === "sunset") {
      reasons.push(`감면 기한 경과 — ${L.SECTION_75_6_1}는 2028년 12월 31일까지 경감합니다 (취득일 ${acq})`);
    }
  }
  const ordinance = readOrdinanceRate(input.vacantHouseOrdinanceRate, L.SECTION_75_6_2, reasons, warnings);
  if (reasons.length > 0) return fail();

  const share = input.acquisitionOwnershipShare !== undefined && input.acquisitionOwnershipShare > 0 && input.acquisitionOwnershipShare < 1
    ? input.acquisitionOwnershipShare : undefined;
  const r = calcLimited25(acquisitionTax, { ordinanceRate: ordinance, share, capped: true });
  if (share !== undefined) {
    warnings.push(`공동명의(지분 ${share}) — 75만원·150만원 한도에 취득 지분율을 곱해 계산했습니다. 공동명의 한도 단위는 해석례를 찾지 못했습니다(확인 필요).`);
  }
  if (input.vacantHouseDemolishDateKind === "registry") {
    warnings.push("철거일을 공부상 철거된 날로 입력했습니다 — 사실상 철거된 날을 알 수 없는 경우에만 쓸 수 있습니다(확인 필요).");
  }
  warnings.push(
    `빈집 정비 감면 적용 — ${L.SECTION_75_6_1}. 공동주택·오피스텔은 모든 세대가 빈집이어야 합니다. ` +
    "이 조문의 빈집 확인·철거일 판단·한도 단위에 대한 해석례는 찾지 못했습니다(확인 필요). 취득세에는 추징 규정이 없습니다.",
  );
  const lim1 = share ? applyRate(C.LIMIT_1, share) : C.LIMIT_1;
  const lim2 = share ? applyRate(C.LIMIT_2, share) : C.LIMIT_2;
  return {
    isEligible: true, amount: r.amount, baseAmount: r.base, baseUncapped: r.baseUncapped, ordinanceExtra: r.extra, capApplied: r.capApplied,
    reductionRate: C.RATE_25 + ordinance,
    formula:
      `취득세 ${won(acquisitionTax)}원 × 25% = ${won(r.baseUncapped)}원${r.baseUncapped > r.base ? ` → 한도 ${won(lim1)}원 적용 ${won(r.base)}원` : ""}` +
      (ordinance > 0 ? ` · 조례 추가 ${won(r.extra)}원(${pct(ordinance)}%) · 합산 ${won(r.base + r.extra)}원${r.base + r.extra > lim2 ? ` → 합산 한도 ${won(lim2)}원 적용 ${won(r.amount)}원` : ""}` : ""),
    warnings, ineligibleReasons: [], legalBasis,
  };
}
