/**
 * 증여세 이력 불러오기 — 조특법 §30의5(창업자금)·§30의6(가업승계) 특례 이력 화면 (RO2612 별건 3 단계 2, 2026-12-10)
 *
 * 모달은 후보 1건을 사전증여 행 1~2개(특례 행·일반 행, `candidateToPriorGifts`)로 넘기고, 입력 화면은 그 배열을 한 번에 더한다.
 * 이력 값은 엔진 echo 모양을 흉내 낸 합성 결과다(역산식·결정세액은 __tests__/calc/history-special-pipeline.anchor.test.ts가
 * 운영 경로로 고정한다).
 *
 * Pre-Do(수정 전 d193a2cfc+9597785e6 실측):
 *   - 모달 onSelect는 행 1개(객체)를 넘겼다 — 특례 이력이 일반 행 1개(증여재산가액 0원·기납부 = 특례세액 + 일반 세액)로 들어갔다.
 *   - 상속 모드에서 불러온 행의 수증자를 고르면 GiftRowEditor.handleDoneeSelect가 기납부 증여세를 자동값으로 덮었다
 *     (userTouchedTax 초기값 false). 2회차 창업 특례 이력(이번 회차 4억, 실제 낸 특례세액 20,000,000) → 0.
 *     덮인 뒤 「📋 이력 기반」 배지도 지워졌다.
 *
 * 리뷰 반영(RO2612 별건 3 리뷰, 2026-12-10): 보호는 「이력 특례 행 + 배지가 남는 변경」에만 둔다(렌더 시점 판정).
 *   - 가액·관계를 고쳐 배지가 지워지면 종전대로 다시 계산한다(카드 상태가 배지보다 오래 남던 결함).
 *
 * RO2612 별건 1(2026-12-10, 사용자 결정 1-1 잠금 A안): 일반 이력 행 기납부 증여세가 「그 회차 증여세산출세액」(상증법 §28① 괄호
 * 「증여 당시의 그 증여재산에 대한 증여세산출세액」)이 되어, 일반 이력 행도 특례 행과 같이 배지가 남는 동안 수증자 선택으로
 * 덮지 않는다. 종전 「일반 이력 수증자 선택 → 자동값」은 이력 값이 결정세액(신고세액공제 차감 뒤)이라 자동값이 맞았던 것이다.
 * 수증자 선택이 관계를 상속인 기준으로 바꿔도(이력 관계와 다를 때) 잠금을 유지한다(메인 판단 — `hasUserEditedFields`).
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { useState } from "react";

const listMock = vi.fn();
vi.mock("@/lib/storage/calculation-repository", () => ({
  calculationRepository: { list: (...a: unknown[]) => listMock(...a) },
}));

import { PriorGiftHistoryModal } from "@/components/calc/gift/PriorGiftHistoryModal";
import { PriorGiftInput } from "@/components/calc/PriorGiftInput";
import { SimultaneousGiftCard } from "@/components/calc/gift/SimultaneousGiftCard";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { GiftSubFormState } from "@/components/calc/gift-tax-form-shared";
import { LEGACY_SPECIAL_HISTORY_MESSAGE } from "@/lib/calc/prior-gift-lookup";
import { AGGREGATION_EXCLUDED_HISTORY_MESSAGE } from "@/lib/calc/prior-gift-round-tax";
import { GRANDPARENT_MIX_NOTICE } from "@/lib/calc/prior-gift-round-tax";
import { LATER_PARENT_MIX_NOTICE } from "@/lib/calc/prior-gift-round-tax";
import { MIXED_PARENT_ROUNDS_HISTORY_MESSAGE } from "@/lib/calc/prior-gift-round-tax";
import { SPECIAL_PRIOR_AUTO_TAX_NOTE } from "@/lib/calc/special-treatment-era-rule";
import { hasUserEditedFields } from "@/components/calc/prior-gift/meta";
import type { CalculationRecord } from "@/lib/storage/types";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);
beforeEach(() => {
  listMock.mockReset();
});

const EOK = 100_000_000;

function rec(id: string, input: Record<string, unknown>, result: Record<string, unknown>): CalculationRecord {
  return {
    id,
    userId: "local",
    taxType: "gift",
    title: id,
    inputData: { donor: "father", donorRelation: "lineal_ascendant_adult", priorGifts: [], ...input },
    resultData: { exemptAmount: 0, ...result }, // exemptAmount: 엔진 결과 필수 필드(RO2612 남은 별건 2 — 없으면 result_missing)
    taxLawVersion: "",
    linkedCalculationId: null,
    clientId: null,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  } as unknown as CalculationRecord;
}

/** 창업자금 10억(적격) — 특례만 */
const hA = rec(
  "hA",
  { giftDate: "2018-06-01", specialTreatment: "startup" },
  {
    grossGiftValue: 0, taxBase: 0, computedTax: 0, finalTax: 50_000_000,
    specialTreatmentEligible: true, specialStreamEligibleValue: 10 * EOK, specialStreamTax: 50_000_000, ordinaryStreamTax: 0,
  },
);
/** 가업승계 주식 30억(특례) + 현금 2억(일반) */
const hB = rec(
  "hB",
  { giftDate: "2018-06-01", specialTreatment: "family_business" },
  {
    grossGiftValue: 2 * EOK, taxBase: 1.5 * EOK, computedTax: 20_000_000, finalTax: 269_000_000,
    specialTreatmentEligible: true, specialStreamEligibleValue: 30 * EOK, specialStreamTax: 250_000_000, ordinaryStreamTax: 19_000_000,
  },
);
/** 창업자금 2회차 — 그 이력 입력에 앞 회차 창업 특례 행 3억, 한도 안 합산 7억 → 이번 회차 4억 · 낸 특례세액 20,000,000 */
const hA2 = rec(
  "hA2",
  {
    giftDate: "2020-06-01",
    specialTreatment: "startup",
    priorGifts: [{ giftDate: "2018-06-01", isHeir: true, giftAmount: 3 * EOK, giftTaxPaid: 0, specialTreatmentType: "startup" }],
  },
  {
    grossGiftValue: 0, taxBase: 0, computedTax: 0, finalTax: 20_000_000,
    specialTreatmentEligible: true, specialStreamEligibleValue: 7 * EOK, specialStreamTax: 20_000_000, ordinaryStreamTax: 0,
  },
);
/** 일반 증여 3억(2020) — 실제 납부 38,800,000(신고세액공제 차감 후) */
const hG = rec(
  "hG",
  { giftDate: "2020-06-01" },
  { grossGiftValue: 3 * EOK, taxBase: 2.5 * EOK, computedTax: 40_000_000, finalTax: 38_800_000 },
);
/** 옛 형식 — 특례를 골랐는데 적격 여부·한도 안 과세가액 echo가 없다 */
const hLegacy = rec(
  "hLegacy",
  { giftDate: "2019-06-01", specialTreatment: "startup" },
  { grossGiftValue: 0, taxBase: 0, computedTax: 0, finalTax: 50_000_000, specialStreamTax: 50_000_000 },
);
/** 창업자금 5억 + 일반 2억 */
const hAMixed = rec(
  "hAMixed",
  { giftDate: "2017-06-01", specialTreatment: "startup" },
  {
    grossGiftValue: 2 * EOK, taxBase: 1.5 * EOK, computedTax: 20_000_000, finalTax: 39_400_000,
    specialTreatmentEligible: true, specialStreamEligibleValue: 5 * EOK, specialStreamTax: 0, ordinaryStreamTax: 19_400_000,
  },
);
/** 동시증여 이력 — 저장 결과는 주 건뿐 */
const hSim = rec(
  "hSim",
  { giftDate: "2021-06-01", simultaneousGiftForms: [{ donor: "mother" }] },
  { grossGiftValue: 1 * EOK, taxBase: 0.5 * EOK, computedTax: 5_000_000, finalTax: 4_850_000 },
);

