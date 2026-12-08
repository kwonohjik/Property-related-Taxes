/**
 * 과세표준 산정 방식(상속세 모드) — 조특법 특례 증여의 자동 도출 안내는 §53이 아니라 특례 공제
 * (엔진 derivePriorGiftTaxBase와 같은 기준 — 창업자금 §30의5① 5억 · 가업승계 §30의6① 2022.12.31.까지 5억 · 2023.1.1. 이후 10억)
 */
import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { GiftTaxBaseModeBlock } from "@/components/calc/prior-gift/GiftTaxBaseModeBlock";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const txt = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const render = (gift: PriorGift) =>
  txt(renderToStaticMarkup(createElement(GiftTaxBaseModeBlock, { gift, set: () => {}, groupName: "g" })));

const base = { giftDate: "2020-01-01", isHeir: true, doneeId: "ch", giftAmount: 3_000_000_000, giftTaxPaid: 0 } as PriorGift;

describe("GiftTaxBaseModeBlock — 특례 증여 자동 도출 안내", () => {
  it("특례 증여: 「자동 도출 (조특법 특례 공제)」 · 5억/10억 시기 안내 · §53 안내 없음", () => {
    const s = render({ ...base, specialTreatmentType: "startup" } as PriorGift);
    expect(s).toContain("자동 도출 (조특법 특례 공제)");
    expect(s).toContain("창업자금 5억원(조특법 §30의5①)");
    expect(s).toContain("2022.12.31.까지 증여분 5억원·2023.1.1. 이후 증여분 10억원(조특법 §30의6①)");
    expect(s).not.toContain("§53 관계공제(수증자 관점)를 적용해");
    expect(s).toContain("수증자가 2명 이상이면 1인이 모두 증여받은 것으로 보아 계산하므로(조특법 §30의6②) 자동 도출하지 않습니다");
  });

  it("일반 증여: 종전 §53 안내 그대로", () => {
    const s = render(base);
    expect(s).toContain("자동 도출 (§53 관계공제)");
    expect(s).toContain("§53 관계공제(수증자 관점)를 적용해 과세표준을 자동 도출합니다");
  });
});
