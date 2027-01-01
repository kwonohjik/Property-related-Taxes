/**
 * 토지수용 등 대체취득 취득세 감면 판정 — 지방세특례제한법 §73 · 같은 법 시행령 §34
 * (계획: docs/00-pm/acquisition-replacement-73.plan.md §3·§5 · 결정 Q-1~Q-5 2026-12-17)
 *
 * 감면 후보로 얹는다(D-1) — 과세표준을 초과액으로 바꾸지 않는다. 감면액 = 산출세액 − 초과액 세액(D-2),
 * 지방교육세·농특세 6호는 초과액으로 다시 계산한 차이(D-5 · `recalc`). 감면분 농특세는 비과세(영 §4⑦5호·④).
 * 필수 입력 미입력은 불성립 + 「…입력 필요」 사유(차단은 화면 ⑧ · Zod ⑫ 몫) — 빈칸을 0·false로 메꾸지 않는다.
 * 시점 게이트는 `acquisition-replacement-era.ts` 단일 소스. 날짜는 문자열 비교(`new Date` 직접 호출 금지).
 */
import { ACQUISITION, ACQUISITION_REPLACEMENT, ACQUISITION_REPLACEMENT_CONST as C } from "./legal-codes";
import { resolveReplacementEra } from "./acquisition-replacement-era";
import { isLuxuryReductionExcluded } from "./acquisition-surcharge/luxury";
import { reductionExclusionBasis } from "./acquisition-surcharge/luxury";
import { ruralDecreeListBasis } from "./acquisition-rural-decree-era";
import type { AdditionalTaxResult } from "./acquisition-tax-rate";
import { format, parseISO } from "./utc-date";
import { periodEndFromMonths } from "./civil-period";
import type { ReplacementDetail, ReplacementExcessMethod, ReplacementReductionInput } from "./types/acquisition-replacement.types";

const won = (n: number) => n.toLocaleString("ko-KR");
/** 「~한 날부터 N개월」 만료일 — 지방세기본법 §23 → 민법 §157(초일 불산입)·§160②③. 평년 2.28. + 1년 = 윤년 2.29. */
const plusMonths = (iso: string, n: number) => format(periodEndFromMonths(parseISO(iso), n), "yyyy-MM-dd");

/** 대체취득 원인 — 문언 「계약을 체결하거나 건축허가를 받고」(D-6 · Q-4: 공매·경매·교환 포함) */
export const REPLACEMENT_CAUSES: readonly string[] = ["purchase", "new_construction", "auction", "exchange"];

/** 초과액에 부과하는 취득세·부가세 재계산 — 호출부(`acquisition-tax.ts`)가 중과·세율 맥락을 닫아서 넘긴다 */
export type ReplacementRecalc = (excess: number) => { tax: number; additional: AdditionalTaxResult };

export interface ReplacementArgs {
  input: ReplacementReductionInput & { standardValue?: number; isLuxuryProperty?: boolean; luxuryType?: string };
  propertyType: string;
  acquisitionCause: string;
  /** §20 확정 취득일 */
  acquisitionDate: string;
  /** 지방세법 §10 취득세 과세표준 */
  taxBase: number;
  /** 중과 반영 산출 취득세 */
  acquisitionTax: number;
  /** 적용 세율(산식 표시용) */
  appliedRate: number;
  /** 감면 전 부가세 · 농특세 6호(비과세 판정 반영 후) */
  additional: AdditionalTaxResult;
  ruralSpecialTax: number;
  recalc: ReplacementRecalc;
  /** §13①~④ 법인·§13의2 다주택·사치성 등 중과가 걸렸는가 — Q-2 고지 */
  isSurcharged: boolean;
}

