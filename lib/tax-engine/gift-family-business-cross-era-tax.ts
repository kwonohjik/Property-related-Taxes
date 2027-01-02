/**
 * 가업승계 특례(조특법 §30의6) — 증여일 구간이 다른 종전 특례분을 합산할 때의 산출세액
 *
 * 세율 구간(10%가 적용되는 과세표준 문턱)은 2015.1.1. 30억 → 2023.1.1. 60억 → 2024.1.1. 120억으로 바뀌었고, 개정 부칙이
 * 그 전 증여분은 종전 규정에 따르게 한다 — 법률 제19199호 부칙 §35①(과세특례 전부)·법률 제19936호 부칙 §38①(세율).
 * 사전-2024-법규재산-0526 질의1(2024.8.30.): 「1,2차 증여분을 합산한 과세표준에서 120억원까지 10% 세율을 적용하되,
 * 1차 증여분에 대한 과세표준에서는 쟁점특례의 종전규정 … 에 따라 30억원까지 10% 세율을 적용」 — 요지는 「2차 증여분은
 * 과세표준 90억원(120억-30억)까지 10%」.
 *
 * 계산: 합산 과세표준을 증여일 순 회차 몫으로 나누고, 회차마다 그 증여일 구간의 세율을 쓴다. 10% 문턱은 합산 전체에
 * 하나다 — 앞 회차가 10%로 쓴 과세표준만큼 뒤 회차의 10% 몫이 줄어든다(위 요지의 120억 − 30억).
 *   회차 몫 = 그 회차까지의 누적 과세표준 − 앞 회차까지의 누적 과세표준.
 *   누적 과세표준(종전 회차) = 그 회차까지 특례 증여가액 합계 − 그 회차 증여일 구간의 공제(5억·10억). 종전 신고의
 *     재해손실공제·감정평가수수료는 특례 행에 입력란이 없어 빼지 않는다(확인 필요).
 *   마지막(이번) 회차 몫 = 이번 합산 과세표준 − 앞 회차까지의 누적 과세표준. 공제는 이번 증여일 구간의 공제로 이미
 *     합산 과세표준에서 뺐다(§30의6① 「과세가액 … 에서 10억원을 공제」 — 회신은 공제를 다루지 않는다).
 * 회차가 모두 같은 세율 구간이면 이 계산은 합산 과세표준 하나에 그 구간 세율을 쓴 값과 같다 — 호출부는 그때 이 함수를
 * 쓰지 않는다(`familyBusinessCrossEra`가 false). 2014년 이전(단일 10%) 종전분도 그 몫(한도 30억 − 공제 5억 ≤ 25억)이
 * 2015~ 문턱 30억을 넘지 못해 결과가 같다 — 결과가 갈리는 것은 2015~2022·2023 종전분이 그 구간 문턱을 넘었을 때다.
 * 종전 회차 한도: 입력 검사(증여세 ⑧·⑫ `giftPriorSpecialLimitIssue`, 상속세 ⑧·⑫ `checkSpecialTreatmentLimitRule` —
 * lib/calc/special-treatment-era-rule.ts)가 그 증여일 구간 한도로 막는다 — 2015~2022(100억)·2014 이전(30억)은 한도가 하나이고,
 * 2023~ 회차는 그 행의 「부모 가업 영위기간」 칸(PriorGift.familyBusinessYears — 비우면 10년 300억, 10년 미만은 특례 없음)으로
 * 300억·400억·600억 중 하나다(2026-12-21). 2027.7.1. 이후 회차는 연수 × 20억(50년 이상 1,000억)이고 빈칸은 막는다. 이 함수는 한도로 자르지 않는다.
 * 종전 특례분 기납부세액 공제와 상증법 §58② 한도는 이 계산 밖이다(gift-special-prior-credit.ts — 사용자 결정 2026-12-21).
 * 종전 몫이 그 구간 문턱을 넘어 20%를 썼으면 한도가 걸려, 공제가 종전 회차 몫 세액보다 작아질 수 있다.
 * 회차가 셋 이상인 경우·2023↔2024처럼 회신 사안(2021→2024) 밖 조합은 같은 방법을 넓혀 쓴 것이다(확인 필요).
 *
 * Pure function — DB 호출 없음.
 */

