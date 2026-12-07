/**
 * anchor — MHS2612-MS-04: 주택 1 + 조합원입주권·분양권 세대의 한시 유예 나·다목 입력 범위 (P-06 §5.2 메뉴 격자 · M1~M9)
 *
 * 법 §104⑦2호·4호는 주택과 권리 수를 합쳐 센다. 종전 술어는 주택만 세어 ⑤·④·⑧ 세 층이 모두 닫혔고, 2026.5.10. 뒤 양도가
 * 「유예 → 중과」로 뒤집혔다. 이 파일은 ⑤(`withDerivedHouseCount`)·④(`buildMultiHouseSurchargeApiBody`)·⑧(`collectGracePeriodIssues`)이
 * **같은 불리언**을 내는지(격자)와 메뉴 route 결론을 고정한다.
 *
 * ⚠️ 주택 1 + 권리 2 세대(M3)는 route 결론을 고정하지 않는다 — 영 §167의4③4호 쟁점(P-06-V9, 확인 필요). ⑤④⑧ 불리언만 본다.
 */
import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { POST as surchargePOST } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { collectGracePeriodIssues } from "@/lib/calc/transfer-tax-validate-surcharge-axis";
import { gracePeriodInScope } from "@/lib/calc/grace-period-scope";
import { householdFactsFormView } from "@/lib/calc/household-facts-view";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { withDerivedHouseCount, type OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { buildCaseForm, type RulingCase } from "./one-house-rulings/harness";
import type { MultiHouseSurchargeJudgmentResponse } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";

const GANGNAM = "1168010100";
const SEOCHO = "1165010100";
const DA = { contractDate: "2026-04-01", isLandPermitTarget: false, depositReceiptConfirmed: true };

const presale = (id: string, acquisitionDate = "2022-05-01") => ({ id, type: "presale_right", acquisitionDate, region: "capital" });
const successor = (id: string, acquisitionDate = "2022-05-01") => ({
  id,
  type: "redevelopment_right",
  acquisitionDate,
  region: "capital",
  memberOrigin: "successor",
});

function menuForm(houses: Array<Record<string, unknown>>, rights: Array<Record<string, unknown>>, gp: Record<string, unknown> | null = DA) {
  const c = {
    id: "ms04", docNo: "", docDate: "", basis: "current", today: "2026-12-07", summary: "", bucket: "match",
    form: {
      transferDate: "2026-07-01",
      contractTotalPrice: "500000000",
      isOneHousehold: true,
      asset: { assetKind: "housing", acquisitionDate: "2015-01-01", regionCode: GANGNAM, standardPriceAtTransfer: "500000000" },
      houses: houses.map((h) => ({ acquisitionDate: "2015-01-01", ...h })),
    },
  } as unknown as RulingCase;
  return { ...buildCaseForm(c), presaleRights: rights, ...(gp ? { gracePeriod: gp } : {}) } as unknown as OneHouseJudgmentFormData;
}
const SEOCHO_ROW = { id: "sc", regionCode: SEOCHO, officialPrice: "500000000" };

async function judge(f: OneHouseJudgmentFormData): Promise<MultiHouseSurchargeJudgmentResponse> {
  const res = await surchargePOST(
    new NextRequest("http://localhost/api/calc/multi-house-surcharge-judgment", {
      method: "POST",
      headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify(buildMultiHouseSurchargeApiBody(f)),
    }),
  );
  const json = (await res.json()) as { data: MultiHouseSurchargeJudgmentResponse; error?: unknown };
  expect(res.status, JSON.stringify(json.error)).toBe(200);
  return json.data;
}
const suspensionBasis = (d: MultiHouseSurchargeJudgmentResponse) =>
  (d.headline!.narrative.steps.find((st) => st.id === "suspension") as { basis?: string[] } | undefined)?.basis ?? [];

describe("MS-04 메뉴 route — 1+권리 세대의 한시 유예 (M1·M2·M4·M9)", () => {
  it("M1 주택 1 + 분양권 1 → suspended · 다목 · §167의11①12호", async () => {
    const f = menuForm([], [presale("p1")]);
    expect(buildMultiHouseSurchargeApiBody(f).property.gracePeriod, "④ 실림").toBeTruthy();
    const d = await judge(f);
    expect(d.headline!.decisionStage).toBe("suspended");
    expect(d.rateImpact!.suspension?.basis).toBe("da");
    expect(d.rateImpact!.addonRate ?? 0).toBe(0);
    expect(suspensionBasis(d)).toEqual(["소득세법 시행령 §167의11①12호 다목"]);
  });

  it("M1 음성 짝 — 다목 사실을 넣지 않으면 중과 +20%p (유예는 입력이 있을 때만)", async () => {
    const d = await judge(menuForm([], [presale("p1")], null));
    expect(d.headline!.decisionStage).toBe("surcharged");
    expect(d.rateImpact!.addonRate).toBe(0.2);
  });

  it("M2 주택 1 + 조합원입주권 1(승계) → M1과 같은 결론", async () => {
    const d = await judge(menuForm([], [successor("r1")]));
    expect(d.headline!.decisionStage).toBe("suspended");
    expect(suspensionBasis(d)).toEqual(["소득세법 시행령 §167의11①12호 다목"]);
  });

  it("M4 2주택(대조) → suspended · §167의10①12의2 다목 (불변)", async () => {
    const d = await judge(menuForm([SEOCHO_ROW], []));
    expect(d.headline!.decisionStage).toBe("suspended");
    expect(suspensionBasis(d)).toEqual(["소득세법 시행령 §167의10①12의2 다목"]);
  });

  it("M9 2주택 + 분양권 1(합 3 대조) → suspended · §167의4③6의2 다목 (불변)", async () => {
    const d = await judge(menuForm([SEOCHO_ROW], [presale("p1")]));
    expect(d.headline!.decisionStage).toBe("suspended");
    expect(suspensionBasis(d)).toEqual(["소득세법 시행령 §167의4③6의2 다목"]);
  });
});

describe("MS-04 격자 — ⑤·④·⑧이 같은 불리언 (메뉴 · 계산기 토지 먼저 묶음)", () => {
  const emptyContract = { ...DA, contractDate: "" };
  const gridRows: Array<[string, Array<Record<string, unknown>>, Array<Record<string, unknown>>, boolean]> = [
    ["1+0", [], [], false],
    ["1+분양권", [], [presale("p1")], true],
    ["1+입주권(승계)", [], [successor("r1")], true],
    ["1+입주권 2 (M3 — route 결론 미고정)", [], [successor("r1"), successor("r2", "2023-05-01")], true],
    ["2+0", [SEOCHO_ROW], [], true],
    ["2+1", [SEOCHO_ROW], [presale("p1")], true],
    ["1+분양권(취득일 = 양도일)", [], [presale("p1", "2026-07-01")], false],
  ];
  it.each(gridRows)("메뉴 %s", (_n, houses, rights, expected) => {
    const f = menuForm(houses, rights, emptyContract);
    const view = withDerivedHouseCount(f) as unknown as TransferFormData;
    const five = gracePeriodInScope(view);
    const four = "gracePeriod" in buildMultiHouseSurchargeApiBody(f).property;
    const eight = collectGracePeriodIssues(view).some((i) => i.field === "gracePeriod.contractDate");
    expect([five, four, eight]).toEqual([expected, expected, expected]);
  });

  const HOUSE = { ...makeDefaultAsset(2), assetKind: "housing", acquisitionDate: "2015-01-01" };
  const LAND = { ...makeDefaultAsset(1), assetKind: "land", acquisitionDate: "2015-01-01" };
  it.each([
    ["2주택", "2", [] as unknown[]],
    ["1+분양권", "1", [presale("p1")]],
  ])("계산기 토지 먼저 함께 양도 묶음 · %s — 화면 인자(세대 기준 뷰) = 원래 폼 (D-8 · N-2)", (_n, count, rights) => {
    const f = {
      ...createDefaultTransferFormData(),
      transferDate: "2026-07-01",
      isOneHousehold: true,
      householdHousingCount: count,
      houses: count === "2" ? [{ id: "h1", acquisitionDate: "2016-01-01" }] : [],
      presaleRights: rights,
      assets: [LAND, HOUSE],
      gracePeriod: { ...DA, contractDate: "" },
    } as unknown as TransferFormData;
    const five = gracePeriodInScope(householdFactsFormView(f));
    const four = gracePeriodInScope(f);
    const eight = collectGracePeriodIssues(f).some((i) => i.field === "gracePeriod.contractDate");
    expect([five, four, eight]).toEqual([true, true, true]);
  });
});
