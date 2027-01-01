/**
 * 증여세 §57 — 종전에 납부한 할증과세액(상증령 §46의3②)에서 합산에서 빠지는 사망 증여자(재산-58)의 몫을 뺀다.
 *
 * 공제 = 그 회차까지의 할증 합계 × 생존분 가액 ÷ 그 회차 합산 가액 — 산출세액 안분(서일46014-11750)과 같은 비율(사용자 결정 2027-01-01).
 * 행의 ⑫는 그 회차에 «추가된» 할증이라 산출세액 ⑦(누적액)과 달리 앞 회차 할증을 더해야 그 회차까지의 할증이 된다.
 * 앞 회차가 그때 이미 안분했으면 그 회차가 뺀 금액을 더한다(`surchargePaidBefore`) — 그래야 그 회차 할증 ⑧과 같다.
 * 사망 증여자의 할증세액을 직접 다룬 해석은 찾지 못했다(확인 필요). 2016.2.5. 이후 증여에 한도를 두지 않는 결정(2026-12-05)은 그대로다.
 *
 * 같은 날 할증 합계는 사망·생존 어느 행에 적어도 같다 — 그 날 행 전부의 합을 읽는다. 두 행 이상에 값이 있으면 ⑧·⑫가 막는다.
 * 합산기간이 지난 탈락 회차가 섞이면 산출세액의 회차별 합계(재산세과-602 — `netTaxesWithLivingShare`)와 같이 증여일마다 그 날 비율로 나눈다.
 * 부과제척기간 만료로 부과되지 아니한 회차의 할증은 「납부한」 할증과세액이 아니다. 가장 최근 회차가 만료면 산출세액과 같이 만료 안 된 가장
 * 최근 회차를 기준으로 한다(상증법 §58① 단서).
 */
import { aggregatedRoundRows } from "./gift-prior-round-rules";
import { roundRowsOn } from "./gift-prior-round-rules";
import { sameDateDeceasedPriors } from "./gift-prior-round-rules";
import { livingShareOf } from "./gift-prior-deceased-share";
import { safeMultiplyThenDivide } from "./tax-utils";
import type { PriorSurcharge } from "./types/gift-prior-aggregation.types";
import type { GiftDonorRelation, PriorGift } from "./types/inheritance-gift.types";

/** 행 할증 합계 — 만료 회차만(`barred`) 또는 만료 회차를 뺀 합계 */
const surchargeOf = (rows: readonly PriorGift[], barred = false): number =>
  rows.reduce((s, g) => s + ((g.giftTaxTimeBarred === true) === barred ? (g.additionalGenerationSkipSurcharge ?? 0) : 0), 0);

/**
 * @param latest 산출세액을 공제하는 가장 최근 회차(만료 회차 제외) — `aggregatedEarlier`: 앞선 증여를 합산했는가 · `living`/`total`: 사망 안분
 *   분자·분모(안분이 없으면 비운다). 만료 안 된 회차가 없으면 undefined(공제 0)
 * @param hasDropout 그 회차에 합산기간이 지난 탈락 회차가 있다
 * @param surchargePaidBefore 그 날 증여가 뺀 종전 할증(같은 함수의 그 날 기준 값)
 */
export function priorSurchargeCredit(p: {
  priorGifts: readonly PriorGift[];
  matched: readonly PriorGift[];
  giftDate: string;
  donor: GiftDonorRelation;
  latest: { giftDate: string; aggregatedEarlier: boolean; living?: number; total?: number } | undefined;
  hasDropout: boolean;
  surchargePaidBefore: (rows: PriorGift[], date: string) => PriorSurcharge;
}): PriorSurcharge {
  const { priorGifts, matched, giftDate, donor, latest } = p;
  const isGone = (g: PriorGift) => g.donorDeceasedDate !== undefined && g.donorDeceasedDate !== "" && g.donorDeceasedDate < giftDate;
  const plain = surchargeOf(matched);
  const readDates = new Set(matched.map((g) => g.giftDate));
  const rowsOn = (date: string) => roundRowsOn(priorGifts, date, giftDate, donor);
  /** 만료 회차의 할증은 안분하지 않은 입력 합계로 알린다 */
  const result = (paid: number, extra: Partial<PriorSurcharge> = {}): PriorSurcharge => ({
    all: paid + [...readDates].reduce((s, d) => s + surchargeOf(rowsOn(d), true), 0),
    paid,
    readDates: [...readDates],
    ...extra,
  });
  const hasSurcharge = priorGifts.some((g) => (g.additionalGenerationSkipSurcharge ?? 0) > 0);
  if (!latest || !hasSurcharge || !priorGifts.some((g) => isGone(g) && g.giftDate <= latest.giftDate)) return result(plain);

  const onDate = (date: string) => surchargeOf(rowsOn(date));
  /** 그 날 추가 할증 중 생존분 — 산출세액 회차별 순세액과 같은 비율 */
  const shareOnDate = (date: string): number => {
    const s = onDate(date);
    return (
      livingShareOf(
        matched.filter((g) => g.giftDate === date),
        sameDateDeceasedPriors(priorGifts, date, giftDate, donor),
        s,
      )?.netTax ?? s
    );
  };
  const earlierDates = [...new Set(matched.map((g) => g.giftDate))].filter((d) => d < latest.giftDate);
  const separate = () => earlierDates.reduce((s, d) => s + shareOnDate(d), 0);

  let credit: number;
  let share: PriorSurcharge["share"];
  if (p.hasDropout && latest.total === undefined) {
    credit = shareOnDate(latest.giftDate) + separate();
  } else {
    let cumulative = onDate(latest.giftDate);
    if (latest.aggregatedEarlier) {
      const inRound = aggregatedRoundRows(priorGifts, latest.giftDate, giftDate, donor).filter((g) => g.giftDate < latest.giftDate);
      const before = p.surchargePaidBefore(
        priorGifts.filter((g) => g.giftDate < latest.giftDate),
        latest.giftDate,
      );
      for (const d of before.readDates ?? inRound.map((g) => g.giftDate)) readDates.add(d);
      // 입력한 앞 증여 합이 1천만원 미만이면(과세가액으로 합산을 확인한 회차) 그 날 기준 계산이 앞 회차를 합산하지 않는다 — 행 값을 그대로 더한다
      cumulative += before.aggregated ? before.paid : surchargeOf(inRound);
    }
    if (latest.living !== undefined && latest.total) {
      credit = safeMultiplyThenDivide(cumulative, latest.living, latest.total);
      if (cumulative > 0) share = { total: cumulative, living: latest.living, denominator: latest.total };
    } else {
      credit = cumulative;
    }
    if (!latest.aggregatedEarlier) {
      const apart = separate();
      credit += apart;
      // 따로 과세된 회차의 할증이 더해지면 「합계 × 비율」로 표시할 수 없다
      if (apart > 0) share = undefined;
    }
  }
  const deceasedExcluded = share !== undefined || credit !== plain;
  return result(credit, { ...(deceasedExcluded ? { deceasedExcluded } : {}), ...(share ? { share } : {}) });
}
