/**
 * 주거환경개선·재개발 감면 — 종전 규정 경로 (계획: docs/00-pm/acquisition-redevelopment-74.plan.md §2.6·§3.1 D-13~D-20 · Q-1 결정)
 *
 * | 경로 | 대상 | 규정 |
 * |---|---|---|
 * | 2020.1.1. 전 사업시행계획 인가 | 시행자 | 종전 §74③1·2·3호 75% 경감(대상 유형 해당) · 재개발 체비지·보류지는 종전 §74① 면제 → §177의2 |
 * | 〃 | 소유자 | 종전 §74③4·5호 면제(대상 유형 + 전용 85㎡ 이하 · 고시일 소유자) → §177의2 · 그 밖은 종전 §74① 면제분(청산금·초과액 과세분 제외) → §177의2 |
 * | 재개발 소유자 · (2022.12.31. 이전 취득 또는 관리처분 인가 2023.1.1. 전) | 소유자 | 2020.1.15. 시행본 §74①② 면제분 → §177의2 + 과세분에 종전 §74⑤3호 경감(75%·50%) |
 *
 * 종전 ① 소유자 = 「해당 사업의 대상이 되는 부동산의 소유자(상속인을 포함한다 …)」 — 정비구역지정 고시일 한정이 없다(단서 2호가 승계취득자를
 * 전제한다). 고시일 현재 소유자 요건은 종전 ③4·5호와 종전 ⑤3호(과세분 경감)에만 있다 → 재개발 소유자는 고시일 지위 「해당 없음」이어도 ① 면제분 계산.
 * 단서 2호 승계취득자 = 사업시행인가(승계취득일 현재 「소득세법」 §104의2① 지정지역이면 정비구역 지정) 이후 환지 이전 승계취득 — 화면 질문이 괄호까지 묻는다.
 * 종전 ① 소유자 면제 = §73 초과액 구조 — 과세분 P를 뺀 나머지를 면제한다. P = 원조합원 청산금 부담액 · 승계취득자 max(청산금, 초과액)
 * (종전 영 §35② 초과액 = 취득부동산 과세표준 − 승계취득 당시 과세표준). 단서 1호·2호가 같은 가액 증가분을 가리켜 합산하지 않는다(확인 필요).
 * 과세분 세액은 전체 가액으로 정한 세율(`recalc`)로 구한다.
 */
import { ACQUISITION_CONST } from "./legal-codes";
import { ACQUISITION_RENTAL_CONST as RC } from "./legal-codes";
import { ACQUISITION_URBAN_REDEV } from "./legal-codes";
import { ACQUISITION_URBAN_REDEV_CONST as C } from "./legal-codes";
import { exemptWithMinTax } from "./acquisition-urban-redev-common";
import { won } from "./acquisition-urban-redev-common";
import { ruralExemptBasisOf } from "./acquisition-urban-redev-common";
import type { UrbanRedevCtx } from "./acquisition-urban-redev-common";
import { round2 } from "./area-utils";
import { natRuralReduction } from "./acquisition-nat-housing-scope";
import { applyRate, safeMultiplyThenDivide } from "./tax-utils";
import type { UrbanRedevDetail } from "./types/acquisition-urban-redev.types";

const pct = (r: number) => `${Number((r * 100).toFixed(2))}%`;

