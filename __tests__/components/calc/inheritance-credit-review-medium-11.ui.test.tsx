/**
 * 상속세 세액공제 리뷰 — 화면 안내 (보고서 docs/review/inheritance-tax-credit-2026-12/report.md)
 *
 *   N-23  옛 이력의 「경과 연수」·재상속분 재산가액 한 칸이 보이지 않은 채 쓰이지 않는다
 *   N-24  전의 상속재산가액에 가산한 증여재산을 넣으라고 안내한다 (상증법 §30① 괄호)
 *   N-26  팔고 일부만 남은 재산은 비율만큼만 (재산세과-902)
 *   N-34 · N-35  기납부 증여세 칸 — 산출세액 · 다른 부모와 합산 신고한 회차 (상증법 §28① 괄호 · 재산세과-1658)
 *   N-30 · N-37 · N-38 · N-39  이력 후보 카드
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";

const listMock = vi.fn();
vi.mock("@/lib/storage/calculation-repository", () => ({ calculationRepository: { list: (...a: unknown[]) => listMock(...a) } }));

import { ShortTermReinheritSection } from "@/components/calc/inheritance/ShortTermReinheritSection";
import { INITIAL_FORM, applyRestoredInheritanceForm, type FormState } from "@/components/calc/inheritance/shared";
import { PriorGiftHistoryModal } from "@/components/calc/gift/PriorGiftHistoryModal";
import { GiftRowInheritanceTaxField } from "@/components/calc/prior-gift/GiftRowInheritanceTaxField";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

beforeEach(() => listMock.mockReset());
afterEach(cleanup);

const EOK = 100_000_000;

describe("단기재상속 입력", () => {
  /** 2026-06-04 전 저장 이력 — 날짜·재산 목록 칸이 없었다 */
  const old: Partial<FormState> = {
    deathDate: "2025-03-10",
    shortTermReinheritYears: "2",
    shortTermReinheritTaxPaid: "100,000,000",
    shortTermReinheritPriorEstateValue: "2,000,000,000",
    shortTermReinheritAssetValue: "1,500,000,000",
    shortTermReinheritAssets: undefined,
  };

  it("N-23 복원하면 재상속분 재산가액 한 칸이 재산 목록으로 옮겨진다", () => {
    const form = applyRestoredInheritanceForm(INITIAL_FORM, old);
    expect(form.shortTermReinheritAssets).toEqual([{ name: "", value: "1,500,000,000" }]);
    expect(form.shortTermReinheritAssetValue).toBe("");
  });

  it("N-23 재산 목록에 가액이 있으면 목록을 그대로 두고 쓰이지 않던 옛 값만 지운다", () => {
    const rows = [{ name: "토지", value: "300,000,000" }];
    const form = applyRestoredInheritanceForm(INITIAL_FORM, { ...old, shortTermReinheritAssets: rows });
    expect([form.shortTermReinheritAssets, form.shortTermReinheritAssetValue]).toEqual([rows, ""]);
  });

  it("N-23 날짜가 없어도 남은 값과 「경과 연수」를 보여 준다 · 새 폼은 날짜 칸만", () => {
    render(<ShortTermReinheritSection form={applyRestoredInheritanceForm(INITIAL_FORM, old)} set={() => {}} />);
    expect(screen.getByTestId("reinherit-legacy-years").textContent).toContain("「경과 연수 2년」이 남아 있습니다");
    expect(screen.getByDisplayValue("100,000,000")).toBeTruthy();
    expect(screen.getByDisplayValue("1,500,000,000")).toBeTruthy();
    cleanup();
    render(<ShortTermReinheritSection form={{ ...INITIAL_FORM, deathDate: "2025-03-10" }} set={() => {}} />);
    expect(screen.queryByTestId("reinherit-legacy-years")).toBeNull();
    expect(screen.queryByText("전의 상속재산가액")).toBeNull();
  });

  it("N-24 · N-26 안내 — 2019.12.31. 이전 개시분만 괄호가 없던 시기 설명을 덧붙인다", () => {
    const at = (deathDate: string) => ({ ...INITIAL_FORM, deathDate, shortTermReinheritPriorDeathDate: "2017-01-01" });
    render(<ShortTermReinheritSection form={at("2025-03-10")} set={() => {}} />);
    const note = screen.getByTestId("reinherit-prior-estate-gift-note").textContent!;
    expect(note).toContain("상속인·수유자가 받은 금액을 더해서 넣으세요(§30① 괄호)");
    expect(note).not.toContain("서일46014-10556");
    expect(screen.getByTestId("reinherit-partial-sale-note").textContent).toContain("재산세과-902");
    cleanup();
    render(<ShortTermReinheritSection form={at("2019-12-31")} set={() => {}} />);
    expect(screen.getByTestId("reinherit-prior-estate-gift-note").textContent).toContain("서일46014-10556");
  });
});

