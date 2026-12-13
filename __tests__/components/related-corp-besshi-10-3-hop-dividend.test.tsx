/**
 * @vitest-environment jsdom
 *
 * §45의3 별지 제10호의3서식 부표5 마 ㉙~㉟ — V-11 확정: 한 단계(개인이 직접 보유한 법인)에 간접 관계가 둘 이상일 때 공제(㉟)를 관계 이익 비율로 나눠
 * 시트마다 적는다(합계 불변). 파생은 `lib/calc/gift-deemed-rc-besshi-hop.ts`, 근거·수치는 `__tests__/tax-engine/gift-deemed/related-corp-besshi-schedule123.anchor.test.ts` V-11.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { calcRelatedCorpGift } from "@/lib/tax-engine/gift-deemed/related-corp";
import { RcBesshiDeemedSection } from "@/components/calc/results/RelatedCorpBesshiSection";
import type { DeemedGiftResult } from "@/lib/tax-engine/gift-deemed/types";
import { build, byung, corpRow, gap, partnersBC } from "../tax-engine/gift-deemed/_fixtures/related-corp-multilayer-builders";

afterEach(cleanup);

const text = (c: HTMLElement, id: string) => c.querySelector(`[data-testid="${id}"]`)?.textContent?.replace(/ /g, "") ?? null;
const input = () =>
  build(
    [gap(0), corpRow("A", 40), corpRow("B", 40), byung(20)],
    [
      { id: "A", stake: 40, distributableProfit: 3_000_000_000, owners: [["gap", 60, 100_000_000]] },
      { id: "B", stake: 40, corpOwners: [["A", 50]] },
    ],
    partnersBC(),
    { distributableProfit: 5_000_000_000 },
  );
const view = (res: DeemedGiftResult) => render(<RcBesshiDeemedSection result={res} selectedDoneeIndex={0} />).container;

describe("부표5 ㉟·㊳ — 같은 묶음(㈜A 경유)의 간접 관계 두 개", () => {
  it("간접출자관계마다 ㉟를 따로 적는다(둘째는 testid 끝 -1) — ㉟ 합계 = 본표 ㉑ 2,311,111, ㊳ = ㉓ − ㉟ 합계", () => {
    const res = calcRelatedCorpGift(input()) as DeemedGiftResult;
    const c = view(res);
    expect(text(c, "rc-form-s5-0-㉓")).toBe("83,200,000");
    expect([text(c, "rc-form-s5-0-㉟"), text(c, "rc-form-s5-0-㉟-1")]).toEqual(["2,133,333", "177,778"]);
    expect(text(c, "rc-form-s5-0-㊳")).toBe("80,888,889");
    expect(text(c, "rc-form-main-㉑-indirect")).toBe("2,311,111");
    expect(text(c, "rc-form-main-㉒-indirect")).toBe("80,888,889");
  });

  it("옛 결과(묶음 키 hop 없음)는 첫 관계에만 전액(이전 표시) — 두 번째 ㉟ 칸이 없다", () => {
    const old = JSON.parse(JSON.stringify(calcRelatedCorpGift(input()))) as DeemedGiftResult;
    for (const x of old.recipientBreakdown![0].relations!) delete (x as { hop?: number }).hop;
    const c = view(old);
    expect(text(c, "rc-form-s5-0-㉟")).toBe("2,311,111");
    expect(text(c, "rc-form-s5-0-㉟-1")).toBeNull();
  });
});
