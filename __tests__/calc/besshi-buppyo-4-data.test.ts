/**
 * 별지 제9호서식 부표 4 변환 함수 — 계획서 docs/00-pm/inheritance-besshi-9-buppyo-4.plan.md §5
 * 금액 단위: 테스트 입력·기대값은 백만원(M)으로 적는다.
 */
import { describe, it, expect } from "vitest";
import { buildBuppyo4Data } from "@/lib/calc/besshi-buppyo-4-data";
import type { Buppyo4Data } from "@/lib/calc/besshi-buppyo-4-data";
import { evaluatePresumedInheritance } from "@/lib/tax-engine/presumed-inheritance";
import type { PresumedInheritanceItem, PresumedLender } from "@/lib/tax-engine/types/inheritance-gift.types";

const M = 1_000_000;
const DEATH = "2023-10-15";

const row = (name: string, receivedDate: string, amount: number, verified = 0) => ({
  id: name,
  name,
  receivedDate,
  amount: amount * M,
  verifiedUseAmount: verified * M,
});
const item = (over: Partial<PresumedInheritanceItem>): PresumedInheritanceItem => ({
  id: over.category ?? "real_estate",
  category: "real_estate",
  amountWithin1Y: 0,
  amountWithin2Y: 0,
  verifiedUseAmount: 0,
  ...over,
});
const build = (items: PresumedInheritanceItem[], death = DEATH) =>
  buildBuppyo4Data({ presumedInheritanceDetail: evaluatePresumedInheritance(items, death) });
const must = (d: Buppyo4Data | null): Buppyo4Data => {
  if (!d) throw new Error("부표 4가 만들어지지 않았다");
  return d;
};

/** (갑) 한 줄을 백만원 단위 배열로 — [②, ③, ④, ⑤, ⑥, ⑦, ⑧] */
const m = (v: number | null) => (v === null ? null : v / M);
const line = (d: Buppyo4Data, code: "01" | "02" | "03") => {
  const s = d.assets.find((a) => a.code === code)!;
  return [m(s.amount), s.threshold, m(s.verified), m(s.unverified), m(s.deduction), s.presumed, m(s.added)];
};
/** (갑) 나. 부담채무Ⅰ·Ⅱ — [⑪, ⑫, ⑬, ⑭, ⑮, ⑯, ⑰] */
const debtLine = (d: Buppyo4Data, no: 1 | 2) => {
  const s = no === 1 ? d.debtInstitution : d.debtOther;
  return [m(s.amount), s.threshold, m(s.verified), m(s.unverified), m(s.deduction), s.presumed, m(s.added)];
};
const debtRow = (lender: PresumedLender | undefined, name: string, date: string, amount: number, verified = 0) => ({
  ...row(name, date, amount, verified),
  ...(lender ? { lender } : {}),
});
const debts = (rows: PresumedInheritanceItem["rows"], over: Partial<PresumedInheritanceItem> = {}) =>
  item({ category: "financial_debt", rows, ...over });
const BLANK = [null, null, null, null, null, null, null];
/** (을) 줄 — [이름, 날짜, 금액, 확인, 미소명] */
const detail = (rows: Buppyo4Data["assetRows"]) =>
  rows.map((r) => [r.name, r.date, m(r.amount), m(r.verified), m(r.unverified)]);

/** 작성방법 1 — (갑) ②④⑤ = (을) 종류별 합계 */
function expectSumsMatch(d: Buppyo4Data) {
  for (const s of d.assets) {
    const rows = d.assetRows.filter((r) => r.code === s.code);
    const sum = (k: "amount" | "verified" | "unverified") => rows.reduce((t, r) => t + (r[k] ?? 0), 0);
    expect(sum("amount")).toBe(s.amount ?? 0);
    if (!s.threshold) continue;
    expect(sum("verified")).toBe(s.verified);
    expect(sum("unverified")).toBe(s.unverified);
  }
}

