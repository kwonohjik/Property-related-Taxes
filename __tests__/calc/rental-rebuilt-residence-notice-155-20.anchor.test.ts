/**
 * anchor — 「소득세법 시행령」 §155⑳1호 「거주기간 2년」에 헐린 주택 거주를 더했을 때의 「확인 필요」 고지(사용자 확정 결정: 통산은 그대로 두고 고지).
 *
 * 통산 조문 영 §154⑧1호는 「제1항에 따른 거주기간」을 말한다. 국세청은 재건축한 거주주택의 거주기간 통산을 회신했으나(부동산납세과-827 ·
 * 서면-2015-부동산-1491) 그때의 1호 문언은 「거주기간」이었고, 현행 「보유기간 중 거주기간」을 두고 한 회신은 확인하지 못했다.
 *
 * 화면 폼 → ⑧ → ④ → route(⑫⑭) → 엔진. 판정·세액은 바꾸지 않는다(고지만).
 * 주택 시료: 헐기 전 2012-05-01 → 사용승인 2022-01-01 · 2024-05-01 양도 · §155⑳ 카드 임대 1호.
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));

import { POST as MULTI } from "@/app/api/calc/transfer/multi/route";
import { POST as JUDGMENT } from "@/app/api/calc/one-house-exemption/route";
import { buildPropertyPayload } from "@/lib/calc/multi-transfer-tax-api";
import { buildOneHouseExemptionApiBody } from "@/lib/calc/one-house-exemption-api";
import { validateStepByIndex } from "@/lib/calc/one-house-exemption-validate";
import { createInitialOneHouseJudgmentForm } from "@/lib/stores/one-house-judgment-form.types";
import type { OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { transferPdfConfirmLines } from "@/lib/pdf/sections/transfer-confirm-notes";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { card, mkForm, row, run, blockedFields, type Obj } from "../api/_helpers/sr1225-card-only-forms";
import { rentalRebuiltResidence } from "@/lib/tax-engine/one-house/rental-rebuilt-residence";
import { redevAptForm, runCalc } from "./_helpers/redev-one-house-route";

const MARK = "헐린 주택에서 거주한";
const notices = (lines: string[]) => lines.filter((l) => l.includes(MARK));

const MEMBER: Obj = { sellingHouseRebuildKind: "original_member_house", sellingHouseExistingAcquisitionDate: "2012-05-01" };
const SELF: Obj = { ...MEMBER, sellingHouseRebuildKind: "self_rebuild", selfRebuildDemolitionDate: "2020-06-01" };

const houseForm = (over: Obj = {}, price = "800000000", rhe: Obj = {}) =>
  mkForm({
    asset: { ...card(1, {}, rhe), ...MEMBER, acquisitionDate: "2022-01-01", residencePeriodMonthsAsset: "6", selfRebuildPriorResidenceMonths: "24", ...over },
    transferDate: "2024-05-01",
    price,
  });

describe("고지 — 헐린 주택 거주를 §155⑳ 거주기간에 더한 결과", () => {
  it.each([["원조합원", MEMBER], ["자가 재건축", SELF]] as const)("%s · 전액 비과세 — 한 번 싣고 빼면 2년에 못 미친다고 알린다", async (_l, rebuild) => {
    const form = houseForm(rebuild);
    expect(blockedFields(form)).toEqual([]);
    const r = await run(form);
    expect(r.totalTax).toBe(0); // 판정은 그대로다
    const [n, ...rest] = notices(r.warnings);
    expect(rest).toEqual([]);
    expect(n).toContain("헐린 주택에서 거주한 24개월을 더했습니다(합계 30개월)");
    expect(n).toContain("소득세법 시행령 §154⑧1호");
    expect(n).toContain("「제1항에 따른 거주기간」");
    expect(n).toContain("부동산납세과-827 · 서면-2015-부동산-1491");
    expect(n).toContain("「보유기간 중 거주기간」");
    expect(n).toContain("확인이 필요합니다");
    expect(n).toContain("24개월을 빼면 6개월로 2년에 못 미칩니다");
  });

  it("빼도 2년 이상이면 판정이 같다고 알린다", async () => {
    const [n] = notices((await run(houseForm({ residencePeriodMonthsAsset: "24" }))).warnings);
    expect(n).toContain("24개월을 빼면 24개월로 2년 이상이어서 거주요건 판정은 같습니다");
  });

  it("12억 초과(특례 계산 단계) — 같은 고지를 한 번 싣고 결과 PDF 확인 목록에도 실린다", async () => {
    const r = await run(houseForm({}, "2000000000"));
    expect(r.totalTax).toBeGreaterThan(0);
    expect(notices(r.warnings)).toHaveLength(1);
    expect(notices(transferPdfConfirmLines({ warnings: r.warnings } as never))).toHaveLength(1);
  });

  // ⑳ 불성립이어도 고지는 결과 경고(확인 필요 카드·PDF·다건이 읽는 채널)에 싣는다 — 접힌 계산 과정(steps)에만 두지 않는다(재개발 APT 경로와 같다).
  it.each([
    ["거주 2년 미달", houseForm({ selfRebuildPriorResidenceMonths: "12" }), "12개월을 더했습니다(합계 18개월)"],
    ["임대 호 요건 미달(기준시가 6억 초과)", houseForm({}, "800000000", card(1, { standardPriceAtRentalStart: "700000000" }).rentalHousingException as Obj), "24개월을 더했습니다(합계 30개월)"],
    ["세대 구성 초과(그 밖의 주택 2채)", mkForm({ asset: houseForm().assets[0] as never, houses: [row("h1")], transferDate: "2024-05-01", price: "800000000" }), "24개월을 더했습니다(합계 30개월)"],
    [
      "§89② 배제(조합원입주권 보유)",
      mkForm({
        asset: houseForm().assets[0] as never, transferDate: "2024-05-01", price: "800000000",
        form: {
          householdNoPresaleRightsConfirmed: false,
          presaleRights: [{ id: "r1", type: "redevelopment_right", memberOrigin: "successor", acquisitionDate: "2015-03-15", region: "capital", rightValue: "500000000" }],
        },
      }),
      "24개월을 더했습니다(합계 30개월)",
    ],
  ] as const)("⑳ 불성립 · %s — 결과 경고와 PDF 확인 목록에 한 번 싣는다", async (_l, form, expected) => {
    expect(blockedFields(form)).toEqual([]);
    const res = await runCalc(form);
    expect(res.status, JSON.stringify(res.json).slice(0, 600)).toBe(200);
    expect(res.result.rentalHousingExceptionDetail?.applied).toBe(false);
    const warned = notices(res.result.warnings ?? []);
    expect(warned).toHaveLength(1);
    expect(warned[0]).toContain(expected);
    expect(notices(transferPdfConfirmLines({ warnings: res.result.warnings } as never))).toHaveLength(1);
    // 같은 문장을 계산 과정에 되풀이하지 않는다
    expect(notices(((res.result.steps ?? []) as { formula?: string }[]).map((s) => s.formula ?? ""))).toEqual([]);
  });

  const multi = async (form: ReturnType<typeof houseForm>) => {
    const res = await MULTI(
      new NextRequest("http://localhost/api/calc/transfer/multi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taxYear: 2024, annualBasicDeductionUsed: 0, basicDeductionAllocation: "MAX_BENEFIT", priorReductionUsage: [],
          properties: [{ ...buildPropertyPayload(form), propertyId: "p1", propertyLabel: "양도 1번" }],
        }),
      }),
    );
    const json = await res.json();
    expect(res.status, JSON.stringify(json).slice(0, 400)).toBe(200);
    return (json.data.warnings ?? []) as string[];
  };

  it.each([
    ["적용", houseForm({}, "2000000000")],
    ["불성립", houseForm({ selfRebuildPriorResidenceMonths: "12" })],
  ] as const)("다건 · %s — 합산 결과의 경고에도 실린다", async (_l, form) => {
    expect(notices(await multi(form))).toHaveLength(1);
  });

  it("1세대1주택 판정 메뉴 — 같은 고지", async () => {
    const f = houseForm();
    const menu = {
      ...createInitialOneHouseJudgmentForm(), transferDate: f.transferDate, contractTotalPrice: f.contractTotalPrice, assets: f.assets, houses: [], presaleRights: [],
      householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true,
    } as OneHouseJudgmentFormData;
    expect([1, 2, 3].flatMap((s) => validateStepByIndex(menu, s).filter((e) => e.severity === "error").map((e) => e.field))).not.toContain(
      "sellingHouseExistingAcquisitionDate",
    );
    const res = await JUDGMENT(
      new NextRequest("http://localhost/api/calc/one-house-exemption", {
        method: "POST",
        headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
        body: JSON.stringify(buildOneHouseExemptionApiBody(menu)),
      }),
    );
    const json = await res.json();
    expect(res.status, JSON.stringify(json).slice(0, 400)).toBe(200);
    expect(JSON.stringify(json.data)).toContain("헐린 주택에서 거주한 24개월을 더했습니다");
  });

  it("재개발/재건축 APT 원조합원 — 거주기간을 나눠 적었으면 같은 고지, 승계조합원은 없다", async () => {
    const rhe = card(1).rentalHousingException;
    const split = { rentalHousingException: rhe, residencePeriods: [], redevPriorHouseResidenceMonths: "24", redevNewHouseResidenceMonths: "6" };
    const r = await runCalc(redevAptForm({ price: "1000000000", assetOver: split }));
    expect(r.issues).toEqual([]);
    const [n, ...rest] = notices(r.result.warnings ?? []);
    expect(rest).toEqual([]);
    expect(n).toContain("헐린 주택에서 거주한 24개월을 더했습니다(합계 30개월)");
    const successor = await runCalc(
      redevAptForm({
        price: "1000000000",
        assetOver: {
          ...split, acquisitionDate: "2019-06-01", redevIsSuccessorMember: "yes", redevApprovalDate: "2019-03-15", redevCompletionDate: "2021-02-15",
          redevActualAcquisitionPrice: "100000000", fixedAcquisitionPrice: "100000000", redevSettlementAmount: "0",
          redevPriorHouseResidenceMonths: "", redevNewHouseResidenceMonths: "36",
        },
      }),
    );
    expect(notices(successor.result.warnings ?? [])).toEqual([]);
  });
});

describe("재개발 APT 토지 출자 — 헐린 세대원 건물의 거주", () => {
  it("세대원 건물 거주 개월을 더해진 개월로 읽는다(종전주택 거주 칸은 읽지 않는다)", () => {
    const translated = {
      propertyType: "housing", residencePeriodMonths: 40,
      redevelopment: {
        subject: "apt", originalAssetType: "land", priorHouseResidenceMonths: 99,
        approvalDate: new Date("2016-06-01"), completionDate: new Date("2020-06-01"),
        householdBuilding: { acquisitionDate: new Date("2008-01-01"), residenceMonths: 36 },
      },
    } as never;
    expect(rentalRebuiltResidence(translated)).toEqual({ months: 36, totalMonths: 40 });
  });
});

describe("대조 — 고지 없음", () => {
  it("헐린 주택 거주를 적지 않았다", async () => {
    expect(notices((await run(houseForm({ selfRebuildPriorResidenceMonths: "", residencePeriodMonthsAsset: "24" }))).warnings)).toEqual([]);
  });

  it("상생임대주택 — 거주기간 제한을 받지 않아 더한 개월이 요건에 쓰이지 않는다", async () => {
    const form = {
      ...houseForm({ selfRebuildPriorResidenceMonths: "12" }),
      importedOneHouseFacts: {
        winWinRentalSpecial: true, winWinRentalContractDate: "2022-06-01", winWinRentalIncreaseRatePct: "0",
        winWinRentalPriorLeaseMonths: "18", winWinRentalLeaseMonths: "24",
      },
    } as never as ReturnType<typeof houseForm>;
    const r = await run(form);
    expect(r.totalTax).toBe(0); // 6 + 12 = 18개월이어도 비과세 — 상생임대가 성립했다
    expect(notices(r.warnings)).toEqual([]);
  });

  it("직전거주주택보유주택(시나리오 B) — 등록 이후 거주기간을 직접 적으므로 통산하지 않는다", async () => {
    const res = await runCalc(
      houseForm({}, "800000000", {
        scenario: "B", postRegistrationResidenceMonths: "30", priorResidenceTransferDate: "2023-01-01",
        standardPriceAtAcquisitionForPhrp: "300000000", standardPriceAtPriorTransfer: "400000000", standardPriceAtTransferForPhrp: "500000000",
      }),
    );
    expect(res.status, JSON.stringify(res.json).slice(0, 600)).toBe(200);
    const shown = [...(res.result.warnings ?? []), ...((res.result.steps ?? []) as { formula?: string }[]).map((s) => s.formula ?? "")];
    expect(notices(shown)).toEqual([]);
  });
});
