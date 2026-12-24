import { describe, it, expect } from "vitest";
import { computePassbookWithdrawal, passbookPeriod, type PassbookTransaction } from "@/lib/tax-engine/passbook-withdrawal";
import { evaluatePresumedItem, passbookEchoIssue } from "@/lib/tax-engine/presumed-inheritance";
import { presumedInheritanceItemSchema } from "@/lib/validators/property-valuation-input";
import type { PresumedInheritanceItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import { detectColumns } from "@/lib/bank-statement/detect-columns";
import { buildTransactions } from "@/lib/bank-statement/build-transactions";
import { TEXTBOOK_DEATH_DATE, TEXTBOOK_ROWS } from "../../lib/bank-statement/textbook-table.fixture";

const M = 1_000_000;
let n = 0;
/** [날짜, 입금, 출금, 계좌?, 시각?] (백만원) */
const tx = (date: string, deposit: number, withdrawal: number, account = "A", time?: string): PassbookTransaction => ({
  id: `t${++n}`, account, accountId: account, date, time, deposit: deposit * M, withdrawal: withdrawal * M,
});
const textbook = () => buildTransactions({ key: "t", source: "교재", rows: TEXTBOOK_ROWS }, detectColumns(TEXTBOOK_ROWS)!).transactions;
const presumed = (r: ReturnType<typeof computePassbookWithdrawal>, deathDate: string) =>
  evaluatePresumedItem({ id: "p", category: "deposit", amountWithin1Y: r.amountWithin1Y, amountWithin2Y: r.amountWithin2Y, verifiedUseAmount: 0, passbook: r.breakdown }, deathDate);

describe("통장 순인출액 (상증령 §11①2호)", () => {
  it("[PW-1] 교재 사례 3 — 출금 3,240 · 입금 2,370 · 별도 조성 570(120·200·250) · 소명대상 1,440 · 산입 1,240", () => {
    const r = computePassbookWithdrawal(textbook(), TEXTBOOK_DEATH_DATE);
    expect(r.breakdown.within1Y).toEqual({ withdrawal: 3240 * M, deposit: 2370 * M, separateDeposit: 570 * M, netWithdrawal: 1440 * M });
    expect(r.deposits.map((d) => [d.date, d.separate / M])).toEqual([["2022-04-15", 120], ["2022-05-14", 200], ["2022-10-10", 250]]);
    expect(r.deposits[1].sources).toEqual([{ account: "A 통장", date: "2022-04-30", amount: 700 * M }]);
    expect([r.amountWithin1Y, r.amountWithin2Y]).toEqual([1440 * M, 0]);
    const p = presumed(r, TEXTBOOK_DEATH_DATE);
    expect([p.baseDeduction, p.addedAmount]).toEqual([200 * M, 1240 * M]);
  });

  it("[PW-2] 재산세과-603(2010.8.18.) 위탁자계좌 — 인출 6억 − 2억(3억+3.5억−3억−1.5억) = 4억", () => {
    const r = computePassbookWithdrawal(
      [tx("2010-01-01", 300, 0), tx("2010-01-10", 0, 200), tx("2010-04-20", 350, 0), tx("2010-04-26", 0, 400)],
      "2010-05-25",
    );
    expect(r.deposits.map((d) => d.separate / M)).toEqual([300, 150]);
    expect(r.amountWithin1Y).toBe(400 * M);
  });

  it("[PW-3] 기간 — 상속개시일은 빼고 거꾸로 1년·2년, 없는 날은 말일", () => {
    expect(passbookPeriod("2023-04-01")).toEqual({ from2Y: "2021-04-01", from1Y: "2022-04-01", to: "2023-03-31" });
    expect(passbookPeriod("2024-02-29")).toEqual({ from2Y: "2022-02-28", from1Y: "2023-02-28", to: "2024-02-28" });
    const r = computePassbookWithdrawal(
      [tx("2021-03-31", 0, 1), tx("2021-04-01", 0, 2), tx("2022-03-31", 0, 4), tx("2022-04-01", 0, 8), tx("2023-03-31", 0, 16), tx("2023-04-01", 0, 32)],
      "2023-04-01",
    );
    expect([r.amountWithin1Y / M, r.amountWithin2Y / M]).toEqual([24, 6]);
    expect(r.onOrAfterDeath).toEqual({ count: 1, withdrawal: 32 * M });
  });

  it("[PW-4] 1년 안의 입금이 1년 전 출금의 재입금 — 1년분에서도 빼고, 1년+2년 합은 2년 순인출과 같다", () => {
    const r = computePassbookWithdrawal([tx("2021-10-01", 0, 300), tx("2022-05-01", 300, 0), tx("2022-08-01", 0, 300)], "2023-04-01");
    expect(r.breakdown.within1Y.netWithdrawal).toBe(0);
    expect(r.breakdown.within2Y.netWithdrawal).toBe(300 * M);
    expect([r.amountWithin1Y, r.amountWithin2Y]).toEqual([0, 300 * M]);
  });

  it("[PW-5] 사용자가 별도 조성으로 고치면 그 출금 잔여는 뒤의 입금이 쓴다", () => {
    const list = [tx("2022-05-01", 0, 100), tx("2022-05-10", 60, 0), tx("2022-06-01", 80, 0)];
    expect(computePassbookWithdrawal(list, "2023-04-01").deposits.map((d) => d.redeposit / M)).toEqual([60, 40]);
    const r = computePassbookWithdrawal(list, "2023-04-01", { [list[1].id]: 0 });
    expect(r.deposits.map((d) => [d.autoRedeposit / M, d.redeposit / M])).toEqual([[60, 0], [80, 80]]);
    expect(r.amountWithin1Y).toBe(20 * M);
  });

  it("[PW-6] 같은 날 — 다른 계좌 이체는 재입금, 같은 계좌는 거래 순서, 시각이 있으면 시각", () => {
    const auto = (list: PassbookTransaction[]) => computePassbookWithdrawal(list, "2023-04-01").deposits[0].redeposit / M;
    expect(auto([tx("2022-05-01", 50, 0, "B"), tx("2022-05-01", 0, 50, "A")])).toBe(50);
    expect(auto([tx("2022-05-01", 50, 0, "A"), tx("2022-05-01", 0, 50, "A")])).toBe(0);
    expect(auto([tx("2022-05-01", 50, 0, "B", "09:00:00"), tx("2022-05-01", 0, 50, "A", "10:00:00")])).toBe(0);
  });

  it("[PW-7] 적요로 드러나는 이자·급여·연금·배당은 별도 조성, 사람 이름 「이자영」은 아니다", () => {
    const redeposit = (memo: string) =>
      computePassbookWithdrawal([tx("2022-05-01", 0, 500), { ...tx("2022-06-01", 10, 0), memo }], "2023-04-01").deposits[0].redeposit / M;
    expect(["예금이자", "이자", "이자 입금", "6월급여", "국민연금", "배당금"].map(redeposit)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(["이자영", "홍길동", "연금술사", ""].map(redeposit)).toEqual([10, 10, 10, 10]);
    // 5억 출금 뒤 이자 1천만원 — 재입금으로 보면 4.9억이 되어 2년 5억 임계가 조용히 꺼진다
    const r = computePassbookWithdrawal([tx("2021-08-01", 0, 500), { ...tx("2021-12-31", 10, 0), memo: "결산이자" }], "2023-04-01");
    expect(presumed(r, "2023-04-01").thresholdTriggered).toBe(true);
  });

  it("[PW-8] 2년보다 앞선 출금은 재입금 근거로 쓰지 않는다 — 오래된 거래를 함께 올려도 답이 같다", () => {
    const within = [tx("2022-06-01", 400, 0), tx("2022-08-01", 0, 300)];
    const a = computePassbookWithdrawal(within, "2023-04-01");
    const b = computePassbookWithdrawal([tx("2021-02-01", 0, 400), ...within], "2023-04-01");
    expect(a.amountWithin1Y).toBe(300 * M);
    expect(b.breakdown).toEqual(a.breakdown);
  });

  it("[PW-9] 산출 근거와 입력이 어긋나면 막는다 — 상속개시일 변경·금액 불일치·다른 종류", () => {
    const { breakdown, amountWithin1Y, amountWithin2Y } = computePassbookWithdrawal(textbook(), TEXTBOOK_DEATH_DATE);
    const item: PresumedInheritanceItem = { id: "p", category: "deposit", amountWithin1Y, amountWithin2Y, verifiedUseAmount: 0, passbook: breakdown };
    expect(passbookEchoIssue(TEXTBOOK_DEATH_DATE, [item])).toBeNull();
    expect(passbookEchoIssue(TEXTBOOK_DEATH_DATE, [{ ...item, amountWithin1Y: amountWithin1Y + 50 * M }])).toBeNull(); // 유가증권 처분액을 더함
    expect(passbookEchoIssue("2023-05-01", [item])).toContain("다시 불러오거나");
    expect(passbookEchoIssue(TEXTBOOK_DEATH_DATE, [{ ...item, amountWithin1Y: 1 }])).not.toBeNull();
    expect(passbookEchoIssue(TEXTBOOK_DEATH_DATE, [{ ...item, category: "financial_debt" }])).not.toBeNull();
    // ⑫ 스키마가 산출 근거를 지우지 않는다 — 지우면 서버의 같은 검사가 조용히 통과한다
    expect(presumedInheritanceItemSchema.parse(item).passbook).toEqual(breakdown);
  });
});
