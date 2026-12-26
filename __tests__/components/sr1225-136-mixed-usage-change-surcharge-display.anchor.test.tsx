/**
 * anchor ⑦ SR1225-136(사용자 결정 14) — 상가에서 바꾼 부분에만 다주택 중과가 걸린 겸용 결과(당초 주택분은 §155① 일시적 2주택으로 비과세)를
 * 결과 화면 · 상세명세서 · 신고서 표가 금액과 맞게 그린다. 겸용 PDF는 이 결과 화면의 브라우저 인쇄다(`MixedUseResultCard` 주석).
 * 종전: 당초 주택분이 비과세라 판정 카드를 그리지 않았고, 바꾼 부분 장특은 「표1 24%」로 적혔다(중과 반영 전).
 * 폼 → ④ → route → 엔진 → 화면 경로 그대로 렌더한다. 시료: 강남 2014-03-15 환산취득 · 2026-06-10 양도 · 용도변경 2026-01-10 · 신규주택 2025-02-01.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));

import { loadFallbackTransferRates, preloadTaxRates } from "@/lib/db/tax-rates";
import { MixedUseResultCard } from "@/components/calc/results/mixed-use/MixedUseResultCard";
import { mixedUseToFilingResult } from "@/components/calc/results/mixed-use/MixedUseResultCardAdapter";
import { buildStatementItems } from "@/components/calc/results/transfer/DetailedStatementHelpers";
import { MIX, mkForm, other, run, type J } from "../api/_helpers/sr1225-mixed-forms";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});
afterEach(cleanup);

const PART = { partialChangeAcqResidentialArea: "100", partialChangeAcqCommercialArea: "200", mixedAcqHousingPrice: "200000000" };
const C2H = (price: string): J =>
  MIX({
    useEstimatedAcquisition: true, fixedAcquisitionPrice: "", hasPartialUsageChange: true, partialChangeDirection: "commercial_to_house",
    partialChangeDate: "2026-01-10", actualSalePrice: price, ...PART,
  });
const EXCLUDED = "다주택 중과 대상이라 장기보유특별공제 배제(소득세법 §95② 본문 괄호·§104⑦ — 당초 주택분과 달리 1세대1주택 의제 주택의 중과 배제 없음 · 확인 필요)";

const TEMP2 = [other("n1", { acquisitionDate: "2025-02-01" })];
async function show(price: string, houses: J[] = TEMP2, o: J = {}, form0: J = {}) {
  const form = mkForm({ assets: [{ ...C2H(price), ...o }], houses, form: form0 });
  const r = await run(form);
  const text = render(<MixedUseResultCard breakdown={r.result} formData={form} />).container.textContent ?? "";
  const items = buildStatementItems(mixedUseToFilingResult(r.result), form, form.assets[0], undefined, undefined);
  return { r, text, item: (k: string) => items.get(k)! };
}

describe("SR1225-136 결정 14 — 바꾼 부분 중과 표시", () => {
  it("11억(당초 주택분 비과세) — 판정 카드 · 비과세 행 · 장특 배제 · 세율 파트 이름 · 신고서 세율구분", async () => {
    const { r, text, item } = await show("1100000000");
    expect(r.tax).toBe(118_607_175);
    expect(text).toContain("다주택 중과세 판정 상세"); // 종전: 당초 주택분이 비과세라 그리지 않았다
    // D2-R2 — 어느 부분 판정인지 머리말. 당초 주택분은 비과세라 그 판정 카드는 그리지 않는다.
    expect(text).toContain("다주택 중과 판정 — 상가에서 바꾼 부분");
    expect(text).not.toContain("다주택 중과 판정 — 당초 주택분");
    expect(text.split("다주택 중과세 판정 상세").length - 1).toBe(1);
    expect(text).toContain("미달로 과세 · 그 부분은 다주택 중과(장기보유특별공제 배제))");
    expect(text).toContain("장기보유공제 (바꾼 부분 배제(다주택 중과))");
    expect(text).toContain(`바꾼 부분 224,015,301 — ${EXCLUDED}`);
    expect(text).not.toContain("바꾼 부분 표1 24.00%");
    expect(text).toContain("주택(상가에서 바꾼 부분)"); // §104⑤2호 파트 이름
    // 상세명세서 — 장특 0을 «배제»로 설명한다
    expect(item("ltHousingPart")).toMatchObject({ value: 0, formula: `바꾼 부분 224,015,301 — ${EXCLUDED} → 0` });
    expect(item("ltHousingResidence").formula).toBe("0 (당초 주택분 비과세 · 바꾼 부분은 장기보유특별공제 배제 — 거주기간 공제 없음)");
    // 신고서 ③ 세율구분 — 주택 열은 바꾼 부분의 2주택 중과 코드, 상가 열은 기본세율(한 열에 두 호가 섞이지 않는다)
    expect(text).toContain("세율구분 코드-1-471-471-101-10");
  });

  it("20억(당초 주택분 12억 초과 안분 과세) — 당초 주택분 표1 · 바꾼 부분 배제, 주택 열은 두 호가 섞여 비운다", async () => {
    const { r, text, item } = await show("2000000000");
    expect(r.tax).toBe(257_034_547);
    expect(text).toContain("장기보유공제 (당초 주택분 표1 24.00% · 바꾼 부분 배제(다주택 중과))");
    expect(item("ltHousingPart").formula).toBe(`당초 주택분 34,926,545 × 표1 [보유 12년 24%] = 8,382,370 + 바꾼 부분 410,900,547 — ${EXCLUDED} → 8,382,370`);
    expect(text).toContain("세율구분 코드---1-101-10");
    // D2-R2 — 당초 주택분이 과세돼도 바꾼 부분 판정을 따로 그린다(종전: 당초 주택분 판정 「일시적 2주택 특례」 배제 카드 하나뿐).
    expect(text).toContain("다주택 중과 판정 — 당초 주택분");
    expect(text).toContain("다주택 중과 판정 — 상가에서 바꾼 부분");
    expect(text.split("다주택 중과세 판정 상세").length - 1).toBe(2);
    const changedCard = text.slice(text.indexOf("다주택 중과 판정 — 상가에서 바꾼 부분"));
    expect(changedCard).not.toContain("일시적 2주택 특례");
    expect(text.slice(text.indexOf("다주택 중과 판정 — 당초 주택분"), text.indexOf("다주택 중과 판정 — 상가에서 바꾼 부분"))).toContain("일시적 2주택 특례");
  });

  it("D2-R3 3주택(§155① + §155② 상속주택) — 장특 배제 문구에 2주택 호(15호)를 적지 않는다", async () => {
    const inh = other("n2", { isInherited: true, inheritedDate: "2020-05-01", acquisitionDate: "2020-05-01", decedentSameHouseholdAtInheritance: false, decedentHouseholdSeparate: true });
    const { r, text, item } = await show("1100000000", [...TEMP2, inh]);
    expect(r.tax).toBe(140_758_705);
    expect(r.result.usageChangeSurcharge).toMatchObject({ applied: true, surchargeAddon: 0.3, houseCount: 3 });
    expect(text).toContain(EXCLUDED);
    expect(text).not.toContain("15호 배제 없음");
    expect(item("ltHousingPart").formula).toContain(EXCLUDED);
  });

  // 지적 3 — 나중에 취득한 토지(보유 2년 미만)의 단기세율을 바꾼 부분 건물에 옮기지 않는다: 바꾼 부분도 토지 · 건물 세율 파트로 갈린다(SR1225-23)
  it("마포 · 토지 2025-01-10 따로 취득 · 11억 — 바꾼 부분 토지 · 건물 파트 이름과 신고서 세율구분", async () => {
    const later = {
      regionCode: "1144010100", addressJibun: "서울특별시 마포구 아현동 1", acquisitionDate: "2015-03-15",
      hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "2025-01-10", mixedAcqPerPartMode: false,
      mixedAcqLandPricePerSqmAtBuildingAcq: "1000000", mixedLandPricePerSqmAtBuildingAcq: "1000000",
    };
    const { r, text } = await show("1100000000", TEMP2, later, { isRegulatedArea: false });
    expect(r.tax).toBe(210_107_914);
    expect(text).toContain("주택 토지(상가에서 바꾼 부분)");
    expect(text).toContain("주택 건물(상가에서 바꾼 부분)");
    // 신고서 ③ — 주택 건물 열은 바꾼 부분 건물의 2주택 중과(1-47). 주택 토지 열은 당초 토지(단기) · 바꾼 부분 토지(단기 vs 중과) 두 호가 섞여 비운다.
    //   종전엔 바꾼 부분이 한 파트(토지 연수)라 건물 열에도 토지의 단기세율 호가 적혔다.
    expect(text).toContain("세율구분 코드--1-471-151-10");
  });
});
