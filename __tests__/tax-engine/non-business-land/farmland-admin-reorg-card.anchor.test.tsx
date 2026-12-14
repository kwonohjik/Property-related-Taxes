// @vitest-environment jsdom
/**
 * ⑦ 결과 카드 — 경작개시 당시 행정구역으로 연접 인정된 재촌의 근거 문구 (소령 §153③ 본문 괄호).
 * 계획서: docs/00-pm/nbl-farmland-admin-reorg-adjacency.plan.md §4.3
 */
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { NonBusinessLandResultCard } from "@/components/calc/NonBusinessLandResultCard";
import { buildNblEngineInput } from "@/lib/calc/non-business-land-request";
import { judgeNonBusinessLand, DEFAULT_NON_BUSINESS_LAND_RULES } from "@/lib/tax-engine/non-business-land";

const raw = (residenceCode: string, residenceName: string) => ({
  nblUseDetailedJudgment: true,
  nblLandType: "farmland",
  nblZoneType: "agriculture_forest",
  nblLandSigunguCode: "41570", // 김포시
  acquisitionArea: "500",
  acquisitionDate: "2015-01-01",
  transferDate: "2026-12-14",
  nblFarmingSelf: true,
  nblBusinessUsePeriods: [{ startDate: "2015-01-01", endDate: "2026-06-30", usageType: "자경" }],
  nblResidenceHistories: [
    { sigunguCode: residenceCode, sigunguName: residenceName, startDate: "2015-01-01", endDate: "2026-06-30", hasResidentRegistration: true },
  ],
});

describe("[REORG-CARD] 재촌 인정 근거 문구", () => {
  it("C-1 개편 덕분의 연접 — 경작개시 당시 행정구역 기준임을 밝힌다", () => {
    const input = buildNblEngineInput(raw("28275", "인천 서해구") as never);
    const judgment = judgeNonBusinessLand(input!, DEFAULT_NON_BUSINESS_LAND_RULES);
    const { container } = render(<NonBusinessLandResultCard judgment={judgment} />);
    expect(container.textContent).toMatch(/경작개시 당시 행정구역으로는 농지와 연접한 시·군·구 거주/);
    expect(container.textContent).toMatch(/행정구역 개편으로 연접하지 않게 된 지역 포함/);
  });

  it("C-2 현행 연접 — 기존 문구 그대로(개편 문구 없음)", () => {
    const input = buildNblEngineInput(raw("28290", "인천 검단구") as never);
    const judgment = judgeNonBusinessLand(input!, DEFAULT_NON_BUSINESS_LAND_RULES);
    const { container } = render(<NonBusinessLandResultCard judgment={judgment} />);
    expect(container.textContent).toMatch(/농지와 연접한 시·군·구 거주/);
    expect(container.textContent).not.toMatch(/경작개시 당시 행정구역/);
  });
});
