/**
 * ST-55 · Q-12 — 가산세 입력은 신고 전체에 하나다: store 동기화·승계·옛 자료 맞춤.
 * 설계 `stock-review-high-E.ui.design.md` 2·4절. 국내 2종목(각 비상장 대주주 차익 2억) 합산 산출 84,375,000.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { useStockTransferStore } from "@/lib/stores/calc-wizard-stock-store";
import { reconcileStockFilingUnit } from "@/lib/stores/calc-wizard-stock-filing-unit";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";
import { buildStockResumeState } from "@/lib/calc/stock-resume-entry";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { domForm, postStock } from "./_helpers/stock-late-filing-forms";

const store = () => useStockTransferStore.getState();
const all = () => [...store().savedItems, store().formData];

const item = (name: string, o: Partial<StockTransferFormData> = {}) =>
  domForm({ securityName: name, filingViolation: "none", filingDate: "2027-05-31", filingType: "final", ...o });
const under = { filingViolation: "under_report" as const };
const UNPAID = { unpaidTax: "10000000", paymentDeadline: "2027-05-31", actualPaymentDate: "2027-09-30" };

const penaltyKeys = [
  "filingViolation",
  "originalFiledTax",
  "unpaidTax",
  "paymentDeadline",
  "actualPaymentDate",
  "filingPenaltyManual",
  "filingPenaltyManualAmount",
  "latePaymentPenaltyManual",
  "latePaymentPenaltyManualAmount",
] as const;
const penaltyOf = (f: StockTransferFormData) => penaltyKeys.map((k) => f[k]);

async function finalTax(forms: StockTransferFormData[]) {
  const { status, json } = await postStock({
    items: forms.map(buildStockTransferApiBody),
    deductionMode: "aggregate",
  });
  expect(status, JSON.stringify(json).slice(0, 300)).toBe(200);
  return json.result.totalFinalTax as number;
}

describe("store — 어느 종목에서 고쳐도 전 종목에 같은 값", () => {
  beforeEach(() => {
    store().reset();
    useStockTransferStore.setState({ savedItems: [item("에이", under)], formData: item("비", under) });
  });

  it("편집기의 가산세·신고 유형·기납부 수정이 확정 종목에 닿는다", () => {
    store().updateFormData({
      originalFiledTax: "60000000",
      ...UNPAID,
      filingPenaltyManual: true,
      filingPenaltyManualAmount: "2000000",
      preliminaryPaidTax: "7",
      securityName: "씨",
    });
    expect(penaltyOf(store().savedItems[0])).toEqual(penaltyOf(store().formData));
    expect(store().savedItems[0].preliminaryPaidTax).toBe("7");
    expect(store().savedItems[0].securityName).toBe("에이");
  });

  it("종목 확정은 금액·직접 입력까지 승계한다", () => {
    store().updateFormData({ originalFiledTax: "60000000", ...UNPAID, latePaymentPenaltyManual: true });
    const before = penaltyOf(store().formData);
    store().commitCurrentItem();
    expect(penaltyOf(store().formData)).toEqual(before);
    expect(store().formData.securityName).toBe("");
  });

  it("편집 대상을 바꿔도 가산세를 덮지 않는다", () => {
    store().updateFormData({ ...UNPAID });
    store().editSavedItem(0);
    expect(store().formData.securityName).toBe("에이");
    expect(all().map((f) => f.unpaidTax)).toEqual(["10000000", "10000000"]);
  });
});

describe("옛 자료 맞춤", () => {
  const a = item("에이", under);
  const b = item("비", { ...under, originalFiledTax: "60000000", ...UNPAID });

  it("ST-55 재현 — 순서와 무관하게 87,080,900, 알림에 적용 값", async () => {
    for (const [saved, editor] of [
      [a, b],
      [b, a],
    ]) {
      const r = reconcileStockFilingUnit([saved], editor);
      expect(penaltyOf(r.formData)).toEqual(penaltyOf(r.savedItems[0]));
      expect(await finalTax([...r.savedItems, r.formData])).toBe(87_080_900);
      expect(r.notice?.adopted).toContainEqual({ label: "당초 신고세액", value: "60,000,000" });
      expect(r.notice?.adopted).toContainEqual({ label: "미납·과소납부세액", value: "10,000,000" });
      expect(r.notice?.dropped).toEqual([]);
    }
  });

  it("편집기 「해당 없음」이어도 확정 종목의 선언·납부지연은 남는다", async () => {
    const saved = item("에이", under);
    const editor = item("비", { ...UNPAID });
    const r = reconcileStockFilingUnit([saved], editor);
    expect(r.formData).toMatchObject({ filingViolation: "under_report", unpaidTax: "10000000" });
    // 8,437,500 + 268,400
    expect(await finalTax([...r.savedItems, r.formData])).toBe(93_080_900);
  });

  it("다른 값은 편집기 우선, 쓰지 않는 값은 종목명과 함께 알린다", () => {
    const r = reconcileStockFilingUnit(
      [item("에이", { ...under, originalFiledTax: "50000000" })],
      item("비", { ...under, originalFiledTax: "60000000" }),
    );
    expect(r.savedItems[0].originalFiledTax).toBe("60000000");
    expect(r.notice?.dropped).toEqual([{ itemName: "에이", label: "당초 신고세액", value: "50,000,000" }]);
  });

  it("납부지연 묶음은 완전한 입력을 든 종목의 값을 통째로 쓴다(섞지 않는다)", () => {
    const r = reconcileStockFilingUnit(
      [item("에이", { ...UNPAID, actualPaymentDate: "" })],
      item("", { actualPaymentDate: "2027-07-01" }),
    );
    expect(r.formData).toMatchObject({ unpaidTax: "10000000", actualPaymentDate: "" });
    expect(r.notice?.dropped).toEqual([{ itemName: "2번째 종목", label: "실제 납부일", value: "2027-07-01" }]);
  });

  it("부정행위분 「0」은 적은 값이다", () => {
    const r = reconcileStockFilingUnit(
      [item("에이", { ...under, isFraudulent: true, fraudulentPortion: "0" })],
      item("비", { ...under, isFraudulent: true }),
    );
    expect(r.formData.fraudulentPortion).toBe("0");
  });

  it("값이 같거나 신고일만 다르면 알리지 않는다", () => {
    expect(reconcileStockFilingUnit([item("에이", under)], item("비", under)).notice).toBeNull();
    const r = reconcileStockFilingUnit([item("에이", { filingDate: "2026-09-01" })], item("비"));
    expect(r.notice).toBeNull();
    expect(r.savedItems[0].filingDate).toBe("2027-05-31");
  });

  it("무신고면 선언한 종목의 신고일을 쓰고, 쓰지 않는 신고일을 알린다", () => {
    const r = reconcileStockFilingUnit(
      [
        item("에이", { filingDate: "2026-10-15" }),
        item("비", { filingViolation: "non_report", filingDate: "2027-06-20" }),
      ],
      item("씨", { filingDate: "" }),
    );
    expect([r.formData, ...r.savedItems].map((f) => f.filingDate)).toEqual(Array(3).fill("2027-06-20"));
    expect(r.notice?.adopted).toContainEqual({ label: "신고일", value: "2027-06-20" });
    expect(r.notice?.dropped).toEqual([{ itemName: "에이", label: "신고일", value: "2026-10-15" }]);
  });

  it("이력 편집 복원 — 맞춤 결과와 안내를 함께 돌려준다", () => {
    const r = buildStockResumeState({ __multiStock: true, items: [b, a] });
    expect(r.savedItems[0].unpaidTax).toBe("10000000");
    expect(r.formData.unpaidTax).toBe("10000000");
    expect(r.filingUnitNotice).not.toBeNull();
    expect(buildStockResumeState({ __multiStock: true, items: [a, a] }).filingUnitNotice).toBeNull();
  });

  it("새로고침(rehydrate) — 맞추고 안내를 저장하며, 확인하면 지운다", async () => {
    store().reset();
    sessionStorage.setItem(
      "stock-transfer-tax-wizard",
      JSON.stringify({ state: { formData: a, savedItems: [b] }, version: 0 }),
    );
    await useStockTransferStore.persist.rehydrate();
    expect(penaltyOf(store().formData)).toEqual(penaltyOf(store().savedItems[0]));
    expect(store().filingUnitNotice?.adopted.length).toBeGreaterThan(0);
    // 다시 읽어도(이미 같은 값) 안내는 남는다
    await useStockTransferStore.persist.rehydrate();
    expect(store().filingUnitNotice).not.toBeNull();
    store().dismissFilingUnitNotice();
    expect(store().filingUnitNotice).toBeNull();
  });
});
