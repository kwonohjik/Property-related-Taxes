/**
 * 연부연납 가산금 (상증법 §72, 상증령 §69) — 신청일·허가일별 가산율 적용 방법, 회분 가산금, 안내 문구.
 * 일정표(회차·원금)는 `installment-schedule.ts`.
 */

import { addDays, addYears, differenceInCalendarDays } from "../utc-date";
import { lookupSurchargePeriod } from "../data/installment-surcharge-rates";
import { surchargeRateBoundariesWithin } from "../data/installment-surcharge-rates";

/**
 * 상증령 §69 「연부연납 신청일 현재」 문언 신설(영 제26960호, 2016.2.5.) — 부칙 제2조·제8조: 시행 이후 상속개시분부터.
 * 그 전 상속개시분은 문언 없는 종전 §69(조심2017서2859 합동회의 「신청 당시」 vs 법원 「기간별」 — 사용자 결정: 합동회의).
 */
const OLD_SURCHARGE_TEXT_END = Date.UTC(2016, 1, 5);

/** 상증령 §69 개정(영 제30391호, 2020.2.11.) — 신청일 현재 → 각 회분 납부일 현재 (부칙 제12조: 이후 신청분부터) */
const SURCHARGE_PAYMENT_DATE_RULE_START = Date.UTC(2020, 1, 11);

/** 상증령 §69② 신설(영 제33278호, 2023.2.28.) — 율 변경 전 기간은 변경 전 율 (부칙 제9조①: 이후 납부분부터) */
const SURCHARGE_SPLIT_RULE_START = Date.UTC(2023, 1, 28);

/**
 * 가산율 적용 방법에 관한 부칙 선택권 (신청 시기에 따라 일부만 의미가 있다).
 * - elect2020Amendment: 2020.2.11. 전 신청자가 2020.2.11. 이후 납부분부터 개정 §69(납부일 현재)를 적용
 *   (영 제30391호 부칙 제12조 단서)
 * - optOut2023Split: 2023.2.28. 전 허가받은 자가 §69②(율 변경 전 기간은 변경 전 율)를 적용하지 않음
 *   (영 제33278호 부칙 제9조②·③)
 */
export interface SurchargeElections {
  elect2020Amendment?: boolean;
  optOut2023Split?: boolean;
}

/**
 * 연부연납 신청일로 보는 날 — 신고기한. 허가는 신청 뒤에만 있으므로 허가일이 더 이르면 허가일이다
 * (실제 신청일은 그날이거나 그 전이다).
 */
export function installmentApplicationDate(filingDeadline: Date, permitDate?: Date): Date {
  return permitDate && permitDate.getTime() < filingDeadline.getTime() ? permitDate : filingDeadline;
}

/**
 * 부칙 선택권이 있는가 — 입력 칸의 토글과 계산이 같은 날짜로 가른다.
 * - elect2020Amendment: 「신청」이 2020.2.11. 전 (영 제30391호 부칙 제12조)
 * - optOut2023Split: 「허가를 받은」 날이 2023.2.28. 전 (영 제33278호 부칙 제9조②)
 */
export function surchargeElectionAvailability(
  filingDeadline: Date,
  permitDate?: Date,
): { elect2020Amendment: boolean; optOut2023Split: boolean } {
  return {
    elect2020Amendment:
      installmentApplicationDate(filingDeadline, permitDate).getTime() < SURCHARGE_PAYMENT_DATE_RULE_START,
    optOut2023Split: (permitDate ?? filingDeadline).getTime() < SURCHARGE_SPLIT_RULE_START,
  };
}

/**
 * 회차별 가산율 적용 방법 (상증령 §69 시기 구분). 신청일은 `installmentApplicationDate`.
 * - application_date: 연부연납 신청일 현재 율 고정 — 2020.2.11. 전 신청
 *   (2016.2.5. 시행 §69 「신청일 현재」, 그 전 상속분은 조심2017서2859 합동회의 「신청 당시 이자율」)
 * - payment_date: 각 회분 납부일 현재 율 한 가지 — 2020.2.11. 시행 §69
 * - split: 기간 중 율이 바뀌면 바뀌기 전 기간은 이전 율 — 2023.2.28. 시행 §69②
 */
type SurchargeMethod = "application_date" | "payment_date" | "split";

export function surchargeMethodFor(
  applicationDate: Date,
  permitDate: Date,
  dueDate: Date,
  elections: SurchargeElections,
): SurchargeMethod {
  const app = applicationDate.getTime();
  const due = dueDate.getTime();
  if (app < SURCHARGE_PAYMENT_DATE_RULE_START) {
    // 부칙 제12조: 종전 신청분은 종전 규정. 단서 선택 시 2020.2.11. 이후 납부분부터 개정규정.
    if (!elections.elect2020Amendment || due < SURCHARGE_PAYMENT_DATE_RULE_START) {
      return "application_date";
    }
  }
  if (due < SURCHARGE_SPLIT_RULE_START) return "payment_date";
  // 부칙 제9조②: 2023.2.28. 전 허가받은 자는 §69② 적용 안 함을 선택할 수 있다.
  if (permitDate.getTime() < SURCHARGE_SPLIT_RULE_START && elections.optOut2023Split) {
    return "payment_date";
  }
  return "split";
}

