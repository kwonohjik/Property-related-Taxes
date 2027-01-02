/**
 * 주식 «예정신고 + 다반기 합산» 안내 판정 anchor (V-10 · Q-1 a)
 *
 * 계획서: docs/00-pm/stock-prelim-multihalf-v10.plan.md
 *
 * 합산 계산의 합계는 신고 유형·반기와 무관하게 **과세기간 누계**다(V-9). 신고 유형이 예정이고 합산된 국내 종목이
 * 서로 다른 신고기간(§105①1호 달 · 2호 반기)에 걸칠 때만 안내한다. 세액·전송 판정은 건드리지 않는다.
 */
import { describe, it, expect } from "vitest";
import { judgePrelimMultiPeriod } from "@/lib/calc/stock-prelim-multi-period";

// ST-59 — 시장 구분 대신 §105①의 호를 넘긴다(`stockFormPreliminaryDeadline(form)?.clause`)
const it1 = (transferDate: string, clause: "105-1-1" | "105-1-2" = "105-1-2") => ({ transferDate, clause });

describe("PM-1 안내가 필요한 입력", () => {
  it("PM-1-1 예정 + 상반기·하반기 → 두 반기를 돌려준다", () => {
    const r = judgePrelimMultiPeriod("preliminary", [it1("2025-03-01"), it1("2025-09-01")]);
    expect(r?.periods).toEqual(["2025년 상반기", "2025년 하반기"]);
  });

  it("PM-1-2 반기 경계 — 6/30은 상반기, 7/1은 하반기", () => {
    const r = judgePrelimMultiPeriod("preliminary", [it1("2025-06-30"), it1("2025-07-01")]);
    expect(r?.periods).toEqual(["2025년 상반기", "2025년 하반기"]);
  });

  it("PM-1-3 3종목이 세 반기·두 연도에 걸쳐도 중복 없이 시간순", () => {
    const r = judgePrelimMultiPeriod("preliminary", [
      it1("2025-09-01"),
      it1("2025-03-01"),
      it1("2026-02-01"),
      it1("2025-04-01"),
    ]);
    expect(r?.periods).toEqual(["2025년 상반기", "2025년 하반기", "2026년 상반기"]);
  });
});

describe("PM-3 기타자산(§105①1호 — 달 단위)", () => {
  it("PM-3-1 기타자산끼리 달이 다르면 같은 반기여도 안내한다", () => {
    expect(judgePrelimMultiPeriod("preliminary", [it1("2026-05-15", "105-1-1"), it1("2026-02-20", "105-1-1")]))
      .toEqual({ periods: ["2026년 2월", "2026년 5월"], mixedClauses: false });
  });
  it("PM-3-2 호가 섞이면 같은 시기여도 신고서가 둘이라 안내하고, 어느 자산의 기간인지 적는다", () => {
    expect(judgePrelimMultiPeriod("preliminary", [it1("2026-02-25"), it1("2026-02-20", "105-1-1")]))
      .toEqual({ periods: ["2026년 2월(기타자산)", "2026년 상반기(주식)"], mixedClauses: true });
  });
  it("PM-3-3 호가 섞여도 양도일 순서 — 7월 기타자산은 상반기 주식 뒤, 10월은 하반기 주식 앞", () => {
    expect(
      judgePrelimMultiPeriod("preliminary", [
        it1("2026-07-10", "105-1-1"), it1("2026-03-02"), it1("2026-12-01"), it1("2026-10-05", "105-1-1"),
      ])?.periods,
    ).toEqual(["2026년 상반기(주식)", "2026년 7월(기타자산)", "2026년 10월(기타자산)", "2026년 하반기(주식)"]);
  });
  it("PM-3-4 부담부증여(3호)·확정신고만 하는 자산은 세지 않는다", () => {
    expect(
      judgePrelimMultiPeriod("preliminary", [it1("2026-02-20", "105-1-1"), { transferDate: "2026-09-01", clause: undefined }]),
    ).toBeUndefined();
  });
});

describe("PM-2 안내하지 않는 입력", () => {
  it("PM-2-1 같은 반기 다종목 — 한 신고서(§105①2호)", () => {
    expect(judgePrelimMultiPeriod("preliminary", [it1("2025-03-01"), it1("2025-05-10")])).toBeUndefined();
  });

  it("PM-2-2 확정·수정 신고는 과세기간 전체를 합산하는 유형이라 해당 없다", () => {
    expect(judgePrelimMultiPeriod("final", [it1("2025-03-01"), it1("2025-09-01")])).toBeUndefined();
    expect(judgePrelimMultiPeriod("revised", [it1("2025-03-01"), it1("2025-09-01")])).toBeUndefined();
  });

  it("PM-2-3 종목 1건 — 합산이 아니다", () => {
    expect(judgePrelimMultiPeriod("preliminary", [it1("2025-03-01")])).toBeUndefined();
  });

  it("PM-2-4 국외주식은 예정신고 대상이 아니라 기간 판정에서 뺀다(§105① 본문 괄호)", () => {
    expect(
      judgePrelimMultiPeriod("preliminary", [it1("2025-03-01"), { transferDate: "2025-09-01", clause: undefined }]),
    ).toBeUndefined();
  });

  it("PM-2-5 기타자산끼리 같은 달이면 한 신고서(§105①1호)", () => {
    expect(
      judgePrelimMultiPeriod("preliminary", [it1("2025-03-01", "105-1-1"), it1("2025-03-31", "105-1-1")]),
    ).toBeUndefined();
  });

  it("PM-2-6 양도일이 비었거나 형식이 덜 찬 종목은 무시한다", () => {
    expect(judgePrelimMultiPeriod("preliminary", [it1("2025-03-01"), it1(""), it1("2025-9-1")])).toBeUndefined();
  });

  it("PM-2-7 신고 유형 미지정은 예정(3중 패턴 default)으로 본다", () => {
    expect(judgePrelimMultiPeriod(undefined, [it1("2025-03-01"), it1("2025-09-01")])?.periods).toHaveLength(2);
  });
});
