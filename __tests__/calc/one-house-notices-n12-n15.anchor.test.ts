/**
 * N-12 · N-13 · N-15 anchor — 1세대1주택 판정의 안내 문구(결론은 바뀌지 않는다).
 *
 * N-12: 주택 1채 + 권리 세대의 합가는 §156의2⑧⑨ 축이라 §155④·⑤ 「한쪽만 남기세요」 경고를 내지 않는다.
 * N-13: 거주 구간을 입력한 판정에 「거주 개월 수를 입력받기 때문」이라고 말하지 않는다.
 * N-15: 비거주자 강제 과세(§121② 단서) 뒤에는 「사실을 넣으면 비과세될 수 있다」 고지를 남기지 않는다.
 */
import { describe, it, expect } from "vitest";
import { validateStep2 } from "@/lib/calc/one-house-exemption-validate";
import { applyNonResidentVerdict } from "@/lib/tax-engine/one-house/non-resident";
import { handoffNeedsAddressNote } from "@/lib/calc/judgment-handoff-remaining";
import type { OneHouseJudgment } from "@/lib/tax-engine/one-house/types";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import { buildCaseForm } from "./one-house-rulings/harness";
import { mkCase, observeRaw } from "./_one-house-pr3a-judge-route";

const TODAY = "2026-06-10";
const RIGHT = { id: "R", type: "redevelopment_right", memberOrigin: "successor", acquisitionDate: "2020-01-01", region: "non_capital", rightValue: "500000000" };
const HOUSE = { id: "h1", region: "capital", acquisitionDate: "2005-01-01" };
const sale = {
  isOneHousehold: true,
  transferDate: "2026-06-01",
  contractTotalPrice: "900000000",
  asset: { assetKind: "housing", acquisitionDate: "2019-09-01", residenceInputMode: "direct", residencePeriodMonthsAsset: "0" },
};

describe("N-12 — 두 합가일 경고", () => {
  const warned = (over: Record<string, unknown>) =>
    validateStep2(buildCaseForm(mkCase(TODAY, { ...sale, marriageDate: "2022-01-01", parentalCareMergeDate: "2021-01-01", parentalCareParentAge: "65", ...over })))
      .some((e) => e.message.includes("해당하는 쪽만 남기세요"));

  it("주택 1채 + 입주권 → 경고 없음", () => {
    expect(warned({ presaleRights: [RIGHT] })).toBe(false);
  });
  it("[대조] 주택 2채 → 경고 유지", () => {
    expect(warned({ houses: [HOUSE] })).toBe(true);
  });
});

describe("N-13 — 거주 충족일을 내지 않는 이유", () => {
  const reasonOf = async (asset: Record<string, unknown>) => {
    const r = await observeRaw(mkCase(TODAY, { ...sale, wasRegulatedAtAcquisition: true, asset: { ...sale.asset, ...asset } }));
    return (r.j.undetermined as { id: string; reason: string }[]).find((u) => u.id === "154-1-residence-deadline-unavailable")?.reason;
  };
  it("구간 입력", async () => {
    const reason = await reasonOf({ residenceInputMode: "interval", residencePeriods: [{ id: "p1", moveInDate: "2025-01-01", moveOutDate: "2026-03-01" }] });
    expect(reason).toBeDefined();
    expect(reason).not.toContain("개월 수");
  });
  it("[대조] 직접 입력은 종전 사유", async () => {
    expect(await reasonOf({ residencePeriodMonthsAsset: "14" })).toContain("개월 수를 입력받기 때문");
  });
});

describe("N-15 — 비거주자 강제 과세 뒤 고지", () => {
  const IDS = [
    "154-1-residence-deadline-unavailable",
    "154-1-capital-newtown-location-unverified",
    "154-1-4ho-rental-registration-unverified",
    "154-1-expropriation-notice-date-unverified",
  ];
  const judgment = {
    isExempt: false,
    isPartialExempt: false,
    appliedExceptions: [],
    pending: [],
    unmetExceptions: [],
    legalBasis: [],
    undetermined: [...IDS, "civil-161-holiday-table-uncovered"].map((id) => ({ id, reason: id })),
  } as unknown as OneHouseJudgment;
  const input = { transferorNonResidentAtTransfer: true, transferDate: new Date("2026-06-01") } as TransferTaxInput;

  it("비과세로 가는 길을 안내하는 고지는 거두고, 무관한 고지는 남긴다", () => {
    expect(applyNonResidentVerdict(judgment, input, false).undetermined.map((u) => u.id)).toEqual(["civil-161-holiday-table-uncovered"]);
  });
  it("[대조] 거주자는 그대로", () => {
    const resident = { ...input, transferorNonResidentAtTransfer: false };
    expect(applyNonResidentVerdict(judgment, resident, false).undetermined).toHaveLength(IDS.length + 1);
  });
});

describe("N-17 — 소재지 재판정 안내는 주택에만", () => {
  it("취득가액 칸 이름이 달라도 주택이면 유지 · 입주권이면 없음", () => {
    expect(handoffNeedsAddressNote(["소재지", "증여자 취득가액", "증여 당시 평가액"])).toBe(true);
    expect(handoffNeedsAddressNote(["소재지", "권리가액"])).toBe(false);
  });
});
