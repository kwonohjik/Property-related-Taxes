/**
 * anchor — MHS2612-MS-23 · 소령 §167의3①4호 사원용 주택(10년 미만) 제공 상태 택일 (P-07-d).
 *
 * | # | 내용 |
 * |---|---|
 * | L1~L6 | leaf — 묻는 범위(0 < 기간 < 10) · 미입력 · 택일 모순 · 종료일 > 양도일 경계(= 양도일은 「종료」) · ④ payload |
 * | A1~A3 | ④ 변환 — 행·양도 주택이 같은 leaf · 「제공 중」이면 종료일 미전송 · 10년 이상은 상태 미전송(O-18) |
 * | V1~V4 | ⑧ — 계산기 행 · 판정 메뉴 행 · 양도 주택은 **판정 메뉴 ⑧에서만**(계산기 0건) |
 * | Z1~Z3 | ⑫ ↔ ⑧ 격자(행) · 양도 행 건너뛰기 · 종료일은 ⑭ 미매핑이라 200 |
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST as SINGLE } from "@/app/api/calc/transfer/route";
import { preloadTaxRates } from "@/lib/db/tax-rates";
import {
  employeeHousingEndAfterTransferIssue,
  employeeHousingUsageAsked,
  employeeHousingUsagePayload,
  employeeHousingUsageStatusConflict,
  employeeHousingUsageStatusIssue,
} from "@/lib/calc/employee-housing-usage-status";
import { houseSpecialUseIssue } from "@/lib/calc/house-row-required-issues";
import { buildHousesPayload, buildOtherHousesPayload } from "@/lib/calc/transfer-tax-api-houses";
import { collectStep1Issues } from "@/lib/calc/transfer-tax-validate-step1";
import { validateAllSurchargeSteps } from "@/lib/calc/multi-house-surcharge-validate";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { HouseEntry, TransferFormData } from "@/lib/stores/calc-wizard-store";
import { createInitialOneHouseJudgmentForm, type OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { makeHouse } from "./one-house-rulings/harness";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

const TD = "2024-06-01";
const emp = (over: Record<string, unknown> = {}) => ({ isEmployeeHousing: true, freeProvisionYears: "3", ...over });

describe("MS23 leaf", () => {
  it("L1 묻는 범위 — 0 < 기간 < 10 (문자열·숫자 모두), 10년·0년·꺼짐은 묻지 않는다", () => {
    expect(employeeHousingUsageAsked(emp())).toBe(true);
    expect(employeeHousingUsageAsked({ isEmployeeHousing: true, freeProvisionYears: 9.99 })).toBe(true);
    expect(employeeHousingUsageAsked({ isEmployeeHousing: true, freeProvisionYears: "10" })).toBe(false);
    expect(employeeHousingUsageAsked({ isEmployeeHousing: true, freeProvisionYears: "12" })).toBe(false);
    expect(employeeHousingUsageAsked({ isEmployeeHousing: true, freeProvisionYears: "0" })).toBe(false);
    expect(employeeHousingUsageAsked({ isEmployeeHousing: true })).toBe(false);
    expect(employeeHousingUsageAsked({ isEmployeeHousing: false, freeProvisionYears: "3" })).toBe(false);
  });
  it("L2 미입력(「모름」)이면 막고, 선택 또는 종료일이면 통과", () => {
    expect(employeeHousingUsageStatusIssue(emp())?.field).toBe("employeeHousingEndDate");
    expect(employeeHousingUsageStatusIssue(emp({ employeeHousingInUse: true }))).toBeNull();
    expect(employeeHousingUsageStatusIssue(emp({ employeeHousingEndDate: "2020-01-01" }))).toBeNull();
    expect(employeeHousingUsageStatusIssue({ isEmployeeHousing: true, freeProvisionYears: "12" })).toBeNull();
  });
  it("L3 택일 모순(⑫ 전용)", () => {
    expect(employeeHousingUsageStatusConflict(emp({ employeeHousingInUse: true, employeeHousingEndDate: "2020-01-01" }))).not.toBeNull();
    expect(employeeHousingUsageStatusConflict(emp({ employeeHousingInUse: true }))).toBeNull();
  });
  it("L4 종료일 > 양도일만 막는다 — 같은 날은 「종료」로 받는다(P-07-V16)", () => {
    expect(employeeHousingEndAfterTransferIssue(emp({ employeeHousingEndDate: "2024-06-02" }), TD)).not.toBeNull();
    expect(employeeHousingEndAfterTransferIssue(emp({ employeeHousingEndDate: TD }), TD)).toBeNull();
    expect(employeeHousingEndAfterTransferIssue(emp({ employeeHousingEndDate: "2024-05-31" }), TD)).toBeNull();
    expect(employeeHousingEndAfterTransferIssue(emp({ employeeHousingEndDate: "2024-06-02" }), undefined)).toBeNull();
  });
  it("L5 ④ payload — 제공 중이면 종료일 미전송 · 10년 이상·꺼짐은 빈 객체", () => {
    expect(employeeHousingUsagePayload(emp({ employeeHousingInUse: true, employeeHousingEndDate: "2020-01-01" }))).toEqual({ employeeHousingInUse: true });
    expect(employeeHousingUsagePayload(emp({ employeeHousingEndDate: "2020-01-01" }))).toEqual({ employeeHousingEndDate: "2020-01-01" });
    expect(employeeHousingUsagePayload(emp())).toEqual({});
    expect(employeeHousingUsagePayload({ isEmployeeHousing: true, freeProvisionYears: "12", employeeHousingInUse: true })).toEqual({});
  });
});

const row = (over: Partial<HouseEntry> = {}) =>
  makeHouse("h1", { region: "capital", acquisitionDate: "2018-01-01", officialPrice: "300000000", ...over });
function calcForm(over: Partial<TransferFormData> = {}): TransferFormData {
  const f = createDefaultTransferFormData();
  f.assets[0] = { ...f.assets[0], assetKind: "housing", acquisitionDate: "2015-01-01" };
  return { ...f, transferDate: TD, filingDate: "2024-08-31", householdHousingCount: "3", ...over };
}

describe("MS23 ④ 변환", () => {
  it("A1 명부 행 — 제공 중 / 종료일 / 10년 이상", () => {
    const [a, b, c] = buildOtherHousesPayload([
      row({ isEmployeeHousing: true, freeProvisionYears: "3", employeeHousingInUse: true, employeeHousingEndDate: "2020-01-01" }),
      row({ isEmployeeHousing: true, freeProvisionYears: "3", employeeHousingEndDate: "2020-01-01" }),
      row({ isEmployeeHousing: true, freeProvisionYears: "12", employeeHousingInUse: true }),
    ]) as Record<string, unknown>[];
    expect([a.employeeHousingInUse, a.employeeHousingEndDate]).toEqual([true, undefined]);
    expect([b.employeeHousingInUse, b.employeeHousingEndDate]).toEqual([undefined, "2020-01-01"]);
    expect([c.freeProvisionYears, c.employeeHousingInUse]).toEqual([12, undefined]);
  });
  it("A2 양도 주택도 같은 leaf", () => {
    const f = calcForm({ houses: [row()], sellingHouseExclusion: emp({ employeeHousingInUse: true }) });
    const [selling] = buildHousesPayload(f.assets[0], f.houses ?? [], 0, f.sellingHouseExclusion, f.transferDate) as Record<string, unknown>[];
    expect(selling).toMatchObject({ id: "selling", isEmployeeHousing: true, freeProvisionYears: 3, employeeHousingInUse: true });
  });
});

describe("MS23 ⑧", () => {
  it("V1 계산기 명부 행 — 상태 없음·종료일 > 양도일 차단 · 제공 중/종료일 통과", () => {
    const msgs = (r: Partial<HouseEntry>) => collectStep1Issues(calcForm({ houses: [row(r)] })).map((i) => i.message);
    const base = { isEmployeeHousing: true, freeProvisionYears: "3" };
    expect(msgs(base).some((m) => /사원용 주택: 무상 제공을 그만둔 날/.test(m))).toBe(true);
    expect(msgs({ ...base, employeeHousingEndDate: "2024-07-01" }).some((m) => /그만둔 날이 양도일 뒤/.test(m))).toBe(true);
    expect(msgs({ ...base, employeeHousingInUse: true }).some((m) => /사원용 주택:/.test(m))).toBe(false);
    expect(msgs({ ...base, employeeHousingEndDate: "2024-01-01" }).some((m) => /사원용 주택:/.test(m))).toBe(false);
    expect(msgs({ isEmployeeHousing: true, freeProvisionYears: "12" }).some((m) => /사원용 주택:/.test(m))).toBe(false);
  });
  it("V2 houseSpecialUseIssue — 양도일 인자가 없으면 순서 검사만 건너뛴다", () => {
    const r = row({ isEmployeeHousing: true, freeProvisionYears: "3", employeeHousingEndDate: "2099-01-01" });
    expect(houseSpecialUseIssue(r)).toBeNull();
    expect(houseSpecialUseIssue(r, TD)?.field).toBe("employeeHousingEndDate");
  });
  it("V3 계산기 양도 주택 — 상태가 비어도 ⑧ 0건(칸이 없다)", () => {
    const issues = collectStep1Issues(calcForm({ houses: [row()], sellingHouseExclusion: emp() }));
    expect(issues.some((i) => /employeeHousing/.test(i.field ?? ""))).toBe(false);
  });
  it("V4 판정 메뉴 양도 주택 — 상태 없음 · 종료일 > 양도일 차단, 제공 중 통과", () => {
    const f = createInitialOneHouseJudgmentForm();
    const mk = (se: Record<string, unknown>) =>
      ({
        ...f,
        isOneHousehold: false,
        transferDate: TD,
        assets: [{ ...f.assets[0], assetKind: "housing", acquisitionDate: "2015-01-01" }],
        houses: [row()],
        sellingHouseExclusion: se,
      }) as unknown as OneHouseJudgmentFormData;
    const fields = (se: Record<string, unknown>) =>
      Object.values(validateAllSurchargeSteps(mk(se))).flat().filter((e) => e.field === "sellingHouseExclusion.employeeHousingEndDate");
    expect(fields(emp())).toHaveLength(1);
    expect(fields(emp({ employeeHousingEndDate: "2024-07-01" }))).toHaveLength(1);
    expect(fields(emp({ employeeHousingInUse: true }))).toHaveLength(0);
    expect(fields(emp({ employeeHousingEndDate: "2024-01-01" }))).toHaveLength(0);
  });
});

const BASE = {
  propertyType: "housing",
  transferPrice: 800_000_000,
  transferDate: TD,
  acquisitionPrice: 300_000_000,
  acquisitionDate: "2003-01-15",
  expenses: 0,
  useEstimatedAcquisition: false,
  householdHousingCount: 2,
  isRegulatedArea: false,
  wasRegulatedAtAcquisition: false,
  isUnregistered: false,
  isNonBusinessLand: false,
  isOneHousehold: false,
  residencePeriodMonths: 0,
  annualBasicDeductionUsed: 0,
  sellingHouseId: "selling",
};
const ROW = { region: "capital", acquisitionDate: "2018-01-01", officialPrice: 300_000_000, isInherited: false, isLongTermRental: false };
async function post(body: unknown) {
  const res = await SINGLE(
    new NextRequest("http://localhost/api/calc/transfer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  const json = (await res.json()) as { error?: { fieldErrors?: Record<string, unknown> } };
  return { status: res.status, paths: Object.keys(json.error?.fieldErrors ?? {}) };
}
const withRow = (over: Record<string, unknown>) => ({
  ...BASE,
  houses: [{ ...ROW, id: "selling" }, { ...ROW, id: "h1", isEmployeeHousing: true, freeProvisionYears: 3, ...over }, { ...ROW, id: "h2" }],
});

describe("MS23 ⑫ (⑧ 거울)", () => {
  it("Z1 격자 — ⑧ houseSpecialUseIssue 차단 ⇔ ⑫ 400 (명부 행)", async () => {
    const cases: Array<[Record<string, unknown>, Partial<HouseEntry>]> = [
      [{}, {}],
      [{ employeeHousingInUse: true }, { employeeHousingInUse: true }],
      [{ employeeHousingEndDate: "2024-01-01" }, { employeeHousingEndDate: "2024-01-01" }],
      [{ employeeHousingEndDate: TD }, { employeeHousingEndDate: TD }],
      [{ employeeHousingEndDate: "2024-06-02" }, { employeeHousingEndDate: "2024-06-02" }],
      [{ freeProvisionYears: 12 }, { freeProvisionYears: "12" }],
    ];
    for (const [wire, form] of cases) {
      const blocked8 = houseSpecialUseIssue(row({ isEmployeeHousing: true, freeProvisionYears: "3", ...form }), TD) !== null;
      const r = await post(withRow(wire));
      expect(r.status === 400, JSON.stringify([wire, r])).toBe(blocked8);
      if (blocked8) expect(r.paths).toContain("houses.1.employeeHousingEndDate");
    }
  });
  it("Z2 택일 모순은 400(⑫ 전용)", async () => {
    const r = await post(withRow({ employeeHousingInUse: true, employeeHousingEndDate: "2024-01-01" }));
    expect(r.status).toBe(400);
    expect(r.paths).toContain("houses.1.employeeHousingEndDate");
  });
  it("Z3 양도 행(sellingHouseId)은 건너뛴다 — 같은 값이 다른 행이면 400", async () => {
    const sel = { ...ROW, id: "selling", isEmployeeHousing: true, freeProvisionYears: 3 };
    const ok = await post({ ...BASE, houses: [sel, { ...ROW, id: "h1" }, { ...ROW, id: "h2" }] });
    expect(ok.status).toBe(200);
    const ok2 = await post({ ...BASE, houses: [{ ...sel, employeeHousingEndDate: "2024-12-31" }, { ...ROW, id: "h1" }, { ...ROW, id: "h2" }] });
    expect(ok2.status).toBe(200);
    expect((await post(withRow({}))).status).toBe(400);
  });
});
