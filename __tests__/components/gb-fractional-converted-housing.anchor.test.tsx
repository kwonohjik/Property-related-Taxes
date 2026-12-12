/**
 * 지분 분할(축 B) 일반건물 — §99-164-10 환산주택가격 결과 카드는 **지분마다** 그린다 (F-2).
 *
 * 최초공시 3필드는 물건-수준(전 지분 동일)이지만 **분자(취득당시 기준시가)가 지분-수준**이라
 * 환산주택가격과 토지·건물 안분이 지분마다 갈린다(`transfer.route.gb-fractional-cases` GBF-25가 취득가는 검증).
 * 종전엔 결과 상세가 **첫 지분 것 하나**(`detailBase`)만 실어, 카드가 물건 전체 값처럼 보였고
 * 첫 지분이 실가이고 둘째 지분이 환산이면 카드가 아예 뜨지 않았다. 세액은 정확하다 — 표시 echo 문제.
 *
 * 손계산(엔진 값을 복사하지 않는다):
 *   최초공시주택가격 300,000,000 · 최초공시 당시 토지 3,000,000원/㎡ × 205㎡ = 615,000,000 + 건물 25,000,000 = 640,000,000
 *   지분 0: 취득 토지 1,000,000 × 205 = 205,000,000 + 건물 150,000,000 = 355,000,000 → 300,000,000 × 355 / 640 = 166,406,250
 *   지분 1: 취득 토지 2,000,000 × 205 = 410,000,000 + 건물  50,000,000 = 460,000,000 → 300,000,000 × 460 / 640 = 215,625,000
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/calc/transfer-tax",
}));

import { preloadTaxRates } from "@/lib/db/tax-rates";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";
import { BundledAllocationCard } from "@/components/calc/results/BundledAllocationCard";
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";
import { GB_SAMPLES, T, asset, form, run, type RunResult } from "./_helpers/gb-bundled-blocks-fixtures";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never);
});
afterEach(cleanup);

const INH = GB_SAMPLES.INH[0][0];
const HALF = { ownershipNumerator: "50", ownershipDenominator: "100" };
const PURCHASE_EST: Partial<AssetForm> = {
  acquisitionCause: "purchase", gbBuildingAcquisitionCause: "purchase", hasSeperateLandAcquisitionDate: false,
  landAcquisitionDate: "2010-05-01", acquisitionDate: "2010-05-01", landAcqMode: "estimated", buildingAcqMode: "estimated",
  useEstimatedAcquisition: true,
};
const FD: Partial<AssetForm> = {
  gbHasFirstDisclosure: true, gbFirstDisclosurePrice: "300000000",
  gbFirstDisclosureLandPricePerSqm: "3000000", gbFirstDisclosureBuildingStdPrice: "25000000",
};
/** 지분 1의 취득시 기준시가 — 지분 0(픽스처 기본 1,000,000원/㎡ · 150,000,000)과 구성이 다르다. */
const SHARE1_ACQ_STD: Partial<AssetForm> = { gbAcqLandPricePerSqm: "2000000", gbAcqBuildingValue: "50000000" };

const HEADING = "환산주택가격 — 양도소득세 집행기준 99-164-10";
const flat = (el: HTMLElement) => (el.textContent ?? "").replace(/\s+/g, " ");

async function runShares(shares: Partial<AssetForm>[][]): Promise<{ res: RunResult; f: TransferFormData }> {
  const f = form(T, shares.map((s, i) => asset(i + 1, ...s)));
  const res = await run(f);
  expect(res.status).toBe(200);
  return { res, f };
}
const renderCard = ({ res, f }: { res: RunResult; f: TransferFormData }) =>
  render(<BundledAllocationCard apportionment={res.apportionment} aggregated={res.aggregated} formData={f} />);
const detailOf = (c: { res: RunResult }) => c.res.aggregated.generalBuildingValuationDetail!;

describe("CH-1 — 환산 지분 둘: 지분마다 자기 환산주택가격 echo", () => {
  it("지분별 echo가 손계산과 같고, 물건 전체 슬롯에는 첫 지분 값이 실리지 않는다", async () => {
    const c = await runShares([[INH, PURCHASE_EST, FD, HALF], [INH, PURCHASE_EST, SHARE1_ACQ_STD, HALF]]);
    const d = detailOf(c);
    expect(d.shareBlockEcho!["0"].convertedHousing?.converted).toBe(166_406_250);
    expect(d.shareBlockEcho!["1"].convertedHousing?.converted).toBe(215_625_000);
    // 안분(취득당시 기준시가 비율) — 지분 1: 410,000,000 / 460,000,000
    expect(d.shareBlockEcho!["1"].convertedHousing?.convertedLand).toBe(Math.floor((215_625_000 * 410_000_000) / 460_000_000));
    // 첫 지분 값을 물건 전체로 싣지 않는다(§163⑨ 표지와 같은 규칙)
    expect(d.convertedHousing).toBeUndefined();
  });

  it("결과 카드가 지분마다 한 장씩 — 각자의 환산주택가격을 그린다", async () => {
    const c = await runShares([[INH, PURCHASE_EST, FD, HALF], [INH, PURCHASE_EST, SHARE1_ACQ_STD, HALF]]);
    const { container, getAllByText } = renderCard(c);
    expect(getAllByText(HEADING)).toHaveLength(2);
    const text = flat(container);
    expect(text).toContain("166,406,250");
    expect(text).toContain("215,625,000");
  });

  it("카드는 어느 지분 것인지 밝힌다 — 지분 이름이 카드 안에 있다", async () => {
    const c = await runShares([[INH, PURCHASE_EST, FD, HALF], [INH, PURCHASE_EST, SHARE1_ACQ_STD, HALF]]);
    const { getAllByText } = renderCard(c);
    const d = detailOf(c);
    for (const [i, key] of ["0", "1"].entries()) {
      const heading = getAllByText(HEADING)[i];
      expect(flat(heading.parentElement as HTMLElement)).toContain(d.shareBlockEcho![key].label);
    }
  });
});

describe("CH-2 — 첫 지분이 실가, 둘째 지분이 환산", () => {
  it("둘째 지분의 환산주택가격 echo가 실리고 카드가 뜬다 (종전: 카드 없음)", async () => {
    // 지분 0: 실가 상속(최초공시 입력만 갖고 있다) · 지분 1: 환산 매매
    const c = await runShares([[INH, FD, HALF], [INH, PURCHASE_EST, SHARE1_ACQ_STD, HALF]]);
    const d = detailOf(c);
    expect(d.shareBlockEcho!["0"].convertedHousing).toBeUndefined();
    expect(d.shareBlockEcho!["1"].convertedHousing?.converted).toBe(215_625_000);
    const { getAllByText, container } = renderCard(c);
    expect(getAllByText(HEADING)).toHaveLength(1);
    expect(flat(container)).toContain("215,625,000");
  });
});

describe("CH-3 — 대조군: 단건(지분 분할 아님)은 종전 그대로 물건 전체 슬롯", () => {
  it("단건 환산 + 최초공시 → detail.convertedHousing가 실리고 카드 1장", async () => {
    const c = await runShares([[INH, PURCHASE_EST, FD]]);
    const d = detailOf(c);
    expect(d.convertedHousing?.converted).toBe(166_406_250);
    expect(d.shareBlockEcho).toBeUndefined();
    const { getAllByText } = renderCard(c);
    expect(getAllByText(HEADING)).toHaveLength(1);
  });
});