function renderModal(opts: { mode: "gift" | "inheritance"; date: string; corporate?: boolean; donor?: "father" | "spouse" }) {
  const onSelect = vi.fn();
  render(
    <PriorGiftHistoryModal
      open
      onOpenChange={() => {}}
      currentGiftDate={opts.date}
      currentDonor={opts.donor ?? "father"}
      currentClientId={null}
      excludeCalculationIds={[]}
      onSelect={onSelect}
      mode={opts.mode}
      enableCorporateOption={opts.corporate}
    />,
  );
  return onSelect;
}
const card = async (title: string) => (await screen.findByTestId(`prior-gift-candidate-${title}`)) as HTMLElement;

describe("[HSU-M] 모달 — 특례 후보", () => {
  it("특례만 있는 이력 → 특례 행 1개 배열 · 배지 「창업자금 특례 n원 · 일반 m원」", async () => {
    listMock.mockResolvedValue([hA]);
    const onSelect = renderModal({ mode: "gift", date: "2022-06-01" });
    const c = await card("hA");
    expect(within(c).getByTestId("prior-gift-candidate-special-badge").textContent).toBe(
      "창업자금 특례 1,000,000,000원 · 일반 0원",
    );
    fireEvent.click(within(c).getByText("📋 이 회차 선택"));
    const rows = onSelect.mock.calls[0][0] as PriorGift[];
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      giftAmount: 10 * EOK,
      specialTreatmentType: "startup",
      priorSpecialTaxPaid: 50_000_000,
      giftTaxPaid: 0,
      sourceCalculationId: "hA",
    });
  });

  // 일반 행 기납부 = 일반 스트림 산출세액 20,000,000 — 종전 ordinaryStreamTax 19,000,000(결정세액) (상증법 §28①·§58① 괄호,
  // RO2612 별건 1, 2026-12-10). 특례 행 값은 그대로.
  it("혼합 이력 → 특례 행 + 일반 행 2개 배열(일반 행 기납부 = 일반 스트림 산출세액)", async () => {
    listMock.mockResolvedValue([hB]);
    const onSelect = renderModal({ mode: "gift", date: "2022-06-01" });
    const c = await card("hB");
    expect(within(c).getByTestId("prior-gift-candidate-special-badge").textContent).toBe(
      "가업승계 특례 3,000,000,000원 · 일반 200,000,000원",
    );
    fireEvent.click(within(c).getByText("📋 이 회차 선택"));
    const rows = onSelect.mock.calls[0][0] as PriorGift[];
    expect(rows.map((r) => [r.giftAmount, r.specialTreatmentType, r.giftTaxPaid])).toEqual([
      [30 * EOK, "family_business", 0],
      [2 * EOK, undefined, 20_000_000],
    ]);
  });

  // 기납부 = 그 회차 산출세액 40,000,000 — 종전 finalTax 38,800,000 (RO2612 별건 1, 2026-12-10)
  it("일반 이력 → 행 1개 배열(기납부 = 그 회차 산출세액) · 특례 배지·안내 없음", async () => {
    listMock.mockResolvedValue([hG]);
    const onSelect = renderModal({ mode: "gift", date: "2022-06-01" });
    const c = await card("hG");
    expect(within(c).queryByTestId("prior-gift-candidate-special")).toBeNull();
    fireEvent.click(within(c).getByText("📋 이 회차 선택"));
    expect(onSelect.mock.calls[0][0]).toEqual([
      expect.objectContaining({ giftAmount: 3 * EOK, giftTaxPaid: 40_000_000, sourceCalculationId: "hG" }),
    ]);
  });

  it("특례 후보 안내 — 사후관리 추징 한 줄, 앞 회차 특례 행이 있던 이력은 그 사실 + 모든 회차 합산", async () => {
    listMock.mockResolvedValue([hA, hA2]);
    renderModal({ mode: "gift", date: "2022-06-01" });
    const first = await card("hA");
    const second = await card("hA2");
    for (const c of [first, second]) {
      expect(c.textContent).toContain("사후관리로 추징(일반 과세)된 회차는 불러온 뒤 일반 증여로 바꾸세요");
    }
    expect(first.textContent).not.toContain("앞 회차 특례 행이");
    expect(second.textContent).toContain(
      "이 이력 입력에 앞 회차 특례 행이 1건 있었습니다 — 특례는 모든 회차를 합산합니다 — 앞 회차 특례 이력도 각각 불러오세요",
    );
    // 「이전 합산 결과」 펼침 안내도 특례 후보에서는 「가장 최근 1건만」을 권하지 않는다
    fireEvent.click(within(second).getByLabelText("이전 합산 결과 안내 펼치기"));
    expect(second.textContent).not.toContain("가장 최근 합산 회차 1건만");
    // 모든 회차를 불러와야 맞다(리뷰 probe) — 「이중 합산」 경고는 특례 후보에서 빼고, 모든 회차 안내는 카드에 한 번만
    expect(second.textContent).not.toContain("이중 합산");
    expect(second.textContent!.split("특례는 모든 회차를 합산합니다 — 앞 회차 특례 이력도 각각 불러오세요").length - 1).toBe(1);
  });

  it("특례 후보 — 앞 회차 특례 행 없이 일반 행만 있던 이력은 펼침 안내에 모든 회차 안내 1번(「이중 합산」 없음)", async () => {
    const hAo = rec(
      "hAo",
      { ...hA2.inputData, priorGifts: [{ giftDate: "2018-06-01", isHeir: true, giftAmount: 1 * EOK, giftTaxPaid: 0 }] },
      { ...(hA2.resultData as Record<string, unknown>), specialStreamEligibleValue: 4 * EOK },
    );
    listMock.mockResolvedValue([hAo]);
    renderModal({ mode: "gift", date: "2022-06-01" });
    const c = await card("hAo");
    expect(c.textContent).not.toContain("특례는 모든 회차를 합산합니다");
    fireEvent.click(within(c).getByLabelText("이전 합산 결과 안내 펼치기"));
    expect(c.textContent).not.toContain("이중 합산");
    expect(c.textContent!.split("특례는 모든 회차를 합산합니다 — 앞 회차 특례 이력도 각각 불러오세요").length - 1).toBe(1);
  });

  // RO2612 별건 2(사용자 결정 2-1, 2026-12-10) — 종전 「가장 최근 합산 회차 1건만 선택 권장」을 반전한다. 엔진은 회차마다 그 회차
  // 증여재산가액을 더하고 ⑤·⑦은 가장 최근 회차 값만 써서(gift-prior-aggregation.ts totalAmount·totalComputedTax) 앞 회차를 함께
  // 불러와도 이중 합산되지 않고, 1건만 넣으면 앞 회차 가액이 빠진다(결정세액: __tests__/calc/prior-gift-history-all-rounds.anchor.test.ts).
  const hG2 = rec("hG2", { giftDate: "2020-06-01", priorGifts: [{ giftDate: "2015-01-01", isHeir: true, giftAmount: 1 }] }, { grossGiftValue: 3 * EOK, taxBase: 2.5 * EOK, computedTax: 40_000_000, finalTax: 38_800_000 });

  it("일반 이력의 「이전 합산 결과」 안내 — 증여 모드: 앞 회차 이력도 각각 불러오라(「1건만」·「이중 합산」 없음)", async () => {
    listMock.mockResolvedValue([hG2]);
    renderModal({ mode: "gift", date: "2022-06-01" });
    const c = await card("hG2");
    fireEvent.click(within(c).getByLabelText("이전 합산 결과 안내 펼치기"));
    expect(c.textContent).toContain(
      "불러오는 증여재산가액은 이 회차 분만이고 합산과세표준·산출세액은 가장 최근 회차 값을 기준으로 씁니다 — 합산기간 안의 앞 회차 이력도 각각 불러오세요(증여재산가액은 회차별로 한 번씩만 더해집니다)",
    );
    expect(c.textContent).not.toContain("1건만");
    expect(c.textContent).not.toContain("이중 합산");
    expect(c.textContent).not.toContain("상속세는 회차별 증여재산가액을 더합니다");
  });

  it("일반 이력의 「이전 합산 결과」 안내 — 상속 모드: 피상속인이 증여한 앞 회차 이력도 각각(상속인 아닌 자는 5년)", async () => {
    listMock.mockResolvedValue([hG2]);
    renderModal({ mode: "inheritance", date: "2026-06-01" });
    const c = await card("hG2");
    fireEvent.click(within(c).getByLabelText("이전 합산 결과 안내 펼치기"));
    expect(c.textContent).toContain(
      "상속세는 회차별 증여재산가액을 더합니다 — 피상속인이 증여한 앞 회차 이력도 각각 불러오세요(상속인이 아닌 자에 대한 증여는 5년 이내만)",
    );
    expect(c.textContent).not.toContain("1건만");
    expect(c.textContent).not.toContain("불러오는 증여재산가액은 이 회차 분만이고");
  });

  it("창 경계(사용자 결정 2-2) — 앞 회차가 이번 합산기간 밖이면 증여 모드 카드에 날짜와 직접 입력 안내 · 상속 모드·기간 안이면 없음", async () => {
    const fatherRow = { giftDate: "2013-03-01", isHeir: true, donor: "father", giftAmount: 1 * EOK, giftTaxBase: 0.7 * EOK, computedTax: 7_000_000, giftTaxPaid: 7_000_000 };
    const hE2 = rec("hE2", { giftDate: "2020-01-01", priorGifts: [fatherRow] }, { grossGiftValue: 2 * EOK, taxBase: 2.5 * EOK, computedTax: 40_000_000, finalTax: 32_010_000, creditDetail: { giftTaxCredit: 7_000_000 } });
    const NOTE = "앞 회차 2013-03-01 증여는 이번 합산기간 밖이라 목록에 없습니다 — 직접 입력하세요";
    listMock.mockResolvedValue([hE2]);
    renderModal({ mode: "gift", date: "2024-06-01" });
    expect(within(await card("hE2")).getByTestId("prior-gift-candidate-dropped-sub-prior").textContent).toContain(NOTE);
    cleanup();
    renderModal({ mode: "gift", date: "2022-06-01" }); // 2013-03-01이 아직 합산기간 안
    expect(within(await card("hE2")).queryByTestId("prior-gift-candidate-dropped-sub-prior")).toBeNull();
    cleanup();
    renderModal({ mode: "inheritance", date: "2024-06-01" });
    expect(within(await card("hE2")).queryByTestId("prior-gift-candidate-dropped-sub-prior")).toBeNull();
  });

  it("상속 모드 — 특례 후보에서는 영리법인 버튼을 숨긴다(일반 후보는 그대로)", async () => {
    listMock.mockResolvedValue([hA, hG]);
    const onSelect = renderModal({ mode: "inheritance", date: "2026-06-01", corporate: true });
    expect(within(await card("hA")).queryByText("🏢 영리법인")).toBeNull();
    const g = await card("hG");
    fireEvent.click(within(g).getByText("🏢 영리법인"));
    expect(onSelect.mock.calls[0][0]).toEqual([
      // 별건 R(사용자 결정 R-1): ⑩a는 이력 산출세액(40,000,000 — 자연인 §53 공제 뒤)이 아니라 가액 3억 기준 자동값이다
      expect.objectContaining({ beneficiaryType: "corporate", corporateGiftComputedTax: 50_000_000, giftTaxPaid: 0 }),
    ]);
  });

  it("상속 모드 특례 행 — 기납부 증여세 = 특례세액, 수증자 비움", async () => {
    listMock.mockResolvedValue([hA]);
    const onSelect = renderModal({ mode: "inheritance", date: "2026-06-01" });
    fireEvent.click(within(await card("hA")).getByText("📋 이 회차 선택"));
    const rows = onSelect.mock.calls[0][0] as PriorGift[];
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ giftAmount: 10 * EOK, specialTreatmentType: "startup", giftTaxPaid: 50_000_000, doneeRelation: "lineal_descendant" });
    expect(rows[0].doneeId).toBeUndefined();
    expect(rows[0].priorSpecialTaxPaid).toBeUndefined();
  });

  it("동시증여 이력 — 「동시증여 추가 건은 옮기지 않습니다 — 직접 입력」", async () => {
    listMock.mockResolvedValue([hSim, hG]);
    renderModal({ mode: "gift", date: "2022-06-01" });
    expect((await card("hSim")).textContent).toContain("동시증여 추가 건은 옮기지 않습니다 — 직접 입력");
    expect((await card("hG")).textContent).not.toContain("동시증여 추가 건");
  });
});

