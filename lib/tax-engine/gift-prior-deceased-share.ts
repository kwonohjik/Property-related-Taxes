/**
 * 증여세 §58 — 합산에서 빠지는 사망 증여자(재산-58)의 몫이 앞 회차 ⑦에 남아 있으면 가액 비율로 생존 증여자분만 남긴다.
 *
 * 비율은 서일46014-11750(직전 회차 ⑦ × 모 가액 / 부·모 가액)의 것이다. 아래 계산에 그 비율을 적용한 회신은 찾지 못했다(확인 필요).
 *   - 따로 과세된 앞 회차(gift-prior-separate-rounds.ts)
 *   - 합산기간이 지난 회차를 빼는 뺄셈(대법원 97누13146) — 가장 최근 회차 전에 사망한 증여자 몫은 가장 최근 ⑦에 없다
 *   - 재산세과-602 회차 합계
 */
import { isReducedFarmlandRow } from "./gift-prior-round-rules";
import { priorAggregatedValue } from "./gift-prior-round-rules";
import { safeMultiplyThenDivide } from "./tax-utils";
import type { RoundNetTax } from "./types/gift-prior-aggregation.types";
import type { PriorGift } from "./types/inheritance-gift.types";

export type LivingShare = NonNullable<RoundNetTax["share"]>;

/** 사망 증여자분이 없으면 undefined — `netTax` = amount × 생존분 가액 / 합산 가액(원 미만 절사) */
export function livingShareOf(living: readonly PriorGift[], deceased: readonly PriorGift[], amount: number): LivingShare | undefined {
  const sum = (rows: readonly PriorGift[]) => rows.reduce((s, g) => s + priorAggregatedValue(g), 0);
  const gone = sum(deceased);
  if (gone <= 0) return undefined;
  const own = sum(living);
  return { living: own, total: own + gone, netTax: safeMultiplyThenDivide(amount, own, own + gone) };
}

/** 재산세과-602 회차별 순세액에 같은 날 사망 증여자분 비율을 적용. `farmlandDates` = 나눌 근거가 없는(감면 농지) 증여일 */
export function netTaxesWithLivingShare(
  netTaxes: readonly RoundNetTax[] | undefined,
  livingRows: readonly PriorGift[],
  deceasedOn: (date: string) => readonly PriorGift[],
): { netTaxes: RoundNetTax[] | undefined; sharedDates: string[]; farmlandDates: string[] } {
  const farmlandDates: string[] = [];
  const sharedDates: string[] = [];
  const shared = netTaxes?.map((r) => {
    const living = livingRows.filter((g) => g.giftDate === r.giftDate);
    const deceased = deceasedOn(r.giftDate);
    const share = livingShareOf(living, deceased, r.computedTax - r.priorTaxCredit);
    if (!share) return r;
    sharedDates.push(r.giftDate);
    if ([...living, ...deceased].some(isReducedFarmlandRow)) farmlandDates.push(r.giftDate);
    return { ...r, share };
  });
  return { netTaxes: shared, sharedDates, farmlandDates };
}

const won = (v: number) => `${v.toLocaleString("ko-KR")}원`;
const UNCONFIRMED = "(서일46014-11750의 비율). 이 계산에 그 비율을 적용한 해석은 찾지 못했습니다 — 확인 필요.";

export function droppedShareWarning(date: string, computedTax: number, share: LivingShare): string {
  return (
    `사전증여 ${date} — 이번 합산기간이 지난 앞 회차에, 가장 최근 회차 전에 사망한 증여자의 증여가 함께 있어 그 회차 산출세액 ` +
    `${won(computedTax)}을 가액 비율(${won(share.living)} / ${won(share.total)})로 나눈 ${won(share.netTax)}만 뺐습니다${UNCONFIRMED}`
  );
}

export function roundSumShareWarning(dates: readonly string[]): string {
  return (
    `사전증여 ${dates.join(" · ")} — 회차별 합계(재산세과-602)에서 이번 증여일 전에 사망한 증여자의 같은 날 증여가 있는 회차는 ` +
    `(산출세액 − 납부세액공제)를 가액 비율로 나눠 생존 증여자분만 더했습니다${UNCONFIRMED}`
  );
}
