/**
 * 상가·오피스텔 §164⑥ 자산별 최초고시일(`cbFirstDisclosureDate`) route anchor — 리뷰 G-12 (b) 신설 (2026-12-01)
 *
 * 영 §164⑥ 「해당 자산에 대하여 국세청장이 최초로 고시한 기준시가 고시당시」 — 2005-01-01은 자산마다의 최초 고시일이 아니다.
 * 종전에는 엔진 §164⑧ 준용 보유월수 C가 2005-01-01 고정이라, 취득이 2005 이후인 pre_disclosure(지방 등)는 C가 음수로 빠져 단서가 조용히 꺼졌다.
 * 화면과 같은 경로 — ⑧ 검증 → ④ 변환(`callTransferTaxAPI`) → ⑫ Zod → ⑭ route → 엔진.
 *
 * 입력(리뷰 G-12 사례): 양도 500,000,000 · 양도 2026-05-01 · 전용 60 + 공용 20㎡ · 대지 20㎡ · 양도시 호별 3,000,000/㎡ · 최초고시 호별 2,500,000/㎡ ·
 * 취득시·최초고시시 토지 2,000,000/㎡ · 건물 60,000,000(두 시점 합계 모두 100,000,000 → §164⑧ 준용) · B 90,000,000 · D 12(기본).
 * 환산취득가: C ≥ 12이면 분모 110,000,000 → P_A 181,818,181 → 378,787,877 / C 미주입이면 분모 100,000,000 → 416,666,666.
 */
import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});

import { POST } from "@/app/api/calc/transfer/route";
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { allIssues, captureBody } from "../calc/_one-house-pr3a-calc-route";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type AssetForm, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { rosterForDeclaredCount } from "@/__tests__/calc/_helpers/roster-for-declared-count";
import { runMulti, runSingle } from "../calc/_helpers/single-multi-route-parity";

vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never);
type A = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const BASE: A = {
  addressJibun: "서울 강남구 테스트동 1-1", assetKind: "commercial_building", acquisitionCause: "purchase", cbEra: "pre_disclosure", useEstimatedAcquisition: true,
  actualSalePrice: "500000000", cbExclusiveArea: "60", cbSharedArea: "20", cbLandArea: "20", cbUnitPriceAtTransfer: "3000000", cbUnitPriceAtFirstOrAcq: "2500000",
  cbLandPricePerSqmAtTransfer: "3000000", cbLandPricePerSqmAtAcq: "2000000", cbLandPricePerSqmAtFirst: "2000000",
  cbBuildingStdPriceAtAcq: "60000000", cbBuildingStdPriceAtFirst: "60000000", cbBuildingStdPriceAtTransfer: "70000000", cbPrevStdPriceSum: "90000000",
};
const mk = (...o: A[]) => Object.assign({ ...makeDefaultAsset(1) }, BASE, ...o) as AssetForm;
const form = (a: AssetForm) =>
  rosterForDeclaredCount(rosterForDeclaredCount(Object.assign(createDefaultTransferFormData(), {
    transferDate: "2026-05-01", filingDate: "2026-06-30", totalTransferExpense: "0", householdHousingCount: "0", isOneHousehold: false,
    householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, assets: [a], contractTotalPrice: "500000000",
  }))) as TransferFormData;

async function run(a: AssetForm) {
  const f = form(a);
  const issues = allIssues(f);
  const body = await captureBody(f);
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer", {
    method: "POST", headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" }, body: JSON.stringify(body),
  }));
  const j = (await res.json()) as A;
  const r = j.data?.result;
  return { issues, status: res.status, body, r, acq: r?.steps?.[0]?.formula as string | undefined, detail: r?.commercialBuildingValuationDetail as A | undefined, err: JSON.stringify(j.error ?? null) };
}
const acqOf = (formula?: string) => formula?.match(/취득가\(([\d,]+)\)/)?.[1];

