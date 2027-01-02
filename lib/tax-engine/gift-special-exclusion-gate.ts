/**
 * 조특법 §30의5⑭·§30의6⑦ 창업자금·가업승계 특례 중복 적용 배제 게이트
 *
 * 현행 §30의5⑭ 「제1항을 적용받는 거주자는 제30조의6을 적용하지 아니한다.」 · §30의6⑦ 「제1항을 적용받는 거주자는
 * 제30조의5를 적용하지 아니한다.」(legal-codes TAX_CREDIT.*_EXCLUDES_* — 항 번호 연혁 주석). 주체는 수증자(거주자)이고
 * 증여자·기간 제한이 없다(조문 문언). 그래서 같은 수증자의 사전증여 기록에 다른 유형 특례가 하나라도 있으면 지금 신고하는
 * 증여의 특례는 성립하지 않는다 — 막지 않고 특례 불성립 + 경고(일반 증여세, 증여자·연령 게이트와 같은 형식).
 *
 * 2008.1.1. 전 증여일에는 조항이 없다(2007.12.31.까지 시행본 §30의5 ①~⑫, 가업승계 특례 자체가 없음) → 판정 없음.
 * 2006.1.1.~2007.12.31. 창업자금 특례 기록 뒤 2008.1.1. 이후 가업승계 증여: 문언(「제1항을 적용받는 거주자」 — 시기 제한
 * 없음)과 법률 제8827호 부칙 §2④(시행 후 증여분부터 적용)에 따라 배제하되, 이 시기를 직접 다룬 해석례가 없어 확인 필요를 붙인다.
 *
 * 판정 대상은 증여일이 이번 증여일 이전(같은 날 포함)인 행이다 — 배제되는 것은 이미 다른 특례를 적용받은 거주자의 나중 특례이고,
 * 이번 증여보다 뒤에 받은 특례 기록이 앞서 적용된 이번 특례를 소급해 없앨 근거는 법문에 없다. 같은 날 행은 어느 쪽이 먼저인지
 * 알 수 없어 종전대로 판정에 넣는다(확인 필요).
 *
 * 동시증여는 건마다 사전증여 목록이 따로라(§47② 증여자별 합산) 모든 건의 특례 행을 합친 목록으로 판정한다
 * (`specialExclusionPriorsUnion` — 엔진 gift-simultaneous.ts·⑤·⑧·⑫ 공용).
 *
 * Pure Engine: DB 호출 없음.
 */
import { TAX_CREDIT } from "./legal-codes";

type SpecialKind = "startup" | "family_business";

/** 배제 판정이 읽는 사전증여 행 — 엔진 PriorGift·폼 행·Zod 출력이 모두 이 모양을 만족한다 */
export interface SpecialExclusionPrior {
  giftDate?: string;
  specialTreatmentType?: SpecialKind;
}

/** 배제 조항 신설일 — 법률 제8827호(2008.1.1. 시행) */
const EXCLUSION_FROM = "2008-01-01";

/** 특례 표시가 있고 유형이 `type`과 다른 첫 행(증여자 무관) — 없으면 undefined */
export function otherSpecialTypePrior(
  type: SpecialKind,
  priors: ReadonlyArray<SpecialExclusionPrior>,
): SpecialExclusionPrior | undefined {
  return priors.find((p) => p.specialTreatmentType !== undefined && p.specialTreatmentType !== type);
}

/** 기록된 특례(`recorded`) 쪽 배제 조항 — 증여일 시행본의 항 번호 (⑤ 가업승계 1인 의제 안내도 같은 값) */
export function exclusionClause(recorded: SpecialKind, giftDate: string): string {
  if (recorded === "startup") {
    return giftDate >= "2023-01-01"
      ? TAX_CREDIT.STARTUP_FUND_EXCLUDES_FAMILY_BUSINESS
      : TAX_CREDIT.STARTUP_FUND_EXCLUDES_FAMILY_BUSINESS_PRE_2023;
  }
  if (giftDate >= "2027-07-01") return TAX_CREDIT.FAMILY_BUSINESS_EXCLUDES_STARTUP_FROM_2027_07;
  if (giftDate >= "2024-01-01") return TAX_CREDIT.FAMILY_BUSINESS_EXCLUDES_STARTUP;
  return giftDate >= "2020-01-01"
    ? TAX_CREDIT.FAMILY_BUSINESS_EXCLUDES_STARTUP_2020_2023
    : TAX_CREDIT.FAMILY_BUSINESS_EXCLUDES_STARTUP_PRE_2020;
}

const LABEL: Record<SpecialKind, string> = { startup: "창업자금", family_business: "가업승계" };
const LAW: Record<SpecialKind, string> = { startup: TAX_CREDIT.STARTUP_FUND, family_business: TAX_CREDIT.FAMILY_BUSINESS };

/**
 * 지금 신고하는 증여(`type`, 증여일 `giftDate`)의 특례가 다른 유형 특례 기록 때문에 성립하지 않으면 불성립 사유·경고, 아니면 null.
 * 경고의 항 번호는 증여일 시행본 기준이다.
 */
export function specialTreatmentExclusionIssue(
  type: SpecialKind,
  priors: ReadonlyArray<SpecialExclusionPrior>,
  giftDate: string,
): { reason: string; warning: string } | null {
  if (giftDate < EXCLUSION_FROM) return null;
  // 이번 증여일보다 뒤의 행은 판정 밖(같은 날·증여일 미입력 행은 종전대로 넣는다)
  const other = otherSpecialTypePrior(type, priors.filter((p) => !p.giftDate || p.giftDate <= giftDate));
  if (!other?.specialTreatmentType) return null;
  const recorded = other.specialTreatmentType;
  const clause = exclusionClause(recorded, giftDate);
  const when = other.giftDate ? `(사전증여 ${other.giftDate})` : "";
  // 2006~2007 창업자금 특례는 배제 조항 신설 전 — 이후 가업승계 증여에 적용하는지 직접 다룬 해석례가 없다
  const preEnactment =
    recorded === "startup" && !!other.giftDate && other.giftDate < EXCLUSION_FROM
      ? ` 배제 조항 신설(2008.1.1.) 전 창업자금 특례 기록이라 이 시기를 직접 다룬 해석례가 없습니다 — 확인 필요.`
      : "";
  return {
    reason: `${LABEL[recorded]} 특례 적용 기록 — 중복 적용 배제 (${clause})`,
    warning:
      `${LABEL[type]} 특례 불성립(${clause}) — 같은 수증자가 이미 ${LABEL[recorded]} 증여세 과세특례(${LAW[recorded]})를 ` +
      `적용받은 기록${when}이 있어 ${LABEL[type]} 특례(${LAW[type]})를 적용하지 않습니다: 일반 증여세 과세로 계산.` +
      " 실제로 과세특례를 적용받은 증여만 사전증여에서 특례로 입력하세요." +
      preEnactment,
  };
}

/** 여러 사전증여 목록(동시증여 각 건)의 특례 행만 합친다 — 금액·§47 합산에는 쓰지 않는다(배제 판정 전용) */
export function specialExclusionPriorsUnion(
  lists: ReadonlyArray<ReadonlyArray<SpecialExclusionPrior> | undefined>,
): SpecialExclusionPrior[] {
  return lists.flatMap((list) =>
    (list ?? [])
      .filter((p) => p.specialTreatmentType === "startup" || p.specialTreatmentType === "family_business")
      .map((p) => ({ giftDate: p.giftDate, specialTreatmentType: p.specialTreatmentType })),
  );
}
