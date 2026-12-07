/**
 * @vitest-environment jsdom
 *
 * MHS2612-MS-08 UI — 중과 메뉴 Step3 소재지: 고른 동·호를 저장하고 M1 조회에 싣는다. 상세주소만 고치면 유지, 새 지번·지우기면 비운다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { Step3 } from "@/app/calc/one-house-exemption/steps/Step3";
import { createInitialOneHouseJudgmentForm, type OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";

type AddrValue = { jibun: string; pnu?: string; dong?: string; ho?: string; detail?: string; road?: string; building?: string };
const seen = vi.hoisted(() => ({
  addr: [] as { value: Record<string, unknown>; onChange: (v: Record<string, unknown>) => void }[],
  price: [] as { dong?: string; ho?: string; jibun?: string }[],
}));
vi.mock("@/components/ui/address-search", () => ({
  AddressSearch: (p: { value: Record<string, unknown>; onChange: (v: Record<string, unknown>) => void }) => {
    seen.addr.push(p);
    return null;
  },
}));
vi.mock("@/components/calc/inputs/HousingStdPriceLookupField", () => ({
  HousingStdPriceLookupField: (p: { dong?: string; ho?: string; jibun?: string }) => {
    seen.price.push(p);
    return null;
  },
}));
afterEach(() => {
  cleanup();
  seen.addr.length = 0;
  seen.price.length = 0;
});

function baseForm(over: Record<string, unknown> = {}): OneHouseJudgmentFormData {
  const f = createInitialOneHouseJudgmentForm();
  return {
    ...f,
    isOneHousehold: true,
    transferDate: "2024-06-01",
    contractTotalPrice: "500000000",
    assets: [{ ...f.assets[0], assetKind: "housing", acquisitionDate: "2015-01-01", addressJibun: "서울 강남구 역삼동 1-1", regionCode: "1168010100", ...over }],
  } as OneHouseJudgmentFormData;
}
function mount(form: OneHouseJudgmentFormData) {
  const patches: Partial<OneHouseJudgmentFormData>[] = [];
  render(<Step3 form={form} onChange={(p) => patches.push(p)} menu="surcharge" />);
  const last = seen.addr.at(-1)!;
  const assetPatch = () => (patches.at(-1)?.assets as Record<string, unknown>[] | undefined)?.[0] ?? {};
  return { last, assetPatch };
}
const pick = (v: AddrValue) => v as unknown as Record<string, unknown>;

describe("MHS2612-MS-08 소재지 동·호 저장", () => {
  it("[1] 동·호가 실린 선택 → addressDong/Ho 저장", () => {
    const { last, assetPatch } = mount(baseForm());
    last.onChange(pick({ jibun: "서울 강남구 역삼동 1-1", road: "", building: "", detail: "", pnu: "1168010100100010001", dong: "101", ho: "1203" }));
    expect(assetPatch().addressDong).toBe("101");
    expect(assetPatch().addressHo).toBe("1203");
  });
  it("[1b] 저장된 동·호가 value와 M1 조회에 실린다", () => {
    mount(baseForm({ addressDong: "101", addressHo: "1203" }));
    expect(seen.addr.at(-1)!.value.dong).toBe("101");
    expect(seen.addr.at(-1)!.value.ho).toBe("1203");
    expect(seen.price.at(-1)).toMatchObject({ dong: "101", ho: "1203" });
  });
  it("[2] 상세주소만 수정({...value, detail}) → 동·호 유지", () => {
    const { last, assetPatch } = mount(baseForm({ addressDong: "101", addressHo: "1203" }));
    last.onChange({ ...last.value, detail: "301호" });
    expect(assetPatch().addressDong).toBe("101");
    expect(assetPatch().addressHo).toBe("1203");
  });
  it("[3] 새 지번(동·호 없음)·지우기 → 비움", () => {
    const a = mount(baseForm({ addressDong: "101", addressHo: "1203" }));
    a.last.onChange(pick({ jibun: "서울 강남구 삼성동 5", road: "", building: "", detail: "", pnu: "1168010500100050000" }));
    expect(a.assetPatch().addressDong).toBe("");
    expect(a.assetPatch().addressHo).toBe("");
    cleanup();
    const b = mount(baseForm({ addressDong: "101", addressHo: "1203" }));
    b.last.onChange(pick({ jibun: "", road: "", building: "", detail: "", pnu: "" }));
    expect(b.assetPatch().addressDong).toBe("");
    expect(b.assetPatch().addressHo).toBe("");
  });
});
