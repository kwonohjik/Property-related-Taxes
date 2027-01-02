/**
 * 양도소득세 가이드 — 현행 세법과 계산 엔진에 맞는가 (계획서 transfer-2027-amendment §6.1b FX-3)
 *
 * 종전 가이드는 중과 유예를 「2025.5.9.까지」, 일반 공제율을 「10년 이상 20%/30%」, 1세대1주택 보유 공제를 「연 2%」, 비사업용 토지 공제를 「배제」로 적어
 * 엔진과 달랐다. 기대값은 조문(소득세법 §95② 표1·표2, 영 §167의3①12의2)에서 직접 적고, 엔진 값과도 대조한다.
 */
import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import TransferTaxGuidePage, { metadata } from "@/app/guide/transfer-tax/page";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { housingExcessDeemNotices } from "@/lib/tax-engine/appurtenant-excess-deeming";
import type { HousingFacts } from "@/lib/tax-engine/appurtenant-excess-deeming";
import { calculateProgressiveTax, calculateHoldingPeriod } from "@/lib/tax-engine/tax-utils";
import { mixedCommercialLandUnjudgedNotice } from "@/lib/tax-engine/transfer-tax-mixed-use-nbl-notices";
import { parseRatesFromMap } from "@/lib/tax-engine/transfer-tax-helpers";

const doc = new DOMParser().parseFromString(renderToStaticMarkup(<TransferTaxGuidePage />), "text/html");
const text = (id: string) => (doc.getElementById(id)?.textContent ?? "").replace(/\s+/g, " ");
const rows = (id: string, table = 0) =>
  [...doc.querySelectorAll(`#${id} table`)[table].querySelectorAll("tbody tr")].map((tr) => [...tr.querySelectorAll("td")].map((td) => td.textContent));
const RATES = parseRatesFromMap(loadFallbackTransferRates(new Date("2027-01-01")));

describe("세율·중과", () => {
  it("기본세율 표 = 엔진 누진세율", () => {
    // 구간 상한에서 「과세표준 × 세율 − 누진공제」가 엔진 세액과 같다
    const caps = [14, 50, 88, 150, 300, 500, 1_000, 2_000].map((m) => m * 1_000_000);
    rows("rates").forEach(([, rate, deduction], i) => {
      const ded = deduction === "—" ? 0 : Number(deduction!.replace(/[^0-9]/g, "")) * 10_000;
      expect(Math.round((caps[i] * parseInt(rate!)) / 100) - ded, rate!).toBe(calculateProgressiveTax(caps[i], RATES.brackets));
    });
  });
  it("단기 세율 표 = 소득세법 §104①1~3호 · 엔진 (분양권은 2년 이상도 60%)", () => {
    expect(rows("rates", 1)).toEqual([
      ["1년 미만", "70%", "50%"],
      ["1년 이상 ~ 2년 미만", "60%", "40%"],
      ["2년 이상", "기본세율 (분양권은 60%)", "기본세율"],
    ]);
  });
  it("유예는 2026.5.9.까지 · 2026.5.10.부터 중과 · 근거는 소득세법 시행령", () => {
    const t = text("surcharge");
    expect(t).toContain("2022.5.10.~2026.5.9.에 양도한 경우 다주택 중과를 한시 배제했습니다(소득세법 시행령 §167의3①12의2 가목");
    expect(t).toContain("2026.5.10. 이후 양도분에는 아래 중과세율이 적용됩니다.");
    expect(t).toContain("계약금을 받았거나 토지거래허가를 신청한 경우에는, 계약일부터 4개월(일부 지역 6개월) 이내로서 늦어도 2026.9.9.(일부 지역 2026.11.9.)까지");
    expect(t).not.toMatch(/2025\.5\.|조세특례제한법/);
  });
  it("2주택 20%p·3주택 30%p·비사업용 토지 10%p이고 비사업용 토지는 일반 공제율을 적용한다", () => {
    expect(rows("surcharge").slice(0, 3)).toEqual([
      // 2027년 완화 대상(대통령령) — 소득세법 §104⑧1호: 5%p · 3주택 이상 10%p
      ["조정대상지역 2주택 (개인)", "기본세율 + 20%p", "기본세율 + 20%p (완화 대상 주택 +5%p)", "배제"],
      ["조정대상지역 3주택 이상 (개인)", "기본세율 + 30%p", "기본세율 + 30%p (완화 대상 주택 +10%p)", "배제"],
      ["비사업용 토지", "기본세율 + 10%p", "기본세율 + 10%p", "적용 (일반 공제율) — 2028.1.1. 이후 양도분은 +20%p · 공제 배제"],
    ]);
    expect(RATES.surchargeRates.non_business_land?.additionalRate).toBe(0.1);
  });
});

