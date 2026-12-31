/**
 * anchor — 1세대1주택 리뷰(2026-12-22) §6 재개발 변환·입주권 입력 화면 결함 4건.
 *
 * | # | 결함 | 기대 |
 * |---|---|---|
 * | A | 12억 초과 1세대1입주권 — 차손 분기를 안분하지 않아 차손 전액이 안분된 이익을 지웠다 | 양도차익 전체에 같은 비율(영 §160①1호 · §166①) |
 * | B | 인가일 뒤에 취득한(승계) 입주권도 요건 선언만으로 비과세 | 불성립 + 사유(법 §89①4호 본문) |
 * | C | 인가일 > 양도일을 두 화면이 통과 | ⑧·⑫ 차단 |
 * | D | 보유 입주권 행 — 2006년 전 취득인데 인가일이 비면 §89② 적용 · 날짜 모순 무경고 | 부칙(법률 제7837호) §12① 제외 · 경고 |
 *
 * 세액 기대값은 손계산이다(2024년 §55 — 38% −19,940,000 · 40% −25,940,000 · 35% −15,440,000 · 15% −1,260,000).
 */
import { describe, it, expect } from "vitest";
import { calculateTransferTax, type TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import { makeMockRates, baseTransferInput } from "../tax-engine/_helpers/mock-rates";
import { createInitialOneHouseJudgmentForm } from "@/lib/stores/one-house-judgment-form.types";
import { migrateAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { rightApprovalOrderWarnings } from "@/lib/calc/right-member-origin-scope";
import { collectStepWarnings } from "@/lib/calc/transfer-tax-validate";
import { validateStep2 } from "@/lib/calc/one-house-exemption-validate";
import { REDEV_APPROVAL_AFTER_TRANSFER_MESSAGE } from "@/lib/calc/redev-original-member-order";
import type { PresaleRightEntry } from "@/lib/stores/calc-wizard-asset-nbl";
import { withPhrpAnsweredNo } from "./_helpers/phrp-154-10-answer";
import { handoff, runJudgment } from "./_one-house-pr6a-routes";
import { runCalc } from "./_one-house-pr3a-calc-route";

const rates = makeMockRates();
type Redev = NonNullable<TransferTaxInput["redevelopment"]>;

function engine(transferPrice: number, acquisitionPrice: number, redev: Partial<Redev> = {}) {
  const apt = redev.subject === "apt";
  return calculateTransferTax(
    baseTransferInput({
      propertyType: apt ? "redevelopment_apt" : "right_to_move_in",
      transferPrice,
      transferDate: new Date("2024-06-03"),
      acquisitionDate: new Date("2010-04-09"),
      acquisitionPrice,
      expenses: 0,
      useEstimatedAcquisition: false,
      isOneHousehold: true,
      householdHousingCount: apt ? 1 : 0,
      householdRightCount: apt ? 0 : 1,
      residencePeriodMonths: 60,
      householdNoPresaleRightsConfirmed: true,
      redevelopment: {
        subject: "right",
        approvalLawBasis: "urban_renovation_art_74",
        approvalDate: new Date("2018-10-23"),
        rightsValue: 500_000_000,
        settlementDirection: "pay",
        settlementAmount: 200_000_000,
        preApprovalExpenses: 0,
        postApprovalExpenses: 0,
        originalAssetType: "housing",
        exemptionEligibleAtApproval: true,
        ...redev,
      } as Redev,
    }),
    rates,
  );
}
const gains = (r: ReturnType<typeof engine>) => {
  const d = r.redevelopmentDetail!;
  return [d.preApproval.gain, d.postApprovalExistingHouse.gain, d.settlement.gain];
};

describe("A — 12억 초과 1세대1입주권의 차손 분기 안분", () => {
  it.each([
    // 양도차익 5억(−3억 + 8억) × 3/15 = 1억 → (1억 − 250만) × 35% − 1,544만 = 18,685,000 (+10%)
    ["납부 · 15억", 1_500_000_000, {}, [-60_000_000, 0, 160_000_000], 20_553_500],
    // 10억 × 8/20 = 4억 → 397,500,000 × 40% − 25,940,000 = 133,060,000
    ["납부 · 20억", 2_000_000_000, {}, [-120_000_000, 0, 520_000_000], 146_366_000],
    // (−1.8억 + 12억) × 3/15 = 2.04억 → 201,500,000 × 38% − 19,940,000 = 56,630,000
    ["수령 · 15억", 1_500_000_000, { settlementDirection: "receive" as const }, [-36_000_000, 0, 240_000_000], 62_293_000],
  ])("[A-1] %s — 분기 합 = 안분 과세대상 · 세액", (_n, price, redev, expected, totalTax) => {
    const r = engine(price, 800_000_000, redev);
    expect(r.isPartialExempt).toBe(true);
    expect(gains(r)).toEqual(expected);
    expect(r.redevelopmentDetail!.total.gain).toBe(r.redevelopmentDetail!.highValueAllocation!.taxableGain);
    expect(r.totalTax).toBe(totalTax);
  });

  it("[A-2] 인가 후 차손 — 같은 비율 · 인가 전 분만 공제 · 계산 단계에 차손 줄이 있다", () => {
    // 인가 전 10억 · 인가 후 −2억 → × 2/14 = 142,857,142(버림 뒤 조정) · −28,571,428 → 합 114,285,714
    const r = engine(1_400_000_000, 300_000_000, { rightsValue: 1_300_000_000, settlementAmount: 300_000_000 });
    expect(gains(r).reduce((a, b) => a + b, 0)).toBe(114_285_714);
    expect(r.redevelopmentDetail!.total.lthd).toBe(74_285_713); // 142,857,142 × 52%
    expect(r.totalTax).toBe(4_801_500); // 37,500,001 × 15% − 1,260,000 = 4,365,000 (+10%)
    const step = r.steps.find((s) => s.label === "청산금 납부분 양도차익");
    expect(step?.amount).toBe(gains(r)[2]);
    expect(step!.amount).toBeLessThan(0);
  });

  it("[A-3] 음성 짝 — 이익 분기만 있으면 종전 그대로 · 12억이면 전액 비과세", () => {
    const r = engine(1_500_000_000, 300_000_000);
    expect(gains(r)).toEqual([40_000_000, 0, 160_000_000]);
    expect(r.totalTax).toBe(51_926_600);
    expect(engine(1_200_000_000, 800_000_000).isExempt).toBe(true);
  });

  it("[A-4] 12억 경계 — 1원 넘겨도 차손이 통째로 남지 않는다", () => {
    expect(engine(1_200_000_001, 800_000_000).redevelopmentDetail!.total.gain).toBe(0);
  });

  it("[A-5] 완공 APT도 인가 후 차손 줄을 적는다(세액은 종전)", () => {
    const r = engine(1_400_000_000, 300_000_000, {
      subject: "apt",
      completionDate: new Date("2022-01-05"),
      rightsValue: 1_300_000_000,
      settlementAmount: 300_000_000,
    });
    expect(r.totalTax).toBe(5_214_000);
    expect(r.steps.find((s) => s.label === "인가후 기존주택분 양도차익")!.amount).toBe(-23_214_285);
  });
});

function rightForm(asset: Record<string, unknown>, over: Record<string, unknown> = {}) {
  const f = createInitialOneHouseJudgmentForm();
  return withPhrpAnsweredNo({
    ...f,
    transferDate: "2024-06-03",
    contractTotalPrice: "900,000,000",
    isOneHousehold: true,
    ...over,
    assets: [
      migrateAsset({
        ...f.assets[0],
        assetKind: "right_to_move_in",
        redevSubject: "right",
        redevExemptionEligibleAtApproval: "yes",
        acquisitionDate: "2012-03-10",
        redevApprovalDate: "2018-10-23",
        ...asset,
      } as never),
    ],
  } as never) as ReturnType<typeof createInitialOneHouseJudgmentForm>;
}
const calcForm = (form: ReturnType<typeof rightForm>) => {
  const f = handoff(form);
  return {
    ...f,
    assets: [
      {
        ...f.assets[0],
        addressJibun: "서울 강남구 역삼동 1",
        fixedAcquisitionPrice: "300,000,000",
        redevActualAcquisitionPrice: "300,000,000",
        redevApprovalLawBasis: "urban_renovation_art_74",
        redevRightsValue: "500,000,000",
        redevSettlementDirection: "pay",
        redevSettlementAmount: "50,000,000",
        redevOriginalAssetType: "housing",
      },
    ],
  } as typeof f;
};

describe("B — 인가일 뒤에 취득한 입주권(승계)", () => {
  it("[B-1] 선언이 켜져 있어도 비과세가 아니고 사유·확인 필요를 말한다", async () => {
    const { data } = await runJudgment(rightForm({ acquisitionDate: "2021-03-10" }));
    expect(data.judgment.isExempt).toBe(false);
    expect(data.oneRightExemption.clause).toBeNull();
    const reasons: string = data.oneRightExemption.reasons.join(" ");
    expect(reasons).toContain("인가일(2018.10.23.) 뒤인 2021.3.10.에 취득");
    expect(reasons).toContain("같은 세대원에게서 증여·상속받은");
    expect(reasons).toContain("확인 필요");
  });
  it("[B-2] 다른 사유가 따로 막으면 「확인 필요」를 붙이지 않는다", async () => {
    const { data } = await runJudgment(rightForm({ acquisitionDate: "2021-03-10", redevExemptionEligibleAtApproval: "" }));
    const reasons: string = data.oneRightExemption.reasons.join(" ");
    expect(reasons).toContain("뒤인 2021.3.10.에 취득");
    expect(reasons).not.toContain("같은 세대원에게서");
  });
  it.each([
    ["인가 전 취득", "2012-03-10", "2018-10-23"],
    ["인가일과 같은 날", "2018-10-23", "2018-10-23"],
    ["인가일 미입력", "2021-03-10", ""],
  ])("[B-3] 음성 — %s은 종전대로 비과세", async (_n, acquisitionDate, redevApprovalDate) => {
    const { data } = await runJudgment(rightForm({ acquisitionDate, redevApprovalDate }));
    expect(data.judgment.isExempt).toBe(true);
  });
});

describe("C — 인가일 > 양도일", () => {
  it("[C-1] 판정 메뉴 ⑧·⑫가 막는다", async () => {
    const r = await runJudgment(rightForm({ redevApprovalDate: "2025-01-01" }));
    expect(r.ve.join("\n")).toContain(`error:redevApprovalDate: ${REDEV_APPROVAL_AFTER_TRANSFER_MESSAGE}`);
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.json)).toContain("oneRightExemptionFacts.approvalDate");
  });
  it("[C-2] 선언을 끄면 칸이 사라지므로 막지 않는다(⑧·⑫ 같은 게이트)", async () => {
    const r = await runJudgment(rightForm({ redevApprovalDate: "2025-01-01", redevExemptionEligibleAtApproval: "" }));
    expect(r.ve.filter((v) => v.startsWith("error"))).toEqual([]);
    expect(r.status).toBe(200);
  });
  it("[C-3] 계산기 ⑧·⑫가 막는다 · 같은 날은 통과", async () => {
    const bad = await runCalc(calcForm(rightForm({ redevApprovalDate: "2025-01-01" })));
    expect(bad.issues.join("\n")).toContain("redevApprovalDate");
    expect(bad.status).toBe(400);
    expect(bad.err).toContain("redevelopment.approvalDate");
    const same = await runCalc(calcForm(rightForm({ redevApprovalDate: "2024-06-03" })));
    expect(same.issues).toEqual([]);
    expect(same.status).toBe(200);
  });
});