describe("부표 4 (갑)·(을) — 처분재산", () => {
  it("B1 국세청 작성사례 02 — 5억 처분·2억 소명 → 추정 2억, 나머지 종류는 빈칸", () => {
    const d = must(build([item({ rows: [row("오피스텔", "2023-02-15", 500, 200)] })]));
    expect(line(d, "02")).toEqual([500, true, 200, 300, 100, true, 200]);
    expect(line(d, "01")).toEqual(BLANK);
    expect(line(d, "03")).toEqual(BLANK);
    expect(m(d.assetTotal)).toBe(200);
    expect(d.debtTotal).toBeNull();
    expect(m(d.total)).toBe(200);
    expect(detail(d.assetRows)).toEqual([["오피스텔", "2023-02-15", 500, 200, 300]]);
    expect(d.notes).toEqual([]);
    expectSumsMatch(d);
  });

  it("B2 교재 사례 4 — 476백만, 2년 밖 계약금·중도금은 (을)에 없고 주석에 있다", () => {
    const d = must(
      build([
        item({
          rows: [
            row("갑토지", "2022-12-10", 180),
            row("APT", "2022-04-10", 430, 300),
            row("단독주택", "2022-01-05", 200),
            row("상가 계약금", "2020-08-10", 40),
            row("상가 중도금", "2021-08-10", 200),
            row("상가 잔금", "2022-08-10", 160),
          ],
        }),
      ]),
    );
    expect(line(d, "02")).toEqual([970, true, 300, 670, 194, true, 476]);
    expect(m(d.total)).toBe(476);
    expect(d.assetRows.map((r) => r.name)).toEqual(["갑토지", "APT", "단독주택", "상가 잔금"]);
    expect(d.notes.join("\n")).toContain("2건 240,000,000원");
    expectSumsMatch(d);
  });

  it("B3 1년 2억만 이상(명세) — (을)은 1년 이내 줄만", () => {
    const d = must(build([item({ rows: [row("a", "2023-05-01", 300), row("b", "2022-01-01", 100, 100)] })]));
    expect(line(d, "02")).toEqual([300, true, 0, 300, 60, true, 240]);
    expect(detail(d.assetRows)).toEqual([["a", "2023-05-01", 300, 0, 300]]);
    expect(d.notes.join("\n")).toContain("1년 초과~2년 이내 금액 100,000,000원은 소명대상이 아닙니다");
    expectSumsMatch(d);
  });

  it("B4 1년 2억만 이상(합계 칸) — 합계 한 줄, 날짜 빈칸", () => {
    const d = must(
      build([
        item({ amountWithin1Y: 300 * M, amountWithin2Y: 100 * M, verifiedUseAmount: 100 * M, verifiedUseAmountWithin1Y: 40 * M }),
      ]),
    );
    expect(detail(d.assetRows)).toEqual([["기간별 합계로 입력한 금액", "", 300, 40, 260]]);
    expect(m(d.total)).toBe(200);
    expectSumsMatch(d);
  });

  it("B5 합계 칸 + 명세 + 2년 밖", () => {
    const d = must(
      build([
        item({
          amountWithin1Y: 100 * M,
          amountWithin2Y: 200 * M,
          verifiedUseAmount: 50 * M,
          rows: [row("a", "2023-05-01", 150, 20), row("b", "2022-01-01", 100, 100), row("c", "2020-01-01", 900, 900)],
        }),
      ]),
    );
    expect(line(d, "02")).toEqual([550, true, 170, 380, 110, true, 270]);
    expect(detail(d.assetRows)).toEqual([
      ["a", "2023-05-01", 150, 20, 130],
      ["b", "2022-01-01", 100, 100, 0],
      ["기간별 합계로 입력한 금액", "", 300, 50, 250],
    ]);
    expectSumsMatch(d);
  });

  it("B6 기준 미달 — (갑) ③ 부·④~⑧ 빈칸, (을)은 소명·미소명금액을 적음, 다. 0", () => {
    const d = must(build([item({ rows: [row("a", "2023-05-01", 190, 50)] })]));
    expect(line(d, "02")).toEqual([190, false, null, null, null, null, null]);
    expect(detail(d.assetRows)).toEqual([["a", "2023-05-01", 190, 50, 140]]);
    expect(d.assetTotal).toBe(0);
    expect(d.total).toBe(0);
    expectSumsMatch(d);
  });

  it("B7 미소명 = 차감가액 — ⑦ 부(⑤ > ⑥ 불성립), ⑧ 0", () => {
    const d = must(build([item({ rows: [row("a", "2023-05-01", 300, 240)] })]));
    expect(line(d, "02")).toEqual([300, true, 240, 60, 60, false, 0]);
  });

  it("B8 2002.12.31. 이전 상속개시 — ⑥ 빈칸, ⑧ 미소명 전액, 이유는 주석", () => {
    const d = must(build([item({ rows: [row("a", "2002-05-01", 300, 240)] })], "2002-10-15"));
    expect(line(d, "02")).toEqual([300, true, 240, 60, null, true, 60]);
    expect(d.notes.join("\n")).toContain("2002.12.31. 이전");
  });

  it("종류별 코드 — 예금 01·부동산 02·기타 03, 예금 합계 칸은 「예금 인출액 등 합계」", () => {
    const d = must(
      build([
        item({ category: "other_asset", rows: [row("골프회원권", "2023-05-01", 250)] }),
        item({ category: "real_estate", rows: [row("토지", "2023-05-01", 300)] }),
        item({ category: "deposit", amountWithin1Y: 400 * M }),
      ]),
    );
    expect(d.assets.map((a) => a.code)).toEqual(["01", "02", "03"]);
    expect(d.assetRows.map((r) => [r.code, r.name])).toEqual([
      ["01", "예금 인출액 등 합계"],
      ["02", "토지"],
      ["03", "골프회원권"],
    ]);
    expect(m(d.assetTotal)).toBe(320 + 240 + 200);
    expectSumsMatch(d);
  });
});

