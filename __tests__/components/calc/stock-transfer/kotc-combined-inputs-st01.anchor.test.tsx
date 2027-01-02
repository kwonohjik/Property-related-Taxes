/**
 * @vitest-environment jsdom
 *
 * ST-01 ⑤·⑦ — K-OTC 중소·중견 과세 제외(§94①3 나목 단서 · 영 §157③)의 합산 입력과 결과 줄
 *
 * 기준: 지분율 4% 또는 시가총액 50억(2024.1.1.~). 합산은 최대주주가 아니어도 본다.
 */

import React from "react";
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup, screen, fireEvent } from "@testing-library/react";
import { validateAllSteps } from "@/lib/calc/stock-transfer-tax-validate";
import { computeShareRatioFromShares } from "@/components/calc/stock-transfer/MajorShareholderBlock";
import { MajorShareholderBlock } from "@/components/calc/stock-transfer/MajorShareholderBlock";
import { CompanyTypeBlock } from "@/components/calc/stock-transfer/CompanyTypeBlock";
import { MajorShareholderResultCard } from "@/components/calc/results/StockMajorShareholderResultCard";
import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";
import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";

afterEach(cleanup);

const form = (o: Partial<StockTransferFormData> = {}): StockTransferFormData => ({
  ...createInitialStockFormData(),
  marketType: "unlisted",
  isSmallMediumEnterprise: true,
  isKOTCTrading: true,
  priorYearEndDate: "2025-12-31",
  transferDate: "2026-05-20",
  selfShareRatio: "1",
  combinedShareRatio: "3",
  combinedMarketCap: "1000000000",
  ...o,
});

const renderBlock = (o: Partial<StockTransferFormData> = {}) =>
  render(<MajorShareholderBlock form={form(o)} onChange={() => {}} />);

const card = () => screen.queryByTestId("kotc-exclusion-inputs");
const modeRadios = () => document.querySelectorAll('input[name="combinedShareRatioMode"]');
const preview = () => screen.queryByTestId("kotc-exclusion-preview")?.textContent ?? null;

describe("ST-01 ⑤ — 합산 입력은 한 곳에만", () => {
  it("비상장은 토글 없이 합산 카드 하나 — 합산 범위 라벨·제목 (ST-03)", () => {
    renderBlock({ isLargestShareholderGroup: false });
    expect(card()).not.toBeNull();
    expect(card()!.textContent).toContain("K-OTC 과세 제외·대주주 판정 — 합산 (영 §157③)");
    expect(card()!.textContent).toContain("본인+직계존비속·배우자·경영지배관계 합산 지분율");
    expect(screen.queryByText("본인+특수관계인 합산 최대주주그룹 여부")).toBeNull();
    expect(modeRadios()).toHaveLength(2); // 라디오 한 벌
  });

  it("저장값에 토글이 켜져 있어도 카드는 하나다", () => {
    renderBlock({ isLargestShareholderGroup: true });
    expect(card()).not.toBeNull();
    expect(modeRadios()).toHaveLength(2);
    expect(preview()).not.toBeNull();
  });

  it("K-OTC 맥락이 아니면(대기업 비상장) K-OTC 카드·미리보기는 없고 합산 카드만 남는다", () => {
    renderBlock({ isSmallMediumEnterprise: false });
    expect(card()).toBeNull();
    expect(screen.getByTestId("aggregated-holding-inputs").textContent).toContain(
      "특수관계인 합산 (영 §167의8①2호)",
    );
    expect(modeRadios()).toHaveLength(2);
    expect(preview()).toBeNull();
  });

  it("미리보기 — 3%·10억은 대주주 아님, 4%면 과세 제외 미적용, 빈칸이면 없음", () => {
    renderBlock();
    expect(preview()).toContain(
      "합산 지분율 3% (기준 4%) · 합산 시가총액 1,000,000,000 (기준 5,000,000,000) → 대주주 아님",
    );
    cleanup();
    renderBlock({ combinedShareRatio: "4" });
    expect(preview()).toContain("합산 지분율 4% (기준 4%)");
    expect(preview()).toContain("대주주이므로 과세 제외 미적용");
    cleanup();
    renderBlock({ combinedMarketCap: "" });
    expect(preview()).toBeNull();
  });

  it("회사 분류 K-OTC 설명은 §157③ 대주주 기준 — 「소액주주」 토글 없음", () => {
    render(<CompanyTypeBlock form={form()} onChange={() => {}} />);
    const text = document.body.textContent ?? "";
    expect(text).toContain("영 §157③ 대주주가 아니면 과세하지 않습니다");
    expect(text).not.toContain("소액주주는 비과세");
    expect(text).not.toContain("소액주주 (대주주 아님)");
  });
});

