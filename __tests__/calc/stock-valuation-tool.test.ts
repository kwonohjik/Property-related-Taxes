/**
 * 주식 평가 독립 도구 — resultData 빌더 anchor.
 *
 * 검증: category별 평가대상회사·주식수 추출 분기 + 평가액(엔진 단일 진실) + 합계 + 0원 제외.
 * Plan: docs/00-pm/stock-valuation-tool.plan.md
 */

import { describe, it, expect } from "vitest";
import {
  buildStockValuationResult,
  extractCompanyName,
  extractShares,
} from "@/lib/calc/stock-valuation-tool";
import { validateListedStockBesshi } from "@/lib/calc/inheritance-validate";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import { SME_REASON_LARGE_SIZE_MESSAGE } from "@/lib/tax-engine/property-valuation/max-shareholder-premium-era";
import { MAX_SHAREHOLDER_OVER_50_REQUIRED_MESSAGE } from "@/lib/tax-engine/property-valuation/max-shareholder-premium-era";
import { PREMIUM_BEFORE_1997_MESSAGE } from "@/lib/tax-engine/property-valuation/max-shareholder-premium-era";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

describe("주식 평가 도구 resultData 빌더", () => {
  it("상장주식 — 종가평균 × 주식수 (§63①1가), 회사명 companyName 우선", () => {
    const item: EstateItem = {
      id: "L1",
      name: "삼성",
      category: "listed_stock",
      companyName: "삼성전자",
      listedStockAvgPrice: 10_000,
      listedStockShares: 100,
    };
    expect(extractCompanyName(item)).toBe("삼성전자");
    expect(extractShares(item)).toBe(100);

    const r = buildStockValuationResult([item], "2026-06-01");
    expect(r.items).toHaveLength(1);
    expect(r.items[0].valuationAmount).toBe(1_000_000); // 10,000 × 100
    expect(r.items[0].companyName).toBe("삼성전자");
    expect(r.items[0].shares).toBe(100);
    expect(r.totalValuationAmount).toBe(1_000_000);
    expect(r.valuationDate).toBe("2026-06-01");
  });

  it("상장주식 — companyName 없으면 name fallback", () => {
    const item: EstateItem = {
      id: "L2",
      name: "내회사",
      category: "listed_stock",
      listedStockAvgPrice: 5_000,
      listedStockShares: 10,
    };
    expect(extractCompanyName(item)).toBe("내회사");
  });

  it("비상장주식 V2(정식) — corpName·V2 ownedShares 추출 (name보다 corpName 우선)", () => {
    const item: EstateItem = {
      id: "U2",
      name: "백업명칭",
      category: "unlisted_stock",
      unlistedValuationMode: "formal",
      // 추출 분기 검증용 — corpName·ownedShares만 읽음 (전체 V2 평가 불요)
      unlistedStockValuationV2: {
        corpName: "정식법인",
        ownedShares: 500,
        totalShares: 1_000,
      } as UnlistedStockValuationInput,
    };
    expect(extractCompanyName(item)).toBe("정식법인");
    expect(extractShares(item)).toBe(500);
  });

  it("빈 평가기준일 — 상장주식은 자기 종가평균으로 계산(날짜 무관), valuationDate echo 빈값", () => {
    const item: EstateItem = {
      id: "L1",
      name: "A",
      category: "listed_stock",
      listedStockAvgPrice: 10_000,
      listedStockShares: 100,
    };
    const r = buildStockValuationResult([item], "");
    expect(r.valuationDate).toBe("");
    expect(r.items).toHaveLength(1);
    expect(r.items[0].valuationAmount).toBe(1_000_000);
  });

  it("비상장주식 V1(간편) — name·ownedShares 추출, 평가액 > 0", () => {
    const item: EstateItem = {
      id: "U1",
      name: "비상장A",
      category: "unlisted_stock",
      unlistedStockData: {
        totalShares: 100_000,
        ownedShares: 10_000,
        weightedNetIncome: 200_000_000,
        netAssetValue: 500_000_000,
        capitalizationRate: 0.1,
      },
    };
    expect(extractCompanyName(item)).toBe("비상장A");
    expect(extractShares(item)).toBe(10_000);
    const r = buildStockValuationResult([item], "2026-06-01");
    expect(r.items).toHaveLength(1);
    expect(r.items[0].valuationAmount).toBeGreaterThan(0);
  });

  it("평가액 0(미입력) 종목은 결과·합계에서 제외", () => {
    const filled: EstateItem = {
      id: "L1",
      name: "A",
      category: "listed_stock",
      listedStockAvgPrice: 10_000,
      listedStockShares: 100,
    };
    const empty: EstateItem = {
      id: "L2",
      name: "B",
      category: "listed_stock",
      // avg/shares 미입력 → 평가액 0
    };
    const r = buildStockValuationResult([filled, empty], "2026-06-01");
    expect(r.items).toHaveLength(1);
    expect(r.items[0].id).toBe("L1");
    expect(r.totalValuationAmount).toBe(1_000_000);
  });

  it("합계 — 상장 + 비상장 V1 누적", () => {
    const listed: EstateItem = {
      id: "L1",
      name: "A",
      category: "listed_stock",
      listedStockAvgPrice: 10_000,
      listedStockShares: 100,
    };
    const unlisted: EstateItem = {
      id: "U1",
      name: "B",
      category: "unlisted_stock",
      unlistedStockData: {
        totalShares: 100_000,
        ownedShares: 10_000,
        weightedNetIncome: 200_000_000,
        netAssetValue: 500_000_000,
        capitalizationRate: 0.1,
      },
    };
    const r = buildStockValuationResult([listed, unlisted], "2026-06-01");
    expect(r.items).toHaveLength(2);
    expect(r.totalValuationAmount).toBe(
      r.items[0].valuationAmount + r.items[1].valuationAmount,
    );
  });

  /**
   * U-04: 「9호(중소·중견기업) + 일반기업」은 상속·증여 ⑧·⑫가 계산 전에 막는다.
   * 도구는 클라이언트 전용이라 그 차단이 닿지 않아 할증 0 → 20%(500,000,000 → 600,000,000)로 조용히 바뀌었다.
   */
  it("🔑 상장 최대주주 9호 + 일반기업 → 평가하지 않고 오류 (같은 술어·문구)", () => {
    const bad: EstateItem = {
      id: "L9",
      name: "대기업주",
      category: "listed_stock",
      listedStockAvgPrice: 50_000,
      listedStockShares: 10_000,
      isMaxShareholder: true,
      companySize: "large",
      premiumExclusionReason: "small_medium_enterprise",
    };
    const r = buildStockValuationResult([bad], "2025-06-30");
    expect(r.items).toEqual([]);
    expect(r.totalValuationAmount).toBe(0);
    expect(r.errors).toEqual([{ id: "L9", message: `자산 "대기업주" — ${SME_REASON_LARGE_SIZE_MESSAGE}` }]);

    // 9호 + 중견은 평가한다 (엔진이 날짜로 판정 — 2025년이면 배제 500,000,000)
    const ok = buildStockValuationResult([{ ...bad, companySize: "medium" }], "2025-06-30");
    expect(ok.errors).toEqual([]);
    expect(ok.totalValuationAmount).toBe(500_000_000);
  });

  it("비상장 간편평가 모드에 숨은 V2(9호 + 일반기업)는 평가에 쓰이지 않으므로 막지 않는다", () => {
    const item = {
      id: "U9",
      name: "간편",
      category: "unlisted_stock",
      unlistedValuationMode: "simple",
      unlistedStockData: { totalShares: 100_000, ownedShares: 10_000, weightedNetIncome: 200_000_000, netAssetValue: 500_000_000, capitalizationRate: 0.1 },
      unlistedStockValuationV2: { isMaxShareholder: true, companySize: "large", premiumExclusionReason: "small_medium_enterprise" },
    } as unknown as EstateItem;
    const r = buildStockValuationResult([item], "2026-06-01");
    expect(r.errors).toEqual([]);
    expect(r.items).toHaveLength(1);
  });

  it("비상장 정식평가 V2 9호 + 일반기업 → 오류", () => {
    const item = {
      id: "U8",
      name: "정식",
      category: "unlisted_stock",
      unlistedValuationMode: "formal",
      unlistedStockValuationV2: { isMaxShareholder: true, companySize: "large", premiumExclusionReason: "small_medium_enterprise" },
    } as unknown as EstateItem;
    const r = buildStockValuationResult([item], "2026-06-01");
    expect(r.errors).toEqual([{ id: "U8", message: `비상장주식 "정식" — ${SME_REASON_LARGE_SIZE_MESSAGE}` }]);
    expect(r.items).toEqual([]);
  });
});