export function assessLegacyUrbanRedev(ctx: UrbanRedevCtx): UrbanRedevDetail {
  const { args, regime, warnings, reasons, legalBasis, base, fail } = ctx;
  const { input, acquisitionTax } = args;
  const project = input.urbanRedevProject!;
  const clause = input.urbanRedevClause!;
  const isHI = project === "housing_improvement";
  const housing = args.propertyType === "housing";
  const area = input.areaSqm === undefined ? undefined : round2(input.areaSqm);
  const status = input.urbanRedevOwnerStatus;

  if (regime.route === "legacy_a") {
    warnings.push("사업시행계획 인가일이 2020.1.1. 전이라 종전 지방세특례제한법 §74①·③(2019.12.31.까지 시행본)을 적용했습니다 — 개정 부칙이 2020.1.1. 전 인가 사업은 종전 규정에 따르도록 정합니다. 종전 시행본은 현행 법령 검색에 나오지 않습니다.");
    legalBasis.push(ACQUISITION_URBAN_REDEV.LEGACY_74_3, ACQUISITION_URBAN_REDEV.LEGACY_74_1);
  } else {
    warnings.push("재개발 소유자가 관리처분계획 인가 2023.1.1. 전(또는 취득 2022.12.31. 이전)이라 종전 지방세특례제한법 §74①②(관리처분계획에 따라 취득하는 토지·건축물 면제)와 종전 ⑤3호(청산금 상당 부동산 포함 경감)를 적용했습니다. 종전 시행본은 현행 법령 검색에 나오지 않습니다.");
    legalBasis.push(ACQUISITION_URBAN_REDEV.LEGACY_74_1, ACQUISITION_URBAN_REDEV.SECTION_74_5, ACQUISITION_URBAN_REDEV.LEGACY_DECREE_35_1, ACQUISITION_URBAN_REDEV.LEGACY_DECREE_35_2);
  }

  if (isHI && clause === "developer_plan_house") {
    reasons.push("주거환경개선사업에는 시행자가 관리처분계획에 따라 취득하는 주택 호가 없습니다 — 시행자 대지조성 또는 소유자를 선택하세요.");
    return fail();
  }

  // ── 시행자 ──
  if (clause !== "owner") {
    if (!isHI && clause === "developer_reserved") {
      // 종전 §74① — 사업시행자가 취득하는 체비지 또는 보류지 면제 → §177의2(종전 ① 면제 2020.1.1.~)
      const ex = exemptWithMinTax(ctx, { exemptAmount: acquisitionTax, minTaxBaseTax: args.minTaxBaseTax });
      if (!ex) return fail();
      return {
        ...base, isEligible: true, amount: ex.amount, reductionRate: ex.rate, minTaxApplied: ex.minTaxApplied, minTaxJudgedTax: ex.minTaxJudgedTax,
        formula: `종전 §74① 재개발 시행자 체비지·보류지 면제 — ${ex.formula}`, warnings, ineligibleReasons: [], legalBasis,
        ruralExemptBasis: ruralExemptBasisOf(ctx, { legacy74_1: true, list8: false }), reductionSection: ACQUISITION_URBAN_REDEV.LEGACY_74_1,
      };
    }
    // 종전 §74③1·2·3호 — 대상 유형 해당 시 75% 경감
    const scopeText = isHI
      ? "주거환경개선사업을 도시저소득 주민이 집단거주하는 지역으로서 정비기반시설이 극히 열악하고 노후·불량건축물이 과도하게 밀집한 지역의 주거환경을 개선하는 경우"
      : "재개발사업을 정비기반시설이 열악하고 노후·불량건축물이 밀집한 지역에서 주거환경개선을 하는 경우";
    if (input.urbanRedevOldScopeType === undefined) reasons.push(`종전 §74③ 대상 유형 해당 여부(${scopeText})를 선택해야 합니다.`);
    else if (!input.urbanRedevOldScopeType) reasons.push(`종전 §74③은 ${scopeText}로 한정합니다 — 해당하지 않으면 시행자 경감 대상이 아닙니다.`);
    const housingOnly = isHI || clause === "developer_plan_house";
    if (housingOnly && !housing) reasons.push("종전 §74③ 시행자 주택 호(재개발 관리처분계획 주택 · 주거환경개선 시행자 주택)는 주택 취득만 대상입니다.");
    if (reasons.length > 0) return fail();
    const amount = applyRate(acquisitionTax, C.RATE_75);
    return {
      ...base, isEligible: true, amount, reductionRate: C.RATE_75, minTaxApplied: false, warnings, ineligibleReasons: [], legalBasis,
      ruralExemptBasis: ruralExemptBasisOf(ctx, { legacy74_1: false, list8: true }), reductionSection: ACQUISITION_URBAN_REDEV.LEGACY_74_3,
      formula: `종전 §74③ 시행자 취득 — 산출세액 ${won(acquisitionTax)}원 × 감면율 ${pct(C.RATE_75)} = 감면액 ${won(amount)}원`,
    };
  }

  // ── 소유자 공통 ──
  if (!status) reasons.push("정비구역지정 고시일 현재 지위(소유자 / 상속인 / 해당 없음)를 선택해야 합니다.");
  else if (status === "none" && isHI) reasons.push("정비구역지정 고시일 현재 부동산의 소유자(상속인 포함)가 아니면 종전 §74③5호 소유자 면제 대상이 아닙니다.");
  // 재개발 소유자: 종전 ①은 고시일 한정이 없다 — 「해당 없음」(승계조합원·고시일 뒤 매수자)도 ① 면제분으로 간다.
  // 고시일 현재 소유자(상속인 포함)만 받는 것은 종전 ③4호 지름길과 종전 ⑤3호 과세분 경감이다.
  const noticeDateOwner = status === "owner" || status === "heir";
  if (regime.route === "legacy_a" && input.urbanRedevOldScopeType === undefined) {
    reasons.push("종전 §74③ 대상 유형 해당 여부를 선택해야 합니다(재개발 = 주거환경개선형 · 주거환경개선 = 도시저소득 주민 집단거주 지역).");
  }
  if (reasons.length > 0) return fail();

  if (isHI) {
    // 종전 §74③5호 — 고시일 소유자가 스스로 개량하거나 도시정비법 §23①4호 방법의 85㎡ 이하 주택 → 면제 → §177의2(2019.1.1.~)
    if (!input.urbanRedevOldScopeType) reasons.push("종전 §74③은 주거환경개선사업을 도시저소득 주민이 집단거주하는 지역으로서 정비기반시설이 극히 열악하고 노후·불량건축물이 과도하게 밀집한 지역의 주거환경을 개선하는 경우로 한정합니다 — 해당하지 않으면 소유자 면제 대상이 아닙니다.");
    const method = input.urbanRedevImproveMethod;
    if (!method) reasons.push("개량 방법(스스로 개량 / 사업 시행)을 선택해야 합니다.");
    else if (method === "method_4") {
      if (area === undefined) reasons.push("전용면적을 입력해야 합니다(사업 시행 방법은 전용 85㎡ 이하만 대상).");
      else if (area > C.AREA_85) reasons.push(`전용면적 ${area}㎡가 85㎡를 넘습니다 — 사업 시행으로 취득하는 주택은 전용 85㎡ 이하만 면제 대상입니다.`);
    }
    if (!housing) reasons.push("종전 §74③5호는 주택 취득만 대상입니다.");
    if (reasons.length > 0) return fail();
    const ex = exemptWithMinTax(ctx, { exemptAmount: acquisitionTax, minTaxBaseTax: args.minTaxBaseTax });
    if (!ex) return fail();
    return {
      ...base, isEligible: true, amount: ex.amount, reductionRate: ex.rate, minTaxApplied: ex.minTaxApplied, minTaxJudgedTax: ex.minTaxJudgedTax,
      formula: `종전 §74③5호 ${method === "self_improve" ? "스스로 개량" : "사업 시행(전용 85㎡ 이하)"} 면제 — ${ex.formula}`, warnings, ineligibleReasons: [], legalBasis,
      ruralExemptBasis: ruralExemptBasisOf(ctx, { legacy74_1: false, list8: true }), reductionSection: ACQUISITION_URBAN_REDEV.LEGACY_74_3,
    };
  }

  // ── 재개발 소유자 ──
  if (input.urbanRedevIsSuccessor === undefined) reasons.push("사업시행인가(승계취득일 현재 지정지역이면 정비구역 지정) 이후 환지 이전 승계취득 여부를 선택해야 합니다.");
  if (reasons.length > 0) return fail();
  const isSuccessor = input.urbanRedevIsSuccessor === true;

  // 종전 §74③4호 — 대상 유형 + 고시일 소유자(승계 아님) + 주택 전용 85㎡ 이하: 청산금 상당 부동산까지 전부 면제
  if (regime.route === "legacy_a" && input.urbanRedevOldScopeType === true && noticeDateOwner && !isSuccessor && housing && area !== undefined && area <= C.AREA_85) {
    const ex = exemptWithMinTax(ctx, { exemptAmount: acquisitionTax, minTaxBaseTax: args.minTaxBaseTax });
    if (!ex) return fail();
    return {
      ...base, isEligible: true, amount: ex.amount, reductionRate: ex.rate, minTaxApplied: ex.minTaxApplied, minTaxJudgedTax: ex.minTaxJudgedTax,
      formula: `종전 §74③4호 재개발 소유자 전용 85㎡ 이하 주택(청산금 상당 부동산 포함) 면제 — ${ex.formula}`, warnings, ineligibleReasons: [], legalBasis,
      ruralExemptBasis: ruralExemptBasisOf(ctx, { legacy74_1: false, list8: true }), reductionSection: ACQUISITION_URBAN_REDEV.LEGACY_74_3,
    };
  }

  return compositeOwner(ctx, { relief: regime.route === "legacy_bc", noticeDateOwner, isSuccessor });
}

