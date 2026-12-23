/**
 * 증권거래세 Phase 2 — 연도별 탄력세율 매트릭스 anchor (A-01 ~ A-33, B-01 ~ B-02)
 *
 * Pre-Do anchor 정책 (memory feedback_pre_anchor_verification):
 *   A-28(2025-12-31 코스피 = 영세율+농특세, 무경고)·A-29(2026-01-01 코스피 = 신세율, 무경고)를
 *   Phase 1 코드(현행 단일 세율 + 2026-01-02 경고 경계) 기준으로 먼저 실패 확보 후 구현.
 *
 * 법령 근거 (전부 KoreanLaw applicable_law 행위시법 축자 검증, 2026-06-11):
 *   2021~2022 — 영 31290호(2021.1.1 시행) §5 단서: 코스피 8 / 3호 23. 법 §8① 단서: 비상장 43
 *   2023      — 영 33209호 §5 단서: 코스피 5 / 3호 20
 *   2024      — 〃 단서: 코스피 3 / 3호 18
 *   2025      — §5 본문(단서 만료): 코스피 영(0) / 3호 15
 *   2026.1.1~ — 영 36001호(2025.12.31 공포, 2026.1.1 시행): 코스피 5 / 3호 20
 *   코넥스 10 · 비상장(2023~) 35 · 농특세 §5①5호 15 — 전 구간 불변
 */

import { describe, it, expect } from "vitest";
import { calcSecuritiesTransactionTax } from "../../../lib/tax-engine/stock-transfer/securities-transaction-tax";
import { calculateStockTransferTaxAggregate } from "../../../lib/tax-engine/stock-transfer/stock-transfer-tax";
import type { StockTransferInput } from "../../../lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { STX_CUTOFF_DATE } from "../../../lib/tax-engine/data/securities-transaction-tax-rates";

const P = 100_000_000; // 공통 양도가액 1억

type Market = { marketType: "kospi" | "kosdaq" | "konex" | "unlisted" | "other_asset"; isKOTCTrading: boolean };
const KOSPI: Market = { marketType: "kospi", isKOTCTrading: false };
const KOSDAQ: Market = { marketType: "kosdaq", isKOTCTrading: false };
const KONEX: Market = { marketType: "konex", isKOTCTrading: false };
const KOTC: Market = { marketType: "unlisted", isKOTCTrading: true };
const UNLISTED: Market = { marketType: "unlisted", isKOTCTrading: false };

function calc(m: Market, dateStr: string | undefined, price = P) {
  return calcSecuritiesTransactionTax(
    { ...m, transferDate: dateStr ? new Date(dateStr) : undefined },
    price,
  );
}

// ============================================================
// A-01 ~ A-05: 2021 구간 (영 31290호 단서 — 8 / 23 / 10 / 23 / 43)
// ============================================================
describe("A-01~05: 2021 구간 5시장 (2021-06-15)", () => {
  it("A-01 코스피: 80,000 + 농특 150,000 = 230,000", () => {
    const r = calc(KOSPI, "2021-06-15");
    expect(r.securitiesTransactionTax).toBe(80_000);
    expect(r.agriculturalTax).toBe(150_000);
    expect(r.totalTax).toBe(230_000);
    expect(r.appliedRateNum).toBe(8);
    expect(r.warning).toBeUndefined();
  });
  it("A-02 코스닥: 230,000 (23/10000)", () => {
    const r = calc(KOSDAQ, "2021-06-15");
    expect(r.securitiesTransactionTax).toBe(230_000);
    expect(r.agriculturalTax).toBe(0);
    expect(r.totalTax).toBe(230_000);
  });
  it("A-03 코넥스: 100,000 (10/10000 불변)", () => {
    const r = calc(KONEX, "2021-06-15");
    expect(r.totalTax).toBe(100_000);
  });
  it("A-04 K-OTC: 230,000 (3호 나목 동률 — V-2 time_travel 구조 동일 확인)", () => {
    const r = calc(KOTC, "2021-06-15");
    expect(r.securitiesTransactionTax).toBe(230_000);
    expect(r.totalTax).toBe(230_000);
  });
  it("A-05 비상장: 430,000 (법 §8① 단서 43/10000)", () => {
    const r = calc(UNLISTED, "2021-06-15");
    expect(r.securitiesTransactionTax).toBe(430_000);
    expect(r.totalTax).toBe(430_000);
    expect(r.appliedRateNum).toBe(43);
  });
});

