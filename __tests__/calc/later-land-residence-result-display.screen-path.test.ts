/**
 * ⑦ 나중에 취득한 부수토지가 과세될 때의 결과 표시 — 화면 폼 → ④ → ⑫⑭ route → 엔진 → 신고서 표·상세명세서·확인 필요 문구·계산 단계.
 * 설계: `docs/00-pm/later-land-residence-requirement.plan.md` §4-4. 세액은 바뀌지 않고 표시만 엔진 파트 값에 맞춘다.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));
vi.mock("@/lib/api/rate-limit", async (o) => ({
  ...(await o<typeof import("@/lib/api/rate-limit")>()),
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
}));

import { loadFallbackTransferRates, preloadTaxRates } from "@/lib/db/tax-rates";
import { deriveColumns } from "@/components/calc/results/transfer/FilingFormTableColumns";
import { buildRows } from "@/components/calc/results/transfer/FilingFormTableHelpers";
import { buildStatementItems } from "@/components/calc/results/transfer/DetailedStatementHelpers";
import { mixedUseToFilingResult } from "@/components/calc/results/mixed-use/MixedUseResultCardAdapter";
import { HOUSE, LAND, MIX, mkForm, run, type J } from "../api/_helpers/sr1225-mixed-forms";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});

const MAPO = { regionCode: "1144010100", addressJibun: "서울특별시 마포구 아현동 1-1" };
const CHUNCHEON = { regionCode: "5111010100", addressJibun: "강원특별자치도 춘천시 봉의동 1-1" };
const interval = (from: string, to: string): J => ({ residenceInputMode: "interval", residencePeriods: [{ moveInDate: from, moveOutDate: to }] });
/** 거주 3년이 모두 토지 취득(2019-03-15) 전 — 건물은 표2, 토지 보유 중 거주는 0 */
const BEFORE_LAND = interval("2015-04-01", "2018-04-01");

/** 건물 2015-03-15 · 토지 2019-03-15 별개 취득 주택 — 토지분 차익 6,000만 */
const SEP_HOUSE = (o: J = {}): J =>
  HOUSE({
    acquisitionDate: "2015-03-15", hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "2019-03-15", actualSalePrice: "900000000",
    landAcquisitionPrice: "300000000", buildingAcquisitionPrice: "200000000", standardPricePerSqmAtTransfer: "2000000", acquisitionArea: "100",
    transferArea: "100", landStandardPriceAtTransfer: "600000000", buildingStandardPriceAtTransfer: "300000000", ...MAPO, ...o,
  });

/** 겸용 — 건물 2015-03-15 · 토지 2019-03-15 · 9억 */
const SEP_MIX = (o: J = {}): J =>
  MIX({
    hasSeperateLandAcquisitionDate: true, landAcquisitionPrice: "300000000", buildingAcquisitionPrice: "200000000",
    mixedAcqLandPricePerSqmAtBuildingAcq: "1000000", acquisitionDate: "2015-03-15", landAcquisitionDate: "2019-03-15", actualSalePrice: "900000000",
    residencePeriodMonthsAsset: "0", ...MAPO, ...o,
  });

const single = async (asset: J) => {
  const form = mkForm({ assets: [asset], n: 0 });
  return { form, ...(await run(form)) };
};

/** 신고서 표 — 행 라벨 → 열 값 */
function table(result: J, form: J) {
  const { mode } = deriveColumns(result);
  const rows = buildRows(result, mode, form, undefined, undefined);
  return { mode, row: (label: string) => rows.find((r) => r.label.trim() === label)!.values as Record<string, number | null> };
}
const cols = (v: Record<string, number | null>, keys: string[]) => keys.map((k) => v[k] ?? 0);
const TWO = ["total", "land", "building"];
const FOUR = ["total", "housingLand", "housingBuilding", "commercialLand", "commercialBuilding"];

