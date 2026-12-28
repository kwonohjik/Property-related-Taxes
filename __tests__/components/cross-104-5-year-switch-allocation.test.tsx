/**
 * @vitest-environment jsdom
 *
 * RO2612 r2-aux-results-09 — §104⑤ 합산 화면에서 과세기간을 바꾸면 이전 연도의
 * 「양도차손을 통산했습니다」·「기본공제를 다시 배분했습니다」 카드(allocation)도 사라진다.
 *
 * 종전: 연도 버튼이 year·reId·oaId·result만 지우고 allocation을 남겨, 새 연도에서 아직 이력을
 * 고르지 않았는데도 이전 연도 자산의 통산 행·배분 결과가 화면·인쇄에 남았다.
 */
import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import type { CrossCandidate } from "@/lib/calc/cross-104-5-history";
import type { AllocationOutcome } from "@/lib/calc/cross-104-5-allocation";
import type { CrossCalcResponse } from "@/lib/calc/cross-104-5-api";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/lib/storage/calculation-repository", () => ({
  calculationRepository: { list: () => Promise.resolve([]) },
}));

function candidate(id: string, taxYear: number): CrossCandidate {
  return {
    record: {
      id,
      title: id,
      createdAt: "2025-06-01T00:00:00.000Z",
      resultData: {},
    },
    taxYear,
    extract: { ok: true, side: {} },
  } as unknown as CrossCandidate;
}

// 이력 2개 연도(2024·2025) — 연도마다 부동산·기타자산 1건씩. 기본공제 중복이 있어 「배분 조정하여 계산」이 뜬다.
vi.mock("@/lib/calc/cross-104-5-history", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/calc/cross-104-5-history")>();
  return {
    ...actual,
    buildRealEstateCandidates: () => [
      candidate("re-2024", 2024),
      candidate("re-2025", 2025),
    ],
    buildOtherAssetCandidates: () => [
      candidate("oa-2024", 2024),
      candidate("oa-2025", 2025),
    ],
    detectBasicDeductionOverlap: () => ({
      total: 5_000_000,
      exceeded: true,
      excess: 2_500_000,
    }),
  };
});

// vi.mock 팩토리는 파일 맨 위로 끌어올려지므로 픽스처도 vi.hoisted로 올린다.
const { CROSS } = vi.hoisted(() => ({
  CROSS: {
    input: {
      totalTaxBase: 300_000_000,
      realEstateClause1TaxBase: 100_000_000,
      otherAssetClause1TaxBase: 50_000_000,
      clause8TaxBase: 0,
      clause9TaxBase: 0,
      otherClausesTax: 0,
    },
    clause1Tax: 10_000_000,
    clause2Tax: 12_000_000,
    applied: "clause2",
    calculatedTax: 12_000_000,
    merged1Tax: 31_000_000,
    separate1Tax: 30_000_000,
    merge89Applied: true,
    merged89Tax: 0,
    separate89Tax: 0,
    currentSum: 11_000_000,
    difference: 1_000_000,
  } as unknown as CrossCalcResponse,
}));

vi.mock("@/lib/calc/cross-104-5-allocation", () => {
  const best = {
    side: "real_estate",
    realEstate: { reductionAmount: 0 },
    otherAsset: {},
    cross: CROSS,
  };
  const outcome = {
    best,
    candidates: [best],
    failures: [],
    outsideBasicDeduction: { used: 0, saved: { realEstate: 0, otherAsset: 0 }, consistent: true },
    crossLoss: {
      appliedAcrossEngines: true,
      assets: [
        {
          source: "real_estate",
          id: "p1",
          label: "토지",
          income: 1_000,
          incomeAfterOffset: 0,
          absorbed: 1_000,
        },
      ],
      unusedLoss: 0,
    },
  } as unknown as AllocationOutcome;
  return { pickBestAllocation: () => Promise.resolve(outcome) };
});

import Cross1045Client from "@/app/calc/cross-104-5/Cross1045Client";

describe("§104⑤ 합산 — r2-aux-results-09 과세기간 전환 시 allocation 초기화", () => {
  it("2025년에서 배분·통산 카드를 띄운 뒤 2024년을 누르면 두 카드가 사라진다", async () => {
    render(<Cross1045Client />);
    fireEvent.click(await screen.findByRole("button", { name: "2025년" }));
    for (const radio of screen.getAllByRole("radio")) fireEvent.click(radio);
    fireEvent.click(screen.getByRole("button", { name: "배분 조정하여 계산" }));

    expect(
      await screen.findByText("기본공제를 다시 배분했습니다"),
    ).toBeTruthy();
    expect(screen.getByText("양도차손을 통산했습니다")).toBeTruthy();
    expect(
      within(screen.getByTestId("cross-loss-offset-table")).getByText(
        /차손 1,000 공제/,
      ),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "2024년" }));
    expect(screen.queryByText("기본공제를 다시 배분했습니다")).toBeNull();
    expect(screen.queryByText("양도차손을 통산했습니다")).toBeNull();
    expect(screen.queryByTestId("cross-loss-offset-table")).toBeNull();
  });
});