import { applyRate } from "./tax-utils";
import { familyBusinessEraAt } from "./special-treatment-eras";
import type { FamilyBusinessEra } from "./special-treatment-eras";
import type { GiftSpecialRatePortion } from "./types/inheritance-gift-gift-tax.types";

/** 합산 대상 종전 특례 회차 — 증여일·특례 증여가액 */
export interface FamilyBusinessPriorPortionInput {
  giftDate: string;
  giftAmount: number;
}

/** 회차 몫 하나의 세액 — 결과 echo(`specialStreamRatePortions`)와 같은 모양 */
export type FamilyBusinessRatePortion = GiftSpecialRatePortion;

/**
 * 회차 몫 세율 산식 문구 — 엔진 breakdown·결과 ⑦ 회차별 줄 공용. 쓰지 않은 세율 항(0원)은 적지 않는다
 * (앞 회차가 10% 문턱을 다 쓰면 「X × 20%」만).
 */
export function portionRatesText(x: GiftSpecialRatePortion, money: (n: number) => string): string {
  const pct = (r: number) => `${r * 100}%`;
  const parts: string[] = [];
  if (x.lowBase > 0 || x.highBase === 0) parts.push(`${money(x.lowBase)} × ${pct(x.lowRate)}`);
  if (x.highBase > 0) parts.push(`${money(x.highBase)} × ${pct(x.highRate as number)}`);
  return parts.join(" + ");
}

const rateKey = (era: FamilyBusinessEra): string => `${era.lowRate}|${era.highRateThreshold ?? ""}|${era.highRate ?? ""}`;

/** 종전 특례 회차 가운데 이번 증여일과 세율 구간(저율·문턱·고율)이 다른 회차가 있는가 */
export function familyBusinessCrossEra(
  priors: ReadonlyArray<FamilyBusinessPriorPortionInput>,
  giftDate: string,
): boolean {
  const current = rateKey(familyBusinessEraAt(giftDate));
  return priors.some((p) => rateKey(familyBusinessEraAt(p.giftDate)) !== current);
}

/**
 * 회차별 세율로 나눈 합산 산출세액 (파일 머리 주석). `taxBase`는 이번 증여일 구간 공제·재해손실공제·수수료를 뺀 합산 과세표준.
 * 종전 회차는 증여일 순(같은 날은 입력 순).
 */
export function familyBusinessCrossEraTax(
  priors: ReadonlyArray<FamilyBusinessPriorPortionInput>,
  giftDate: string,
  taxBase: number,
): { tax: number; portions: FamilyBusinessRatePortion[] } {
  const ordered = priors
    .map((p, i) => ({ p, i }))
    .sort((a, b) => a.p.giftDate.localeCompare(b.p.giftDate) || a.i - b.i)
    .map(({ p }) => p);

  const portions: FamilyBusinessRatePortion[] = [];
  let usedLow = 0;
  let prevCumulative = 0;
  let cumulativeValue = 0;

  const addPortion = (date: string, isCurrent: boolean, base: number) => {
    const era = familyBusinessEraAt(date);
    const threshold = era.highRate === undefined ? undefined : era.highRateThreshold;
    const lowRoom = threshold === undefined ? base : Math.max(0, threshold - usedLow);
    const lowBase = Math.min(base, lowRoom);
    const highBase = base - lowBase;
    const tax = applyRate(lowBase, era.lowRate) + (highBase > 0 ? applyRate(highBase, era.highRate as number) : 0);
    usedLow += lowBase;
    portions.push({ giftDate: date, isCurrent, taxBase: base, lowBase, highBase, threshold, lowRate: era.lowRate, highRate: era.highRate, tax });
  };

  for (const p of ordered) {
    cumulativeValue += Math.max(0, p.giftAmount);
    // 공제가 늘어난 구간(2023~ 10억)에서 누적이 줄면 그 회차 몫은 0 — 합산 과세표준을 넘는 몫도 두지 않는다
    const cumulative = Math.min(taxBase, Math.max(prevCumulative, cumulativeValue - familyBusinessEraAt(p.giftDate).deduction));
    addPortion(p.giftDate, false, cumulative - prevCumulative);
    prevCumulative = cumulative;
  }
  addPortion(giftDate, true, taxBase - prevCumulative);

  return { tax: portions.reduce((s, x) => s + x.tax, 0), portions };
}
