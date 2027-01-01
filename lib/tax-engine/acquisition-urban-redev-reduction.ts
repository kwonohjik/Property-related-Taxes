/**
 * 주거환경개선·재개발사업 취득세 감면 판정 — 지방세특례제한법 §74④⑤ · 시행령 §35③~⑤ · §177의2
 * (계획: docs/00-pm/acquisition-redevelopment-74.plan.md §3·§5 · 결정 Q-1~Q-6 2026-12-17)
 *
 * 2027.1.1. 신설 ⑥(협의·수용·매도청구 취득)은 `acquisition-urban-redev-compulsory.ts`.
 * 이 파일은 입구와 현행 ④⑤다. 종전 규정(2020.1.1. 전 사업시행계획 인가 · 2023.1.1. 전 관리처분계획 인가 재개발 소유자 ·
 * 2020~2022 취득)은 `acquisition-urban-redev-legacy.ts`. 시점 게이트는 `acquisition-urban-redev-era.ts` 단일 소스.
 * 감면은 **중과 반영 세액**(`acquisitionTax`)에 건다(Q-3) · 소유자 호는 §177의2 85%(면제 → 산출세액 200만원 초과면 100분의 85).
 * 필수 입력 미입력은 불성립 + 「…입력 필요」 사유(차단은 화면 ⑧ · Zod ⑫ 몫) — 빈칸을 0·false로 메꾸지 않는다. 날짜는 문자열 비교.
 */
import { ACQUISITION_REPLACEMENT } from "./legal-codes";
import { ACQUISITION_URBAN_REDEV } from "./legal-codes";
import { ACQUISITION_URBAN_REDEV_CONST as C } from "./legal-codes";
import { resolveUrbanRedevRegime } from "./acquisition-urban-redev-era";
import { assessLegacyUrbanRedev } from "./acquisition-urban-redev-legacy";
import { assessCompulsoryUrbanRedev } from "./acquisition-urban-redev-compulsory";
import { URBAN_REDEV_CAUSES } from "./acquisition-urban-redev-common";
import { exemptWithMinTax } from "./acquisition-urban-redev-common";
import { won } from "./acquisition-urban-redev-common";
import { ruralExemptBasisOf } from "./acquisition-urban-redev-common";
import type { UrbanRedevArgs, UrbanRedevCtx } from "./acquisition-urban-redev-common";
import { round2 } from "./area-utils";
import { isLuxuryReductionExcluded } from "./acquisition-surcharge/luxury";
import { reductionExclusionBasis } from "./acquisition-surcharge/luxury";
import { applyRate } from "./tax-utils";
import type { UrbanRedevDetail } from "./types/acquisition-urban-redev.types";

const pct = (r: number) => `${Number((r * 100).toFixed(2))}%`;

/** §74⑥을 골랐지만 적용 대상이 아닌 사유 — 대지 조성 취득(⑤1호)으로 계산한다 */
const NOT_74_6: Record<"overlap" | "before_2027" | "mgmt_before", string> = {
  before_2027: `${ACQUISITION_URBAN_REDEV.SECTION_74_6}(협의·수용·매도청구 취득 감면)은 2027.1.1. 이후 취득분부터입니다(법률 제22178호 부칙 제12조) — 대지 조성을 위한 취득(⑤1호)으로 판정했습니다.`,
  mgmt_before: `${ACQUISITION_URBAN_REDEV.SECTION_74_6}은 2026.8.13. 이후 관리처분계획 인가를 받은 재개발사업에 적용합니다(법률 제22178호 부칙 제12조) — 대지 조성을 위한 취득(⑤1호)으로 판정했습니다.`,
  overlap: `사업시행계획 인가가 2020.1.1. 전인 사업은 법률 제16865호 부칙 제17조(종전 §74 적용)와 ${ACQUISITION_URBAN_REDEV.SECTION_74_6}의 적용 범위가 겹칩니다 — 우선순위를 정한 해석례를 찾지 못해 ⑥ 감면율을 적용하지 않고 대지 조성을 위한 취득과 같게 계산했습니다(확인 필요).`,
};

