/**
 * A-6 — 국세 신고 시기 「아니오」인데 지방소득세 예정신고기한이 2027년이면 확인 필요를 알린다(세액 불변).
 * 지방세법 §103의5①: 지방 예정신고기한 = 국세 신고기한 + 2개월. 법률 제22177호 부칙 §10②: 2026.5.10.~12.31. 양도분을
 * 2027.1.1. 이후 예정신고 · 확정신고하면 완화 세율. 일반 매매는 2026.9.1.부터, 부담부증여(3개월)는 2026.8.1.부터 해당한다.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { C, houseForm, type J } from "./_helpers/sr1225-e2-forms";
import { filedFrom2027ResultNotice, filedFrom2027PdfNotes } from "@/lib/calc/surcharge-relief-scope";
import { giftBurdenedLocalFiledNotice, giftBurdenedLocalFiledNoticeOf } from "@/lib/calc/gift-burdened-local-filed-notice";
import { FiledFrom2027AnswerLine } from "@/components/calc/results/transfer/FiledFrom2027AnswerLine";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const form = (td: string, over: J = {}, asset: J = {}) =>
  houseForm("2014-01-01", td, [C()], { filedFrom2027: "no", filingDate: "", ...over }, { surchargeReliefHouse: "yes", ...asset });
const has = (td: string, over: J = {}, asset: J = {}) => filedFrom2027ResultNotice(form(td, over, asset)) !== undefined;

describe("LI5-2 경계 — 지방 예정신고기한이 2027년인 양도일", () => {
  it.each([
    ["2026-08-31", false],
    ["2026-09-01", true],
    ["2026-10-31", true],
    ["2026-11-01", true],
    ["2026-12-31", true],
    ["2027-01-01", false],
  ])("일반 매매 %s → %s", (td, expected) => expect(has(td)).toBe(expected));

  it.each([
    ["2026-07-31", false],
    ["2026-08-01", true],
  ])("부담부증여 %s → %s", (td, expected) => expect(has(td, {}, { transferType: "burdened_gift" })).toBe(expected));

  it("LI5-1 2026-10-15 — 지방 기한을 문구에 싣고 화면 줄 · PDF가 같은 문장을 쓴다", () => {
    const f = form("2026-10-15");
    const text = filedFrom2027ResultNotice(f)!;
    expect(text).toContain("지방소득세 예정신고기한(2027-03-02)");
    expect(text).toContain("지방세법 법률 제22177호 부칙 제10조 ②");
    render(<FiledFrom2027AnswerLine form={f} />);
    expect(screen.getByTestId("filed-from-2027-answer-line").textContent).toContain(text);
    expect(filedFrom2027PdfNotes([{ form: f, label: "1번" }])).toEqual([{ label: "1번", text }]);
  });

  it("음성 — 「예」 · 미답 · 주택 답 「아니오」 · 수정신고", () => {
    expect(has("2026-10-15", { filedFrom2027: "yes" })).toBe(false);
    expect(has("2026-10-15", { filedFrom2027: "" })).toBe(false);
    expect(has("2026-10-15", {}, { surchargeReliefHouse: "no" })).toBe(false);
    expect(has("2026-10-15", { amendmentMode: true })).toBe(false);
  });

  it("중과 적용 여부는 폼 답으로 알 수 없어 조건형으로 적는다", () => {
    const text = filedFrom2027ResultNotice(form("2026-10-15"))!;
    expect(text).toContain("다주택 중과가 적용되는 경우");
    expect(text).not.toContain("종전 가산율로 계산했습니다");
  });

  it("신고일이 2027년 기한 안이면 종전 「예」 안내 한 줄만 남는다", () => {
    const text = filedFrom2027ResultNotice(form("2026-11-30", { filingDate: "2027-01-15" }))!;
    expect(text).toContain("「예」로 답해야 합니다");
    expect(text).not.toContain("지방소득세 예정신고기한");
  });
});

describe("증여 마법사 부담부증여 — 같은 안내", () => {
  const item = (bgt: J = {}) =>
    ({
      id: "a",
      category: "real_estate_apartment",
      burdenedGiftTransferTax: {
        isHousing: true,
        isRegulatedArea: true,
        householdHousingCount: 2,
        surchargeReliefHouse: "yes",
        filedFrom2027: "no",
        ...bgt,
      },
    }) as unknown as EstateItem;

  it.each([
    ["2026-07-31", false],
    ["2026-08-01", true],
    ["2026-12-31", true],
    ["2027-01-01", false],
  ])("증여일 %s → %s", (d, expected) => expect(giftBurdenedLocalFiledNotice(item(), d) !== null).toBe(expected));

  it("부담부증여 자산이 여럿이면 첫 자산이 해당 없어도 뒤의 주택을 본다", () => {
    for (const first of [item({ surchargeReliefHouse: "no" }), item({ isHousing: false })]) {
      const items = [{ id: "cash" } as EstateItem, first, item()];
      expect(giftBurdenedLocalFiledNoticeOf(items, "2026-10-15")).toBe(giftBurdenedLocalFiledNotice(item(), "2026-10-15"));
    }
    expect(giftBurdenedLocalFiledNoticeOf([item({ surchargeReliefHouse: "no" })], "2026-10-15")).toBeNull();
  });

  it("음성 — 「예」 · 주택 답 「아니오」 · 1주택", () => {
    expect(giftBurdenedLocalFiledNotice(item({ filedFrom2027: "yes" }), "2026-10-15")).toBeNull();
    expect(giftBurdenedLocalFiledNotice(item({ surchargeReliefHouse: "no" }), "2026-10-15")).toBeNull();
    expect(giftBurdenedLocalFiledNotice(item({ householdHousingCount: 1 }), "2026-10-15")).toBeNull();
  });
});
