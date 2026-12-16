/**
 * 수유자 「피상속인과의 관계」 칸(상증법 §53) — 화면 ⑤·⑧·store 재파생 (사용자 결정 2026-12-16)
 *
 * - HeirEditor: 세대생략 토글 OFF 수유자에게 5지선다(직계존속·계부모·의붓자녀·기타 친족·친족 아님 — 검토 확정: §53 2호·3호 괄호), ON이면 「직계비속 — §53 2호」 고정 안내.
 *   토글을 켜거나 관계를 수유자 밖으로 바꾸면 값을 지운다.
 * - 1단계 단계 오류(collectStepErrors 0): 관계 미입력 수유자가 사전증여 수증자면 ⑧과 같은 문구로 막는다.
 * - 관계를 고르면 같은 setHeirs 경로(pruneOrphanHeirReferences → syncPriorGiftsToHeirs)로 행 관계·자동 기납부가 다시 정해진다.
 * - 수증자 선택 칸: 관계 미입력 수유자를 고르면 amber 안내.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { HeirEditor, changeHeirRelation } from "@/components/calc/HeirEditor";
import { GiftRowDoneeSelect } from "@/components/calc/prior-gift/GiftRowDoneeSelect";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM, pruneOrphanHeirReferences, type FormState } from "@/components/calc/inheritance/shared";
import { autoComputePriorGiftTaxInList } from "@/lib/calc/prior-gift-auto-tax";
import { legateeKinshipMissingMessage } from "@/lib/calc/prior-gift-legatee-kinship-rule";
import { radioValues } from "./_helpers/radio-values";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-prior-gift.types";

afterEach(cleanup);

const LEGATEE: Heir = { id: "x", name: "수유자갑", relation: "legatee", birthDate: "1975-01-01" };

function renderEditor(heir: Heir) {
  const onUpdate = vi.fn();
  const utils = render(
    <HeirEditor heir={heir} index={0} deathDate="2026-05-21" allHeirs={[heir]} onUpdate={onUpdate} onRemove={() => {}} />,
  );
  return { ...utils, onUpdate };
}

describe("HeirEditor — 수유자 피상속인과의 관계", () => {
  it("세대생략 OFF: 선택지 값 = 직계존속·계부모·의붓자녀·기타 친족·친족 아님, 고르면 legateeKinship 값으로 갱신", () => {
    const { container, onUpdate } = renderEditor(LEGATEE);
    expect(radioValues(container, "legateeKinship-")).toEqual(["lineal_ascendant", "stepparent", "stepchild", "other_relative", "none"]);
    fireEvent.click(container.querySelector('input[name^="legateeKinship-"][value="other_relative"]')!);
    expect(onUpdate).toHaveBeenLastCalledWith(expect.objectContaining({ id: "x", legateeKinship: "other_relative" }));
  });

  it("세대생략 ON: 라디오 없이 「직계비속 — §53 2호」 고정 안내", () => {
    const { container } = renderEditor({ ...LEGATEE, isGenerationSkipBeneficiary: true });
    expect(radioValues(container, "legateeKinship-")).toEqual([]);
    expect(screen.getByTestId("legatee-kinship-fixed-0").textContent).toContain("직계비속 (§53 2호)");
  });

  it("세대생략 토글을 켜면 관계 값을 지운다", () => {
    const { onUpdate } = renderEditor({ ...LEGATEE, legateeKinship: "none" });
    const sw = screen.getAllByRole("switch").find((el) => /§27 세대생략 할증 대상/.test(el.closest("label")?.textContent ?? ""));
    expect(sw).toBeDefined();
    fireEvent.click(sw!);
    const updated = onUpdate.mock.calls.at(-1)![0] as Heir;
    expect(updated.isGenerationSkipBeneficiary).toBe(true);
    expect(updated.legateeKinship).toBeUndefined();
  });
});

describe("changeHeirRelation — legateeKinship은 수유자 전용", () => {
  it.each(["corporate", "child", "other", "sibling"] as const)("수유자 → %s: 지운다", (rel) => {
    expect(changeHeirRelation({ ...LEGATEE, legateeKinship: "other_relative" }, rel).legateeKinship).toBeUndefined();
  });
});

// ── 1단계 단계 오류 · store 재파생 ──
function autoRow(heirs: Heir[], over: Partial<PriorGift> = {}): PriorGift {
  const row: PriorGift = {
    giftDate: "2023-03-01",
    giftAmount: 100_000_000,
    giftTaxPaid: 0,
    doneeId: "x",
    isHeir: false,
    beneficiaryType: "legatee",
    priorGiftTaxSource: "auto",
    ...over,
  };
  return { ...row, giftTaxPaid: autoComputePriorGiftTaxInList([row], 0, heirs) };
}
const formWith = (heirs: Heir[], gifts: PriorGift[]): FormState => ({ ...INITIAL_FORM, deathDate: "2026-05-21", heirs, priorGifts: gifts });

describe("1단계 단계 오류(collectStepErrors 0) — ⑧과 같은 문구", () => {
  it("관계 미입력 수유자가 사전증여 수증자면 막는다", () => {
    const errs = collectStepErrors(0, formWith([LEGATEE], [autoRow([LEGATEE])]));
    expect(errs).toContain(`사전증여 1: ${legateeKinshipMissingMessage("수유자갑")}`);
  });
  it("사전증여가 없거나 관계를 고르면 막지 않는다", () => {
    expect(collectStepErrors(0, formWith([LEGATEE], [])).join("\n")).not.toContain("피상속인과의 관계");
    const picked = { ...LEGATEE, legateeKinship: "none" as const };
    expect(collectStepErrors(0, formWith([picked], [autoRow([picked])])).join("\n")).not.toContain("피상속인과의 관계");
  });
});

describe("관계·세대생략 변경 → 사전증여 행 재파생 (setHeirs → pruneOrphanHeirReferences → syncPriorGiftsToHeirs)", () => {
  it.each([
    // [변경 뒤 수유자, doneeRelation, 자동 기납부(1억 · §56 10%)]
    ["기타 친족", { legateeKinship: "other_relative" }, "other_relative", 9_000_000],
    ["직계존속", { legateeKinship: "lineal_ascendant" }, "lineal_ascendant_adult", 5_000_000],
    ["친족 아님", { legateeKinship: "none" }, "none", 10_000_000],
    ["세대생략 토글 ON(손자녀 성년)", { isGenerationSkipBeneficiary: true, birthDate: "2000-01-01" }, "lineal_descendant", 5_000_000],
  ] as const)("관계 미입력 → %s", (_d, patch, rel, tax) => {
    const start = formWith([LEGATEE], [autoRow([LEGATEE])]);
    expect(start.priorGifts[0].giftTaxPaid).toBe(10_000_000); // 관계 미입력 — 공제 없이
    const heirsAfter = [{ ...LEGATEE, ...patch }];
    const g = pruneOrphanHeirReferences({ ...start, heirs: heirsAfter }).priorGifts[0];
    expect(g.doneeRelation).toBe(rel);
    expect(g.giftTaxPaid).toBe(tax);
  });

  it("세대생략 ON → OFF(관계 미입력): 행 관계가 비고 단계 오류가 다시 뜬다", () => {
    const grand = { ...LEGATEE, isGenerationSkipBeneficiary: true, birthDate: "2000-01-01" };
    const start = formWith([grand], [autoRow([grand], { doneeRelation: "lineal_descendant" })]);
    const off = { ...grand, isGenerationSkipBeneficiary: undefined };
    const next = pruneOrphanHeirReferences({ ...start, heirs: [off] });
    expect(next.priorGifts[0].doneeRelation).toBeUndefined();
    expect(collectStepErrors(0, next).join("\n")).toContain("피상속인과의 관계");
  });
});

describe("수증자 선택 칸 — 관계 미입력 수유자 안내", () => {
  const row = autoRow([LEGATEE]);
  it("관계 미입력이면 amber 안내", () => {
    render(<GiftRowDoneeSelect gift={row} heirs={[LEGATEE]} onSelect={() => {}} />);
    expect(screen.getByTestId("gift-donee-legatee-kinship-missing").textContent).toContain(legateeKinshipMissingMessage("수유자갑"));
  });
  it("관계를 고르거나 세대생략이면 안내 없음", () => {
    const { rerender } = render(
      <GiftRowDoneeSelect gift={row} heirs={[{ ...LEGATEE, legateeKinship: "other_relative" }]} onSelect={() => {}} />,
    );
    expect(screen.queryByTestId("gift-donee-legatee-kinship-missing")).toBeNull();
    rerender(<GiftRowDoneeSelect gift={row} heirs={[{ ...LEGATEE, isGenerationSkipBeneficiary: true }]} onSelect={() => {}} />);
    expect(screen.queryByTestId("gift-donee-legatee-kinship-missing")).toBeNull();
  });
});
