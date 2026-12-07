/**
 * anchor — 다주택 중과 판정 오케스트레이터 안전장치(계획서 `multi-house-surcharge-judgment-menu.plan.md` §5.6 · P6b).
 *
 * 실제 `MultiHouseSurchargeCalculator` + 실제 route(응답을 붙잡아 두었다 푼다).
 * - CI-1 응답 귀속: 대기 중 입력을 바꾸면 늦게 온 옛 응답은 버린다(짝: 편집 없으면 결과가 되고 설명문이 그려진다)
 * - CI-2 의뢰인 격리: 다른 의뢰인 몫의 결과는 그리지 않는다(짝: 같은 의뢰인이면 그린다)
 * - CI-3 점프 관문: 앞 단계 차단 오류가 있으면 결과 단계로 건너뛰지 못하고 그 단계로 간다 · 판정 호출 없음
 * - CI-4 이력 자동저장을 부르지 않는다(D4)
 * - CI-5 1주택 메뉴 교차 링크는 입력을 지우지 않는다(`?new=1` 없음)
 * - CI-10b MHS2612-MS-63 홈 이동이 ⑤에서 난 오류를 비운다 / CI-11 MHS2612-MS-78-M18 결과 화면 홈 이동은 결과·단계를 비운다
 * - CI-12 MHS2612-MS-62 `?new=1` 재진입은 초기화 전 폼으로 판정을 보내지 않는다
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, act, fireEvent } from "@testing-library/react";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import Calc from "@/app/calc/multi-house-surcharge/MultiHouseSurchargeCalculator";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { useOneHouseJudgmentStore, createInitialSurchargeSlot } from "@/lib/stores/one-house-judgment-store";
import { useProfessionalStore } from "@/lib/stores/professional-store";
import { useCalcWizardStore } from "@/lib/stores/calc-wizard-store";
import {
  createInitialOneHouseJudgmentForm,
  type OneHouseJudgmentFormData,
} from "@/lib/stores/one-house-judgment-form.types";
import { answeredNo } from "./_helpers/phrp-154-10-answer";
import { MultiHouseSurchargeResultView } from "@/components/calc/results/MultiHouseSurchargeResultView";
import { HANDOFF_OWNERSHIP_SHARE_NOTE } from "@/lib/calc/judgment-handoff-remaining";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
const autoSaveCalls: unknown[] = [];
vi.mock("@/lib/storage/use-auto-save-calculation", () => ({
  useAutoSaveCalculation: (p: unknown) => {
    autoSaveCalls.push(p);
    return { savedId: null, savedFor: null };
  },
}));
vi.mock("@/components/ui/address-search", () => ({ AddressSearch: () => null }));

const holds: (() => void)[] = [];
const callHouses: number[] = [];
function stubFetch(hold: boolean, fail = false) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_u: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      callHouses.push((body.property.houses ?? []).length);
      if (hold) await new Promise<void>((r) => holds.push(r));
      if (fail) return { ok: false, status: 500, json: async () => ({ error: { message: "서버 오류" } }) } as Response;
      return POST(
        new NextRequest("http://localhost/api/calc/multi-house-surcharge-judgment", {
          method: "POST",
          headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
          body: JSON.stringify(body),
        }),
      );
    }),
  );
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useOneHouseJudgmentStore.getState().reset();
  useProfessionalStore.setState({ activeClientId: null });
  callHouses.length = 0;
  holds.length = 0;
  autoSaveCalls.length = 0;
  window.history.replaceState(null, "", "/");
  push.mockClear();
});

const GANGNAM = "1168010100";
const HOUSE = {
  id: "h1", region: "capital", regionCode: GANGNAM, acquisitionDate: "2010-01-01", officialPrice: "500000000",
  isInherited: false, isLongTermRental: false, isApartment: true, isOfficetel: false, isUnsoldHousing: false, acquisitionOrigin: "general",
};
function form0(): OneHouseJudgmentFormData {
  const f = createInitialOneHouseJudgmentForm();
  return {
    ...f, isOneHousehold: true, transferDate: "2021-06-01", contractTotalPrice: "1000000000",
    assets: [{ ...f.assets[0], rentalHousingException: answeredNo(f.assets[0].rentalHousingException), residenceInputMode: "direct", residencePeriods: [], assetKind: "housing", acquisitionDate: "2015-03-10", regionCode: GANGNAM }],
    houses: [HOUSE as never],
  } as OneHouseJudgmentFormData;
}
const atResult = (form: OneHouseJudgmentFormData, slot: Partial<ReturnType<typeof createInitialSurchargeSlot>> = {}) =>
  useOneHouseJudgmentStore.setState({ formData: form, surcharge: { ...createInitialSurchargeSlot(), currentStep: 3, ...slot } });
const flush = () => act(async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0)); });

describe("CI-1 — 응답 귀속", () => {
  it("대기 중 명부를 고치면 늦게 온 옛 응답은 버려진다", async () => {
    stubFetch(true);
    atResult(form0());
    render(<Calc />);
    await flush();
    expect(callHouses).toEqual([2]);
    act(() => { fireEvent.click(screen.getByLabelText("이전 단계로 이동")); });
    act(() => useOneHouseJudgmentStore.getState().updateFormData({ houses: [HOUSE as never, { ...HOUSE, id: "h2" } as never] }));
    await flush();
    await act(async () => { holds[0](); });
    await flush();
    expect(useOneHouseJudgmentStore.getState().surcharge.result).toBeNull();
    expect(useOneHouseJudgmentStore.getState().surcharge.isLoading).toBe(false);
  });

  it("긍정 짝: 편집이 없으면 응답이 결과가 되고 설명문이 그려진다", async () => {
    stubFetch(true);
    atResult(form0());
    render(<Calc />);
    await flush();
    await act(async () => { holds[0](); });
    await flush();
    expect(useOneHouseJudgmentStore.getState().surcharge.result?.headline?.result.surchargeType).toBe("multi_house_2");
    expect(screen.queryByTestId("surcharge-selling-detail")).not.toBeNull();
    // 설명문 단계 ①~⑥ 중 늘 서술하는 ①②③이 실제로 그려진다
    expect(screen.queryAllByTestId(/^surcharge-step-/).length).toBeGreaterThanOrEqual(3);
  });

  it("대기 중 입력을 바꾼 뒤 늦게 온 옛 오류 응답도 버려진다", async () => {
    stubFetch(true, true);
    atResult(form0());
    render(<Calc />);
    await flush();
    act(() => { fireEvent.click(screen.getByLabelText("이전 단계로 이동")); });
    act(() => useOneHouseJudgmentStore.getState().updateFormData({ houses: [HOUSE as never, { ...HOUSE, id: "h2" } as never] }));
    await flush();
    await act(async () => { holds[0](); });
    await flush();
    expect(useOneHouseJudgmentStore.getState().surcharge.error).toBeNull();
  });

  it("긍정 짝: 편집이 없으면 오류 응답은 그대로 오류가 된다", async () => {
    stubFetch(true, true);
    atResult(form0());
    render(<Calc />);
    await flush();
    await act(async () => { holds[0](); });
    await flush();
    expect(useOneHouseJudgmentStore.getState().surcharge.error).toBe("서버 오류");
  });
});

describe("CI-2 — 의뢰인 격리", () => {
  async function renderWithResultOf(owner: string) {
    stubFetch(false);
    atResult(form0());
    render(<Calc />);
    await flush();
    const result = useOneHouseJudgmentStore.getState().surcharge.result;
    cleanup();
    stubFetch(true); // 다시 판정하더라도 붙잡아 두어 화면에 그려지지 않게
    useProfessionalStore.setState({ activeClientId: "c2" });
    atResult(form0(), { result, resultClientId: owner });
    render(<Calc />);
    await flush();
  }
  it("다른 의뢰인(c1) 몫의 결과는 그리지 않는다", async () => {
    await renderWithResultOf("c1");
    expect(screen.queryByTestId("surcharge-selling-detail")).toBeNull();
  });
  it("긍정 짝: 지금 의뢰인(c2) 몫이면 그린다", async () => {
    await renderWithResultOf("c2");
    expect(screen.queryByTestId("surcharge-selling-detail")).not.toBeNull();
  });
});

describe("CI-3 — 점프 관문", () => {
  it("② 양도 대상이 불완전하면 결과 단계로 못 가고 ②로 간다 · 판정 호출 없음", async () => {
    stubFetch(false);
    const f = form0();
    f.transferDate = "";
    useOneHouseJudgmentStore.setState({ formData: f, surcharge: createInitialSurchargeSlot() });
    render(<Calc />);
    act(() => { fireEvent.click(screen.getAllByRole("button", { name: /판정 결과/ })[0]); });
    await flush();
    expect(useOneHouseJudgmentStore.getState().surcharge.currentStep).toBe(1);
    expect(useOneHouseJudgmentStore.getState().surcharge.error).toMatch(/양도 예정일/);
    expect(callHouses).toEqual([]);
  });
});

describe("CI-4·5", () => {
  it("[CI-4] 판정이 나와도 이력 자동저장을 부르지 않는다", async () => {
    stubFetch(false);
    atResult(form0());
    render(<Calc />);
    await flush();
    expect(useOneHouseJudgmentStore.getState().surcharge.result).not.toBeNull();
    expect(autoSaveCalls).toEqual([]);
  });
  it("[CI-5] 1주택 판정 교차 링크에는 새 건 신호가 없다", () => {
    useOneHouseJudgmentStore.setState({ formData: form0(), surcharge: createInitialSurchargeSlot() });
    render(<Calc />);
    expect(screen.getByTestId("surcharge-to-one-house-link").getAttribute("href")).toBe("/calc/one-house-exemption");
  });
});

describe("CI-6·7 — 단계 화면 menu · 사이드바 echo", () => {
  it("[CI-6] ② 양도 대상은 M1 칸, ③ 보유 주택은 양도 주택 자체 배제 섹션을 연다(menu=surcharge)", () => {
    useOneHouseJudgmentStore.setState({ formData: form0(), surcharge: { ...createInitialSurchargeSlot(), currentStep: 1 } });
    const { container } = render(<Calc />);
    expect(container.querySelector('[data-field="standardPriceAtTransfer"]')).not.toBeNull();
    act(() => useOneHouseJudgmentStore.getState().setSurchargeStep(2));
    expect(screen.queryAllByText(/저당권 실행/).length).toBeGreaterThan(0);
  });
  // MHS2612-MS-67 — 권리를 포함한 수라 「채」를 붙이지 않는다(결과 표 요약과 같은 라벨)
  it("[CI-7] 「중과 판정 주택 수(조합원입주권·분양권 포함)」는 결과가 온 뒤 응답 값으로만 보인다", async () => {
    useOneHouseJudgmentStore.setState({ formData: form0(), surcharge: { ...createInitialSurchargeSlot(), currentStep: 2 } });
    render(<Calc />);
    expect(screen.queryByText("중과 판정 주택 수(조합원입주권·분양권 포함)")).toBeNull();
    cleanup();
    stubFetch(false);
    atResult(form0());
    render(<Calc />);
    await flush();
    // 같은 사이드바의 「세대 보유 주택 수 2채」와 섞이지 않게 그 줄(SummaryRow)의 글자만 본다
    // 결과 표 요약(`surcharge-count-summary`)이 같은 라벨을 쓰므로 사이드바 줄만 가려낸다
    const label = screen
      .getAllByText("중과 판정 주택 수(조합원입주권·분양권 포함)")
      .find((el) => !el.closest('[data-testid="surcharge-count-summary"]'))!;
    const row = label.parentElement!.textContent ?? "";
    expect(row).toContain("2");
    expect(row).not.toContain("채");
  });
  // MHS2612-MS-67 — 계획 §5.5 둘째 행: 주택 1 + 분양권 1은 보유 「1채」 옆 중과 판정 수가 「2」(채 없음)
  it("[CI-7b] 주택 1 + 분양권 1 — 「세대 보유 주택 수」는 1채, 「중과 판정 주택 수(조합원입주권·분양권 포함)」는 채 없는 2", async () => {
    stubFetch(false);
    const f = {
      ...form0(),
      houses: [],
      presaleRights: [{ id: "p1", type: "presale_right", acquisitionDate: "2021-02-01", region: "capital" }],
    } as unknown as OneHouseJudgmentFormData;
    atResult(f);
    render(<Calc />);
    await flush();
    const rowOf = (text: string) =>
      screen
        .getAllByText(text)
        .find((el) => !el.closest('[data-testid="surcharge-count-summary"]'))!.parentElement!.textContent ?? "";
    expect(rowOf("세대 보유 주택 수")).toMatch(/1채/);
    const judged = rowOf("중과 판정 주택 수(조합원입주권·분양권 포함)");
    expect(judged).toContain("2");
    expect(judged).not.toContain("채");
  });
});

describe("CI-8 — 계산기 넘기기(D3d)", () => {
  it("「이 사실로 양도세 계산」 → 판정 폼의 양도 주택 자체 배제 사실이 계산기 폼에 도착하고 계산기로 이동한다", async () => {
    stubFetch(false);
    useCalcWizardStore.getState().reset();
    const f = form0();
    f.sellingHouseExclusion = { isCulturalHeritage: true };
    atResult(f);
    render(<Calc />);
    await flush();
    act(() => { fireEvent.click(screen.getByTestId("surcharge-calculate-tax")); });
    await flush();
    expect(useCalcWizardStore.getState().formData.sellingHouseExclusion).toEqual({ isCulturalHeritage: true });
    expect(push).toHaveBeenCalled();
  });
});

describe("CI-9 — 1주택 판정 → 중과 판정 교차 링크", () => {
  it("입력을 지우지 않는다(`?new=1` 없음)", async () => {
    const { default: OneHouseCalc } = await import("@/app/calc/one-house-exemption/OneHouseJudgmentCalculator");
    useOneHouseJudgmentStore.setState({ formData: form0() });
    render(<OneHouseCalc />);
    expect(screen.getByTestId("one-house-to-surcharge-link").getAttribute("href")).toBe("/calc/multi-house-surcharge");
  });
});

describe("CI-10 — 넘기기 안내(MHS2612-MS-49, 계획 anchor 31)", () => {
  it("결과 단계 CTA 위에 남은 입력(오케스트레이터가 넘긴 값)·지분·시뮬레이션 비전달 안내가 보인다", async () => {
    stubFetch(false);
    atResult(form0());
    render(<Calc />);
    await flush();
    expect(screen.queryByTestId("surcharge-calculate-tax")).not.toBeNull();
    expect(screen.getByTestId("surcharge-to-calculator-remaining").textContent).toContain("소재지 · 취득가액");
    expect(screen.getByTestId("surcharge-to-calculator-share-note").textContent).toBe(HANDOFF_OWNERSHIP_SHARE_NOTE);
    expect(screen.queryByTestId("surcharge-to-calculator-simulation-note")).not.toBeNull();
  });

  it("결과뷰 단독 렌더(onCalculateTax 없음)면 안내가 없다", async () => {
    stubFetch(false);
    atResult(form0());
    const { unmount } = render(<Calc />);
    await flush();
    const result = useOneHouseJudgmentStore.getState().surcharge.result!;
    unmount();
    render(<MultiHouseSurchargeResultView result={result} formHouses={[]} formRights={[]} sellingStdPrice={undefined} />);
    expect(screen.queryByTestId("surcharge-to-calculator-remaining")).toBeNull();
    expect(screen.queryByTestId("surcharge-to-calculator-share-note")).toBeNull();
    expect(screen.queryByTestId("surcharge-to-calculator-simulation-note")).toBeNull();
  });
});

/** 머리줄 「홈으로 이동」 → 확인 대화상자의 「홈으로 이동」 확인. */
async function confirmHome() {
  act(() => { fireEvent.click(screen.getAllByRole("button", { name: "홈으로 이동" })[0]); });
  const dialog = await screen.findByRole("dialog"); // ConfirmDialog는 BaseUI Dialog(role=dialog)
  const ok = Array.from(dialog.querySelectorAll("button")).find((b) => b.textContent === "홈으로 이동")!;
  act(() => { fireEvent.click(ok); });
  await flush();
}

