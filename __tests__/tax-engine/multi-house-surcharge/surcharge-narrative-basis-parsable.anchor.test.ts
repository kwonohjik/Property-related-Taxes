/**
 * anchor — 다주택 중과 판정 설명문 `basis`는 법령 조문 인용만 싣는다 (MHS2612-MS-52 · P-11 §5.2 · E-2).
 *
 * 고시·지정 이력·미수록·미지정 문구는 `sources`(일반 텍스트)로 간다. basis에 넣으면 화면이 법령 배지로 그려
 * 누르면 「조문 정보를 파싱할 수 없습니다」가 뜬다. 인용 파서가 부칙 문자열도 통과시키므로(D-5)
 * 가드는 `parseLawRef` + `isLegalCitation` + `articleKeys` 세 술어를 함께 본다(PB-5).
 */
import { describe, it, expect } from "vitest";
import { buildSurchargeNarrative } from "@/lib/tax-engine/multi-house-surcharge-narrative";
import { runMultiHouseSurchargeStep } from "@/lib/tax-engine/transfer-tax-judgment-steps";
import { resolveHceGeneralHouseAcquisitionDate } from "@/lib/tax-engine/transfer-tax-precalc";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { parseRatesFromMap } from "@/lib/tax-engine/transfer-tax-helpers";
import { parseLawRef } from "@/lib/utils/law-url";
import { articleKeys } from "@/lib/legal-verification/coverage";
import { isLegalCitation } from "@/lib/legal-verification/coverage";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import { baseTransferInput } from "../_helpers/mock-rates";

const GANGNAM = "1168010100";
const SEOCHO = "1165010100";
const POSEUNG = "4122025621"; // 평택시 포승읍 — 저가(1호) 양도 주택
const GWACHEON = "4129010100";
const UNKNOWN_SIDO = "9911010100"; // 데이터 미수록 시도(99) — 강원(51)은 지정된 적 없는 시·도로 확정(SR1225-108)
const ASAN = "4420010100"; // 2021-06-01 미지정
const right = (id: string) => ({ id, type: "presale_right", acquisitionDate: new Date("2021-03-01"), region: "capital", regionCriteria: "REGION" });
const sellingPoseung = () => house("selling", POSEUNG, { region: "non_capital", regionCriteria: "VALUE", officialPrice: 200_000_000 });
const house = (id: string, regionCode: string | undefined, over: Record<string, unknown> = {}) => ({
  id, acquisitionDate: new Date("2015-01-01"), officialPrice: 500_000_000, region: "capital", regionCode,
  isInherited: false, isLongTermRental: false, isApartment: true, isOfficetel: false, isUnsoldHousing: false, ...over,
});
function input(houses: object[], date: string, over: Partial<TransferTaxInput> = {}): TransferTaxInput {
  return baseTransferInput({
    transferDate: new Date(date), acquisitionDate: new Date("2015-01-01"), isOneHousehold: true, isRegulatedArea: true,
    householdHousingCount: houses.length, residencePeriodMonths: 0,
    houses: houses as TransferTaxInput["houses"], sellingHouseId: "selling", ...over,
  } as Partial<TransferTaxInput>);
}
function narrate(i: TransferTaxInput) {
  const rates = parseRatesFromMap(loadFallbackTransferRates(i.transferDate));
  const hce = resolveHceGeneralHouseAcquisitionDate(i);
  const headline = runMultiHouseSurchargeStep(i, rates, [], { excluded: false } as never, hce)!;
  return buildSurchargeNarrative(i, rates, headline, hce, { surchargeExclusionByReduction: { excluded: false } as never })!;
}
const step = (n: ReturnType<typeof narrate>, id: string) => n.steps.find((s) => s.id === id)!;