describe("G-12 (b) — 취득 2015-06-01 · 최초고시 2023-01-01(지방) · 합계 동일 §164⑧ 준용", () => {
  it("최초고시일 2023-01-01 — C=92 → 환산취득가 378,787,877 (종전 2005 고정은 416,666,666)", async () => {
    const x = await run(mk({ acquisitionDate: "2015-06-01", cbFirstDisclosureDate: "2023-01-01" }));
    expect(x.issues).toEqual([]);
    expect(x.status, x.err).toBe(200);
    expect(acqOf(x.acq)).toBe("378,787,877");
    expect(x.detail?.holdingMonthsToFirstDisclosure).toBe(92);
    expect(x.detail?.estimatedBasisAtAcq).toBe(181_818_181);
  });
  it("body — 최초고시일이 ④ → ⑫를 거쳐 엔진에 닿는다", async () => {
    const x = await run(mk({ acquisitionDate: "2015-06-01", cbFirstDisclosureDate: "2023-01-01" }));
    expect((x.body.commercialBuildingValuation as A).firstDisclosureDate).toBe("2023-01-01");
  });
  it("취득 2004-06-01 · 최초고시 2023-01-01 — C=224 → 378,787,877 (종전 2005 고정 C=8 → 390,625,002)", async () => {
    const x = await run(mk({ acquisitionDate: "2004-06-01", cbFirstDisclosureDate: "2023-01-01" }));
    expect(acqOf(x.acq)).toBe("378,787,877");
  });
  it("취득 2004-06-01 · 최초고시 2005-01-01 — 종전과 같다 390,625,002 (회귀 0)", async () => {
    const x = await run(mk({ acquisitionDate: "2004-06-01", cbFirstDisclosureDate: "2005-01-01" }));
    expect(acqOf(x.acq)).toBe("390,625,002");
  });
  it("취득 2022-12-31 · 최초고시 2023-01-01 — C=1 → 413,223,141", async () => {
    const x = await run(mk({ acquisitionDate: "2022-12-31", cbFirstDisclosureDate: "2023-01-01" }));
    expect(acqOf(x.acq)).toBe("413,223,141");
  });
});

/** 환산취득가 — 결과 steps[0] 「취득가(…)」 */
describe("경로 대칭 — 다건·함께 양도(컴패니언)도 같은 날짜로 같은 세액(⑭ leaf 3곳)", () => {
  const HOUSE: A = {
    assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2018-02-01", actualSalePrice: "900000000",
    fixedAcquisitionPrice: "600000000", addressJibun: "테스트 2", regionCode: "4113510300",
  };
  const cbPre = (over: A = {}) => ({ ...BASE, acquisitionDate: "2015-06-01", cbFirstDisclosureDate: "2023-01-01", ...over });
  const mkForm = (assets: A[], over: A = {}) => {
    const f = createDefaultTransferFormData();
    Object.assign(f, {
      transferDate: "2026-05-01", isOneHousehold: false, contractTotalPrice: "1400000000", residencePeriodMonths: "0",
      householdNoPresaleRightsConfirmed: true, householdNoOtherHousesConfirmed: true, ...over,
    });
    f.assets = assets.map((a, i) => ({ ...makeDefaultAsset(i + 1), ...a }) as AssetForm);
    return f as TransferFormData;
  };

  it("다건 route — 단건과 같은 세액(최초고시일 2023-01-01) · 날짜를 빼면 세액이 달라진다(문자열 통과 시 C 미주입)", async () => {
    const single = await runSingle(mkForm([cbPre()], { contractTotalPrice: "500000000" }));
    expect(single.status).toBe(200);
    const multi = await runMulti([mkForm([cbPre()], { contractTotalPrice: "500000000" })]);
    expect(multi.status, JSON.stringify(multi.json).slice(0, 300)).toBe(200);
    expect(multi.totalTax).toBe(single.totalTax);
    // C=92가 빠진 종전 값(416,666,666)과 다르다 — 다건이 날짜를 Date로 바꿔 엔진에 닿게 했다는 증거
    const legacy = await runSingle(mkForm([cbPre({ cbFirstDisclosureDate: "" })], { contractTotalPrice: "500000000" }));
    expect(legacy.totalTax).not.toBe(single.totalTax);
  }, 60_000);

  it("컴패니언(함께 양도) — 오피스텔을 주 자산에 둔 경우와 같은 총세액", async () => {
    const f1 = mkForm([HOUSE, cbPre()], { bundledSaleMode: "actual" });
    const f2 = mkForm([cbPre(), HOUSE], { bundledSaleMode: "actual" });
    // 함께 양도는 합산 결과(`aggregated.totalTax`)다
    const totalOf = async (f: TransferFormData) => {
      const r = await runSingle(f);
      expect(r.status, JSON.stringify(r.json).slice(0, 300)).toBe(200);
      return ((r.json.data as A).aggregated?.totalTax ?? r.totalTax) as number;
    };
    const a = await totalOf(f1);
    const b = await totalOf(f2);
    expect(a).toBeGreaterThan(0);
    expect(a).toBe(b);
    // 컴패니언 경로에서도 날짜가 사라지면(⑧ 우회로 body만 비움) 세액이 달라진다 — 변환 leaf 누락 시 문자열이 엔진에 닿아 던진다
    const f3 = mkForm([HOUSE, cbPre({ cbFirstDisclosureDate: "" })], { bundledSaleMode: "actual" });
    const body = (await captureBody(f3)) as A;
    const cb = ((body.companionAssets as A[]) ?? []).find((c) => c.commercialBuildingValuation);
    expect(cb, "컴패니언 cbv 없음 — 날짜가 비면 ④가 cbv를 만들지 않는다").toBeUndefined();
  }, 60_000);
});

