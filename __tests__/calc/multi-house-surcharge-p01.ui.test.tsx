/**
 * anchor(⑦·⑧·⑤) — P-01-a 잔금 전 멸실 범위 밖 · ⑤ 시뮬레이션 메뉴 전용 사실 차단 (MHS2612-MS-01 · MHS2612-MS-17).
 *
 * - 28 ⑧ 멸실 문구 — 중과 메뉴는 「다주택 중과를 판정하지 않습니다」, 1주택 메뉴는 기존 문장 그대로
 * - 29 결과뷰 범위 밖 — `scope.reason = "demolished_before_balance"` 응답 렌더(실제 route 응답)
 * - 30 StepSimulation — 비거주 / 멸실 계약 2026-06-01 / 멸실 계약 2022-12-19(대조) · 서버 응답 사유별 문구
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { ValidationWarnings } from "@/components/calc/shared/ValidationWarnings";
import { MultiHouseSurchargeResultView } from "@/components/calc/results/MultiHouseSurchargeResultView";
import { StepSimulation } from "@/app/calc/multi-house-surcharge/steps/StepSimulation";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { validateAllSurchargeSteps } from "@/lib/calc/multi-house-surcharge-validate";
import { validateAllSteps } from "@/lib/calc/one-house-exemption-validate";
import {
  SIMULATION_DEMOLISHED_TEXT,
  SIMULATION_NON_RESIDENT_TEXT,
  SIMULATION_NOT_PURCHASE_HOUSING_TEXT,
  createInitialSurchargeSimulationInput,
} from "@/lib/calc/surcharge-simulation-input";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import type { MultiHouseSurchargeJudgmentResponse } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { createInitialOneHouseJudgmentForm, type OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { makeHouse } from "./one-house-rulings/harness";

vi.mock("@/components/ui/law-article-modal", () => ({ LawArticleModal: ({ label }: { label: string }) => <span>{label}</span> }));
afterEach(cleanup);

const GANGNAM = "1168010100";
const SEOCHO = "1165010100";

function form(top: Partial<OneHouseJudgmentFormData> = {}): OneHouseJudgmentFormData {
  const f = createInitialOneHouseJudgmentForm();
  return {
    ...f,
    isOneHousehold: true,
    transferDate: "2026-11-02",
    contractTotalPrice: "1500000000",
    assets: [{ ...f.assets[0], assetKind: "housing", acquisitionDate: "2015-01-01", regionCode: GANGNAM, standardPriceAtTransfer: "900000000", residenceInputMode: "direct", residencePeriods: [] }],
    houses: [makeHouse("sc", { acquisitionDate: "2014-01-01", regionCode: SEOCHO, officialPrice: "800000000", acquisitionOrigin: "general" })],
    ...top,
  } as OneHouseJudgmentFormData;
}
const demolished = (contract: string): Partial<OneHouseJudgmentFormData> => ({ demolishedBeforeBalance: true, demolishedBeforeBalanceContractDate: contract });

async function judge(f: OneHouseJudgmentFormData): Promise<MultiHouseSurchargeJudgmentResponse> {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/multi-house-surcharge-judgment", {
      method: "POST",
      headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify(buildMultiHouseSurchargeApiBody(f)),
    }),
  );
  return (await res.json()).data;
}

function renderStep(f: OneHouseJudgmentFormData, result: MultiHouseSurchargeJudgmentResponse | null = null) {
  return render(
    <StepSimulation
      form={f}
      result={result}
      input={createInitialSurchargeSimulationInput()}
      onInputChange={() => {}}
      onSimulate={() => {}}
      isLoading={false}
      error={null}
    />,
  );
}

describe("P-01-a ⑧ 멸실 문구 (MHS2612-MS-01)", () => {
  it("[28] 중과 메뉴는 「다주택 중과를 판정하지 않습니다」, 1주택 메뉴는 기존 문장 그대로", () => {
    const f = form(demolished("2026-06-01"));
    const pick = (errs: { field: string; message: string }[]) => errs.filter((e) => e.field === "demolishedBeforeBalance").map((e) => e.message);
    const surcharge = pick(validateAllSurchargeSteps(f));
    expect(surcharge).toHaveLength(1);
    expect(surcharge[0]).toContain("다주택 중과를 판정하지 않습니다");
    expect(surcharge[0]).not.toContain("이 판정에만 반영됩니다");
    const oneHouse = pick(validateAllSteps(f));
    expect(oneHouse).toHaveLength(1);
    expect(oneHouse[0]).toContain("잔금 전 멸실 특약은 이 판정에만 반영됩니다");
    expect(oneHouse[0]).not.toContain("다주택 중과");
  });
});

describe("P-01-a 결과뷰 범위 밖 (MHS2612-MS-01)", () => {
  it("[29] demolished_before_balance — 나대지 양도 사유 + 확인 필요 고지 ToneCard", async () => {
    const result = await judge(form(demolished("2026-06-01")));
    expect(result.scope).toEqual({ supported: false, reason: "demolished_before_balance" });
    render(<MultiHouseSurchargeResultView result={result} formHouses={[]} formRights={[]} sellingStdPrice={undefined} />);
    const scope = screen.getByTestId("surcharge-scope-unsupported");
    expect(scope.textContent).toContain("나대지");
    expect(scope.textContent).toContain("§104");
    expect(screen.getByTestId("surcharge-result").textContent).toContain("확인 필요: 잔금청산 전 멸실 특약 양도를 토지 양도로 보아");
  }, 60_000);
});

describe("P-01-a StepSimulation (MHS2612-MS-17)", () => {
  it("[30] 비거주 폼 — 입력 카드 대신 SIMULATION_NON_RESIDENT_TEXT", () => {
    renderStep(form({ transferorNonResident: true }));
    expect(screen.getByTestId("surcharge-simulation-unsupported").textContent).toContain(SIMULATION_NON_RESIDENT_TEXT);
    expect(screen.queryByTestId("surcharge-sim-acquisition-price")).toBeNull();
  });
  it("[30] 멸실 계약 2026-06-01 폼 — SIMULATION_DEMOLISHED_TEXT", () => {
    renderStep(form(demolished("2026-06-01")));
    expect(screen.getByTestId("surcharge-simulation-unsupported").textContent).toContain(SIMULATION_DEMOLISHED_TEXT);
    expect(screen.queryByTestId("surcharge-sim-acquisition-price")).toBeNull();
  });
  it("[30] 멸실 계약 2022-12-19 폼(대조) — 입력 카드가 보인다", () => {
    renderStep(form(demolished("2022-12-19")));
    expect(screen.queryByTestId("surcharge-simulation-unsupported")).toBeNull();
    expect(screen.getByTestId("surcharge-sim-acquisition-price")).toBeTruthy();
  });
  it.each([
    ["not_purchase_housing", SIMULATION_NOT_PURCHASE_HOUSING_TEXT],
    ["non_resident", SIMULATION_NON_RESIDENT_TEXT],
    ["demolished_before_balance", SIMULATION_DEMOLISHED_TEXT],
  ] as const)("[30] 서버 응답 reason=%s — 사유별 문구", (reason, text) => {
    const result = { scope: { supported: true }, simulation: { status: "unsupported", reason } } as unknown as MultiHouseSurchargeJudgmentResponse;
    renderStep(form(), result);
    expect(screen.getByTestId("surcharge-simulation-server-unsupported").textContent).toBe(text);
  });
});

describe("P-01-b ⑧ 비거주자 문구 (MHS2612-MS-42)", () => {
  const nonResWarn = (errs: { field: string; message: string }[]) => errs.filter((e) => e.field === "transferorNonResident").map((e) => e.message);
  it("[27] 중과 메뉴 — 3호 닫기 문장(법령명 포함 · 「(3호)」 조각 없음) · 1주택 메뉴는 현재 문장 그대로", () => {
    const f = form({ transferorNonResident: true });
    const surcharge = nonResWarn(validateAllSurchargeSteps(f));
    expect(surcharge).toHaveLength(1);
    expect(surcharge[0]).toContain("소득세법 시행령 §167의3①3호");
    expect(surcharge[0]).not.toContain("(3호)");
    expect(surcharge[0]).not.toContain("이 판정에만 반영됩니다");
    expect(surcharge[0]).toContain("양도세 계산기로 넘기면 거주자 기준");
    const oneHouse = nonResWarn(validateAllSteps(f));
    expect(oneHouse).toHaveLength(1);
    expect(oneHouse[0]).toBe("비거주자 사실은 이 판정에만 반영됩니다 — 양도세 계산기로 넘기면 거주자 기준(1세대1주택 비과세·장기보유특별공제 포함)으로 다시 계산되니 세액은 따로 확인하세요.");
  });
  it("[27] 결과 단계 배너 — 비거주자 ON이면 「양도세 계산기」 절이 뜨고 OFF면 없다", () => {
    const banner = (f: OneHouseJudgmentFormData) =>
      render(<ValidationWarnings items={validateAllSurchargeSteps(f)} title="판정 시 전제된 주의사항" testId="surcharge-validation-warnings" />);
    banner(form({ transferorNonResident: true }));
    expect(screen.getByTestId("surcharge-validation-warnings").textContent).toContain("양도세 계산기로 넘기면 거주자 기준");
    cleanup();
    banner(form());
    expect(screen.queryByTestId("surcharge-validation-warnings")?.textContent ?? "").not.toContain("양도세 계산기로 넘기면");
  });
});
