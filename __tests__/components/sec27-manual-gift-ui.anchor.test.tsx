/**
 * §27 × 수동 사전증여 행 — 화면 (사용자 결정 2026-12-16)
 *
 * - 수동 행 이름이 세대생략 수유자 카드와 같으면 amber 문구가 「계산할 수 없습니다」로 바뀌고 사전증여 단계 오류가 막는다(D2).
 * - 「상속인에게 증여」를 켠 수동 행 — 2026-12-17부터 계산을 막는다(Q-3 포기 손자녀 안내는 그 차단 안내로 바뀌었다 —
 *   __tests__/calc/prior-gift-manual-heir-without-donee.anchor.test.ts).
 * - 결과 화면 §27 산식 — 분모 차감 행(D1 echo)·분자 사전증여 「확인 필요」(Q-4, 서면4팀-1447).
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { GiftRowEditor } from "@/components/calc/prior-gift/GiftRowEditor";
import { GenerationSkipFormulaRows } from "@/components/calc/results/allocation-breakdown/GenerationSkipFormulaRows";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM, type FormState } from "@/components/calc/inheritance/shared";
import { manualNameGenSkipCardMessage } from "@/lib/calc/prior-gift-manual-row-rule";
import type { Heir, InheritanceGenerationSkipDetail } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-prior-gift.types";

afterEach(cleanup);

const SPOUSE: Heir = { id: "s", name: "김배우", relation: "spouse", birthDate: "1955-01-01" };
const GRAND: Heir = { id: "g", name: "손자 김민준", relation: "legatee", birthDate: "2000-01-01", isGenerationSkipBeneficiary: true };
const OTHER_LEGATEE: Heir = { id: "o", name: "이웃", relation: "legatee", birthDate: "1970-01-01", legateeKinship: "none" };
const row = (over: Partial<PriorGift> = {}): PriorGift => ({
  giftDate: "2023-03-01",
  giftAmount: 100_000_000,
  giftTaxPaid: 5_000_000,
  isHeir: false,
  beneficiaryType: "legatee",
  doneeRelation: "lineal_descendant",
  doneeWasMinorAtGift: false,
  priorGiftTaxSource: "auto",
  ...over,
});
const renderRow = (g: PriorGift, heirs: Heir[] = [SPOUSE, GRAND, OTHER_LEGATEE]) =>
  render(<GiftRowEditor gift={g} index={0} showIsHeir showGiftPhaseA={false} onUpdate={vi.fn()} onRemove={vi.fn()} heirs={heirs} siblings={[g]} />);

describe("D2 — 세대생략 수유자 카드와 같은 이름", () => {
  it("amber 문구가 계산 불가로 바뀐다(공백 무시) · 일반 카드 + 「상속인에게 증여」 끔 = 분모 문구 · 켬 = 종전 안내", () => {
    renderRow(row({ manualDoneeName: "손자김민준" }));
    expect(screen.getByTestId("gift-manual-donee-name-heir-match").textContent).toContain("세대생략 할증 대상 수유자 카드에");
    cleanup();
    renderRow(row({ manualDoneeName: "이웃" }));
    const excluded = screen.getByTestId("gift-manual-donee-name-heir-match").textContent ?? "";
    expect(excluded).toContain("합산 기간(§13)·상속인별 세액 배부·세대생략 할증(§27)");
    expect(excluded).toContain("계산할 수 없습니다");
    cleanup();
    renderRow(row({ manualDoneeName: "이웃", isHeir: true, beneficiaryType: "heir" }));
    const plain = screen.getByTestId("gift-manual-donee-name-heir-match").textContent ?? "";
    expect(plain).not.toContain("계산할 수 없습니다");
    expect(plain).toContain("공제 한도가 합쳐지지 않고");
    expect(plain).toContain("상속인별 세액 배부에서 뺍니다");
  });

  it("같은 이름 카드가 둘이면 세대생략 수유자 카드를 먼저 본다(계산 불가 문구)", () => {
    const sameNamePlain: Heir = { ...OTHER_LEGATEE, id: "o2", name: "손자 김민준" };
    renderRow(row({ manualDoneeName: "손자 김민준" }), [SPOUSE, sameNamePlain, GRAND]);
    expect(screen.getByTestId("gift-manual-donee-name-heir-match").textContent).toContain("세대생략 할증 대상 수유자 카드에");
  });

  it("사전증여 단계 오류", () => {
    const form: FormState = { ...INITIAL_FORM, deathDate: "2026-05-21", heirs: [SPOUSE, GRAND], priorGifts: [row({ manualDoneeName: "손자 김민준" })] };
    expect(collectStepErrors(3, form)).toContain(`사전증여 1: ${manualNameGenSkipCardMessage("손자 김민준")}`);
  });
});

describe("「상속인에게 증여」를 켠 수동 행 — 차단 안내(사용자 결정 2026-12-17)", () => {
  it("켜면 관계와 무관하게 rose 안내 · 끄면 없음 · 수증자를 고르면 수동 블록 자체가 없다", () => {
    renderRow(row({ isHeir: true, beneficiaryType: "heir" }));
    expect(screen.getByTestId("gift-manual-heir-without-donee-block").textContent).toContain("그 상속인 카드를 고르세요");
    cleanup();
    renderRow(row({ isHeir: true, beneficiaryType: "heir", doneeRelation: "spouse" }));
    expect(screen.getByTestId("gift-manual-heir-without-donee-block")).toBeTruthy();
    cleanup();
    renderRow(row());
    expect(screen.queryByTestId("gift-manual-heir-without-donee-block")).toBeNull();
    cleanup();
    renderRow(row({ isHeir: true, beneficiaryType: "heir", doneeId: "s" }));
    expect(screen.queryByTestId("gift-manual-heir-without-donee-block")).toBeNull();
    cleanup();
    // 상속개시일을 알면 ⑧과 같이 합산 기간(상속인 10년) 밖 행은 안내하지 않는다
    const old = row({ isHeir: true, beneficiaryType: "heir", giftDate: "2012-01-01" });
    render(<GiftRowEditor gift={old} index={0} showIsHeir showGiftPhaseA={false} onUpdate={vi.fn()} onRemove={vi.fn()} heirs={[SPOUSE]} siblings={[old]} currentDeathDate="2026-05-21" />);
    expect(screen.queryByTestId("gift-manual-heir-without-donee-block")).toBeNull();
  });
});

describe("결과 §27 산식 — 분모 차감 행(D1) · 비율 상한 · 할증 없는 행", () => {
  const detail = (over: Partial<InheritanceGenerationSkipDetail> = {}, priorGiftPart = 200_000_000): InheritanceGenerationSkipDetail => ({
    denominator: 1_195_000_000,
    computedTax: 49_000_000,
    rows: [{ heirId: "g", heirName: "손자", numerator: 200_000_000, priorGiftPart, rate: 0.3, isMinor: false, surcharge: 2_460_251 }],
    total: 2_460_251,
    prorationActive: true,
    ...over,
  });

  it("excludedGifts가 있으면 분모 = 과세가액 − 차감액 행", () => {
    render(<GenerationSkipFormulaRows detail={detail({ excludedGifts: 100_000_000 })} />);
    const t = screen.getByTestId("generation-skip-denominator-excluded").textContent ?? "";
    expect(t).toContain("1,195,000,000");
    expect(t).toContain("1,295,000,000");
    expect(t).toContain("100,000,000");
    cleanup();
    render(<GenerationSkipFormulaRows detail={detail()} />);
    expect(screen.queryByTestId("generation-skip-denominator-excluded")).toBeNull();
  });

  it("「확인 필요」 고지는 산식 카드가 아니라 「주의 사항」이 그린다 — 엔진 warnings", () => {
    render(<GenerationSkipFormulaRows detail={detail()} />);
    expect(screen.getByTestId("generation-skip-formula-rows").textContent).not.toContain("1447");
  });

  it("비율 상한 — 받은 재산 합계로 나누고 이유를 적는다 · 넘지 않으면 없음", () => {
    render(<GenerationSkipFormulaRows detail={detail({ cappedDenominator: 1_300_000_000 })} />);
    expect(screen.getByTestId("generation-skip-ratio-capped").textContent).toContain("비율의 합을 1로");
    // 분자는 맡은 채무 등을 뺀 금액이다(Q-5) — 「받은 재산」이라고 부르지 않는다
    expect(screen.getByTestId("generation-skip-ratio-capped").textContent).toContain("할증 대상 재산 합계");
    expect(screen.getByTestId("generation-skip-ratio-capped").textContent).not.toContain("받은 재산");
    // 산식의 분수: 분자 200,000,000 / 분모 1,300,000,000 (안내 문장이 아니라 분수를 본다)
    expect(screen.getByTestId("generation-skip-formula-rows").textContent).toContain("200,000,0001,300,000,000 × 30%");
    cleanup();
    render(<GenerationSkipFormulaRows detail={detail()} />);
    expect(screen.queryByTestId("generation-skip-ratio-capped")).toBeNull();
  });

  it("상속받은 재산이 없는 행 — 할증이 없는 이유 · 비과세를 뺀 행 — 뺀 금액", () => {
    const base = detail();
    render(<GenerationSkipFormulaRows detail={{ ...base, rows: [{ ...base.rows[0], rate: 0, surcharge: 0, noInheritedProperty: true }] }} />);
    const none = screen.getByTestId("generation-skip-formula-rows").textContent ?? "";
    expect(none).toContain("손자 — 상속받은 재산이 없어 할증 없음 (재산세과-149, 2010.3.10.)");
    expect(none).not.toContain("(0%)");
    cleanup();
    render(<GenerationSkipFormulaRows detail={{ ...base, rows: [{ ...base.rows[0], exemptPart: 150_000_000 }] }} />);
    const exempt = screen.getByTestId("generation-skip-formula-rows").textContent;
    expect(exempt).toContain("비과세·불산입 재산 150,000,000원을 뺀 금액");
    expect(exempt).not.toContain("추정상속재산");
    cleanup();
    render(<GenerationSkipFormulaRows detail={{ ...base, rows: [{ ...base.rows[0], presumedPart: 50_000_000 }] }} />);
    expect(screen.getByTestId("generation-skip-formula-rows").textContent).toContain("유증·상속분(비과세·불산입 제외) + 추정상속재산");
    expect(screen.getByTestId("generation-skip-formula-rows").textContent).toContain("사전증여 200,000,000원은 넣지 않음");
  });
});
