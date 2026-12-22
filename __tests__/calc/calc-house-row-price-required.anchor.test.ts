/**
 * anchor — 양도세 계산기 ⑧: 다른 보유 주택 행의 공시가격은 결론에 쓰일 때만 필수(`calcHouseRowPriceRequired`).
 * 교재 서초 A주택 교환 사례: 수도권 B주택 공시가격 0원·1원·1억·10억 모두 같은 세액(32,685,000)이었는데 ⑧이 입력을 강제했다.
 */
import { describe, it, expect } from "vitest";
import { collectStep1Issues } from "@/lib/calc/transfer-tax-validate-step1";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { HouseEntry, TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetReductionForm } from "@/lib/stores/calc-wizard-asset-reduction";

const SEOCHO = "1165010800"; // 서울 서초구 서초동 — 지역기준
const ASAN = "4420010100"; // 충남 아산 — 가액기준

function house(over: Partial<HouseEntry> = {}): HouseEntry {
  return {
    id: "h1",
    region: "capital",
    regionCode: SEOCHO,
    acquisitionDate: "2015-01-01",
    officialPrice: "",
    isInherited: false,
    isLongTermRental: false,
    isApartment: true,
    isOfficetel: false,
    isUnsoldHousing: false,
    ...over,
  };
}

function priceIssue(h: HouseEntry, over: Partial<TransferFormData> = {}): boolean {
  const f = createDefaultTransferFormData();
  f.assets[0] = { ...f.assets[0], assetKind: "housing", acquisitionDate: "2010-01-01" };
  const form = { ...f, transferDate: "2026-02-03", filingDate: "2026-04-30", householdHousingCount: "2", houses: [h], ...over };
  return collectStep1Issues(form).some((i) => i.message.includes("기준시가(공시가격)를 입력하세요"));
}

describe("계산기 ⑧ 명부 행 공시가격 — 결론에 쓰일 때만 필수", () => {
  it("P2-1 수도권(지역기준)·임대 아님 → 비워도 막지 않는다", () => {
    expect(priceIssue(house())).toBe(false);
  });

  it("P2-2 가액기준 지역(§167의3①1호 3억 이하 불산입) → 막는다", () => {
    expect(priceIssue(house({ region: "non_capital", regionCode: ASAN }))).toBe(true);
  });

  it("P2-3 법정동코드 없이 지역 구분만 수도권 밖 → 막는다", () => {
    expect(priceIssue(house({ region: "non_capital", regionCode: undefined }))).toBe(true);
  });

  it("P2-4 수도권이라도 장기임대 행(임대개시·취득 당시 가격 대체값) → 막는다", () => {
    expect(priceIssue(house({ isLongTermRental: true }))).toBe(true);
  });

  it("P2-5 수도권이라도 §99의4⑤ 범위(2019~2020 양도 + 농어촌주택 선언) → 막는다", () => {
    const f = createDefaultTransferFormData();
    const rural = { type: "new_99_4_rural" } as AssetReductionForm;
    const assets = [{ ...f.assets[0], assetKind: "housing" as const, acquisitionDate: "2010-01-01", reductions: [rural] }];
    expect(priceIssue(house(), { transferDate: "2020-06-01", filingDate: "2020-08-31", assets })).toBe(true);
    // 범위 밖 양도일(2021)이면 ⑤가 평가되지 않아 막지 않는다
    expect(priceIssue(house(), { transferDate: "2021-06-01", filingDate: "2021-08-31", assets })).toBe(false);
  });
});