describe("S1 신고서 토지/건물 2열 — 파트별 과세 양도차익은 엔진 값", () => {
  it("거주 사유: 토지 6,000만 · 건물 0", async () => {
    const r = await single(SEP_HOUSE());
    expect(r.tax).toBe(6_105_000);
    const t = table(r.result, r.form);
    expect(cols(t.row("과세대상 양도차익"), TWO)).toEqual([60_000_000, 60_000_000, 0]);
    expect(cols(t.row("장기보유특별공제"), TWO)).toEqual([8_400_000, 8_400_000, 0]);
    expect(cols(t.row("양도소득금액"), TWO)).toEqual([51_600_000, 51_600_000, 0]);
  }, 60_000);

  it("거주가 토지 취득 전: 토지 양도소득금액이 음수가 아니다", async () => {
    const r = await single(SEP_HOUSE(BEFORE_LAND));
    expect(r.tax).toBe(4_845_000);
    const t = table(r.result, r.form);
    expect(cols(t.row("과세대상 양도차익"), TWO)).toEqual([60_000_000, 60_000_000, 0]);
    expect(cols(t.row("장기보유특별공제"), TWO)).toEqual([16_800_000, 16_800_000, 0]);
    expect(cols(t.row("양도소득금액"), TWO)).toEqual([43_200_000, 43_200_000, 0]);
  }, 60_000);

  it("보유 사유(토지 2년 미만): 같은 코드라 토지 열에 전액", async () => {
    const r = await single(SEP_HOUSE({ landAcquisitionDate: "2025-01-10" }));
    expect(r.result.splitDetail.laterLandExemptCause).toBe("holding");
    const t = table(r.result, r.form);
    expect(cols(t.row("과세대상 양도차익"), TWO)).toEqual([60_000_000, 60_000_000, 0]);
    expect(cols(t.row("양도소득금액"), TWO)).toEqual([60_000_000, 60_000_000, 0]);
  }, 60_000);

  it("제외 없음(12억 초과 안분): 종전 표 그대로", async () => {
    const r = await single(SEP_HOUSE({ ...CHUNCHEON, actualSalePrice: "1800000000" }));
    expect(r.result.splitDetail.laterLandExemptExcluded).toBeUndefined();
    const t = table(r.result, r.form);
    const gain = cols(t.row("전체 양도차익"), TWO);
    const taxable = cols(t.row("과세대상 양도차익"), TWO);
    expect(taxable[0]).toBe(r.result.taxableGain);
    expect(taxable[1]).toBe(Math.floor(gain[1] * (r.result.taxableGain / gain[0])));
    expect(taxable[2]).toBe(taxable[0] - taxable[1]);
  }, 60_000);
});

describe("S3 겸용 신고서 4열 — 보유 기간분은 장특 행과 같은 열에", () => {
  it("상가 건물(비과세)에 장특이 없고 합계가 맞는다", async () => {
    const r = await single(SEP_MIX());
    expect(r.tax).toBe(64_292_295);
    const t = table(mixedUseToFilingResult(r.result), r.form);
    expect(cols(t.row("장기보유특별공제"), FOUR)).toEqual([36_491_802, 21_126_833, 0, 15_364_969, 0]);
    expect(cols(t.row("보유 기간분 장특"), FOUR)).toEqual([36_491_802, 21_126_833, 0, 15_364_969, 0]);
    expect(cols(t.row("거주 기간분 장특"), FOUR)).toEqual([0, 0, 0, 0, 0]);
  }, 60_000);
});

/** 상세명세서의 모든 산식 문장 */
const statementText = (r: { result: J; form: J }) =>
  [...buildStatementItems(mixedUseToFilingResult(r.result), r.form, undefined, undefined, 900_000_000).values()]
    .map((i) => JSON.stringify(i))
    .join("\n");

describe("S2 겸용 상세명세서 — 상가분 표1의 보유연수는 그 공제율의 파트(토지) 것", () => {
  it("토지 7년 14% (건물 11년이 아니다)", async () => {
    const text = statementText(await single(SEP_MIX()));
    expect(text).toContain("표1 [보유 7년 14%]");
    expect(text).not.toContain("보유 11년 14%");
  }, 60_000);
});

