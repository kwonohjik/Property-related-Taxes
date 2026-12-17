/** PR-2a — 숫자 근거 대조(evidence.ts). 인쇄 오기는 고쳐 읽지 않는다. */
import { describe, it, expect } from "vitest";
import { hasAmountTextLayer, numberInPageText, parseKrwQuote, quoteAgreesWithAmount, textCheck } from "@/lib/unlisted-stock-ai/evidence";

describe("EV-1 parseKrwQuote", () => {
  it.each([
    ["1,384,457,282", 1_384_457_282, false],
    ["1384457282", 1_384_457_282, false],
    ["△12,058,493", -12_058_493, false],
    ["▲145,753,000", -145_753_000, false],
    ["-5", -5, false],
    ["(29,861,058)", 29_861_058, true],
    ["(△1,000)", -1_000, true],
    [" 9,900,900 원", 9_900_900, false],
    ["@10,000", 10_000, false],
    ["9 900 900", 9_900_900, false],
    ["-", 0, false],
    ["—", 0, false],
  ])("%s → %d", (q, value, paren) => {
    expect(parseKrwQuote(q)).toEqual({ value, parenthesized: paren });
  });
  it.each(["18,7263,640", "220,5511,214", "2,236,788998", "7888,771,040", "220 5511 214", "9 900 90", "1,000,", "", "1,2", "12a"])("인쇄 오기·숫자 아님 「%s」 → null", (q) => {
    expect(parseKrwQuote(q)).toBeNull();
  });
  it("괄호는 절댓값 비교 · 부호 다르면 differs", () => {
    expect(quoteAgreesWithAmount("(29,861,058)", 29_861_058)).toBe("ok");
    expect(quoteAgreesWithAmount("△5", 5)).toBe("differs");
    expect(quoteAgreesWithAmount("18,7263,640", 187_263_640)).toBe("unparseable");
  });
});

describe("EV-2 numberInPageText — 숫자만 비교(콤마 위치 무관) · 한 덩어리여야", () => {
  const page = "현금및현금성자산 2,236,788998 1,719,083,121 (29,861,058) 1,500 000,000";
  it("콤마가 빠진 인쇄 「2,236,788998」도 2,236,788,998로 찾는다", () => {
    expect(numberInPageText("2,236,788,998", page)).toBe(true);
  });
  it("괄호·△ 표기와 무관하게 숫자로 찾는다", () => {
    expect(numberInPageText("29,861,058", page)).toBe(true);
    expect(numberInPageText("△29,861,058", page)).toBe(true);
  });
  it("항목 사이 공백으로 쪼개진 숫자도 찾는다 · 다른 숫자의 일부는 아니다", () => {
    expect(numberInPageText("1,500,000,000", page)).toBe(true);
    expect(numberInPageText("719,083,121", page)).toBe(false);
    expect(numberInPageText("51,036,922,796", page)).toBe(false);
  });
});

describe("EV-3 텍스트 층 판정 — 콤마 숫자 3개 이상(실측: 스캔·라벨만 텍스트인 쪽 0개)", () => {
  it.each([
    ["제10절 비상장주식 평가방법 종합사례 203 [별지 제3호서식] (2023. 3. 20. 개정) 2022.1.1.", false],
    ["1,000 2,000", false],
    ["1,000 2,000 3,000", true],
  ])("%s → %s", (text, expected) => {
    expect(hasAmountTextLayer(text)).toBe(expected);
  });
  it("textCheck — 스캔 쪽은 scan_unverified · 텍스트 쪽은 match/mismatch", () => {
    expect(textCheck("1,000", undefined)).toBe("scan_unverified");
    expect(textCheck("1,000", { hasTextLayer: false, text: "1,000" })).toBe("scan_unverified");
    expect(textCheck("1,000", { hasTextLayer: true, text: "1,000 2,000 3,000" })).toBe("match");
    expect(textCheck("4,000", { hasTextLayer: true, text: "1,000 2,000 3,000" })).toBe("mismatch");
  });
});
