/**
 * 감면 가액 요건 — 공유지분 취득은 지분 가액이 아니라 주택 전체 가액으로 판정한다.
 *
 * 조세심판원 2025지2487(2026.5.28.): 「납세의무자별로 적용하는 취득세 과세표준인 취득당시가액은 각 공유지분의 가액이
 * 아니라 주택 전체의 가액을 기준으로 판단하는 것이 타당」 — 지특법 §36의3(생애최초) 12억 요건 사건.
 * §36의5(출산·양육) 12억 · §31의3②(민간임대) 3억(수도권 6억)도 같은 「취득 당시의 가액」 문언이라 같은 기준을 쓴다
 * (사용자 결정 Q-2·Q-5 2026-12-19 — 직접 결정이 없는 유추라 「확인 필요」 고지).
 *
 * 전체 가액은 지분 가액 ÷ 지분율(지분 비례) — 세율 판정의 `housingShareRateBasis`(§11①8호 후단)와 같은 가정.
 * 과세표준·감면액 계산은 지분 가액 그대로다.
 *
 * 주택의 부속토지만 취득도 같다 — 세율 판정과 같이 전체 주택 시가표준액 ÷ 부속토지 시가표준액으로 환산한다.
 */
import { houseLandBasis, type HouseLandBasis } from "./acquisition-low-price";
import { safeMultiplyThenDivide } from "./tax-utils";

/** 지분율, 또는 부속토지만 취득이면 두 시가표준액 — 감면 가액 요건에 넘기는 값 */
export type WholeHouseShare = number | HouseLandBasis | undefined;

export function wholeHouseShare(input: object): WholeHouseShare {
  // 감면별 입력 타입은 일부 칸만 선언하지만 실제로는 취득 입력 전체가 온다 — 부속토지 칸은 여기서만 읽는다
  const i = input as Parameters<typeof houseLandBasis>[0] & { acquisitionOwnershipShare?: number };
  return houseLandBasis(i) ?? i.acquisitionOwnershipShare;
}

/** 0 < share < 1 이면 지분 가액 ÷ 지분율, 부속토지만이면 시가표준액 비율로 환산, 아니면 그대로 */
export function reductionWholeHouseValue(shareValue: number, share: WholeHouseShare): number {
  if (typeof share === "object") return safeMultiplyThenDivide(shareValue, share.whole, share.part);
  if (share === undefined || !(share > 0 && share < 1)) return shareValue;
  return Math.floor(shareValue / share);
}

/** 공유지분 취득에서 전체 가액으로 판정했다는 고지. 지분 취득이 아니면 undefined */
export function reductionWholeHouseValueNotice(args: {
  /** 「생애최초 감면」 등 */
  reductionName: string;
  /** 가액 요건 조문 */
  legalBasis: string;
  shareValue: number;
  share: WholeHouseShare;
  /** 심판례가 직접 다룬 조문이 아니라 유추 — 「확인 필요」 */
  byAnalogy: boolean;
}): string | undefined {
  const { share } = args;
  const won = (n: number) => n.toLocaleString("ko-KR");
  if (typeof share === "object") {
    return `${args.reductionName} — 주택의 부속토지만 취득이라 가액 요건(${args.legalBasis})은 취득가액 ${won(args.shareValue)}원이 아니라 전체 주택 가액 ${won(reductionWholeHouseValue(args.shareValue, share))}원(전체 주택 시가표준액 ÷ 부속토지 시가표준액으로 환산)으로 판정했습니다. 부속토지만 취득한 경우를 직접 다룬 결정이 없어 확인 필요.`;
  }
  if (share === undefined || !(share > 0 && share < 1)) return undefined;
  const whole = reductionWholeHouseValue(args.shareValue, share);
  const analogy = args.byAnalogy
    ? ` 이 결정은 지방세특례제한법 §36의3 사건이고 ${args.legalBasis}도 같은 「취득 당시의 가액」 문언이라 같은 기준을 썼습니다 — 직접 결정이 없어 확인 필요.`
    : "";
  return `${args.reductionName} — 공유지분 취득이라 가액 요건(${args.legalBasis})은 지분 가액 ${won(args.shareValue)}원이 아니라 주택 전체 가액 ${won(whole)}원(지분 가액 ÷ 지분율 ${share})으로 판정했습니다(조세심판원 2025지2487).${analogy} 취득 지분의 가액이 지분율에 비례하지 않거나 구분소유적 공유로 특정 부분만 취득했으면 확인 필요.`;
}