/**
 * §72 가산금 — base × (prevDue 다음날 ~ curDue 일수) × 율 / 365.
 * - application_date: 신청일 현재 고시율 한 가지
 * - payment_date: 납부일(curDue) 현재 고시율 한 가지 (납부일이 today 이후면 미래 입력율)
 * - split: 가산율 변경일·today 경계로 나눠 안분. 변경일 당일부터 새 율(§69② 「변경 전의 기간」).
 *   과거 구간은 고시 연혁율, today 이후 구간은 미래 입력율.
 * - 직전 납부기한부터 만 1년 단위: 꽉 찬 1년은 그 해 실제 일수로, 남는 1년 미만 일수는 365로 나눈다
 *   (만 1년 = 연이율 그대로 — 윤년도 같다. 교재 9.(1) 사례 방식, 사용자 결정 2026-12-07)
 * - 10원 미만 끝수 버림 (국고금 관리법 §47①)
 */
export function calcSurcharge(
  base: number,
  prevDue: Date,
  curDue: Date,
  today: Date,
  futureRate: number,
  method: SurchargeMethod,
  applicationDate: Date,
): number {
  if (base <= 0 || differenceInCalendarDays(curDue, prevDue) <= 0) return 0;

  // 율 구간 (a, b] = a 다음날 ~ b, 각 구간의 율. perDay = 일 단위 고시 율(2011.4.11. 전).
  const rateSegments: { a: Date; b: Date; rate: number; perDay?: boolean }[] = [];
  const historical = (d: Date) => {
    const p = lookupSurchargePeriod(d);
    return { rate: p.rate, perDay: p.perDay === true };
  };
  if (method === "application_date") {
    rateSegments.push({ a: prevDue, b: curDue, ...historical(applicationDate) });
  } else if (method === "payment_date") {
    rateSegments.push({
      a: prevDue,
      b: curDue,
      ...(curDue.getTime() > today.getTime() ? { rate: futureRate } : historical(curDue)),
    });
  } else {
    // 변경일 f의 전날까지가 변경 전 기간 → 경계점 = f − 1일
    const points: Date[] = [
      prevDue,
      ...surchargeRateBoundariesWithin(prevDue, curDue).map((f) => addDays(f, -1)),
      curDue,
    ];
    if (today.getTime() > prevDue.getTime() && today.getTime() < curDue.getTime()) {
      points.push(today);
    }
    points.sort((x, y) => x.getTime() - y.getTime());
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      if (differenceInCalendarDays(points[i + 1], a) <= 0) continue;
      // 구간 첫날(a 다음날) 기준 율: today 이후면 미래 입력율, 아니면 고시 연혁율
      rateSegments.push({
        a,
        b: points[i + 1],
        ...(a.getTime() >= today.getTime() ? { rate: futureRate } : historical(addDays(a, 1))),
      });
    }
  }

  // 만 1년 단위(역(曆), 민법 §160) 구간: 직전 납부기한부터 1년씩. 꽉 찬 1년은 그 해 실제 일수(365·366)로,
  // 남는 1년 미만은 365로 나눈다 → 만 1년 = 연이율 그대로(윤년 포함). 교재 9.(1) 사례 4회 3,600,000 일치.
  const yearChunks: { from: Date; to: Date; denom: number }[] = [];
  for (let start = prevDue; start.getTime() < curDue.getTime(); ) {
    const next = addYears(start, 1);
    if (next.getTime() <= curDue.getTime()) {
      yearChunks.push({ from: start, to: next, denom: differenceInCalendarDays(next, start) });
      start = next;
    } else {
      yearChunks.push({ from: start, to: curDue, denom: 365 });
      break;
    }
  }

  // 정수 연산(BigInt): Σ base × 일수 × (율×1e6) × (LCM/분모) → 마지막에 LCM×1e6로 1회 절사.
  // 분모 365·366의 최소공배수로 모아 부동소수 오차 회피([[feedback_safemul_decimal_apportion_precision]]).
  const SCALE = 1_000_000n; // 율 정밀도 (0.018 → 18000)
  const LCM = 365n * 366n; // 365 = 5·73, 366 = 2·3·61 → 서로소
  const maxTime = (x: Date, y: Date) => (x.getTime() >= y.getTime() ? x : y);
  const minTime = (x: Date, y: Date) => (x.getTime() <= y.getTime() ? x : y);
  let accNumerator = 0n;
  for (const seg of rateSegments) {
    const ratePerScale = BigInt(Math.round(seg.rate * Number(SCALE)));
    for (const chunk of yearChunks) {
      const days = differenceInCalendarDays(minTime(seg.b, chunk.to), maxTime(seg.a, chunk.from));
      if (days <= 0) continue;
      // 일 단위 고시 율(rate = 일 율 × 365)은 윤년 꽉 찬 1년도 366일치 — 분모를 365로 고정
      const denom = seg.perDay ? 365n : BigInt(chunk.denom);
      accNumerator += BigInt(base) * BigInt(days) * ratePerScale * (LCM / denom);
    }
  }
  // 국고금 관리법 §47①: 국고금 수입에서 10원 미만 끝수는 계산하지 않는다(회분별 가산금).
  return Number((accNumerator / (LCM * SCALE) / 10n) * 10n);
}

