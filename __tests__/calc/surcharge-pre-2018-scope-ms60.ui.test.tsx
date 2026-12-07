/**
 * @vitest-environment jsdom
 *
 * MHS2612-MS-60 UI — Step3 M1 hint: 2018-04-01 전 양도는 범위 밖 문구, 그 밖에는 가액기준/지역기준 문구.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { Step3 } from "@/app/calc/one-house-exemption/steps/Step3";
import { createInitialOneHouseJudgmentForm, type OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";

vi.mock("@/components/ui/address-search", () => ({ AddressSearch: () => null }));
afterEach(cleanup);

function text(transferDate: string, regionCode: string): string {
  const f = createInitialOneHouseJudgmentForm();
  const form = {
    ...f,
    isOneHousehold: true,
    transferDate,
    contractTotalPrice: "500000000",
    assets: [{ ...f.assets[0], assetKind: "housing", acquisitionDate: "2005-01-01", regionCode }],
  } as OneHouseJudgmentFormData;
  const { container } = render(<Step3 form={form} onChange={() => {}} menu="surcharge" />);
  const t = container.textContent ?? "";
  cleanup();
  return t;
}

describe("MHS2612-MS-60 M1 hint 날짜 분기", () => {
  it("[1] 2017-06-01 가액기준 → 범위 밖 문구 · 가액기준 문구 없음", () => {
    const t = text("2017-06-01", "4420010100");
    expect(t).toContain("2018년 4월 1일 전 양도는 이 메뉴가 다주택 중과를 판정하지 않습니다");
    expect(t).not.toContain("가액기준 지역 주택입니다");
  });
  it("[3] 2018-04-01 가액기준 → 가액기준 문구(회귀 가드)", () => {
    const t = text("2018-04-01", "4420010100");
    expect(t).toContain("가액기준 지역 주택입니다");
    expect(t).not.toContain("2018년 4월 1일 전 양도는");
  });
  it("[4] 2018-04-01 지역기준 → 지역기준 문구", () => {
    expect(text("2018-04-01", "1168010100")).toContain("지역기준 지역은 주택 수와 무관합니다");
  });
});