// ============================================================
// A-06 ~ A-10: 2023 구간 (5 / 20 / 10 / 20 / 35)
// ============================================================
describe("A-06~10: 2023 구간 5시장 (2023-06-15)", () => {
  it("A-06 코스피: 50,000 + 150,000 = 200,000", () => {
    const r = calc(KOSPI, "2023-06-15");
    expect(r.securitiesTransactionTax).toBe(50_000);
    expect(r.agriculturalTax).toBe(150_000);
    expect(r.totalTax).toBe(200_000);
  });
  it("A-07 코스닥: 200,000", () => {
    expect(calc(KOSDAQ, "2023-06-15").totalTax).toBe(200_000);
  });
  it("A-08 코넥스: 100,000", () => {
    expect(calc(KONEX, "2023-06-15").totalTax).toBe(100_000);
  });
  it("A-09 K-OTC: 200,000", () => {
    expect(calc(KOTC, "2023-06-15").totalTax).toBe(200_000);
  });
  it("A-10 비상장: 350,000 (한시 종료 — 본칙 35)", () => {
    expect(calc(UNLISTED, "2023-06-15").totalTax).toBe(350_000);
  });
});

// ============================================================
// A-11 ~ A-15: 2024 구간 (3 / 18 / 10 / 18 / 35)
// ============================================================
describe("A-11~15: 2024 구간 5시장 (2024-06-15)", () => {
  it("A-11 코스피: 30,000 + 150,000 = 180,000", () => {
    const r = calc(KOSPI, "2024-06-15");
    expect(r.securitiesTransactionTax).toBe(30_000);
    expect(r.agriculturalTax).toBe(150_000);
    expect(r.totalTax).toBe(180_000);
    expect(r.appliedRateNum).toBe(3);
  });
  it("A-12 코스닥: 180,000 (18/10000)", () => {
    expect(calc(KOSDAQ, "2024-06-15").totalTax).toBe(180_000);
  });
  it("A-13 코넥스: 100,000", () => {
    expect(calc(KONEX, "2024-06-15").totalTax).toBe(100_000);
  });
  it("A-14 K-OTC: 180,000", () => {
    expect(calc(KOTC, "2024-06-15").totalTax).toBe(180_000);
  });
  it("A-15 비상장: 350,000", () => {
    expect(calc(UNLISTED, "2024-06-15").totalTax).toBe(350_000);
  });
});

// ============================================================
// A-16 ~ A-20: 2025 구간 (0(영) / 15 / 10 / 15 / 35)
// 코스피 영세율 — 농특세법 §4 7호 단서(영세율 유가증권시장 = 농특세 과세)
// ============================================================
describe("A-16~20: 2025 구간 5시장 (2025-06-15)", () => {
  it("A-16 코스피: 영세율 0 + 농특세 150,000 = 150,000 (농특세만)", () => {
    const r = calc(KOSPI, "2025-06-15");
    expect(r.securitiesTransactionTax).toBe(0);
    expect(r.agriculturalTax).toBe(150_000);
    expect(r.totalTax).toBe(150_000);
    expect(r.appliedRateNum).toBe(0);
    expect(r.appliedAgriRateNum).toBe(15);
    expect(r.warning).toBeUndefined();
  });
  it("A-17 코스닥: 150,000 (15/10000)", () => {
    expect(calc(KOSDAQ, "2025-06-15").totalTax).toBe(150_000);
  });
  it("A-18 코넥스: 100,000", () => {
    expect(calc(KONEX, "2025-06-15").totalTax).toBe(100_000);
  });
  it("A-19 K-OTC: 150,000", () => {
    expect(calc(KOTC, "2025-06-15").totalTax).toBe(150_000);
  });
  it("A-20 비상장: 350,000", () => {
    expect(calc(UNLISTED, "2025-06-15").totalTax).toBe(350_000);
  });
});

