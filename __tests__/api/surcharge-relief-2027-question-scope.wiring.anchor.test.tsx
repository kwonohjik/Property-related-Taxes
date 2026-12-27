/**
 * anchor: 중과 가산율 완화(소득세법 §104⑧ · 부칙 §14②) 질문의 범위 — ⑤ 노출 · ④ 전송 · ⑧ 차단이 한 술어를 쓰고, ④가 보내는 주택 수를 읽는다
 *
 *  ① 자산 종류 변경 · 첫 자산 삭제는 주택 수 칸을 명부 기준으로 다시 맞추지 않는다. 계산에는 명부로 센 주택 수가 가므로 질문도 그 수를 읽는다.
 *  ② 주택 수 입력 섹션이 그려지지 않는 폼에서는 묻지도 보내지도 막지도 않는다.
 *
 * 2주택 · 10억/5억 · 과세표준 497,500,000: 원칙 60% − 25,940,000 = 272,560,000 · 완화 45% − 25,940,000 = 197,935,000 · 지방 27,256,000.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextRequest } from "next/server";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/calc/transfer-tax",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/ui/address-search", () => ({ AddressSearch: () => null }));
vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: () => ({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: () => "127.0.0.1",
  shouldBypassRateLimit: () => true,
}));

import { POST as SINGLE } from "@/app/api/calc/transfer/route";
import { POST as MULTI } from "@/app/api/calc/transfer/multi/route";
import { Step1 } from "@/app/calc/transfer-tax/steps/Step1";
import { Step4 } from "@/app/calc/transfer-tax/steps/Step4";
import { amendment2027FormNotices } from "@/lib/calc/amendment-2027-form-notices";
import { housesPatchWithDerivedCount } from "@/lib/calc/household-house-count";
import { buildPropertyPayload } from "@/lib/calc/multi-transfer-tax-api";
import { surchargeReliefAssetIndexes } from "@/lib/calc/surcharge-relief-scope";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";

afterEach(cleanup);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;
const GANGNAM = "1168010600";
async function post(handler: (r: NextRequest) => Promise<Response>, body: unknown): Promise<J> {
  const res = await handler(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  const json = (await res.json()) as J;
  expect(res.status, JSON.stringify(json).slice(0, 500)).toBe(200);
  return json.data;
}
const row = (id: string) => ({ ...createHouseEntry(id), acquisitionOrigin: "general", acquisitionDate: "2016-03-01", officialPrice: "900000000", region: "capital", regionCode: GANGNAM });
const HOUSE = {
  assetKind: "housing", acquisitionDate: "2014-01-01", fixedAcquisitionPrice: "500000000", actualSalePrice: "1000000000",
  residencePeriodMonthsAsset: "0", surchargeReliefHouse: "yes",
};
const RIGHT = { assetKind: "right_to_move_in", isSuccessorRightToMoveIn: true, acquisitionDate: "2022-01-10", fixedAcquisitionPrice: "300000000", actualSalePrice: "700000000" };
const PRESALE = { assetKind: "presale_right", acquisitionDate: "2022-01-10", fixedAcquisitionPrice: "300000000", actualSalePrice: "700000000" };
function form(over: object, assets: J[]): TransferFormData {
  return {
    ...createDefaultTransferFormData(),
    transferDate: "2027-06-16", isOneHousehold: true, isRegulatedArea: true, bundledSaleMode: "actual", householdNoPresaleRightsConfirmed: true,
    contractTotalPrice: String(assets.reduce((s, a) => s + Number(a.actualSalePrice), 0)),
    ...(assets.length > 1 ? { assetSplitMode: "companion" } : {}),
    ...over,
    assets: assets.map((a, i) => ({
      ...makeDefaultAsset(i + 1), acquisitionCause: "purchase", residenceInputMode: "direct", addressJibun: `서울특별시 강남구 역삼동 ${i + 1}`, regionCode: GANGNAM, ...a,
    })),
  } as unknown as TransferFormData;
}
/** 화면에서 명부에 주택 한 채를 넣는다 — 주택 수 칸은 그 시점의 자산 종류로 맞춰진다 */
const withRows = (f: TransferFormData, ids: string[]): TransferFormData =>
  ({ ...f, ...housesPatchWithDerivedCount(ids.map(row) as J, f.assets[0].assetKind, false, f.transferDate) }) as TransferFormData;
/** Step1을 실제로 그려 버튼을 누른 뒤의 폼 */
function press(f: TransferFormData, find: () => HTMLElement): TransferFormData {
  let cur = f;
  render(<Step1 {...({ form: f, onChange: (p: Partial<TransferFormData>) => { cur = { ...cur, ...p }; }, onInvalidateResult: () => {} } as J)} />);
  fireEvent.click(find());
  cleanup();
  return cur;
}
const toHousing = (f: TransferFormData) => press(f, () => screen.getAllByRole("button").find((b) => b.textContent?.trim() === "주택")!);
/** ④ 단계 화면에 완화 질문이 뜬 카드 수 */
function questions(f: TransferFormData): number {
  const { container } = render(<Step4 form={f} onChange={() => {}} />);
  const n = container.querySelectorAll('[data-testid^="surcharge-relief-"]').length;
  cleanup();
  return n;
}
const body = (f: TransferFormData) => buildTransferTaxRequestBody(f) as J;