describe("부표 4 — 부담채무", () => {
  it("B9 모두 금융기관 등 — Ⅰ 줄을 모두 적고 Ⅱ 줄·주석은 없다", () => {
    const d = must(build([debts([debtRow("institution", "은행", "2023-05-01", 600)])]));
    expect(debtLine(d, 1)).toEqual([600, true, 0, 600, 120, true, 480]);
    expect(debtLine(d, 2)).toEqual(BLANK);
    expect(m(d.debtTotal)).toBe(480);
    expect(d.debtRows.map((r) => r.lender)).toEqual(["institution"]);
    expect(d.notes).toEqual([]);
  });

  it("B10 은행 600 + 개인 600 — Ⅰ·Ⅱ에 ⑪⑬⑭만, ⑱은 합쳐 계산한 1,000", () => {
    const d = must(
      build([debts([debtRow("institution", "은행", "2023-05-01", 600, 50), debtRow("other", "개인", "2023-06-01", 600, 30)])]),
    );
    expect(debtLine(d, 1)).toEqual([600, true, 50, 550, null, null, null]);
    expect(debtLine(d, 2)).toEqual([600, null, 30, 570, null, null, null]);
    expect(m(d.debtTotal)).toBe(1200 - 80 - 200);
    expect(d.debtRows.map((r) => r.lender)).toEqual(["institution", "other"]);
    const notes = d.notes.join("\n");
    expect(notes).toContain("⑮~⑰");
    expect(notes).toContain("§15②");
  });

  it("B11 은행 150 + 개인 150 — Ⅰ ⑫는 합친 금액 300으로 판정", () => {
    const d = must(build([debts([debtRow("institution", "은행", "2023-05-01", 150), debtRow("other", "개인", "2023-06-01", 150)])]));
    expect(debtLine(d, 1)).toEqual([150, true, 0, 150, null, null, null]);
    expect(debtLine(d, 2)).toEqual([150, null, 0, 150, null, null, null]);
    expect(m(d.debtTotal)).toBe(240);
  });

  it("그 밖의 채권자만 — Ⅰ 줄은 빈칸", () => {
    const d = must(build([debts([debtRow("other", "개인", "2023-05-01", 300)])]));
    expect(debtLine(d, 1)).toEqual(BLANK);
    expect(debtLine(d, 2)).toEqual([300, null, 0, 300, null, null, null]);
    expect(m(d.debtTotal)).toBe(240);
  });

  it("기준 미달 — ⑪만 적고 ⑫ 부, ⑮~⑰ 주석은 없다", () => {
    const d = must(build([debts([debtRow("institution", "은행", "2023-05-01", 50), debtRow("other", "개인", "2023-06-01", 40)])]));
    expect(debtLine(d, 1)).toEqual([50, false, null, null, null, null, null]);
    expect(debtLine(d, 2)).toEqual([40, null, null, null, null, null, null]);
    expect(d.debtTotal).toBe(0);
    expect(d.notes.join("\n")).not.toContain("⑮~⑰");
  });

  it("합계 칸 — lumpLender로 줄을 정하고, 명세만 고르고 합계 칸을 안 고르면 줄을 비운다", () => {
    const rows = [debtRow("institution", "은행", "2023-05-01", 100, 10)];
    const lump = { amountWithin1Y: 300 * M, verifiedUseAmount: 20 * M };
    const picked = must(build([debts(rows, { ...lump, lumpLender: "institution" })]));
    expect(debtLine(picked, 1)).toEqual([400, true, 30, 370, 80, true, 290]);
    expect(picked.debtRows.map((r) => [r.name, r.lender])).toEqual([["은행", "institution"], ["기간별 합계로 입력한 금액", "institution"]]);
    const mixed = must(build([debts(rows, { ...lump, lumpLender: "other" })]));
    expect(debtLine(mixed, 1)).toEqual([100, true, 10, 90, null, null, null]);
    expect(debtLine(mixed, 2)).toEqual([300, null, 20, 280, null, null, null]);
    const missing = must(build([debts(rows, lump)]));
    expect(debtLine(missing, 1)).toEqual(BLANK);
    expect(missing.debtRows.map((r) => r.lender)).toEqual(["institution", undefined]);
  });

  it("(갑)에 들어가지 않는 기간의 채무는 구분을 고르지 않아도 줄을 비우지 않는다", () => {
    const d = must(build([debts([debtRow("institution", "은행", "2023-05-01", 300), debtRow(undefined, "옛 채무", "2020-05-01", 100)])]));
    expect(debtLine(d, 1)).toEqual([300, true, 0, 300, 60, true, 240]);
    expect(d.notes.join("\n")).not.toContain("고르지 않은");
  });

  it("2년 밖 채무만 — Ⅰ·Ⅱ는 빈칸, ⑱ 0", () => {
    const d = must(build([debts([debtRow("institution", "은행", "2020-05-01", 300)])]));
    expect(debtLine(d, 1)).toEqual(BLANK);
    expect(d.debtTotal).toBe(0);
  });

  it("2002.12.31. 이전 상속개시 — ⑮ 빈칸, 주석에 ⑮를 적는다", () => {
    const d = must(build([debts([debtRow("institution", "은행", "2002-05-01", 300, 240)])], "2002-10-15"));
    expect(debtLine(d, 1)).toEqual([300, true, 240, 60, null, true, 60]);
    expect(d.notes.join("\n")).toContain("⑮");
  });

  it("채권자 구분은 추정상속재산 금액을 바꾸지 않는다", () => {
    const amounts = ([undefined, "institution", "other"] as const).map(
      (l) => must(build([debts([debtRow(l, "a", "2023-05-01", 612)], { amountWithin2Y: 100 * M, ...(l ? { lumpLender: l } : {}) })])).total,
    );
    expect(new Set(amounts).size).toBe(1);
  });

  it("B12 채권자 구분을 고르지 않은 채무(옛 이력) — ⑱ 계와 (을) 나.만 적고 이유를 주석에 적는다", () => {
    const d = must(
      build([
        item({ category: "financial_debt", rows: [row("은행", "2023-05-01", 600), row("개인", "2023-06-01", 600)] }),
        item({ rows: [row("오피스텔", "2023-02-15", 500, 200)] }),
      ]),
    );
    expect(m(d.debtTotal)).toBe(1000);
    expect(m(d.total)).toBe(1200);
    expect(detail(d.debtRows)).toEqual([
      ["은행", "2023-05-01", 600, 0, 600],
      ["개인", "2023-06-01", 600, 0, 600],
    ]);
    const notes = d.notes.join("\n");
    expect(debtLine(d, 1)).toEqual(BLANK);
    expect(debtLine(d, 2)).toEqual(BLANK);
    expect(notes).toContain("채권자 구분을 고르지 않은");
    expect(notes).toContain("§15②");
  });

  it("다. = 엔진 합계 = ⑨ + ⑱", () => {
    const d = must(
      build([
        item({ rows: [row("토지", "2023-05-01", 300, 7)] }),
        item({ category: "financial_debt", amountWithin1Y: 333 * M, verifiedUseAmount: 1 }),
      ]),
    );
    expect(d.total).toBe((d.assetTotal ?? 0) + (d.debtTotal ?? 0));
  });
});

describe("부표 4 — 표시 조건", () => {
  it("B14 추정상속재산이 없거나 금액이 모두 0이면 null", () => {
    expect(buildBuppyo4Data({ presumedInheritanceDetail: undefined })).toBeNull();
    expect(build([])).toBeNull();
    expect(build([item({})])).toBeNull();
  });

  it("2년 밖 명세만 있으면 ② 0·③ 부로 만들고 주석에 적는다", () => {
    const d = must(build([item({ rows: [row("a", "2020-01-01", 900)] })]));
    expect(line(d, "02")).toEqual([0, false, null, null, null, null, null]);
    expect(d.assetRows).toEqual([]);
    expect(d.notes.join("\n")).toContain("1건 900,000,000원");
  });
});
