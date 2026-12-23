/**
 * anchor(⑤·⑦) — 일반 주택 §164⑦ 괄호 단서(§164⑧ 준용) 카드·버튼·결과 산식. 계산·전송·검증은 `phd-sec164-8-proviso-calc.anchor.test.ts`.
 * 시료: 합계 122,190,400 두 시점 같음 · 전기 1,200,000 / 5,710,400 / 12월 → 분모 123,577,066 · 85,034,988.
 */
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PreHousingDisclosureSection } from "@/components/calc/transfer/PreHousingDisclosureSection";
import { PhdConvertedPriceFill } from "@/components/calc/transfer/PhdConvertedPriceFill";
import { CarryoverEstimationSection } from "@/components/calc/transfer/CarryoverEstimationSection";
import { PreHousingDisclosureDetailSection } from "@/components/calc/results/transfer/PreHousingDisclosureDetailSection";
import { idOfSnapshotKey, phdTimepointLabel, snapshotKeyTimepoint } from "@/lib/calc/building-std-snapshot-keys";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { baseTransferInput, makeMockRates } from "../tax-engine/_helpers/mock-rates";

afterEach(cleanup);

const TD = "2026-02-16";
const JIBUN = "서울특별시 용산구 보광동 1-1";
const house = (over: Partial<AssetForm> = {}): AssetForm => ({
  ...makeDefaultAsset(1), assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2005-04-09", addressJibun: JIBUN,
  useEstimatedAcquisition: true, usePreHousingDisclosure: true, phdHousingType: "individual", acquisitionArea: "83.2",
  phdFirstDisclosureDate: "2005-04-30", phdFirstDisclosureHousingPrice: "86,000,000",
  phdLandPricePerSqmAtAcq: "1,400,000", phdBuildingStdPriceAtAcq: "5,710,400", phdLandPricePerSqmAtFirst: "1,400,000", phdBuildingStdPriceAtFirst: "5,710,400",
  ...over,
});
const APPLIED: Partial<AssetForm> = {
  phdPriorLandPricePerSqm: "1,200,000", phdPriorBuildingStdPrice: "5,710,400", phdAdjustMonths: "12", phdPriorBasis: `2005-04-09|2005-04-30|${JIBUN}`,
};
const LAUNCH = { name: "§164⑧ 준용 가액 계산" };
const type = (id: string, v: string) => fireEvent.change(screen.getByTestId(id), { target: { value: v } });
function applyPrior() {
  fireEvent.click(screen.getByRole("button", LAUNCH));
  type("sec164-7-prior-land", "1200000");
  type("sec164-7-prior-building", "5710400");
  type("sec164-7-adjust-months", "12");
  expect(screen.getByTestId("sec164-7-proviso-price").textContent).toBe("85,034,988");
  fireEvent.click(screen.getByRole("button", { name: "적용" }));
}

function Host({ initial, spy = () => {}, fill }: { initial: AssetForm; spy?: (p: Partial<AssetForm>) => void; fill?: (v: string) => void }) {
  const [asset, setAsset] = useState(initial);
  const onChange = (p: Partial<AssetForm>) => {
    spy(p);
    setAsset((a) => ({ ...a, ...p }));
  };
  return fill ? (
    <PhdConvertedPriceFill asset={asset} transferDate={TD} onAssetChange={onChange} onFill={fill} />
  ) : (
    <PreHousingDisclosureSection asset={asset} transferDate={TD} onChange={onChange} />
  );
}

describe("⑤ 환산 경로", () => {
  it("버튼 → 모달 → 적용: 네 칸을 한 patch로 저장하고 적용 내역으로 바뀐다", () => {
    const spy = vi.fn();
    const { container } = render(<Host initial={house()} spy={spy} />);
    expect(screen.getByTestId("phd-same-sum-notice").textContent).toContain("§164⑧을 준용해야 합니다");
    expect(container.querySelector('[data-field="phdPriorLandPricePerSqm"] button')).toBeTruthy();
    applyPrior();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(Object.keys(spy.mock.calls[0][0]).sort()).toEqual(Object.keys(APPLIED).sort());
    expect(screen.getByTestId("phd-proviso-applied").textContent).toContain("105,550,400");
    expect(screen.queryByTestId("phd-same-sum-notice")).toBeNull();
    expect(screen.getByRole("button", { name: "다시 계산" })).toBeTruthy();
  });
  it("합계가 다르면 카드가 없다 · 기준이 바뀐 자료는 다시 계산하라고 알린다", () => {
    render(<Host initial={house({ ...APPLIED, phdBuildingStdPriceAtFirst: "5,800,000" })} />);
    expect(screen.queryByTestId("phd-proviso-applied")).toBeNull();
    expect(screen.queryByTestId("phd-same-sum-notice")).toBeNull();
    cleanup();
    render(<Host initial={house({ ...APPLIED, acquisitionDate: "2005-03-02" })} />);
    expect(screen.getByTestId("phd-proviso-stale")).toBeTruthy();
  });
  it("토지·건물 취득일이 다르면 안내만 하고 버튼을 두지 않는다", () => {
    render(<Host initial={house({ hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "2004-03-02" })} />);
    expect(screen.getByTestId("phd-same-sum-notice").textContent).toContain("취득일이 달라");
    expect(screen.queryByRole("button", LAUNCH)).toBeNull();
  });
  it.each([{ acquisitionDate: "2005-04-00" }, { phdFirstDisclosureDate: "2005-00-30" }])("날짜 입력 도중(%o) — 화면이 죽지 않는다", (over) => {
    expect(() => render(<Host initial={house({ ...APPLIED, ...over })} />)).not.toThrow();
  });
});

