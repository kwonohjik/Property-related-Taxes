/**
 * 통장·위탁자계좌 순인출액 — 상증령 §11①2호 (추정상속재산 §15 「현금·예금·유가증권」의 소명대상 계산)
 *
 *   소명대상 = 기간 중 출금 합계 − (기간 중 입금 합계 − 별도 조성된 금전의 입금액)
 *
 * - 피상속인의 각 계좌를 합산하고 「인출 후 입금된 금액」을 뺀다. 별도 조성으로 확인되는 금액은 빼지 않으며
 *   그 입증책임은 과세관청에 있다(대법원 2001두5255 · 재산세과-690 갑설).
 * - 그래서 기본값은 「그 전에 출금한 돈(아직 재입금으로 쓰지 않은 잔여)까지 = 재입금, 넘는 부분 = 별도 조성」이다.
 *   교재 사례(120·200·250)와 재산세과-603(위탁자계좌 — 매수=인출·매도=예입, 6억 − 2억 = 4억)이 같은 방식이다.
 *   재입금의 근거로는 2년 이내 출금만 쓴다 — 그 전 출금은 소명대상 합계에 없고, 올린 파일이 얼마나 오래된 거래까지
 *   담았는지에 따라 답이 달라지면 안 된다.
 * - 적요로 이자·급여·연금·배당임이 드러나는 입금은 인출한 돈이 아니므로 기본값을 별도 조성으로 한다.
 *   그 밖에 입금시기·입금자·입금경위로 달리 확인되면(재산세과-690) 사용자가 건별 재입금액을 고친다.
 *
 * Pure Engine — 임계(1년 2억·2년 5억)와 기준금액 차감은 `presumed-inheritance.ts`가 맡는다.
 */
import { subDays, subYears, parseISO } from "./utc-date";
import type { PassbookBreakdown, PassbookPeriodTotals } from "./types/inheritance-gift-estate.types";

export interface PassbookTransaction {
  id: string;
  /** 화면에 보이는 통장 이름 — 파일 이름이라 서로 다른 통장이 같을 수 있다 */
  account: string;
  /** 통장을 가르는 값 */
  accountId: string;
  /** YYYY-MM-DD */
  date: string;
  /** HH:mm:ss — 있으면 같은 날의 앞뒤를 가른다 */
  time?: string;
  deposit: number;
  withdrawal: number;
  balance?: number;
  memo?: string;
}

export interface PassbookPeriod {
  /** 2년 이내 첫날 (상속개시일 2년 전 같은 날) */
  from2Y: string;
  /** 1년 이내 첫날 */
  from1Y: string;
  /** 마지막 날 = 상속개시일 전날 */
  to: string;
}

export interface PassbookDepositRow {
  id: string;
  account: string;
  date: string;
  memo?: string;
  deposit: number;
  /** 자동 판정 재입금액 = min(입금액, 그 전 출금 잔여) */
  autoRedeposit: number;
  /** 적용한 재입금액 (사용자가 고쳤으면 그 값) */
  redeposit: number;
  /** 별도 조성된 금전의 입금액 = 입금액 − 재입금액 */
  separate: number;
  /** 적요로 별도 조성이라 본 이유 (이자·급여·연금·배당) */
  separateReason?: string;
  /** 재입금의 근거로 쓴 출금 */
  sources: { account: string; date: string; amount: number }[];
}

export interface PassbookResult {
  period: PassbookPeriod;
  /** 2년 이내 입금 내역 (날짜순) */
  deposits: PassbookDepositRow[];
  breakdown: PassbookBreakdown;
  /** `PresumedInheritanceItem`에 넣을 금액 */
  amountWithin1Y: number;
  amountWithin2Y: number;
  /** 상속개시일 당일 이후 거래 — 계산에 넣지 않았다 */
  onOrAfterDeath: { count: number; withdrawal: number };
}

/** 입금 경위가 적요만으로 드러나는 것 — 사람 이름(「이자영」)과 겹치지 않게 「이자」는 낱말로만 본다 */
const SEPARATE_MEMO = /(?:예금|결산|적금|통장)이자|(?<![가-힣])이자(?:입금|지급|소득)?(?![가-힣])|급여|상여금|(?:국민|기초|노령|퇴직|공무원|사학|군인|주택|개인)연금|배당금/;

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** 상속개시일 전 1년·2년 — 상속개시일은 넣지 않고(초일불산입) 거꾸로 센다. 없는 날은 그 달 말일 */
export function passbookPeriod(deathDate: string): PassbookPeriod {
  const death = parseISO(deathDate);
  return { from2Y: iso(subYears(death, 2)), from1Y: iso(subYears(death, 1)), to: iso(subDays(death, 1)) };
}

interface DayEntry {
  tx: PassbookTransaction;
  /** 전체 목록에서의 순서 — 같은 통장 안에서는 거래 순서 */
  order: number;
}

interface OpenWithdrawal extends DayEntry {
  remaining: number;
}