// 14지점 점검 FAIL(도구 V2 경로) — 상속·증여 ⑧(validateUnlistedStockV2)과 같은 §63③ 연혁 입력 차단
describe("주식 평가 도구 — §63②3호 신주 배당차액 입력 (시행규칙 §18②)", () => {
  const NEW_SHARE: EstateItem = {
    id: "N1",
    name: "증자 신주",
    category: "listed_stock",
    listedStockAvgPrice: 50_000,
    listedStockShares: 100,
    isCapitalIncreaseUnlistedShare: true,
    faceValuePerShare: 5_000,
    priorDividendRate: 0.05,
    dividendFiscalYearStartDate: "2022-01-01",
    dividendBaseDate: "2022-07-01",
  };

  it("입력이 갖춰지면 (50,000 − 123) × 100주 = 4,987,700", () => {
    const r = buildStockValuationResult([NEW_SHARE], "2022-09-30");
    expect(r.errors).toEqual([]);
    expect(r.totalValuationAmount).toBe(4_987_700);
  });

  it("🔑 사업연도개시일이 없으면 합계에서 조용히 빠지지 않고 오류로 보인다 (⑧과 같은 술어·문구)", () => {
    const r = buildStockValuationResult([{ ...NEW_SHARE, dividendFiscalYearStartDate: undefined }], "2022-09-30");
    expect(r.items).toEqual([]);
    expect(r.totalValuationAmount).toBe(0);
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0].id).toBe("N1");
    expect(r.errors[0].message).toBe(
      validateListedStockBesshi({ ...NEW_SHARE, dividendFiscalYearStartDate: undefined }, "2022-09-30"),
    );
    expect(r.errors[0].message).toContain("사업연도개시일");
  });

  it("단서 ON이면 배당차액 없이 가목 평가액 (5,000,000)", () => {
    const r = buildStockValuationResult(
      [{ ...NEW_SHARE, dividendFiscalYearStartDate: undefined, dividendBaseDate: undefined, dividendBaseDateSameAsListed: true }],
      "2022-09-30",
    );
    expect(r.errors).toEqual([]);
    expect(r.totalValuationAmount).toBe(5_000_000);
  });
});

