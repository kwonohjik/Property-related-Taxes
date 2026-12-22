// 의제취득일(1985.1.1.) 전 상속·증여 취득 주택의 거주기간 (계획서 pre-deemed-inherit-gift-residence.plan.md — Q-1·Q-2·Q-3 A)
//
// 부칙(법률 제4803호) 제8조는 취득 원인을 가리지 않는다 — 상속개시일·증여일(영 §162①5호)이 1984.12.31. 이전이면 1985.1.1. 취득으로 본다.
// 칸 값(상속개시일·증여일)은 그대로 두고 거주 개월만 1985.1.1.부터 센다. 개월 직접 입력은 자를 수 없어 상한만 그날부터로 늦춘다.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

// route를 먼저 import해야 스키마 모듈 순환 초기화(TDZ)가 정상 순서로 풀린다.
import { POST } from "@/app/api/calc/transfer/route";
import { preloadTaxRates, loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { createInitialOneHouseJudgmentForm } from "@/lib/stores/one-house-judgment-form.types";
import { buildOneHouseExemptionApiBody } from "@/lib/calc/one-house-exemption-api";
import { validateAllSteps } from "@/lib/calc/one-house-exemption-validate";
import { toTransferFormPatch } from "@/lib/calc/one-house-judgment-handoff";
import { residenceMonthsOverflowIssue } from "@/lib/api/transfer-tax-schema-household-refines";
import { preDeemedResidenceStart } from "@/lib/stores/calc-wizard-asset-residence";
import { preDeemedResidenceCapStart } from "@/lib/stores/calc-wizard-asset-residence";
import { withTestAddress } from "@/__tests__/fixtures/transfer-test-address";

const TRANSFER = "2026-02-19";
type Cause = "purchase" | "inheritance" | "gift" | "carryover_gift";
type Period = { moveInDate: string; moveOutDate: string };
type CalcForm = ReturnType<typeof createDefaultTransferFormData>;
type JudgmentForm = ReturnType<typeof createInitialOneHouseJudgmentForm>;

/** 계산기 — 칸은 실제 날짜(상속개시일·증여일은 계산기도 클램프하지 않는다) · 환산 */
function calcForm(cause: Cause, acq: string, residence: Period[] | { direct: string }): CalcForm {
  const f = withTestAddress(createDefaultTransferFormData());
  f.transferDate = TRANSFER;
  f.contractTotalPrice = "2800000000";
  f.isOneHousehold = true;
  f.householdHousingCount = "1";
  Object.assign(f.assets[0], {
    assetKind: "housing", acquisitionCause: cause, acquisitionDate: acq, useEstimatedAcquisition: true,
    standardPriceAtAcq: "57000000", standardPriceAtTransfer: "1334000000", actualSalePrice: "2800000000",
    // 상속은 피상속인 취득일 없이는 route가 400 — 거주 축과 무관한 필수 사실
    ...(cause === "inheritance" ? { decedentAcquisitionDate: "1975-01-01" } : {}),
    ...(Array.isArray(residence)
      ? { residenceInputMode: "interval", residencePeriods: residence }
      : { residenceInputMode: "direct", residencePeriods: [], residencePeriodMonthsAsset: residence.direct }),
  });
  return f;
}

function judgmentForm(cause: Cause, acq: string, residence: Period[] | { direct: string }): JudgmentForm {
  const f = withTestAddress(createInitialOneHouseJudgmentForm() as never) as JudgmentForm;
  f.transferDate = TRANSFER;
  f.contractTotalPrice = "2800000000";
  f.isOneHousehold = true;
  Object.assign(f.assets[0], {
    assetKind: "housing", acquisitionCause: cause, acquisitionDate: acq, actualSalePrice: "2800000000",
    ...(Array.isArray(residence)
      ? { residenceInputMode: "interval", residencePeriods: residence }
      : { residenceInputMode: "direct", residencePeriods: [], residencePeriodMonthsAsset: residence.direct }),
  });
  return f;
}

const full = (acq: string): Period[] => [{ moveInDate: acq, moveOutDate: TRANSFER }];
const SHORT: Period[] = [{ moveInDate: "1983-06-15", moveOutDate: "1986-06-30" }];
const residenceMsgs = (msgs: string[]) => msgs.filter((m) => m.includes("거주 구간") || m.includes("거주기간"));
const calcResidenceMsgs = (f: CalcForm) => residenceMsgs([0, 1].flatMap((s) => collectStepIssues(s, f).map((i) => i.message)));
const judgmentResidenceMsgs = (f: JudgmentForm) => residenceMsgs(validateAllSteps(f).map((e) => e.message));
const DEEMED_493 = "의제취득일(1985-01-01)부터 양도일까지의 493개월을 넘습니다";

async function post(body: Record<string, unknown>) {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  );
  const json = (await res.json()) as { data?: { result: { totalTax: number; longTermHoldingRate: number } } };
  return { status: res.status, result: json.data?.result };
}

