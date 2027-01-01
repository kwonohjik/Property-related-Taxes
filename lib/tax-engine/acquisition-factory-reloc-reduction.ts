/**
 * 공장의 지방 이전 취득세 면제 판정 — 지방세특례제한법 §80① · 같은 법 시행규칙 §8 · §177의2①
 * (계획: docs/00-pm/acquisition-business-58-2-58-3-80.plan.md §2.3·D-4·D-8·D-8a·D-10·D-11 · Q-5·Q-7 · V-3 (a))
 *
 * 순서: 면제 → 초과액(규칙 §8③④) → §177의2 최소납부 85%. 감면은 후보로 얹는다 — 과세표준을 초과액으로 바꾸지 않는다.
 * 감면액 = 산출세액 − 초과액 세액(`recalc`) → 200만원 초과면 그 면제 대상 세액 × 85%. 교육세·6호는 초과액으로 다시 계산한 차이.
 * 지방세법 §13①② 중과(과밀억제권역·대도시 안 취득)가 걸리거나 「과밀억제권역 소재」면 불성립(후속 리뷰 Q-2) — 중과분을 빼는 D-4.4 경로는 §80에서 닿지 않는다.
 * 규칙 §8② 요건은 날짜를 입력받아 엔진이 판정한다(D-8a · 경계일은 확인 필요 고지). 필수 입력 미입력은 불성립 + 「…입력 필요」(차단은 ⑧·⑫).
 * 최소납부 시작일은 §80 전용(`FR_MIN_TAX_FROM` 2019.1.1.) — §31용 상수를 쓰지 않는다. 시점 게이트는 `acquisition-business-era.ts`.
 */
import { ACQUISITION_BUSINESS as L, ACQUISITION_BUSINESS_CONST as C, ACQUISITION_RENTAL_CONST as RC } from "./legal-codes";
import { factoryMinTaxApplies, periodEndIso, resolveFactoryRelocRange } from "./acquisition-business-era";
import { calcMinTax177_2 } from "./acquisition-min-tax-177-2";
import { isLuxuryReductionExcluded } from "./acquisition-surcharge/luxury";
import { reductionExclusionBasis } from "./acquisition-surcharge/luxury";
import { ruralDecreeListBasis } from "./acquisition-rural-decree-era";
import { natRuralReduction } from "./acquisition-nat-housing-scope";
import { applyRate, safeMultiplyThenDivide } from "./tax-utils";
import { addDays, format, isRealIsoDate, parseISO } from "./utc-date";
import type { BusinessReductionDetail, FactoryRelocAssessArgs } from "./types/acquisition-business.types";

const won = (n: number) => n.toLocaleString("ko-KR");
const RATE_6HO = 0.1;

/** 유상·원시 취득만(D-10) */
export const FACTORY_CAUSES: readonly string[] = ["purchase", "auction", "exchange", "new_construction", "extension", "reconstruction"];