describe("주식 평가 도구 — 비상장 정식평가(V2) §63③ 평가기준일별 연혁 입력", () => {
  const formal = (v2: Record<string, unknown>) =>
    ({ id: "V", name: "정식", category: "unlisted_stock", unlistedValuationMode: "formal", unlistedStockValuationV2: v2 }) as unknown as EstateItem;

  it("도구 평가기준일 2018-05-01 + 최대주주 + 대기업 + 50% 미선택 → 오류", () => {
    const r = buildStockValuationResult([formal({ isMaxShareholder: true, companySize: "large" })], "2018-05-01");
    expect(r.errors).toEqual([{ id: "V", message: `비상장주식 "정식" — ${MAX_SHAREHOLDER_OVER_50_REQUIRED_MESSAGE}` }]);
    expect(r.items).toEqual([]);
  });

  it("V2 evaluationDate(2018) 우선 — 도구 날짜가 2026이어도 50% 미선택이면 오류", () => {
    const r = buildStockValuationResult(
      [formal({ isMaxShareholder: true, companySize: "large", evaluationDate: "2018-05-01" })],
      "2026-06-01",
    );
    expect(r.errors[0]?.message).toBe(`비상장주식 "정식" — ${MAX_SHAREHOLDER_OVER_50_REQUIRED_MESSAGE}`);
  });

  it("1996-12-31 → 1997 전 차단", () => {
    const r = buildStockValuationResult([formal({ isMaxShareholder: true, companySize: "large" })], "1996-12-31");
    expect(r.errors[0]?.message).toBe(`비상장주식 "정식" — ${PREMIUM_BEFORE_1997_MESSAGE}`);
  });

  it("50% 선택했거나 2020 이후면 연혁 오류 없음", () => {
    const ok1 = buildStockValuationResult([formal({ isMaxShareholder: true, companySize: "large", isMaxShareholderOver50: false })], "2018-05-01");
    const ok2 = buildStockValuationResult([formal({ isMaxShareholder: true, companySize: "large" })], "2020-01-01");
    for (const r of [ok1, ok2]) expect(r.errors.some((e) => e.message.includes("50"))).toBe(false);
  });
});