export function assessReplacementReduction(args: ReplacementArgs): ReplacementDetail {
  const { input, acquisitionDate, taxBase, acquisitionTax } = args;
  const regime = resolveReplacementEra(acquisitionDate);
  const legalBasis: string[] = [ACQUISITION_REPLACEMENT.SECTION_73];
  const warnings: string[] = [];
  const reasons: string[] = [];
  const base = { amount: 0, localEducationTaxReduction: 0, ruralSpecialTaxReduction: 0 };
  const fail = (): ReplacementDetail => ({
    ...base, isEligible: false, path: input.replacementPath, warnings, ineligibleReasons: reasons, legalBasis,
  });

  if (regime.outOfRange) {
    reasons.push(`취득일(${acquisitionDate})이 2011.1.1. 전입니다 — 이 계산기는 2011.1.1. 이후 취득분만 판정합니다(그 전은 구 지방세법 §109 — 확인 필요).`);
    return fail();
  }
  if (!input.replacementPath) {
    reasons.push("대체취득(§73①)인지 환매권 행사 매수(§73③)인지 선택해야 합니다.");
    return fail();
  }
  if (!REPLACEMENT_CAUSES.includes(args.acquisitionCause)) {
    reasons.push("취득 원인이 매매(분양 포함)·신축(건축허가)·공매·경매·교환이 아니면 대체취득 감면 대상이 아닙니다(증여·상속·부담부증여 등 제외 — 「계약을 체결하거나 건축허가를 받고」).");
    return fail();
  }
  // 사치성 판정 기준일은 §20 취득일(분양 경로의 분양계약일 effectiveAcq가 아니다 — 납세의무 성립 시점)
  if (isLuxuryReductionExcluded(input, acquisitionDate)) {
    // 대체취득은 특칙 §73②(「지방세법」 제13조제5항에 따른 과세대상 → 취득세 부과), 환매권(§73③)은 §73②가 걸리지 않아 §177
    const repurchase = input.replacementPath === "repurchase";
    const basis = repurchase ? reductionExclusionBasis(acquisitionDate) : ACQUISITION_REPLACEMENT.SECTION_73_2;
    reasons.push(repurchase
      ? `고급주택·골프장·고급오락장·고급선박 등 사치성 재산은 ${basis}에 따라 감면 대상에서 제외됩니다.`
      : `${ACQUISITION.LUXURY_SURCHARGE_PROVISION} 과세대상(고급주택·골프장·고급오락장·고급선박 등 사치성 재산)을 대체취득하면 ${basis}에 따라 감면하지 않고 취득세를 부과합니다.`);
    // 환매권 경로는 경로를 고른 뒤의 불성립이라 첫 줄도 성립 때와 같이 §73③
    if (repurchase) legalBasis.splice(0, 1, ACQUISITION_REPLACEMENT.SECTION_73_3);
    legalBasis.push(basis);
    return fail();
  }
  if (args.acquisitionCause === "auction" || args.acquisitionCause === "exchange") {
    warnings.push(args.acquisitionCause === "auction"
      ? "공매는 영 §34①1호 라목이 대체취득의 한 유형으로 적습니다. 경매·교환은 직접 해석례를 찾지 못했습니다 — 문언 「계약을 체결하거나 건축허가를 받고」에 포함되는 것으로 보고 감면을 적용했습니다(확인 필요)."
      : "교환은 직접 해석례를 찾지 못했습니다 — 문언 「계약을 체결하거나 건축허가를 받고」에 포함되는 것으로 보고 감면을 적용했습니다(확인 필요).");
  }

  // §73③ 환매권 행사 매수 — 초과액 단서·기간·지역·부재부동산 요건이 없다(전액 면제 · D-11)
  if (input.replacementPath === "repurchase") {
    // 환매권 경로의 근거는 §73③ — 경로 선택 전 불성립 사유가 쓰는 첫 줄 §73①을 바꾼다
    legalBasis.splice(0, 1, ACQUISITION_REPLACEMENT.SECTION_73_3);
    legalBasis.push(ACQUISITION_REPLACEMENT.MIN_TAX_EXCLUDED, ruralDecreeListBasis(acquisitionDate, ACQUISITION_REPLACEMENT.RURAL_EXEMPT_REPURCHASE, ACQUISITION_REPLACEMENT.RURAL_EXEMPT_REPURCHASE_4_3));
    return {
      isEligible: true, path: "repurchase", amount: acquisitionTax,
      localEducationTaxReduction: args.additional.localEducationTax,
      ruralSpecialTaxReduction: args.ruralSpecialTax,
      formula: `환매권 행사 매수 — 취득세 면제 = ${won(acquisitionTax)}`,
      warnings, ineligibleReasons: [], legalBasis,
    };
  }

  // 대체취득 요건 — 필수값 미입력은 불성립 사유(조용히 0·false로 보지 않는다)
  const start = input.replacementStartDate;
  const basisDate = input.replacementBasisDate;
  const contract = input.replacementContractDate;
  const total = input.replacementCompensationTotal;
  const used = input.replacementCompensationUsed;
  const presale = input.replacementIsPresale === true;
  const isFarm = args.propertyType === "land_farmland";
  if (!input.replacementStartKind) reasons.push("기간의 시기 종류(사업인정고시일 / 그 전 협의매수 계약일)를 선택해야 합니다.");
  if (!start) reasons.push("사업인정고시일(또는 그 전 협의매수 계약일)을 입력해야 합니다.");
  if (total === undefined) reasons.push("보상금 합계를 입력해야 합니다.");
  if (used === undefined) reasons.push("이미 다른 대체취득에 충당한 보상금을 입력해야 합니다(없으면 0).");
  if (!input.replacementBasisKind) reasons.push("보상금을 마지막으로 받은 날의 종류를 선택해야 합니다.");
  if (!basisDate) reasons.push("보상금을 마지막으로 받은 날(또는 괄호 예외의 날)을 입력해야 합니다.");
  if (!contract) reasons.push(args.acquisitionCause === "new_construction" ? "건축허가일을 입력해야 합니다." : "대체 부동산 계약일을 입력해야 합니다.");
  if (presale && !input.replacementPresaleDate) reasons.push("건축 중인 주택 분양계약일을 입력해야 합니다.");
  if (!input.replacementRegion) reasons.push("대체 부동산이 있는 지역을 선택해야 합니다.");
  else if ((input.replacementRegion === "adjacent_sido" || input.replacementRegion === "other") && input.replacementInDesignatedArea === undefined) {
    reasons.push("연접 시·도 또는 그 밖의 지역이면 「소득세법」 §104의2① 지정지역 소재 여부를 입력해야 합니다.");
  }
  if (!input.replacementAbsentee) reasons.push("종전 부동산 기준 부재부동산 소유자 여부를 선택해야 합니다.");
  if (reasons.length > 0) return fail();
  const startDate = start!, lastPay = basisDate!, contractDate = contract!;
  const totalComp = total!, usedComp = used!;

  if (totalComp < 0 || usedComp < 0) reasons.push("보상금은 0원 이상이어야 합니다.");
  else if (usedComp > totalComp) reasons.push(`이미 충당한 보상금(${won(usedComp)}원)이 보상금 합계(${won(totalComp)}원)를 넘습니다.`);

  // §73② 부재부동산 소유자 — 부과(영 §34②)
  if (input.replacementAbsentee === "yes") {
    legalBasis.push(ACQUISITION_REPLACEMENT.SECTION_73_2, ACQUISITION_REPLACEMENT.DECREE_34_2);
    reasons.push("종전 부동산 기준 부재부동산 소유자(사업고시지구 안 부동산 소유자로서 1년 전부터 계속 그 지역에 주민등록·사업자등록이 없거나 사실상 거주·사업을 하지 않은 자)는 감면하지 않고 취득세를 부과합니다.");
  }

  // D-7 시기 — 대체 부동산 계약일(신축은 건축허가일) ≥ 사업인정고시일(또는 그 전 협의매수 계약일)
  if (contractDate < startDate) {
    reasons.push(`대체 부동산 ${args.acquisitionCause === "new_construction" ? "건축허가일" : "계약일"}(${contractDate})이 ${input.replacementStartKind === "project_notice" ? "사업인정고시일" : "협의매수 계약일"}(${startDate}) 전입니다 — 그 이후에 계약하거나 건축허가를 받아야 합니다.`);
  }

  // D-8 종기 — 취득일(분양은 분양계약일) ≤ 마지막 보상금 받은 날부터 1년(자경농민 농지 2년)의 만료일(민법 §157 초일 불산입 → §160② 기산일 응당일의 전날)
  const months = isFarm && input.replacementIsSelfFarmer === true ? C.PERIOD_MONTHS_FARMLAND : C.PERIOD_MONTHS;
  const deadline = plusMonths(lastPay, months);
  const effectiveAcq = presale ? input.replacementPresaleDate! : acquisitionDate.slice(0, 10);
  if (effectiveAcq > deadline) {
    reasons.push(`${presale ? "분양계약일" : "취득일"}(${effectiveAcq})이 대체취득 기한(${deadline} — 보상금을 마지막으로 받은 날(${lastPay})부터 ${months / 12}년)을 넘었습니다${isFarm && input.replacementIsSelfFarmer !== true ? " (농지 2년은 자경농민 요건을 갖춘 자가 취득하는 경우만)" : ""}.`);
  }

  // D-9 지역 — 1호(농지 외): 같은 시·도·연접 시·군·구·연접 시·도(지정지역 제외) / 2호(농지): 1호 지역 + 그 밖(지정지역 제외)
  const region = input.replacementRegion!;
  const designated = input.replacementInDesignatedArea === true;
  if (region === "other" && !isFarm) reasons.push("농지 외 부동산은 종전 부동산이 있는 시·도, 연접 시·군·구, 연접 시·도(지정지역 제외) 안에서 취득해야 합니다(§73①1호) — 그 밖의 지역은 대상이 아닙니다.");
  else if ((region === "adjacent_sido" || region === "other") && designated) {
    reasons.push("연접 시·도 또는 그 밖의 지역 중 「소득세법」 §104의2① 지정지역에서 취득한 경우는 대상이 아닙니다(§73①1호 다목 단서 · 2호 나목).");
  }

  // D-3 초과액 — 영 §34①
  let method: ReplacementExcessMethod = "price_minus_compensation";
  let excessBase = taxBase;
  const usable = totalComp - usedComp;
  let oldStd: number | undefined;
  if (regime.askPriceProven) {
    if (input.replacementPriceProven === undefined) reasons.push("2018.12.31. 이전 취득은 사실상 취득가격 입증 취득(영 §34①1호 각 목) 여부를 선택해야 합니다.");
    else if (!input.replacementPriceProven) {
      method = "standard_value_diff";
      oldStd = input.replacementOldStandardValue;
      if (oldStd === undefined) reasons.push("입증 취득이 아니면 사업인정고시일 현재 종전 부동산의 시가표준액을 입력해야 합니다.");
      if (input.standardValue === undefined) reasons.push("입증 취득이 아니면 새로 취득한 부동산의 시가표준액을 입력해야 합니다.");
      if (oldStd !== undefined && input.standardValue !== undefined) excessBase = input.standardValue;
    }
  }
  if (reasons.length > 0) return fail();

  legalBasis.push(ACQUISITION_REPLACEMENT.DECREE_34_1, ACQUISITION_REPLACEMENT.MIN_TAX_EXCLUDED, ruralDecreeListBasis(acquisitionDate, ACQUISITION_REPLACEMENT.RURAL_EXEMPT_REPLACEMENT, ACQUISITION_REPLACEMENT.RURAL_EXEMPT_REPLACEMENT_4_6_5));
  const deduction = method === "standard_value_diff" ? oldStd! : usable;
  const excess = Math.min(taxBase, Math.max(0, excessBase - deduction));
  const { tax: excessTax, additional: excessAdd } = args.recalc(excess);
  const amount = Math.max(0, acquisitionTax - excessTax);
  const edu = Math.max(0, args.additional.localEducationTax - excessAdd.localEducationTax);
  const rural6 = Math.max(0, args.ruralSpecialTax - Math.min(args.ruralSpecialTax, excessAdd.ruralSpecialTax));

  const rateText = `${Number((args.appliedRate * 100).toFixed(4))}%`;
  const formula = method === "standard_value_diff"
    ? `초과액 = 새 부동산 시가표준액 ${won(excessBase)}원 − 종전 부동산 수용 당시 시가표준액 ${won(deduction)}원 = ${won(excess)}원 → 초과액 ${won(excess)}원 × 세율 ${rateText} = ${won(excessTax)}원은 면제하지 않습니다`
    : `초과액 = 취득세 과세표준 ${won(taxBase)}원 − 사용 가능 보상금 ${won(usable)}원(보상금 합계 ${won(totalComp)}원 − 이미 충당 ${won(usedComp)}원) = ${won(excess)}원 → 초과액 ${won(excess)}원 × 세율 ${rateText} = ${won(excessTax)}원은 면제하지 않습니다`;

  warnings.push("초과액에 곱하는 세율은 새 부동산 전체 가액으로 정한 세율을 쓰며(§11①8호는 「취득 당시의 가액」으로 세율을 정하고 §73은 과세표준만 줄인다고 봄), 이 세율과 대체취득이 여러 건일 때 보상금 배분은 직접 해석례를 찾지 못했습니다(확인 필요).");
  if (args.isSurcharged) warnings.push("다주택·법인 등 중과세율이 함께 걸려 초과액에도 중과 반영 세율을 적용했습니다 — 초과액 세율을 기본세율로 볼 수 있는지는 직접 해석례를 찾지 못했습니다(확인 필요).");
  warnings.push("지장물 보상금은 면제 금액에 포함하지 않습니다 — 보상금 합계에는 지장물 보상금을 뺀 금액을 입력하세요. 보상금을 공탁한 경우(이의·소송 없이 수령만 늦은 경우) 마지막으로 받은 날은 공탁통지를 받은 날입니다.");
  if (args.propertyType === "housing" && input.replacementIsSelfFarmer === true) {
    warnings.push("자경농민이 농지 경작을 위해 총 보상금액의 100분의 50 미만으로 취득하는 주택은 §73①2호가 농지의 지역 기준을 쓰도록 정하지만, 이 계산기는 농지 외 부동산(1호) 지역으로 판정했습니다(확인 필요).");
  }
  if (args.propertyType === "housing" && args.isSurcharged) warnings.push("지방세법 시행령 §28의2(중과 제외 주택)·§28의4(주택 수 산정)에는 수용 대체취득 주택을 빼는 규정이 없어 중과 판정은 일반 주택과 같습니다.");

  return {
    isEligible: true, path: "replacement", amount, excess, excessTax, excessMethod: method, usableCompensation: usable, deadline,
    localEducationTaxReduction: edu, ruralSpecialTaxReduction: rural6, formula, warnings, ineligibleReasons: [], legalBasis,
  };
}