describe("N-34 · N-35 기납부 증여세 칸", () => {
  const field = (g: Partial<PriorGift>) =>
    render(
      <GiftRowInheritanceTaxField
        gift={{ giftDate: "2020-01-01", isHeir: true, giftAmount: 5 * EOK, giftTaxPaid: 80_000_000, ...g } as PriorGift}
        userTouchedTax={false} historyTaxLocked={false} displayGiftTaxPaid={80_000_000} specialDirectTaxReason={null} corporateFallbackTax={0} onChange={() => {}}
      />,
    );
  it("낸 세액이 아니라 산출세액 · 다른 부모와 합산 신고한 회차 안내", () => {
    field({});
    const t = screen.getByTestId("prior-gift-tax-manual-note").textContent!;
    expect(t).toContain("신고세액공제를 빼기 전, 세대생략 할증을 더하기 전");
    expect(t).toContain("재산세과-1658");
  });
  it("특례 행은 다른 부모 안분 안내를 빼고, 영리법인 행은 안내 전체가 없다", () => {
    field({ specialTreatmentType: "startup" });
    expect(screen.getByTestId("prior-gift-tax-manual-note").textContent).not.toContain("재산세과-1658");
    cleanup();
    field({ beneficiaryType: "corporate", corporateGiftComputedTax: 1 });
    expect(screen.queryByTestId("prior-gift-tax-manual-note")).toBeNull();
  });
});

describe("이력 후보 카드", () => {
  const rec = (id: string, input: object, result: object) => ({
    id, userId: null, taxType: "gift", title: id, clientId: null, createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z",
    inputData: { donor: "father", donorRelation: "lineal_ascendant_adult", priorGifts: [], ...input }, resultData: { exemptAmount: 0, ...result },
  });
  const special = rec(
    "SP",
    { giftDate: "2020-06-01", specialTreatment: "startup", priorGifts: [{ giftDate: "2018-06-01", isHeir: true, donor: "mother", giftAmount: 3 * EOK, giftTaxPaid: 0, specialTreatmentType: "startup" }] },
    { grossGiftValue: 0, taxBase: 0, computedTax: 0, finalTax: 40_000_000, specialTreatmentEligible: true, specialStreamEligibleValue: 9 * EOK, specialStreamTax: 40_000_000, ordinaryStreamTax: 0 },
  );
  const donorPaid = rec(
    "DP", { giftDate: "2020-06-01" },
    { grossGiftValue: 3 * EOK, taxBase: 298_138_958, computedTax: 49_627_791, finalTax: 48_138_958, donorPaidTaxGrossUp: { applied: true, donorPaidTax: 48_138_958 } },
  );
  const open = async (mode: "gift" | "inheritance", r: object, id: string) => {
    listMock.mockResolvedValue([r]);
    render(<PriorGiftHistoryModal open onOpenChange={() => {}} currentGiftDate="2025-06-01" currentDonor="father" currentClientId={null} excludeCalculationIds={[]} onSelect={() => {}} mode={mode} />);
    return within((await screen.findByTestId(`prior-gift-candidate-${id}`)) as HTMLElement);
  };

  it("N-39 상속 모드는 피상속인이 증여한 특례 회차만 불러오라고 한다 · 증여 모드 문구는 그대로", async () => {
    const inh = await open("inheritance", special, "SP");
    const t = inh.getByTestId("prior-gift-candidate-special").textContent!;
    expect(t).toContain("피상속인이 증여한 앞 회차 특례 이력만 각각 불러오세요(다른 부모가 증여한 회차는 넣지 않습니다)");
    expect(t).not.toContain("특례는 모든 회차를 합산합니다");
    cleanup();
    expect((await open("gift", special, "SP")).getByTestId("prior-gift-candidate-special").textContent).toContain("특례는 모든 회차를 합산합니다");
  });

  it("N-38 옮기는 특례 과세표준을 보여 준다 (9억 − 5억 − 앞 회차 0 = 4억)", async () => {
    const c = await open("inheritance", special, "SP");
    expect(c.getByTestId("prior-gift-candidate-special-round-tax-base").textContent).toContain("400,000,000원");
  });

  it("N-30 · N-37 대납 세액은 두 모드에서 더하고, 다른 부모 재산 안내는 상속 모드에서만", async () => {
    const c = await open("inheritance", donorPaid, "DP");
    expect(c.getByTestId("prior-gift-candidate-aggregation-value").textContent).toBe("348,138,958");
    expect(c.getByTestId("prior-gift-candidate-donor-paid-tax").textContent).toContain("증여자가 대신 낸 증여세 48,138,958원 포함");
    expect(c.getByTestId("prior-gift-candidate-mixed-donor").textContent).toContain("다른 부모가 준 재산이 함께 들어 있으면 선택하지 말고");
    cleanup();
    const g = await open("gift", donorPaid, "DP");
    expect(g.getByTestId("prior-gift-candidate-aggregation-value").textContent).toBe("348,138,958");
    const note = g.getByTestId("prior-gift-candidate-donor-paid-tax").textContent;
    expect(note).toContain("합산합니다(상증법 §36①·§47②). 이번 증여일까지 대신 내지 않은 세금이면 불러오지 말고");
    expect(note).not.toContain("상속재산");
    expect(g.queryByTestId("prior-gift-candidate-mixed-donor")).toBeNull();
  });
});
