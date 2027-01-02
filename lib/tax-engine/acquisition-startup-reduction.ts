/**
 * 창업중소기업(§58의3①)·창업벤처중소기업(§58의3②) 취득세 75% 경감 판정 — 2027.1.1.~ ①1호 단서 인구감소지역 취득 면제
 * (계획: docs/00-pm/acquisition-business-58-2-58-3-80.plan.md §2.2·D-3·D-7·D-8·D-9·D-10 · Q-3·Q-4·Q-6·Q-9)
 *
 * 일몰은 취득일이 아니라 **창업일**(2029.12.31.)에 걸린다 — 창업일 2021.1.1.~2029.12.31.만 판정(Q-3 · 그 전은 부칙 제17771호 제9조 종전 규정).
 * 취득은 창업일(벤처는 확인일)부터 4년(청년 5년) 이내(`startupPeriodEnd` · 민법 §157·§160). 엔진이 확인할 수 없는 요건
 * (과밀억제권역 외 창업·업종·중소기업·창업 제외 사유 등)은 사용자 확인 칸으로 받고 미선택이면 불성립 + 입력 필요(D-8).
 * 지역 요건은 ① 창업중소기업만이다(`acquisition-startup-region.ts`) — ② 창업벤처중소기업 문언에는 지역 요건·면제 단서가 없다.
 * 면제(①1호 단서)는 §177의2① 최소납부 대상이다(§58의3은 제외 목록에 없음) — 산출세액 200만원 초과면 85%.
 */
import { ACQUISITION_BUSINESS as L, ACQUISITION_BUSINESS_CONST as C } from "./legal-codes";
import { periodEndIso } from "./acquisition-business-era";
import { resolveStartupFounded, startupPeriodEnd } from "./acquisition-business-era";
import { ACQUISITION_RENTAL, ACQUISITION_RENTAL_CONST as RC } from "./legal-codes";
import { isCapitalSigungu, isOutsideCapitalArea, isStartupDeclineArea, startupNeedsCongestionAnswer, startupRegion2027Applies } from "./acquisition-startup-region";
import { calcMinTax177_2 } from "./acquisition-min-tax-177-2";
import { toSigunguCode } from "./data/population-decline-areas";
import { applyRate } from "./tax-utils";
import { isLuxuryReductionExcluded } from "./acquisition-surcharge/luxury";
import { reductionExclusionBasis } from "./acquisition-surcharge/luxury";
import { isRealIsoDate } from "./utc-date";
import type { BusinessReductionDetail, FactoryRelocAssessArgs } from "./types/acquisition-business.types";

const won = (n: number) => n.toLocaleString("ko-KR");

/** Q-9 — 「사업을 계속 영위하기 위하여 취득」: 유상·원시 취득만(상속·증여 제외) */
export const STARTUP_CAUSES: readonly string[] = ["purchase", "auction", "exchange", "new_construction", "extension", "reconstruction"];
const STARTUP_PROPERTIES: readonly string[] = ["building", "land"];