describe("[HSU-W] 모달 — 제외 목록·기간 밖", () => {
  const openWarnings = async () => {
    fireEvent.click(await screen.findByText(/제외된 이력/));
  };

  it("옛 형식 특례 이력은 후보에서 빠지고 제외 목록에 사유가 보인다", async () => {
    listMock.mockResolvedValue([hLegacy]);
    renderModal({ mode: "gift", date: "2022-06-01" });
    await openWarnings();
    expect(screen.getByText(`• hLegacy: ${LEGACY_SPECIAL_HISTORY_MESSAGE}`)).toBeTruthy();
    expect(screen.queryByTestId("prior-gift-candidate-hLegacy")).toBeNull();
  });

  it("증여 모드 기간 밖 — 가업승계는 제외 목록(사유), 창업자금은 후보(특례 행만 · 「일반 증여 부분은 합산기간 밖이라 옮기지 않음」)", async () => {
    listMock.mockResolvedValue([hB, hAMixed]);
    const onSelect = renderModal({ mode: "gift", date: "2030-01-01" });
    const c = await card("hAMixed");
    expect(c.textContent).toContain("일반 증여 부분은 합산기간 밖이라 옮기지 않음");
    // 일반 행을 옮기지 않으므로 첫 금액 줄 라벨에 「옮기는」이 없다(리뷰 반영 — 같은 카드 안 문구 모순 방지)
    expect(c.textContent).toContain("증여재산가액(인수 채무·비과세 차감 후)");
    expect(c.textContent).not.toContain("옮기는 증여재산가액");
    expect(screen.queryByTestId("prior-gift-candidate-hB")).toBeNull();
    await openWarnings();
    expect(
      screen.getByText(
        "• hB: 기간 밖 가업승계 특례 (2018-06-01) — 이번 증여가 창업자금 특례면 중복 배제 판정을 위해 직접 입력하세요(조특법 §30의6⑧ 중복 배제)",
      ),
    ).toBeTruthy();
    fireEvent.click(within(c).getByText("📋 이 회차 선택"));
    expect((onSelect.mock.calls[0][0] as PriorGift[]).map((r) => [r.giftAmount, r.specialTreatmentType])).toEqual([
      [5 * EOK, "startup"],
    ]);
  });

  it("상속 모드 기간 밖 — 가업승계도 후보(특례 행만)", async () => {
    listMock.mockResolvedValue([hB]);
    const onSelect = renderModal({ mode: "inheritance", date: "2029-06-01" });
    const c = await card("hB");
    expect(c.textContent).toContain("일반 증여 부분은 합산기간 밖이라 옮기지 않음");
    expect(c.textContent).not.toContain("옮기는 증여재산가액");
    // 일반 행을 옮기지 않으므로 「기납부 증여세로 옮기는 금액」 줄도 없다(ordinaryOutsideWindow 게이트 — 리뷰 반영 뮤테이션 가드)
    expect(within(c).queryByTestId("prior-gift-candidate-round-tax")).toBeNull();
    fireEvent.click(within(c).getByText("📋 이 회차 선택"));
    expect((onSelect.mock.calls[0][0] as PriorGift[]).map((r) => [r.giftAmount, r.giftTaxPaid])).toEqual([
      [30 * EOK, 250_000_000],
    ]);
  });
});