/** 가산율 적용 방법 안내 문구 (신청 시기·부칙 선택에 따라) */
export function surchargeMethodNotes(
  applicationDate: Date,
  permitDate: Date,
  eventDate: Date,
  elections: SurchargeElections,
  isGift: boolean,
  /** 허가일이 신고기한보다 빨라 신청일을 허가일로 당겼는가 */
  permittedBeforeDeadline: boolean,
): string[] {
  const app = applicationDate.getTime();
  const notes: string[] = [];
  if (app >= SURCHARGE_SPLIT_RULE_START) {
    notes.push(
      "가산금은 각 회분 납부일 현재 가산율을 적용하되, 기간 중 가산율이 바뀌면 바뀌기 전 기간은 바뀌기 전 율로 계산했습니다(상증령 §69②).",
    );
    return notes;
  }
  notes.push(
    permittedBeforeDeadline
      ? "허가일이 신고기한보다 빨라, 허가일에 연부연납을 신청한 것으로 보고 가산율 적용 방법을 정했습니다."
      : "연부연납 신청일을 신고기한으로 보고 가산율 적용 방법을 정했습니다.",
  );
  if (app < SURCHARGE_PAYMENT_DATE_RULE_START && !elections.elect2020Amendment) {
    notes.push(
      eventDate.getTime() < OLD_SURCHARGE_TEXT_END
        ? `2016. 2. 5. 전 ${isGift ? "증여" : "상속개시"} — 당시 상증령 §69에는 「신청일 현재」 문언이 없어, 조세심판원 합동회의(조심2017서2859)에 따라 모든 회차에 연부연납 신청일 현재 가산율을 적용했습니다. 법원은 같은 쟁점에서 기간 중 개정된 가산율을 기간별로 적용해야 한다고 판결했습니다(서울중앙지법 2018가단5121908 등, 국가 상고 대법원 2020다288184·2020다297805 심리불속행 기각) — 관할 세무서·세무사 확인이 필요합니다.`
        : "2020. 2. 11. 전 신청 — 모든 회차에 연부연납 신청일 현재 가산율을 적용했습니다(2016. 2. 5. 시행 상증령 §69).",
    );
    // §69②는 「제1항에도 불구하고」 ①의 납부일 현재 가산율이 기간 중 바뀔 때 나누는 규정이다. 개정을 선택하지 않은
    // 2020.2.11. 전 신청분은 ①이 아니라 종전 §69(신청일 현재 한 가지 율)를 따르므로 ②가 나눌 율이 없다.
    // 2023 부칙 제9조①(「이 영 시행 이후 가산금을 납부하는 경우부터」)은 시기만 정한다.
    notes.push(
      "2023. 2. 28. 이후 납부분도 신청일 현재 가산율 하나로 계산했습니다 — 상증령 §69②는 제1항의 「각 회분 납부일 현재」 가산율이 기간 중 바뀔 때 나누는 규정인데, 2020. 2. 11. 개정을 선택하지 않은 신청분에는 그 제1항이 적용되지 않습니다(영 제30391호 부칙 제12조).",
    );
    return notes;
  }
  if (app < SURCHARGE_PAYMENT_DATE_RULE_START) {
    notes.push(
      "2020. 2. 11. 개정규정 적용을 선택 — 그날 이후 납부분부터 각 회분 납부일 현재 가산율을 적용했습니다(상증령 부칙 제30391호 제12조 단서).",
    );
  } else {
    notes.push("2023. 2. 28. 전 납부분은 각 회분 납부일 현재 가산율을 적용했습니다(2020. 2. 11. 시행 상증령 §69).");
  }
  notes.push(
    elections.optOut2023Split && permitDate.getTime() < SURCHARGE_SPLIT_RULE_START
      ? "상증령 §69② 적용 안 함을 선택 — 2023. 2. 28. 이후 납부분도 납부일 현재 가산율 한 가지로 계산했습니다(상증령 부칙 제33278호 제9조②)."
      : "2023. 2. 28. 이후 납부분은 기간 중 가산율이 바뀌면 바뀌기 전 기간에 바뀌기 전 율을 적용했습니다(상증령 §69②, 부칙 제33278호 제9조①).",
  );
  return notes;
}
