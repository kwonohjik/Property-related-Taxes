/**
 * SR1225-140(Q-15) — 「토지만 양도」 주택에서 건물을 이번 계약으로 함께 양도하지 않으면(「아니오») 그 토지는 1세대1주택에 부수되는 토지로 보지 않는다
 * (「소득세법 시행규칙」 §72② 본문 · 서면-2016-부동산-5151). 1세대1주택 비과세와 장기보유특별공제 표2를 닫고, 계약 총액을 모두 토지분으로 본다
 * (법 §100③은 「토지와 건물 등을 함께 … 양도한 경우」가 전제라 팔지 않은 건물의 기준시가로 안분하지 않는다). 다주택 중과는 그대로다.
 * 수용 예외(§72② 후단 — 협의매수 · 수용되는 그 토지 · 수용일부터 5년(2013.2.23. 전 양도는 3년) 이내 양도하는 잔존토지)는 닫지 않는다.
 *
 * 시료(계획서 D §4.4): 서울 강남 · 토지만 본인 · 같은 세대 · 양도 10억 · 취득 2.5억(2014-03-15) · 2026-06-10 양도 · 건물 양도가액 빈칸.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));
import { preloadTaxRates, loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { HOUSE, mk, issues, other, run, taxOf, type J } from "./_helpers/sr1225-d3-pipeline";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { makeDefaultRentalUnit } from "@/lib/stores/calc-wizard-asset-factory";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SplitGainDetailSection } from "@/components/calc/results/transfer/SplitGainDetailSection";
import { TransferSplitSection } from "@/lib/pdf/ResultPdfTransferSections";

/** react-pdf 요소 트리의 텍스트 토큰(`split-owner-nonowned-pdf-legacy.ui.anchor.test.tsx`와 같은 방식). */
function pdfTokens(node: unknown, out: string[] = []): string[] {
  if (node === null || node === undefined || typeof node === "boolean") return out;
  if (typeof node === "string" || typeof node === "number") return (out.push(String(node)), out);
  if (Array.isArray(node)) return (node.forEach((c) => pdfTokens(c, out)), out);
  const el = node as ReactElement<{ children?: unknown }>;
  if (typeof el.type === "function") return pdfTokens((el.type as (p: unknown) => unknown)(el.props), out);
  return pdfTokens((el.props as { children?: unknown } | undefined)?.children, out);
}

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});

const LO = (o: J = {}): J =>
  HOUSE({
    selfOwns: "land_only", buildingOwnerSameHousehold: true, buildingOwnerHouseholdMerged: false, hasSeperateLandAcquisitionDate: true, landAcqMode: "actual", buildingAcqMode: "actual",
    landAcquisitionPrice: "250000000", buildingAcquisitionPrice: "", saleSplitMode: "actual", landTransferPrice: "1000000000", buildingTransferPrice: "", actualSalePrice: "1000000000",
    fixedAcquisitionPrice: "250000000", landStandardPriceAtTransfer: "675000000", buildingStandardPriceAtTransfer: "225000000", landAcquisitionDate: "2014-03-15", acquisitionArea: "90",
    transferArea: "90", buildingFootprintArea: "100", isUrbanArea: true, appurtenantLandZone: "metropolitan_residential", standardPriceAtAcquisition: "400000000", standardPriceAtTransfer: "900000000",
    standardPricePerSqmAtAcquisition: "1000000", standardPricePerSqmAtTransfer: "3000000", ...o,
  });
const NO = { landOnlyBuildingSoldTogether: false };
const YES = { landOnlyBuildingSoldTogether: true };
const OTHER_HH = { buildingOwnerSameHousehold: false, buildingOwnerHouseholdMerged: undefined };
/** §154① 단서 「수용」 선언(폼 공통 칸 — 새 입력 없음) */
const EXPROP = (expropriationDate: string, businessApprovalDate = "2015-01-01"): J => ({
  provisoReason: "expropriation", provisoExpropriationDate: expropriationDate, provisoBusinessApprovalDate: businessApprovalDate,
});