describe("술어 — 상속·증여 (Q-1 A)", () => {
  it("상속·증여 1983 → 1985-01-01", () => {
    expect(preDeemedResidenceStart({ acquisitionDate: "1983-06-15", acquisitionCause: "inheritance" })).toBe("1985-01-01");
    expect(preDeemedResidenceStart({ acquisitionDate: "1983-06-15", acquisitionCause: "gift" })).toBe("1985-01-01");
  });
  it("셀 5 — 상속 1990 · 이월과세 증여 1983 → 해당 없음(회귀 0 · C-5 범위 밖)", () => {
    expect(preDeemedResidenceStart({ acquisitionDate: "1990-03-01", acquisitionCause: "inheritance" })).toBeUndefined();
    expect(preDeemedResidenceStart({ acquisitionDate: "1983-06-15", acquisitionCause: "carryover_gift" })).toBeUndefined();
  });
  it("상한 기산일 — 늦은 날만 바꾼다", () => {
    expect(preDeemedResidenceCapStart("1983-06-15", { acquisitionDate: "1983-06-15", acquisitionCause: "gift" })).toEqual({ start: "1985-01-01", deemed: true });
    // 계산기 매매 모양(칸 1985-01-01 + 보존) — 기준일이 이미 그날이다
    expect(preDeemedResidenceCapStart("1985-01-01", { acquisitionDate: "1985-01-01", preDeemedOriginalAcquisitionDate: "1983-06-15" })).toEqual({ start: "1985-01-01", deemed: false });
    expect(preDeemedResidenceCapStart("2015-07-21", { acquisitionDate: "2015-07-21", acquisitionCause: "inheritance" })).toEqual({ start: "2015-07-21", deemed: false });
  });
});

describe("계산기 ④ → route (P4 시료)", () => {
  beforeEach(() => {
    vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
  });

  it("셀 1 — 상속 1983 · 거주 1983-06-15~1986-06-30 → body 18(종전 36) · 장특 30% · 총세액 456,601,163(같은 사실의 매매와 같다)", async () => {
    const f = calcForm("inheritance", "1983-06-15", SHORT);
    expect(calcResidenceMsgs(f)).toEqual([]);
    const body = buildTransferTaxRequestBody(f) as Record<string, unknown>;
    expect(body.residencePeriodMonths).toBe(18);
    expect(body.acquisitionDate).toBe("1983-06-15");
    const r = await post(body);
    expect(r.status).toBe(200);
    expect(r.result?.longTermHoldingRate).toBe(0.3);
    expect(r.result?.totalTax).toBe(456_601_163);
  });

  it("셀 2 — 증여 1983 · 같은 거주 → body 18", () => {
    expect((buildTransferTaxRequestBody(calcForm("gift", "1983-06-15", SHORT)) as Record<string, unknown>).residencePeriodMonths).toBe(18);
  });

  it("셀 5b — 상속 1990 · 거주 1990-03-01~ → 자르지 않는다", () => {
    const body = buildTransferTaxRequestBody(calcForm("inheritance", "1990-03-01", full("1990-03-01"))) as Record<string, unknown>;
    expect(body.residencePeriodMonths).toBe(431);
  });
});