const warningsOf = (r: { warnings: string[] }) => r.warnings.join("\n");

describe("S4 겸용 확인 필요 문구 — 과세한 토지가 있으면 「상가 부분까지 비과세」라 하지 않는다", () => {
  it("거주 사유", async () => {
    const w = warningsOf(await single(SEP_MIX()));
    expect(w).not.toContain("상가 부분까지 1세대1주택 비과세");
    expect(w).toContain("상가 건물분까지 1세대1주택 비과세입니다(§156②)");
    expect(w).toContain("거주요건을 채우지 못한 토지분과 배율 초과 부수토지(비사업용 토지)는 과세합니다");
  }, 60_000);

  it("보유 사유", async () => {
    const w = warningsOf(await single(SEP_MIX({ landAcquisitionDate: "2025-01-10" })));
    expect(w).not.toContain("상가 부분까지 1세대1주택 비과세");
    expect(w).toContain("보유요건을 채우지 못한 토지분과 배율 초과 부수토지(비사업용 토지)는 과세합니다");
  }, 60_000);

  it("제외 없음(비조정): 종전 문장 그대로", async () => {
    const w = warningsOf(await single(SEP_MIX(CHUNCHEON)));
    expect(w).toContain("상가 부분까지 1세대1주택 비과세입니다(§156②). 배율 초과 부수토지만 비사업용 토지로 과세합니다.");
  }, 60_000);
});

const ZERO_LAND = () => LAND(MAPO);
const CARD = () => LAND({ landNature: "appurtenant", acquisitionDate: "2019-03-15", actualSalePrice: "300000000", ...MAPO });
const CARD_HOUSE = (o: J = {}) => HOUSE({ acquisitionDate: "2015-03-15", actualSalePrice: "600000000", buildingFootprintArea: "100", ...MAPO, ...o });

/** 그 카드의 장특 산식(전체 단계 문장)·거주 기간분 */
const lthdOf = (card: J) => ({
  text: (card.steps as J[]).filter((s) => s.label.includes("장기보유") || s.label.includes("기간분")).map((s) => `${s.label} ${s.formula} = ${s.amount}`).join("\n"),
  residencePart: card.filingDisplay?.lthdResidencePart ?? 0,
  deduction: card.longTermHoldingDeduction,
});

describe("S5 부수토지 카드 장특 산식 — 공제율이 쓴 거주연수(토지 보유 중)", () => {
  it("L-1b 부수토지 카드: 거주 0년 · 거주 기간분 0", async () => {
    const r = await run(mkForm({ assets: [CARD_HOUSE(BEFORE_LAND), CARD()], n: 0 }));
    const c = lthdOf(r.cards[1]);
    expect(c.deduction).toBeGreaterThan(0);
    expect(c.text).not.toContain("거주 3년×4%");
    expect(c.text).toContain("거주 0년");
    expect(c.residencePart).toBe(0);
  }, 60_000);

  it("겸용 토지 파트 카드: 거주 0년 · 거주 기간분 0", async () => {
    const r = await run(mkForm({ assets: [SEP_MIX(BEFORE_LAND), ZERO_LAND()], n: 0 }));
    const card = r.cards.find((c) => String(c.propertyLabel).includes("주택 부수토지"))!;
    const c = lthdOf(card);
    expect(c.text).not.toContain("거주 3년×4%");
    expect(c.residencePart).toBe(0);
  }, 60_000);

  it("12억 초과(비조정 · 제외 없음): 카드도 산식과 거주 기간분이 공제율과 같다", async () => {
    const r = await run(mkForm({ assets: [CARD_HOUSE({ ...CHUNCHEON, ...BEFORE_LAND, actualSalePrice: "1200000000" }), LAND({ ...CHUNCHEON, landNature: "appurtenant", acquisitionDate: "2019-03-15", actualSalePrice: "600000000" })], n: 0 }));
    const c = lthdOf(r.cards[1]);
    expect(c.text).not.toContain("거주 3년×4%");
    expect(c.residencePart).toBe(0);
  }, 60_000);
});
