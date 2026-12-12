/**
 * anchor — 다주택 중과 판정 D6 전환 버튼(계획서 §4.3 · F-9 · P9). 실제 오케스트레이터 + 실제 route.
 *
 * - SWP-1 다른 보유 주택 행에만 버튼 · 확인하면 폼이 맞바뀌고 두 메뉴 결과가 비며 ② 단계 + 비운 입력 고지
 * - SWP-2 취소하면 아무것도 바뀌지 않는다
 * - SWP-3 고지는 단계를 옮기면 닫힌다
 * - SWP-4 (c몫, MHS2612-Q1) 배우자 쪽 행으로 전환하면 다른 행·권리 답이 비워지고 재답 문장이 보인다 · 확인 대화상자에 양도자 변경 문장이 있다
 * - SWP-4 (d몫, MHS2612-MS-22) 피상속인 세대 「모름」 상속 행은 버튼 대신 차단 문장 · 결과 표가 남고 store error가 null
 * - SWP-4 (b몫, MHS2612-MS-37) ⑤ 입력 후 전환하면 ② 고지에 시뮬레이션 라벨이 뜨고 store simulationInput이 빈다 · 입력이 없으면 라벨 없음 · 대화상자 구절
 * - SWP-4 (d3몫, MHS2612-MS-36 S4-10) 배우자 보유 + 피상속인 세대 「모름」 상속 행은 같은 칸에 S4 확인 필요와 차단 문장이 함께 있고 전환 버튼은 없다
 * - SWP-4 (d2몫, MHS2612-MS-16) 원조합원 행으로 전환하면 ② 고지에 경위 묶음 대신 완공일 묶음이 뜨고 양도 주택 취득일이 기존주택 취득일로 옮겨진다
 * - SWP-4 (a몫, MHS2612-MS-21) 양도 주택 5호 토글을 켠 채 전환하면 §77 확인 문장(`surcharge-swap-reanswer`)이 보인다 · 토글이 없으면 없다
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, act, fireEvent } from "@testing-library/react";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import Calc from "@/app/calc/multi-house-surcharge/MultiHouseSurchargeCalculator";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { useOneHouseJudgmentStore, createInitialSurchargeSlot } from "@/lib/stores/one-house-judgment-store";
import { useProfessionalStore } from "@/lib/stores/professional-store";
import { createInitialOneHouseJudgmentForm, type OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import type { OneHouseExemptionResponse } from "@/app/api/calc/one-house-exemption/route";
import { answeredNo } from "./_helpers/phrp-154-10-answer";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/ui/address-search", () => ({ AddressSearch: () => null }));

function stubFetch() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_u: string, init?: RequestInit) =>
      POST(
        new NextRequest("http://localhost/api/calc/multi-house-surcharge-judgment", {
          method: "POST",
          headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
          body: String(init?.body),
        }),
      ),
    ),
  );
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useOneHouseJudgmentStore.getState().reset();
  useProfessionalStore.setState({ activeClientId: null });
});

const GANGNAM = "1168010100";
const SEOCHO = "1165010100";
const HOUSE = {
  id: "h1", region: "capital", regionCode: SEOCHO, acquisitionDate: "2010-01-01", officialPrice: "400000000",
  isInherited: false, isLongTermRental: false, isApartment: true, isOfficetel: false, isUnsoldHousing: false, acquisitionOrigin: "general",
  isEmployeeHousing: true, freeProvisionYears: "11",
};
function form0(): OneHouseJudgmentFormData {
  const f = createInitialOneHouseJudgmentForm();
  return {
    ...f, isOneHousehold: true, transferDate: "2021-06-01", contractTotalPrice: "1000000000",
    assets: [{ ...f.assets[0], rentalHousingException: answeredNo(f.assets[0].rentalHousingException), residenceInputMode: "direct", residencePeriods: [], assetKind: "housing", acquisitionDate: "2015-03-10", regionCode: GANGNAM, standardPriceAtTransfer: "500000000" }],
    houses: [HOUSE as never],
  } as OneHouseJudgmentFormData;
}
const flush = () => act(async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0)); });
const store = () => useOneHouseJudgmentStore.getState();

async function atJudgedResult() {
  stubFetch();
  useOneHouseJudgmentStore.setState({ formData: form0(), surcharge: { ...createInitialSurchargeSlot(), currentStep: 3 } });
  render(<Calc />);
  await flush();
  expect(store().surcharge.result?.headline).toBeTruthy();
}

describe("SWP 전환", () => {
  it("[SWP-1] 다른 행에만 버튼 · 확인하면 맞바뀌고 결과가 비며 ②로 가 비운 입력을 알린다", async () => {
    await atJudgedResult();
    act(() => store().setResult({ judgment: {} } as unknown as OneHouseExemptionResponse, null));
    expect(screen.queryByTestId("surcharge-swap-selling")).toBeNull();
    act(() => { fireEvent.click(screen.getByTestId("surcharge-swap-h1")); });
    act(() => { fireEvent.click(screen.getByRole("button", { name: "바꿔서 판정" })); });
    await flush();
    const f = store().formData;
    expect([f.assets[0].regionCode, f.assets[0].standardPriceAtTransfer, f.assets[0].acquisitionDate]).toEqual([SEOCHO, "400000000", "2010-01-01"]);
    expect(f.sellingHouseExclusion).toEqual({ isEmployeeHousing: true, freeProvisionYears: "11" });
    expect([f.houses[0].id, f.houses[0].regionCode, f.houses[0].officialPrice]).toEqual(["h1", GANGNAM, "500000000"]);
    expect([store().surcharge.result, store().result, store().surcharge.currentStep]).toEqual([null, null, 1]);
    expect(screen.getByTestId("surcharge-swap-cleared").textContent).toContain("예상 양도가액");
  });

  it("[SWP-2] 취소하면 바뀌지 않는다", async () => {
    await atJudgedResult();
    const before = store().formData;
    act(() => { fireEvent.click(screen.getByTestId("surcharge-swap-h1")); });
    act(() => { fireEvent.click(screen.getByRole("button", { name: "취소" })); });
    await flush();
    expect(store().formData).toBe(before);
    expect(store().surcharge.currentStep).toBe(3);
  });

  it("[SWP-3] 고지는 단계를 옮기면 닫힌다", async () => {
    await atJudgedResult();
    act(() => { fireEvent.click(screen.getByTestId("surcharge-swap-h1")); });
    act(() => { fireEvent.click(screen.getByRole("button", { name: "바꿔서 판정" })); });
    await flush();
    expect(screen.queryByTestId("surcharge-swap-notice")).not.toBeNull();
    act(() => { fireEvent.click(screen.getByLabelText("이전 단계로 이동")); });
    act(() => store().setSurchargeStep(1));
    expect(screen.queryByTestId("surcharge-swap-notice")).toBeNull();
  });

  it("[SWP-4e] MHS2612-MS-16 원조합원 행 전환 — 고지에 완공일 묶음 · 경위 묶음 없음 · 취득일 = 기존주택 취득일 · 블록 채워짐", async () => {
    await atJudgedResult();
    const member = { ...HOUSE, acquisitionDate: "2024-01-15", acquisitionOrigin: "original_member_house", rightAcquisitionDate: "2010-05-01" };
    act(() => useOneHouseJudgmentStore.setState({ formData: { ...store().formData, houses: [member as never] } })); // 결과는 두고 행만 바꾼다(updateFormData는 결과를 비운다)
    act(() => { fireEvent.click(screen.getByTestId("surcharge-swap-h1")); });
    act(() => { fireEvent.click(screen.getByRole("button", { name: "바꿔서 판정" })); });
    await flush();
    const a = store().formData.assets[0];
    expect([a.acquisitionDate, a.sellingHouseRebuildKind, a.sellingHouseExistingAcquisitionDate]).toEqual(["2010-05-01", "original_member_house", "2010-05-01"]);
    const cleared = screen.getByTestId("surcharge-swap-cleared").textContent ?? "";
    expect(cleared).toContain("원조합원 신축주택 완공일");
    expect(cleared).not.toContain("신규 주택 취득 경위");
  });

  it("[SWP-4a] MHS2612-MS-21 5호 토글을 켠 채 전환하면 reanswer(§77 확인 문장)가 보이고 행 5호 칩으로 옮겨진다 · 토글이 없으면 없다", async () => {
    stubFetch();
    useOneHouseJudgmentStore.setState({ formData: { ...form0(), sellingHouseExclusion: { isTaxSpecialExemption: true } }, surcharge: { ...createInitialSurchargeSlot(), currentStep: 3 } });
    render(<Calc />);
    await flush();
    act(() => { fireEvent.click(screen.getByTestId("surcharge-swap-h1")); });
    act(() => { fireEvent.click(screen.getByRole("button", { name: "바꿔서 판정" })); });
    await flush();
    const text = screen.getByTestId("surcharge-swap-reanswer").textContent ?? "";
    expect(text).toContain("조특법 §77");
    expect(text).toContain("보유 주택 편집에서 끄세요");
    expect(store().formData.houses[0].isUnsoldHousing).toBe(true);
    expect(screen.getByTestId("surcharge-swap-cleared").textContent).not.toContain("조세특례제한법 감면 중과 배제 선언");
    cleanup();
    useOneHouseJudgmentStore.getState().reset();
    await atJudgedResult();
    act(() => { fireEvent.click(screen.getByTestId("surcharge-swap-h1")); });
    act(() => { fireEvent.click(screen.getByRole("button", { name: "바꿔서 판정" })); });
    await flush();
    expect(screen.queryByTestId("surcharge-swap-reanswer")).toBeNull();
  });

  it("[SWP-4c] MHS2612-Q1 배우자 쪽 행으로 전환하면 다른 행 응답이 비워지고 재답·비거주자 문장이 보인다 · 대화상자에 양도자 변경 문장", async () => {
    stubFetch();
    const f = form0();
    const spouseRow = { ...HOUSE, id: "h2", isEmployeeHousing: false, mergeOrigin: "counterpart_side", spouseHeldAtTransfer: "yes", isSpouseOwned: true };
    useOneHouseJudgmentStore.setState({
      formData: { ...f, marriageDate: "2020-01-01", transferorNonResident: true, houses: [{ ...HOUSE, mergeOrigin: "seller_side" } as never, spouseRow as never] },
      surcharge: { ...createInitialSurchargeSlot(), currentStep: 3 },
    });
    render(<Calc />);
    await flush();
    act(() => { fireEvent.click(screen.getByTestId("surcharge-swap-h2")); });
    expect(screen.getByText(/배우자가 파는 주택이면 양도자가 바뀌니/)).toBeTruthy();
    act(() => { fireEvent.click(screen.getByRole("button", { name: "바꿔서 판정" })); });
    await flush();
    const text = screen.getByTestId("surcharge-swap-reanswer").textContent ?? "";
    expect(text).toContain("합가 전 보유자");
    expect(text).toContain("양도하는 사람이 바뀌었습니다");
    expect(store().formData.houses.find((h) => h.id === "h1")).toMatchObject({ mergeOrigin: undefined, spouseHeldAtTransfer: undefined });
    expect(store().formData.transferorNonResident).toBe(true);
  });

  it("[SWP-4d] MHS2612-MS-22 피상속인 세대 「모름」 상속 행: 버튼 대신 차단 문장 · 결과 표가 남고 error가 null", async () => {
    stubFetch();
    const inh = { ...HOUSE, id: "h2", isEmployeeHousing: false, isInherited: true, inheritedDate: "2023-01-01", acquisitionDate: "2023-01-01", regionCode: GANGNAM };
    useOneHouseJudgmentStore.setState({
      formData: { ...form0(), transferDate: "2026-07-01", houses: [HOUSE as never, inh as never] },
      surcharge: { ...createInitialSurchargeSlot(), currentStep: 3 },
    });
    render(<Calc />);
    await flush();
    expect(screen.queryByTestId("surcharge-swap-h2")).toBeNull();
    expect(screen.getByTestId("surcharge-swap-blocked-h2").textContent).toContain("이 주택으로 바꿔 판정할 수 없습니다");
    expect(screen.queryByTestId("surcharge-swap-blocked-h1")).toBeNull();
    expect(screen.getByTestId("surcharge-swap-h1")).toBeTruthy();
    // 표가 그대로 남고 판정 실패 화면(store error · 「다시 판정하기」)으로 바뀌지 않는다. 막힌 행에는 버튼이 없다(대화상자 도중 답이 지워지는 경로는 SWP-4d2) —
    // 그 분기의 결과 모양은 swap-selling-house.test.ts SW-9가, 대화상자 확인 경로는 SWP-4d2가 단언한다.
    expect(store().surcharge.result?.headline).toBeTruthy();
    expect(store().error).toBeNull();
    expect(screen.queryByText("다시 판정하기")).toBeNull();
  });

  it("[SWP-4d3] MHS2612-MS-36 S4-10 배우자 보유 행이 피상속인 세대 「모름」 상속 행이면 같은 칸에 S4 확인 필요와 전환 차단 문장이 함께 있고 버튼은 없다", async () => {
    stubFetch();
    const spouseInh = {
      ...HOUSE, id: "h2", isEmployeeHousing: false, isInherited: true, inheritedDate: "2016-01-01", acquisitionDate: "2016-01-01",
      regionCode: GANGNAM, mergeOrigin: "counterpart_side", spouseHeldAtTransfer: "yes", isSpouseOwned: true,
    };
    useOneHouseJudgmentStore.setState({
      formData: {
        ...form0(), marriageDate: "2020-01-01", marriageNewAcquisition: "no",
        houses: [{ ...HOUSE, mergeOrigin: "seller_side" } as never, spouseInh as never],
      } as OneHouseJudgmentFormData,
      surcharge: { ...createInitialSurchargeSlot(), currentStep: 3 },
    });
    render(<Calc />);
    await flush();
    const cell = screen.getByTestId("surcharge-cell-ifSold-h2").textContent ?? "";
    expect(cell).toContain("배우자 소유 주택이라 파는 사람 기준으로 주택 수가 달라집니다 — 이 주택으로 바꿔 판정해 확인하세요");
    expect(screen.getByTestId("surcharge-swap-blocked-h2").textContent).toContain("이 주택으로 바꿔 판정할 수 없습니다");
    expect(screen.queryByTestId("surcharge-swap-h2")).toBeNull();
    expect(store().error).toBeNull();
  });

  it("[SWP-4d2] MHS2612-MS-22 대화상자를 연 뒤 그 행이 「모름」으로 바뀌어도 확인은 아무것도 바꾸지 않는다 · 결과 표 유지 · error null", async () => {
    stubFetch();
    const inh = { ...HOUSE, id: "h2", isEmployeeHousing: false, isInherited: true, inheritedDate: "2023-01-01", acquisitionDate: "2023-01-01", regionCode: GANGNAM, decedentHouseholdSeparate: true };
    useOneHouseJudgmentStore.setState({
      formData: { ...form0(), transferDate: "2026-07-01", houses: [HOUSE as never, inh as never] },
      surcharge: { ...createInitialSurchargeSlot(), currentStep: 3 },
    });
    render(<Calc />);
    await flush();
    act(() => { fireEvent.click(screen.getByTestId("surcharge-swap-h2")); });
    // 대화상자가 열린 사이 그 행의 답이 지워진다(「모름」) — 막힌 행 id로 handleConfirmSwap에 닿는 유일한 경로
    const unknownFd = { ...store().formData, houses: store().formData.houses.map((h) => (h.id === "h2" ? { ...h, decedentHouseholdSeparate: undefined } : h)) } as OneHouseJudgmentFormData;
    act(() => { useOneHouseJudgmentStore.setState({ formData: unknownFd }); });
    act(() => { fireEvent.click(screen.getByRole("button", { name: "바꿔서 판정" })); });
    await flush();
    expect(store().formData).toBe(unknownFd);
    expect(store().surcharge.currentStep).toBe(3);
    expect(store().surcharge.result?.headline).toBeTruthy();
    expect(store().error).toBeNull();
    expect(screen.queryByText("다시 판정하기")).toBeNull();
    expect(screen.queryByTestId("surcharge-swap-notice")).toBeNull();
  });

  it("[SWP-4b] MHS2612-MS-37 ⑤ 입력 후 전환하면 고지에 시뮬레이션 라벨이 뜨고 simulationInput이 빈다 · 입력이 없으면 라벨 없음", async () => {
    await atJudgedResult();
    act(() => store().setSurchargeSimulationInput({ acquisitionPrice: "300000000", expenses: "2000000" }));
    act(() => { fireEvent.click(screen.getByTestId("surcharge-swap-h1")); });
    expect(screen.getByText(/시뮬레이션 취득가액·필요경비는 비웁니다/)).toBeTruthy();
    act(() => { fireEvent.click(screen.getByRole("button", { name: "바꿔서 판정" })); });
    await flush();
    expect(screen.getByTestId("surcharge-swap-cleared").textContent).toContain("세부담 시뮬레이션 취득가액·필요경비");
    expect(store().surcharge.simulationInput).toEqual({ acquisitionPrice: "", expenses: "" });
    cleanup();
    useOneHouseJudgmentStore.getState().reset();
    await atJudgedResult();
    act(() => { fireEvent.click(screen.getByTestId("surcharge-swap-h1")); });
    act(() => { fireEvent.click(screen.getByRole("button", { name: "바꿔서 판정" })); });
    await flush();
    expect(screen.getByTestId("surcharge-swap-cleared").textContent).not.toContain("세부담 시뮬레이션");
  });

  it("[SWP-4f] 재고주택 표시 행으로 전환하면 막지 않고 ② 고지에 「재고주택 표시」가 뜬다 · 표시가 없으면 없다", async () => {
    await atJudgedResult();
    act(() => useOneHouseJudgmentStore.setState({ formData: { ...store().formData, houses: [{ ...HOUSE, isInventoryHouse: true } as never] } }));
    act(() => { fireEvent.click(screen.getByTestId("surcharge-swap-h1")); });
    act(() => { fireEvent.click(screen.getByRole("button", { name: "바꿔서 판정" })); });
    await flush();
    expect(store().formData.assets[0].acquisitionDate).toBe("2010-01-01"); // 막히지 않고 전환됐다
    expect(screen.getByTestId("surcharge-swap-cleared").textContent).toContain("재고주택 표시");
    cleanup();
    useOneHouseJudgmentStore.getState().reset();
    await atJudgedResult();
    act(() => { fireEvent.click(screen.getByTestId("surcharge-swap-h1")); });
    act(() => { fireEvent.click(screen.getByRole("button", { name: "바꿔서 판정" })); });
    await flush();
    expect(screen.getByTestId("surcharge-swap-cleared").textContent).not.toContain("재고주택 표시");
  });
});
