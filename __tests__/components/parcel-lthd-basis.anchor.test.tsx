/** anchor — 필지별 계산 내역: 비사업용 토지 연혁이 걸린 필지는 공제 근거 문구를, 아니면 종전 「(율%)」 라벨을 보인다. */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { ParcelDisclosure } from "@/components/calc/results/transfer/ParcelDisclosure";
import { resolveParcelLthd } from "@/lib/tax-engine/multi-parcel-lthd";

afterEach(cleanup);

const show = (nonBusinessLandRatio?: number, rateBasis?: string, expropriationEligible?: boolean) => {
  const l = resolveParcelLthd({ gain: 200_000_000, acquisitionDate: new Date("2003-01-01"), transferDate: new Date("2015-06-01"), isUnregistered: false, nonBusinessLandRatio });
  const pr = {
    id: "p1", allocatedTransferPrice: 250_000_000, acquisitionPrice: 50_000_000, estimatedDeduction: 0, expenses: 0, transferGain: 200_000_000, holdingYears: l.holdingYears,
    longTermHoldingRate: l.rate, longTermHoldingDeduction: l.deduction, ...(l.basis ? { lthdBasis: l.basis } : {}), transferIncome: 200_000_000 - l.deduction,
    didUseReplotting: false, effectiveAcquisitionDate: new Date("2003-01-01"), ...(rateBasis ? { rateBasis } : {}), ...(expropriationEligible === undefined ? {} : { expropriationEligible }),
  };
  render(<ParcelDisclosure pr={pr} idx={0} />);
};

it("부분 비사업용 — 두 파트의 공제율을 적고 한 가지 율로 적지 않는다", () => {
  show(0.8);
  expect(screen.getByTestId("parcel-lthd-basis").textContent).toContain("비사업용 파트 양도차익 160,000,000 × 0%");
  expect(screen.queryByText("장기보유특별공제 (30%)")).toBeNull();
});
it("전량 비사업용 — 배제 사유를 적는다", () => {
  show(1);
  expect(screen.getByTestId("parcel-lthd-basis").textContent).toContain("2016.1.1. 전 양도분은 장기보유특별공제 배제");
});
it("비사업용이 아니면 종전 라벨", () => {
  show();
  expect(screen.getByText("장기보유특별공제 (30%)")).toBeTruthy();
  expect(screen.queryByTestId("parcel-lthd-basis")).toBeNull();
});
it("필지별 세율 — 엔진이 문구를 줄 때만 보인다", () => {
  show(undefined, "보유 1년 미만 — 50%");
  expect(screen.getByTestId("parcel-rate-basis").textContent).toBe("세율(필지 취득일 기준): 보유 1년 미만 — 50%");
  cleanup();
  show();
  expect(screen.queryByTestId("parcel-rate-basis")).toBeNull();
});
it.each([[true, "감면대상"], [false, "감면 제외"]])("수용 감면 요건 — 필지마다 갈린 자산에만 보인다(%s)", (eligible, text) => {
  show(undefined, undefined, eligible);
  expect(screen.getByTestId("parcel-expropriation-basis").textContent).toContain(text);
  cleanup();
  show();
  expect(screen.queryByTestId("parcel-expropriation-basis")).toBeNull();
});
