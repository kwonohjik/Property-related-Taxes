/**
 * @vitest-environment jsdom
 *
 * SR1225-53 ⑤ — 주택 출자 원조합원 완공 APT를 증여받았으면 계산기 위젯이 「증여 당시 세대」를 묻는다(⑧ `giftCrisisOriginErrors`와 같은 술어).
 * 수정 전: 노출 술어가 `assetKind === "housing"`만 보아 위젯이 열리지 않았다(⑧ 0건 · 묻지 않은 채 특례).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, screen } from "@testing-library/react";
import { CompanionAcquisitionCauseSection } from "@/components/calc/transfer/CompanionAcquisitionCauseSection";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

vi.mock("@/components/ui/address-search", () => ({ AddressSearch: () => null }));
afterEach(cleanup);

const TESTID = "gift-donor-household-at-gift";
const redevGift = (over: Partial<AssetForm> = {}): AssetForm =>
  ({
    ...makeDefaultAsset(1), assetKind: "redevelopment_apt", redevSubject: "apt", redevOriginalAssetType: "housing", redevIsSuccessorMember: "no",
    acquisitionCause: "gift", acquisitionDate: "2010-02-01", donorAcquisitionDate: "1995-01-01", giftDonorRelation: "spouse", giftSameHousehold: "no", ...over,
  }) as AssetForm;

describe("SR1225-53 ⑤ 완공 APT 증여 — 증여 당시 세대 위젯", () => {
  it("주택 출자 원조합원이면 보이고 · 토지 출자 · 승계조합원 · 창 밖이면 없다", () => {
    const show = (a: AssetForm) => {
      render(<CompanionAcquisitionCauseSection asset={a} onChange={vi.fn()} isNewConstruction={false} transferDate="2026-06-01" />);
      const v = screen.queryByTestId(TESTID) !== null;
      cleanup();
      return v;
    };
    expect(show(redevGift())).toBe(true);
    expect(show(redevGift({ redevOriginalAssetType: "land" }))).toBe(false);
    expect(show(redevGift({ redevIsSuccessorMember: "yes" }))).toBe(false);
    expect(show(redevGift({ acquisitionDate: "2014-02-01" }))).toBe(false);
  });
});
