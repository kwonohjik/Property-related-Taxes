/**
 * 천재지변 등 피해 취득세 면제 판정 — 지방세특례제한법 §92①(복구·대체취득) · §92⑤(유족 상속)
 * (계획: docs/00-pm/acquisition-veteran-calamity-29-92.plan.md §3·§5 · 결정 Q-1~Q-6 2026-12-18)
 *
 * ①: 새 건축물 연면적이 종전을 넘으면 초과부분은 과세(D-2) — 초과분 = 토지분 + 건축물분 × (새 − 종전) ÷ 새.
 * 토지(부속토지 포함)는 「건축물」이 아니므로 과세한다(Q-2) — 신축·증축·개축은 과세표준이 공사비라 건축물분 = 과세표준, 매매 계열은 건축물분 입력 필요.
 * ⑤: 상속개시일 2024.1.1. 이후 · 전액 면제(초과분 개념 없음). 둘 다 §177의2 최소납부 제외 · 감면분 농특세 비과세.
 * 필수 입력 미입력은 불성립 + 「…입력 필요」 사유(차단은 화면 ⑧ · Zod ⑫ 몫).
 * 시점 게이트는 `acquisition-veteran-calamity-era.ts` 단일 소스. 날짜는 문자열 비교·`utc-date`.
 */
import { ACQUISITION_VETERAN_CALAMITY as L } from "./legal-codes";
import { round2 } from "./area-utils";
import { isLuxuryReductionExcluded } from "./acquisition-surcharge/luxury";
import { reductionExclusionBasis } from "./acquisition-surcharge/luxury";
import { ruralDecreeListBasis } from "./acquisition-rural-decree-era";
import { calamityDeadline, resolveCalamityRegime } from "./acquisition-veteran-calamity-era";
import type { ReplacementRecalc } from "./acquisition-replacement-reduction";
import type { AdditionalTaxResult } from "./acquisition-tax-rate";
import { safeMultiplyThenDivide } from "./tax-utils";
import { isRealIsoDate } from "./utc-date";
import type { CalamityDetail, VeteranCalamityReductionInput } from "./types/acquisition-veteran-calamity.types";

const won = (n: number) => n.toLocaleString("ko-KR");
/** 면적(2자리)을 정수(×100)로 — 부동소수 곱 오차 회피 */
const centi = (a: number) => Math.round(round2(a) * 100);

/** ① 복구·대체취득 원인 — 신축 계열은 복구 건축, 매매 계열은 대체취득(D-6) */
const BUILD_CAUSES: readonly string[] = ["new_construction", "extension", "reconstruction"];
const BUY_CAUSES: readonly string[] = ["purchase", "auction", "exchange"];
const BEREAVED_CAUSES: readonly string[] = ["inheritance", "inheritance_farmland"];

export interface CalamityArgs {
  input: VeteranCalamityReductionInput & { acquiredBy?: string; acquisitionCause?: string; isLuxuryProperty?: boolean; luxuryType?: string };
  propertyType: string;
  acquisitionCause: string;
  acquisitionDate: string;
  taxBase: number;
  /** 중과 반영 산출 취득세 */
  acquisitionTax: number;
  additional: AdditionalTaxResult;
  ruralSpecialTax: number;
  recalc: ReplacementRecalc;
  isSurcharged: boolean;
}