describe("장기보유특별공제 (소득세법 §95②)", () => {
  it("표1 — 3년 6%부터 해마다 2%, 15년 이상 30%", () => {
    const t = rows("long-term", 0);
    expect(t).toHaveLength(13);
    expect(t[0]).toEqual(["3년 이상 ~ 4년 미만", "6%"]);
    expect(t[7]).toEqual(["10년 이상 ~ 11년 미만", "20%"]);
    expect(t[12]).toEqual(["15년 이상", "30%"]);
  });
  it("표2 — 보유 연 4% + 거주 연 4%, 각 40% 한도", () => {
    expect(rows("long-term", 1)).toEqual([
      ["3년", "12%", "2년", "8%", "20%"],
      ["3년", "12%", "3년", "12%", "24%"],
      ["5년", "20%", "5년", "20%", "40%"],
      ["8년", "32%", "8년", "32%", "64%"],
      ["10년 이상", "40%", "5년", "20%", "60%"],
      ["10년 이상", "40%", "10년 이상", "40%", "80%"],
    ]);
    expect(text("long-term")).toContain("거주 기간이 2년 이상이어야");
  });
});

describe("기간·표현", () => {
  it("보유기간 예시 = 엔진 계산 (취득일 산입)", () => {
    const y = (d: string) => calculateHoldingPeriod(new Date("2022-03-31"), new Date(d)).years;
    expect([y("2023-03-29"), y("2023-03-30"), y("2024-03-29"), y("2024-03-30")]).toEqual([0, 1, 1, 2]);
    expect(text("tax-tips")).toContain("2023.3.30.~2024.3.29.에 양도하면 1년 이상 2년 미만이라 60%");
    expect(text("tax-tips")).toContain("2024.3.30. 양도분부터 보유 2년 이상");
    expect(text("exemption")).not.toContain("다음 날부터 양도일까지");
    expect(text("exemption")).toContain("종전 주택을 취득한 날부터 1년 이상이 지난 후 신규 주택을 취득"); // 영 §155① 전단
  });
  it("증여 이월과세는 10년 (2022.12.31. 이전 증여분 5년)", () => {
    expect(text("tax-tips")).toContain("10년 이내(2022.12.31. 이전 증여분은 5년)에 양도하면");
  });
  it("기준 시점은 2027년 1월이고 2026년 양도와 다른 점을 따로 안내한다 · 절세 표현이 없다", () => {
    const all = doc.body.textContent ?? "";
    expect(metadata.description).toContain("2027년 1월 현행 세법 기준");
    expect(all).toContain("2026년 양도와 2027년 양도가 다른 점");
    expect(all + metadata.description).not.toMatch(/절세|2024~2025|유리/);
  });
});

describe("엔진 고지 — 비사업용 토지의 공제 배제는 2016.1.1. 전 양도에만 적는다", () => {
  it("겸용 상가 부수토지 고지(2022년 이후 양도만 계산하는 경로)", () => {
    expect(mixedCommercialLandUnjudgedNotice(100)).toContain("비사업용 토지(+10%p 가산)가 될 수 있으나");
    expect(mixedCommercialLandUnjudgedNotice(100)).not.toContain("공제 배제");
  });
  it.each([
    ["2015-12-31", "+10%p 가산·장기보유특별공제 배제를 적용하지 않았습니다"],
    ["2016-01-01", "+10%p 가산을 적용하지 않았습니다"],
    ["2026-06-01", "+10%p 가산을 적용하지 않았습니다"],
  ])("배율 초과분 수용 의제 고지 — %s 양도", (d, phrase) => {
    const facts = {
      transferCause: "public_expropriation", transferDate: new Date(d), acquisitionDate: new Date("2000-01-01"), acquisitionCause: "purchase",
      appurtenantExcessFacts: { expropriationNoticeDate: new Date("2014-01-01") },
    } as unknown as HousingFacts;
    expect(housingExcessDeemNotices(facts, true).join(" ")).toContain(phrase);
  });
});