// 1997~1999 확인 필요 고지가 도구 화면에서 빠지던 결함 · 평가 전용 도구의 `자산 ""` 문구
describe("주식 평가 도구 — 엔진 고지·오류 문구 종목명", () => {
  const listed = (over: Partial<EstateItem>): EstateItem => ({
    id: "L",
    name: "",
    category: "listed_stock",
    listedStockAvgPrice: 8_452,
    listedStockShares: 100,
    ...over,
  });

  it("🔑 1998 상장 최대주주 → 10%(929,700) + 「평가기준일 전 3개월」 확인 필요 고지", () => {
    const r = buildStockValuationResult([listed({ isMaxShareholder: true, companyName: "향기전자" })], "1998-06-01");
    expect(r.totalValuationAmount).toBe(929_700);
    expect(r.notices).toHaveLength(1);
    expect(r.notices[0].companyName).toBe("향기전자");
    expect(r.notices[0].messages.some((m) => m.includes("「평가기준일 전 3개월」"))).toBe(true);
    expect(r.notices[0].messages.some((m) => m.includes("일률 100분의 10"))).toBe(true);
  });

  it("최대주주 아닌 2026 상장 → 고지 없음", () => {
    const r = buildStockValuationResult([listed({ companyName: "향기전자" })], "2026-06-01");
    expect(r.totalValuationAmount).toBe(845_200);
    expect(r.notices).toEqual([]);
  });

  it("간편평가(V1) → §54 연혁 고지 (결과 화면 간편 평가조서와 같은 목록)", () => {
    const v1 = {
      id: "U",
      name: "간편",
      category: "unlisted_stock",
      unlistedStockData: { totalShares: 100_000, ownedShares: 10_000, weightedNetIncome: 200_000_000, netAssetValue: 500_000_000, capitalizationRate: 0.1 },
    } as unknown as EstateItem;
    const r = buildStockValuationResult([v1], "2016-06-01");
    expect(r.notices[0]?.messages.some((m) => m.includes("2017.4.1. 전"))).toBe(true);
  });

  it("🔑 1996 이름 없는 상장 → 오류 문구가 평가대상회사명(없으면 「상장법인」) — 빈 따옴표 없음", () => {
    const blocked = (over: Partial<EstateItem>) =>
      buildStockValuationResult([listed({ isMaxShareholder: true, ...over })], "1996-12-31").errors[0]?.message;
    expect(blocked({})).toBe(`자산 "상장법인" — ${PREMIUM_BEFORE_1997_MESSAGE}`);
    expect(blocked({ companyName: "향기전자" })).toBe(`자산 "향기전자" — ${PREMIUM_BEFORE_1997_MESSAGE}`);
    expect(blocked({ name: "재산명", companyName: "향기전자" })).toBe(`자산 "재산명" — ${PREMIUM_BEFORE_1997_MESSAGE}`);
  });
});