/** 종전 §74① 소유자 면제분 + (경로 ⓑⓒ) 과세분에 종전 ⑤3호 경감 */
function compositeOwner(ctx: UrbanRedevCtx, o: { relief: boolean; noticeDateOwner: boolean; isSuccessor: boolean }): UrbanRedevDetail {
  const { args, regime, warnings, reasons, legalBasis, base, fail } = ctx;
  const { input, taxBase, acquisitionTax } = args;
  const area = input.areaSqm === undefined ? undefined : round2(input.areaSqm);
  const housing = args.propertyType === "housing";
  const liq = input.urbanRedevLiquidationAmount;
  const priorBase = input.urbanRedevSuccessorPriorBase;
  if (liq === undefined) reasons.push("청산금 부담액을 입력해야 합니다(없으면 0).");
  if (o.isSuccessor && priorBase === undefined) reasons.push("승계취득 당시 취득세 과세표준을 입력해야 합니다.");
  if (reasons.length > 0) return fail();

  // 과세분 과세표준 — 원조합원 청산금 · 승계취득자 max(청산금, 초과액)
  const excess = o.isSuccessor ? Math.max(0, taxBase - priorBase!) : 0;
  const taxablePart = Math.min(taxBase, Math.max(liq!, excess));
  const taxableRecalc = taxablePart > 0 ? args.recalc(taxablePart) : undefined;
  const taxableTax = Math.min(acquisitionTax, taxableRecalc?.tax ?? 0);
  const exemptTax = acquisitionTax - taxableTax;
  if (taxableTax > 0 && args.inStack) {
    reasons.push("토지수용 대체취득(§73) 면제 뒤 남은 세액에는 종전 소유자 면제분·과세분 나눔 계산을 지원하지 않습니다 — 확인 필요.");
    return fail();
  }

  // 과세분 경감 — 종전 ⑤3호(경로 ⓑⓒ): 1가구 1주택 · 전용 60㎡ 이하 75% · 85㎡ 이하 50%
  let reliefRate = 0;
  if (o.relief && taxableTax > 0) {
    if (!o.noticeDateOwner) {
      warnings.push("종전 ⑤3호 과세분 경감은 정비구역지정 고시일 현재 부동산의 소유자가 받는 것이라 고시일 현재 소유자(상속인 포함)가 아닌 경우에는 적용하지 않았습니다.");
    } else if (!housing) {
      warnings.push("종전 ⑤3호는 주택 취득만 대상이라 과세분 경감은 적용하지 않았습니다.");
    } else {
      const household = input.urbanRedevHousehold;
      if (!household) reasons.push("취득일 현재 세대의 주택 보유(1가구 1주택 / 일시적 2주택 / 그 밖)를 선택해야 합니다.");
      if (area === undefined) reasons.push("전용면적을 입력해야 합니다(과세분 경감 — 60㎡ 이하 100분의 75 · 60㎡ 초과 85㎡ 이하 100분의 50).");
      if (reasons.length > 0) return fail();
      if (household === "other") warnings.push("취득으로 1가구 1주택(일시적 2주택 포함)이 되지 않아 과세분 경감은 적용하지 않았습니다(시행령 §35③~⑤).");
      else if (area! > C.AREA_85) warnings.push(`전용면적 ${area}㎡가 85㎡를 넘어 과세분 경감은 적용하지 않았습니다.`);
      else {
        reliefRate = area! <= C.AREA_60 ? C.RATE_75 : C.RATE_50;
        legalBasis.push(ACQUISITION_URBAN_REDEV.DECREE_35_3, ACQUISITION_URBAN_REDEV.DECREE_35_4, ACQUISITION_URBAN_REDEV.DECREE_35_5);
      }
    }
  }

  const exemptBase = acquisitionTax > 0 ? safeMultiplyThenDivide(exemptTax, args.minTaxBaseTax, acquisitionTax) : 0;
  const ex = exemptWithMinTax(ctx, { exemptAmount: exemptTax, minTaxBaseTax: exemptBase });
  if (!ex) return fail();
  const relief = applyRate(taxableTax, reliefRate);
  const amount = ex.amount + relief;

  warnings.push("산출세액 200만원 판정(최소납부)은 해당 취득의 산출세액 전체로 했습니다 — 면제분만으로 볼지는 해석례를 찾지 못했습니다(확인 필요).");
  if (o.isSuccessor) warnings.push("승계취득자는 단서 1호(청산금 상당 부동산)와 2호(초과액 상당 부동산)가 같은 가액 증가분을 가리켜 합산하지 않고 큰 쪽을 과세분으로 봤습니다(확인 필요).");
  if (o.relief && regime.route === "legacy_bc" && args.acquisitionDate.slice(0, 10) <= C.LEGACY_180_UNTIL) {
    warnings.push("2020.1.1.~2022.12.31. 취득은 종전 ⑤3호를 면제 뒤 과세분에만 적용하는 방식이 명시되어 있지 않습니다(2023.1.1. 전 관리처분 인가 경과조치는 그렇게 명시) — 같은 방식으로 계산했습니다(확인 필요).");
  }

  const formulaParts = [
    taxablePart > 0
      ? `과세분 과세표준 ${won(taxablePart)}원(${o.isSuccessor ? "청산금·초과액 중 큰 쪽" : "청산금 부담액"}) → 세액 ${won(taxableTax)}원`
      : "과세분 없음(청산금 0원)",
    `면제분 ${won(exemptTax)}원 ${ex.minTaxApplied ? `→ 산출세액 ${won(ex.minTaxJudgedTax)}원이 ${won(RC.MIN_TAX_CAP)}원을 넘어 100분의 85 감면(§177의2) = ${won(ex.amount)}원` : `면제 = ${won(ex.amount)}원`}`,
    ...(relief > 0 ? [`과세분 세액 ${won(taxableTax)}원 × ${pct(reliefRate)} 경감 = ${won(relief)}원`] : []),
  ];
  const formula = `${formulaParts.join(" · ")} → 감면액 합계 ${won(amount)}원`;
  // 감면분 농특세 근거 — 면제분은 종전 §74①(12호 목록), 과세분 종전 ⑤3호 경감이 실제로 있으면 8호 목록을 덧붙인다
  const ruralExemptBasis = ruralExemptBasisOf(ctx, { legacy74_1: true, list8: relief > 0 });

  // 부가세 — 면제분·과세분 지방교육세·6호 과표를 나눠 각 감면율을 적용(감면율이 둘로 갈려 단일 감면율 경로를 쓸 수 없다)
  if (taxableTax === 0) {
    return {
      ...base, isEligible: true, amount, reductionRate: ex.rate, minTaxApplied: ex.minTaxApplied, minTaxJudgedTax: ex.minTaxJudgedTax,
      exemptTax, taxablePart, taxablePartTax: 0, formula, warnings, ineligibleReasons: [], legalBasis, ruralExemptBasis, reductionSection: ACQUISITION_URBAN_REDEV.LEGACY_74_1,
    };
  }
  const eduTotal = args.additional.localEducationTax;
  const eduTaxable = Math.min(eduTotal, taxableRecalc?.additional.localEducationTax ?? 0);
  const localEducationTaxReduction = applyRate(eduTotal - eduTaxable, ex.rate) + applyRate(eduTaxable, reliefRate);
  let ruralSpecialTaxReduction = 0;
  const R = args.additional.ruralSpecialTaxBase ?? 0;
  if (args.ruralSpecialTax > 0 && R > 0) {
    const Rp = Math.min(R, taxableRecalc?.additional.ruralSpecialTaxBase ?? 0);
    const after = (Rp - applyRate(Rp, reliefRate)) + ((R - Rp) - applyRate(R - Rp, ex.rate));
    // 일부만 서민주택이면 이 산식(전부 과세 기준 R)을 비율로 나눈다 — 안 나누면 감면 전 6호(partial)보다 커 0으로 떨어진다(반증 R-2)
    ruralSpecialTaxReduction = natRuralReduction({ ruralBefore: args.ruralSpecialTax, baseR: R, ruralAfter: applyRate(after, ACQUISITION_CONST.RURAL_SURCHARGE_RATE), scope: args.additional.natHousingScope });
  }
  return {
    ...base, isEligible: true, amount, minTaxApplied: ex.minTaxApplied, minTaxJudgedTax: ex.minTaxJudgedTax,
    exemptTax, taxablePart, taxablePartTax: taxableTax, localEducationTaxReduction, ruralSpecialTaxReduction,
    formula, warnings, ineligibleReasons: [], legalBasis, ruralExemptBasis, reductionSection: ACQUISITION_URBAN_REDEV.LEGACY_74_1,
  };
}
