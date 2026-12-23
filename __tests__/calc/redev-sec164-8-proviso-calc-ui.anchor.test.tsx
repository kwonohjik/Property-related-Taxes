/**
 * anchor — 재개발 §164⑦ 괄호 단서(§164⑧ 준용) 계산: 폼(①②③) → ⑤ 모달·미리보기 → ④ 전송 → ⑧ 검증 → 계산서 키.
 * 시료 = 교재 보광동 사례(전기 토지 1,200,000 · 전기 건물 5,710,400 · 조정 12월 → 환산취득가 141,221,534).
 * 엔진·서버 검사는 `redev-sec164-7-proviso-calc.anchor.test.ts`.
 */
import { useState } from "react";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { afterEach, describe, it, expect, vi } from "vitest";
import { RedevelopmentValuationSection } from "@/components/calc/transfer/RedevelopmentValuationSection";
import { validateRedevelopmentAsset } from "@/lib/calc/transfer-tax-validate-redev";
import { buildRedevelopmentPayload } from "@/lib/calc/transfer-tax-api-redev";
import { isBuildingStdSnapshotApplicable } from "@/lib/calc/building-std-snapshot-applicability";
import { idOfSnapshotKey, phdTimepointLabel, snapshotKeyTimepoint } from "@/lib/calc/building-std-snapshot-keys";
import { deriveAdjustmentMonths } from "@/lib/calc/same-adjustment-period-lookup";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { migrateAsset } from "@/lib/stores/calc-wizard-asset-migrate";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const JIBUN = "서울특별시 용산구 보광동 1-1";
function case44(over: Partial<AssetForm> = {}): AssetForm {
  return {
    ...makeDefaultAsset(1),
    assetKind: "redevelopment_apt",
    acquisitionCause: "purchase",
    acquisitionDate: "2005-04-09",
    addressJibun: JIBUN,
    useEstimatedAcquisition: true,
    redevSubject: "apt",
    redevOriginalAssetType: "housing",
    redevSettlementDirection: "pay",
    redevApprovalDate: "2009-10-23",
    redevRightsValue: "219,218,500",
    redevSettlementAmount: "92,781,500",
    redevPreApprovalExpenses: "0",
    redevManagementDisposalHousingPrice: "132,000,000",
    redevFirstDisclosureDate: "2005-04-30",
    redevFirstDisclosureHousingPrice: "86,000,000",
    redevLandArea: "83.2",
    redevLandPricePerSqmAtAcq: "1,400,000",
    redevLandPricePerSqmAtFirst: "1,400,000",
    redevBuildingStdPriceAtAcq: "5,710,400",
    redevBuildingStdPriceAtFirst: "5,710,400",
    ...over,
  };
}
const APPLIED: Partial<AssetForm> = {
  redevPhdPriorLandPricePerSqm: "1,200,000",
  redevPhdPriorBuildingStdPrice: "5,710,400",
  redevPhdAdjustMonths: "12",
  redevPhdPriorBasis: `2005-04-09|2005-04-30|${JIBUN}`,
};
const V = (a: AssetForm) => validateRedevelopmentAsset(a, "자산 1");
const PROVISO = /§164⑧을 준용/;
const SENT = { priorLandPricePerSqm: 1_200_000, priorBuildingStdPrice: 5_710_400, stdPriceAdjustMonths: 12 };

