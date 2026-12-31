/**
 * SR1225-08 (결정 Q-6) — 잔금 전 용도변경 특약 × 다주택 중과 판정. 2025.2.28. 이후 계약도 양도일 현황(주택 아님)으로 판정한다.
 * 2025.2.28. 이후 계약의 매매계약일 기준은 영 §154①(1세대1주택) · §159의4(장기보유특별공제 표2)의 규정이고 §104⑦에는 그런 규정이 없다.
 * 재산세제과-1322(2022.10.21.)는 다주택 중과 판정도 양도일 현황으로 본다 — 2025.2.28. 이후 계약을 정면으로 정한 해석례는 없어 확인 필요를 단다.
 * 1세대1주택 판정 메뉴는 바꾸지 않는다(매매계약일 기준).
 *
 * 수정 전 관측: 계약 2026-06-01 · 2주택 → 판정 범위 안 · `multi_house_2`(UC-14).
 */
import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { judge } from "./_one-house-pr11-helpers";
import { buildCaseForm, type RulingCase } from "./one-house-rulings/harness";
import { POST as SURCHARGE_POST } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { surchargeSimulationUnsupportedReason } from "@/lib/calc/surcharge-simulation-input";
import { usageChangedFieldIssues } from "@/lib/calc/one-house-usage-changed";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";

const NO_RULING = "정면으로 정한 해석례를 찾지 못했습니다 — 확인이 필요합니다";
// 브라우저 확인(F2) — 판정 메뉴 ② 화면 경고다: 메뉴는 1세대1주택을 판정하지 않으므로 「판정했습니다」가 아니라 「판정합니다」, 계산기는 「양도세 계산기」로 적는다
const TWO_STANDARDS = "양도세 계산기 한 번으로는 두 기준을 함께 계산할 수 없습니다 — 1세대 1주택 비과세와 장기보유특별공제 표2는 매매계약일 현황으로, 다주택 중과는 양도일 현황으로 판정합니다.";
const COMMERCIAL = "「상업용건물·오피스텔」로 입력";

const s0 = (contract: string, extraHouses = 0) =>
  buildCaseForm({
    id: "uc", docNo: "", docDate: "", basis: "current", today: "2026-10-23", summary: "", bucket: "match",
    form: {
      transferDate: "2026-11-02", contractTotalPrice: "1500000000", isOneHousehold: true,
      usageChangedBeforeBalance: true, usageChangedBeforeBalanceContractDate: contract,
      asset: { assetKind: "housing", acquisitionDate: "2015-01-01", regionCode: "1168010100", standardPriceAtTransfer: "900000000", residencePeriodMonthsAsset: "60" },
      houses: [
        { id: "sc", regionCode: "1165010100", officialPrice: "800000000", acquisitionDate: "2014-01-01" },
        ...Array.from({ length: extraHouses }, (_, i) => ({ id: `x${i}`, regionCode: "1165010100", officialPrice: "800000000", acquisitionDate: "2013-01-01" })),
      ],
    },
  } as unknown as RulingCase);
const post = async (f: ReturnType<typeof s0>) => {
  const res = await SURCHARGE_POST(
    new NextRequest("http://localhost/api/calc/multi-house-surcharge-judgment", {
      method: "POST",
      headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify({ ...buildMultiHouseSurchargeApiBody(f), simulation: { acquisitionPrice: 500_000_000, expenses: 0 } }),
    }),
  );
  expect(res.status).toBe(200);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return ((await res.json()) as any).data;
};
const warn = (f: ReturnType<typeof s0>) => usageChangedFieldIssues(f, "surcharge").map((i) => i.message).join(" / ");

describe("SR1225-08 다주택 중과 판정 메뉴 — 2025.2.28. 이후 계약도 양도일 현황", () => {
  it.each([
    ["2025-02-28", 0],
    ["2026-06-01", 0],
    ["2026-06-01", 1],
  ])("F2-08-1: 계약 %s · 다른 주택 %i+1채 → 판정 범위 밖 + 확인 필요 + 계약 시기에 맞는 계산기 안내", async (contract, extra) => {
    const f = s0(contract, extra);
    const d = await post(f);
    expect(d.scope).toEqual({ supported: false, reason: "usage_changed_before_balance" });
    expect(d.notices.join(" ")).toContain(NO_RULING);
    expect(surchargeSimulationUnsupportedReason(f)).toContain("용도변경");
    expect(warn(f)).toContain(TWO_STANDARDS);
    expect(warn(f)).not.toContain(COMMERCIAL);
  }, 60_000);
  it("F2-08-2: 계약 2022-10-20 → 중과 그대로(매매계약일 현황) · 2022-10-21 / 2025-02-27 → 범위 밖 · 해석례 고지 없음", async () => {
    const before = await post(s0("2022-10-20"));
    expect(before.scope.supported).toBe(true);
    expect(before.headline.result.surchargeType).toBe("multi_house_2");
    for (const c of ["2022-10-21", "2025-02-27"]) {
      const f = s0(c);
      const d = await post(f);
      expect(d.scope).toEqual({ supported: false, reason: "usage_changed_before_balance" });
      expect(d.notices.join(" ")).not.toContain(NO_RULING);
      expect(warn(f)).toContain(COMMERCIAL);
    }
  }, 60_000);
  it("F2-08-3: 1세대1주택 판정 메뉴는 그대로 — 계약 2026-06-01은 매매계약일 현재 주택(비과세) · 경고 없음", async () => {
    const o = await judge({
      acq: "2002-09-05",
      transfer: "2026-07-01",
      top: { usageChangedBeforeBalance: true, usageChangedBeforeBalanceContractDate: "2026-06-01" },
    });
    expect(o.isExempt).toBe(true);
    expect(o.unmetExceptions).not.toContain("154-1-usage-changed-before-balance");
    const f = s0("2026-06-01");
    expect(usageChangedFieldIssues(f, "one_house")).toEqual([]);
  }, 60_000);
});