// ============================================================
// A-21 ~ A-25: 현행 구간 (영 36001호, 2026.1.1 시행 — 5 / 20 / 10 / 20 / 35)
// Phase 1 STX-01~05와 동치
// ============================================================
describe("A-21~25: 현행 구간 5시장 (2026-06-15)", () => {
  it("A-21 코스피: 50,000 + 150,000 = 200,000", () => {
    const r = calc(KOSPI, "2026-06-15");
    expect(r.securitiesTransactionTax).toBe(50_000);
    expect(r.agriculturalTax).toBe(150_000);
    expect(r.totalTax).toBe(200_000);
  });
  it("A-22 코스닥: 200,000", () => {
    expect(calc(KOSDAQ, "2026-06-15").totalTax).toBe(200_000);
  });
  it("A-23 코넥스: 100,000", () => {
    expect(calc(KONEX, "2026-06-15").totalTax).toBe(100_000);
  });
  it("A-24 K-OTC: 200,000", () => {
    expect(calc(KOTC, "2026-06-15").totalTax).toBe(200_000);
  });
  it("A-25 비상장: 350,000", () => {
    expect(calc(UNLISTED, "2026-06-15").totalTax).toBe(350_000);
  });
});

// ============================================================
// A-26 ~ A-29: 구간 경계
// ============================================================
describe("A-26~29: 구간 경계", () => {
  it("A-26 2022-12-31 코스닥: 230,000 (2021 구간 말일)", () => {
    expect(calc(KOSDAQ, "2022-12-31").totalTax).toBe(230_000);
  });
  it("A-27 2023-01-01 코스닥: 200,000 (2023 구간 첫날)", () => {
    expect(calc(KOSDAQ, "2023-01-01").totalTax).toBe(200_000);
  });
  // ── Pre-Do 실패 확보 대상 (Phase 1: 현행 세율 50,000 + 경고) ──
  it("A-28 2025-12-31 코스피: 영세율 0 + 농특 150,000, 경고 없음 (Phase 1 STX-09 대체)", () => {
    const r = calc(KOSPI, "2025-12-31");
    expect(r.securitiesTransactionTax).toBe(0);
    expect(r.agriculturalTax).toBe(150_000);
    expect(r.totalTax).toBe(150_000);
    expect(r.warning).toBeUndefined();
  });
  // ── Pre-Do 실패 확보 대상 (Phase 1: 2026-01-02 경계라 경고 발생) ──
  it("A-29 2026-01-01 코스피: 신세율 50,000 + 150,000, 경고 없음 (영 36001호 시행 첫날)", () => {
    const r = calc(KOSPI, "2026-01-01");
    expect(r.securitiesTransactionTax).toBe(50_000);
    expect(r.agriculturalTax).toBe(150_000);
    expect(r.totalTax).toBe(200_000);
    expect(r.warning).toBeUndefined();
  });
});