const CRISIS = { acquisitionDate: new Date("2010-06-01") };
const CASES: Array<{ name: string; i: TransferTaxInput }> = [
  { name: "PB-1 강남 양도·서초 2021-06-01", i: input([house("selling", GANGNAM), house("h2", SEOCHO)], "2021-06-01") },
  { name: "PB-2 미수록 시도·강남 2021-06-01", i: input([house("selling", UNKNOWN_SIDO), house("h2", GANGNAM)], "2021-06-01") },
  { name: "PB-3 아산(미지정)·강남 2021-06-01", i: input([house("selling", ASAN), house("h2", GANGNAM)], "2021-06-01") },
  { name: "PB-4 코드 없음", i: input([house("selling", undefined, { region: "non_capital", officialPrice: 200_000_000 }), house("h2", GANGNAM), house("h3", SEOCHO)], "2021-06-01") },
  { name: "한시 유예 강남·서초 2024-06-01", i: input([house("selling", GANGNAM), house("h2", SEOCHO)], "2024-06-01") },
  { name: "위기 취득 2021-06-01", i: input([house("selling", GANGNAM, CRISIS), house("h2", SEOCHO)], "2021-06-01", CRISIS) },
  { name: "위기 취득 2024-03-01", i: input([house("selling", GANGNAM, CRISIS), house("h2", SEOCHO)], "2024-03-01", CRISIS) },
  { name: "위기 취득 2026-06-01", i: input([house("selling", GANGNAM, CRISIS), house("h2", SEOCHO)], "2026-06-01", CRISIS) },
  { name: "SL-1 저가 양도·다른 주택 2 · 2021-06-01", i: input([sellingPoseung(), house("h2", GANGNAM), house("h3", GWACHEON)], "2021-06-01") },
  { name: "SL-3 저가 양도·주택 1+입주권 1 · 2021-06-01", i: input([sellingPoseung(), house("h2", GANGNAM)], "2021-06-01", { presaleRights: [right("r1")] } as never) },
  { name: "SL-4 저가 양도·주택 2+입주권 1 · 2021-06-01", i: input([sellingPoseung(), house("h2", GANGNAM), house("h3", GWACHEON)], "2021-06-01", { presaleRights: [right("r1")] } as never) },
  { name: "SL-5 합 3+ · 2024-02-28", i: input([sellingPoseung(), house("h2", GANGNAM), house("h3", SEOCHO)], "2024-02-28", { presaleRights: [right("r1")] } as never) },
  { name: "SL-8 각 1 · 2024-02-29", i: input([sellingPoseung(), house("h2", GANGNAM)], "2024-02-29", { presaleRights: [right("r1")] } as never) },
  { name: "SL-10 비조정 · 포승+강남·과천 · 2025-06-01", i: input([sellingPoseung(), house("h2", GANGNAM), house("h3", GWACHEON)], "2025-06-01") },
  { name: "SL-10b 비조정 · 포승+강남+입주권 · 2025-06-01", i: input([sellingPoseung(), house("h2", GANGNAM), house("h3", SEOCHO)], "2025-06-01", { presaleRights: [right("r1")] } as never) },
  { name: "유예 뒤 2026-09-18 중과", i: input([house("selling", GANGNAM), house("h2", SEOCHO)], "2026-09-18") },
];
const narratives = CASES.map((c) => ({ name: c.name, n: narrate(c.i) }));

describe("MHS2612-MS-52 설명문 basis는 법령 인용만", () => {
  it("[PB-0] 가드의 구별력 — basis 10건 이상 · 출처가 있는 단계 3개 이상", () => {
    const basisTotal = narratives.reduce((t, { n }) => t + n.steps.reduce((s, st) => s + st.basis.length, 0), 0);
    const sourcesSteps = narratives.reduce((t, { n }) => t + n.steps.filter((st) => st.sources.length > 0).length, 0);
    expect(basisTotal).toBeGreaterThanOrEqual(10);
    expect(sourcesSteps).toBeGreaterThanOrEqual(3);
  });

  it("[PB-1] 고시 문구는 ① basis가 아니라 sources", () => {
    const s = step(narratives[0].n, "regulated");
    expect(s.basis).toEqual([]);
    expect(s.sources).toEqual(["2017-08-03 고시 — 서울특별시 강남구 지정"]);
  });

  it("[PB-2] 데이터 미수록 시도 → sources · 확인 필요(checks) 유지", () => {
    const n = narratives[1].n;
    const s = step(n, "regulated");
    expect(s.basis).toEqual([]);
    expect(s.sources).toEqual(["데이터 미수록 시도(99) — 직접 확인 필요"]);
    expect(n.checks).toContain("조정대상지역 여부 확인 필요 — 데이터 미수록 시도(99) — 직접 확인 필요");
  });

  it("[PB-3] 미지정 지역 문구 → sources", () => {
    const s = step(narratives[2].n, "regulated");
    expect(s.basis).toEqual([]);
    expect(s.sources).toEqual(["2021-06-01 기준 미지정 지역(44200)"]);
  });

  it("[PB-4] 소재지 코드 없음 → basis·sources 둘 다 빈 배열", () => {
    const s = step(narratives[3].n, "regulated");
    expect(s.basis).toEqual([]);
    expect(s.sources).toEqual([]);
  });

  it.each(narratives)("[PB-5] $name — 모든 단계 basis가 파싱되는 법령 인용(세 술어 모두)", ({ n }) => {
    for (const st of n.steps) {
      for (const b of st.basis) {
        expect(parseLawRef(b), `parseLawRef null: ${b}`).not.toBeNull();
        expect(isLegalCitation(b), `isLegalCitation false: ${b}`).toBe(true);
        expect(articleKeys(b).length, `articleKeys 0건: ${b}`).toBeGreaterThan(0);
      }
    }
  });
});
