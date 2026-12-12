/**
 * ⑧↔엔진 격자 parity — 클라이언트 거울 leaf(`exemptionCountExcludedHouseIds`) ↔ 엔진 재고주택 제외(`resolveInventoryHouseExclusion` → 판정 route의 `houseCount`).
 *
 * 판정 메뉴 폼 → ④(`buildOneHouseExemptionApiBody`) → Zod(⑫) → route(⑭) → 엔진을 실제로 태우고, 엔진이 「재고주택」으로 뺀 행 id·비과세 판정에 세는 주택 수가
 * 클라이언트가 같은 폼에서 계산하는 값과 같은지 격자로 맞댄다. 격자 축: 1세대 여부 × 양도일 전후 취득 × 상속 행 겹침 × 같은 행 표지 겹침 × 양도 자산 종류(입주권).
 *
 * 범위 밖(이 격자에 없다): 조특법(§99의4 등)·인구감소지역주택 행과의 겹침 — 사실 입력이 무거워 별건. 같은 「이미 빠진 행 건너뜀」 분기는 IV-L4(leaf)와
 * 상속 겹침(G4·G5)으로 대표한다.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/one-house-exemption/route";
import { buildOneHouseExemptionApiBody } from "@/lib/calc/one-house-exemption-api";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { deriveJudgmentHouseCount } from "@/lib/stores/one-house-judgment-form.types";
import {
  exemptionCountExcludedHouseIds,
  exemptionCountExcludedHouseIdsExInventory,
  inventoryCountExcludedHouseIds,
} from "@/lib/calc/temp-two-house-candidate-exclusion";
import { buildCaseForm, makeHouse, type RulingCase } from "./one-house-rulings/harness";

afterEach(() => vi.useRealTimers());

type Row = Record<string, unknown>;
const inv = (id: string, over: Row = {}): Row => ({ id, region: "non_capital", acquisitionDate: "2012-01-01", isInventoryHouse: true, ...over });
const inherited = (id: string, over: Row = {}): Row => ({
  id, region: "capital", acquisitionDate: "2020-04-15", isInherited: true, inheritedDate: "2020-04-15", isCoInherited: false,
  decedentSameHouseholdAtInheritance: false, decedentHouseholdSeparate: true, ...over,
});

function mkCase(houses: Row[], form: Partial<RulingCase["form"]> = {}, assetKind = "housing"): RulingCase {
  return {
    id: "IV-parity", docNo: "-", docDate: "-", basis: "current", today: "2026-10-06", summary: "재고주택 parity", bucket: "match",
    form: {
      isOneHousehold: true,
      transferDate: "2025-12-15",
      contractTotalPrice: "400000000",
      asset: { assetKind, acquisitionDate: "2015-06-15", residenceInputMode: "direct", residencePeriodMonthsAsset: "24" },
      houses: houses as never,
      ...form,
    } as never,
  };
}

async function engine(c: RulingCase) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${c.today}T03:00:00Z`));
  const form = buildCaseForm(c);
  const res = await POST(
    new NextRequest("http://localhost/api/calc/one-house-exemption", {
      method: "POST",
      headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify(buildOneHouseExemptionApiBody(form)),
    }),
  );
  const json = (await res.json()) as {
    data?: { houseCount: { total: number; countedForExemption: number; excluded: { houseId?: string; label: string }[] } };
    error?: unknown;
  };
  expect(res.status, JSON.stringify(json.error ?? json).slice(0, 300)).toBe(200);
  const hc = json.data!.houseCount;
  const sent = buildOneHouseExemptionApiBody(form).houses as { id: string; isInventoryHouse?: boolean }[];
  return {
    form,
    inventoryIds: hc.excluded.filter((e) => e.label.startsWith("재고주택")).map((e) => e.houseId).sort(),
    counted: hc.countedForExemption,
    total: hc.total,
    sentFlags: sent.filter((h) => h.isInventoryHouse).map((h) => h.id).sort(),
  };
}

/** 클라이언트가 같은 폼에서 계산하는 값 — 재고 행 id(제외 집합 ∩ 표지 행)와 비과세 판정에 세는 주택 수 */
function client(form: ReturnType<typeof buildCaseForm>) {
  const excluded = exemptionCountExcludedHouseIds(form);
  return {
    // 재고주택으로 **새로** 빠진 행 — 다른 제외(상속 등)로 이미 빠진 행은 재고 몫이 아니다(엔진 `alreadyExcludedIds`와 같은 기준)
    inventoryIds: [...inventoryCountExcludedHouseIds(form, exemptionCountExcludedHouseIdsExInventory(form))].sort(),
    counted: Math.max(deriveJudgmentHouseCount(form) - excluded.size, 0),
  };
}

const GRID: [string, () => RulingCase][] = [
  ["G1 재고 단독(양도 전 취득)", () => mkCase([inv("a")])],
  ["G2 재고 2채", () => mkCase([inv("a"), inv("b")])],
  ["G3 1세대 아님", () => mkCase([inv("a")], { isOneHousehold: false })],
  ["G4 상속 행 + 재고 행(겹치지 않음)", () => mkCase([inherited("b"), inv("a")])],
  ["G5 같은 행이 상속이면서 재고 표지(한 번만)", () => mkCase([inherited("b", { isInventoryHouse: true })])],
  ["G6 조합원입주권 양도(엔진 비적용)", () => mkCase([inv("a")], {}, "right_to_move_in")],
];

describe("IV-P 클라이언트 거울 ↔ 엔진 격자", () => {
  for (const [name, mk] of GRID) {
    it(name, async () => {
      const c = mk();
      const e = await engine(c);
      const k = client(e.form);
      expect(k.inventoryIds, `${name}: 재고 행 id`).toEqual(e.inventoryIds);
      expect(k.counted, `${name}: 비과세 판정에 세는 주택 수`).toBe(e.counted);
    });
  }

  it("G1 기준값 — 재고 1채는 실제로 빠져 세는 주택이 줄었다(구별력 바닥)", async () => {
    const e = await engine(mkCase([inv("a")]));
    expect(e.inventoryIds).toEqual(["a"]);
    expect(e.counted).toBe(e.total - 1);
  });

  it("G4 기준값 — 상속 1 + 재고 1이 함께 빠진다", async () => {
    const e = await engine(mkCase([inherited("b"), inv("a")]));
    expect(e.inventoryIds).toEqual(["a"]);
    expect(e.counted).toBe(e.total - 2);
  });

  it("G5 기준값 — 상속과 재고 표지가 겹친 행은 한 번만 빠진다(재고 항목 없음)", async () => {
    const e = await engine(mkCase([inherited("b", { isInventoryHouse: true })]));
    expect(e.inventoryIds).toEqual([]);
    expect(e.counted).toBe(e.total - 1);
  });

  it("G7 양도일 당일·이후 취득 재고 행은 엔진에도 클라이언트에도 없다", async () => {
    const e = await engine(mkCase([inv("a", { acquisitionDate: "2025-12-15" }), makeHouse("c", { acquisitionDate: "2012-01-01" }) as never]));
    expect(e.sentFlags).toEqual([]); // ④가 양도일 이후 행을 싣지 않는다
    expect(client(e.form).inventoryIds).toEqual(e.inventoryIds);
  });
});