// ============================================================
// A-30 ~ A-33: cutoff·미제공·기타자산
// ============================================================
describe("A-30~33: cutoff·미제공·기타자산", () => {
  /**
   * 2026-08-27 재산정 — 매트릭스 커버가 **2020-04-01 까지 확대**됐다.
   * 2020-12-31 은 이제 fallback 이 아니라 **당시 세율**(영 §5 1호 가목 1천분의 1)이 적용된다.
   * 사용자 제공 국세법령정보시스템 화면 2건(법 §8① 2020.4.1 시행본 · 시행령 §5)으로 확정.
   */
  it("A-30 2020-12-31 코스피: 당시 세율 10/10000 적용 + 경고 없음", () => {
    const r = calc(KOSPI, "2020-12-31");
    expect(r.securitiesTransactionTax).toBe(100_000);   // 1억 × 1천분의 1
    expect(r.agriculturalTax).toBe(150_000);            // 농특세 15/10000 — 전 구간 불변
    expect(r.warning).toBeUndefined();
  });
  it("A-30b 2020-04-01 경계(포함): 당시 세율 적용", () => {
    expect(calc(KOSPI, "2020-04-01").securitiesTransactionTax).toBe(100_000);
  });
  /**
   * 2026-09-14 재산정 — 커버가 **2017-04-01 까지 확대**됐다(영 제29788호 2019.6.3 시행 확정).
   * 2020-03-31 은 이제 fallback 이 아니라 **당시 세율**(영 §5 1호 가목 1천분의 1)이 적용된다.
   * 커버 밖 판정은 A-30g(2017-03-31)로 옮겼다.
   */
  it("A-30c 2020-03-31: 당시 세율 10/10000 적용 + 경고 없음 (영 29788호 구간 말일)", () => {
    const r = calc(KOSPI, "2020-03-31");
    expect(r.securitiesTransactionTax).toBe(100_000);
    expect(r.agriculturalTax).toBe(150_000);
    expect(r.warning).toBeUndefined();
  });
  /**
   * 2026-09-14(2차) 재산정 — 커버가 **2013-01-01 까지** 확대됐다(`kotcNum` 분리로 해소).
   * 2017-03-31 은 이제 당시 세율(영 §5 1호 1천분의 1.5)이 적용된다.
   * 커버 밖 판정은 A-30h(2012-12-31)로 옮겼다.
   */
  it("A-30g 2017-03-31: 당시 세율 15/10000 적용 + 경고 없음 (영 24697호 구간 말일)", () => {
    const r = calc(KOSPI, "2017-03-31");
    expect(r.securitiesTransactionTax).toBe(150_000);
    expect(r.warning).toBeUndefined();
  });
  it("A-30h 2012-12-31: **커버 밖** — 현행 세율 fallback + 미지원 경고", () => {
    const r = calc(KOSPI, "2012-12-31");
    expect(r.securitiesTransactionTax).toBe(50_000);
    expect(r.warning).toBeDefined();
    expect(r.warning).toContain("미지원");
  });
  /**
   * 🔴 STX-CUTOFF-SYNC — 경고 **문구의 날짜**가 실제 커버 시작일과 같은가.
   *
   * A-30c 는 「미지원」이라는 낱말만 봤다. 그래서 2026-08-27 커버가 2021-01-01 → 2020-04-01 로
   * 확대됐을 때 `WARNING_UNSUPPORTED_PERIOD` 의 날짜가 갱신되지 않은 것을 **아무도 못 잡았고**,
   * 지원되는 2020-04-01~12-31 구간을 「미지원」이라 고지하는 상태가 남았다(2026-09-12 발견).
   * 문구는 legal-codes 리터럴이라 컴파일러가 못 잡는다 — 이 anchor 가 유일한 게이트다.
   */
  it("STX-CUTOFF-SYNC: 경고 문구의 날짜 = STX_CUTOFF_DATE", () => {
    const r = calc(KOSPI, "2012-12-31");
    expect(r.warning).toContain(STX_CUTOFF_DATE);
  });
  it("A-30d 2020년 비상장: 법 §8① 1만분의 45", () => {
    // 1억 × 45/10000 = 450,000 (코스피 외 시장은 농특세 없음)
    const r = calc(UNLISTED, "2020-07-01");
    expect(r.securitiesTransactionTax).toBe(450_000);
    expect(r.agriculturalTax).toBe(0);
  });
  it("A-30e 2020년 코스닥·K-OTC: 영 §5 2호 1천분의 2.5", () => {
    expect(calc(KOSDAQ, "2020-07-01").securitiesTransactionTax).toBe(250_000);
    expect(calc(KOTC, "2020-07-01").securitiesTransactionTax).toBe(250_000);
  });
  it("A-30f 2020년 코넥스: 영 §5 1호 나목 1천분의 1", () => {
    expect(calc(KONEX, "2020-07-01").securitiesTransactionTax).toBe(100_000);
  });
  it("A-31 양도일 미제공: 현행 세율 + 경고 없음 (inline 미리보기 호환)", () => {
    const r = calc(KOSPI, undefined);
    expect(r.securitiesTransactionTax).toBe(50_000);
    expect(r.warning).toBeUndefined();
  });
  it("A-32 2021-01-15 코스닥: 230,000 (영 31290호 부칙 적용례 — 2021.1.1 양도분부터)", () => {
    expect(calc(KOSDAQ, "2021-01-15").totalTax).toBe(230_000);
  });
  it("A-33 기타자산은 구간별로 비상장과 같은 세액이다 (2021~2022 한시 43/10000 포함)", () => {
    for (const d of ["2016-06-15", "2022-06-15", "2023-06-15", "2026-02-26"]) {
      const other = calc({ marketType: "other_asset", isKOTCTrading: false }, d);
      const unlisted = calc({ marketType: "unlisted", isKOTCTrading: false }, d);
      expect(other.totalTax, d).toBe(unlisted.totalTax);
      expect(other.totalTax, d).toBeGreaterThan(0);
    }
  });
});

// ============================================================
// B-01 ~ B-02: 다자산 합산 echo (totalSecuritiesTransactionTax)
// ============================================================