describe("판정 메뉴 ④ · 넘기기", () => {
  it("셀 3 — 증여 1983 · 거주 1983-06-15~ → body 493(종전 512) · 칸 원값", () => {
    const b = buildOneHouseExemptionApiBody(judgmentForm("gift", "1983-06-15", full("1983-06-15"))) as Record<string, unknown>;
    expect(b.residencePeriodMonths).toBe(493);
    expect(b.acquisitionDate).toBe("1983-06-15");
  });

  it.each(["inheritance", "gift"] as const)("셀 4 — %s 1983 넘기기 → 칸 원값 · 보존 키 없음 · 계산기 body 493", (cause) => {
    const patch = toTransferFormPatch(judgmentForm(cause, "1983-06-15", full("1983-06-15")));
    const c = { ...withTestAddress(createDefaultTransferFormData()), ...patch } as CalcForm;
    const a = c.assets[0];
    expect(a.acquisitionDate).toBe("1983-06-15");
    expect(a.preDeemedOriginalAcquisitionDate ?? "").toBe("");
    Object.assign(a, { useEstimatedAcquisition: true, standardPriceAtAcq: "57000000", standardPriceAtTransfer: "1334000000" });
    expect((buildTransferTaxRequestBody(c) as Record<string, unknown>).residencePeriodMonths).toBe(493);
  });
});

describe("개월 직접 입력 상한 (Q-3 A)", () => {
  it.each([
    ["판정 · 매매", () => judgmentResidenceMsgs(judgmentForm("purchase", "1983-06-15", { direct: "512" }))],
    ["판정 · 상속", () => judgmentResidenceMsgs(judgmentForm("inheritance", "1983-06-15", { direct: "512" }))],
    ["계산기 · 상속", () => calcResidenceMsgs(calcForm("inheritance", "1983-06-15", { direct: "512" }))],
    ["계산기 · 증여", () => calcResidenceMsgs(calcForm("gift", "1983-06-15", { direct: "512" }))],
  ])("셀 6 — %s 1983 · 512개월 → ⑧ 의제취득일 상한 오류(종전 통과)", (_label, run) => {
    const msgs = run();
    expect(msgs).toHaveLength(1);
    expect(msgs[0]).toContain(DEEMED_493);
  });

  it.each([
    ["판정 · 매매", () => judgmentResidenceMsgs(judgmentForm("purchase", "1983-06-15", { direct: "493" }))],
    ["판정 · 상속", () => judgmentResidenceMsgs(judgmentForm("inheritance", "1983-06-15", { direct: "493" }))],
    ["계산기 · 상속", () => calcResidenceMsgs(calcForm("inheritance", "1983-06-15", { direct: "493" }))],
  ])("셀 7 — %s 1983 · 493개월 → 통과", (_label, run) => {
    expect(run()).toEqual([]);
  });

  it("셀 6 ⑫ — 계산기 상속·증여 body 512 → Zod 상한 오류 · 493 → 통과", () => {
    for (const cause of ["inheritance", "gift"] as const) {
      const body = buildTransferTaxRequestBody(calcForm(cause, "1983-06-15", { direct: "512" })) as Record<string, unknown>;
      expect(body.residencePeriodMonths).toBe(512);
      expect(residenceMonthsOverflowIssue(body as never)).toContain(DEEMED_493);
      expect(residenceMonthsOverflowIssue({ ...body, residencePeriodMonths: 493 } as never)).toBeNull();
    }
  });

  it("회귀 — 계산기 매매 모양(칸 1985-01-01 + 보존) 512 → 종전과 같은 의제취득일 문구 · 상속 1990 상한은 그대로", () => {
    const f = calcForm("purchase", "1985-01-01", { direct: "512" });
    f.assets[0].preDeemedOriginalAcquisitionDate = "1983-06-15";
    expect(calcResidenceMsgs(f)[0]).toContain(DEEMED_493);
    const later = calcForm("inheritance", "1990-03-01", { direct: "432" });
    expect(calcResidenceMsgs(later)[0]).toContain("취득일(1990-03-01)부터 양도일까지의 431개월을 넘습니다");
  });
});