describe("⑧·④ — 전기 자료", () => {
  it("적용한 자료가 있으면 통과하고 세 값이 요청에 실린다", () => {
    const a = case44(APPLIED);
    expect(V(a)).toBeNull();
    expect(buildRedevelopmentPayload(a)).toMatchObject(SENT);
    expect(JSON.stringify(buildRedevelopmentPayload(a))).not.toContain("2005-04-09|"); // 적용 기준은 보내지 않는다
  });
  it("한 칸이라도 비면 막고 보내지 않는다 — 조정월수를 12로 대신하지 않는다", () => {
    for (const k of ["redevPhdPriorLandPricePerSqm", "redevPhdPriorBuildingStdPrice", "redevPhdAdjustMonths"] as const) {
      const a = case44({ ...APPLIED, [k]: "" });
      expect(V(a), k).toMatch(PROVISO);
      expect(buildRedevelopmentPayload(a), k).not.toHaveProperty("priorLandPricePerSqm");
    }
    expect(V(case44({ ...APPLIED, redevPhdPriorBuildingStdPrice: "0" }))).toBeNull();
  });
  it("취득일·최초공시일·지번이 바뀌면 옛 자료를 쓰지 않는다", () => {
    for (const over of [{ acquisitionDate: "2005-03-02" }, { redevFirstDisclosureDate: "2005-05-01" }, { addressJibun: "서울특별시 용산구 보광동 2" }]) {
      expect(V(case44({ ...APPLIED, ...over }))).toMatch(PROVISO);
    }
  });
  it("합계가 달라지면 남은 자료를 보내지 않는다", () => {
    const a = case44({ ...APPLIED, redevLandPricePerSqmAtAcq: "1,300,000" });
    expect(V(a)).toBeNull();
    expect(buildRedevelopmentPayload(a)).not.toHaveProperty("priorLandPricePerSqm");
  });
  it("②③ — 새 자산·옛 저장분은 빈 칸이고 빈 칸은 막힌다", () => {
    const old = { ...case44() } as Record<string, unknown>;
    for (const k of Object.keys(APPLIED)) delete old[k];
    const m = migrateAsset(old);
    for (const k of Object.keys(APPLIED)) expect((m as unknown as Record<string, unknown>)[k], k).toBe("");
    expect(V(m)).toMatch(PROVISO);
  });
});

function Host({ initial, spy }: { initial: AssetForm; spy: (p: Partial<AssetForm>) => void }) {
  const [asset, setAsset] = useState(initial);
  return <RedevelopmentValuationSection asset={asset} onChange={(p) => { spy(p); setAsset((a) => ({ ...a, ...p })); }} />;
}
const type = (id: string, v: string) => fireEvent.change(screen.getByTestId(id), { target: { value: v } });

describe("날짜를 고쳐 치는 도중(월·일 첫 글자 0)", () => {
  // DateInput은 연·월·일이 모두 차 있으면 「2005-04-00」·「2005-00-09」를 그대로 내보낸다.
  it.each([
    { acquisitionDate: "2005-04-00" },
    { acquisitionDate: "2005-00-09" },
    { redevFirstDisclosureDate: "2005-05-00" },
  ])("%o — 화면이 죽지 않고 판정을 미룬다", (over) => {
    const a = case44({ ...APPLIED, ...over });
    expect(() => render(<RedevelopmentValuationSection asset={a} onChange={() => {}} />)).not.toThrow();
    expect(screen.queryByTestId("redev-phd-same-sum-notice")).toBeNull();
    expect(() => V(a)).not.toThrow();
  });
});