// ─── 모달 상속 모드 — 기납부 증여세로 옮기는 금액(그 회차 산출세액) 한 줄·혼합 안내·제외 사유 (RO2612 별건 1) ───

describe("[HSU-R] 모달 — 상속 모드 「기납부 증여세로 옮기는 금액」", () => {
  const ROUND = "기납부 증여세로 옮기는 금액(그 회차 산출세액)";
  const fatherRow = { giftDate: "2016-06-01", isHeir: true, donor: "father", giftAmount: 1 * EOK, giftTaxBase: 0.5 * EOK, computedTax: 5_000_000, giftTaxPaid: 5_000_000 };
  const motherRow = { ...fatherRow, giftDate: "2018-06-01", donor: "mother" };
  const merged = { grossGiftValue: 2 * EOK, taxBase: 2.5 * EOK, computedTax: 40_000_000, finalTax: 33_950_000, creditDetail: { giftTaxCredit: 5_000_000 } };
  const roundTaxLine = (c: HTMLElement) => within(c).queryByTestId("prior-gift-candidate-round-tax");

  it("같은 증여자 2회차 — 「… 35,000,000원」(카드의 산출세액 ⑦ 40,000,000·납부세액 33,950,000과 다른 값) · 증여 모드엔 없음", async () => {
    const h = rec("hF2", { giftDate: "2020-06-01", priorGifts: [fatherRow] }, merged);
    listMock.mockResolvedValue([h]);
    renderModal({ mode: "inheritance", date: "2026-06-01" });
    const line = roundTaxLine(await card("hF2"))!;
    expect(line.textContent).toBe(`${ROUND} 35,000,000원`);
    cleanup();
    renderModal({ mode: "gift", date: "2022-06-01" });
    expect(roundTaxLine(await card("hF2"))).toBeNull();
  });

  it("혼합 특례 이력 — 일반 행 값(20,000,000)임을 밝힌다 · 특례만 있는 이력은 한 줄 없음", async () => {
    listMock.mockResolvedValue([hB, hA]);
    renderModal({ mode: "inheritance", date: "2026-06-01" });
    expect(roundTaxLine(await card("hB"))!.textContent).toBe(`일반 행 ${ROUND} 20,000,000원`);
    expect(roundTaxLine(await card("hA"))).toBeNull();
  });

  it("부·모 혼합(모 앞 회차만 합산) — 비율로 나눈 값 26,666,666원 + 그 사실 한 줄(재산세과-1658·재산세과-81)", async () => {
    listMock.mockResolvedValue([rec("hFM", { giftDate: "2021-03-01", priorGifts: [motherRow] }, merged)]);
    renderModal({ mode: "inheritance", date: "2026-06-01" });
    const line = roundTaxLine(await card("hFM"))!;
    expect(line.textContent).toContain(`${ROUND} 26,666,666원`); // 40,000,000 × 2억/3억, 원 미만 절사
    expect(line.textContent).toContain("부·모 증여를 합산한 산출세액을 이 회차 증여세 과세가액 비율로 나눈 금액입니다");
  });

  it("조부모 이력에 합산된 앞 회차 — 확인 필요 안내 · 앞 회차 없는 조부모 이력엔 없음", async () => {
    const gRow = { ...fatherRow, donor: "grandparent" };
    listMock.mockResolvedValue([
      rec("hGP2", { donor: "grandparent", giftDate: "2020-06-01", priorGifts: [gRow] }, merged),
      rec("hGP1", { donor: "grandparent", giftDate: "2016-06-01" }, { grossGiftValue: 1 * EOK, taxBase: 0.5 * EOK, computedTax: 5_000_000, finalTax: 4_500_000 }),
    ]);
    renderModal({ mode: "inheritance", date: "2026-06-01" });
    expect(roundTaxLine(await card("hGP2"))!.textContent).toContain(GRANDPARENT_MIX_NOTICE);
    expect(roundTaxLine(await card("hGP1"))!.textContent).toBe(`${ROUND} 5,000,000원`);
  });

  it("뒤 회차 합산(재산세과-1658 사실관계) — 뒤의 부 이력이 모 이력을 합산했으면 모 카드에 확인 필요 안내(값은 그대로)", async () => {
    const hM = rec("hM", { donor: "mother", giftDate: "2018-06-01" }, { grossGiftValue: 1 * EOK, taxBase: 0.5 * EOK, computedTax: 5_000_000, finalTax: 4_850_000 });
    const hF = rec("hF", { giftDate: "2021-03-01", priorGifts: [{ ...motherRow, sourceCalculationId: "hM" }] }, merged);
    listMock.mockResolvedValue([hM, hF]);
    renderModal({ mode: "inheritance", date: "2026-06-01" });
    const m = roundTaxLine(await card("hM"))!;
    expect(m.textContent).toBe(`${ROUND} 5,000,000원• ${LATER_PARENT_MIX_NOTICE}`);
    expect(roundTaxLine(await card("hF"))!.textContent).not.toContain(LATER_PARENT_MIX_NOTICE);
  });

  it("제외 사유 — 합산배제 포함 이력·같은 증여자와 다른 부모 앞 회차가 함께 합산된 이력", async () => {
    listMock.mockResolvedValue([
      rec("hX", { giftDate: "2021-03-01" }, { ...merged, creditDetail: { giftTaxCredit: 0 }, aggregationExcludedDetail: { computedTax: 7_000_000 } }),
      rec("hMix", { giftDate: "2021-03-01", priorGifts: [fatherRow, motherRow] }, merged),
    ]);
    renderModal({ mode: "inheritance", date: "2026-06-01" });
    fireEvent.click(await screen.findByText(/제외된 이력/));
    expect(screen.getByText(`• hX: ${AGGREGATION_EXCLUDED_HISTORY_MESSAGE}`)).toBeTruthy();
    expect(screen.getByText(`• hMix: ${MIXED_PARENT_ROUNDS_HISTORY_MESSAGE}`)).toBeTruthy();
    expect(screen.queryByTestId("prior-gift-candidate-hX")).toBeNull();
    expect(screen.queryByTestId("prior-gift-candidate-hMix")).toBeNull();
  });
});

