/**
 * anchor: 대습상속인 「배우자」는 2026.3.17.부터 사망한 피대습자의 배우자만이다 (N-32)
 *
 * 민법 §1003②(법률 제21454호, 2026.3.17. 시행): 「제1001조의 경우에 상속개시전에 사망한 사람의 배우자는 …」.
 * 종전: 「사망 또는 결격된 자의 배우자」. 직계비속은 결격·상속권 상실도 대습한다(§1001).
 * 저장 필드는 늘리지 않는다 — 화면 문구·안내만 상속개시일을 따르고, 「대습상속인」을 끈 카드는 비상속인이 된다.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST } from "@/app/api/calc/inheritance/route";
import { HeirComposition } from "@/components/calc/HeirComposition";
import { HeirEditor } from "@/components/calc/HeirEditor";
import { SubstituteHeirPanel } from "@/components/calc/inheritance/SubstituteHeirPanel";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { deriveIsHeirFromHeir } from "@/lib/calc/prior-gift-donee-derive";
import {
  clearSubstitutePatch,
  generateSubstituteGroupId,
  isSubstituteSpouseDeathOnly,
  toSubstituteHeir,
} from "@/lib/calc/substitute-group-id";
import { computeLegalShares, statutoryHeirIds } from "@/lib/tax-engine/inheritance-legal-share";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const OLD_DESCRIPTION =
  "사망·결격된 자녀·형제를 갈음하여 상속하는 손자녀·며느리·사위. ON 시 실제 상속인으로 법정상속분(§1010) 배분.";
const NEW_DESCRIPTION =
  "상속개시 전에 사망했거나 상속인이 되지 못한(결격·상속권 상실) 자녀·형제자매를 갈음하는 손자녀·조카, 또는 상속개시 전에 사망한 자녀·형제자매의 배우자. ON 시 실제 상속인으로 법정상속분(§1010) 배분.";
const OLD_OPTION = "피대습자의 배우자 (며느리·사위·형수·매부, §1003②)";
const NEW_OPTION = `사망한 ${OLD_OPTION}`;
const GUIDE = "heir-substitute-spouse-death-only-0";

const SPOUSE_SUB: Heir = {
  id: "w", relation: "other", name: "며느리", birthDate: "1990-05-05", substituteGroupId: "g1", substituteForRelation: "child", substituteRole: "spouse",
};

const panel = (deathDate: string | undefined, heir: Heir = SPOUSE_SUB) =>
  render(<SubstituteHeirPanel heir={heir} index={0} allHeirs={[heir]} deathDate={deathDate} set={vi.fn()} />);

describe("적용 시기 술어", () => {
  it.each<[string | undefined, boolean]>([
    ["2026-03-16", false],
    ["2026-03-17", true],
    ["2027-01-01", true],
    [undefined, true],
    ["", true],
  ])("%s → %s", (deathDate, expected) => {
    expect(isSubstituteSpouseDeathOnly(deathDate)).toBe(expected);
  });
});

describe("대습상속인 패널 문구", () => {
  it("2026.3.16. 이전 — 종전 문구 그대로이고 안내가 없다", () => {
    panel("2026-03-16");
    expect(screen.getByText(OLD_DESCRIPTION)).toBeTruthy();
    expect(screen.getByText(OLD_OPTION)).toBeTruthy();
    expect(screen.queryByText(NEW_OPTION)).toBeNull();
    expect(screen.queryByTestId(GUIDE)).toBeNull();
  });

  it.each(["2026-03-17", ""])("상속개시일 %j — 사망한 피대습자의 배우자 문구와 안내", (deathDate) => {
    panel(deathDate);
    expect(screen.getByText(NEW_DESCRIPTION)).toBeTruthy();
    expect(screen.getByText(NEW_OPTION)).toBeTruthy();
    const guide = screen.getByTestId(GUIDE).textContent!;
    expect(guide).toContain("§1003②");
    expect(guide).toContain("「대습상속인」을 끄세요(「상속인 여부」가 켜져 있으면 함께 끄세요)");
    expect(guide).toContain("직계비속은 대습상속인입니다(§1001)");
  });

  it("역할을 고르기 전에도 안내가 있고, 직계비속을 고르면 없다", () => {
    panel("2026-03-17", { ...SPOUSE_SUB, substituteRole: undefined });
    expect(screen.getByTestId(GUIDE)).toBeTruthy();
    cleanup();
    panel("2026-03-17", { ...SPOUSE_SUB, substituteRole: "descendant" });
    expect(screen.queryByTestId(GUIDE)).toBeNull();
  });

  it.each<[string, boolean]>([["2026-03-16", false], ["2026-03-17", true]])(
    "상속인 편집 카드가 상속개시일 %s을 패널에 넘긴다",
    (deathDate, shown) => {
      render(<HeirEditor heir={SPOUSE_SUB} index={0} allHeirs={[SPOUSE_SUB]} deathDate={deathDate} onUpdate={vi.fn()} onRemove={vi.fn()} />);
      expect(screen.queryByTestId(GUIDE) !== null).toBe(shown);
    },
  );
});

const substituteSwitch = () => {
  const card = screen.getByText("대습상속인 (민법 §1001·§1003②)").closest<HTMLElement>('[data-slot="toggle-card"]')!;
  return within(card).getAllByRole("switch")[0];
};

describe("「대습상속인」 끄기 · 다시 켜기", () => {
  it("「+ 대습상속인」으로 만든 카드 — 끄면 비상속인, 다시 켜면 상속인", () => {
    const state: { heirs: Heir[] } = { heirs: [] };
    function Harness() {
      const [heirs, setHeirs] = useState<Heir[]>([]);
      return <HeirComposition heirs={heirs} onChange={(next) => { state.heirs = next; setHeirs(next); }} deathDate="2026-06-10" />;
    }
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "+ 상속인 추가" }));
    fireEvent.click(screen.getByRole("button", { name: /대습상속인/ }));
    fireEvent.click(screen.getByRole("radio", { name: /사망한 자녀 \(1순위\)/ }));
    fireEvent.click(screen.getByRole("radio", { name: /사망한 피대습자의 배우자/ }));

    fireEvent.click(substituteSwitch());
    expect([state.heirs[0].substituteGroupId, state.heirs[0].isHeir]).toEqual([undefined, false]);
    expect(statutoryHeirIds(state.heirs).has(state.heirs[0].id)).toBe(false);

    fireEvent.click(substituteSwitch());
    expect(state.heirs[0].substituteGroupId).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: /사망한 자녀 \(1순위\)/ }));
    expect(statutoryHeirIds(state.heirs).has(state.heirs[0].id)).toBe(true);
  });

  it("직접 켠 「상속인 여부」(isHeir=true)는 끈 뒤에도 남는다", () => {
    expect({ ...SPOUSE_SUB, isHeir: true, ...clearSubstitutePatch({ ...SPOUSE_SUB, isHeir: true }) }.isHeir).toBe(true);
    expect({ ...SPOUSE_SUB, isHeir: false, ...clearSubstitutePatch({ ...SPOUSE_SUB, isHeir: false }) }.isHeir).toBe(false);
  });

  it("수유자에서 바꾼 사람은 종전처럼 수유자로 돌아간다(isHeir 없음)", () => {
    const converted = toSubstituteHeir({ id: "g", relation: "legatee", isGenerationSkipBeneficiary: true });
    const restored = { ...converted, ...clearSubstitutePatch(converted) };
    expect([restored.relation, restored.isHeir]).toEqual(["legatee", undefined]);
  });
});

const SP: Heir = { id: "sp", relation: "spouse", name: "배우자", birthDate: "1960-04-01" };
const K1: Heir = { id: "k1", relation: "child", name: "자녀", birthDate: "1988-07-01" };

async function calc(heirs: Heir[], deathDate = "2026-06-10") {
  const body = {
    decedentType: "resident", deathDate,
    estateItems: [{ id: "a1", category: "cash", name: "예금", marketValue: 4_000_000_000 }],
    funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    preGiftsWithin10Years: [], heirs, deductionInput: { heirs, spouseActualAmount: 3_000_000_000 }, creditInput: { isFiledOnTime: true, priorGifts: [] },
  };
  const invalid = validateInheritanceTaxInput(body as never);
  const res = await POST(new NextRequest("http://localhost/api/calc/inheritance", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  }));
  const json = await res.json();
  return { invalid, status: res.status, tax: json.result?.finalTax as number | undefined, result: json.result };
}

/** 화면의 끄기 → 다시 켜기 → 순위·역할 다시 고르기 */
function offThenOn(heir: Heir): Heir {
  const off: Heir = { ...heir, ...clearSubstitutePatch(heir) };
  return { ...off, substituteGroupId: generateSubstituteGroupId(), substituteForRelation: heir.substituteForRelation, substituteRole: heir.substituteRole };
}