it("1985.1.1. 전 취득 — 전기를 1985.1.1. 취득 기준으로 찾는다(엔진의 의제취득일과 같은 날)", async () => {
  const years: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    years.push(new URL(url, "http://x").searchParams.get("year")!);
    return { ok: false, json: async () => ({}) };
  }));
  render(<Host initial={house({ acquisitionDate: "1980-03-01", phdFirstDisclosureDate: "1986-06-01" })} />);
  fireEvent.click(screen.getByRole("button", LAUNCH));
  fireEvent.click(screen.getByRole("button", { name: "전기 공시지가 조회" }));
  await waitFor(() => expect(screen.getByTestId("sec164-7-lookup-message").textContent).toContain("1983년분"));
  expect(years.sort()).toEqual(["1983", "1984", "1985"]);
  vi.unstubAllGlobals();
});

describe("⑤ 계산 보조(감정가액)", () => {
  it("전기 자료를 적용하면 채우기 버튼이 준용 가액을 넣는다", () => {
    const fill = vi.fn();
    render(<Host initial={house({ useEstimatedAcquisition: false, isAppraisalAcquisition: true, usePreHousingDisclosure: false })} fill={fill} />);
    const button = () => screen.getByRole("button", { name: /계산해 채우기/ }) as HTMLButtonElement;
    expect(button().disabled).toBe(true);
    expect(screen.getByTestId("phd-same-sum-notice").textContent).not.toContain("3-시점 환산");
    applyPrior();
    expect(document.body.textContent).toContain("§164⑧ 준용 분모 123,577,066");
    fireEvent.click(button());
    expect(String(fill.mock.calls[0][0]).replace(/,/g, "")).toBe("85034988");
  });
});

describe("⑤ 이월과세", () => {
  it("증여자 취득일로 판정하고, 저장한 기준이 자산에 남는다", () => {
    const spy = vi.fn();
    const base = makeDefaultAsset(1);
    const initial = house({
      acquisitionCause: "carryover_gift", acquisitionDate: "2021-06-01", useEstimatedAcquisition: false, usePreHousingDisclosure: false,
      carryover: { ...(base.carryover ?? {}), donorAcquisitionDate: "2005-04-09", giftRegistryDate: "2021-06-01", useEstimatedAcquisition: true, estimationMode: "phd" } as never,
    });
    function CarryHost() {
      const [asset, setAsset] = useState(initial);
      const onAssetChange = (p: Partial<AssetForm>) => {
        spy(p);
        setAsset((a) => ({ ...a, ...p }));
      };
      return <CarryoverEstimationSection asset={asset} carryover={asset.carryover!} transferDate={TD} onCarryoverChange={() => {}} onAssetChange={onAssetChange} />;
    }
    render(<CarryHost />);
    applyPrior();
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ phdPriorBasis: `2005-04-09|2005-04-30|${JIBUN}` }));
    expect(screen.getByTestId("phd-proviso-applied")).toBeTruthy();
  });
});

describe("⑦ 결과 카드", () => {
  const run = (proviso: boolean) =>
    calculateTransferTax(
      baseTransferInput({
        propertyType: "housing", transferPrice: 1_000_000_000, transferDate: new Date("2026-02-16"), acquisitionDate: new Date("2005-04-09"), landAcquisitionDate: new Date("2005-04-09"),
        acquisitionPrice: 0, useEstimatedAcquisition: true, acquisitionMethod: "estimated", expenses: 0, isOneHousehold: false, householdHousingCount: 2,
        preHousingDisclosure: {
          firstDisclosureDate: new Date("2005-04-30"), firstDisclosureHousingPrice: 86_000_000, landArea: 83.2,
          landPricePerSqmAtAcquisition: 1_400_000, buildingStdPriceAtAcquisition: 5_710_400,
          landPricePerSqmAtFirstDisclosure: 1_400_000, buildingStdPriceAtFirstDisclosure: proviso ? 5_710_400 : 5_800_000,
          transferHousingPrice: 400_000_000, landPricePerSqmAtTransfer: 4_000_000, buildingStdPriceAtTransfer: 5_000_000,
          priorLandPricePerSqm: 1_200_000, priorBuildingStdPrice: 5_710_400, stdPriceAdjustMonths: 12,
        },
      } as never),
      makeMockRates(),
    );
  it("전기 합계·준용 분모 산식을 보이고 환산 산식의 분모를 바꾼다 / 준용이 아니면 종전 그대로", () => {
    const { container } = render(<PreHousingDisclosureDetailSection result={run(true)} />);
    const box = screen.getByTestId("phd-sec164-8-proviso-detail").textContent!;
    for (const v of ["105,550,400", "123,577,066", "보유월수 1", "조정월수 12"]) expect(box).toContain(v);
    expect(container.textContent).toContain("§164⑧ 준용 분모 123,577,066");
    expect(container.textContent).toContain("85,034,988");
    cleanup();
    const plain = render(<PreHousingDisclosureDetailSection result={run(false)} />);
    expect(screen.queryByTestId("phd-sec164-8-proviso-detail")).toBeNull();
    expect(plain.container.textContent).toContain("최초공시일 합계 122,280,000");
  });
});

it("전기 건물 계산서 키 — 자산 id로 환원되고 취득 시점 한 장, 제목은 «전기»", () => {
  const KEY = "bsp-asset-r-phd-prior-acq";
  expect(idOfSnapshotKey(KEY)).toBe("asset-r");
  expect(snapshotKeyTimepoint(KEY)).toBe("acquisition");
  expect(phdTimepointLabel(KEY)).toMatchObject({ timepoint: "전기", category: "housing" });
});