// ─── 모달 증여 모드 창 경계 — 이번 증여자 인자를 필터에 넘긴다 (리뷰 반영 뮤테이션 가드, RO2612 별건 2) ───

describe("[HSU-W] 모달 — 증여 모드 창 경계 안내(droppedSubPriorDates)", () => {
  // 부 2020-01-01 2억(부 2013-03-01 1억 합산) — 현재 2024-06-01 기준 2013 회차는 이번 합산기간 밖
  const hE2 = rec(
    "hE2",
    { giftDate: "2020-01-01", priorGifts: [{ giftDate: "2013-03-01", isHeir: true, donor: "father", giftAmount: 1 * EOK, giftTaxBase: 0.5 * EOK, computedTax: 5_000_000, giftTaxPaid: 5_000_000 }] },
    { grossGiftValue: 2 * EOK, taxBase: 2.5 * EOK, computedTax: 40_000_000, finalTax: 33_950_000, creditDetail: { giftTaxCredit: 5_000_000 } },
  );
  const dropped = (c: HTMLElement) => within(c).queryByTestId("prior-gift-candidate-dropped-sub-prior");

  it("이번 증여자 부 → 「앞 회차 2013-03-01 증여는 … 직접 입력하세요」 · 이번 증여자 배우자 → 안내 없음(엔진 R-6 무관)", async () => {
    listMock.mockResolvedValue([hE2]);
    renderModal({ mode: "gift", date: "2024-06-01" });
    expect(dropped(await card("hE2"))!.textContent).toContain("앞 회차 2013-03-01 증여는 이번 합산기간 밖이라 목록에 없습니다");
    cleanup();
    renderModal({ mode: "gift", date: "2024-06-01", donor: "spouse" });
    expect(dropped(await card("hE2"))).toBeNull();
  });

  // 별건 1 단계 2(2026-12-11): §58② 가산 과세표준(법규과-2208 을설)은 탈락 행 전부로 직전 회차 공제를 역산한다 — 탈락 회차가
  // 여럿이면 전부 알린다. Pre-Do(수정 전 2f714195f): 「앞 회차 2013-03-01 증여는 …」 1건만.
  it("탈락 회차 2건(2012-01-01·2013-03-01) → 한 줄에 둘 다 날짜 순으로", async () => {
    const hE3 = rec(
      "hE3",
      {
        giftDate: "2020-01-01",
        priorGifts: [
          { giftDate: "2013-03-01", isHeir: true, donor: "father", giftAmount: 1 * EOK, giftTaxBase: 1.7 * EOK, computedTax: 23_000_000, giftTaxPaid: 23_000_000 },
          { giftDate: "2012-01-01", isHeir: true, donor: "father", giftAmount: 1 * EOK, giftTaxBase: 0.7 * EOK, computedTax: 4_000_000, giftTaxPaid: 4_000_000 },
        ],
      },
      { grossGiftValue: 2 * EOK, taxBase: 3.5 * EOK, computedTax: 60_000_000, finalTax: 37_000_000, creditDetail: { giftTaxCredit: 23_000_000 } },
    );
    listMock.mockResolvedValue([hE3]);
    renderModal({ mode: "gift", date: "2024-06-01" });
    expect(dropped(await card("hE3"))!.textContent).toBe(
      "• 앞 회차 2012-01-01 · 2013-03-01 증여는 이번 합산기간 밖이라 목록에 없습니다 — 직접 입력하세요",
    );
  });
});

