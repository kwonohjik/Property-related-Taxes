/**
 * 가상화폐(가상자산) §60② 평가 보조 — 일평균가액 평균 산정.
 *
 * 법령: 상증법 §65② → 상증령 §60②1호 (국세청장 고시 사업장: 평가기준일 전·이후 각 1개월
 *   동안 일평균가액의 평균액). 특금법 §2③ 가상자산. 2022.1.1. 이후 적용.
 *
 * 분리 사유: property-valuation.ts 비대화 방지 + 단위 테스트 용이 (예금 property-valuation-deposit.ts 동형).
 */

import type { EstateItem } from "./types/inheritance-gift.types";
import {
  addDays,
  addMonths,
  differenceInCalendarDays,
  format,
  parseISO,
  subMonths,
} from "./utc-date";

/**
 * §60②1호 2단계: 거래일별 "일평균가액의 평균액"(P_d) 배열의 단순평균 → 1코인당 평가단가.
 *
 * 1단계(그 거래일에 코인을 거래하는 고시사업장들의 일평균가액 단순평균 → P_d)는 입력 P_d 배열에서
 * 이미 산정된 것으로 본다(모드B 입력 단위 = P_d). 엔진은 2단계(기간 평균)만 수행.
 *
 * @param dailyPrices 거래일별 일평균가액의 평균액(원) 배열
 * @returns 1코인당 평가단가(원, 원단위 절사). 빈 배열 → 0 (검증은 상위 Zod/validate가 차단).
 */
export function computeCryptoUnitPrice(dailyPrices: number[]): number {
  if (!dailyPrices || dailyPrices.length === 0) return 0;
  const sum = dailyPrices.reduce((a, b) => a + b, 0);
  return Math.floor(sum / dailyPrices.length); // 원단위 절사 (중간절사 정책)
}

/**
 * 가상자산 평가액 = 1코인당 평가단가(원) × 보유수량(소수 8자리), 원 미만 절사.
 *
 * 부동소수 곱은 1원 절사오차가 난다(100 × 0.57 = 56.99… → 56). 단가를 정수로, 수량을 satoshi(×1e8)
 * 정수로 바꿔 BigInt 분수연산한다. 엔진 evaluateCryptoAsset·화면 미리보기 공용 — 두 값이 갈리지 않게.
 */
export function computeCryptoValuatedAmount(unitPrice: number, quantity: number): number {
  const unitInt = Math.trunc(unitPrice);
  const qtySatoshi = Math.round(quantity * 1e8);
  return Number((BigInt(unitInt) * BigInt(qtySatoshi)) / 100000000n);
}

/**
 * §60②1호 평가 기간 — 「평가기준일 전ㆍ이후 각 1개월 동안」.
 *
 * 「전」은 평가기준일을 빼고 「이후」는 넣는다(lib/kiwoom/CLAUDE.md 「이전·이후=포함 / 전·후=미포함」).
 *   - 전 1개월: 평가기준일 − 1개월 ~ 평가기준일 전날
 *   - 이후 1개월: 평가기준일 ~ 평가기준일 + 1개월의 전날
 * 교재(국세청 2024 상속세·증여세 실무해설 p.595 인용): 2022.2.5. → 2022.1.5. ~ 2022.3.4. 59일.
 * 해당일이 없는 달은 그 달 말일(addMonths 클램프). 끝 쪽이 클램프되면 그 말일을 종료일로 둔다
 * (§63 2개월 창 twoMonthWindowEnd와 같은 규칙).
 *
 * @returns `YYYY-MM-DD` 시작·종료일과 일수(양 끝 포함). 날짜가 아니면 null.
 */
export function computeCryptoValuationWindow(
  valuationDateIso: string,
): { start: string; end: string; days: number } | null {
  const anchor = parseISO(valuationDateIso);
  if (Number.isNaN(anchor.getTime())) return null;
  const start = subMonths(anchor, 1);
  const monthLater = addMonths(anchor, 1);
  const end =
    monthLater.getUTCDate() === anchor.getUTCDate() ? addDays(monthLater, -1) : monthLater;
  return {
    start: format(start, "yyyy-MM-dd"),
    end: format(end, "yyyy-MM-dd"),
    days: differenceInCalendarDays(end, start) + 1,
  };
}

/**
 * timeseries 모드 가상자산에 산정 단가(cryptoUnitPriceComputed)를 echo 주입.
 * lib/calc 입력빌드(buildInput/buildGiftTaxInput)·사이드바 추정 공용. (mirror-pattern: store 미러링 아님 — 빌드시 합성)
 */
export function injectCryptoUnitPriceIfTimeseries(item: EstateItem): EstateItem {
  if (item.category !== "crypto_asset") return item;
  const mode = item.cryptoValuationMode ?? "direct";
  if (mode !== "timeseries") return item;
  if (!item.cryptoDailyPrices || item.cryptoDailyPrices.length === 0) return item;
  return {
    ...item,
    cryptoUnitPriceComputed: computeCryptoUnitPrice(item.cryptoDailyPrices),
  };
}
