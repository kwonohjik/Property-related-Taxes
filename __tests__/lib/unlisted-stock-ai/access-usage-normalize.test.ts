/** PR-2a — 접근 게이트(D-1·D-5) · 사용량 합산 · 추출 결과 정규화(쪽 번호 되돌리기). */
import { describe, it, expect } from "vitest";
import { checkUnlistedStockAiAccess, isUnlistedStockAiEnabled } from "@/lib/unlisted-stock-ai/access-guard";
import { sumUsage } from "@/lib/unlisted-stock-ai/usage";
import { normalizeDocument } from "@/lib/unlisted-stock-ai/document-schemas";

describe("AG — 개발 서버 + UNLISTED_STOCK_AI_DEV=1만 연다", () => {
  it.each([
    ["development", true, true],
    ["development", false, false],
    ["production", true, false],
    ["test", true, false],
  ] as const)("%s · opt-in %s → %s", (env, optIn, ok) => {
    expect(checkUnlistedStockAiAccess(env, optIn).ok).toBe(ok);
  });
  it("화면 활성 = 키 + 게이트 · 1주택 opt-in 변수로는 열리지 않는다", () => {
    expect(isUnlistedStockAiEnabled({ NODE_ENV: "development", UNLISTED_STOCK_AI_DEV: "1", ANTHROPIC_API_KEY: "k" })).toBe(true);
    expect(isUnlistedStockAiEnabled({ NODE_ENV: "development", UNLISTED_STOCK_AI_DEV: "1" })).toBe(false);
    expect(isUnlistedStockAiEnabled({ NODE_ENV: "development", ONE_HOUSE_AI_DEV: "1", ANTHROPIC_API_KEY: "k" })).toBe(false);
  });
});

describe("US — 호출별 사용량 합산(V-2 실측 단가 기준)", () => {
  it("토큰 4종 합 · 금액 합 · 단가표 밖 모델은 금액 제외 + costPartial", () => {
    const u = sumUsage([
      { model: "claude-opus-5-5", usage: { input: 50, cacheRead: 0, cacheWrite: 33_406, output: 253 } },
      { model: "claude-opus-5-5", usage: { input: 54, cacheRead: 33_406, cacheWrite: 0, output: 320 } },
      { model: "other-model", usage: { input: 10, cacheRead: 0, cacheWrite: 0, output: 1 } },
    ]);
    expect(u).toMatchObject({ calls: 3, input: 114, cacheRead: 33_406, cacheWrite: 33_406, output: 574, costPartial: true });
    // (50·4 + 253·20 + 33,406·8)/1e6 + (54·4 + 320·20 + 33,406·0.2)/1e6
    expect(u.costUsd).toBeCloseTo(0.2725 + 0.0133, 3);
  });
});

describe("NM — 정규화: 잘린 PDF의 쪽 번호 → 파일 쪽 · 같은 코드 두 번이면 앞의 것", () => {
  it("form3 — 보낸 쪽 [4] → page 1이 4쪽 · 범위 밖은 0", () => {
    const d = normalizeDocument(
      "form3",
      {
        fiscalYearStart: "2024-01-01", fiscalYearEnd: "2024-12-31", corpName: "", bizNo: "",
        codes: [
          { code: "01", item: { amount: 1, quote: "1", page: 1 } },
          { code: "01", item: { amount: 2, quote: "2", page: 1 } },
          { code: "06", item: { amount: 3, quote: "3", page: 2 } },
        ],
      },
      { docKey: "form3:2024", fileIndex: 0, pages: [4] },
    );
    expect(d.kind).toBe("form3");
    if (d.kind !== "form3") return;
    expect(d.data.codes["01"]).toEqual({ amount: 1, quote: "1", page: 4 });
    expect(d.data.codes["06"]?.page).toBe(0);
  });
  it("bs — totals 목록 → 키, 행의 쪽도 되돌린다", () => {
    const d = normalizeDocument(
      "bs_valuation",
      {
        baseDate: "2025-03-20", corpName: "",
        lines: [{ section: "asset", account: "현금", amount: { amount: 5, quote: "5", page: 2 }, isContra: false, isSubtotal: false }],
        totals: [{ key: "totalAssets", amount: { amount: 5, quote: "5", page: 2 } }],
      },
      { docKey: "bs", fileIndex: 1, pages: [9, 10] },
    );
    if (d.kind !== "bs_valuation") throw new Error("kind");
    expect(d.data.totals.totalAssets?.page).toBe(10);
    expect(d.data.lines[0].amount.page).toBe(10);
  });
});