// ─── PriorGiftInput — 행 배열을 한 번에 더하고, 편집 대화상자는 첫 특례 행 ───

const HEIR: Heir = { id: "h1", relation: "child", name: "자녀", birthDate: "1990-01-01" } as unknown as Heir;
const HEIR_CORP: Heir = { id: "c1", relation: "corporate", name: "영리법인", isForProfit: true } as unknown as Heir;

const HEIR_OTHER: Heir = { id: "o1", relation: "other", name: "기타 상속인" } as unknown as Heir;
const HEIR_LEGATEE: Heir = { id: "l1", relation: "legatee", name: "수유자" } as unknown as Heir;

function InheritanceHarness({
  initial = [],
  onChange,
  heirs = [HEIR, HEIR_CORP],
}: {
  initial?: PriorGift[];
  onChange: (g: PriorGift[]) => void;
  heirs?: Heir[];
}) {
  const [gifts, setGifts] = useState<PriorGift[]>(initial);
  return (
    <PriorGiftInput
      gifts={gifts}
      onChange={(g) => {
        onChange(g);
        setGifts(g);
      }}
      mode="inheritance"
      heirs={heirs}
      allowCorporateImport
      currentDeathDate="2026-06-01"
    />
  );
}

async function loadFromHistory(id: string) {
  fireEvent.click(screen.getByText("📋 이력에서 조회"));
  fireEvent.click(within(await card(id)).getByText("📋 이 회차 선택"));
}
const lastRows = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls.at(-1)![0] as PriorGift[];