describe("계산", () => {
  it("다시 켠 카드에 isHeir=false가 남아도 법정상속분·세액이 처음과 같다", async () => {
    const again = offThenOn(SPOUSE_SUB);
    expect(again.isHeir).toBe(false);
    const first = [SP, K1, SPOUSE_SUB];
    const second = [SP, K1, again];
    expect(computeLegalShares(second)).toEqual(computeLegalShares(first));
    expect(deriveIsHeirFromHeir(again, second)).toBe(true);
    const a = await calc(first);
    const b = await calc(second);
    expect([a.invalid, a.status, b.invalid, b.status]).toEqual([null, 200, null, 200]);
    expect([b.result.totalDeduction, b.tax]).toEqual([a.result.totalDeduction, a.tax]);
  });

  it("2026.3.16. 이전 상속의 대습 며느리 계산은 그대로다", async () => {
    expect((await calc([SP, K1, SPOUSE_SUB], "2026-03-16")).tax).toBe(535_717_143);
  });

  it("며느리만 있는 구성 — 끈 카드가 상속인 100%가 되지 않는다", async () => {
    const off: Heir = { ...SPOUSE_SUB, ...clearSubstitutePatch(SPOUSE_SUB) };
    expect(computeLegalShares([off]).shares).toEqual([]);
    expect((await calc([off])).status).toBe(400);
  });
});