describe("주택 수 칸이 명부와 어긋난 폼 — 질문은 계산에 보내는 주택 수를 따른다", () => {
  const expectRelief = async (f: TransferFormData, date: string) => {
    expect(f.householdHousingCount, "이 조작은 칸을 다시 맞추지 않는다").toBe("1");
    expect(body(f).householdHousingCount).toBe(2);
    expect(surchargeReliefAssetIndexes(f)).toEqual([0]);
    expect(questions(f)).toBe(1);
    expect(amendment2027FormNotices(f).map((n) => n.id)).toContain("surcharge_relief_applied");
    const r = (await post(SINGLE, body(f))).result;
    expect([r.calculatedTax, r.localIncomeTax]).toEqual([197_935_000, 27_256_000]);
    // 「아님」도 닿는다
    const no = { ...f, assets: f.assets.map((a) => ({ ...a, surchargeReliefHouse: "no" as const })) };
    const rNo = (await post(SINGLE, body(no))).result;
    expect([rNo.calculatedTax, rNo.surchargeReliefReference]).toEqual([272_560_000, undefined]);
    const m = await post(MULTI, {
      taxYear: Number(date.slice(0, 4)), annualBasicDeductionUsed: 0,
      properties: [{ ...(buildPropertyPayload(f) as J), propertyId: "p1", propertyLabel: "p1" }],
    });
    expect([m.calculatedTax, m.localIncomeTax]).toEqual([197_935_000, 27_256_000]);
  };
  it.each(["2027-06-16", "2026-11-30"])("입주권으로 시작해 명부를 채운 뒤 자산 종류를 주택으로 (%s 양도)", async (date) => {
    const start = withRows(form({ transferDate: date, householdHousingCount: "0", filedFrom2027: "yes" }, [{ ...HOUSE, assetKind: "right_to_move_in", isSuccessorRightToMoveIn: true }]), ["h1"]);
    expect(start.householdHousingCount).toBe("1");
    await expectRelief(toHousing(start), date);
  });
  it.each(["2027-06-16", "2026-11-30"])("첫 자산(입주권)을 지워 함께 양도하던 주택이 첫 자산이 된다 (%s 양도)", async (date) => {
    const start = withRows(form({ transferDate: date, householdHousingCount: "0", filedFrom2027: "yes" }, [RIGHT, HOUSE]), ["h1"]);
    const removed = press(start, () => screen.getAllByRole("button").filter((b) => /삭제/.test(b.textContent ?? "") || /삭제/.test(b.getAttribute("aria-label") ?? ""))[0]);
    expect(removed.assets.map((a) => a.assetKind)).toEqual(["housing"]);
    await expectRelief({ ...removed, contractTotalPrice: "1000000000" }, date);
  });
  it("토지가 첫 자산이어도 함께 양도하는 주택 기준으로 센다", () => {
    const land = { assetKind: "land", landNature: "standalone", acquisitionDate: "2014-05-01", fixedAcquisitionPrice: "200000000", actualSalePrice: "300000000", acquisitionArea: "100", transferArea: "100" };
    const f = form({ householdHousingCount: "1", houses: [row("h1")] }, [land, HOUSE]);
    expect(body(f).householdHousingCount).toBe(2);
    expect(surchargeReliefAssetIndexes(f)).toEqual([1]);
    expect(body(f).companionAssets[0].surchargeReliefHouse).toBe("yes");
  });
  it("옛 이력 표식이 켜진 폼은 저장된 주택 수로 계산하므로 묻지 않는다", async () => {
    const f = form({ householdHousingCount: "1", houses: [row("h1")], legacyHouseCountPrecedence: true }, [HOUSE]);
    expect(body(f).householdHousingCount).toBe(1);
    expect([surchargeReliefAssetIndexes(f), questions(f)]).toEqual([[], 0]);
    expect((await post(SINGLE, body(f))).result.surchargeType).toBeUndefined();
  });
});

