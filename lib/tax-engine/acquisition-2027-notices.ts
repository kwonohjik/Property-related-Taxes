/**
 * 취득세 추징·요건 안내 (2026.12.31. 개정 · 2027.1.1. 시행) — 세액에는 영향이 없다.
 *  - 지특법 §177②(법률 제22178호, 부칙 §15) · 지방세법 §15①3호 단서(제22177호, 부칙 §7)
 *  - 지특법 §31의3②·영 §13의2① (임차인 입주 예외, 부칙 §4)
 *  - 지특령 §3①3호·⑨ — 농림축산식품부 고시 제2026-89호(2026.11.13. 시행) 「농업 외의 종합소득금액 기준」 4,700만원
 */
import { ACQUISITION, ACQUISITION_BUSINESS, ACQUISITION_CONST } from "./legal-codes";

const REVISION_2027_FROM = "2027-01-01";
const isFrom2027 = (acquisitionDate: string) => acquisitionDate >= REVISION_2027_FROM;

/** 감면받은 부동산이 5년 안에 사치성 재산이 되면 추징 — 종전 §74 추징 문구가 이미 같은 내용을 싣고 있으면 생략한다 */
export function sec177ClawbackNotice(
  acquisitionDate: string,
  reduction: { reductionAmount: number; reductionType?: string; stacked?: unknown },
  warnings: readonly string[],
): string | undefined {
  if (reduction.reductionAmount <= 0 || !isFrom2027(acquisitionDate)) return undefined;
  const onlyUrban = reduction.reductionType === "urban_redev" && !reduction.stacked;
  if (onlyUrban && warnings.some((w) => w.startsWith("추징 사유: 취득일부터 5년 이내에"))) return undefined;
  return `감면 추징 — 취득 후 5년 이내에 해당 부동산 등이 골프장·고급주택·고급오락장·고급선박이 되면 그 부분의 감면된 취득세를 추징합니다 (${ACQUISITION.REDUCTION_EXCLUDED_PROPERTY}②, 2027.1.1. 이후 취득분).`;
}

/** 성실신고확인 세액공제 예고 — 대상 취득·한도를 정할 시행령이 없어 계산하지 않는다 */
export function sincereFilingCreditNotice(acquisitionDate: string, acquisitionTax: number): string | undefined {
  if (acquisitionTax <= 0 || acquisitionDate < "2027-07-01") return undefined;
  return `성실신고확인 세액공제 — 2027.7.1. 이후 취득은 취득세를 신고할 때 성실신고확인서를 제출하면 세액공제가 있을 수 있습니다 (${ACQUISITION_BUSINESS.SINCERE_FILING_CREDIT_92_4}). 대상·한도를 정하는 시행령이 공포되지 않아 이 계산에는 반영하지 않았습니다(확인 필요).`;
}

/** §15①3호 합병 세율특례의 사후 배제 사유 */
export function mergerSpecialRateFollowUpNotice(acquisitionDate: string): string {
  const head = `합병 세율특례 사후 요건 — 합병 후 과세물건이 중과 대상(§16)이 되거나, 법인세법 §44②의 합병을 한 법인에 합병등기일부터 3년 이내에 법인세법 §44의3③ 각 호의 사유(같은 항 각 호 외의 부분 단서에 해당하면 제외)가 생기면 특례를 적용하지 않습니다 (${ACQUISITION.SPECIAL_RATE_CORP_MERGER}).`;
  const tail = isFrom2027(acquisitionDate)
    ? " 법인세법 §44③에 따라 적격합병으로 보는 합병은 3년 사유에서 제외됩니다."
    : " 법인세법 §44③에 따라 적격합병으로 보는 합병은 2027.1.1. 전에 사유가 발생하지 않았으면 3년 사유에서 제외됩니다(2026.12.31. 개정 부칙 §7②).";
  return head + tail;
}

/** 자경농민·귀농인 — 농업 외 소득 기준 금액 표시 */
export function nonFarmIncomeLimitText(acquisitionDate: string): string {
  if (isFrom2027(acquisitionDate)) return "농림축산식품부 고시 금액 4,700만원(고시 제2026-89호)";
  if (acquisitionDate >= ACQUISITION_CONST.SELF_CULTIVATION_INCOME_REF_DELETED_FROM) {
    return "3,700만원 또는 고시 제2026-89호의 4,700만원(확인 필요)";
  }
  return "3,700만원";
}

/** 2026.11.13. 이후 취득분의 자경농민 소득 기준 안내. 그 전은 undefined */
export function selfCultivationIncomeNotice(acquisitionDate: string): string | undefined {
  const D = ACQUISITION.SELF_CULTIVATION_CRITERIA;
  if (isFrom2027(acquisitionDate)) {
    return `농업 외 종합소득금액 기준은 농림축산식품부 고시 금액 4,700만원 미만입니다 (${D}①3호 · 고시 제2026-89호 제2조①).`;
  }
  if (acquisitionDate >= ACQUISITION_CONST.SELF_CULTIVATION_INCOME_REF_DELETED_FROM) {
    return `${D}①3호가 가리키던 「농업ㆍ농촌 공익기능 증진 직접지불제도 운영에 관한 법률 시행령」 제6조제1항(3,700만원)이 2026.11.13. 삭제되었습니다. 같은 날 시행된 농림축산식품부 고시 제2026-89호의 금액은 4,700만원이지만, 2027.1.1. 전 취득분에 이 금액을 적용하는지는 확인 필요입니다.`;
  }
  return undefined;
}

/** §31의3② 「실제 입주한 사실」에서 빼는 임차인 입주 — 2027.1.1. 이후 취득분 */
export function rentalTenantExceptionText(acquisitionDate: string): string {
  return isFrom2027(acquisitionDate)
    ? "(도시정비법 §10·§55④, 도심복합개발법 §38③, 소규모주택정비법 §43의5 등 영 §13②의 임대주택에 대해 건축주가 체결한 임대차계약의 임차인이 입주한 사실은 제외합니다 — 지특령 §13의2①)"
    : "";
}
