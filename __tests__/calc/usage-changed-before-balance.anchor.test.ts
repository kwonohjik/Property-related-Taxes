/**
 * 매매특약에 따라 잔금청산 전에 주택을 주택 외 용도(상가 등)로 용도변경한 양도 — 판정 메뉴 전용 (집행기준 89-154-3).
 *
 * 양도물건 판정 기준일: 계약일 < 2022-10-21 → 매매계약일 / 2022-10-21 ≤ 계약일 < 2025-02-28 → 양도일(기획재정부 재산세제과-1322)
 * / 2025-02-28 이후 계약 → 매매계약일(소득세법 시행령 §154① 괄호 · 대통령령 제35349호 부칙 제13조).
 * 계획서 `docs/01-plan/features/one-house-usage-change-before-balance.plan.md` C1~C9.
 */
import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { judge } from "./_one-house-pr11-helpers";
import { buildOneHouseExemptionApiBody } from "@/lib/calc/one-house-exemption-api";
import { toTransferFormPatch } from "@/lib/calc/one-house-judgment-handoff";
import { validateAllSteps } from "@/lib/calc/one-house-exemption-validate";
import { createInitialOneHouseJudgmentForm } from "@/lib/stores/one-house-judgment-form.types";
import { buildCaseForm, type RulingCase } from "./one-house-rulings/harness";
import { POST as SURCHARGE_POST } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { surchargeSimulationUnsupportedReason } from "@/lib/calc/surcharge-simulation-input";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";

const UNMET = "154-1-usage-changed-before-balance";

/** 2002.9.5. 취득 · 거주 0 · 강남(조정) — 2017.8.3. 이전 취득이라 보유 2년만으로 비과세인 사안(#46 anchor와 같은 시료). */
const j = (
  over: { contract?: string; on?: boolean; acq?: string; transfer?: string; price?: string; asset?: Record<string, unknown> } = {},
) =>
  judge({
    acq: over.acq ?? "2002-09-05",
    transfer: over.transfer ?? "2023-06-15",
    asset: over.asset,
    top: {
      ...(over.price ? { contractTotalPrice: over.price } : {}),
      usageChangedBeforeBalance: over.on ?? true,
      usageChangedBeforeBalanceContractDate: over.contract ?? "2023-02-15",
    },
  });

describe("판정 메뉴 — 잔금 전 용도변경 특약(1세대1주택 비과세)", () => {
  it("[UC-1] C3 — 2023.2.15. 계약 · 잔금 전 상가로 용도변경 · 2023.6.15. 잔금 → 비과세에서 과세로 + 적용 안 된 특례(재산세제과-1322)", async () => {
    const o = await j();
    expect(o.status).toBe(200);
    expect(o.isExempt).toBe(false);
    expect(o.isPartialExempt).toBe(false);
    expect(o.unmetExceptions).toContain(UNMET);
    expect(o.unmetReasons[UNMET].join(" ")).toContain("재산세제과-1322");
    expect(o.validationErrors).toEqual([]);
  }, 60_000);

  it("[UC-2] C1 — 토글을 끄면 종전대로 비과세", async () => {
    const o = await j({ on: false });
    expect(o.isExempt).toBe(true);
    expect(o.unmetExceptions).not.toContain(UNMET);
  }, 60_000);

  it("[UC-3] C2 경계 — 계약 2022.10.20.은 변화 없음(비과세) / 2022.10.21.(당일 포함)부터 과세", async () => {
    const before = await j({ contract: "2022-10-20" });
    expect(before.isExempt).toBe(true);
    expect(before.unmetExceptions).not.toContain(UNMET);
    const same = await j({ contract: "2022-10-21" });
    expect(same.isExempt).toBe(false);
    expect(same.unmetExceptions).toContain(UNMET);
  }, 60_000);

  it("[UC-4] C5 경계 — 계약 2025.2.27.은 과세 / 2025.2.28.(시행일 당일)부터 매매계약일 현재로 판정해 비과세", async () => {
    const last = await j({ contract: "2025-02-27", transfer: "2025-06-15" });
    expect(last.isExempt).toBe(false);
    expect(last.unmetExceptions).toContain(UNMET);
    const first = await j({ contract: "2025-02-28", transfer: "2025-06-15" });
    expect(first.isExempt).toBe(true);
    expect(first.unmetExceptions).not.toContain(UNMET);
  }, 60_000);

  it("[UC-5] C4 — 주택으로 봐도 과세(보유 2년 미만)면 사유를 붙이지 않는다", async () => {
    const o = await j({ acq: "2023-01-01", contract: "2023-02-15", transfer: "2023-06-15" });
    expect(o.isExempt).toBe(false);
    expect(o.unmetExceptions).not.toContain(UNMET);
  }, 60_000);

  it("[UC-6] 고가주택(15억) 부분과세도 과세로 — 토글을 끄면 부분과세", async () => {
    const off = await j({ on: false, price: "1500000000" });
    expect(off.isPartialExempt).toBe(true);
    const on = await j({ price: "1500000000" });
    expect(on.isExempt).toBe(false);
    expect(on.isPartialExempt).toBe(false);
    expect(on.unmetExceptions).toContain(UNMET);
  }, 60_000);
});

