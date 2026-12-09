/**
 * 집행기준 45의3 대조(2026-12-09) 후속 — 안내·문구 5건 anchor. 계산식·금액은 바뀌지 않는다.
 *
 *  [N-1] 구법 차단 문구 — 중견 정상거래비율은 2017 사업연도부터 100분의 40(집행기준 45의3-0-2 ·
 *        시행 2017.07.26 구 영 §34의2⑤). 종전 문구는 «중견도 100분의 50»이라 단정했다.
 *  [N-2] 사업부문별 계산(영 §34의3③④⑰)·[N-3] 교차거래(영 §34의3⑯) — 화면 안내(입력 칸 없음).
 *  [N-4] 세후영업이익 입력 안내 — 영 §34의3⑫1호 세무조정, ⑫2호 가목 «토지등 양도소득 법인세 제외».
 *  [N-5] 지배주주 동점 문구 — 상증칙 §10의7의 판정 순서 3단계를 싣는다(표시 전용·세액 무관).
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { resolveRcEraExclusion } from "@/lib/tax-engine/gift-deemed/related-corp-era";
import { calcRelatedCorpGift } from "@/lib/tax-engine/gift-deemed/related-corp";
import type { RelatedCorpInput } from "@/lib/tax-engine/gift-deemed/types";
import { RelatedCorpFields } from "@/components/calc/deemed-gift/related-corp-form";
import { INITIAL_DEEMED } from "@/components/calc/deemed-gift/deemed-form-state";

afterEach(cleanup);

describe("[N-1] 구법 차단 문구 — 중견 정상거래비율 연혁", () => {
  const msg = resolveRcEraExclusion("2017-12-31") ?? "";

  it("2017 사업연도부터 100분의 40, 그 전은 100분의 50으로 적는다", () => {
    expect(msg).toContain("2017 사업연도부터 100분의 40");
    expect(msg).toContain("그 전에는 중소기업과 같은 100분의 50");
    expect(msg).toContain("집행기준 45의3-0-2");
  });

  it("종전의 «중견도 일률 100분의 50» 단정이 남아 있지 않다", () => {
    expect(msg).not.toContain("중견기업의 정상거래비율도 중소기업과 같은");
  });

  it("차단 경계는 그대로 — 2017-12-31 차단 · 2018-01-01 통과", () => {
    expect(resolveRcEraExclusion("2017-12-31")).toBeDefined();
    expect(resolveRcEraExclusion("2018-01-01")).toBeUndefined();
  });
});

describe("[N-2][N-3][N-4] 화면 안내 — 입력 칸 없이 문구만", () => {
  it("미반영 규정 카드: 사업부문별 계산(③④⑰) · 교차거래(⑯) 조문을 인용한다", () => {
    const { getByTestId } = render(<RelatedCorpFields form={{ ...INITIAL_DEEMED }} set={() => {}} />);
    const t = getByTestId("rc-scope-notice").textContent ?? "";
    expect(t).toContain("사업부문별 계산");
    expect(t).toContain("상증령 §34의3③④⑰");
    expect(t).toContain("공시대상기업집단 간 교차거래");
    expect(t).toContain("상증령 §34의3⑯");
    expect(t).toContain("특수관계법인");
  });

  it("미반영 규정 카드는 amber 톤 ToneCard다", () => {
    const { getByText } = render(<RelatedCorpFields form={{ ...INITIAL_DEEMED }} set={() => {}} />);
    const card = getByText("이 화면이 반영하지 않는 규정").parentElement?.parentElement as HTMLElement;
    expect(card.className).toContain("border-amber-200");
  });

  it("세후영업이익 입력 hint: 세무조정 7항목 + 토지등 양도소득 법인세 제외", () => {
    const { container } = render(<RelatedCorpFields form={{ ...INITIAL_DEEMED }} set={() => {}} />);
    const text = container.textContent ?? "";
    for (const k of [
      "감가상각비",
      "퇴직급여충당금",
      "퇴직보험료",
      "대손충당금",
      "손익의 귀속사업연도",
      "자산의 취득가액",
      "재고자산 평가손익",
    ]) {
      expect(text).toContain(k);
    }
    expect(text).toContain("상증령 §34의3⑫1호");
    expect(text).toContain("§55의2 토지등 양도소득에 대한 법인세액은 제외");
    expect(text).toContain("상증령 §34의3⑫2호 가목");
  });

  it("E2E 셀렉터가 의존하는 placeholder 2종은 유지된다", () => {
    const { getByPlaceholderText } = render(<RelatedCorpFields form={{ ...INITIAL_DEEMED }} set={() => {}} />);
    expect(getByPlaceholderText("영업손실 시 음수")).toBeTruthy();
    expect(getByPlaceholderText("산출세액 − 공제·감면액 (원)")).toBeTruthy();
  });
});

describe("[N-5] 지배주주 동점 문구 — 상증칙 §10의7 순서", () => {
  const R = (pct: number) => ({ numer: Math.round(pct * 100), denom: 10_000 });
  const inp: RelatedCorpInput = {
    enterpriseSize: "small",
    totalSales: 100_000_000_000,
    preTaxAdjOperatingIncome: 10_000_000_000,
    taxableIncome: 10_000_000_000,
    corporateTaxNet: 2_000_000_000,
    salesPartners: [
      { id: "D", name: "D", salesAmount: 80_000_000_000, isRelated: true },
      { id: "E", name: "기타", salesAmount: 20_000_000_000, isRelated: false },
    ],
    shareholders: [
      { id: "gap", name: "갑", relation: "self", directRatio: R(40), isCorporate: false },
      { id: "eul", name: "을", relation: "relative", directRatio: R(40), isCorporate: false },
      { id: "x", name: "소액", relation: "other", directRatio: R(20), isCorporate: false },
    ],
    intermediaryCorps: [],
  };

  it("동점이면 ①보유비율 합 → ②특수관계법인 매출액 → ③최근 대표이사 순서를 싣는다", () => {
    const r = calcRelatedCorpGift(inp).rulingShareholder ?? "";
    expect(r).toContain("판정 불가");
    expect(r).toContain("상증칙 §10의7");
    expect(r.indexOf("①본인+친족 주식보유비율 합")).toBeGreaterThan(-1);
    expect(r.indexOf("②특수관계법인 매출액")).toBeGreaterThan(r.indexOf("①"));
    expect(r.indexOf("③최근 대표이사")).toBeGreaterThan(r.indexOf("②"));
  });

  it("표시 전용 — 동점이어도 세액은 그대로다(관계 입력으로 정한 수증자 합계)", () => {
    const tied = calcRelatedCorpGift(inp);
    const untied = calcRelatedCorpGift({
      ...inp,
      shareholders: inp.shareholders.map((s) => (s.id === "gap" ? { ...s, directRatio: R(41) } : s.id === "eul" ? { ...s, directRatio: R(39) } : s)),
    });
    expect(untied.rulingShareholder).toBe("갑");
    // 동점 여부가 세액 경로에 들어가지 않음을 보이는 대조 — 두 사안 모두 갑·을 수증자 행이 생긴다.
    expect((tied.recipientBreakdown ?? []).map((x) => x.recipientName).sort()).toEqual(["갑", "을"]);
    expect((untied.recipientBreakdown ?? []).map((x) => x.recipientName).sort()).toEqual(["갑", "을"]);
  });
});
