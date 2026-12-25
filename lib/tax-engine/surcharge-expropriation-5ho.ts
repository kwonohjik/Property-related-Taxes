/**
 * SR1225-60 — 조특법 §77(공익사업용 토지 등) 감면 입력이 소득세법 시행령 §167의3①5호(2주택은 §167의10①2호 준용) 「조세특례제한법 제77조, 제98조의2, …에 따라
 * 양도소득세가 감면되는 주택」에 해당하는지의 상태. 중과 배제 선판정(`resolveSurchargeExclusionByReduction`)과 고지가 같은 값을 읽는다.
 *
 * - 제77조는 2021.2.17. 시행본에서 5호에 들어왔다(대통령령 제31442호 — 2021.1.5. 시행본 5호는 제98조의2부터 시작한다 · 부칙 제2조② 시행 이후 양도분부터).
 * - 요건은 감면 계산(`calculatePublicExpropriationReduction`)과 같은 함수·상수로 본다 — 「감면은 0인데 중과만 배제」가 생기지 않는다.
 * - 결정 Q-36 (나): 보상 전액이 §77인 때만 자동으로 잇는다. §77의2(대토보상)는 5호에 열거돼 있지 않고, 한 주택의 보상이 섞였을 때 5호를 어떻게 적용하는지
 *   직접 다룬 해석은 확인하지 못했다 ⇒ `mixed`는 잇지 않고 확인 필요로 알린다.
 */
import { CLAUSE_13_SURCHARGE_EXCLUSION_EFFECTIVE_DATE } from "./legal-codes";
import { MULTI_HOUSE } from "./legal-codes";
import { TRANSFER } from "./legal-codes";
import { expropriationAcqCutoff } from "./public-expropriation-reduction";
import { PUBLIC_EXPROPRIATION_SUNSET } from "./public-expropriation-reduction";
import { markedReductionType } from "./transfer-reduction-choice";
import type { TransferReduction } from "./types/transfer.types";

/** 제77조가 5호에 들어온 날 — §167의3①13호와 같은 개정령·같은 적용례(제31442호 부칙 제2조②)라 상수를 나누지 않는다. */
export const EXPROPRIATION_5HO_EFFECTIVE_DATE = CLAUSE_13_SURCHARGE_EXCLUSION_EFFECTIVE_DATE;

export type Expropriation5hoStatus =
  /** §77 입력이 없거나, 겹친 감면(§127⑦) 가운데 다른 감면을 골랐다 */
  | "none"
  /** 5호에 제77조가 들어오기 전 양도 */
  | "before_effective"
  /** §77 감면이 성립하지 않는다 */
  | "ineligible"
  /** 보상 가운데 §77이 아닌 부분이 있거나 있을 수 있다 */
  | "mixed"
  /** 전액 §77 — 5호로 배제한다 */
  | "full";

export interface Expropriation5hoFacts {
  /** 「사업인정고시일부터 소급 2년 이전 취득」을 판정할 취득일 — 자산(건물)과 따로 취득한 토지. 상속이면 피상속인 취득일(§77⑨) */
  acquisitionDates: readonly (Date | undefined)[];
  /**
   * 보상 합계와 견줄 **입력** 양도가액. 안분으로 구한 값(함께 양도의 기준시가 안분·겸용)이면 넘기지 않는다 — 전액 수용이어도 보상 합계와 어긋난다.
   * 지분 양도는 **물건 전체** 양도가액이다 — 화면은 지분 모드의 모든 금액을 100% 기준으로 받고 ④는 보상액에 지분율을 곱하지 않는다(지분 가액과 견주면 지분이 작은 카드만 `full`이 된다).
   * 함께 양도의 1세대1주택 단위(주택 카드 + 부수토지 카드)는 **그 카드 자신**의 양도가액이다 — 보상액도 카드마다 따로 받는다.
   */
  enteredTransferPrice?: number;
}

export function expropriation5hoStatus(
  reductions: readonly TransferReduction[] | undefined,
  ctx: Expropriation5hoFacts & { transferDate: Date; isUnregistered?: boolean },
): Expropriation5hoStatus {
  const r = reductions?.find((x) => x.type === "public_expropriation");
  if (!reductions || r?.type !== "public_expropriation") return "none";
  if (ctx.transferDate < EXPROPRIATION_5HO_EFFECTIVE_DATE) return "before_effective";
  const compensation = r.cashCompensation + r.bondCompensation;
  const cutoff = expropriationAcqCutoff(ctx.transferDate, r.businessApprovalDate);
  const met = ctx.acquisitionDates.filter((d): d is Date => d !== undefined).map((d) => d <= cutoff);
  // 조특법 §129② 미등기 · 보상액 없음 · 일몰 · 취득 시기 — 감면 계산이 0을 내는 사유
  if (ctx.isUnregistered || compensation <= 0 || ctx.transferDate > PUBLIC_EXPROPRIATION_SUNSET || !met.some(Boolean)) return "ineligible";
  // 겹친 감면(§127⑦) — 진입부가 다른 조문을 골랐으면 §77에 따라 감면되는 주택이 아니다. 대토보상은 같은 보상의 나머지 부분이라 어느 쪽을 골라도 혼합이다.
  const chosen = markedReductionType(reductions);
  if (chosen !== undefined && chosen !== r.type && chosen !== "replacement_land_comp") return "none";
  if (reductions.some((x) => x.type === "replacement_land_comp")) return "mixed";
  const short = ctx.enteredTransferPrice !== undefined && compensation < ctx.enteredTransferPrice;
  return short || !met.every(Boolean) ? "mixed" : "full";
}

const MIXED_REASON =
  `보상액 가운데 ${TRANSFER.REDUCTION_PUBLIC_EXPROPRIATION} 감면 대상이 아닌 부분이 있거나 있을 수 있습니다(대토보상을 함께 입력했거나, 토지·건물 가운데 한쪽만 ` +
  "취득 시기 요건을 갖췄거나, 입력한 보상액 합계가 양도가액보다 적은 경우 — 지분 양도는 둘 다 물건 전체 기준).";

/** 혼합 보상이라 5호로 잇지 않았고 중과가 남은 결과의 고지. */
export const MIXED_EXPROPRIATION_SURCHARGED_NOTICE =
  `수용 감면을 입력한 양도 주택에 다주택 중과를 적용했습니다. ${MIXED_REASON} ` +
  `${MULTI_HOUSE.TAX_INCENTIVE_HOUSE_5_BASIS}는 ${TRANSFER.REDUCTION_PUBLIC_EXPROPRIATION}에 따라 양도소득세가 감면되는 주택을 중과 대상에서 제외하지만, ` +
  "보상이 섞인 주택에 어떻게 적용하는지 직접 다룬 해석은 확인하지 못했습니다 — 해당 여부를 확인하고, 해당하면 양도 주택을 「조특법 감면주택」으로 선언하세요(확인 필요).";

/** 혼합 보상인데 5호 선언으로 중과를 뺀 결과의 고지(SR1225-142). */
export const MIXED_EXPROPRIATION_DECLARED_NOTICE =
  `양도 주택을 「조특법 감면주택」으로 선언해 다주택 중과에서 뺐습니다. ${MIXED_REASON} ` +
  `보상이 섞인 주택에 ${MULTI_HOUSE.TAX_INCENTIVE_HOUSE_5_BASIS}를 어떻게 적용하는지 직접 다룬 해석은 확인하지 못했습니다 — 해당하지 않으면 선언을 끄세요(확인 필요).`;