describe("ST-01 ⑦ — 결과 카드 판정 줄", () => {
  const result = (kotc: boolean) =>
    ({
      taxCategory: "unlisted_non_major",
      isExempt: kotc,
      appliedThreshold: {
        marketType: "unlisted",
        priorYearEndDate: "2025-12-31",
        fromDate: "2024-01-01",
        shareRatio: 0.04,
        marketCap: 1_000_000_000,
        ...(kotc
          ? {
              kotcExclusion: {
                shareRatio: 0.01,
                marketCap: 2_000_000_000,
                ratioThreshold: 0.04,
                capThreshold: 5_000_000_000,
                isMajor: false,
              },
            }
          : {}),
      },
    }) as unknown as StockTransferResult;

  it("K-OTC 판정 줄과 「세율 판정:」 라벨", () => {
    render(<MajorShareholderResultCard result={result(true)} />);
    expect(screen.getByTestId("kotc-exclusion-result").textContent).toBe(
      "K-OTC 과세 제외 판정 (영 §157③): 합산 지분율 1% (기준 4%) · 합산 시가총액 2,000,000,000 (기준 5,000,000,000) → 대주주 아님",
    );
    expect(document.body.textContent).toContain("세율 판정:");
  });

  it("판정 echo가 없으면 종전 「판정:」 그대로 (짝)", () => {
    render(<MajorShareholderResultCard result={result(false)} />);
    expect(screen.queryByTestId("kotc-exclusion-result")).toBeNull();
    expect(document.body.textContent).toContain("판정:");
    expect(document.body.textContent).not.toContain("세율 판정:");
  });
});

describe("합산 비율이 화면과 전송값에서 갈리지 않는다", () => {
  /** 실제 폼처럼 patch를 이어 붙이는 블록 */
  function Live({ init, onForm }: { init: StockTransferFormData; onForm: (f: StockTransferFormData) => void }) {
    const [f, setF] = React.useState(init);
    const change = (p: Partial<StockTransferFormData>) => {
      const next = { ...f, ...p };
      setF(next);
      onForm(next);
    };
    return <MajorShareholderBlock form={f} onChange={change} />;
  }
  const pick = (name: string, v: string) =>
    fireEvent.click(document.querySelector(`input[name="${name}"][value="${v}"]`)!);

  it.each([
    ["combinedShareRatioMode", "combinedShareRatio", "combinedOwnedShares"],
    ["selfShareRatioMode", "selfShareRatio", "selfOwnedShares"],
  ] as const)("%s — 직접 입력 1%% 뒤 「주식수로 계산」으로 바꾸면 주식수에서 30%%를 다시 산출한다", (mode, ratio, owned) => {
    const init = form({ totalIssuedShares: "1000000", [mode]: "direct", [ratio]: "1", [owned]: "300000" });
    let last = init;
    render(<Live init={init} onForm={(f) => (last = f)} />);
    pick(mode, "shares");
    expect(last[ratio]).toBe("30.0000");
    if (ratio === "combinedShareRatio") expect(preview()).toContain("합산 지분율 30% (기준 4%)");
  });

  it("4%에 못 미치는 주식수는 4%로 올리지 않는다 — 399,996 ÷ 10,000,000 = 3.99996%", () => {
    expect(computeShareRatioFromShares("399996", "10000000")).toBe("3.9999");
    expect(computeShareRatioFromShares("400000", "10000000")).toBe("4.0000");
  });
});

describe("판정이 필요 없는 주식에는 합산 값을 묻지 않는다", () => {
  const asked = (o: Partial<StockTransferFormData>) =>
    validateAllSteps(form({ combinedShareRatio: "", combinedMarketCap: "", ...o }))
      .map((e) => e.field)
      .filter((x) => x.startsWith("combined"));

  it("대조군 — K-OTC 중소기업은 두 값을 요구한다", () => {
    expect(asked({})).toEqual(["combinedShareRatio", "combinedMarketCap"]);
  });

  it("2017-12-31 양도(단서 시행 전) — 과세 제외 판정은 없지만 비상장이라 대주주 합산 값은 요구한다 (ST-03)", () => {
    const o = { transferDate: "2017-12-31", priorYearEndDate: "2016-12-31" };
    expect(asked(o)).toEqual(["combinedShareRatio", "combinedMarketCap"]);
    renderBlock(o);
    expect(preview()).toBeNull();
  });

  it.each([["부동산과다보유법인(§94①4 라목)", { isHeavyRealEstateForRate: true }]])("%s", (_, o) => {
    expect(asked(o)).toEqual([]);
    renderBlock(o);
    expect(card()).toBeNull();
    expect(preview()).toBeNull();
  });
});

it("벤처기업 비과세로 세액이 0이면 그 사실을 판정 줄에 함께 적는다", () => {
  const result = (exemptReason?: string) =>
    ({
      taxCategory: "unlisted_non_major",
      isExempt: !!exemptReason,
      exemptReason,
      appliedThreshold: {
        shareRatio: 0.04,
        marketCap: 4_000_000_000,
        marketType: "unlisted",
        priorYearEndDate: "2025-12-31",
        fromDate: "2024-01-01",
        kotcExclusion: { shareRatio: 0.045, marketCap: 100_000_000, ratioThreshold: 0.04, capThreshold: 5_000_000_000, isMajor: true },
      },
    }) as unknown as StockTransferResult;
  render(<MajorShareholderResultCard result={result("kotc_venture")} />);
  expect(screen.getByTestId("kotc-exclusion-result").textContent).toContain("벤처기업 비과세(조세특례제한법 §14①7호)는 따로 적용");
  cleanup();
  render(<MajorShareholderResultCard result={result()} />);
  expect(screen.getByTestId("kotc-exclusion-result").textContent).not.toContain("벤처기업 비과세");
});
