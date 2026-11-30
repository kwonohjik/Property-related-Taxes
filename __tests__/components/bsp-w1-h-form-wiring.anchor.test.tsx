/**
 * 건물 기준시가 리뷰(2026-11) 묶음 H — 건물 기준시가 계산기 폼 배선 anchor.
 *
 * F-38: 공동주택 환산 ④ 취득당시 공시지가 조회 기준일 = 실제 취득일(형제 취득 칸과 같은 규칙).
 *       1998-03-10 취득이면 1997년분(§164③ 직전 기준시가)이 「(자동)」이어야 한다(종전 1998-06-01 → 1998).
 * G-3: 다필지 행 지번은 폼 스냅샷에 실려 이력 복원 시 그대로 돌아온다(엔진 입력에는 실리지 않는다).
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { BuildingStdPriceForm } from "@/components/calc/building-std-price/BuildingStdPriceForm";
import {
  initialBuildingStdPriceForm,
  toEngineInput,
  type BuildingStdPriceFormState,
} from "@/lib/calc/building-std-price-form";

afterEach(cleanup);

describe("[F-38] 공동주택 환산 ④ 취득당시 공시지가 — 취득일 기준", () => {
  it("취득일 1998-03-10 → ④ 「1997년 (자동)」", () => {
    render(
      <BuildingStdPriceForm
        onResult={() => {}}
        lockedTaxType="transfer"
        initialForm={{
          taxType: "transfer",
          acquisitionYear: "1998",
          acquisitionEventDate: "1998-03-10",
          apartmentConversionMode: true,
        }}
      />,
    );
    const card = screen.getByText("취득당시 토지·건물 가액(분자)").closest("div.rounded-md") as HTMLElement;
    expect(card).toBeTruthy();
    expect(within(card).getByText("1997년 (자동)")).toBeTruthy();
  });

  it("취득일 미입력 → 취득연도 기준(1998-06-01) 그대로 「1998년 (자동)」", () => {
    render(
      <BuildingStdPriceForm
        onResult={() => {}}
        lockedTaxType="transfer"
        initialForm={{ taxType: "transfer", acquisitionYear: "1998", acquisitionEventDate: "", apartmentConversionMode: true }}
      />,
    );
    const card = screen.getByText("취득당시 토지·건물 가액(분자)").closest("div.rounded-md") as HTMLElement;
    expect(within(card).getByText("1998년 (자동)")).toBeTruthy();
  });
});

describe("[G-3] 다필지 행 지번 — 스냅샷 복원 · 엔진 미도달", () => {
  const snapshot: Partial<BuildingStdPriceFormState> = {
    taxType: "inheritance_gift",
    landParcelMode: true,
    landParcels: [
      { areaM2: "100", pricePerM2: "1500000", jibun: "서울특별시 종로구 청진동 1" },
      { areaM2: "100", pricePerM2: "2600000", jibun: "서울특별시 종로구 청진동 2" },
    ],
  };

  it("JSON 왕복 스냅샷을 initialForm으로 열면 행 지번이 그대로 보인다", () => {
    const restored = JSON.parse(JSON.stringify(snapshot)) as Partial<BuildingStdPriceFormState>;
    render(<BuildingStdPriceForm onResult={() => {}} lockedTaxType="inheritance_gift" initialForm={restored} />);
    // 행 지번 칸은 AddressSearch(리뷰 보정 R-1) — 복원된 지번이 선택 요약에 보인다
    expect(within(screen.getByTestId("bsp-land-parcel-jibun-1")).getByText("서울특별시 종로구 청진동 2")).toBeTruthy();
  });

  it("엔진 입력 landParcels에는 지번이 실리지 않는다", () => {
    const input = toEngineInput({ ...initialBuildingStdPriceForm, ...snapshot, valuationYear: "2026" } as BuildingStdPriceFormState);
    expect(input.landParcels).toEqual([
      { areaM2: 100, pricePerM2: 1_500_000 },
      { areaM2: 100, pricePerM2: 2_600_000 },
    ]);
  });
});
