/**
 * Anchor — 동거주택 입력 화면: 「차감할 임대보증금·전세금」 칸(2b)과 부수토지만 상속 안내(3a, 조세정책과-1627).
 */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { CohabitDeductionFields } from "@/components/calc/inheritance/CohabitDeductionFields";
import { INITIAL_FORM, type FormState } from "@/components/calc/inheritance/shared";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const HOUSE: EstateItem = { id: "h", category: "real_estate_apartment", name: "아파트", marketValue: 800_000_000, isCohabitantHouse: true, leaseDeposit: 400_000_000 };
const LAND: EstateItem = { id: "l", category: "real_estate_land", name: "대지", marketValue: 300_000_000 };
const show = (over: Partial<FormState>) =>
  render(
    <CohabitDeductionFields
      form={{ ...INITIAL_FORM, deathDate: "2024-03-01", estateItems: [HOUSE], ...over }}
      set={() => {}}
      auto={{ value: 800_000_000, securedDebt: 0, isApplicable: (over.estateItems ?? [HOUSE]).includes(HOUSE), reason: "", breakdown: [] }}
    />,
  );
const lease = () => screen.queryByTestId("cohabit-lease-deposit-field");
const leaseNotice = () => screen.queryByTestId("cohabit-lease-deposit-notice");
const landNotice = () => screen.queryByTestId("cohabit-land-only-notice");

describe("2b 차감할 임대보증금·전세금", () => {
  it("카드에 보증금이 있고 비어 있으면 칸과 안내가 보인다", () => {
    show({});
    expect(lease()).toBeTruthy();
    expect(leaseNotice()?.textContent).toContain("400,000,000");
  });
  it.each(["0", "400000000"])("%s 를 넣으면 안내가 없다", (v) => {
    show({ cohabitLeaseDeposit: v });
    expect(lease()).toBeTruthy();
    expect(leaseNotice()).toBeNull();
  });
  it("비거주자에게는 확인 안내를 띄우지 않는다", () => {
    show({ decedentType: "non_resident" });
    expect(leaseNotice()).toBeNull();
  });
  it("2016년 상속에는 칸도 안내도 없다", () => {
    show({ deathDate: "2016-06-01" });
    expect(lease()).toBeNull();
    expect(leaseNotice()).toBeNull();
  });
});

describe("3a 주택 부수토지만 상속", () => {
  it("2020년 이후 · 토지 카드만 · 거주자 — 안내한다", () => {
    show({ deathDate: "2020-01-01", estateItems: [LAND] });
    expect(landNotice()?.textContent).toContain("조세정책과-1627");
    expect(landNotice()?.textContent).toContain("2025.9.15.");
    expect(landNotice()?.textContent).toContain("직접 입력");
  });
  it.each([
    ["2019년 상속", { deathDate: "2019-12-31", estateItems: [LAND] }],
    ["비거주자", { decedentType: "non_resident" as const, estateItems: [LAND] }],
    ["동거주택 카드가 있다", { estateItems: [HOUSE, LAND] }],
    ["토지 카드가 없다", { estateItems: [] }],
  ])("%s — 안내하지 않는다", (_name, over) => {
    show(over);
    expect(landNotice()).toBeNull();
  });
});