function fullInput(overrides: Partial<StockTransferInput> = {}): StockTransferInput {
  return {
    marketType: "kospi",
    isMajorShareholder: true,
    selfShareRatio: 0.03,
    selfMarketCap: 0,
    isLargestShareholderGroup: false,
    combinedShareRatio: 0,
    combinedMarketCap: 0,
    priorYearEndDate: new Date("2025-12-31"),
    isQualifyingBlockShareholder: false,
    isHeavyRealEstateForRate: false,
    isHeavyRealEstateForValuation: false,
    isSmallMediumEnterprise: false,
    isMidsizeEnterprise: false,
    isListedSmallShareholder: false,
    isVentureCompany: false,
    isKOTCTrading: false,
    acquisitionDate: new Date("2024-01-01"),
    transferDate: new Date("2026-06-15"),
    shareCount: 1_000,
    totalIssuedShares: 1_000_000,
    acquisitionCause: "purchase",
    transferPriceMode: "actual",
    perShareTransferPrice: 100_000, // 양도가 100,000,000
    acquisitionMode: "actual",
    perShareAcquisitionPrice: 80_000,
    acquiredBeforeListing: false,
    tradingHaltAtTransfer: false,
    bookLost: false,
    expenseMode: "actual",
    actualExpenses: 0,
    filingType: "preliminary",
    filingDate: new Date("2026-08-31"),
    isElectronicFiling: false,
    filingViolation: "none",
    isFraudulent: false,
    isInternationalTransaction: false,
    realEstateGroupBasicDeductionUsed: 0,
    ...overrides,
  };
}

describe("B-01: 다자산 합산 echo — 코스피 1억 + 코스닥 1억 (aggregate, 2026-06-15)", () => {
  it("증권거래세분 250,000 / 농특세 150,000 / 합계 400,000", () => {
    const result = calculateStockTransferTaxAggregate(
      [fullInput(), fullInput({ marketType: "kosdaq" })],
      "aggregate",
    );
    // 코스피 50,000 + 코스닥 200,000 = 250,000 (이미 floor된 값의 단순합)
    expect(result.totalSecuritiesTransactionTax.securitiesTransactionTax).toBe(250_000);
    expect(result.totalSecuritiesTransactionTax.agriculturalTax).toBe(150_000);
    expect(result.totalSecuritiesTransactionTax.totalTax).toBe(400_000);
    // 종목별 echo도 보존
    expect(result.items[0].securitiesTransactionTax?.totalTax).toBe(200_000);
    expect(result.items[1].securitiesTransactionTax?.totalTax).toBe(200_000);
  });
});

describe("B-02: 다자산 합산 echo — K-OTC 중소 비과세 1천만 + 코스피 1억 (each_item)", () => {
  it("비과세 종목 echo 포함: 70,000 / 150,000 / 220,000", () => {
    const kotcExempt = fullInput({
      marketType: "unlisted",
      isKOTCTrading: true,
      isSmallMediumEnterprise: true,
      isListedSmallShareholder: true, // §94①3 나목 단서 — 소액주주 요건 (분류 조건 실측)
      isMajorShareholder: false,
      selfShareRatio: 0.001,
      perShareTransferPrice: 10_000, // 양도가 10,000,000
      perShareAcquisitionPrice: 8_000,
    });
    const result = calculateStockTransferTaxAggregate(
      [kotcExempt, fullInput()],
      "each_item",
    );
    // K-OTC 비과세(양도세 0)여도 증권거래세 echo는 발생: 10,000,000 × 20/10000 = 20,000
    expect(result.items[0].isExempt).toBe(true);
    expect(result.items[0].securitiesTransactionTax?.totalTax).toBe(20_000);
    // 합산: 20,000 + (50,000 + 150,000)
    expect(result.totalSecuritiesTransactionTax.securitiesTransactionTax).toBe(70_000);
    expect(result.totalSecuritiesTransactionTax.agriculturalTax).toBe(150_000);
    expect(result.totalSecuritiesTransactionTax.totalTax).toBe(220_000);
  });
});

