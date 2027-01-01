/**
 * 주식 — 신고일·「미리 알고」는 신고 전체에 하나(`calc-wizard-stock-filing-unit.ts`).
 * ⑧의 기한 내 무신고 차단이 덜 채운 편집기로 ④를 불러도 죽지 않는다.
 */
import { describe, it, expect, beforeEach } from "vitest";
import {
  createInitialStockFormData,
  useStockTransferStore,
} from "@/lib/stores/calc-wizard-stock-store";
import { buildStockResumeState } from "@/lib/calc/stock-resume-entry";
import { validateStep3 } from "@/lib/calc/stock-transfer-tax-validate";
import { domForm } from "./_helpers/stock-late-filing-forms";

const store = () => useStockTransferStore.getState();
const units = () =>
  [...store().savedItems, store().formData].map((f) => [f.filingDate, f.lateFilingNotified]);

describe("신고 단위 값 동기화", () => {
  beforeEach(() => {
    store().reset();
    useStockTransferStore.setState({
      savedItems: [domForm({ securityName: "에이", filingDate: "2026-09-01" })],
      formData: domForm({ securityName: "비", filingDate: "2026-09-01" }),
    });
  });

  it("편집기에서 바꾸면 확정 종목에도 닿는다 — 다른 칸은 두지 않는다", () => {
    store().updateFormData({ filingDate: "2027-05-31", lateFilingNotified: true, securityName: "씨" });
    expect(units()).toEqual([
      ["2027-05-31", true],
      ["2027-05-31", true],
    ]);
    expect(store().savedItems[0].securityName).toBe("에이");
  });

  it("편집 대상을 바꿔도 직전 편집기의 값을 유지한다", () => {
    useStockTransferStore.setState({
      formData: domForm({ securityName: "비", filingDate: "2027-05-31", lateFilingNotified: true }),
    });
    store().editSavedItem(0);
    expect(store().formData.securityName).toBe("에이");
    expect([store().formData.filingDate, store().formData.lateFilingNotified]).toEqual(["2027-05-31", true]);
  });

  it("편집기 신고일이 비어 있으면 확정 종목에 남은 신고일을 잃지 않고 모든 종목에 맞춘다", () => {
    useStockTransferStore.setState({
      savedItems: [domForm({ securityName: "에이", filingDate: "2026-09-01" })],
      formData: domForm({ securityName: "비", filingDate: "" }),
    });
    store().editSavedItem(0);
    expect(store().formData).toMatchObject({ securityName: "에이", filingDate: "2026-09-01" });
    expect(store().savedItems.map((i) => [i.securityName, i.filingDate])).toEqual([["비", "2026-09-01"]]);
  });

  it("「미리 알고」는 다음 종목으로 승계한다", () => {
    store().updateFormData({ lateFilingNotified: true });
    store().commitCurrentItem();
    expect(store().formData.lateFilingNotified).toBe(true);
  });

  it("신고일이 갈린 저장분은 편집기 값에 맞추고, 편집기가 비면 그대로 둔다", () => {
    const item = (filingDate: string) => ({ ...domForm({ filingDate }) });
    const aligned = buildStockResumeState({
      __multiStock: true,
      items: [item("2026-09-01"), item("2027-05-31")],
    });
    expect(aligned.savedItems[0].filingDate).toBe("2027-05-31");
    const kept = buildStockResumeState({ __multiStock: true, items: [item("2026-09-01"), item("")] });
    expect(kept.savedItems[0].filingDate).toBe("2026-09-01");
  });
});

describe("⑧ 기한 내 차단 — 덜 채운 편집기", () => {
  it.each(["", "kospi", "kosdaq", "konex", "unlisted", "other_asset", "foreign_stock", "exit_tax"] as const)(
    "marketType '%s' 빈 편집기 + 무신고는 던지지 않고 막지도 않는다",
    (marketType) => {
      const empty = { ...createInitialStockFormData(), marketType, filingViolation: "non_report" as const };
      const errors = validateStep3(empty, [domForm({ filingDate: "2026-09-01" })]);
      expect(errors.map((e) => e.field)).not.toContain("filingViolation");
    },
  );
});
