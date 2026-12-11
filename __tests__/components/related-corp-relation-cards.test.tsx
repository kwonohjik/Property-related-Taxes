/**
 * §45의3 결과 — 출자관계별 계산 내역 · ⑭ 관계별 카드 · 수혜법인 제외 박스 · 구 결과 호환 (UI 계획서 T-r1~T-r5).
 * 손으로 만든 result가 아니라 **실제 엔진 출력**(책자 작성사례[2] · 재산세제과-228 사례)을 렌더한다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup, fireEvent } from "@testing-library/react";
import { RelatedCorpResultSection } from "@/components/calc/results/RelatedCorpResultSection";
import {
  ratioEquals,
  relationLabel,
  relationsUniform,
} from "@/components/calc/results/related-corp-relation-utils";
import { calcRelatedCorpGift } from "@/lib/tax-engine/gift-deemed/related-corp";
import type { DeemedGiftResult } from "@/lib/tax-engine/gift-deemed/types";
import type { RcRelationRow } from "@/lib/tax-engine/gift-deemed/related-corp-sec14-types";
import { bookCase1, bookCase2Write, ruling228 } from "../tax-engine/gift-deemed/_fixtures/related-corp-per-relation-cases";

afterEach(cleanup);

const calc = (input: Parameters<typeof calcRelatedCorpGift>[0]) => calcRelatedCorpGift(input) as DeemedGiftResult;
const rel = (over: Partial<RcRelationRow>): RcRelationRow => ({
  kind: "direct",
  viaCorpNames: [],
  ownershipRaw: { numer: 1, denom: 2 },
  ownershipOver: { numer: 1, denom: 2 },
  commonExclusion: 0,
  sec14Exclusion: 0,
  totalExclusion: 0,
  taxableSalesRatio: { numer: 1, denom: 1 },
  tradeRatioForGain: { numer: 1, denom: 2 },
  tradeRatioOver: { numer: 1, denom: 4 },
  pretaxProfit: 100,
  gain: 10,
  dividendDeduction: 0,
  net: 10,
  sec14Items: [],
  ...over,
});

describe("T-r1 순수 함수 — 관계 라벨·균일 판정", () => {
  it("relationLabel: 직접 / 1단 / 다단(개인에 가까운 법인부터) / 이름 빈 값", () => {
    expect(relationLabel({ kind: "direct", viaCorpNames: [] })).toBe("직접 출자관계");
    expect(relationLabel({ kind: "indirect", viaCorpNames: ["군산"] })).toBe("군산 경유");
    expect(relationLabel({ kind: "indirect", viaCorpNames: ["H", "C"] })).toBe("H → C 경유");
    expect(relationLabel({ kind: "indirect", viaCorpNames: [" "] })).toBe("(이름 없음) 경유");
  });
  it("ratioEquals: 분모가 달라도 같은 비율이면 같다 · 큰 정수도 정확", () => {
    expect(ratioEquals({ numer: 1, denom: 4 }, { numer: 25, denom: 100 })).toBe(true);
    expect(ratioEquals({ numer: 1, denom: 4 }, { numer: 26, denom: 100 })).toBe(false);
    expect(ratioEquals({ numer: 9_007_199_254_740_991, denom: 9_007_199_254_740_990 }, { numer: 9_007_199_254_740_990, denom: 9_007_199_254_740_989 })).toBe(false);
  });
  it("relationsUniform: 같으면 true·다르면 false·§⑬ 제외 관계는 비교에서 뺀다·관계 없으면 true", () => {
    expect(relationsUniform(undefined, "pretaxProfit")).toBe(true);
    expect(relationsUniform([rel({}), rel({ kind: "indirect", viaCorpNames: ["A"] })], "pretaxProfit")).toBe(true);
    expect(relationsUniform([rel({}), rel({ kind: "indirect", viaCorpNames: ["A"], pretaxProfit: 99 })], "pretaxProfit")).toBe(false);
    expect(relationsUniform([rel({}), rel({ kind: "indirect", viaCorpNames: ["A"], tradeRatioOver: { numer: 25, denom: 100 } })], "tradeRatioOver")).toBe(true);
    expect(relationsUniform([rel({}), rel({ kind: "indirect", viaCorpNames: ["A"], pretaxProfit: 1, sec13Excluded: true })], "pretaxProfit")).toBe(true);
  });
});

describe("T-r2~r4 책자 작성사례[2] — 출자관계 3건", () => {
  const result = calc(bookCase2Write());
  const b = result.recipientBreakdown![0];

  it("엔진 anchor: 직접 2,593,513,863 · 군산 경유 664,650,713 · 남원 경유 394,320,600 = 3,652,485,176 (Σ net = subtotal)", () => {
    expect(b.relations!.map((r) => r.net)).toEqual([2_593_513_863, 664_650_713, 394_320_600]);
    expect(b.relations!.reduce((s, r) => s + r.net, 0)).toBe(b.subtotal);
    expect(b.subtotal).toBe(3_652_485_176);
  });

  it("비교 표: 관계 3행 · 과세매출비율 79.33/69.33/71.17% · 이익 열은 배당공제 후 금액", () => {
    const { getByTestId } = render(<RelatedCorpResultSection result={result} />);
    expect(getByTestId("rc-rel-row-0-0").textContent).toContain("직접 출자관계");
    expect(getByTestId("rc-rel-row-0-1").textContent).toContain("군산 경유");
    expect(getByTestId("rc-rel-row-0-2").textContent).toContain("남원 경유");
    expect(["rc-rel-taxable-ratio-0-0", "rc-rel-taxable-ratio-0-1", "rc-rel-taxable-ratio-0-2"].map((id) => getByTestId(id).textContent)).toEqual(["79.33%", "69.33%", "71.17%"]);
    expect(getByTestId("rc-rel-net-0-0").textContent).toBe("2,593,513,863");
    expect(getByTestId("rc-rel-net-0-1").textContent).toBe("664,650,713");
    expect(getByTestId("rc-rel-net-0-2").textContent).toBe("394,320,600");
  });

  it("상세(관계 3건 ≤ 4 → 펼침): 직접 관계에 §⑮ 배당공제 −283,444,137, 접기 토글이 있고 접어도 DOM에 남아 인쇄 시 보인다", () => {
    const { getByTestId, getByText } = render(<RelatedCorpResultSection result={result} />);
    expect(getByTestId("rc-relation-detail-0-0").textContent).toContain("−283,444,137원");
    const detailWrap = getByTestId("rc-relation-detail-0-0").parentElement!;
    expect(detailWrap.className).toContain("block");
    fireEvent.click(getByText("▲ 접기"));
    expect(detailWrap.className).toContain("hidden");
    expect(detailWrap.className).toContain("print:block"); // 인쇄 자동 펼침
    expect(getByTestId("rc-relation-detail-0-0")).toBeTruthy();
  });

  it("수증자별 표: 관계마다 세후영업이익·거래비율이 다르므로 «관계별 상이» — 종전 testid 유지", () => {
    const { getByTestId } = render(<RelatedCorpResultSection result={result} />);
    expect(getByTestId("rc-pretax-profit-0").textContent).toContain("관계별 상이");
    expect(getByTestId("rc-trade-over-0").textContent).toContain("관계별 상이");
    expect(getByTestId("rc-recipient-row-0").textContent).toContain("3,652,485,176");
  });

  it("⑭ 카드: 군산 매출처는 관계별로 직접=⑭3호 · 군산 경유=⑭1호 · 남원 경유=⑭3호, 합계 표 3행", () => {
    const { getByTestId } = render(<RelatedCorpResultSection result={result} />);
    const guns = [0, 1, 2].map((k) => getByTestId(`rc-sec14-rel-0-0-${k}`).textContent!);
    expect(guns[0]).toContain("직접 출자관계");
    expect(guns[0]).toContain("⑭3호");
    expect(guns[1]).toContain("군산 경유");
    expect(guns[1]).toContain("⑭1호");
    expect(guns[1]).toContain("100,000,000,000원");
    expect(guns[1]).toContain("동시에 해당하여 더 큰 금액 적용"); // ⑭3호 40,000,000,000원과 동시 해당
    expect(guns[2]).toContain("남원 경유");
    expect(guns[2]).toContain("⑭3호");
    expect(getByTestId("rc-sec14-total-0-0").textContent).toContain("70,000,000,000원");
    expect(getByTestId("rc-sec14-total-0-1").textContent).toContain("130,000,000,000원");
    expect(getByTestId("rc-sec14-total-0-2").textContent).toContain("119,000,000,000원");
  });

  it("옛 «출자관계 해석례 미확보» 고지는 신 결과에 없다 — ⑭2·4호 고지는 sec14Clause24Notice(적용 시)", () => {
    const { queryByTestId } = render(<RelatedCorpResultSection result={result} />);
    expect(queryByTestId("rc-sec14-interp-notice")).toBeNull();
    expect(queryByTestId("rc-sec14-clause24-notice")).toBeNull(); // 이 사례는 ⑭2·4호 입력 없음
  });
});

describe("⑩3호 잔여에 ⑭ — 재산세제과-228 사례", () => {
  const result = calc(ruling228());
  it("엔진 anchor 523,500,000 · ⑭ 카드가 ⑩3호 과세제외·잔여 매출액을 엔진 값 그대로 보인다", () => {
    expect(result.recipientBreakdown![0].subtotal).toBe(523_500_000);
    const { getByTestId } = render(<RelatedCorpResultSection result={result} />);
    const common = getByTestId("rc-sec14-common-0-0").textContent!;
    expect(common).toContain("⑩3호 과세제외 3,000,000,000원");
    expect(common).toContain("잔여 매출액 7,000,000,000원");
    expect(common).toContain("재산세제과-228");
    expect(common).toContain("상속증여세과-517");
    // ⑭ 적용 범위 설명 — ⑭1호는 간접출자관계에서만(법령해석과-3700) · 사슬 중간 법인 매출도 그 관계에서(상속증여세과-577)
    const detail = getByTestId("rc-sec14-detail").textContent!;
    expect(detail).toContain("법령해석과-3700");
    expect(detail).toContain("상속증여세과-577");
    expect(getByTestId("rc-sec14-rel-0-0-0").textContent).toContain("잔여 매출액 7,000,000,000원 × 지배주주등의 특수관계법인에 대한 주식보유비율 40.00%");
  });
});

describe("관계가 하나뿐인 사안 — 종전 표 숫자 그대로 (회귀 0)", () => {
  it("책자 작성사례[1](직접 + 간접 균일): 세후영업이익 칸이 숫자로 남는다", () => {
    const r = calc(bookCase1());
    const rows = r.recipientBreakdown!;
    expect(rows.reduce((s, x) => s + x.subtotal, 0)).toBe(66_960_000);
    const { getByTestId } = render(<RelatedCorpResultSection result={r} />);
    // ⑭가 없으면 관계별 과세제외가 같아 값이 같다 — «관계별 상이»가 아니다
    expect(getByTestId("rc-pretax-profit-0").textContent).not.toContain("관계별 상이");
    expect(getByTestId("rc-trade-over-0").textContent).toMatch(/%$/);
  });
});

describe("T-r5 수혜법인 제외 · 구 결과 호환", () => {
  it("beneficiaryExcluded → 박스 하나만, 과세요건 카드·수증자 표 없음", () => {
    const base = calc(bookCase1());
    const excluded = { ...base, applied: false, beneficiaryExcluded: true, recipientBreakdown: [] } as DeemedGiftResult;
    const { getByTestId, queryByTestId } = render(<RelatedCorpResultSection result={excluded} />);
    expect(getByTestId("rc-beneficiary-excluded-notice").textContent).toContain("상증령 §34의3①");
    expect(queryByTestId("rc-tax-requirement")).toBeNull();
    expect(queryByTestId("rc-recipient-breakdown")).toBeNull();
  });

  it("옛 저장 결과(relations 없음): 종전 표 숫자 + 종전 ⑭ 카드, 신 카드는 그리지 않는다", () => {
    const base = calc(bookCase2Write());
    const old = {
      ...base,
      recipientBreakdown: base.recipientBreakdown!.map((r) => ({ ...r, relations: undefined })),
    } as DeemedGiftResult;
    const { getByTestId, queryByTestId } = render(<RelatedCorpResultSection result={old} />);
    expect(queryByTestId("rc-relation-cards")).toBeNull();
    expect(getByTestId("rc-pretax-profit-0").textContent).not.toContain("관계별 상이");
    expect(getByTestId("rc-sec14-detail")).toBeTruthy();
    expect(queryByTestId("rc-sec14-rel-0-0-0")).toBeNull(); // 종전 카드는 관계 줄이 없다
  });
});

describe("고지 박스 — sec14Clause24Notice · sec14RemainderNotice", () => {
  it("엔진이 준 문자열을 그대로 렌더한다(UI에서 문구를 만들지 않는다)", () => {
    const base = calc(bookCase1());
    const r = { ...base, sec14Clause24Notice: "경유하는 출자관계에만 적용 …", sec14RemainderNotice: "⑩3호를 고른 매출처는 …" } as DeemedGiftResult;
    const { getByTestId } = render(<RelatedCorpResultSection result={r} />);
    expect(getByTestId("rc-sec14-clause24-notice").textContent).toBe("경유하는 출자관계에만 적용 …");
    expect(getByTestId("rc-sec14-remainder-notice").textContent).toBe("⑩3호를 고른 매출처는 …");
  });
});