export function assessFactoryRelocReduction(args: FactoryRelocAssessArgs): BusinessReductionDetail {
  const { input, taxBase, acquisitionTax: ctxTax, fullTax, additional } = args;
  const acq = args.acquisitionDate.slice(0, 10);
  const legalBasis: string[] = [L.SECTION_80_1, L.RULE_8, L.DECREE_39];
  const warnings: string[] = [];
  const reasons: string[] = [];
  const fail = (): BusinessReductionDetail => ({ isEligible: false, amount: 0, warnings, ineligibleReasons: reasons, legalBasis });

  const range = resolveFactoryRelocRange(acq);
  if (range === "before_start") {
    reasons.push(`취득일(${acq})이 2022.1.1. 전입니다 — 2022.1.1. 전 이전분은 법률 제18656호 부칙 제15조③에 따라 종전 규정(이전지 「대도시 외」)을 따르므로 이 계산기 범위 밖입니다(확인 필요).`);
    return fail();
  }
  if (range === "sunset") {
    reasons.push(`감면 기한 경과 — ${L.SECTION_80_1}는 2027년 12월 31일까지 면제합니다 (취득일 ${acq})`);
    return fail();
  }
  if (input.acquiredBy !== "individual" && input.acquiredBy !== "corporation") reasons.push(`${L.SECTION_80_1} 감면은 개인·법인 사업자가 취득하는 경우만 판정합니다.`);
  const isLand = args.propertyType === "land";
  if (!isLand && args.propertyType !== "building") reasons.push("물건 유형이 토지·건축물이 아니면 공장 지방 이전 감면 대상이 아닙니다.");
  if (!FACTORY_CAUSES.includes(args.acquisitionCause)) reasons.push("취득 원인이 유상취득(매매·경매·교환)·신축·증축·개축이 아니면 대상이 아닙니다(상속·증여 등 제외).");
  if (isLuxuryReductionExcluded(input, args.acquisitionDate)) reasons.push(`고급주택·골프장·고급오락장·고급선박 등 사치성 재산은 ${reductionExclusionBasis(args.acquisitionDate)}에 따라 감면 대상에서 제외됩니다.`);

  // 확인 칸(D-8)
  if (input.factoryRelocFromMajorCity === undefined) reasons.push("(입력 필요) 이전 전 공장이 대도시(과밀억제권역 · 산업단지 제외)에 있었는지 입력되지 않았습니다.");
  else if (!input.factoryRelocFromMajorCity) reasons.push(`이전 전 공장이 대도시(과밀억제권역, 산업단지 제외)에 있지 않으면 대상이 아닙니다 (${L.DECREE_39}).`);
  if (input.factoryRelocToOutsideCongestion !== "yes" && input.factoryRelocToOutsideCongestion !== "no") {
    reasons.push("(입력 필요) 이전지가 과밀억제권역 밖이고 공장 설치가 금지·제한되지 않는 지역인지 선택해야 합니다.");
  } else if (input.factoryRelocToOutsideCongestion === "no") {
    reasons.push("이전지가 과밀억제권역 외의 지역으로서 공장 설치가 금지되거나 제한되지 않는 지역이 아니면 대상이 아닙니다(§80①).");
  }
  // 후속 리뷰 Q-2 — §80 부동산은 과밀억제권역 밖(이전지)에 있다. 지방세법 §13①②(과밀억제권역·대도시 안 취득) 중과나
  // 「과밀억제권역 소재」 입력과 함께 성립할 수 없다 — 중과분을 뺀 세액에 85%를 거는 D-4.4 경로는 §80에서 닿지 않는다
  if (args.isCorpSurcharged13 || input.isMetropolitanCongestion === true) {
    reasons.push(`취득 부동산이 과밀억제권역 안이라고 입력했습니다(「과밀억제권역 소재」 또는 지방세법 §13①② 중과) — ${L.SECTION_80_1}는 과밀억제권역 외의 지역으로 이전한 후 취득하는 부동산만 대상입니다. 「법인·특수」 단계의 「과밀억제권역 소재」 또는 이 감면의 이전지 답을 확인하세요.`);
  }
  if (input.factoryRelocMovedAfter2022 === undefined) reasons.push("(입력 필요) 2022.1.1. 이후 이전했는지 입력되지 않았습니다.");
  else if (!input.factoryRelocMovedAfter2022) reasons.push("2022.1.1. 전에 이전한 경우는 종전 규정을 따르므로 범위 밖입니다(법률 제18656호 부칙 제15조③ · 확인 필요).");
  if (input.factoryRelocIndustryScale === undefined) reasons.push("(입력 필요) 규칙 §8① 업종(제조업 등)·생산설비 연면적 200㎡ 이상 요건 충족 여부가 입력되지 않았습니다.");
  else if (!input.factoryRelocIndustryScale) reasons.push("규칙 §8① 공장의 업종·규모(생산설비 건축물 연면적 200㎡ 이상) 요건을 충족하지 않으면 대상이 아닙니다.");

  // 규칙 §8② 날짜 요건(D-8a)
  const day = (v: string | undefined, label: string, required = true): string | undefined => {
    const d = v?.slice(0, 10);
    if (!d) { if (required) reasons.push(`(입력 필요) ${label}을 입력해야 합니다.`); return undefined; }
    if (!isRealIsoDate(d)) { reasons.push(`${label}(${d})이 달력에 없는 날짜입니다.`); return undefined; }
    return d;
  };
  const opStart = day(input.factoryRelocOldOperationStartDate, "대도시 공장 조업 시작일");
  const opStop = day(input.factoryRelocOldOperationStopDate, "대도시 공장 조업 중단일");
  const newStart = day(input.factoryRelocNewBusinessStartDate, "이전지 사업 시작일(예정일 가능)");
  const closed = day(input.factoryRelocOldClosedDate, "대도시 공장 철거·폐쇄일(예정일 가능)");
  if (input.factoryRelocOldLeased !== "yes" && input.factoryRelocOldLeased !== "no") reasons.push("(입력 필요) 대도시 공장이 임차한 공장인지 선택해야 합니다.");
  const trial = input.factoryRelocTrialRunDays;
  if (trial !== undefined && (!Number.isInteger(trial) || trial < 0)) reasons.push("시운전 기간(일)은 0 이상의 정수여야 합니다.");
  // 4호 — 토지만 취득하면 착공일, 건축물 또는 토지·건축물 동시 취득이면 사업 시작일로 판정(정당한 사유면 기한을 보지 않으므로 묻지 않는다)
  const justCause = input.factoryRelocJustCause === true;
  const withBuilding = input.factoryRelocLandWithBuilding;
  if (isLand && !justCause && withBuilding !== "yes" && withBuilding !== "no") reasons.push("(입력 필요) 토지를 건축물과 동시에 취득했는지 선택해야 합니다(규칙 §8②4호 — 동시 취득이면 6개월 안 사업 시작, 토지만이면 6개월 안 착공).");
  const landOnly = isLand && withBuilding === "no";
  const constStart = justCause || !landOnly ? day(input.factoryRelocConstructionStartDate, "착공일", false) : day(input.factoryRelocConstructionStartDate, "착공일(토지만 취득하면 6개월 안 공사 시작 · 정당한 사유가 있으면 생략)");
  if (reasons.length > 0) return fail();

  const leased = input.factoryRelocOldLeased === "yes";
  const confirmNotes: string[] = [];
  // 1호 — 이전한 공장의 사업을 시작하기 이전에 취득(같은 날은 충족으로 본다)
  if (acq > newStart!) reasons.push(`취득일(${acq})이 이전지 사업 시작일(${newStart}) 뒤입니다 — 규칙 §8②1호는 이전한 공장의 사업을 시작하기 이전에 취득해야 합니다.`);
  else if (acq === newStart) confirmNotes.push("취득일과 이전지 사업 시작일이 같은 날입니다 — 「시작하기 이전」에 같은 날을 포함하는 것으로 보았습니다(확인 필요).");
  // 2호 — 대도시 공장 6개월(임차 2년) 이상 계속 조업
  const months = leased ? C.FR_OPERATION_MONTHS_LEASED : C.FR_OPERATION_MONTHS;
  if (opStop! < opStart!) reasons.push(`대도시 공장 조업 중단일(${opStop})이 조업 시작일(${opStart}) 전입니다.`);
  else if (opStop! > closed!) reasons.push(`대도시 공장 조업 중단일(${opStop})이 철거·폐쇄일(${closed}) 뒤입니다 — 철거·폐쇄한 공장에서는 조업할 수 없으므로 날짜를 확인하세요 (규칙 §8②2호·3호).`);
  else {
    const opEnd = periodEndIso(opStart!, months);
    if (opStop! < opEnd) {
      reasons.push(`대도시 공장을 조업 시작일(${opStart})부터 ${leased ? "2년(임차)" : "6개월"} 이상 계속 조업하지 않았습니다 — 기간 만료일 ${opEnd}, 조업 중단일 ${opStop} (규칙 §8②2호).`);
      // 조업 시작일을 기간에 넣어 세면(초일 산입) 만료일이 하루 앞당겨질 수 있다 — 두 해석이 갈리는 날에만 고지(AF-10 · 월말 시작이면 같은 날이라 갈리지 않는다)
      const firstDayEnd = periodEndIso(format(addDays(parseISO(opStart!), -1), "yyyy-MM-dd"), months);
      if (opStop! >= firstDayEnd) {
        warnings.push(`조업 시작일(${opStart})을 기간에 넣어 세면 ${leased ? "2년" : "6개월"} 만료일이 ${firstDayEnd}라 조업 중단일(${opStop})에 요건을 충족합니다 — 이 계산기는 초일을 넣지 않고 세어 만료일 ${opEnd}로 보아 불성립으로 계산했으며, 초일 산입 여부는 해석례를 찾지 못했습니다(확인 필요).`);
      }
    }
  }
  // 3호 — 이전지 사업 시작일부터 6개월(시운전 기간 제외) 안에 대도시 공장 철거·폐쇄
  const trialDays = trial ?? 0;
  const closeFrom = format(addDays(parseISO(newStart!), trialDays), "yyyy-MM-dd");
  const closeEnd = periodEndIso(closeFrom, C.FR_CLOSE_MONTHS);
  if (closed! > closeEnd) reasons.push(`대도시 공장 철거·폐쇄일(${closed})이 이전지 사업 시작일(${newStart})부터 6개월(시운전 ${trialDays}일 제외) 기한(${closeEnd})을 넘었습니다 (규칙 §8②3호).`);
  else if (closed === closeEnd) confirmNotes.push(`철거·폐쇄일이 기한(${closeEnd}) 당일입니다 — 기한 경계 산입은 해석례를 찾지 못했습니다(확인 필요).`);
  // 4호 — 토지만 취득하면 취득일부터 6개월 안 공사 시작, 건축물 또는 토지·건축물 동시 취득은 6개월 안 사업 시작(정당한 사유 예외)
  const buildEnd = periodEndIso(acq, C.FR_CONSTRUCTION_MONTHS);
  if (justCause) {
    confirmNotes.push("규칙 §8②4호 단서 정당한 사유가 있다고 입력해 6개월 기한을 판정하지 않았습니다 — 정당한 사유의 인정은 사실관계에 따르므로 확인 필요입니다.");
  } else if (landOnly) {
    if (constStart! > buildEnd) reasons.push(`토지 취득일(${acq})부터 6개월 기한(${buildEnd}) 안에 공장용 건축물 공사를 시작하지 않았습니다 — 착공일 ${constStart} (규칙 §8②4호).`);
  } else if (newStart! > buildEnd) {
    reasons.push(`${isLand ? "토지와 건축물을 동시에 취득한" : "건축물"} 취득일(${acq})부터 6개월 기한(${buildEnd}) 안에 이전지 사업을 시작하지 않았습니다 — 사업 시작일 ${newStart} (규칙 §8②4호).`);
  }

  // 초과액(규칙 §8③④) — 세 칸은 함께 입력(부분 입력은 입력 필요). 모두 비면 초과액 입력 없음 → 0으로 계산하고 확인 필요 고지
  const old = input.factoryRelocOldTotal, nl = input.factoryRelocNewLandTotal, nb = input.factoryRelocNewBuildingTotal;
  const anyTotal = old !== undefined || nl !== undefined || nb !== undefined;
  let excess = 0;
  if (anyTotal) {
    if (old === undefined) reasons.push("(입력 필요) 이전 전 공장용 부동산 가액 합계를 입력해야 합니다.");
    if (nl === undefined) reasons.push("(입력 필요) 이전 후 공장용 토지 가액 합계(이번 취득 포함)를 입력해야 합니다.");
    if (nb === undefined) reasons.push("(입력 필요) 이전 후 공장용 건축물 가액 합계(이번 취득 포함)를 입력해야 합니다.");
    if (!input.factoryRelocValueBasis) reasons.push("(입력 필요) 가액 기준(사실상 취득가격 · 시가표준액)을 선택해야 합니다.");
    if ([old, nl, nb].some((v) => v !== undefined && (!Number.isFinite(v) || v < 0))) reasons.push("공장용 부동산 가액 합계는 0원 이상이어야 합니다.");
    if (reasons.length === 0) {
      const newTotal = nl! + nb!;
      if (newTotal <= 0) reasons.push("이전 후 공장용 부동산 가액 합계(토지 + 건축물)가 0원이라 초과액을 나눌 수 없습니다.");
      else {
        const total = Math.max(0, newTotal - old!);
        // 규칙 §8④ — 초과액을 토지·건축물 가액 비율로 나누어 각각 과세. 이번 취득이 토지면 토지분, 건축물이면 건축물분
        excess = Math.min(taxBase, safeMultiplyThenDivide(total, isLand ? nl! : nb!, newTotal));
      }
    }
  }
  if (reasons.length > 0) return fail();

  legalBasis.push(L.MIN_TAX_80, ruralDecreeListBasis(acq, L.RURAL_EXEMPT_DECREE_4_7_5_58_2_80, L.RURAL_EXEMPT_DECREE_4_6_5_58_2_80));
  const { tax: excessTax, additional: excessAdd } = args.recalc(excess);
  const exemptTax = Math.min(ctxTax, Math.max(0, fullTax - excessTax));

  // §177의2 — 200만원 초과면 면제 대상 세액(중과분 제외)의 85%. 시작일은 §80 전용(2019.1.1.) · 합산은 2022.1.1.부터
  let amount = exemptTax;
  let rate = 1;
  let minTaxApplied = false;
  let minFormula: string;
  if (factoryMinTaxApplies(acq)) {
    const prior = input.minTaxSameOwnerPriorTax;
    if (prior === undefined && args.minTaxJudgeTax <= RC.MIN_TAX_CAP) {
      reasons.push("(입력 필요) 1년 이내 동일 소유자·연접 부동산에서 산출한 취득세 합계(없으면 0)를 입력해야 최소납부(200만원) 판정을 할 수 있습니다.");
      return fail();
    }
    const minTaxBase = ctxTax > 0 ? safeMultiplyThenDivide(args.minTaxBaseTax, exemptTax, ctxTax) : 0;
    const minTax = calcMinTax177_2({ acquisitionTax: fullTax, judgeTax: args.minTaxJudgeTax, priorTax: prior ?? 0, minTaxBaseTax: minTaxBase, exemptAmount: exemptTax });
    if (minTax.applied) {
      minTaxApplied = true;
      amount = minTax.amount;
      rate = RC.MIN_TAX_RATE;
      minFormula = `산출세액 ${won(minTax.judgedTax)}원 > ${won(RC.MIN_TAX_CAP)}원 — 최소납부 100분의 85 감면 = ${won(minTaxBase)}원 × 85% = ${won(amount)}원`;
    } else {
      minFormula = `산출세액 ${won(minTax.judgedTax)}원 ≤ ${won(RC.MIN_TAX_CAP)}원 — 취득세 면제 유지 = ${won(amount)}원`;
    }
  } else {
    minFormula = `취득세 면제 = ${won(amount)}원`;
  }

  // 초과액이 있으면 교육세·6호는 초과액으로 다시 계산한 차이(면제 대상 몫)에 감면율을 건다(§29①·§92와 같은 excessSurtax 경로).
  // 본세와 같은 순서 — min(남은 값, 면제 대상 몫) × 감면율(상한 뒤 율). 율 뒤 상한이면 §73 등 1차 감면 뒤 남은 값 전액이 감면된다(AF-05)
  let eduRed: number | undefined;
  let rural6Red: number | undefined;
  if (excess > 0) {
    const rem = args.remainingSurtax ?? { localEducationTax: additional.localEducationTax, ruralSpecialTax: args.ruralSpecialTax, ruralSpecialTaxBase: additional.ruralSpecialTaxBase };
    const exemptEdu = Math.max(0, additional.localEducationTax - excessAdd.localEducationTax);
    eduRed = applyRate(Math.min(rem.localEducationTax, exemptEdu), rate);
    const R = additional.ruralSpecialTaxBase;
    const remR = rem.ruralSpecialTaxBase;
    if (R !== undefined && remR !== undefined && rem.ruralSpecialTax > 0) {
      const exemptR = Math.min(remR, Math.max(0, R - (excessAdd.ruralSpecialTaxBase ?? 0)));
      const after = applyRate(remR - applyRate(exemptR, rate), RATE_6HO);
      // 일부만 서민주택이면 전부 과세 기준 산식을 비율로 나눈다(반증 R-2)
      rural6Red = natRuralReduction({ ruralBefore: rem.ruralSpecialTax, baseR: remR, ruralAfter: after, scope: additional.natHousingScope });
    } else rural6Red = 0;
  }

  warnings.push(...confirmNotes);
  if (acq < newStart! || closed! > acq || (constStart !== undefined && constStart > acq)) {
    warnings.push("사업 시작일·철거·폐쇄일·착공일이 취득일 뒤(예정일)이면 예정일 기준으로 판정했습니다 — 기한 안에 이행하지 않으면 감면 요건을 충족하지 못해 추징 대상이 됩니다.");
  }
  warnings.push(
    "공장의 지방 이전 감면 적용 — 이전 전 생산하던 제품을 대도시에서 다시 설치하거나, 해당 사업에 직접 사용한 기간이 2년 미만인 상태에서 매각·증여·다른 용도 사용하면 추징합니다(계산에 반영하지 않음). 기회발전특구 이전(§80의2)은 이 감면 대상이 아닙니다.",
    "면제 → 초과액 → 최소납부 85% 순서와, 초과액이 있을 때 85%를 면제 대상 세액(초과액 세액 제외)에 거는 결합 방식은 직접 해석례를 찾지 못했습니다(확인 필요). 85% 감면에서 지방교육세 감면율도 85%로 보았습니다(확인 필요).",
  );
  if (!anyTotal) {
    // 화면은 초과액 질문 「아니오」면 네 칸을 빼고 보낸다(④) — 「입력하지 않아」가 아니라 답한 사실과 맞는 문구(AF-13 (a))
    warnings.push("이전 후 공장용 부동산 가액 합계가 이전 전 가액 합계를 넘지 않는 것으로 보아 규칙 §8③ 초과액 없음으로 계산했습니다 — 넘으면 그 초과액에는 취득세를 과세합니다.");
  }
  // §13①~④는 위에서 불성립 — 남는 중과는 §13⑤ 사치성뿐인데 그것도 §177로 불성립이라 방어 고지로만 남긴다
  if (args.isSurcharged && !args.isCorpSurcharged13) warnings.push("다주택·사치성 등 그 밖의 중과가 함께 걸려 면제를 중과 반영 세액에 적용했습니다(확인 필요).");

  const formula = excess > 0
    ? `초과액 ${won(excess)}원 → 초과액 세액 ${won(excessTax)}원은 면제하지 않음 · 면제 대상 세액 ${won(exemptTax)}원 · ${minFormula}`
    : minFormula;
  return {
    isEligible: true, amount, reductionRate: rate, excess, excessTax, minTaxApplied,
    localEducationTaxReduction: eduRed, ruralSpecialTaxReduction: rural6Red,
    formula, warnings, ineligibleReasons: [], legalBasis,
  };
}