describe("⑤ — 버튼 → 모달 → 적용", () => {
  it("세 칸을 채워 적용하면 한 번의 patch로 저장되고 미리보기가 141,221,534로 돌아온다", () => {
    const spy = vi.fn();
    render(<Host initial={case44()} spy={spy} />);
    expect(screen.queryByText("환산취득가 미리보기")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "§164⑧ 준용 가액 계산" }));
    const apply = screen.getByRole("button", { name: "적용" }) as HTMLButtonElement;
    type("sec164-7-prior-land", "1200000");
    type("sec164-7-prior-building", "5710400");
    expect(apply.disabled).toBe(true);
    type("sec164-7-adjust-months", "12");
    expect(screen.getByTestId("sec164-7-proviso-price").textContent).toBe("85,034,988");
    fireEvent.click(apply);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(Object.keys(spy.mock.calls[0][0]).sort()).toEqual(Object.keys(APPLIED).sort());
    expect(screen.getByTestId("redev-phd-proviso-applied").textContent).toContain("105,550,400");
    expect(screen.queryByTestId("redev-phd-same-sum-notice")).toBeNull();
    expect(screen.getAllByText(/141,221,534/).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "다시 계산" })).toBeTruthy();
  });

  it("전기 공시지가 조회 — 취득연도분이 취득 뒤에 공시됐으면 한 해 앞 고시분을 채우고 월수를 제안한다", async () => {
    const byYear: Record<string, unknown> = {
      "2003": { price: 945000, year: "2003", announcedDate: "2003-06-30" },
      "2004": { price: 1360000, year: "2004", announcedDate: "2004-06-30" },
      "2005": { price: 2120000, year: "2005", announcedDate: "2005-05-31" },
    };
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const q = new URL(url, "http://x").searchParams;
      expect(q.get("propertyType")).toBe("land");
      return { ok: true, json: async () => byYear[q.get("year")!] };
    }));
    render(<Host initial={case44()} spy={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "§164⑧ 준용 가액 계산" }));
    fireEvent.click(screen.getByRole("button", { name: "전기 공시지가 조회" }));
    await waitFor(() => expect(screen.getByTestId("sec164-7-lookup-message").textContent).toContain("2003년분"));
    // 입력칸 표시는 안내 문구보다 한 박자 늦게 바뀔 수 있다(CurrencyInput의 표시 동기화) — 값도 기다린다
    await waitFor(() => expect((screen.getByTestId("sec164-7-prior-land") as HTMLInputElement).value).toBe("945,000"));
    await waitFor(() => expect((screen.getByTestId("sec164-7-adjust-months") as HTMLInputElement).value).toBe("12"));
  });

  it("취득연도분이 취득 전에 공시됐으면 두 연도를 함께 한 해 옮긴다", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const y = new URL(url, "http://x").searchParams.get("year")!;
      return { ok: true, json: async () => ({ price: Number(y) * 100, year: y, announcedDate: `${y}-04-01` }) };
    }));
    render(<Host initial={case44()} spy={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "§164⑧ 준용 가액 계산" }));
    fireEvent.click(screen.getByRole("button", { name: "전기 공시지가 조회" }));
    await waitFor(() => expect((screen.getByTestId("sec164-7-prior-land") as HTMLInputElement).value).toBe("200,400"));
  });

  it("공시일을 확인하지 못하면 이전 조정월수를 남기지 않는다", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const y = new URL(url, "http://x").searchParams.get("year")!;
      return { ok: true, json: async () => ({ price: 945000, year: y }) };
    }));
    render(<Host initial={case44(APPLIED)} spy={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "다시 계산" }));
    expect((screen.getByTestId("sec164-7-adjust-months") as HTMLInputElement).value).toBe("12");
    fireEvent.click(screen.getByRole("button", { name: "전기 공시지가 조회" }));
    await waitFor(() => expect(screen.getByTestId("sec164-7-lookup-message").textContent).toContain("직접 입력"));
    await waitFor(() => expect((screen.getByTestId("sec164-7-adjust-months") as HTMLInputElement).value).toBe(""));
    expect((screen.getByRole("button", { name: "적용" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("기준이 바뀐 자료는 다시 계산하라고 알리고 모달에 옛 값을 띄우지 않는다", () => {
    render(<Host initial={case44({ ...APPLIED, acquisitionDate: "2005-03-02" })} spy={vi.fn()} />);
    expect(screen.getByTestId("redev-phd-proviso-stale")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "§164⑧ 준용 가액 계산" }));
    expect((screen.getByTestId("sec164-7-prior-land") as HTMLInputElement).value).toBe("");
  });
});

describe("전기 건물 기준시가 계산서 키", () => {
  const KEY = "bsp-asset-r-redev-prior-acq";
  const on = (over: Partial<AssetForm> = {}) => ({ assets: [{ ...case44({ ...APPLIED, ...over }), assetId: "asset-r" }] }) as unknown as Record<string, unknown>;
  it("자산 id로 환원되고 취득 시점 한 장, 제목은 «전기»다", () => {
    expect(idOfSnapshotKey(KEY)).toBe("asset-r");
    expect(snapshotKeyTimepoint(KEY)).toBe("acquisition");
    expect(phdTimepointLabel(KEY)?.timepoint).toBe("전기");
  });
  it("준용이 적용되는 동안만 계산서가 나온다", () => {
    expect(isBuildingStdSnapshotApplicable(KEY, on())).toBe(true);
    expect(isBuildingStdSnapshotApplicable(KEY, on({ redevLandPricePerSqmAtAcq: "1,300,000" }))).toBe(false);
    expect(isBuildingStdSnapshotApplicable(KEY, on({ useEstimatedAcquisition: false }))).toBe(false);
    expect(isBuildingStdSnapshotApplicable(KEY, { assets: [{ assetId: "asset-r" }] })).toBe(true);
  });
});

it("조정월수 파생 — 조회 응답의 대시 포함 공시일을 읽는다", () => {
  const hit = (announcedDate: string) => ({ price: 1, announcedDate });
  expect(deriveAdjustmentMonths("prev", hit("2004-06-30"), hit("2003-06-30")).months).toBe(12);
});
