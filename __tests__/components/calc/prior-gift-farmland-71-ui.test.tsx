/**
 * 상속세 사전증여 — 조특법 §71 감면 농지 안내 화면 (상속세액공제 리뷰 N-04, 2026-12-25)
 *
 * 조특법 §71⑥ 「…상속세 과세가액에 가산하는 증여재산가액에 포함시키지 아니한다」. 후보 제외 규칙·금액은
 * `__tests__/calc/prior-gift-lookup-farmland-71.anchor.test.ts`가 고정하고, 이 파일은 화면을 고정한다.
 *   - 상속 모드에만 상시 안내가 있다(증여 모드에는 없다).
 *   - 이력 조회 창 필터 요약에 제외 건수가 나온다(피상속인 성별을 알 때·모를 때 모두). 증여 모드에는 나오지 않고 후보도 그대로다.
 *   - 제외 목록은 20건에서 자르지만 감면 농지 금액을 적은 문구는 자르지 않는다 — 그 금액이 나오는 다른 곳이 없다.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";

const listMock = vi.fn();
vi.mock("@/lib/storage/calculation-repository", () => ({
  calculationRepository: { list: (...a: unknown[]) => listMock(...a) },
}));

import { PriorGiftHistoryModal } from "@/components/calc/gift/PriorGiftHistoryModal";
import { PriorGiftInput } from "@/components/calc/PriorGiftInput";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import type { DecedentGender } from "@/lib/calc/prior-gift-lookup";
import type { CalculationRecord } from "@/lib/storage/types";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const EOK = 100_000_000;
const NOTE = "prior-gift-farmland-exclusion-note";
const SUMMARY = "prior-gift-filter-farmland-reduced";
const EXCLUDE: string[] = [];

function rec(id: string, items: Partial<EstateItem>[], giftDate = "2021-03-01"): CalculationRecord {
  const form = { ...INITIAL_FORM, giftDate, donor: "father", donorRelation: "lineal_ascendant_adult", giftItems: items } as FormState;
  return {
    id, taxType: "gift", clientId: null, title: id, createdAt: "2026-01-01T00:00:00Z",
    inputData: JSON.parse(JSON.stringify(form)), resultData: JSON.parse(JSON.stringify(calcGiftTax(buildGiftTaxInput(form)))),
  } as unknown as CalculationRecord;
}
const farm = (v: number, debt?: number): Partial<EstateItem> => ({
  id: "farm", category: "real_estate_land", name: "농지", marketValue: v, isFarmlandGiftReduction: true, ...(debt ? { assumedDebtForGift: debt } : {}),
});
const FULL = rec("FULL", [farm(5 * EOK)]);
/** 인수 채무가 있어 나눠 불러오지 않는 일부 감면 — 순 농지가액 10억 */
const PARTIAL = rec("PARTIAL", [farm(15 * EOK, 5 * EOK)]);
/** 나눠 불러오는 일부 감면(한 회차 · 채무 없음 — 사용자 결정 2027-01-01) */
const SPLIT = rec("SPLIT", [farm(10 * EOK)]);
const CASH = rec("CASH", [{ id: "cash", category: "cash", name: "현금", marketValue: 1 * EOK }]);

beforeEach(() => {
  listMock.mockReset();
  listMock.mockResolvedValue([FULL, PARTIAL, CASH]);
});
afterEach(cleanup);

const modal = (mode: "gift" | "inheritance", gender?: DecedentGender, exclude = EXCLUDE) => (
  <PriorGiftHistoryModal
    open
    onOpenChange={() => {}}
    currentGiftDate="2025-06-01"
    currentDonor="father"
    currentClientId={null}
    excludeCalculationIds={exclude}
    onSelect={() => {}}
    mode={mode}
    decedentGender={gender}
  />
);