/**
 * 같은 날 거래 중 이 입금보다 «뒤»일 수밖에 없는 거래 — 같은 통장의 다음 거래, 그리고 그 출금을 이미 재입금으로 받은 입금을
 * 따라간다. 시각이 없는 이체는 어느 쪽이 먼저인지 몰라, 이것을 빼지 않으면 A↔B 이체가 서로의 근거가 되어 출금이 모두 사라진다.
 */
function laterSameDay(start: number, day: readonly DayEntry[], received: ReadonlyMap<number, readonly number[]>): Set<number> {
  const byOrder = new Map(day.map((e) => [e.order, e]));
  const seen = new Set<number>();
  const queue = [start];
  while (queue.length > 0) {
    const order = queue.pop()!;
    const { tx } = byOrder.get(order)!;
    const next = [...day.filter((e) => e.tx.accountId === tx.accountId && e.order > order).map((e) => e.order), ...(received.get(order) ?? [])];
    for (const o of next) {
      if (!seen.has(o)) {
        seen.add(o);
        queue.push(o);
      }
    }
  }
  return seen;
}

export function computePassbookWithdrawal(
  transactions: readonly PassbookTransaction[],
  deathDate: string,
  /** 사용자가 고친 재입금액 (거래 id → 원) */
  redepositOverrides: Readonly<Record<string, number>> = {},
): PassbookResult {
  const period = passbookPeriod(deathDate);
  const inPeriod = transactions.map((tx, order) => ({ tx, order })).filter(({ tx }) => tx.date >= period.from2Y && tx.date <= period.to);
  const after = transactions.filter((tx) => tx.date > period.to);

  const byDay = new Map<string, typeof inPeriod>();
  for (const e of inPeriod) byDay.set(e.tx.date, [...(byDay.get(e.tx.date) ?? []), e]);

  const open: OpenWithdrawal[] = []; // 지난 날의 출금 중 재입금으로 쓰지 않은 잔여 (뒤쪽이 최근)
  const deposits: PassbookDepositRow[] = [];
  for (const day of [...byDay.keys()].sort()) {
    const entries = byDay.get(day)!;
    const today: OpenWithdrawal[] = entries
      .filter(({ tx }) => tx.withdrawal > 0)
      .map(({ tx, order }) => ({ tx, order, remaining: tx.withdrawal }));
    const received = new Map<number, number[]>(); // 오늘 출금 → 그 돈을 재입금으로 받은 오늘 입금
    for (const { tx, order } of entries) {
      if (tx.deposit <= 0) continue;
      const later = laterSameDay(order, entries, received);
      const precedes = (w: OpenWithdrawal) =>
        w.order !== order && !later.has(w.order) && !(w.tx.time && tx.time && w.tx.accountId !== tx.accountId && w.tx.time > tx.time);
      const usable = [...open.filter((w) => w.remaining > 0), ...today.filter(precedes)];
      const available = usable.reduce((s, w) => s + w.remaining, 0);
      const separateReason = tx.memo?.match(SEPARATE_MEMO)?.[0];
      const autoRedeposit = separateReason ? 0 : Math.min(tx.deposit, available);
      const override = redepositOverrides[tx.id];
      const redeposit = override === undefined ? autoRedeposit : Math.min(Math.max(0, override), tx.deposit);
      const sources: PassbookDepositRow["sources"] = [];
      let left = redeposit;
      for (let i = usable.length - 1; i >= 0 && left > 0; i--) {
        const used = Math.min(left, usable[i].remaining);
        if (used === 0) continue;
        usable[i].remaining -= used;
        left -= used;
        if (usable[i].tx.date === day) received.set(usable[i].order, [...(received.get(usable[i].order) ?? []), order]);
        sources.push({ account: usable[i].tx.account, date: usable[i].tx.date, amount: used });
      }
      deposits.push({
        id: tx.id,
        account: tx.account,
        date: tx.date,
        memo: tx.memo,
        deposit: tx.deposit,
        autoRedeposit,
        redeposit,
        separate: tx.deposit - redeposit,
        separateReason,
        sources,
      });
    }
    open.push(...today);
  }

  const totals = (from: string): PassbookPeriodTotals => {
    const withdrawal = inPeriod.reduce((s, { tx }) => s + (tx.date >= from ? tx.withdrawal : 0), 0);
    const rows = deposits.filter((d) => d.date >= from);
    const deposit = rows.reduce((s, d) => s + d.deposit, 0);
    const separateDeposit = rows.reduce((s, d) => s + d.separate, 0);
    return { withdrawal, deposit, separateDeposit, netWithdrawal: Math.max(0, withdrawal - (deposit - separateDeposit)) };
  };
  const within1Y = totals(period.from1Y);
  const within2Y = totals(period.from2Y);
  return {
    period,
    deposits,
    breakdown: { deathDate, within1Y, within2Y },
    amountWithin1Y: within1Y.netWithdrawal,
    amountWithin2Y: Math.max(0, within2Y.netWithdrawal - within1Y.netWithdrawal),
    onOrAfterDeath: { count: after.length, withdrawal: after.reduce((s, t) => s + t.withdrawal, 0) },
  };
}