export function assessUrbanRedevReduction(rawArgs: UrbanRedevArgs): UrbanRedevDetail {
  const { input, acquisitionDate } = rawArgs;
  const project = input.urbanRedevProject;
  const clause = input.urbanRedevClause;
  const regime = resolveUrbanRedevRegime({
    acquisitionDate, project, clause, planApprovalDate: input.urbanRedevPlanApprovalDate, mgmtPlanDate: input.urbanRedevMgmtPlanDate,
  });
  const warnings: string[] = [];
  const reasons: string[] = [];
  // §74⑥ 대상이 아닌 것으로 정해지면 대지 조성 취득 호로 바꿔 계산한다(사유는 고지)
  const notApplied = regime.compulsory === undefined || regime.compulsory === "apply" ? undefined : regime.compulsory;
  const args: UrbanRedevArgs = notApplied ? { ...rawArgs, input: { ...input, urbanRedevClause: "developer_site" } } : rawArgs;
  if (notApplied) warnings.push(NOT_74_6[notApplied]);
  // 2020.1.1. 전 사업시행인가(ⓐ)는 종전 §74①·③만 — 현행 ④⑤ 라벨을 싣지 않는다(ⓑⓒ의 종전 ⑤3호는 같은 「§74⑤」라 그대로)
  const legalBasis: string[] = regime.route === "legacy_a"
    ? [ACQUISITION_URBAN_REDEV.LEGACY_74_3, ACQUISITION_URBAN_REDEV.LEGACY_74_1]
    : [project === "housing_improvement" ? ACQUISITION_URBAN_REDEV.SECTION_74_4
      : regime.compulsory === "apply" ? ACQUISITION_URBAN_REDEV.SECTION_74_6 : ACQUISITION_URBAN_REDEV.SECTION_74_5];
  const base = { route: regime.route, project, clause: args.input.urbanRedevClause, stackWithOthers: regime.stackWithOthers };
  const fail = (): UrbanRedevDetail => ({ ...base, isEligible: false, amount: 0, minTaxApplied: false, warnings, ineligibleReasons: reasons, legalBasis });
  const ctx: UrbanRedevCtx = { args, regime, warnings, reasons, legalBasis, base, fail };

  if (regime.outOfRange === "before_2020") {
    reasons.push(`취득일(${acquisitionDate})이 2020.1.1. 전입니다 — 이 계산기는 지방세특례제한법 §74④⑤ 신설(2020.1.15.)에 따른 2020.1.1. 이후 취득분만 판정합니다(그 전 취득은 종전 §74 연혁 — 확인 필요).`);
    return fail();
  }
  if (regime.outOfRange === "sunset" && clause === "developer_compulsory" && project === "redevelopment" && acquisitionDate > C.SECTION_74_6_UNTIL) {
    reasons.push(`취득일(${acquisitionDate})이 감면 기한(2029.12.31.) 뒤입니다 — ${ACQUISITION_URBAN_REDEV.SECTION_74_6}은 2029년 12월 31일까지 취득분이 대상입니다.`);
    return fail();
  }
  if (regime.outOfRange === "sunset") {
    reasons.push(`취득일(${acquisitionDate})이 감면 기한(2028.12.31.) 뒤입니다 — ${ACQUISITION_URBAN_REDEV.SECTION_74_4}·${ACQUISITION_URBAN_REDEV.SECTION_74_5} 「2028년 12월 31일까지」 일몰.`);
    return fail();
  }
  if (!project) reasons.push("사업 구분(주거환경개선사업 / 재개발사업)을 선택해야 합니다.");
  if (!clause) reasons.push("감면 근거 호(시행자 취득 / 고시일 현재 소유자)를 선택해야 합니다.");
  if (reasons.length > 0) return fail();
  if (clause === "developer_compulsory" && project !== "redevelopment") {
    reasons.push(`${ACQUISITION_URBAN_REDEV.SECTION_74_6}은 재개발사업의 시행자가 취득하는 부동산만 대상입니다.`);
    return fail();
  }
  if (!URBAN_REDEV_CAUSES.includes(args.acquisitionCause)) {
    reasons.push("취득 원인이 신축(원시취득)·매매(분양·체비지 매수)가 아니면 주거환경개선·재개발 감면 대상이 아닙니다(증여·상속·경매 등 제외).");
    return fail();
  }
  if (isLuxuryReductionExcluded(input, acquisitionDate)) {
    reasons.push(`고급주택·골프장·고급오락장·고급선박 등 사치성 재산은 ${reductionExclusionBasis(acquisitionDate)}에 따라 감면 대상에서 제외됩니다.`);
    legalBasis.push(reductionExclusionBasis(acquisitionDate));
    return fail();
  }
  if (regime.needsPlanDate && !input.urbanRedevPlanApprovalDate) reasons.push("사업시행계획 인가일을 입력해야 합니다(2020.1.1. 전 인가 사업은 종전 규정 적용).");
  if (regime.needsMgmtDate && !input.urbanRedevMgmtPlanDate && clause === "developer_compulsory") reasons.push("관리처분계획 인가일을 입력해야 합니다(2026.8.13. 이후 인가 사업만 ⑥ 대상).");
  else if (regime.needsMgmtDate && !input.urbanRedevMgmtPlanDate) reasons.push("취득일 2023.1.1. 이후 재개발 소유자는 관리처분계획 인가일을 입력해야 합니다(2023.1.1. 전 인가는 종전 규정 적용).");
  if (reasons.length > 0) return fail();
  // 종전 §180 단서 「제73조, 제74조 및 제92조 간에 중복되는 경우에는 그 중 감면율이 높은 것 하나만」 — §73(면제+초과액)과 §74(율)의 비교 방식은 해석례가 없다. §74와 §92의 큰 1건은 `acquisition-reduction-select.ts`가 감면액으로 비교한다(`acquisition-calamity-primary.ts`)
  if (regime.stackWithOthers && args.replacementEligible) {
    legalBasis.push(ACQUISITION_REPLACEMENT.DUPLICATE_EXCLUSION_180);
    reasons.push("이 취득에는 종전 §180 단서가 적용되어 토지수용 대체취득(§73)과 주거환경개선·재개발(§74)이 겹치면 그 중 감면율이 높은 것 하나만 적용하는데, 두 감면의 비교 방식은 해석례를 찾지 못했습니다(확인 필요). 둘 중 하나만 켜고 계산하세요.");
    return fail();
  }
  if (regime.overlapV10) {
    warnings.push("사업시행계획 인가가 2020.1.1. 전이고 관리처분계획 인가가 2023.1.1. 전이며 2023.1.1. 이후 취득이라 두 경과조치가 겹칩니다 — 2020.1.1. 전 인가 경과조치(종전 §74①·③)로 계산했습니다(확인 필요).");
  }
  warnings.push(regime.stackWithOthers
    ? "§180 종전 단서에 따라 다른 감면과 함께 적용합니다 — 순서·계산 방식은 해석례를 찾지 못했습니다(확인 필요)."
    : "§180 본문에 따라 다른 감면과는 감면세액이 큰 것 하나만 적용합니다.");
  legalBasis.push(ACQUISITION_REPLACEMENT.DUPLICATE_EXCLUSION_180);

  if (regime.compulsory === "apply") {
    const d = assessCompulsoryUrbanRedev(ctx);
    return { ...d, legalBasis: [...new Set(d.legalBasis)] };
  }

  const assessed = regime.route === "current" ? assessCurrentUrbanRedev(ctx) : assessLegacyUrbanRedev(ctx);
  // 현행 ④⑤ 감면분 농특세 근거 — 8호 목록(종전 경로는 판정이 조문별로 정한다)
  const detail = assessed.isEligible && regime.route === "current"
    ? { ...assessed, ruralExemptBasis: ruralExemptBasisOf(ctx, { legacy74_1: false, list8: true }) }
    : assessed;
  if (detail.isEligible) {
    warnings.push(
      project === "housing_improvement"
        ? "추징 사유: 취득일부터 5년 이내에 지방세법 §13⑤1호~4호(별장·골프장·고급주택·고급오락장)에 해당하는 부동산이 되거나 관계 법령을 위반하여 건축한 경우(계산에 반영하지 않음)."
        : "추징 사유: 취득일부터 5년 이내에 지방세법 §13⑤1호~4호(별장·골프장·고급주택·고급오락장)에 해당하는 부동산이 되거나 관계 법령을 위반하여 건축한 경우 · 일시적 2주택으로 경감받은 사람이 취득일부터 3년 이내에 1가구 1주택이 되지 않은 경우(계산에 반영하지 않음).",
    );
  }
  // 근거 조문은 경로마다 겹쳐 쌓인다(초기 §74④/⑤ + 경로별 추가) — 한 번씩만 싣는다(화면·PDF가 따로 거르지 않게)
  return { ...detail, legalBasis: [...new Set(detail.legalBasis)] };
}