describe("주택 수 입력 섹션이 없는 폼 — 남은 답이 막지 않는다", () => {
  const f = (count: string, over: object = {}) =>
    form({ transferDate: "2026-11-30", householdHousingCount: count, filedFrom2027: "yes", filingDate: "2027-06-10", ...over }, [
      PRESALE,
      { ...HOUSE, acquisitionDate: "2016-05-01", fixedAcquisitionPrice: "600000000", actualSalePrice: "1500000000", surchargeReliefHouse: "" },
    ]);
  it("분양권 첫 자산 + 주택 — 주택 수를 2에서 1로 내리면 질문도 ⑧ 차단도 없고 300,806,000이다", async () => {
    // 2채일 때는 질문이 뜨고, 기한후신고일과 모순이라 막는다
    expect([surchargeReliefAssetIndexes(f("2")), questions(f("2"))]).toEqual([[1], 1]);
    expect(collectStepIssues(1, f("2")).map((i) => i.field)).toContain("filedFrom2027");
    expect([surchargeReliefAssetIndexes(f("1")), questions(f("1"))]).toEqual([[], 0]);
    expect(collectStepIssues(1, f("1"))).toEqual([]);
    expect(body(f("1")).companionAssets[0].filedFrom2027).toBeUndefined();
    const { aggregated } = await post(SINGLE, body(f("1")));
    expect(aggregated.totalTax).toBe(300_806_000);
    expect(aggregated.properties.map((p: J) => p.rateGroup)).not.toContain("multi_house_surcharge");
  });
  it("같은 구성이라도 보유 주택을 목록에 넣으면 섹션이 열리고 묻는다", () => {
    const listed = f("1", { houses: [row("h1")] });
    expect([surchargeReliefAssetIndexes(listed), questions(listed)]).toEqual([[1], 1]);
  });
});

describe("격자 — 질문 노출 = 답 전송 = ⑧, 중과가 걸리면 질문이 뜬다", () => {
  const LAND = { assetKind: "land", landNature: "standalone", acquisitionDate: "2014-05-01", fixedAcquisitionPrice: "200000000", actualSalePrice: "300000000", acquisitionArea: "100", transferArea: "100" };
  /** 셋째 값이 false면 계산에 필요한 칸이 더 있는 종류라 ⑤ · ④ · ⑧만 견준다 */
  const KINDS: [string, J[], boolean][] = [
    ["주택", [HOUSE], true],
    ["주택 + 주택", [HOUSE, HOUSE], true],
    ["입주권 + 주택", [RIGHT, HOUSE], true],
    ["분양권 + 주택", [PRESALE, HOUSE], true],
    ["분양권 + 주택 2", [PRESALE, HOUSE, HOUSE], true],
    ["토지 + 주택", [LAND, HOUSE], true],
    ["분양권", [PRESALE], true],
    ["토지", [LAND], true],
    ["겸용주택", [{ ...HOUSE, isMixedUseHouse: true }], false],
    ["재개발 완공주택", [{ ...HOUSE, assetKind: "redevelopment_apt" }], false],
    ["토지 + 재개발 완공주택", [LAND, { ...HOUSE, assetKind: "redevelopment_apt" }], false],
  ];
  const ROSTERS: [string, object][] = [
    ["목록 없음", { householdNoOtherHousesConfirmed: true }],
    ["주택 1", { houses: [row("h1")] }],
    ["주택 2", { houses: [row("h1"), row("h2")] }],
    ["권리 1", { householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: false, presaleRights: [{ id: "r1", type: "redevelopment_right", memberOrigin: "successor", acquisitionDate: "2023-01-01", region: "capital", regionCode: GANGNAM }] }],
  ];
  it.each(["2027-06-16", "2026-11-30"])("%s 양도", async (date) => {
    const bad: string[] = [];
    let surchargedCases = 0;
    for (const [kind, assets, calculable] of KINDS)
      for (const count of ["0", "1", "2", "3"])
        for (const [roster, over] of ROSTERS) {
          const name = `${kind} · 칸 ${count} · ${roster}`;
          const f = form({ transferDate: date, filedFrom2027: "yes", filingDate: "2027-06-10", householdHousingCount: count, ...over }, assets);
          const b = body(f);
          const indexes = surchargeReliefAssetIndexes(f);
          const sent = f.assets.flatMap((_, i) => ((i === 0 ? b : b.companionAssets[i - 1]).surchargeReliefHouse ? [i] : []));
          if (JSON.stringify(sent) !== JSON.stringify(indexes)) bad.push(`${name}: 술어 ${indexes} ≠ 전송 ${sent}`);
          const shown = questions(f);
          if (shown !== indexes.length) bad.push(`${name}: 화면 ${shown} ≠ 술어 ${indexes.length}`);
          const issues = collectStepIssues(1, f);
          const blocked = issues.some((i) => i.field === "filedFrom2027");
          if (blocked !== (date === "2026-11-30" && indexes.length > 0)) bad.push(`${name}: ⑧ ${blocked}`);
          // 주택 수 칸과 「다른 보유 주택 없음」 확정이 어긋난 폼은 ⑧이 막아 계산까지 가지 않는다
          if (!calculable || issues.some((i) => i.field !== "filedFrom2027")) continue;
          const d = await post(SINGLE, b);
          const surcharged: number[] = d.aggregated
            ? d.aggregated.properties.flatMap((p: J, i: number) => (p.rateGroup === "multi_house_surcharge" ? [i] : []))
            : String(d.result.surchargeType ?? "").startsWith("multi_house") ? [0] : [];
          if (surcharged.length > 0) surchargedCases++;
          const missed = surcharged.filter((i) => !indexes.includes(i));
          if (missed.length > 0) bad.push(`${name}: 중과 ${missed}에 질문 없음`);
        }
    expect(bad).toEqual([]);
    expect(surchargedCases).toBeGreaterThan(40);
  }, 170_000);
});
