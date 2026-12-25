/**
 * 배우자등 이월과세의 수용 배제(「소득세법」 §97의2②1호) — 날짜로 자동 판정하는 leaf.
 *
 * > 1. 사업인정고시일부터 소급하여 2년 이전에 증여받은 경우로서 「공익사업을 위한 토지 등의 취득 및 보상에 관한 법률」이나 그 밖의 법률에 따라
 * >    협의매수 또는 수용된 경우
 *
 * - 「2년 이전」의 경계는 조특법 §77①「2년 이전에 취득한 토지등」과 같은 함수(`twoYearsBefore`)로 센다 — 응당일에 증여받았으면 2년 이전이다.
 * - 조특법 §77①과 달리 「고시일 전에 양도하는 경우에는 양도일」 괄호가 없다. 고시 전 양도도 문언대로 고시일부터 소급하고 확인 필요를 고지한다.
 * - 법률 제10408호(2010.12.27.)가 구 §97④에 넣었고 부칙 §2②가 2011.1.1. 이후 양도분부터 적용한다고 정했다 — 그 전 양도에는 이 배제가 없다.
 * - 고시일이 없으면 판정하지 않는다. 옛 이력의 선택값(`expropriationWithin2Years`)은 이때만 쓴다.
 */
import { format, subYears } from "./utc-date";
import { TRANSFER } from "./legal-codes/transfer";
import type { CarryoverTaxationInput } from "./types/transfer-carryover.types";

export const EXPROPRIATION_EXCLUSION_START = new Date("2011-01-01");

/** 「…부터 소급하여 2년」이 되는 날 — 이날까지 취득(증여)했으면 「2년 이전」이다. */
export const twoYearsBefore = (base: Date): Date => subYears(base, 2);

export type CarryoverExpropriationVerdict =
  /** 협의매수·수용이 아니거나 이 배제가 없던 때의 양도 */
  | "not_applicable"
  | "excluded"
  /** 증여가 고시일부터 소급하여 2년 안 */
  | "within_two_years"
  /** 고시일이 없다 */
  | "undetermined"
  /** 고시일이 없어 옛 이력의 선택값으로 배제 */
  | "legacy_declaration";

export function judgeCarryoverExpropriation(
  ct: Pick<CarryoverTaxationInput, "giftRegistryDate" | "expropriation" | "exclusionDeclared">,
  transferDate: Date,
): { verdict: CarryoverExpropriationVerdict; notice?: string } {
  if (!ct.expropriation || transferDate < EXPROPRIATION_EXCLUSION_START) return { verdict: "not_applicable" };
  const { noticeDate } = ct.expropriation;
  if (!noticeDate) {
    return ct.exclusionDeclared?.expropriationWithin2Years
      ? { verdict: "legacy_declaration", notice: CARRYOVER_EXPROPRIATION_LEGACY_NOTICE }
      : { verdict: "undetermined", notice: CARRYOVER_EXPROPRIATION_UNDETERMINED_NOTICE };
  }
  if (ct.giftRegistryDate > twoYearsBefore(noticeDate)) return { verdict: "within_two_years" };
  return transferDate < noticeDate
    ? { verdict: "excluded", notice: beforeNoticeTransferNotice(noticeDate) }
    : { verdict: "excluded" };
}

const RULE = `${TRANSFER.CARRYOVER_EXCLUSION} 1호(사업인정고시일부터 소급하여 2년 이전에 증여받은 자산의 협의매수·수용)`;

export const CARRYOVER_EXPROPRIATION_UNDETERMINED_NOTICE =
  `사업인정고시일을 입력하지 않아 ${RULE}에 따라 이월과세를 적용하지 않는 경우인지 판정하지 못했습니다 — ` +
  "이 배제를 적용하지 않고 계산했습니다. 사업인정고시일을 입력하세요 · 확인 필요";

export const CARRYOVER_EXPROPRIATION_LEGACY_NOTICE =
  `사업인정고시일이 없어 입력한 선택으로 판정했습니다 — ${RULE}에 해당한다고 저장된 값에 따라 이월과세를 적용하지 않았습니다. ` +
  "사업인정고시일을 입력하세요 · 확인 필요";

const beforeNoticeTransferNotice = (noticeDate: Date): string =>
  `사업인정고시일(${format(noticeDate, "yyyy.MM.dd")}.) 전에 양도했습니다 — ${RULE}는 고시 전에 양도한 경우의 기준일을 따로 정하지 않아 ` +
  "고시일부터 소급하여 판정하고 이월과세를 적용하지 않았습니다. 고시 전 양도를 다룬 해석례는 확인하지 못했습니다 · 확인 필요";