/** 현행 §74④⑤ — 사업시행계획 인가 2020.1.1. 이후(또는 ④2호 체비지·보류지) */
function assessCurrentUrbanRedev(ctx: UrbanRedevCtx): UrbanRedevDetail {
  const { args, warnings, reasons, legalBasis, base, fail } = ctx;
  const { input, acquisitionTax } = args;
  const project = input.urbanRedevProject!;
  const clause = input.urbanRedevClause!;
  const housing = args.propertyType === "housing";
  const isHI = project === "housing_improvement";
  const where = isHI ? "④" : "⑤";

  if (isHI && clause === "developer_plan_house") {
    reasons.push("주거환경개선사업(④)에는 시행자가 관리처분계획에 따라 취득하는 주택 호가 없습니다 — 시행자 대지조성(④1호) 또는 체비지·보류지(④2호)를 선택하세요.");
    return fail();
  }
  if (!isHI && clause === "developer_reserved") {
    reasons.push("사업시행계획 인가가 2020.1.1. 이후인 재개발사업(⑤)에는 체비지·보류지 호가 없습니다 — 시행자 대지 조성(⑤1호) 또는 관리처분계획 주택(⑤2호)을 선택하세요.");
    return fail();
  }

  // 시행자 취득 — ④1·2호 75% · ⑤1·2호 50% (면적·지위 요건 없음)
  if (clause !== "owner") {
    const clauseNo = clause === "developer_site" ? "1호" : "2호";
    const housingOnly = isHI ? clause === "developer_site" : clause === "developer_plan_house";
    if (housingOnly && !housing) {
      reasons.push(`${where}${clauseNo}은 주택 취득만 대상입니다.`);
      return fail();
    }
    if (isHI && clause === "developer_reserved" && !housing) {
      warnings.push("④ 본문은 「주택」을 취득하는 경우로 정하고 2호는 체비지·보류지를 규정합니다 — 주택이 아닌 체비지·보류지 취득에 이 감면을 적용하는지는 해석례를 찾지 못했습니다(확인 필요).");
    }
    const rate = isHI ? C.RATE_75 : C.RATE_50;
    const amount = applyRate(acquisitionTax, rate);
    return {
      ...base, isEligible: true, amount, reductionRate: rate, minTaxApplied: false, warnings, ineligibleReasons: [], legalBasis,
      formula: `산출세액 ${won(acquisitionTax)}원 × 감면율 ${pct(rate)} = 감면액 ${won(amount)}원 (${isHI ? ACQUISITION_URBAN_REDEV.SECTION_74_4 : ACQUISITION_URBAN_REDEV.SECTION_74_5} ${clauseNo})`,
      stackWithOthers: ctx.regime.stackWithOthers,
    };
  }

  // 소유자 호 — 정비구역지정 고시일 현재 소유자(상속인 포함 — 2026.1.1. 이후 취득)
  if (!housing) reasons.push(`${where}3호는 주택 취득만 대상입니다.`);
  const status = input.urbanRedevOwnerStatus;
  if (!status) reasons.push("정비구역지정 고시일 현재 지위(소유자 / 상속인 / 해당 없음)를 선택해야 합니다.");
  else if (status === "none") reasons.push("정비구역지정 고시일 현재 부동산의 소유자(상속인 포함)가 아니면 소유자 호 감면 대상이 아닙니다.");
  else if (status === "heir" && !ctx.regime.heirAllowed) {
    reasons.push("취득일이 2023.1.1.~2025.12.31.인 상속인은 소유자로 보지 않았습니다 — 종전 §74①의 「(상속인을 포함한다. 이하 이 조에서 같다)」 정의가 2023.3.14. 삭제되었고 ④3호·⑤3호 본문에는 2026.1.1. 시행 개정 전까지 상속인 문언이 없습니다(확인 필요).");
  }
  if (reasons.length > 0) return fail();
  const area = input.areaSqm === undefined ? undefined : round2(input.areaSqm);

  if (isHI) {
    // ④3호 — 스스로 개량(면적 무관) 또는 도시정비법 §23①4호 방법 + 전용 85㎡ 이하 → 면제 → §177의2
    const method = input.urbanRedevImproveMethod;
    if (!method) reasons.push("개량 방법(스스로 개량 / 사업 시행)을 선택해야 합니다.");
    else if (method === "method_4") {
      if (area === undefined) reasons.push("전용면적을 입력해야 합니다(사업 시행 방법은 전용 85㎡ 이하만 대상).");
      else if (area > C.AREA_85) reasons.push(`전용면적 ${area}㎡가 85㎡를 넘습니다 — 도시 및 주거환경정비법 §23①4호에 따른 사업 시행으로 취득하는 주택은 전용 85㎡ 이하만 면제 대상입니다.`);
    }
    if (reasons.length > 0) return fail();
    legalBasis.push(ACQUISITION_URBAN_REDEV.SECTION_74_4);
    const ex = exemptWithMinTax(ctx, { exemptAmount: acquisitionTax, minTaxBaseTax: args.minTaxBaseTax });
    if (!ex) return fail();
    return {
      ...base, isEligible: true, amount: ex.amount, reductionRate: ex.rate, minTaxApplied: ex.minTaxApplied, minTaxJudgedTax: ex.minTaxJudgedTax,
      formula: `④3호 ${method === "self_improve" ? "스스로 개량" : "사업 시행(전용 85㎡ 이하)"} — ${ex.formula}`,
      warnings, ineligibleReasons: [], legalBasis,
    };
  }

  // ⑤3호 — 1가구 1주택(일시적 2주택 포함) + 전용 60㎡ 이하 75% · 60㎡ 초과 85㎡ 이하 50%
  const household = input.urbanRedevHousehold;
  if (!household) reasons.push("취득일 현재 세대의 주택 보유(1가구 1주택 / 일시적 2주택 / 그 밖)를 선택해야 합니다.");
  else if (household === "other") reasons.push("취득으로 1가구 1주택(취득 당시 일시적 2주택 포함)이 되지 않으면 ⑤3호 감면 대상이 아닙니다(시행령 §35③~⑤).");
  if (area === undefined) reasons.push("전용면적을 입력해야 합니다(60㎡ 이하 100분의 75 · 60㎡ 초과 85㎡ 이하 100분의 50).");
  else if (area > C.AREA_85) reasons.push(`전용면적 ${area}㎡가 85㎡를 넘습니다 — ⑤3호는 전용 85㎡ 이하 주택만 경감 대상입니다.`);
  if (reasons.length > 0) return fail();
  legalBasis.push(ACQUISITION_URBAN_REDEV.DECREE_35_3, ACQUISITION_URBAN_REDEV.DECREE_35_4, ACQUISITION_URBAN_REDEV.DECREE_35_5);
  const rate = area! <= C.AREA_60 ? C.RATE_75 : C.RATE_50;
  const amount = applyRate(acquisitionTax, rate);
  warnings.push("1가구 1주택·일시적 2주택은 입력한 값으로 판정했습니다 — 세대별 주민등록표 기준(취득자의 배우자·미혼 30세 미만 직계비속은 같은 가구)이며 판정 기준일은 해석례를 찾지 못했습니다(확인 필요).");
  return {
    ...base, isEligible: true, amount, reductionRate: rate, minTaxApplied: false, warnings, ineligibleReasons: [], legalBasis,
    formula: `전용면적 ${area}㎡ → 60㎡ 이하 75% / 60㎡ 초과 85㎡ 이하 50%: 산출세액 ${won(acquisitionTax)}원 × 감면율 ${pct(rate)} = 감면액 ${won(amount)}원`,
  };
}