// ============================================================
// A-34 ~ A-40: 2017.4.1~2020.3.31 확대 구간 (2026-09-14)
//
// 법령 근거 (KoreanLaw 축자 검증 2026-09-14):
//   영 제27843호 (2017.2.7 공포, 2017.4.1 시행) §5
//     1호 1천분의 1.5 = 유가증권시장
//     2호 1천분의 3   = 가목 코스닥 · 나목 코넥스 · 다목 K-OTC(협회 경유)
//   영 제29788호 (2019.5.28 공포, **2019.6.3 시행**) §5
//     1호 1천분의 1   = 가목 유가증권시장 · 나목 코넥스
//     2호 1천분의 2.5 = 가목 코스닥 · 나목 K-OTC
//     부칙 §2 적용례: "제5조의 개정규정은 이 영 시행 이후 주권을 양도하는 분부터 적용한다"
//     ⇒ 경계는 **양도일** 기준 2019.6.3 (A-36·A-37 이 고정)
//   법 §8① 1천분의 5 — [전문개정 2015.12.29] 제13628호. 2020.3.31까지 불변
//     (2015.12.29·2018.1.1·2019.9.16 세 버전 본문 축자 대조)
//
// 기대값은 법령 축자 숫자로만 계산한다 — 매트릭스 상수 재사용 금지(dual-오염 방지).
// ============================================================
describe("A-34~40: 2017.4.1~2020.3.31 구간", () => {
  it("A-34 2018-05-01 코스피: 1천분의 1.5 = 150,000 + 농특 150,000", () => {
    const r = calc(KOSPI, "2018-05-01");
    expect(r.securitiesTransactionTax).toBe(150_000);
    expect(r.agriculturalTax).toBe(150_000);
    expect(r.totalTax).toBe(300_000);
    expect(r.warning).toBeUndefined();
  });
  it("A-35 2018-05-01 코스닥·코넥스·K-OTC: 전부 1천분의 3 = 300,000", () => {
    expect(calc(KOSDAQ, "2018-05-01").securitiesTransactionTax).toBe(300_000);
    expect(calc(KONEX, "2018-05-01").securitiesTransactionTax).toBe(300_000);
    expect(calc(KOTC, "2018-05-01").securitiesTransactionTax).toBe(300_000);
  });
  it("A-35b 2018-05-01 비상장 장외: 법 §8① 1천분의 5 = 500,000, 농특 0", () => {
    const r = calc(UNLISTED, "2018-05-01");
    expect(r.securitiesTransactionTax).toBe(500_000);
    expect(r.agriculturalTax).toBe(0);
  });
  it("A-36 2019-06-02 경계(구 세율 말일): 코스피 150,000 · 코넥스 300,000", () => {
    expect(calc(KOSPI, "2019-06-02").securitiesTransactionTax).toBe(150_000);
    expect(calc(KONEX, "2019-06-02").securitiesTransactionTax).toBe(300_000);
  });
  it("A-37 2019-06-03 경계(영 29788호 시행 첫날): 코스피 100,000 · 코넥스 100,000", () => {
    expect(calc(KOSPI, "2019-06-03").securitiesTransactionTax).toBe(100_000);
    expect(calc(KONEX, "2019-06-03").securitiesTransactionTax).toBe(100_000);
  });
  it("A-38 2019-06-03 코스닥·K-OTC: 1천분의 2.5 = 250,000", () => {
    expect(calc(KOSDAQ, "2019-06-03").securitiesTransactionTax).toBe(250_000);
    expect(calc(KOTC, "2019-06-03").securitiesTransactionTax).toBe(250_000);
  });
  /**
   * 🔑 본법과 시행령의 경계가 **다른 날**이다 — 시행령 §5 는 2019.6.3, 법 §8① 은 2020.4.1.
   *    그래서 2019.6.3~2020.3.31 은 「신 탄력세율 + 구 본칙(1천분의 5)」 조합 구간이다.
   *    구간을 하나로 합치면 이 조합이 사라진다.
   */
  it("A-39 2020-03-31 비상장: 법 §8① 구 본칙 1천분의 5 = 500,000", () => {
    expect(calc(UNLISTED, "2020-03-31").securitiesTransactionTax).toBe(500_000);
  });
  it("A-40 2020-04-01 비상장: 법 §8① 신 본칙 1만분의 45 = 450,000", () => {
    expect(calc(UNLISTED, "2020-04-01").securitiesTransactionTax).toBe(450_000);
  });
  it("A-34b 2017-04-01 경계(커버 첫날): 코스피 150,000, 경고 없음", () => {
    const r = calc(KOSPI, "2017-04-01");
    expect(r.securitiesTransactionTax).toBe(150_000);
    expect(r.warning).toBeUndefined();
  });
});

