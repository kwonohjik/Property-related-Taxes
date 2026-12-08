/**
 * RO2612 history-restore-06 — 취득세·재산세·종부세 이력의 「이 조건으로 재계산」·「편집」이
 * 저장된 입력을 복원하지 않던 결함.
 *
 * 종전 `resumeCalculationRecord`는 세 세목에서 **hydrate 없이 이동만** 했다:
 *   - 취득세·재산세는 폼이 `useState(INITIAL_FORM)`이라 **빈 폼**이 열렸다.
 *   - 종부세는 sessionStorage persist store라 **같은 탭의 직전 입력**(다른 계산)이 열렸다.
 *
 * 이제 다른 세목과 같은 방식으로 복원한다:
 *   - 취득세·재산세 — 증여·상속세처럼 sessionStorage(`acquisitionTaxResumeInput`·
 *     `propertyTaxResumeInput`)로 넘기고 폼이 마운트 때 1회 소비한다.
 *   - 종부세 — 주식·판정 메뉴처럼 store를 직접 채운다(결과는 비운다).
 * 옛 이력(필드 누락)은 각 세목의 normalize를 거쳐 기본값으로 내려앉는다.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, waitFor } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/storage/use-auto-save-calculation", () => ({
  useAutoSaveCalculation: () => ({ savedId: null }),
}));

import { resumeCalculationRecord } from "@/lib/calc/history-resume-entry";
import { AcquisitionTaxForm } from "@/components/calc/AcquisitionTaxForm";
import { PropertyTaxForm } from "@/components/calc/PropertyTaxForm";
import { INITIAL_FORM as ACQ_INITIAL } from "@/components/calc/acquisition/shared";
import { normalizeAcquisitionForm } from "@/components/calc/acquisition/normalize";
import { INITIAL_FORM as PROPERTY_INITIAL } from "@/components/calc/property/shared";
import {
  useComprehensiveWizardStore,
  defaultFormData,
  makeProperty,
} from "@/lib/stores/comprehensive-wizard-store";
import type { CalculationRecord } from "@/lib/storage/types";

afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

function record(taxType: string, inputData: Record<string, unknown>): CalculationRecord {
  return {
    id: "r1", userId: "u", taxType, title: "t", inputData,
    resultData: { totalTax: 1 }, taxLawVersion: "2026-01-01",
    linkedCalculationId: null, clientId: null,
    createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z",
  } as unknown as CalculationRecord;
}

describe("취득세 — 이력 재개가 입력을 복원한다", () => {
  const ACQ_INPUT = {
    ...ACQ_INITIAL,
    propertyType: "housing",
    acquisitionCause: "purchase",
    reportedPrice: "512340000",
    balancePaymentDate: "2026-03-02",
    dong: "101",
    ho: "1203",
  };

  it("[RA-1] 재개는 입력을 sessionStorage로 넘기고 취득세 마법사로 이동한다", async () => {
    const push = vi.fn();
    expect(await resumeCalculationRecord(record("acquisition", ACQ_INPUT), { push } as never)).toBeNull();
    expect(push).toHaveBeenCalledWith("/calc/acquisition-tax");
    expect(JSON.parse(sessionStorage.getItem("acquisitionTaxResumeInput")!)).toEqual(ACQ_INPUT);
  });

  it("[RA-2] 폼이 마운트 때 1회 소비해 저장된 취득가액을 채운다", async () => {
    sessionStorage.setItem("acquisitionTaxResumeInput", JSON.stringify(ACQ_INPUT));
    render(<AcquisitionTaxForm />);
    await waitFor(() => expect(screen.getByDisplayValue("512,340,000")).toBeTruthy());
    expect(sessionStorage.getItem("acquisitionTaxResumeInput")).toBeNull();
  });

  it("[RA-3] normalize가 현재 폼의 모든 칸을 보존한다 — 빠진 칸은 옛 이력 복원에서 조용히 지워진다", () => {
    // 기본값이 undefined인 칸은 타입을 모르므로 문자열·boolean 두 표식으로 각각 돌려 하나라도 살아남으면 보존으로 본다.
    const lostWith = (undefinedMarker: (k: string) => unknown): string[] => {
      const marked: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(ACQ_INITIAL)) {
        marked[k] =
          v === undefined ? undefinedMarker(k)
          : typeof v === "boolean" ? !v
          : typeof v === "string" ? `v-${k}`
          : v;
      }
      const normalized = normalizeAcquisitionForm(marked) as unknown as Record<string, unknown>;
      return Object.keys(ACQ_INITIAL).filter(
        (k) => JSON.stringify(normalized[k]) !== JSON.stringify(marked[k]),
      );
    };
    const asString = lostWith((k) => `v-${k}`);
    const asBoolean = lostWith(() => true);
    expect(asString.filter((k) => asBoolean.includes(k))).toEqual([]);
  });

  it("[RA-4] 옛 이력(칸 누락)도 기본값으로 채워 열린다", async () => {
    sessionStorage.setItem(
      "acquisitionTaxResumeInput",
      JSON.stringify({ propertyType: "housing", acquisitionCause: "purchase", reportedPrice: "300000000" }),
    );
    render(<AcquisitionTaxForm />);
    await waitFor(() => expect(screen.getByDisplayValue("300,000,000")).toBeTruthy());
  });
});

describe("재산세 — 이력 재개가 입력을 복원한다", () => {
  const PROPERTY_INPUT = {
    ...PROPERTY_INITIAL,
    objectType: "housing",
    publishedPrice: "456780000",
    buildingStdSnapshots: { k: { x: 1 } },
  };

  it("[RP-1] 재개는 입력을 sessionStorage로 넘기고 재산세 마법사로 이동한다", async () => {
    const push = vi.fn();
    expect(await resumeCalculationRecord(record("property", PROPERTY_INPUT), { push } as never)).toBeNull();
    expect(push).toHaveBeenCalledWith("/calc/property-tax");
    expect(JSON.parse(sessionStorage.getItem("propertyTaxResumeInput")!)).toEqual(PROPERTY_INPUT);
  });

  it("[RP-2] 폼이 마운트 때 1회 소비해 저장된 공시가격을 채운다", async () => {
    sessionStorage.setItem("propertyTaxResumeInput", JSON.stringify(PROPERTY_INPUT));
    render(<PropertyTaxForm />);
    await waitFor(() => expect(screen.getByDisplayValue("456,780,000")).toBeTruthy());
    expect(sessionStorage.getItem("propertyTaxResumeInput")).toBeNull();
  });

  it("[RP-3] 옛 이력(칸 누락)도 기본값으로 채워 열린다", async () => {
    sessionStorage.setItem(
      "propertyTaxResumeInput",
      JSON.stringify({ objectType: "housing", publishedPrice: "222000000" }),
    );
    render(<PropertyTaxForm />);
    await waitFor(() => expect(screen.getByDisplayValue("222,000,000")).toBeTruthy());
  });
});

describe("종부세 — 이력 재개가 직전 세션 입력이 아닌 그 이력의 입력을 연다", () => {
  it("[RC-1] store의 직전 입력·결과를 이력 입력으로 바꾸고 첫 단계로 간다", async () => {
    // 같은 탭의 직전 계산 B(주택 2채 + 결과)
    useComprehensiveWizardStore.setState({
      currentStep: 4,
      formData: {
        ...defaultFormData,
        properties: [
          { ...makeProperty(), assessedValue: "900000000" },
          { ...makeProperty(), assessedValue: "800000000" },
        ],
      },
      result: { totalTax: 999 } as never,
    });
    const recordProperty = { ...makeProperty(), assessedValue: "1500000000" };
    const push = vi.fn();
    expect(
      await resumeCalculationRecord(
        record("comprehensive_property", {
          ...defaultFormData,
          assessmentYear: "2025",
          properties: [recordProperty],
          buildingStdSnapshots: { k: { x: 1 } },
        }),
        { push } as never,
      ),
    ).toBeNull();
    expect(push).toHaveBeenCalledWith("/calc/comprehensive-tax");
    const s = useComprehensiveWizardStore.getState();
    expect(s.currentStep).toBe(0);
    expect(s.result).toBeNull();
    expect(s.formData.assessmentYear).toBe("2025");
    expect(s.formData.properties.map((p) => p.assessedValue)).toEqual(["1500000000"]);
    expect("buildingStdSnapshots" in s.formData).toBe(false);
  });

  it("[RC-2] 옛 이력(칸 누락)은 기본값으로 채운다 — 행 단위 보강도 sessionStorage 복원과 같다", async () => {
    const { section8para4Type: _a, ownershipRatio: _b, ...oldRow } = makeProperty();
    void _a;
    void _b;
    await resumeCalculationRecord(
      record("comprehensive_property", {
        assessmentYear: "2024",
        taxpayerType: "individual",
        properties: [{ ...oldRow, assessedValue: "700000000" }],
      }),
      { push: vi.fn() } as never,
    );
    const fd = useComprehensiveWizardStore.getState().formData;
    expect(fd.assessmentYear).toBe("2024");
    expect(fd.landAggregateParcels).toEqual([]);
    expect(fd.landAggregate).toEqual(defaultFormData.landAggregate);
    expect(fd.previousYearCapMode).toBe("none");
    expect(fd.properties[0].assessedValue).toBe("700000000");
    expect(fd.properties[0].section8para4Type).toBe("none");
    expect(fd.properties[0].ownershipRatio).toBe("100");
  });
});