describe("CI-10b — 홈 이동 오류 정리(MHS2612-MS-63)", () => {
  const ERR = "취득가액(실지거래가액)을 입력하세요.";
  async function toSimulationError() {
    atResult(form0());
    render(<Calc />);
    await flush();
    act(() => { fireEvent.click(screen.getByTestId("surcharge-to-simulation")); });
    act(() => { fireEvent.click(screen.getByTestId("surcharge-simulate-cta")); });
    await flush();
  }
  it("⑤에서 난 입력 오류가 남은 채 홈으로 가도 재진입한 ① 화면에 그 오류가 없다", async () => {
    stubFetch(false);
    await toSimulationError();
    expect(useOneHouseJudgmentStore.getState().surcharge.error).toBe(ERR);
    await confirmHome();
    expect(useOneHouseJudgmentStore.getState().surcharge.error).toBeNull();
    cleanup();
    render(<Calc />);
    expect(screen.queryByText(ERR)).toBeNull();
  });
  it("짝 CI-10b′: 시뮬레이션 API 500 오류도 홈 이동 뒤 남지 않는다", async () => {
    stubFetch(false);
    atResult(form0());
    render(<Calc />);
    await flush();
    act(() => { fireEvent.click(screen.getByTestId("surcharge-to-simulation")); });
    vi.unstubAllGlobals();
    stubFetch(false, true);
    act(() => { fireEvent.change(screen.getByTestId("surcharge-sim-acquisition-price"), { target: { value: "500000000" } }); });
    act(() => { fireEvent.click(screen.getByTestId("surcharge-simulate-cta")); });
    await flush();
    expect(useOneHouseJudgmentStore.getState().surcharge.error).toBe("서버 오류");
    await confirmHome();
    expect(useOneHouseJudgmentStore.getState().surcharge.error).toBeNull();
  });
  it("음성 짝: 오류 없이 홈으로 가도 결과·단계가 비워지고 재진입한 ①에 오류 배너가 없다", async () => {
    stubFetch(false);
    atResult(form0());
    render(<Calc />);
    await flush();
    await confirmHome();
    const sl = useOneHouseJudgmentStore.getState().surcharge;
    expect(sl.error).toBeNull();
    expect(sl.result).toBeNull();
    expect(sl.currentStep).toBe(0);
    cleanup();
    render(<Calc />);
    expect(screen.queryByText(/입력하세요|서버 오류/)).toBeNull();
  });
});