// ============================================================
// A-41: 인용 호·목이 **그 구간에 실재한** 것인가
//
// 세율 값이 맞아도 인용이 틀리면 사용자에게 없는 조문을 보여준다 —
// 2018년 §5 에는 **3호가 없다**(2호 가·나·다목뿐). 현행 구조 상수를 그대로 붙이면
// 「§5 3호 가목」이 되는데, 값 anchor(A-35)는 그것을 보지 못한다.
// ============================================================
describe("A-41: 구간별 시행령 §5 호·목 인용", () => {
  it("A-41a 2018 코스닥 = §5 2호 가목 (3호 아님)", () => {
    const ref = calc(KOSDAQ, "2018-05-01").rateReference;
    expect(ref).toContain("§5 2호 가목");
    // ⚠️ 부분일치 함정 — refSuffix 의 「영 제2784**3호**」가 "3호"에 걸린다. §5 를 붙여 좁힌다.
    expect(ref).not.toContain("§5 3호");
  });
  it("A-41b 2018 코넥스 = §5 2호 나목 / K-OTC = §5 2호 다목", () => {
    expect(calc(KONEX, "2018-05-01").rateReference).toContain("§5 2호 나목");
    expect(calc(KOTC, "2018-05-01").rateReference).toContain("§5 2호 다목");
  });
  it("A-41c 2019-06-03 코스피 = §5 1호 가목 / 코넥스 = §5 1호 나목", () => {
    expect(calc(KOSPI, "2019-06-03").rateReference).toContain("§5 1호 가목");
    expect(calc(KONEX, "2019-06-03").rateReference).toContain("§5 1호 나목");
  });
  it("A-41d 현행(2026) 구간은 override 없이 현행 구조 인용 — 코스닥 §5 3호 가목", () => {
    expect(calc(KOSDAQ, "2026-03-01").rateReference).toContain("§5 3호 가목");
    expect(calc(KONEX, "2026-03-01").rateReference).toContain("§5 2호");
  });
});