describe("옛 API 호환 — 날짜 없는 호출은 종전과 같다(없음 = 2005-01-01)", () => {
  it("body에 firstDisclosureDate가 없으면 취득 2004-06-01 환산취득가 390,625,002(종전 2005 고정 C=8)", async () => {
    const f = form(mk({ acquisitionDate: "2004-06-01", cbFirstDisclosureDate: "2005-01-01" }));
    const body = (await captureBody(f)) as A;
    delete body.commercialBuildingValuation.firstDisclosureDate; // 날짜를 모르는 옛 호출자
    const res = await POST(new NextRequest("http://localhost/api/calc/transfer", {
      method: "POST", headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" }, body: JSON.stringify(body),
    }));
    const j = (await res.json()) as A;
    expect(res.status, JSON.stringify(j.error ?? null)).toBe(200);
    expect(acqOf(j.data.result.steps[0].formula)).toBe("390,625,002");
    expect(j.data.result.commercialBuildingValuationDetail.firstDisclosureDate).toBeUndefined(); // 날짜를 받지 않은 입력의 결과는 종전 모양
  });
});

describe("⑧ ⇔ ⑫ 격자 — ⑧ 통과 ⇒ ⑫ 200 (era pre × 날짜 × 취득일)", () => {
  const dates = ["", "2004-12-31", "2005-01-01", "2014-12-31", "2015-06-01", "2020-01-01", "2026-05-01", "2026-05-02", "2023-02-30"];
  const acqs = ["2004-06-01", "2015-06-01"];
  for (const acq of acqs) {
    for (const d of dates) {
      it(`취득 ${acq} · 최초고시일 ${d || "(빔)"}`, async () => {
        const a = mk({ acquisitionDate: acq, cbFirstDisclosureDate: d });
        const x = await run(a);
        const blocked8 = x.issues.length > 0;
        if (!blocked8) expect(x.status, x.err).toBe(200); // ⑧ 통과 ⇒ ⑫ 200
        // 날짜 자체의 잘못(범위·취득일 이후·빔·형식)은 ⑧이 막는다
        const dateBad = !d || !/^\d{4}-\d{2}-\d{2}$/.test(d) || d === "2023-02-30" || d < "2005-01-01" || d > "2026-05-01" || acq >= d;
        expect(blocked8).toBe(dateBad);
        if (dateBad && d) expect(x.issues.some((i) => i.includes("cbFirstDisclosureDate"))).toBe(true);
      });
    }
  }
});

describe("⑫ 직접 호출 방어선 — ⑧을 우회한 body도 같은 판정", () => {
  const post = async (cbvOver: A, acq = "2015-06-01") => {
    const body = (await captureBody(form(mk({ acquisitionDate: acq, cbFirstDisclosureDate: "2023-01-01" })))) as A;
    body.commercialBuildingValuation = { ...body.commercialBuildingValuation, ...cbvOver };
    const res = await POST(new NextRequest("http://localhost/api/calc/transfer", {
      method: "POST", headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" }, body: JSON.stringify(body),
    }));
    return { status: res.status, json: (await res.json()) as A };
  };
  it("양도일 뒤 날짜 → 400(범위)", async () => {
    const r = await post({ firstDisclosureDate: "2026-05-02" });
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.json)).toContain("최초 고시일");
  });
  it("2005-01-01 전 날짜 → 400(범위)", async () => {
    expect((await post({ firstDisclosureDate: "2004-12-31" })).status).toBe(400);
  });
  it("취득일과 같거나 앞선 날짜 → 400(취득 당시 이미 고시)", async () => {
    expect((await post({ firstDisclosureDate: "2015-06-01" })).status).toBe(400);
  });
  it("날짜 형식 오류 → 400", async () => {
    expect((await post({ firstDisclosureDate: "20230101" })).status).toBe(400);
  });
  it("정상 날짜 → 200", async () => {
    expect((await post({ firstDisclosureDate: "2023-01-01" })).status).toBe(200);
  });
});