describe("CI-11 — 홈 이동 결과 비우기(MHS2612-MS-78-M18)", () => {
  it("결과 화면에서 홈 → 확인하면 결과·단계를 비우고 push('/')", async () => {
    stubFetch(false);
    atResult(form0());
    render(<Calc />);
    await flush();
    expect(useOneHouseJudgmentStore.getState().surcharge.result).not.toBeNull();
    push.mockClear();
    await confirmHome();
    expect(useOneHouseJudgmentStore.getState().surcharge.result).toBeNull();
    expect(useOneHouseJudgmentStore.getState().surcharge.currentStep).toBe(0);
    expect(push).toHaveBeenCalledWith("/");
  });
  it("짝: 1단계에서 홈이면 단계·결과를 건드리지 않는다", async () => {
    stubFetch(false);
    atResult(form0());
    const { unmount } = render(<Calc />);
    await flush();
    unmount();
    const held = useOneHouseJudgmentStore.getState().surcharge.result;
    expect(held).not.toBeNull();
    // 결과가 남은 채 1단계로 돌아온 상태(isResult=false)
    useOneHouseJudgmentStore.setState({ surcharge: { ...useOneHouseJudgmentStore.getState().surcharge, currentStep: 1 } });
    render(<Calc />);
    push.mockClear();
    await confirmHome();
    expect(useOneHouseJudgmentStore.getState().surcharge.currentStep).toBe(1);
    expect(useOneHouseJudgmentStore.getState().surcharge.result).toBe(held);
    expect(push).toHaveBeenCalledWith("/");
  });
});

describe("CI-12 — ?new=1 재진입 판정 가드(MHS2612-MS-62)", () => {
  it("결과 단계 + 결과 없음 + ?new=1이면 판정 요청이 나가지 않고 ①로 초기화된다", async () => {
    stubFetch(false);
    window.history.replaceState(null, "", "/calc/multi-house-surcharge?new=1");
    atResult(form0());
    render(<Calc />);
    await flush();
    expect(callHouses).toEqual([]);
    expect(useOneHouseJudgmentStore.getState().surcharge.currentStep).toBe(0);
    expect(useOneHouseJudgmentStore.getState().formData.transferDate).toBe("");
    expect(window.location.search).toBe("");
  });
  it("짝 CI-12′: ?new 없이 같은 시드이면 판정 1회 + 결과가 생긴다", async () => {
    stubFetch(false);
    atResult(form0());
    render(<Calc />);
    await flush();
    expect(callHouses.length).toBe(1);
    expect(useOneHouseJudgmentStore.getState().surcharge.result).not.toBeNull();
  });
});