// ============================================================
// A-50 ~ A-57: 2013.1.1~2017.3.31 확대 구간 (2026-09-14, kotcNum 분리)
//
// 법령 근거 (KoreanLaw 축자 검증 2026-09-14):
//   영 제21286호(2009.2.4 시행) = 영 제24364호(2013.2.15 시행) §5①
//     3호 유가증권시장 1천분의 1.5 · 4호 코스닥시장 1천분의 3 (1·2호 삭제)
//   영 제24641호(2013.6.28 시행) §5 — 항(①) 삭제, 1호 유가증권 1.5 / 2호 코스닥 3
//   영 제24697호(2013.8.29 시행) §5 — 2호에 **코넥스 신설**(코스닥과 같은 호, 3)
//   영 제27843호(2017.4.1 시행) §5 — 2호 **다목 K-OTC 신설**
//     부칙 §2: "제5조제2호다목의 개정규정은 이 영 시행 이후 주권을 양도하는 분부터 적용"
//     ⇒ 다목만 새로 들어온 것이 부칙에 명시 — 나머지 세율은 그 전부터 동일
//   법 §8① 1천분의 5 — 2013.1.1·2013.7.1·2013.8.29·2015.12.29 네 버전 본문 축자 대조
//   농특세법 §5①5호 1만분의 15 — 2013.7.1 시행본(제11127호) §5① 표 축자 확인
//
// 🔑 이 구간이 존재할 수 있는 이유가 **`kosdaqNum`/`kotcNum` 분리**다.
//    한 칸이던 시절에는 「코스닥 3 / K-OTC 본칙 5」를 표현할 수 없었다.
// ============================================================
describe("A-50~57: 2013.1.1~2017.3.31 구간", () => {
  it("A-50 2013-03-01 코스피: §5①3호 1천분의 1.5 = 150,000 + 농특 150,000", () => {
    const r = calc(KOSPI, "2013-03-01");
    expect(r.securitiesTransactionTax).toBe(150_000);
    expect(r.agriculturalTax).toBe(150_000);
    expect(r.warning).toBeUndefined();
  });
  it("A-51 2013-03-01 코스닥: §5①4호 1천분의 3 = 300,000", () => {
    expect(calc(KOSDAQ, "2013-03-01").securitiesTransactionTax).toBe(300_000);
  });
  /**
   * 🔑 필드 분리의 핵심 — 이 구간 K-OTC 는 §5 에 목이 **없어** 탄력세율 대상이 아니다.
   *    코스닥(300,000)과 **다른 값**이어야 한다. 한 칸이던 종전 구조로는 못 낸다.
   */
  it("A-52 2013-03-01 K-OTC: §5 목 없음 → 법 §8① 본칙 1천분의 5 = 500,000", () => {
    const r = calc(KOTC, "2013-03-01");
    expect(r.securitiesTransactionTax).toBe(500_000);
    expect(r.securitiesTransactionTax).not.toBe(calc(KOSDAQ, "2013-03-01").securitiesTransactionTax);
    expect(r.agriculturalTax).toBe(0);
  });
  it("A-53 2013-03-01 코넥스: §5 목 없음 → 법 §8① 본칙 = 500,000 (코넥스시장 2013.7.1 개장 전)", () => {
    expect(calc(KONEX, "2013-03-01").securitiesTransactionTax).toBe(500_000);
  });
  it("A-54 2013-01-01 경계(커버 첫날): 코스피 150,000, 경고 없음", () => {
    const r = calc(KOSPI, "2013-01-01");
    expect(r.securitiesTransactionTax).toBe(150_000);
    expect(r.warning).toBeUndefined();
  });
  /**
   * 코넥스 신설 경계 — 값이 갈리는 유일한 축이다(코스피·코스닥은 양쪽 같다).
   */
  it("A-55 2013-08-28 → 08-29 코넥스: 500,000(본칙) → 300,000(§5 2호 신설)", () => {
    expect(calc(KONEX, "2013-08-28").securitiesTransactionTax).toBe(500_000);
    expect(calc(KONEX, "2013-08-29").securitiesTransactionTax).toBe(300_000);
  });
  /**
   * K-OTC 신설 경계(영 27843호 부칙 §2 적용례 — 양도일 기준).
   */
  it("A-56 2017-03-31 → 04-01 K-OTC: 500,000(본칙) → 300,000(§5 2호 다목 신설)", () => {
    expect(calc(KOTC, "2017-03-31").securitiesTransactionTax).toBe(500_000);
    expect(calc(KOTC, "2017-04-01").securitiesTransactionTax).toBe(300_000);
  });
  it("A-57 2013~2017 구간 비상장·코스피 불변: 500,000 / 150,000", () => {
    for (const d of ["2013-06-27", "2013-06-28", "2013-08-29", "2015-05-01", "2017-03-31"]) {
      expect(calc(UNLISTED, d).securitiesTransactionTax).toBe(500_000);
      expect(calc(KOSPI, d).securitiesTransactionTax).toBe(150_000);
    }
  });
});

// ============================================================
// A-58: 2013 구간 인용 — 항(①)·호 구조가 세 번 바뀐다
// ============================================================
describe("A-58: 2013 구간 시행령 §5 항·호 인용", () => {
  it("A-58a 2013-03-01 코스피 = §5①3호 / 코스닥 = §5①4호", () => {
    expect(calc(KOSPI, "2013-03-01").rateReference).toContain("§5①3호");
    expect(calc(KOSDAQ, "2013-03-01").rateReference).toContain("§5①4호");
  });
  it("A-58b 2013-07-01 코스피 = §5 1호 (항 ① 없음)", () => {
    const ref = calc(KOSPI, "2013-07-01").rateReference;
    expect(ref).toContain("§5 1호");
    // ⚠️ 부분일치 함정 — 같은 문자열에 붙는 **농어촌특별세법 §5①5호**가 "§5①"에 걸린다.
    //    「시행령」을 붙여 증권거래세법 시행령 쪽으로 좁힌다.
    expect(ref).not.toContain("시행령 §5①");
  });
  it("A-58c 2013-03-01 K-OTC·코넥스 인용 = 법 §8① 본칙 (시행령 호 아님)", () => {
    expect(calc(KOTC, "2013-03-01").rateReference).toContain("§8① 본칙");
    expect(calc(KONEX, "2013-03-01").rateReference).toContain("§8① 본칙");
  });
  it("A-58d 2015-05-01 코넥스 = §5 2호 (코스닥과 같은 호) / K-OTC 는 여전히 본칙", () => {
    expect(calc(KONEX, "2015-05-01").rateReference).toContain("§5 2호");
    expect(calc(KOTC, "2015-05-01").rateReference).toContain("§8① 본칙");
  });
});