const right = (over: Partial<PresaleRightEntry>): PresaleRightEntry =>
  ({ id: "p", type: "redevelopment_right", acquisitionDate: "2005-06-01", region: "capital", ...over }) as PresaleRightEntry;
const houseForm = (r: PresaleRightEntry, transferDate = "2010-06-01") =>
  rightForm(
    { assetKind: "housing", redevSubject: "", redevExemptionEligibleAtApproval: "", redevApprovalDate: "", acquisitionDate: "1999-03-10", residenceInputMode: "direct", residencePeriodMonthsAsset: "60" },
    { transferDate, contractTotalPrice: "500,000,000", presaleRights: [r] },
  );

describe("D — 보유 입주권 목록 행", () => {
  it.each(["successor", "original_non_house"] as const)("[D-1] %s · 2006년 전 취득 · 인가일 빈칸 → §89② 대상이 아니다", async (memberOrigin) => {
    expect((await runJudgment(houseForm(right({ memberOrigin })))).data.judgment.isExempt).toBe(true);
  });
  it("[D-2] 음성 — 기존주택 원조합원(취득일 = 기존주택 취득일)·2006년 이후 승계는 종전대로 적용", async () => {
    expect((await runJudgment(houseForm(right({ memberOrigin: "original_house" })))).data.judgment.isExempt).toBe(false);
    expect((await runJudgment(houseForm(right({ memberOrigin: "successor", acquisitionDate: "2006-01-01" })))).data.judgment.isExempt).toBe(false);
  });
  it.each([
    ["기존주택 취득 > 인가", { memberOrigin: "original_house" }, "2022-03-10", "2019-05-01", "승계취득"],
    ["상가·토지 ≠ 인가", { memberOrigin: "original_non_house" }, "2022-03-10", "2019-05-01", "같은 날짜여야"],
    ["세대원 건물 = 상가·토지와 같은 뜻", { memberOrigin: "original_house", originalHouseBuildingOwner: "household_member" }, "2022-03-10", "2019-05-01", "같은 날짜여야"],
    ["승계 < 인가", { memberOrigin: "successor" }, "2022-03-10", "2023-05-01", "원조합원"],
  ] as const)("[D-3] 모순 경고 — %s", (_n, over, acquisitionDate, managementDisposalApprovalDate, word) => {
    const row = right({ ...over, acquisitionDate, managementDisposalApprovalDate });
    expect(rightApprovalOrderWarnings([row])[0].message).toContain(word);
    const form = houseForm(row, "2024-06-03");
    const menu = validateStep2(form).filter((e) => e.field === "presaleRights.0.acquisitionDate");
    expect(menu.map((e) => e.severity)).toEqual(["warning"]);
    expect(collectStepWarnings(1, handoff(form)).some((w) => w.message.includes(word))).toBe(true);
  });
  it("[D-4] 음성 — 맞는 날짜·인가일 빈칸·분양권·입주권 양도는 경고하지 않는다", () => {
    const ok = [
      right({ memberOrigin: "original_house", acquisitionDate: "2010-01-01", managementDisposalApprovalDate: "2019-05-01" }),
      right({ memberOrigin: "original_non_house", acquisitionDate: "2019-05-01", managementDisposalApprovalDate: "2019-05-01" }),
      right({ memberOrigin: "successor", acquisitionDate: "2022-03-10", managementDisposalApprovalDate: "2019-05-01" }),
      right({ memberOrigin: "successor", acquisitionDate: "2022-03-10" }),
      right({ type: "presale_right", acquisitionDate: "2022-03-10", managementDisposalApprovalDate: "2023-05-01" }),
    ];
    expect(rightApprovalOrderWarnings(ok)).toEqual([]);
    const bad = right({ memberOrigin: "successor", acquisitionDate: "2022-03-10", managementDisposalApprovalDate: "2023-05-01" });
    expect(validateStep2(rightForm({}, { presaleRights: [bad] })).filter((e) => e.message.includes("빠릅니다"))).toEqual([]);
  });
});