describe("⑧·④·계산기 인계", () => {
  const form = (patch: Record<string, unknown>, asset: Record<string, unknown> = { assetKind: "housing", acquisitionDate: "2002-09-05" }) =>
    buildCaseForm({
      id: "p", docNo: "-", docDate: "-", basis: "era", today: "2023-06-15", summary: "-", bucket: "match",
      form: {
        isOneHousehold: true, transferDate: "2023-06-15", contractTotalPrice: "900000000",
        asset,
        usageChangedBeforeBalance: true,
        ...patch,
      },
    });
  const issues = (f: ReturnType<typeof form>, severity: "error" | "warning", field: string) =>
    validateAllSteps(f).filter((e) => e.severity === severity && e.field === field);

  it("[UC-7] C6 — 조합원입주권 양도에는 칸이 없다: stale 선언은 본문에 싣지 않는다", () => {
    const f = form(
      { usageChangedBeforeBalanceContractDate: "2023-02-15" },
      { assetKind: "right_to_move_in", redevSubject: "right", acquisitionDate: "2002-09-05" },
    );
    expect(buildOneHouseExemptionApiBody(f)).not.toHaveProperty("usageChangedBeforeBalance");
  });

  it("[UC-8] ⑧ 오류 — 계약일 없음 / 양도일보다 뒤 → 차단, 정상 입력·토글 OFF는 통과", () => {
    const F = "usageChangedBeforeBalanceContractDate";
    expect(issues(form({ [F]: "" }), "error", F)).toHaveLength(1);
    expect(issues(form({ [F]: "2023-06-16" }), "error", F)).toHaveLength(1);
    expect(issues(form({ [F]: "2023-02-15" }), "error", F)).toHaveLength(0);
    expect(issues(form({ usageChangedBeforeBalance: false, [F]: "" }), "error", F)).toHaveLength(0);
  });

  it("[UC-9] ⑧ 오류 C7 — 멸실 특약과 동시 선언은 차단", () => {
    const f = form({
      usageChangedBeforeBalanceContractDate: "2023-02-15",
      demolishedBeforeBalance: true,
      demolishedBeforeBalanceContractDate: "2023-02-15",
    });
    expect(issues(f, "error", "usageChangedBeforeBalance")).toHaveLength(1);
  });

  it("[UC-10] ⑧ 경고 — 양도일 기준 구간 계약만 계산기 인계 경고, 그 밖 구간은 경고 없음", () => {
    const W = "usageChangedBeforeBalance";
    expect(issues(form({ usageChangedBeforeBalanceContractDate: "2023-02-15" }), "warning", W)).toHaveLength(1);
    expect(issues(form({ usageChangedBeforeBalanceContractDate: "2022-10-20" }), "warning", W)).toHaveLength(0);
  });

  it("[UC-11] 계산기 인계 patch에는 판정 메뉴 전용 키가 실리지 않는다", () => {
    const patch = toTransferFormPatch(form({ usageChangedBeforeBalanceContractDate: "2023-02-15" })) as Record<string, unknown>;
    expect(patch).not.toHaveProperty("usageChangedBeforeBalance");
    expect(patch).not.toHaveProperty("usageChangedBeforeBalanceContractDate");
  });

  it("[UC-12] ④ — 선언 시에만 본문에 싣고 초기 폼은 꺼짐", () => {
    const init = createInitialOneHouseJudgmentForm();
    expect(init.usageChangedBeforeBalance).toBe(false);
    expect(buildOneHouseExemptionApiBody(init)).not.toHaveProperty("usageChangedBeforeBalance");
    expect(buildOneHouseExemptionApiBody(form({ usageChangedBeforeBalanceContractDate: "2023-02-15" })))
      .toHaveProperty("usageChangedBeforeBalance", { contractDate: "2023-02-15" });
  });
});

describe("C8 다주택 중과 판정 메뉴", () => {
  const GANGNAM = "1168010100";
  const SEOCHO = "1165010100";
  /** #46 P-01 anchor의 시료 S0(2주택 중과) — 양도일 2026-11-02 */
  const s0 = (top: Record<string, unknown> = {}) =>
    buildCaseForm({
      id: "uc", docNo: "", docDate: "", basis: "current", today: "2026-10-23", summary: "", bucket: "match",
      form: {
        transferDate: "2026-11-02", contractTotalPrice: "1500000000", isOneHousehold: true, ...top,
        asset: {
          assetKind: "housing", acquisitionDate: "2015-01-01", regionCode: GANGNAM, standardPriceAtTransfer: "900000000",
          residencePeriodMonthsAsset: "60",
        },
        houses: [{ id: "sc", regionCode: SEOCHO, officialPrice: "800000000", acquisitionDate: "2014-01-01" }],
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
  const uc = (contract: string) => ({ usageChangedBeforeBalance: true, usageChangedBeforeBalanceContractDate: contract });

  it("[UC-13] 양도일 기준 구간 계약(2024-06-01) — 주택 양도가 아니라 범위 밖 · ⑤ 시뮬레이션도 화면에서 막는다", async () => {
    const f = s0(uc("2024-06-01"));
    const d = await post(f);
    expect(d.scope).toEqual({ supported: false, reason: "usage_changed_before_balance" });
    expect(d.headline).toBeUndefined();
    expect(d.simulation).toBeUndefined();
    expect(surchargeSimulationUnsupportedReason(f)).toContain("용도변경");
  }, 60_000);

  // SR1225-08 (결정 Q-6) — 뒤집음: 매매계약일 기준(§154① · §159의4)은 다주택 중과(§104⑦)의 규정이 아니다 — 2025-02-28 이후 계약도 양도일 현황 + 확인 필요
  it("[UC-14] 2025-02-28 이후 계약도 다주택 중과는 양도일 현황 — 범위 밖 + 정면 해석례 없음 확인 필요", async () => {
    const d = await post(s0(uc("2026-06-01")));
    expect(d.scope).toEqual({ supported: false, reason: "usage_changed_before_balance" });
    expect(d.notices.join(" ")).toContain("정면으로 정한 해석례를 찾지 못했습니다");
  }, 60_000);
});
