/**
 * anchor: 국세기본법 §48② 감면표 연혁 (기한·가산세 형제 리뷰 B-1·B-2, 2026-12-08)
 *
 * 시행본 본문(2006.7.1.·2007·2008·2009·2010·2011·2012·2014·2015·2019·2020) 실독:
 * - 1호 수정신고: 2020.1.1.~ 90/75/50/30/20/10 · 2009~2019 6개월 50/1년 20/2년 10 · 2007~2008 6개월 50 · 그 전 ②항 없음
 * - 2호 기한후신고: 2027~ 1주일 75 추가 · 2020~2026 50/30/20 · 2011~2019 1개월 50/6개월 20 · 2007~2010 1개월 50 · 기한 2007 전 없음
 *   (2011 시행본은 MST 109447로 조회한다 — 시행일로 조회하면 같은 날 시행된 타법개정본이 개정 전 본문을 준다)
 * - 3호라목: 2018.1.1. 이후 도래 확정신고기한분부터
 * 시기는 수정·기한후 **신고일** 기준(2019.12.31. 개정 부칙 §8·§22).
 */
import { describe, it, expect } from "vitest";
import { resolveAmendmentReductionRate } from "@/lib/tax-engine/transfer-tax-amendment";
import { resolveLateFilingReduction } from "@/lib/tax-engine/late-filing-reduction";
import { resolveLateFilingReductionRate } from "@/lib/tax-engine/inheritance-gift-penalty";

const d = (s: string) => new Date(`${s}T00:00:00.000Z`);
const amend = (deadline: string, filed: string) => resolveAmendmentReductionRate(d(deadline), d(filed), false);
const late = (deadline: string, filed: string, final?: string) =>
  resolveLateFilingReduction({ statutoryDeadline: deadline, actualFilingDate: filed, finalReturnDeadline: final }).rate;

describe("B-1 §48②1호 수정신고 — 신고일 시기별 표", () => {
  it("2019 수정신고 1개월 안 → 종전 50% (현행 90% 아님)", () => {
    expect(amend("2019-05-31", "2019-06-20")).toBe(0.5);
  });
  it("2019 수정신고 6개월 초과 1년 안 → 20% · 1년 초과 2년 안 → 10%", () => {
    expect(amend("2018-05-31", "2019-01-15")).toBe(0.2);
    expect(amend("2017-05-31", "2019-01-15")).toBe(0.1);
  });
  it("기한 2019, 최초 수정신고 2020.1.2. → 현행 표(부칙 §8) 6개월 초과 1년 안 30%", () => {
    expect(amend("2019-05-31", "2020-01-02")).toBe(0.3);
  });
  it("짝 — 2020 이후 수정신고 1개월 안은 90% 그대로", () => {
    expect(amend("2024-05-31", "2024-06-20")).toBe(0.9);
  });
  it("2008 수정신고 6개월 안 50% · 넘으면 0 · 2007 전 수정신고 0", () => {
    expect(amend("2007-12-31", "2008-03-03")).toBe(0.5);
    expect(amend("2007-12-31", "2008-08-01")).toBe(0);
    expect(amend("2006-05-31", "2006-06-15")).toBe(0);
  });
});

describe("B-2 §48②2호 기한후신고 — 신고일 시기별 표", () => {
  it("2019 기한후신고 1개월 초과 3개월 안 → 종전 20% (현행 30% 아님)", () => {
    expect(late("2019-05-31", "2019-08-15")).toBe(0.2);
  });
  it("2010 기한후신고는 1개월 50%만 — 2개월 뒤 0", () => {
    expect(late("2010-05-31", "2010-06-20")).toBe(0.5);
    expect(late("2010-05-31", "2010-08-02")).toBe(0);
  });
  it("2011 기한후신고부터 1개월 초과 6개월 안 20%(2010.12.27. 개정 부칙 §5) — 기한이 2010년이어도 신고일로 가른다", () => {
    expect(late("2011-05-31", "2011-06-20")).toBe(0.5);
    expect(late("2011-05-31", "2011-08-01")).toBe(0.2);
    expect(late("2010-11-30", "2011-01-10")).toBe(0.2);
    expect(late("2010-10-31", "2010-12-31")).toBe(0); // 시행 전날
    expect(late("2010-10-31", "2011-01-01")).toBe(0.2); // 시행일
    expect(late("2010-10-31", "2010-12-20")).toBe(0); // 기한 10/31(일) → 11/1, 1개월(12/1) 지난 2010년 신고 — 종전 표
  });
  it("기한 2011, 기한후신고 2012.1.10. → 20%", () => {
    expect(late("2011-11-30", "2012-01-10")).toBe(0.2);
  });
  it("법정신고기한 2007 전 → 감면 없음", () => {
    expect(late("2006-11-30", "2006-12-10")).toBe(0);
  });
  it("상속·증여 경로도 같은 표 — 2019 기한후신고 2개월 뒤 20%", () => {
    expect(resolveLateFilingReductionRate("2019-02-28", "2019-04-20", false)).toBe(0.2);
  });
});

describe("B-2 §48②3호라목 — 2018.1.1. 이후 도래 확정신고기한분부터", () => {
  it("확정기한 2017.5.31. → 라목 없음, 2호 표로 (예정기한 2016.8.31. + 6개월 초과 → 0 · 2개월 → 20%)", () => {
    expect(late("2016-08-31", "2017-03-15", "2017-05-31")).toBe(0);
    expect(late("2016-08-31", "2016-10-15", "2017-05-31")).toBe(0.2);
  });
  it("짝 — 확정기한 2018.5.31. → 라목 50%", () => {
    expect(late("2017-08-31", "2018-03-15", "2018-05-31")).toBe(0.5);
  });
});