describe("[HSU-I] PriorGiftInput 상속 모드 — 불러오기·수증자 선택", () => {
  it("혼합 이력 → 두 행을 한 번에 더하고(onChange 1회) 편집 대화상자는 특례 행(증여 2)으로 연다", async () => {
    listMock.mockResolvedValue([hB]);
    const onChange = vi.fn();
    const existing: PriorGift = { giftDate: "2015-01-01", isHeir: true, giftAmount: 1 * EOK, giftTaxPaid: 5_000_000, doneeId: "h1" };
    render(<InheritanceHarness initial={[existing]} onChange={onChange} />);
    await loadFromHistory("hB");
    expect(onChange).toHaveBeenCalledTimes(1);
    const rows = lastRows(onChange);
    expect(rows.map((r) => [r.giftAmount, r.specialTreatmentType, r.giftTaxPaid])).toEqual([
      [1 * EOK, undefined, 5_000_000],
      [30 * EOK, "family_business", 250_000_000],
      [2 * EOK, undefined, 20_000_000], // 일반 스트림 산출세액 — 종전 19,000,000 (RO2612 별건 1)
    ]);
    const dialog = await screen.findByTestId("prior-gift-edit-dialog");
    expect(screen.getByText("증여 2")).toBeTruthy();
    // 상속 모드 특례 행 — 수증자 선택 요구 안내가 바로 보인다
    expect(within(dialog).getByTestId("prior-gift-special-donee-required")).toBeTruthy();
  });

  it("2회차 창업 특례 이력 — 수증자를 고른 뒤에도 기납부 증여세(이력 특례세액 20,000,000)와 「📋 이력 기반」 배지 유지 (수정 전 0으로 덮임)", async () => {
    listMock.mockResolvedValue([hA2]);
    const onChange = vi.fn();
    render(<InheritanceHarness onChange={onChange} />);
    await loadFromHistory("hA2");
    expect(lastRows(onChange)[0]).toMatchObject({ giftAmount: 4 * EOK, giftTaxPaid: 20_000_000, sourceCalculationId: "hA2" });
    const dialog = await screen.findByTestId("prior-gift-edit-dialog");
    fireEvent.change(within(dialog).getByTestId("gift-donee-select"), { target: { value: "h1" } });
    expect(lastRows(onChange)[0]).toMatchObject({
      doneeId: "h1",
      giftTaxPaid: 20_000_000,
      specialTreatmentType: "startup",
      sourceCalculationId: "hA2",
    });
    // 이력 실제 납부액이지 자동값이 아니다 — 자동계산 안내를 붙이지 않는다
    expect(dialog.textContent).not.toContain(SPECIAL_PRIOR_AUTO_TAX_NOTE);
    // 요약 표의 「📋 이력 기반」 배지(sourceCalculationId)도 남는다
    expect(within(document.querySelector("tbody")!).getByText("📋 이력 기반")).toBeTruthy();
  });

  it("2회차 창업 특례 이력 — 수증자를 고른 뒤 가액을 고치면 배지가 지워지고 기납부 증여세를 다시 계산한다", async () => {
    listMock.mockResolvedValue([hA2]);
    const onChange = vi.fn();
    render(<InheritanceHarness onChange={onChange} />);
    await loadFromHistory("hA2");
    const dialog = await screen.findByTestId("prior-gift-edit-dialog");
    fireEvent.change(within(dialog).getByTestId("gift-donee-select"), { target: { value: "h1" } });
    expect(lastRows(onChange)[0]).toMatchObject({ giftTaxPaid: 20_000_000, sourceCalculationId: "hA2" });
    fireEvent.change(within(dialog).getByLabelText(/증여재산가액/), { target: { value: "600,000,000" } });
    // 단독 창업자금 특례 6억(2020) — (6억 − 5억) × 10% = 10,000,000 (조특법 §30의5①)
    const row = lastRows(onChange)[0];
    expect(row).toMatchObject({ giftAmount: 6 * EOK, giftTaxPaid: 10_000_000 });
    expect(row.sourceCalculationId).toBeUndefined();
  });

  it("이력 특례 행이라도 영리법인 수증자를 고르면 자동 patch(기납부 0)를 적용한다 — 관계가 안 바뀌어 배지가 남는 경우도", async () => {
    // 증여자 관계가 없는 이력 → doneeRelation 없음 → 영리법인(관계 없음)을 골라도 hasUserEditedFields가 false
    const hA2NoRel = rec("hA2n", { ...hA2.inputData, donorRelation: undefined }, hA2.resultData as Record<string, unknown>);
    listMock.mockResolvedValue([hA2NoRel]);
    const onChange = vi.fn();
    render(<InheritanceHarness onChange={onChange} />);
    await loadFromHistory("hA2n");
    expect(lastRows(onChange)[0].doneeRelation).toBeUndefined();
    const dialog = await screen.findByTestId("prior-gift-edit-dialog");
    fireEvent.change(within(dialog).getByTestId("gift-donee-select"), { target: { value: "c1" } });
    expect(lastRows(onChange)[0]).toMatchObject({ beneficiaryType: "corporate", giftTaxPaid: 0 });
  });

  // RO2612 별건 1 사용자 결정 1-1(잠금 A안)로 반전 — 종전 「수증자를 고르면 자동값(20,000,000)으로 바뀌고 배지가 지워진다」.
  // 이력 값 35,000,000은 그 회차 증여세산출세액(합산 ⑦ 40,000,000 − 그 회차 §58 공제 5,000,000, 상증법 §28① 괄호)이고,
  // 자동값 20,000,000은 앞 회차(2016 부 1억)가 목록에 없어 단건으로 셈한 값이다 — 이력 값을 지킨다.
  // 2020 부 2억 — 그 이력 입력에 2016 부 1억(⑤ 5천만·⑦ 5,000,000)이 합산됨 · §58 공제 5,000,000 → 그 회차 산출세액 35,000,000
  const hG2rInput = {
    giftDate: "2020-06-01",
    priorGifts: [{ giftDate: "2016-06-01", isHeir: true, donor: "father", giftAmount: 1 * EOK, giftTaxBase: 0.5 * EOK, computedTax: 5_000_000, giftTaxPaid: 5_000_000 }],
  };
  const hG2rResult = { grossGiftValue: 2 * EOK, taxBase: 2.5 * EOK, computedTax: 40_000_000, finalTax: 33_950_000, creditDetail: { giftTaxCredit: 5_000_000 } };
  const hG2r = rec("hG2r", hG2rInput, hG2rResult);

  it("일반 이력(2회차) — 수증자를 골라도(관계 같음) 기납부 증여세 35,000,000·「📋 이력 기반」 배지 유지, 자동계산 안내 없음", async () => {
    listMock.mockResolvedValue([hG2r]);
    const onChange = vi.fn();
    render(<InheritanceHarness onChange={onChange} />);
    await loadFromHistory("hG2r");
    expect(lastRows(onChange)[0]).toMatchObject({ giftTaxPaid: 35_000_000, doneeRelation: "lineal_descendant", sourceCalculationId: "hG2r" });
    const dialog = await screen.findByTestId("prior-gift-edit-dialog");
    fireEvent.change(within(dialog).getByTestId("gift-donee-select"), { target: { value: "h1" } });
    expect(lastRows(onChange)[0]).toMatchObject({
      doneeId: "h1",
      doneeRelation: "lineal_descendant",
      giftTaxPaid: 35_000_000,
      sourceCalculationId: "hG2r",
    });
    expect(dialog.textContent).not.toContain("🧮 자동계산");
    expect(within(document.querySelector("tbody")!).getByText("📋 이력 기반")).toBeTruthy();
  });

  it.each([
    // 비친족 이력(관계 none) → 「기타」 상속인(도출 other_relative) / 수유자(도출 관계 없음)
    ["기타 상속인", "o1", "other_relative"],
    ["수유자", "l1", undefined],
  ] as const)(
    "일반 이력(2회차, 비친족) — 수증자 「%s」 선택으로 관계가 바뀌어도 기납부 증여세 35,000,000·배지 유지",
    async (_label, heirId, derived) => {
      listMock.mockResolvedValue([rec("hN", { ...hG2rInput, donorRelation: "none" }, hG2rResult)]);
      const onChange = vi.fn();
      render(<InheritanceHarness onChange={onChange} heirs={[HEIR, HEIR_OTHER, HEIR_LEGATEE]} />);
      await loadFromHistory("hN");
      expect(lastRows(onChange)[0]).toMatchObject({ giftTaxPaid: 35_000_000, doneeRelation: "none", sourceCalculationId: "hN" });
      const dialog = await screen.findByTestId("prior-gift-edit-dialog");
      fireEvent.change(within(dialog).getByTestId("gift-donee-select"), { target: { value: heirId } });
      const row = lastRows(onChange)[0];
      expect(row.doneeRelation).toBe(derived);
      // 수정 전: 관계 변경을 수정으로 봐 자동값(비친족·기타친족 2억 단건)으로 바뀌고 배지가 지워졌다
      expect(row).toMatchObject({ doneeId: heirId, giftTaxPaid: 35_000_000, sourceCalculationId: "hN" });
    },
  );

  it("일반 이력(2회차) — 수증자를 고른 뒤 가액을 고치면 배지가 지워지고 다시 계산한다(3억 단건 → 40,000,000)", async () => {
    listMock.mockResolvedValue([hG2r]);
    const onChange = vi.fn();
    render(<InheritanceHarness onChange={onChange} />);
    await loadFromHistory("hG2r");
    const dialog = await screen.findByTestId("prior-gift-edit-dialog");
    fireEvent.change(within(dialog).getByTestId("gift-donee-select"), { target: { value: "h1" } });
    fireEvent.change(within(dialog).getByLabelText(/증여재산가액/), { target: { value: "300,000,000" } });
    const row = lastRows(onChange)[0];
    expect(row).toMatchObject({ giftAmount: 3 * EOK, giftTaxPaid: 40_000_000 });
    expect(row.sourceCalculationId).toBeUndefined();
  });

  it("일반 이력(2회차) — 수증자 없이 관계를 직접 고치면 배지가 지워지고 다시 계산한다(기타친족 2억 → 28,000,000)", async () => {
    listMock.mockResolvedValue([hG2r]);
    const onChange = vi.fn();
    render(<InheritanceHarness onChange={onChange} />);
    await loadFromHistory("hG2r");
    const dialog = await screen.findByTestId("prior-gift-edit-dialog");
    fireEvent.change(within(dialog).getByDisplayValue("직계비속"), { target: { value: "other_relative" } });
    const row = lastRows(onChange)[0];
    expect(row).toMatchObject({ doneeRelation: "other_relative", giftTaxPaid: 28_000_000 });
    expect(row.sourceCalculationId).toBeUndefined();
  });

  it("일반 이력(2회차) — 영리법인 수증자를 고르면 종전대로 자동 patch(기납부 0·⑩a 자동)", async () => {
    listMock.mockResolvedValue([hG2r]);
    const onChange = vi.fn();
    render(<InheritanceHarness onChange={onChange} />);
    await loadFromHistory("hG2r");
    const dialog = await screen.findByTestId("prior-gift-edit-dialog");
    fireEvent.change(within(dialog).getByTestId("gift-donee-select"), { target: { value: "c1" } });
    const row = lastRows(onChange)[0];
    expect(row).toMatchObject({ beneficiaryType: "corporate", giftTaxPaid: 0, corporateGiftComputedTax: 30_000_000 });
    expect(row.sourceCalculationId).toBeUndefined();
  });

  it("일반 이력 — 수증자를 고른 뒤 가액을 고치면 자동값을 다시 계산한다(2억 → 20,000,000)", async () => {
    listMock.mockResolvedValue([hG]);
    const onChange = vi.fn();
    render(<InheritanceHarness onChange={onChange} />);
    await loadFromHistory("hG");
    const dialog = await screen.findByTestId("prior-gift-edit-dialog");
    fireEvent.change(within(dialog).getByTestId("gift-donee-select"), { target: { value: "h1" } });
    fireEvent.change(within(dialog).getByLabelText(/증여재산가액/), { target: { value: "200,000,000" } });
    expect(lastRows(onChange)[0]).toMatchObject({ giftAmount: 2 * EOK, giftTaxPaid: 20_000_000 });
  });

  it("일반 이력 — 영리법인 수증자를 고르면 기납부 0·⑩a 산출세액 상당액 자동(50,000,000) — ⑧ 「기납부 증여세는 0원」 막힘 없음", async () => {
    listMock.mockResolvedValue([hG]);
    const onChange = vi.fn();
    render(<InheritanceHarness onChange={onChange} />);
    await loadFromHistory("hG");
    const dialog = await screen.findByTestId("prior-gift-edit-dialog");
    fireEvent.change(within(dialog).getByTestId("gift-donee-select"), { target: { value: "c1" } });
    expect(lastRows(onChange)[0]).toMatchObject({ beneficiaryType: "corporate", giftTaxPaid: 0, corporateGiftComputedTax: 50_000_000 });
  });

  it("영리법인으로 불러온 이력 행 — 가액을 고치면 ⑩a 칸·저장값이 ④ fallback과 같은 자동값", async () => {
    const hCorp = rec("hCorp", { giftDate: "2020-06-01" }, { grossGiftValue: 0.3 * EOK, taxBase: 0, computedTax: 0, finalTax: 0 });
    listMock.mockResolvedValue([hCorp]);
    const onChange = vi.fn();
    render(<InheritanceHarness onChange={onChange} />);
    fireEvent.click(screen.getByText("📋 이력에서 조회"));
    fireEvent.click(within(await card("hCorp")).getByText("🏢 영리법인"));
    const dialog = await screen.findByTestId("prior-gift-edit-dialog");
    fireEvent.change(within(dialog).getByLabelText(/증여재산가액/), { target: { value: "300,000,000" } });
    expect(lastRows(onChange)[0]).toMatchObject({ giftAmount: 3 * EOK, corporateGiftComputedTax: 50_000_000 });
    expect((within(dialog).getByLabelText(/⑩a 상속인외 증여세 산출세액/) as HTMLInputElement).value).toBe("50,000,000");
  });

  it("대조군 — 직접 입력 행은 수증자를 고르면 종전대로 자동값으로 채운다", async () => {
    const onChange = vi.fn();
    const manual: PriorGift = { giftDate: "2020-06-01", isHeir: true, giftAmount: 3 * EOK, giftTaxPaid: 0 };
    render(<InheritanceHarness initial={[manual]} onChange={onChange} />);
    fireEvent.click(document.querySelector("tbody tr")!);
    const dialog = await screen.findByTestId("prior-gift-edit-dialog");
    fireEvent.change(within(dialog).getByTestId("gift-donee-select"), { target: { value: "h1" } });
    expect(lastRows(onChange)[0]).toMatchObject({ doneeId: "h1", giftTaxPaid: 40_000_000 });
  });
});

