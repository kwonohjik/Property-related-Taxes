/**
 * 사전증여 이력 불러오기 — 화면 (RO2612 남은 별건 2 단계 2 — 메인 판단 K2, 2026-12-11)
 *
 * 1. 모달 카드(증여·상속) 첫 금액 칸 = 일반 행 증여재산가액으로 옮기는 값(순액 = 그 회차 과세가액 중 이번 회차분, 사용자 결정 K2-1).
 *    총액과 다르면 「증여재산가액 X원 − 인수 채무·비과세 Y원」 한 줄. 종전에는 「증여재산가액 ②③」 칸에 총액을 보여
 *    옮겨지는 값(순액)과 달랐다. 금액 칸은 고정폭·우측정렬(amount-column-align).
 * 2. 고치기 전 방식으로 저장된 뒤 회차 이력(사유 legacy_gross_prior_round)이 모달 제외 목록에 문구로 보인다.
 * 3. GiftRowEditor 직접 입력 hint — 증여·상속 공통 순액 안내(상속은 「증여 당시 평가액 (시가 기준)」 포함). 명의신탁 합산 hint 유지,
 *    영리법인 행(총액 경로 — asCorporate)은 종전 hint. 라벨 「증여재산가액」 유지.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";

const listMock = vi.fn();
vi.mock("@/lib/storage/calculation-repository", () => ({
  calculationRepository: { list: (...a: unknown[]) => listMock(...a) },
}));

import { PriorGiftHistoryModal } from "@/components/calc/gift/PriorGiftHistoryModal";
import { GiftRowEditor } from "@/components/calc/prior-gift/GiftRowEditor";
import { makeEmptyGift } from "@/components/calc/prior-gift/meta";
import { PRIOR_GIFT_NET_AMOUNT_HINT } from "@/components/calc/prior-gift/meta";
import { LEGACY_GROSS_PRIOR_ROUND_MESSAGE } from "@/lib/calc/prior-gift-lookup";
import type { CalculationRecord } from "@/lib/storage/types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);
beforeEach(() => listMock.mockReset());

const EOK = 100_000_000;

function rec(id: string, input: Record<string, unknown>, result: Record<string, unknown>): CalculationRecord {
  return {
    id, userId: "local", taxType: "gift", title: id,
    inputData: { donor: "father", donorRelation: "lineal_ascendant_adult", priorGifts: [], ...input },
    resultData: { exemptAmount: 0, ...result }, taxLawVersion: "", linkedCalculationId: null, clientId: null,
    createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z",
  } as unknown as CalculationRecord;
}
function renderModal(mode: "gift" | "inheritance", date: string) {
  const onSelect = vi.fn();
  render(
    <PriorGiftHistoryModal
      open onOpenChange={() => {}} currentGiftDate={date} currentDonor="father" currentClientId={null}
      excludeCalculationIds={[]} onSelect={onSelect} mode={mode}
    />,
  );
  return onSelect;
}
const card = async (id: string) => (await screen.findByTestId(`prior-gift-candidate-${id}`)) as HTMLElement;
const amountCell = (c: HTMLElement) => within(c).getByTestId("prior-gift-candidate-aggregation-value");
const breakdown = (c: HTMLElement) => within(c).queryByTestId("prior-gift-candidate-net-breakdown");

// 부 2020 아파트 2억 · 인수 채무 1억(엔진 echo netCurrentGiftValue 1억) — 증여 G1과 같은 앞 회차
const hDebt = rec(
  "hDebt",
  { giftDate: "2020-06-01" },
  { grossGiftValue: 2 * EOK, debtAssumed: 1 * EOK, netCurrentGiftValue: 1 * EOK, taxBase: 0.5 * EOK, computedTax: 5_000_000, finalTax: 4_850_000 },
);
// 부 2020 현금 3억 — 채무·비과세 없음
const hPlain = rec("hPlain", { giftDate: "2020-06-01" }, { grossGiftValue: 3 * EOK, taxBase: 2.5 * EOK, computedTax: 40_000_000, finalTax: 38_800_000 });
// 옛 이력(netCurrentGiftValue echo 없음) — 2억 · 비과세 1천만 · 인수 채무 5천만 → 순액 1.4억(대체식)
const hOld = rec(
  "hOld",
  { giftDate: "2020-06-01" },
  { grossGiftValue: 2 * EOK, exemptAmount: 10_000_000, debtAssumed: 50_000_000, taxBase: 0.9 * EOK, computedTax: 8_000_000, finalTax: 7_760_000 },
);

describe("[NET-UI-M] 모달 카드 — 옮기는 증여재산가액(순액)과 차감 줄", () => {
  it("증여 모드 · 채무 있는 이력: 첫 칸 100,000,000 · 차감 줄 · 고른 행 giftAmount와 같다 · 금액 칸 고정폭·우측정렬", async () => {
    listMock.mockResolvedValue([hDebt]);
    const onSelect = renderModal("gift", "2022-06-01");
    const c = await card("hDebt");
    expect(c.textContent).toContain("옮기는 증여재산가액(인수 채무·비과세 차감 후)");
    expect(c.textContent).not.toContain("증여재산가액 ②③");
    expect(amountCell(c).textContent).toBe("100,000,000");
    expect(breakdown(c)!.textContent).toBe("증여재산가액 200,000,000원 − 인수 채무·비과세 100,000,000원");
    for (const cls of ["text-right", "font-mono", "tabular-nums", "whitespace-nowrap"]) {
      expect(amountCell(c).className).toContain(cls);
    }
    fireEvent.click(within(c).getByText("📋 이 회차 선택"));
    const rows = onSelect.mock.calls[0][0] as PriorGift[];
    expect(rows).toHaveLength(1);
    expect(rows[0].giftAmount).toBe(Number(amountCell(c).textContent!.replace(/,/g, "")));
  });

  it("채무·비과세 없는 이력: 첫 칸 = 총액 300,000,000 · 차감 줄 없음", async () => {
    listMock.mockResolvedValue([hPlain]);
    renderModal("gift", "2022-06-01");
    const c = await card("hPlain");
    expect(amountCell(c).textContent).toBe("300,000,000");
    expect(breakdown(c)).toBeNull();
  });

  it("상속 모드 · echo 없는 옛 이력: 첫 칸 140,000,000(2억 − 비과세 1천만 − 채무 5천만) · 차감 줄 60,000,000 · 고른 행과 같다", async () => {
    listMock.mockResolvedValue([hOld]);
    const onSelect = renderModal("inheritance", "2026-06-01");
    const c = await card("hOld");
    expect(amountCell(c).textContent).toBe("140,000,000");
    expect(breakdown(c)!.textContent).toBe("증여재산가액 200,000,000원 − 인수 채무·비과세 60,000,000원");
    fireEvent.click(within(c).getByText("📋 이 회차 선택"));
    expect((onSelect.mock.calls[0][0] as PriorGift[])[0].giftAmount).toBe(140_000_000);
  });
});

describe("[NET-UI-X] 제외 목록 — 옛 방식으로 총액을 합산한 뒤 회차 이력", () => {
  // 부 2021 현금 1억 — 그 이력 입력이 hDebt를 총액 2억으로 합산했다(고치기 전 불러오기)
  const hLater = rec(
    "hLater",
    { giftDate: "2021-06-01", priorGifts: [{ giftDate: "2020-06-01", donor: "father", giftAmount: 2 * EOK, sourceCalculationId: "hDebt", giftTaxBase: 0.5 * EOK, computedTax: 5_000_000 }] },
    { grossGiftValue: 1 * EOK, taxBase: 2.5 * EOK, computedTax: 40_000_000, finalTax: 33_950_000 },
  );

  it.each(["gift", "inheritance"] as const)("%s 모드: 카드 없음 · 제외 목록에 사유 문구", async (mode) => {
    listMock.mockResolvedValue([hDebt, hLater]);
    renderModal(mode, "2022-06-01");
    await card("hDebt");
    expect(screen.queryByTestId("prior-gift-candidate-hLater")).toBeNull();
    fireEvent.click(screen.getByText(/제외된 이력 1건/));
    expect(document.body.textContent).toContain(`hLater: ${LEGACY_GROSS_PRIOR_ROUND_MESSAGE}`);
  });
});

describe("[NET-UI-H] GiftRowEditor 「증여재산가액」 hint", () => {
  const hintOf = () => {
    const label = screen.getByText("증여재산가액", { selector: "label" });
    // 라벨 뒤의 첫 hint — 같은 묶음 위에 수동 경로 「수증자 이름」 hint가 먼저 그려진다(2026-12-16)
    const hints = Array.from(label.parentElement!.parentElement!.querySelectorAll("p.text-muted-foreground"));
    return hints.find((p) => label.compareDocumentPosition(p) & Node.DOCUMENT_POSITION_FOLLOWING)?.textContent ?? null;
  };
  const mount = (gift: PriorGift, mode: "gift" | "inheritance", nomineeAggregation = false) =>
    render(
      <GiftRowEditor
        gift={gift} index={0} hideHeader showIsHeir={mode === "inheritance"} showGiftPhaseA={mode === "gift"}
        nomineeAggregation={nomineeAggregation} onUpdate={() => {}} onRemove={() => {}}
      />,
    );
  const base = { ...makeEmptyGift(), donor: "father", giftAmount: 1 * EOK } as PriorGift;

  it("증여 모드: 순액 안내(종전 hint 없음)", () => {
    mount(base, "gift");
    expect(hintOf()).toBe(PRIOR_GIFT_NET_AMOUNT_HINT);
    expect(PRIOR_GIFT_NET_AMOUNT_HINT).toBe(
      "그 회차 증여재산가액에서 수증자가 인수한 채무(부담부증여)와 비과세·과세가액 불산입액을 뺀 금액",
    );
  });

  it("증여 모드 · 명의신탁 합산: 종전 「누적 아님」 hint 유지", () => {
    mount(base, "gift", true);
    expect(hintOf()).toBe("그 회차에 증여(의제)받은 가액만 입력합니다. 누적 금액이 아닙니다.");
  });

  it("상속 모드: 「증여 당시 평가액 (시가 기준)」 + 순액 안내", () => {
    mount({ ...base, isHeir: true }, "inheritance");
    expect(hintOf()).toBe(`증여 당시 평가액 (시가 기준) — ${PRIOR_GIFT_NET_AMOUNT_HINT}`);
  });

  it("상속 모드 · 영리법인 행: 종전 hint(총액 경로)", () => {
    mount({ ...base, beneficiaryType: "corporate" }, "inheritance");
    expect(hintOf()).toBe("증여 당시 평가액 (시가 기준)");
  });
});