export function assessStartupReduction(args: FactoryRelocAssessArgs): BusinessReductionDetail {
  const { input, acquisitionTax } = args;
  const acq = args.acquisitionDate.slice(0, 10);
  const isVenture = input.startupKind === "startup_venture";
  const legalBasis: string[] = [isVenture ? L.SECTION_58_3_2 : L.SECTION_58_3_1, L.DECREE_29_2];
  const warnings: string[] = [];
  const reasons: string[] = [];
  const fail = (periodEnd?: string): BusinessReductionDetail => ({ isEligible: false, amount: 0, periodEnd, warnings, ineligibleReasons: reasons, legalBasis });

  if (input.acquiredBy !== "individual" && input.acquiredBy !== "corporation") reasons.push(`${L.SECTION_58_3_1}·② 감면은 개인·법인 창업기업이 취득하는 경우만 판정합니다.`);
  if (!STARTUP_PROPERTIES.includes(args.propertyType)) reasons.push("물건 유형이 건축물·토지가 아니면 창업중소기업 감면 대상이 아닙니다.");
  if (!STARTUP_CAUSES.includes(args.acquisitionCause)) {
    reasons.push("취득 원인이 유상취득(매매·경매·교환)·신축·증축·개축이 아니면 대상이 아닙니다(상속·증여 등 제외 — 「사업을 계속 영위하기 위하여 취득」 문언, 해석례 미조회 · 확인 필요).");
  }
  if (isLuxuryReductionExcluded(input, args.acquisitionDate)) reasons.push(`고급주택·골프장·고급오락장·고급선박 등 사치성 재산은 ${reductionExclusionBasis(args.acquisitionDate)}에 따라 감면 대상에서 제외됩니다.`);
  if (!input.startupKind) reasons.push("(입력 필요) 창업중소기업 / 창업벤처중소기업 구분을 선택해야 합니다.");
  if (reasons.length > 0) return fail();

  // 창업일·확인일
  const startup = input.startupDate?.slice(0, 10);
  const confirm = input.ventureConfirmDate?.slice(0, 10);
  if (!startup) reasons.push("(입력 필요) 창업일(법인 설립등기일 · 개인 사업자등록일)을 입력해야 합니다.");
  else if (!isRealIsoDate(startup)) reasons.push(`창업일(${startup})이 달력에 없는 날짜입니다.`);
  if (isVenture) {
    if (!confirm) reasons.push("(입력 필요) 벤처기업 최초 확인일을 입력해야 합니다.");
    else if (!isRealIsoDate(confirm)) reasons.push(`벤처기업 확인일(${confirm})이 달력에 없는 날짜입니다.`);
  }
  if (input.startupYouth === undefined) reasons.push("(입력 필요) 청년창업기업(대표자 15~34세) 여부가 입력되지 않았습니다.");
  if (reasons.length > 0) return fail();

  const founded = resolveStartupFounded(startup!);
  if (founded === "before_start") {
    reasons.push(`창업일(${startup})이 2021.1.1. 전입니다 — 그 전에 창업한 기업은 법률 제17771호 부칙 제9조에 따라 종전 규정(${isVenture ? "" : "수도권과밀억제권역·"}24개 업종)을 따르므로 이 계산기 범위 밖입니다(확인 필요).`);
  } else if (founded === "sunset") {
    reasons.push(`창업일(${startup})이 2029.12.31.을 넘었습니다 — ${isVenture ? L.SECTION_58_3_2 : L.SECTION_58_3_1}는 2029년 12월 31일까지 창업하는 기업이 대상입니다.`);
  }
  if (reasons.length > 0) return fail();

  // 사용자 확인 칸(D-8)
  const need = (v: boolean | undefined, label: string, failText: string) => {
    if (v === undefined) reasons.push(`(입력 필요) ${label} 여부가 입력되지 않았습니다.`);
    else if (!v) reasons.push(failText);
  };
  // 지역 요건은 ① 창업중소기업만 — ② 창업벤처중소기업은 묻지 않는다(남은 값도 읽지 않는다)
  const region2027 = !isVenture && startupRegion2027Applies(acq);
  const askCongestion = !isVenture && (!region2027 || startupNeedsCongestionAnswer(startup));
  if (askCongestion && input.startupOutsideCongestion !== "yes" && input.startupOutsideCongestion !== "no") {
    reasons.push("(입력 필요) 창업 장소가 과밀억제권역 밖인지 선택해야 합니다.");
  } else if (askCongestion && input.startupOutsideCongestion === "no") {
    reasons.push("과밀억제권역에서 창업한 기업은 대상이 아닙니다(§58의3① 「과밀억제권역 외의 지역에서 창업」).");
  }
  const foundedCode = input.startupFoundedRegionCode;
  const propertyCode = input.startupPropertyRegionCode;
  // 2027.1.1. 전에 과밀억제권역 외 수도권에서 창업 — 「각 호 외의 부분」은 종전 규정(부칙 제9조②)
  let formerCapital = false;
  if (region2027) {
    const hasFounded = !!foundedCode && toSigunguCode(foundedCode) !== null;
    const hasProperty = !!propertyCode && toSigunguCode(propertyCode) !== null;
    if (!hasFounded) reasons.push("(입력 필요) 창업한 곳의 시·군·구를 선택해야 합니다(2027.1.1. 이후 취득).");
    if (!hasProperty) reasons.push("(입력 필요) 취득 부동산이 있는 시·군·구를 선택해야 합니다(2027.1.1. 이후 취득).");
    if (hasFounded && hasProperty) {
      formerCapital = startupNeedsCongestionAnswer(startup) && isCapitalSigungu(foundedCode!);
      if (!formerCapital) {
        if (!isOutsideCapitalArea(foundedCode!, startup!)) reasons.push("수도권에서 창업한 기업은 대상이 아닙니다 — §58의3①은 「수도권 외의 지역에서 창업」(수도권 내 인구감소지역 포함)하는 중소기업이 대상입니다.");
        if (!isOutsideCapitalArea(propertyCode!, acq)) reasons.push("수도권에 있는 부동산은 대상이 아닙니다 — §58의3①은 「수도권 외의 지역에서 취득」(수도권 내 인구감소지역 포함)하는 부동산이 대상입니다(법률 제22178호 부칙 제9조①).");
      }
    }
  }
  need(input.startupSme, "「중소기업기본법」 §2 중소기업", "중소기업이 아니면 대상이 아닙니다.");
  if (!input.startupIndustry) reasons.push("(입력 필요) 창업 업종(§58의3④ 12종)을 선택해야 합니다.");
  if (input.startupIndustryExcluded === undefined) reasons.push("(입력 필요) 업종 안 제외 항목(비디오물 감상실·뉴스 제공·가상자산 매매중개 등) 해당 여부가 입력되지 않았습니다.");
  else if (input.startupIndustryExcluded) reasons.push("업종 안 제외 항목에 해당하면 대상이 아닙니다(§58의3④).");
  need(input.startupNotExcludedCase, "창업으로 보지 않는 경우(§58의3⑥)가 아닌지", "창업으로 보지 않는 경우(승계·자산인수, 개인→법인 전환, 폐업 후 동종 재개, 확장·업종 추가 등)에 해당하면 대상이 아닙니다(§58의3⑥).");
  need(input.startupSameBusiness, "창업일 당시 업종의 사업을 계속 영위하기 위한 취득인지", "창업일 당시 업종의 사업을 계속 영위하기 위한 취득이 아니면 대상이 아닙니다(§58의3①1호).");
  need(input.startupDirectUseWhole, "취득 부동산 전부를 직접 사용하는지", "일부를 임대하거나 다른 업종에 쓰면 직접 사용 부분만 면적 안분해야 합니다(조심 2022지1471) — 이 계산기는 전부 직접 사용만 계산합니다(범위 밖).");
  if (isVenture) need(input.startupVentureQualified, "영 §29의2④ 창업벤처 대상 기업", "영 §29의2④ 창업벤처 대상 기업이 아니면 대상이 아닙니다.");
  if (reasons.length > 0) return fail();

  // 기간 — 취득일은 창업일(벤처는 확인일)부터 4년(청년 5년) 이내
  const youth = input.startupYouth === true;
  let periodEnd: string;
  if (isVenture) {
    const confirmLimit = periodEndIso(startup!, C.SU_VENTURE_CONFIRM_MONTHS);
    if (confirm! < startup!) reasons.push(`벤처기업 확인일(${confirm})이 창업일(${startup}) 전입니다 — 창업 후 벤처기업으로 확인받아야 합니다.`);
    else if (confirm! > confirmLimit) reasons.push(`벤처기업 확인일(${confirm})이 창업일(${startup})부터 3년을 넘었습니다 — 창업일부터 3년 이내(${confirmLimit})에 확인받아야 합니다.`);
    if (acq < C.SU_VENTURE_ACQ_FROM) {
      // 부칙 제19929호 제2조는 취득일이 아니라 신고·결정·경정 시점 기준 — 이 계산기는 그 시점을 받지 않아 범위 밖(Q-4 · 후속 리뷰 AF-15)
      reasons.push(`창업벤처중소기업은 취득일 2024.1.1. 이후만 계산합니다(취득일 ${acq}) — 감면분 농어촌특별세 비과세 근거 ${L.RURAL_EXEMPT_LAW_4_4_2}는 2024.1.1. 이후 과세표준·세액을 신고하거나 결정·경정하는 경우부터 적용하고(농어촌특별세법 부칙 제19929호 제2조), 그 전 ${L.RURAL_EXEMPT_LAW_4_3}(「제58조의3제1항ㆍ제3항」)에는 창업벤처중소기업(§58의3②)이 없어 2023.12.31. 이전 취득분은 신고·결정·경정 시점에 따라 비과세 여부가 갈립니다 — 이 계산기는 그 시점을 받지 않아 범위 밖입니다(확인 필요).`);
    }
    periodEnd = startupPeriodEnd(confirm!, youth);
    if (acq < confirm!) reasons.push(`취득일(${acq})이 벤처기업 확인일(${confirm}) 전입니다 — 확인일부터 ${youth ? 5 : 4}년 이내 취득만 대상입니다.`);
  } else {
    periodEnd = startupPeriodEnd(startup!, youth);
    if (acq < startup!) reasons.push(`취득일(${acq})이 창업일(${startup}) 전입니다 — 창업일 전 취득은 감면 대상이 아닙니다(조심 2016지0998).`);
  }
  if (acq > periodEnd) {
    reasons.push(`취득일(${acq})이 창업일${isVenture ? "(벤처 확인일)" : ""}부터 ${youth ? 5 : 4}년${youth ? "(청년창업)" : ""} 기간 만료일(${periodEnd})을 넘었습니다.`);
  }
  if (reasons.length > 0) return fail(periodEnd);

  // ①1호 단서 — 인구감소지역에서 취득하는 부동산은 면제 → §177의2① 최소납부
  const exempt = region2027 && isStartupDeclineArea(propertyCode!, acq);
  let rate: number = C.SU_RATE;
  let amount = applyRate(acquisitionTax, rate);
  let minTaxApplied: boolean | undefined;
  let formula = `취득세 ${won(acquisitionTax)}원 × 75% = ${won(amount)}원`;
  if (exempt) {
    const prior = input.minTaxSameOwnerPriorTax;
    if (prior === undefined && args.minTaxJudgeTax <= RC.MIN_TAX_CAP) {
      reasons.push("(입력 필요) 1년 이내 동일 소유자·연접 부동산에서 산출한 취득세 합계(없으면 0)를 입력해야 최소납부(200만원) 판정을 할 수 있습니다.");
      return fail(periodEnd);
    }
    const minTax = calcMinTax177_2({ acquisitionTax, judgeTax: args.minTaxJudgeTax, priorTax: prior ?? 0, minTaxBaseTax: args.minTaxBaseTax, exemptAmount: acquisitionTax });
    amount = minTax.amount;
    minTaxApplied = minTax.applied;
    rate = minTax.applied ? RC.MIN_TAX_RATE : 1;
    formula = minTax.applied
      ? `인구감소지역 취득 면제 — 산출세액 ${won(minTax.judgedTax)}원 > ${won(RC.MIN_TAX_CAP)}원이므로 100분의 85 감면 = ${won(args.minTaxBaseTax)}원 × 85% = ${won(amount)}원`
      : `인구감소지역 취득 면제 — 산출세액 ${won(minTax.judgedTax)}원 ≤ ${won(RC.MIN_TAX_CAP)}원 = ${won(amount)}원`;
    legalBasis.push(ACQUISITION_RENTAL.MIN_TAX, L.DEF_POP_DECLINE);
    if (formerCapital) {
      warnings.push("2027.1.1. 전에 과밀억제권역 외 수도권에서 창업한 기업에도 인구감소지역 취득 면제를 적용했습니다 — 법률 제22178호 부칙 제9조②가 종전 규정으로 돌리는 것은 「제58조의3제1항 각 호 외의 부분」뿐이라 1호 단서는 개정 규정으로 읽었으며, 직접 해석례를 찾지 못했습니다(확인 필요).");
    }
  }
  const preFilingSwitch = acq < C.SU_VENTURE_ACQ_FROM;
  legalBasis.push(preFilingSwitch ? L.RURAL_EXEMPT_LAW_4_3 : L.RURAL_EXEMPT_LAW_4_4_2);
  // 2023.12.31. 이전 취득분 — 근거는 신고·결정·경정 시점으로 갈린다(부칙 제19929호 제2조 · 후속 리뷰 AF-15). 어느 쪽이든 ①은 비과세
  const ruralExemptNote = preFilingSwitch
    ? `감면분 농어촌특별세는 비과세입니다(${L.RURAL_EXEMPT_LAW_4_3} — 2024.1.1. 이후 신고하거나 결정·경정하면 ${L.RURAL_EXEMPT_LAW_4_4_2}(부칙 제19929호 제2조) · 어느 쪽이든 비과세).`
    : "감면분 농어촌특별세는 비과세입니다.";
  warnings.push(
    `창업중소기업 감면 적용 — 취득일 ${acq}은 창업일${isVenture ? "(확인일)" : ""}부터 ${youth ? 5 : 4}년 기간 만료일(${periodEnd}) 이내입니다. ${ruralExemptNote} 지방세특례제한법 §180에 따라 다른 감면과 겹치면 감면세액이 큰 1건만 적용합니다. 감면신청서 제출(시행규칙 §3의2)과 추징(3년 내 미사용·다른 용도·매각 · 최초 사용일부터 2년 계속 미사용)은 이 계산기가 계산하지 않습니다.`,
  );
  if (args.isSurcharged) {
    warnings.push("중과세율이 함께 걸려 감면율을 중과 반영 세액에 적용했습니다 — 중과분에도 감면율을 거는지는 정면 해석례를 찾지 못했습니다(확인 필요). 취득 부동산이 과밀억제권역에 있는 경우도 문언에는 취득 부동산 소재 제한이 없어 적용했습니다(확인 필요).");
  }
  return {
    isEligible: true, amount, reductionRate: rate, periodEnd, exempt, minTaxApplied,
    formula,
    warnings, ineligibleReasons: [], legalBasis,
  };
}