describe("이력 조회 창 — 감면 농지 이력 제외 건수", () => {
  it.each([["성별 모름", undefined], ["남성", "male"]] as const)("상속 모드(%s): 2건 제외 · 다른 이력은 후보 · 제외 목록에 가산할 금액", async (_l, gender) => {
    render(modal("inheritance", gender));
    expect(await screen.findByTestId("prior-gift-candidate-CASH")).toBeTruthy();
    expect(screen.queryByTestId("prior-gift-candidate-FULL")).toBeNull();
    expect(screen.queryByTestId("prior-gift-candidate-PARTIAL")).toBeNull();
    expect(screen.getByTestId(SUMMARY).textContent).toBe(
      "조특법 §71로 증여세를 감면받은 농지가 들어 있는 이력 2건은 제외 목록으로 옮겼습니다. 직접 입력할 금액은 제외된 이력에서 확인하세요.",
    );
    fireEvent.click(screen.getByText(/제외된 이력 2건/));
    // 10억 − 10억 × 감면 1억 ÷ 산출 2.25억 = 555,555,556
    expect(screen.getByText(/• PARTIAL\(증여일 2021-03-01\): .*증여재산가액 555,555,556원을 넣고/)).toBeTruthy();
  });

  it("상속 모드: 나눠 불러오는 이력은 카드에 뺀 금액·나눈 금액·확인 필요를 적고 그 값으로 행을 만든다", async () => {
    listMock.mockResolvedValue([SPLIT]);
    const onSelect = vi.fn();
    render(
      <PriorGiftHistoryModal
        open onOpenChange={() => {}} currentGiftDate="2025-06-01" currentDonor="father" currentClientId={null}
        excludeCalculationIds={EXCLUDE} onSelect={onSelect} mode="inheritance" enableCorporateOption
      />,
    );
    const card = await screen.findByTestId("prior-gift-candidate-SPLIT");
    expect(screen.queryByTestId(SUMMARY)).toBeNull();
    expect(screen.getByTestId("prior-gift-candidate-aggregation-value").textContent).toBe("555,555,556");
    expect(screen.getByTestId("prior-gift-candidate-farmland-value").textContent).toBe("이 회차 1,000,000,000원 − 감면받은 농지 444,444,444원");
    const note = screen.getByTestId("prior-gift-candidate-farmland-apportioned").textContent!;
    for (const part of ["444,444,444원", "조특법 §71 ⑥", "상증령 §46①2호", "확인 필요", "추징된 농지면"]) expect(note).toContain(part);
    expect(screen.getByTestId("prior-gift-candidate-round-tax").textContent).toContain("125,000,000원");
    expect(screen.getByTestId("prior-gift-candidate-round-tax-base").textContent).toContain("527,777,778원");
    // 영농자녀 감면 농지는 영리법인 증여일 수 없다
    expect(card.textContent).not.toContain("영리법인");
    fireEvent.click(screen.getByText(/이 회차 선택/));
    expect(onSelect.mock.calls[0][0]).toMatchObject([{ giftAmount: 555_555_556, giftTaxBase: 527_777_778, giftTaxPaid: 125_000_000 }]);
  });

  // 저장소는 최신순으로 준다 — 더 최근에 저장한 다른 제외 이력 21건(증여일 10년 초과)이 앞에 온다
  const old = rec("OLD", [{ id: "cash", category: "cash", name: "현금", marketValue: 1 * EOK }], "2010-03-01");
  const copies = (r: CalculationRecord, n: number) => Array.from({ length: n }, (_, i) => ({ ...r, id: `${r.id}${i}`, title: `${r.id}${i}` }));

  it.each([
    ["감면 농지 이력", EXCLUDE, /• PARTIAL\(증여일 2021-03-01\): .*증여재산가액 555,555,556원을 넣고/],
    ["이미 추가된 회차", ["PARTIAL"], /• PARTIAL\(증여일 2021-03-01\): 이미 사전증여 목록에 추가된 회차 — .*가산할 금액은 555,555,556원입니다/],
  ])("다른 제외 21건 뒤에 있어도 금액이 보인다 — %s", async (_l, exclude, message) => {
    listMock.mockResolvedValue([...copies(old, 21), PARTIAL, CASH]);
    render(modal("inheritance", undefined, exclude));
    fireEvent.click(await screen.findByText(/제외된 이력 22건/));
    expect(screen.getByText(message)).toBeTruthy();
    expect(screen.getAllByText(/^• OLD/)).toHaveLength(19);
    expect(screen.getByText("(외 2건)")).toBeTruthy();
  });

  it("감면 농지 이력이 20건을 넘으면 모두 적고 다른 이력을 줄인다", async () => {
    listMock.mockResolvedValue([old, ...copies(PARTIAL, 21), CASH]);
    render(modal("inheritance"));
    fireEvent.click(await screen.findByText(/제외된 이력 22건/));
    expect(screen.getAllByText(/^• PARTIAL.*555,555,556원을 넣고/)).toHaveLength(21);
    expect(screen.getByText("(외 1건)")).toBeTruthy();
  });

  it("증여 모드: 제외 목록 순서는 그대로다", async () => {
    listMock.mockResolvedValue([old, PARTIAL, CASH]);
    render(modal("gift", undefined, ["PARTIAL"]));
    fireEvent.click(await screen.findByText(/제외된 이력 2건/));
    expect(screen.getAllByText(/^• /).map((el) => el.textContent!.slice(0, 6))).toEqual(["• OLD:", "• 이미 사"]);
  });

  it("감면 농지 이력이 없으면 줄을 띄우지 않는다", async () => {
    listMock.mockResolvedValue([CASH]);
    render(modal("inheritance"));
    await screen.findByTestId("prior-gift-candidate-CASH");
    expect(screen.queryByTestId(SUMMARY)).toBeNull();
  });

  it("증여 모드: 세 이력 모두 후보로 남고 줄이 없다", async () => {
    render(modal("gift"));
    expect(await screen.findByTestId("prior-gift-candidate-FULL")).toBeTruthy();
    expect(screen.getByTestId("prior-gift-candidate-PARTIAL")).toBeTruthy();
    expect(screen.getByTestId("prior-gift-candidate-CASH")).toBeTruthy();
    expect(screen.queryByTestId(SUMMARY)).toBeNull();
  });
});

describe("사전증여 입력 화면 — 상시 안내", () => {
  it("상속 모드에 있고 증여 모드에는 없다", () => {
    render(<PriorGiftInput gifts={[]} onChange={() => {}} mode="inheritance" currentDeathDate="2025-06-01" />);
    const text = screen.getByTestId(NOTE).textContent!;
    expect(text).toContain("상속세 과세가액에 가산하지 않으므로 입력하지 마세요");
    expect(text).toContain("감면받은 농지가액을 뺀 금액을 입력하세요");
    expect(text).toContain("예전에 이력에서 불러온 행");
    cleanup();
    render(<PriorGiftInput gifts={[]} onChange={() => {}} mode="gift" currentGiftDate="2025-06-01" currentDonor="father" />);
    expect(screen.queryByTestId(NOTE)).toBeNull();
  });
});
