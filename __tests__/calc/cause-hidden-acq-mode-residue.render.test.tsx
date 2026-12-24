/**
 * 화면 anchor — 매매에서 「환산취득가」를 고른 뒤 「이월과세(증여)」로 바꾸면 플래그는 남는다(지우지 않는다 · Q-1 a).
 * 남은 플래그는 화면에 끌 라디오가 없고 ④가 읽지 않으므로 ⑧ 통과 · route 200 · 잔재 없음과 같은 결정세액(169,060,000)이다.
 * 계획서 `docs/00-pm/carryover-actual-stale-estimated-flag.plan.md` §7.2. 수정 전: 같은 흐름이 ⑧ 통과 · ⑫ 400(환산 기준시가 필수).
 */
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));

import { preloadTaxRates } from "@/lib/db/tax-rates";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";
import { CompanionAcquisitionCauseSection } from "@/components/calc/transfer/CompanionAcquisitionCauseSection";
import { validateStepDetailed } from "@/lib/calc/transfer-tax-validate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { CARRYOVER_DEFAULTS } from "@/lib/stores/calc-wizard-asset-carryover";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { rosterForDeclaredCount } from "@/__tests__/calc/_helpers/roster-for-declared-count";
import { runSingle } from "./_helpers/single-multi-route-parity";
import { ExpropriationBlock } from "@/components/calc/transfer/ExpropriationBlock";
import { AuctionBlock } from "@/components/calc/transfer/AuctionBlock";

beforeEach(() => { vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never); });
afterEach(cleanup);

/** 화면이 쓴 patch를 누적한 자산 상태 — 이벤트 처리기에서만 갱신한다. */
const box = {} as { asset: AssetForm };
function Harness() {
  const [asset, setAsset] = useState(box.asset);
  return (
    <CompanionAcquisitionCauseSection
      asset={asset}
      onChange={(p) => {
        box.asset = { ...box.asset, ...p };
        setAsset(box.asset);
      }}
      transferDate="2026-02-16"
      isNewConstruction={asset.acquisitionCause === "newConstruction"}
    />
  );
}

describe("매매 → 환산취득가 → 이월과세(증여)", () => {
  it("플래그는 남고 화면엔 그 라디오가 없다 · ⑧ 통과 · route 200 · 169,060,000", async () => {
    const initial = {
      ...makeDefaultAsset(1), assetKind: "land", acquisitionCause: "purchase", acquisitionDate: "2023-06-01", actualSalePrice: "800000000",
      acquisitionArea: "100", transferArea: "100", addressJibun: "서울 강남구 테스트동 1-1", transferType: "regular",
    } as AssetForm;
    box.asset = initial;
    render(<Harness />);
    fireEvent.click(screen.getByRole("radio", { name: /환산취득가/ }));
    expect(box.asset.useEstimatedAcquisition).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: "이월과세(증여)" }));
    expect(box.asset.acquisitionCause).toBe("carryover_gift");
    expect(box.asset.useEstimatedAcquisition).toBe(true);
    expect(document.querySelectorAll("[data-field=useEstimatedAcquisition]").length).toBe(0);

    const asset = {
      ...box.asset, standardPriceAtAcq: "100000000", standardPriceAtTransfer: "300000000",
      carryover: {
        ...CARRYOVER_DEFAULTS, giftRegistryDate: "2023-06-01", donorAcquisitionDate: "2005-06-01", donorAcquisitionPrice: "100000000", useEstimatedAcquisition: false,
        giftDateValuation: "400000000", giftTaxAmount: "0", donorRelation: "spouse", donorSameHousehold: "no",
      },
    } as AssetForm;
    const f = rosterForDeclaredCount(Object.assign(createDefaultTransferFormData(), {
      transferDate: "2026-02-16", filingDate: "2026-04-30", totalTransferExpense: "0", householdHousingCount: "0", isOneHousehold: false,
      contractTotalPrice: "800000000", householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, assets: [asset],
    })) as TransferFormData;
    expect([0, 1, 2, 3].map((st) => validateStepDetailed(st, f)).find(Boolean) ?? null).toBeNull();
    const s = await runSingle(f);
    expect(s.status, JSON.stringify(s.json).slice(0, 300)).toBe(200);
    expect(s.body.acquisitionMethod).toBe("actual");
    expect((s.r as Record<string, number>).determinedTax).toBe(169_060_000);
  }, 60_000);
});

// 리뷰 후속(§13.4) — ⑤ §164⑨ 칸도 같은 leaf: ④가 환산을 보내지 않는 잔재 자산에는 보상가액(원/㎡)·공매 토글을 열지 않는다(⑧과 같은 판정).
describe("⑤ 공익수용·공매 블록 — 이월과세·신축 토지의 환산 잔재로 칸을 열지 않는다", () => {
  const base = {
    ...makeDefaultAsset(1), assetKind: "land", acquisitionDate: "2015-06-01", actualSalePrice: "800000000", acquisitionArea: "100", transferArea: "100",
    transferType: "regular", useEstimatedAcquisition: true, standardPriceAtAcq: "100000000", standardPriceAtTransfer: "300000000",
  } as AssetForm;
  const show = (a: AssetForm) => {
    const { unmount } = render(
      <>
        <ExpropriationBlock asset={{ ...a, transferCause: "public_expropriation" }} onChange={() => {}} transferDate="2026-02-16" />
        <AuctionBlock asset={a} onChange={() => {}} transferDate="2026-02-16" />
      </>,
    );
    const r = [
      document.querySelectorAll("[data-field=compensationPerSqm]").length + document.querySelectorAll("[data-field=housingCompensationTotal]").length,
      screen.queryAllByText(/공매·경락으로 양도했나요/).length,
    ];
    unmount();
    return r;
  };
  it("매매(대조) 열림 · 이월과세·신축 닫힘", () => {
    expect(show({ ...base, acquisitionCause: "purchase" })).toEqual([1, 1]);
    // 수정 전: 두 원인 모두 [1, 1]
    expect(show({ ...base, acquisitionCause: "carryover_gift" })).toEqual([0, 0]);
    expect(show({ ...base, acquisitionCause: "newConstruction" })).toEqual([0, 0]);
    // 주택 — 총액 칸·공매 토글: 매매 열림 · 이월과세 닫힘(수정 전 [1, 1])
    expect(show({ ...base, assetKind: "housing", acquisitionCause: "purchase" })).toEqual([1, 1]);
    expect(show({ ...base, assetKind: "housing", acquisitionCause: "carryover_gift" })).toEqual([0, 0]);
  });
  it("신축 건물 × 토지 취득일 분리 — 토지분 보상 총액 칸도 잔재로 열지 않는다(매매 대조는 열림)", () => {
    const split = (cause: string) => {
      const a = {
        ...base, assetKind: "building", acquisitionCause: cause, occupancyApprovalDate: "2015-06-01", fixedAcquisitionPrice: "200000000",
        hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "2010-01-01", landAcquisitionPrice: "100000000", transferCause: "public_expropriation",
      } as AssetForm;
      const { unmount } = render(<ExpropriationBlock asset={a} onChange={() => {}} transferDate="2026-02-16" />);
      const n = document.querySelectorAll("[data-field=splitLandCompensationTotal]").length;
      unmount();
      return n;
    };
    expect(split("purchase")).toBe(1);
    // 수정 전 1
    expect(split("newConstruction")).toBe(0);
  });
});