export function assessCalamityReduction(args: CalamityArgs): CalamityDetail {
  const { input, taxBase, acquisitionTax } = args;
  const acq = args.acquisitionDate.slice(0, 10);
  const regime = resolveCalamityRegime(acq);
  const legalBasis: string[] = [];
  const warnings: string[] = [];
  const reasons: string[] = [];
  const base = { amount: 0, localEducationTaxReduction: 0, ruralSpecialTaxReduction: 0 };
  const fail = (path?: CalamityDetail["path"]): CalamityDetail => ({ ...base, isEligible: false, path, warnings, ineligibleReasons: reasons, legalBasis });
  warnings.push("선박·자동차·기계장비·항공기의 천재지변 피해 감면(§92①)은 이 계산기 범위 밖입니다(건축물·토지 취득세만 계산). 건축물 개수(간주취득)도 계산하지 않습니다.");

  const bereaved = BEREAVED_CAUSES.includes(args.acquisitionCause);
  const building = BUILD_CAUSES.includes(args.acquisitionCause) || BUY_CAUSES.includes(args.acquisitionCause);
  legalBasis.push(bereaved ? L.SECTION_92_5 : L.SECTION_92_1);
  if (regime.outOfRange === "before_2011") {
    reasons.push(`취득일(${acq})이 2011.1.1. 전입니다 — 이 계산기는 2011.1.1. 이후 취득분만 판정합니다(구 지방세법 — 확인 필요).`);
    return fail();
  }
  if (!bereaved && !building) {
    reasons.push("취득 원인이 매매(분양 포함)·공매·경매·교환·신축·증축·개축(①) 또는 상속(⑤)이 아니면 천재지변 피해 감면 대상이 아닙니다(증여·부담부증여·간주취득 등 제외).");
    return fail();
  }
  if (input.acquisitionCause !== undefined && input.acquisitionCause !== args.acquisitionCause && !BUILD_CAUSES.concat(BUY_CAUSES, BEREAVED_CAUSES).includes(input.acquisitionCause)) {
    reasons.push("부담부증여는 천재지변 피해 감면 대상이 아닙니다.");
    return fail();
  }
  if (isLuxuryReductionExcluded(input, args.acquisitionDate)) {
    reasons.push(`고급주택·골프장·고급오락장·고급선박 등 사치성 재산은 ${reductionExclusionBasis(args.acquisitionDate)}에 따라 감면 대상에서 제외됩니다.`);
    legalBasis.push(reductionExclusionBasis(args.acquisitionDate));
    return fail();
  }
  const props = bereaved ? ["housing", "building", "land", "land_farmland"] : ["housing", "building"];
  if (!props.includes(args.propertyType)) {
    reasons.push(bereaved
      ? "물건 유형이 주택·건물·토지·농지가 아니면 대상이 아닙니다."
      : "§92①은 건축물이 대상입니다 — 물건 유형이 주택·건물이 아니면(토지만 취득 등) 대상이 아닙니다(토지는 건축물이 아님).");
    return fail();
  }

  // ⑤ 유족 상속 — 전액 면제
  if (bereaved) {
    if (!regime.bereavedAllowed) reasons.push(`§92⑤(사망자·유족 면제)는 2024.1.1. 이후 상속개시일 취득분부터 적용합니다 (상속개시일 ${acq}).`);
    if (args.input.acquiredBy !== undefined && args.input.acquiredBy !== "individual") reasons.push("§92⑤ 면제는 사망자의 부모·배우자·자녀(개인)가 상속으로 취득하는 경우에 적용합니다.");
    if (!input.calamityBereavedRelation) reasons.push("사망자와 상속인의 관계(부모·배우자·자녀·그 밖)를 선택해야 합니다.");
    else if (input.calamityBereavedRelation === "other") reasons.push("§92⑤의 유족은 사망자의 부모·배우자·자녀입니다 — 그 밖의 상속인은 대상이 아닙니다.");
    if (input.calamityDeathConfirmed !== true) reasons.push("특별재난지역 선포와 관련된 재난으로 사망한 사람 소유 부동산을 상속으로 취득하는지 확인해야 합니다.");
    if (reasons.length > 0) return fail("bereaved");
    legalBasis.push(L.MIN_TAX_EXCLUDED_177_2, ruralDecreeListBasis(acq, L.RURAL_EXEMPT_DECREE_4_4, L.RURAL_EXEMPT_DECREE_4_3));
    const { additional: zero } = args.recalc(0);
    warnings.push("§92⑤는 부칙 제19862호 제8조의 제목은 ⑤(사망자·유족), 본문은 「제92조제4항」을 가리켜 적용 시점이 분명하지 않습니다 — 상속개시일 2024.1.1. 이후로 계산했습니다. 특별재난지역 선포일이 2024.1.1. 전이면 확인 필요입니다.");
    return {
      ...base, isEligible: true, path: "bereaved", amount: acquisitionTax, excess: 0, excessTax: 0,
      localEducationTaxReduction: Math.max(0, args.additional.localEducationTax - zero.localEducationTax),
      ruralSpecialTaxReduction: Math.max(0, args.ruralSpecialTax - Math.min(args.ruralSpecialTax, zero.ruralSpecialTax)),
      formula: `천재지변 피해 감면(유족 상속) — 산출 취득세 ${won(acquisitionTax)}원 전액 면제(최소납부 적용 제외)`,
      warnings, ineligibleReasons: [], legalBasis,
    };
  }

  // ① 복구·대체취득
  const loss = input.calamityLossDate && input.calamityLossDate !== "" ? input.calamityLossDate.slice(0, 10) : undefined;
  const isBuy = BUY_CAUSES.includes(args.acquisitionCause);
  if (loss === undefined) reasons.push("멸실일 또는 파손일을 입력해야 합니다.");
  else if (!isRealIsoDate(loss)) reasons.push(`멸실일 또는 파손일(${loss})이 달력에 없는 날짜입니다.`);
  const oldA = input.calamityOldFloorArea;
  const newA = input.calamityNewFloorArea;
  if (oldA === undefined || oldA <= 0) reasons.push("종전 건축물 연면적(㎡)을 입력해야 합니다.");
  if (newA === undefined || newA <= 0) reasons.push("새로 취득한 건축물 연면적(㎡)을 입력해야 합니다.");
  const bValue = isBuy ? input.calamityBuildingValue : taxBase;
  if (isBuy) {
    if (bValue === undefined) reasons.push("매매·공매·경매·교환은 과세표준 중 건축물분(토지가 없으면 과세표준 전액)을 입력해야 합니다 — 토지는 면제 대상이 아닙니다.");
    else if (bValue < 0 || bValue > taxBase) reasons.push(`건축물분(${won(bValue)}원)은 0원 이상 과세표준(${won(taxBase)}원) 이하여야 합니다.`);
  }
  let deadline: string | undefined;
  if (loss !== undefined && isRealIsoDate(loss)) {
    deadline = calamityDeadline(loss);
    if (acq < loss) reasons.push(`취득일(${acq})이 멸실일 또는 파손일(${loss}) 전입니다 — 멸실·파손 뒤 2년 이내에 복구·대체취득해야 합니다.`);
    else if (acq > deadline) reasons.push(`취득일(${acq})이 복구·대체취득 기한(${deadline} — 멸실일 또는 파손일(${loss})부터 2년)을 넘었습니다.`);
  }
  if (reasons.length > 0) return fail("building");

  legalBasis.push(L.MIN_TAX_EXCLUDED_177_2, ruralDecreeListBasis(acq, L.RURAL_EXEMPT_DECREE_4_4, L.RURAL_EXEMPT_DECREE_4_3));
  const newC = centi(newA!), oldC = centi(oldA!);
  const buildingExcess = newC > oldC ? safeMultiplyThenDivide(bValue!, newC - oldC, newC) : 0;
  const landPart = taxBase - bValue!;
  const excess = landPart + buildingExcess;
  const { tax: excessTax, additional: excessAdd } = args.recalc(excess);
  const amount = Math.max(0, acquisitionTax - excessTax);
  const edu = Math.max(0, args.additional.localEducationTax - excessAdd.localEducationTax);
  const rural6 = Math.max(0, args.ruralSpecialTax - Math.min(args.ruralSpecialTax, excessAdd.ruralSpecialTax));
  const formula = `연면적 초과분 = 건축물분 ${won(bValue!)}원 × (초과 연면적 ${newC > oldC ? (newC - oldC) / 100 : 0}㎡) ÷ (새 연면적 ${round2(newA!)}㎡) = ${won(buildingExcess)}원 — 초과 연면적 = 새 연면적 ${round2(newA!)}㎡ − 종전 연면적 ${round2(oldA!)}㎡${landPart > 0 ? ` · 토지분 ${won(landPart)}원 과세` : ""} → 초과분 ${won(excess)}원의 취득세 ${won(excessTax)}원은 면제하지 않습니다`;
  warnings.push(`천재지변 그 밖의 불가항력의 범위(${regime.causeHint})는 사용자 확인 사항입니다 — 전기적 요인 화재는 불가항력으로 보지 않은 판결이 있습니다(대법원 2016두50044). 연면적 초과분의 가액 환산(건축물분에 「초과 연면적이 새 연면적에서 차지하는 비율」을 곱하는 방식)은 직접 해석례를 찾지 못했습니다(확인 필요). 공유 건축물의 지분별 초과분은 계산하지 않고 전체 연면적 기준으로 했습니다(확인 필요).`);
  if (isBuy && landPart > 0) warnings.push("토지(부속토지 포함)는 「건축물」이 아니라 감면 대상에서 제외하고 과세했습니다 — 주택 부속토지의 면제 여부는 직접 해석례를 찾지 못했습니다(확인 필요).");
  if (args.isSurcharged) warnings.push("다주택·법인 등 중과세율이 걸려도 산출세액 전액을 면제 대상으로 보았습니다 — 중과분 면제 여부는 직접 해석례를 찾지 못했습니다(확인 필요).");
  return {
    isEligible: true, path: "building", amount, excess, excessTax, deadline,
    localEducationTaxReduction: edu, ruralSpecialTaxReduction: rural6, formula, warnings, ineligibleReasons: [], legalBasis,
  };
}