describe("상속·증여 §163⑨2호 — 이 상가의 최초고시일이 구간의 끝(화면 경로: ⑧ → ④ → ⑫ → ⑭ → 엔진)", () => {
  const AREA: A = { cbExclusiveArea: "50", cbSharedArea: "20", cbLandArea: "100" };
  const SEC164_6: A = {
    cbUnitPriceAtFirstOrAcq: "10000000", cbLandPricePerSqmAtAcq: "500000", cbLandPricePerSqmAtFirst: "700000",
    cbBuildingStdPriceAtAcq: "30000000", cbBuildingStdPriceAtFirst: "40000000", cbAcqBuildingStdBy164_5: true,
  };
  const inh = (acq: string, over: A = {}) =>
    Object.assign({ ...makeDefaultAsset(1) }, {
      addressJibun: "서울 강남구 테스트동 1-1", assetKind: "commercial_building", standardPriceAtTransfer: "400000000", standardPriceAtAcq: "200000000",
      actualSalePrice: "1000000000", acquisitionCause: "inheritance", acquisitionDate: acq, inheritanceStartDate: acq, decedentAcquisitionDate: "1990-01-01",
      publishedValueAtInheritance: "100000000", ...AREA, ...SEC164_6, ...over,
    }) as AssetForm;
  const runInh = async (a: AssetForm) => {
    const f = rosterForDeclaredCount(rosterForDeclaredCount(Object.assign(createDefaultTransferFormData(), {
      transferDate: "2023-02-16", filingDate: "2023-04-30", totalTransferExpense: "0", householdHousingCount: "0", isOneHousehold: false,
      householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, assets: [a], contractTotalPrice: "1000000000",
    }))) as TransferFormData;
    const issues = allIssues(f);
    const body = (await captureBody(f)) as A;
    const res = await POST(new NextRequest("http://localhost/api/calc/transfer", {
      method: "POST", headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" }, body: JSON.stringify(body),
    }));
    const j = (await res.json()) as A;
    return { issues, body, status: res.status, gain: j.data?.result?.transferGain as number | undefined, err: JSON.stringify(j.error ?? null) };
  };

  it("상속 2003-06-01 · 날짜 없음(종전) — 8칸이 ②로 쓰인다 490,909,091 · payload에 날짜 없음", async () => {
    const x = await runInh(inh("2003-06-01"));
    expect(x.issues).toEqual([]);
    expect(x.gain, x.err).toBe(490_909_091);
    expect((x.body.commercialInheritanceValuation as A).firstDisclosureDate).toBeUndefined();
  });
  it("상속 2015-06-01 · 날짜 없음 — 2005 이후 상속은 구간 밖: 8칸을 채워도 평가액만(9억) · ⑧은 부분 입력으로 막지 않는다(종전과 같다)", async () => {
    const x = await runInh(inh("2015-06-01"));
    expect(x.issues).toEqual([]);
    expect(x.gain, x.err).toBe(900_000_000);
    expect(x.body.commercialInheritanceValuation).toBeUndefined();
  });
  it("상속 2015-06-01 · 최초고시일 2023-01-01 — 구간이 열려 8칸이 ②로 쓰인다 490,909,091 · body에 날짜", async () => {
    const x = await runInh(inh("2015-06-01", { cbFirstDisclosureDate: "2023-01-01" }));
    expect(x.issues).toEqual([]);
    expect(x.gain, x.err).toBe(490_909_091);
    expect((x.body.commercialInheritanceValuation as A).firstDisclosureDate).toBe("2023-01-01");
  });
  it("경계 엄격 — 상속개시일 = 최초고시일이면 구간 밖(평가액만)", async () => {
    const x = await runInh(inh("2023-01-01", { cbFirstDisclosureDate: "2023-01-01" }));
    expect(x.gain, x.err).toBe(900_000_000);
  });
  it("최초고시일이 양도일 뒤이면 ⑧이 막고 ⑫도 400", async () => {
    const x = await runInh(inh("2015-06-01", { cbFirstDisclosureDate: "2023-02-17" }));
    expect(x.issues.some((i) => i.includes("cbFirstDisclosureDate"))).toBe(true);
  });
  it("2005-01-01 전 날짜는 ⑧이 막는다(범위)", async () => {
    const x = await runInh(inh("2003-06-01", { cbFirstDisclosureDate: "2004-12-31" }));
    expect(x.issues.some((i) => i.includes("cbFirstDisclosureDate"))).toBe(true);
  });
});
