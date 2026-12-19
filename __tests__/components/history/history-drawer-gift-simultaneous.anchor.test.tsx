/**
 * 이력 드로어 — 동시증여 추가 건이 저장된 증여 이력(사용자 결정 A, 2026-12-19)
 *
 * 헤드라인 금액 = 건 0(결과 화면 맨 위 카드) · 라벨 「주 건(건 0) 납부세액」.
 * 요약 행 「동시증여 추가 건」·「수증자 총 납부세액 합계」 = 결과 화면 합계 카드(giftCasePayable 합)와 같은 값.
 * 추가 건이 없는 이력(단건·이 키가 생기기 전 이력)에는 두 행이 없고 라벨은 「납부세액」.
 *
 * 사례: __tests__/calc/gift-simultaneous-history-resume.anchor.test.ts와 같다(부 2억 + 조부 3억, 2025-06-01).
 */
import "fake-indexeddb/auto";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import type { CalculationRecord } from "@/lib/storage/types";
import { HistoryDetailDrawer } from "@/components/history/HistoryDetailDrawer";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import type { GiftSubFormState } from "@/components/calc/gift-tax-form-shared";
import { buildSimultaneousGiftInputs } from "@/lib/calc/gift-api";
import { withGiftSimultaneousResults } from "@/lib/calc/gift-simultaneous-total";
import { calcSimultaneousGifts } from "@/lib/tax-engine/gift-simultaneous";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const EOK = 100_000_000;
const cash = (id: string, v: number): EstateItem => ({ id, category: "cash", name: id, marketValue: v }) as EstateItem;
const { simultaneousGiftForms: _omit, donor: _donor, ...subBase } = INITIAL_FORM;
const sub: GiftSubFormState = { ...subBase, donor: "grandparent", isGenerationSkip: true, giftDate: "2025-06-01", giftItems: [cash("g", 3 * EOK)] };
const form: FormState = { ...INITIAL_FORM, giftDate: "2025-06-01", donor: "father", giftItems: [cash("f", 2 * EOK)], simultaneousGiftForms: [sub] };

const [main, ...extra] = calcSimultaneousGifts(buildSimultaneousGiftInputs(form));

const record = (resultData: Record<string, unknown>): CalculationRecord => ({
  id: "r1",
  userId: "local-user" as never,
  taxType: "gift",
  title: "시험",
  inputData: JSON.parse(JSON.stringify(form)),
  resultData: JSON.parse(JSON.stringify(resultData)),
  taxLawVersion: "2025-06-01",
  linkedCalculationId: null,
  clientId: null,
  createdAt: "2026-12-19T00:00:00.000Z",
  updatedAt: "2026-12-19T00:00:00.000Z",
});

function renderDrawer(rec: CalculationRecord) {
  render(<HistoryDetailDrawer record={rec} taxTypeLabel="증여세" onClose={() => {}} onDelete={async () => {}} onTitleUpdate={async () => {}} />);
  const value = screen.getByTestId("drawer-headline-value");
  /** 요약 행 라벨 → 값 */
  const row = (label: string) => screen.queryByText(label)?.nextElementSibling?.textContent ?? null;
  return { value: value.textContent, label: value.previousElementSibling?.textContent, row };
}

describe("이력 드로어 — 동시증여 추가 건", () => {
  it("건별 결정세액 전제: 건 0 25,220,000 · 건 1 55,484,000", () => {
    expect([main.finalTax, ...extra.map((r) => r.finalTax)]).toEqual([25_220_000, 55_484_000]);
  });

  it("추가 건이 저장된 이력: 헤드라인 25,220,000(건 0) · 라벨 「주 건(건 0) 납부세액」 · 추가 1건 · 합계 80,704,000", () => {
    const h = renderDrawer(record(withGiftSimultaneousResults(main, extra, ["조부모로부터 — 300,000,000원 증여"])));
    expect(h.label).toBe("주 건(건 0) 납부세액");
    expect(h.value).toBe((25_220_000).toLocaleString("ko-KR"));
    expect(h.row("결정세액")).toBe((25_220_000).toLocaleString("ko-KR"));
    expect(h.row("동시증여 추가 건")).toBe("1건");
    expect(h.row("수증자 총 납부세액 합계")).toBe((80_704_000).toLocaleString("ko-KR"));
  });

  it("추가 건이 없는 이력(건 0 결과만 — 단건·옛 이력): 두 행 없음 · 라벨 「납부세액」 · 헤드라인 25,220,000", () => {
    const h = renderDrawer(record(main as unknown as Record<string, unknown>));
    expect(h.label).toBe("납부세액");
    expect(h.value).toBe((25_220_000).toLocaleString("ko-KR"));
    expect(screen.queryByText("동시증여 추가 건")).toBeNull();
    expect(screen.queryByText("수증자 총 납부세액 합계")).toBeNull();
  });
});