/** §155⑳ 카드(시나리오 A) — 강남 · 2021-11-01 등록 · 임대개시 당시 5억 · 61개월 호 2개 */
const RHE = (): J => ({
  rentalHousingException: {
    ...makeDefaultAsset(1).rentalHousingException, applyException: true, scenario: "A", priorRentalExemptionHistory: "none",
    rentalUnits: ["u0", "u1"].map((unitId) => ({
      ...makeDefaultRentalUnit(), unitId, regionCode: "1168010600", businessRegistrationDate: "2021-11-01", rentalRegistrationDate: "2021-11-01",
      rentalRegisteredDate: "2021-11-01", standardPriceAtRentalStart: "500000000", rentalInputMode: "direct", rentalMonths: "61", requirementsConfirmed: true,
    })),
  },
});

async function taxFor(asset: J, n: number, td?: string, form: J = {}): Promise<{ tax: number | undefined; x: J }> {
  const f = mk({ assets: [asset], n, td, form });
  expect(issues(f)).toEqual([]);
  const x = await run(f);
  expect(x.status, x.err).toBe(200);
  return { tax: taxOf(x), x };
}

describe("SR1225-140 건물을 함께 양도하지 않는 토지만 양도", () => {
  it.each([
    // [이름, 자산 덧붙임, 다른 주택, 종전(답 없음 · 건물 기준시가 안분), 「아니오」 기대]
    ["0채", {}, 0, 0, 202_410_000],
    ["1채", {}, 1, 149_973_636, 427_510_000],
    ["2채", {}, 2, 179_269_090, 502_260_000],
    ["다른 세대", OTHER_HH, 0, 64_437_272, 202_410_000],
  ] as [string, J, number, number, number][])("%s — 「아니오」는 계약 총액이 토지분 · 비과세 · 표2 닫음(종전 %#)", async (_n, o, n, _before, expected) => {
    expect((await taxFor(LO({ ...o, ...NO }), n)).tax).toBe(expected);
  }, 30_000);

  it.each([
    ["0채", {}, 0, 0],
    ["1채", {}, 1, 149_973_636],
    ["2채", {}, 2, 179_269_090],
    ["다른 세대", OTHER_HH, 0, 64_437_272],
  ] as [string, J, number, number][])("%s — 「예」는 종전과 같다", async (_n, o, n, before) => {
    expect((await taxFor(LO({ ...o, ...YES }), n)).tax).toBe(before);
  }, 30_000);

  it.each([
    // [이름, 자산 덧붙임, 「아니오」 기대(표1 12년 24%), 「예」]
    ["10억", {}, 202_410_000, 0],
    ["20억", { actualSalePrice: "2000000000", landTransferPrice: "2000000000" }, 531_435_000, 9_785_454],
  ] as [string, J, number, number][])("%s · 거주 120개월 · 다른 주택 0채 — 「아니오」는 표2를 닫아 표1 공제(「예」와 다르다)", async (_n, o, expected, sold) => {
    const no = await taxFor(LO({ ...o, ...NO, residencePeriodMonthsAsset: "120" }), 0);
    expect(no.tax).toBe(expected);
    expect(no.x.r.longTermHoldingDeduction).toBe(expected === 202_410_000 ? 180_000_000 : 420_000_000);
    expect((await taxFor(LO({ ...o, ...YES, residencePeriodMonthsAsset: "120" }), 0)).tax).toBe(sold);
  }, 30_000);

  it("§155⑳ 선언이 있어도 「아니오」는 특례를 건너뛴다 — 거주주택 비과세가 아니라 일반 토지 계산(「예」는 특례 비과세)", async () => {
    const form = { householdHousingCount: "1", householdNoOtherHousesConfirmed: true };
    const no = await taxFor(LO({ ...NO, residencePeriodMonthsAsset: "120", ...RHE() }), 0, undefined, form);
    expect(no.tax).toBe(202_410_000);
    expect(no.x.r.isExempt).toBe(false);
    expect(no.x.r.rentalHousingExceptionDetail?.applied).not.toBe(true);
    const yes = await taxFor(LO({ ...YES, residencePeriodMonthsAsset: "120", ...RHE() }), 0, undefined, form);
    expect(yes.tax).toBe(0);
    expect(yes.x.r.isExempt).toBe(true);
  }, 30_000);

  it("「아니오」는 양도시 건물 기준시가를 개별주택가격 비례 안분(비-별개 취득 · 토지 환산)의 분모일 때만 요구한다 — 실가 · 별개 취득 환산은 빈칸이어도 같은 세액", async () => {
    const BLANK = { buildingStandardPriceAtTransfer: "" };
    const EST = {
      landAcqMode: "estimated", landAcquisitionPrice: "", fixedAcquisitionPrice: "", useEstimatedAcquisition: true,
      standardPriceAtAcq: "400000000", standardPricePerSqmAtAcq: "1000000", buildingStandardPriceAtAcq: "100000000",
    };
    // 실가 취득 — 건물 기준시가는 세액에 쓰이지 않는다(1채 427,510,000).
    expect((await taxFor(LO({ ...NO, ...BLANK }), 1)).tax).toBe(427_510_000);
    // 토지 · 건물 취득일이 다른 별개 취득의 토지 환산 — 분모는 양도시 토지 기준시가뿐이다.
    const sep = { ...EST, landAcquisitionDate: "2010-03-15" };
    expect((await taxFor(LO({ ...NO, ...sep, ...BLANK }), 1)).tax).toBe(374_169_333);
    expect((await taxFor(LO({ ...NO, ...sep }), 1)).tax).toBe(374_169_333);
    // 비-별개 취득의 토지 환산 — 양도시 개별주택가격을 가목:나목으로 나눈 몫이 분모라 건물분이 쓰인다(⑧ · ⑫ 모두 요구 · 문구는 환산 분모).
    expect((await taxFor(LO({ ...NO, ...EST }), 1)).tax).toBe(339_687_543);
    const f = mk({ assets: [LO({ ...NO, ...EST, ...BLANK })], n: 1 });
    expect(issues(f).filter((s) => s.includes(":buildingStandardPriceAtTransfer:"))).toEqual([
      "0:buildingStandardPriceAtTransfer:자산: 환산취득가액의 분모인 양도시 기준시가 중 건물분이 필요합니다 — 「건물 기준시가 계산」으로 산정해 입력하세요 (소득세법 §99①1호 나목).",
    ]);
    const x = await run(f);
    expect(x.status).toBe(400);
    expect(x.err).toContain("환산취득가액에는 양도시 기준시가 건물분이 필요합니다");
    // 「예」는 종전대로 일괄양도 안분에 쓰여 필수다.
    const yes = mk({ assets: [LO({ ...YES, ...BLANK })], n: 1 });
    expect(issues(yes).some((s) => s.includes(":buildingStandardPriceAtTransfer:일괄양도 안분") || s.includes("일괄양도 안분·환산취득가"))).toBe(true);
    expect((await run(yes)).status).toBe(400);
  }, 60_000);

  it("「아니오」 고지 — 시행규칙 §72② · 서면-2016-부동산-5151 · 같은 세대 다른 사람 소유면 확인 필요 · 요청 본문에 답이 실린다", async () => {
    const { x } = await taxFor(LO(NO), 0);
    expect(x.body.landOnlyBuildingSoldTogether).toBe(false);
    // 숨은 양도가액 구분 칸(구분양도 · 토지 양도가액)의 잔재는 싣지 않는다. 양도시 기준시가는 환산 분모로 쓰일 수 있어 그대로 싣는다.
    expect(x.body.saleSplitMode).toBe("apportioned");
    expect(x.body.landTransferPrice).toBeUndefined();
    expect(x.body.buildingTransferPrice).toBeUndefined();
    const w = (x.r.warnings ?? []).find((s: string) => s.includes("소득세법 시행규칙 §72 ②") && !s.includes("후단"));
    expect(w).toContain("서면-2016-부동산-5151");
    expect(w).toContain("확인");
    expect(x.r.isExempt).toBe(false);
  }, 30_000);

  it("「아니오」면 결과 화면·PDF 분리 표의 건물 머리글이 「건물 (이번 양도 아님)」 — 「예」(건물 타인 소유 · 함께 양도)는 「건물 (타인 소유)」 그대로", async () => {
    const headerOf = (x: J) => {
      const sd = x.r.splitDetail;
      const html = renderToStaticMarkup(createElement(SplitGainDetailSection, { splitDetail: sd }));
      const pdf = pdfTokens(TransferSplitSection({ r: x.r }));
      return { screen: /건물 \((이번 양도 아님|타인 소유)\)/.exec(html)?.[0], pdf: pdf[pdf.indexOf("건물") + 1] };
    };
    expect(headerOf((await taxFor(LO(NO), 0)).x)).toEqual({ screen: "건물 (이번 양도 아님)", pdf: " (이번 양도 아님)" });
    expect(headerOf((await taxFor(LO(YES), 0)).x)).toEqual({ screen: "건물 (타인 소유)", pdf: " (타인 소유)" });
  }, 30_000);

  it.each([
    // [이름, 자산 덧붙임, 다른 주택, 폼] — 계약 총액을 토지분으로 본 사실은 판정 · 세대 · 수용 예외와 무관하게 세액을 바꾼다(브라우저 확인에서 1채 · 2채 고지 0건 ·
    // 검증 D3-W2: 다른 세대 0채는 「다른 세대」 고지만, 수용 예외 1채는 고지 0건이던 것)
    ["1채", {}, 1, {}],
    ["2채", {}, 2, {}],
    ["다른 세대 1채", OTHER_HH, 1, {}],
    ["다른 세대 0채", OTHER_HH, 0, {}],
    ["수용 예외 · 1채", {}, 1, EXPROP("2024-06-10")],
    ["수용 예외 · 0채", {}, 0, EXPROP("2024-06-10")],
  ] as [string, J, number, J][])("%s — 「아니오」면 계약 총액 고지가 한 번 실리고 「예」에는 없다", async (_n, o, n, form) => {
    const hits = (x: J) => ((x.r.warnings ?? []) as string[]).filter((s) => s.includes("계약 총액은 모두 토지 양도가액"));
    const no = (await taxFor(LO({ ...o, ...NO }), n, undefined, form)).x;
    expect(hits(no)).toHaveLength(1);
    expect(hits(no)[0]).toContain("소득세법 §100 ②");
    expect(hits((await taxFor(LO({ ...o, ...YES }), n, undefined, form)).x)).toHaveLength(0);
  }, 30_000);

  const reasonHits = (x: J) => ((x.r.warnings ?? []) as string[]).filter((s) => s.includes("서면-2016-부동산-5151"));

  it("2채(표2 1주택 축이 서지 않는 과세)면 비과세 · 표2를 닫은 사유 고지(§72② · 5151)는 싣지 않는다 — 닫을 것이 없다", async () => {
    const { x } = await taxFor(LO(NO), 2);
    expect(reasonHits(x)).toEqual([]);
  }, 30_000);

  it("D3-X1 — 1채 + 분양권(§89② 배제로 과세)이어도 표2 1주택 축이 서면 「아니오」가 표2를 닫으므로 사유 고지가 한 번 실린다", async () => {
    // 양도 2025-06-10 · 거주 120개월 · 분양권 2022-03-01 취득(수도권) — 3년 경과 예외 미선언이라 §89② 배제.
    const form = { presaleRights: [{ id: "p1", type: "presale_right", acquisitionDate: "2022-03-01", region: "capital" }], householdNoPresaleRightsConfirmed: false };
    const no = (await taxFor(LO({ ...NO, residencePeriodMonthsAsset: "120" }), 0, "2025-06-10", form)).x;
    expect(no.r.isExempt).toBe(false);
    expect(taxOf(no)).toBe(208_710_000);
    expect(no.r.transferGain).toBe(750_000_000);
    expect(no.r.longTermHoldingDeduction).toBe(165_000_000); // 표1 22%
    expect(reasonHits(no)).toHaveLength(1);
    expect(reasonHits(no)[0]).toContain("소득세법 시행규칙 §72 ②");
    // 「예」는 표2(80%)로 공제하고 사유 고지가 없다.
    const yes = (await taxFor(LO({ ...YES, residencePeriodMonthsAsset: "120" }), 0, "2025-06-10", form)).x;
    expect(taxOf(yes)).toBe(7_821_818);
    expect(yes.r.longTermHoldingDeduction).toBe(236_363_636);
    expect(reasonHits(yes)).toEqual([]);
  }, 30_000);

  it("D3-Y1 — 비과세 판정 주택 수에서 빠지는 다른 주택(재고주택)이 있어도 표2 계산과 같은 주택 수로 1주택 축을 재어 사유 고지가 한 번 실린다", async () => {
    // 위 D3-X1 시료 + 부동산매매업자 재고주택 1채(집행기준 89-154-5 — 비과세 판정 주택 수에서 뺀다 · 제외 전 2채 · 제외 뒤 1채).
    const form = { presaleRights: [{ id: "p1", type: "presale_right", acquisitionDate: "2022-03-01", region: "capital" }], householdNoPresaleRightsConfirmed: false };
    const houses = [other("h1", { isInventoryHouse: true, inventoryBusinessKind: "real_estate_dealer" })];
    const runOf = async (o: J) => {
      const f = mk({ assets: [LO({ ...o, residencePeriodMonthsAsset: "120" })], houses, td: "2025-06-10", form });
      expect(issues(f)).toEqual([]);
      const x = await run(f);
      expect(x.status, x.err).toBe(200);
      return x;
    };
    const no = await runOf(NO);
    expect(no.r.isExempt).toBe(false);
    expect(reasonHits(no)).toHaveLength(1);
    // 「예」는 같은 주택 수로 표2를 적용한다 — 1주택 축이 선다는 실측.
    const yes = await runOf(YES);
    expect(yes.r.longTermHoldingDeduction).toBe(236_363_636);
    expect(reasonHits(yes)).toEqual([]);
  }, 30_000);

  it.each([
    // [이름, 자산 덧붙임] — D3-X1 시료(1채 + 분양권 · §89② 배제로 과세)에서 「예」로 답해도 표2가 서지 않는 입력: 「아니오」가 닫을 표2가 없다.
    ["거주 2년 미만(0개월)", { residencePeriodMonthsAsset: "0" }],
    ["토지 보유 3년 미만(2023-03-15 취득)", { residencePeriodMonthsAsset: "120", landAcquisitionDate: "2023-03-15" }],
  ] as [string, J][])("D3-Z1 — %s면 「아니오」여도 표2 닫음 사유 고지(§72② · 5151)를 싣지 않는다 · 「예」와 공제율이 같다 · 계약 총액 고지는 그대로", async (_n, o) => {
    const form = { presaleRights: [{ id: "p1", type: "presale_right", acquisitionDate: "2022-03-01", region: "capital" }], householdNoPresaleRightsConfirmed: false };
    const no = (await taxFor(LO({ ...NO, ...o }), 0, "2025-06-10", form)).x;
    const yes = (await taxFor(LO({ ...YES, ...o }), 0, "2025-06-10", form)).x;
    expect(no.r.isExempt).toBe(false);
    expect(yes.r.isExempt).toBe(false);
    // 「예」는 양도가액을 건물 기준시가로 나눠 양도차익이 달라 공제액 대신 공제율을 맞댄다 — 둘 다 표1(또는 0)이다.
    expect(no.r.longTermHoldingRate).toBe(yes.r.longTermHoldingRate);
    expect(reasonHits(no)).toEqual([]);
    expect(((no.r.warnings ?? []) as string[]).filter((s) => s.includes("계약 총액은 모두 토지 양도가액"))).toHaveLength(1);
  }, 30_000);

  it.each([
    // [이름, 자산 덧붙임, 「예」 토지분 표1 · 표2 · 표1 적용, 「아니오」 공제율(표1), 사유 고지 수] — D3-X1 시료(1채 + 분양권 · §89② 배제로 과세).
    ["표1이 이김(토지 2005-03-15 · 주택 2022-03-01 · 거주 24개월)", { acquisitionDate: "2022-03-01", landAcquisitionDate: "2005-03-15", residencePeriodMonthsAsset: "24" }, [0.3, 0.2, true], 0.3, 0],
    ["표2가 이김(토지 2014-03-15 · 주택 2021-03-01 · 거주 36개월)", { acquisitionDate: "2021-03-01", landAcquisitionDate: "2014-03-15", residencePeriodMonthsAsset: "36" }, [0.22, 0.28, false], 0.22, 1],
  ] as [string, J, [number, number, boolean], number, number][])("D3-Z3 — %s: 「예」의 통칙 95-0…1 비교(표1 · 표2 중 큰 공제율)에서 표1이 이기면 「아니오」의 표1과 공제율이 같아 사유 고지를 싣지 않는다", async (_n, o, [t1, t2, t1Applied], noRate, hitCount) => {
    const form = { presaleRights: [{ id: "p1", type: "presale_right", acquisitionDate: "2022-03-01", region: "capital" }], householdNoPresaleRightsConfirmed: false };
    const yes = (await taxFor(LO({ ...YES, ...o }), 0, "2025-06-10", form)).x;
    expect(yes.r.isExempt).toBe(false);
    expect(yes.r.splitDetail.land.appurtenantLthd).toMatchObject({ table1Rate: t1, table2Rate: t2, table1Applied: t1Applied });
    const no = (await taxFor(LO({ ...NO, ...o }), 0, "2025-06-10", form)).x;
    expect(no.r.longTermHoldingDeduction).toBe(Math.floor(no.r.transferGain * noRate));
    expect(reasonHits(no)).toHaveLength(hitCount);
  }, 30_000);

  it("D3-Z2 — 「아니오」의 계산 단계는 「타인 소유」가 아니라 계약 총액 전부를 토지분으로 본 사실을 적는다 · 「예」(건물 타인 소유)는 그대로", async () => {
    const stepOf = (x: J) => ((x.r.steps ?? []) as { label: string; formula: string }[]).find((s) => s.label.startsWith("본인 신고분"));
    const no = stepOf((await taxFor(LO(NO), 2)).x); // 다른 주택 2채 — 「예」도 과세라 계산 단계가 실린다
    expect(no?.formula).toBe("계약 총액 1,000,000,000 전부를 토지 양도가액으로 봄 — 건물은 이번 양도 아님");
    expect(no?.formula).not.toContain("타인 소유");
    const yes = stepOf((await taxFor(LO(YES), 2)).x);
    expect(yes?.formula).toBe("일괄양도가액 1,000,000,000 중 토지 분만 신고 — 나머지는 타인 소유");
  }, 30_000);

  it("수용 예외 — 수용일부터 5년 안 잔존토지 · 이번 양도가 수용(수용일 = 양도일)이면 비과세 유지 · 5년 + 1일은 과세", async () => {
    expect((await taxFor(LO(NO), 0, undefined, EXPROP("2022-06-10"))).tax).toBe(0);
    expect((await taxFor(LO(NO), 0, undefined, EXPROP("2026-06-10"))).tax).toBe(0);
    expect((await taxFor(LO(NO), 0, undefined, EXPROP("2021-06-09"))).tax).toBe(202_410_000);
  }, 60_000);

  it("수용 예외 연혁 — 2013.2.23. 전 양도는 3년: 3년 안이면 「예」와 같은 1세대1주택 계산(당시 고가 기준 9억 부분과세) · 3년 + 1일이면 일반 토지", async () => {
    const early = (o: J) => LO({ ...o, acquisitionDate: "2008-03-15", landAcquisitionDate: "2008-03-15" });
    const sold = await taxFor(early(YES), 0, "2013-02-20");
    const inside = await taxFor(early(NO), 0, "2013-02-20", EXPROP("2010-02-21", "2009-01-01"));
    expect(inside.tax).toBe(sold.tax);
    expect(inside.tax).toBe(6_420_000);
    expect((inside.x.r.warnings ?? []).some((w: string) => w.includes("§72 ② 후단"))).toBe(true);
    const outside = await taxFor(early(NO), 0, "2013-02-20", EXPROP("2010-02-19", "2009-01-01"));
    expect(outside.tax).toBeGreaterThan(inside.tax!);
    expect(outside.x.r.isExempt).toBe(false);
  }, 60_000);

  it("미응답 — ⑧ landOnlyBuildingSoldTogether 오류 · API 400", async () => {
    const f = mk({ assets: [LO()], n: 0 });
    expect(issues(f).some((s) => s.includes(":landOnlyBuildingSoldTogether:"))).toBe(true);
    const x = await run(f);
    expect(x.status).toBe(400);
    expect(x.err).toContain("landOnlyBuildingSoldTogether");
  }, 30_000);
});