describe("[HSU-S] 동시증여 추가 건 카드 — 같은 PriorGiftInput 경로", () => {
  it("추가 건 카드에서 혼합 특례 이력을 불러오면 그 건의 priorGifts에 두 행이 한 번에 들어간다", async () => {
    listMock.mockResolvedValue([hB]);
    const onChange = vi.fn();
    const sub = { ...INITIAL_FORM, donor: "father", priorGifts: [] } as unknown as GiftSubFormState;
    render(
      <SimultaneousGiftCard
        index={0}
        sub={sub}
        mainDonor="mother"
        earlierSubs={[]}
        mainGiftDate="2022-06-01"
        donee={INITIAL_FORM}
        onDoneeChange={() => {}}
        specialExclusionPriors={[]}
        onChange={onChange}
        onDelete={() => {}}
      />,
    );
    fireEvent.click(screen.getByText(/③ 비과세·사전증여/));
    await loadFromHistory("hB");
    const patch = onChange.mock.calls.find((c) => "priorGifts" in c[0])![0] as { priorGifts: PriorGift[] };
    expect(patch.priorGifts.map((r) => [r.giftAmount, r.specialTreatmentType, r.priorSpecialTaxPaid, r.giftTaxPaid])).toEqual([
      [30 * EOK, "family_business", 250_000_000, 0],
      [2 * EOK, undefined, undefined, 20_000_000], // 일반 스트림 산출세액 — 종전 19,000,000 (RO2612 별건 1)
    ]);
  });
});

describe("[HSU-E] hasUserEditedFields — 특례 키(「📋 이력 기반」 배지 제거 조건)", () => {
  const base: PriorGift = { giftDate: "2020-06-01", isHeir: true, giftAmount: 4 * EOK, giftTaxPaid: 0, specialTreatmentType: "startup", priorSpecialTaxPaid: 20_000_000, sourceCalculationId: "hA2" };
  it("특례 구분을 바꾸면 수정으로 본다", () => {
    expect(hasUserEditedFields(base, { ...base, specialTreatmentType: undefined })).toBe(true);
    expect(hasUserEditedFields(base, { ...base, specialTreatmentType: "family_business" })).toBe(true);
  });
  it("기납부 특례세액을 바꾸면 수정으로 본다", () => {
    expect(hasUserEditedFields(base, { ...base, priorSpecialTaxPaid: 10_000_000 })).toBe(true);
  });
  it("수증자(doneeId)만 고르면 수정이 아니다", () => {
    expect(hasUserEditedFields(base, { ...base, doneeId: "h1" })).toBe(false);
  });
  // RO2612 별건 1 메인 판단 — 수증자 선택이 함께 바꾼 관계(상속인 관계 도출값)는 수정이 아니다. 관계만 직접 바꾸면 수정이다.
  it("수증자 선택과 함께 바뀐 관계는 수정이 아니다 · 수증자 그대로 관계만 바꾸면 수정이다", () => {
    const g: PriorGift = { ...base, specialTreatmentType: undefined, doneeRelation: "none" };
    expect(hasUserEditedFields(g, { ...g, doneeId: "o1", doneeRelation: "other_relative" })).toBe(false);
    expect(hasUserEditedFields(g, { ...g, doneeRelation: "other_relative" })).toBe(true);
    expect(hasUserEditedFields(g, { ...g, doneeId: "o1", doneeRelation: "other_relative", giftAmount: 1 })).toBe(true);
  });
});
