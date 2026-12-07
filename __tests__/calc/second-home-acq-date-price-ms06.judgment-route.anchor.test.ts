/**
 * MHS2612-MS-06 (P-07-e 보완) — 판정 메뉴 route 경유 유형·세액 anchor (계획 §5 MS-06 표 #1~#3, P-07-V6).
 *
 * 시료(P07-03): 양도일 2026-12-01, 강남 양도(5억) + 서초 5억 + 인천 강화(2026-03-01 취득, 다목 한도 4억, 양도일 공시 3.9억),
 * 양도가 15억·취득가 8억. 강화 주택은 양도 주택이 아니라 세액 산식에 들어가지 않는다 — 주택 수(2·3)만 세액을 가른다.
 *
 * | # | 강화 취득일 현재 | 기대 |
 * |---|---|---|
 * | 1 | 3.9억 | 주택 수 2 · multi_house_2 · 436,161,000 |
 * | 2 | 비움 | 주택 수 3 · multi_house_3plus · 512,886,000 + 확인 필요 경고 |
 * | 3 | 4.1억 | 주택 수 3 · multi_house_3plus · 512,886,000 |
 * | 5b | 2주택(강남 + 강화) · 3.9억 | 강화 다목 불산입 → 주택 수 1 · none |
 *
 * 계획 표 #5(15호 일시적 2주택 · 24,095,500)는 시료 폼(일시적 2주택 비과세 사실)이 증거 파일에 없어 이 anchor가 재현하지 않는다.
 */
import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { buildCaseForm, type RulingCase } from "./one-house-rulings/harness";

const GANGNAM = "1168010100";
const SEOCHO = "1165010100";
const GANGHWA = "2871025021";

function form(acq: string | undefined, withSeocho = true, ghOfficial = "390000000") {
  const ganghwa: Record<string, unknown> = {
    id: "gh", regionCode: GANGHWA, region: "capital", acquisitionDate: "2026-03-01", officialPrice: ghOfficial,
    ...(acq !== undefined ? { acquisitionOfficialPrice: acq } : {}),
  };
  const houses = [
    ...(withSeocho ? [{ id: "sc", regionCode: SEOCHO, region: "capital", acquisitionDate: "2016-01-01", officialPrice: "500000000" }] : []),
    ganghwa,
  ];
  const c = {
    id: "ms06", docNo: "", docDate: "", basis: "current", today: "2026-12-06", summary: "", bucket: "match",
    form: {
      transferDate: "2026-12-01",
      contractTotalPrice: "1500000000",
      isOneHousehold: true,
      asset: { assetKind: "housing", acquisitionDate: "2015-01-01", regionCode: GANGNAM, standardPriceAtTransfer: "500000000", residenceInputMode: "direct", residencePeriodMonthsAsset: "48" },
      houses,
    },
  } as unknown as RulingCase;
  return buildCaseForm(c);
}

async function run(acq: string | undefined, withSeocho = true, ghOfficial = "390000000") {
  const body = { ...buildMultiHouseSurchargeApiBody(form(acq, withSeocho, ghOfficial)), simulation: { acquisitionPrice: 800_000_000, expenses: 0 } };
  const res = await POST(
    new NextRequest("http://localhost/api/calc/multi-house-surcharge-judgment", {
      method: "POST",
      headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify(body),
    }),
  );
  expect(res.status).toBe(200);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const d = (await res.json()).data as any;
  return { h: d.headline.result, tax: d.simulation?.withSurcharge?.totalTax as number };
}

describe("MHS2612-MS-06 판정 메뉴 route — 취득일 현재 기준시가가 유형·세액까지 도달한다", () => {
  it("[#1] 취득일 현재 3.9억 → 주택 수 2 · multi_house_2 · 436,161,000", async () => {
    const { h, tax } = await run("390000000");
    expect(h.effectiveHouseCount).toBe(2);
    expect(h.surchargeType).toBe("multi_house_2");
    expect(tax).toBe(436_161_000);
  });
  it("[#2] 취득일 현재 비움 → 주택 수 3 · multi_house_3plus · 512,886,000 + 확인 필요 경고", async () => {
    const { h, tax } = await run(undefined);
    expect(h.effectiveHouseCount).toBe(3);
    expect(h.surchargeType).toBe("multi_house_3plus");
    expect(tax).toBe(512_886_000);
    expect(h.warnings.filter((w: string) => w.includes("취득일 현재 기준시가가 입력되지 않아"))).toHaveLength(1);
  });
  it("[#3] 취득일 현재 4.1억 → 주택 수 3 · multi_house_3plus · 512,886,000", async () => {
    const { h, tax } = await run("410000000");
    expect(h.effectiveHouseCount).toBe(3);
    expect(h.surchargeType).toBe("multi_house_3plus");
    expect(tax).toBe(512_886_000);
  });
  it("[#5b] 2주택 · 취득일 현재 3.9억 → 강화가 다목으로 불산입(주택 수 1) · none", async () => {
    const { h } = await run("390000000", false);
    expect(h.effectiveHouseCount).toBe(1);
    expect(h.surchargeType).toBe("none");
  });
});
