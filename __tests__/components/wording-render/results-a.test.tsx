/**
 * 문구 미확인 31건 중 결과 화면 A — 재산세(14·15) · 1세대1주택 출처 줄(24) · AI 의견(12) · 주식 매매사례(13)
 */
import { describe, it, afterEach } from "vitest";
import { render, cleanup, waitFor } from "@testing-library/react";
import { PropertyTaxResultView } from "@/components/calc/results/PropertyTaxResultView";
import { INITIAL_FORM, buildPropertyTaxRequestBody } from "@/components/calc/property/shared";
import { propertyTaxInputSchema } from "@/lib/validators/property-input";
import { calculatePropertyTax } from "@/lib/tax-engine/property-tax";
import type { PropertyTaxInput } from "@/lib/tax-engine/types/property.types";
import { OneHouseJudgmentProvenanceLine } from "@/components/calc/results/transfer/OneHouseJudgmentProvenanceLine";
import { OneHouseAiOpinionView } from "@/components/calc/one-house/OneHouseAiOpinionView";
import { MarketSampleDetailCard } from "@/components/calc/results/MarketSampleDetailCard";
import type { OneHouseAiOpinionData } from "@/app/api/one-house-ai/opinion/route";
import { expectRendered } from "./_helpers";

afterEach(cleanup);

function baseResult() {
  // property-land-split-card.anchor.test.tsx 의 S-4 시료(공업 1,000㎡ · 바닥 100)를 그대로 쓴다
  const form = {
    ...INITIAL_FORM,
    objectType: "land",
    landTaxType: "separate_aggregate",
    saBuildingFloorArea: "100",
    saBuildingPermit: "yes",
    saBuildingStdValue: "500,000,000",
    publishedPrice: "1,000,000,000",
    saZoningDistrict: "industrial",
    saLandArea: "1000",
    otherSeparateAggregateValue: "0",
    otherComprehensiveValue: "0",
  } as typeof INITIAL_FORM;
  const parsed = propertyTaxInputSchema.safeParse(buildPropertyTaxRequestBody(form));
  if (!parsed.success) throw new Error("재산세 시료 입력이 Zod를 못 통과: " + JSON.stringify(parsed.error.issues).slice(0, 300));
  return calculatePropertyTax((parsed as { data: PropertyTaxInput }).data);
}

describe("결과 화면 A — 미확인 문구 렌더", () => {
  it("[14] 공유 지분 안분 — 안분 오차가 있으면 마지막 공유자 흡수 문장", () => {
    const r = {
      ...baseResult(),
      coOwnershipDistribution: {
        distributions: [
          { ownerId: "갑", shareRatio: 0.5, taxAmount: 100, totalAmount: 120 },
          { ownerId: "을", shareRatio: 0.5, taxAmount: 101, totalAmount: 121 },
        ],
        roundingDiff: 1,
      },
    };
    render(<PropertyTaxResultView result={r} />);
    expectRendered("원이 마지막 공유자에게 흡수됩니다 (절사 후 잔액 흡수 원칙).");
  });

  it("[15] 주택 건물·토지 소유자 분리 안분 — 잔액 토지분 흡수 문장", () => {
    const r = {
      ...baseResult(),
      taxpayerInfo: undefined,
      taxpayer: { type: "owner", name: "갑", legalBasis: "지방세법 §107", warnings: [] },
      houseSplitDistribution: {
        buildingOwner: "갑", buildingStdValue: 100_000_000, buildingTaxAmount: 10, buildingTotalAmount: 12,
        landOwner: "을", landStdValue: 200_000_000, landTaxAmount: 20, landTotalAmount: 24, buildingRatio: 1 / 3,
      },
    } as never;
    render(<PropertyTaxResultView result={r} />);
    expectRendered("건물분 비율 33.3% · 안분 잔액은 토지분에 흡수 (절사 후 잔액 흡수 원칙)");
  });

  it("[24] 1세대1주택 출처 줄 — 다주택 중과 메뉴에서 넘겨받은 경우", async () => {
    render(<OneHouseJudgmentProvenanceLine form={{ importedOneHouseFacts: {} as never, sourceJudgmentMenu: "surcharge" }} />);
    await waitFor(() =>
      expectRendered(
        "에서 넘겨받은 사실로 계산했습니다. 그 메뉴는 판정을 저장하지 않아 원본 판정과 대조하지 않습니다 — 계산기는 같은 계산 방식으로 다시 판정하므로, 이 화면의 계산 결과가 지금 입력의 결론입니다.",
      ),
    );
  });

  it("[12] AI 참고 의견 — 계산기 결론과 같은 방향", () => {
    const data = {
      opinion: { engineAgreement: "consistent", summary: "요약", points: [], factsToConfirm: [], caveats: [] },
      cards: [], citations: [], liveDocs: [], lawLookups: [], droppedCitations: [],
      model: "claude-opus-5-5", usage: { input: 1, cacheRead: 0, cacheWrite: 0, output: 1 },
    } as unknown as OneHouseAiOpinionData;
    render(<OneHouseAiOpinionView data={data} />);
    expectRendered("AI 참고 의견 — 계산기 결론과 같은 방향");
  });

  it("[13] 주식 매매사례가액 카드 — 개산공제·§97②2호 단서 비대상 문장", () => {
    render(
      <MarketSampleDetailCard
        detail={{ acquisitionApplied: true, acquisitionPerShare: 10_000, acquisitionDeltaDays: 10, acquisitionOverThreeMonths: false, warnings: [] }}
        shareCount={100}
      />,
    );
    expectRendered(
      "매매사례가액으로 취득가액을 산정하면 필요경비는 취득가액 + 취득 당시 기준시가 × 1%(개산공제) — 법 §97②2호 본문·영 §163⑥4. 실제 경비로 바꾸는 §97②2호 단서는 환산취득가액에만 적용되어 비대상입니다.",
    );
  });
});
