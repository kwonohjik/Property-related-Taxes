/**
 * anchor — 다주택 중과 리뷰 후속: 옛 기록의 **세대 단위** §155⑧ 값(`unavoidableOutsideCapitalSpecial`)에 사유 해소일이 없는 세대.
 *
 * ⑫는 해소일과 「양도일 현재 미해소」 중 하나를 요구하는데(세대 단위 값에는 「미해소」 칸이 없다) ⑧은 명부 행만 봐서,
 * 검증 0건인 폼이 route 400이 됐다. ⑧이 먼저 잡고, 고칠 방법(명부 행에서 다시 지정 · 선언 삭제)을 말한다.
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
}));

import { POST as CALC_POST } from "@/app/api/calc/transfer/route";
import { POST as JUDGE_POST } from "@/app/api/calc/one-house-exemption/route";
import { mkForm, row, blockedFields } from "./_helpers/sr1225-card-only-forms";
import type { Obj } from "./_helpers/sr1225-card-only-forms";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { buildOneHouseExemptionApiBody } from "@/lib/calc/one-house-exemption-api";
import { validateStepByIndex } from "@/lib/calc/one-house-exemption-validate";
import { validateSurchargeStepByIndex } from "@/lib/calc/multi-house-surcharge-validate";
import { createInitialOneHouseJudgmentForm } from "@/lib/stores/one-house-judgment-form.types";
import type { OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";

const FIELD = "unavoidableOutsideCapitalSpecial";
const LEGACY: Obj = { unavoidableOutsideCapitalSpecial: true, unavoidableOutsideCapitalReason: "work", unavoidableOutsideCapitalResolvedDate: "" };
const BUSAN = "2635010500";

const of = (form: Obj = {}, houses: Obj[] = [row("h1", { region: "non_capital", regionCode: BUSAN })]) =>
  mkForm({ houses, form: { isRegulatedArea: false, ...LEGACY, ...form } });
const menuForm = (f: TransferFormData): OneHouseJudgmentFormData =>
  ({ ...createInitialOneHouseJudgmentForm(), ...f }) as unknown as OneHouseJudgmentFormData;

async function statusOf(post: typeof CALC_POST, body: unknown) {
  const res = await post(
    new NextRequest("http://localhost/api/calc/x", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  );
  return res.status;
}
const fields = (errs: { field: string }[]) => errs.map((e) => e.field).filter((x) => x === FIELD);

describe("옛 세대 단위 §155⑧ 값 — 해소일이 없으면 ⑧이 ⑫와 같이 막는다", () => {
  it("계산기 · 1주택 판정 메뉴 · 다주택 중과 판정 메뉴", async () => {
    const f = of();
    expect(await statusOf(CALC_POST, buildTransferTaxRequestBody(f)), "⑫").toBe(400);
    expect(await statusOf(JUDGE_POST, buildOneHouseExemptionApiBody(menuForm(f))), "⑫ 판정").toBe(400);
    expect(blockedFields(f), "⑧ 계산기").toContain(FIELD);
    expect(fields(validateStepByIndex(menuForm(f), 2))).toEqual([FIELD]);
    expect(fields(validateSurchargeStepByIndex(menuForm(f), 2))).toEqual([FIELD]);
  });

  it("대조 — 해소일이 있으면 통과", async () => {
    const f = of({ unavoidableOutsideCapitalResolvedDate: "2025-01-01" });
    expect(blockedFields(f)).not.toContain(FIELD);
    expect(fields(validateStepByIndex(menuForm(f), 2))).toEqual([]);
    expect(await statusOf(CALC_POST, buildTransferTaxRequestBody(f))).toBe(200);
  });

  it("대조 — 명부 행에서 다시 지정하면 행이 정본이라 통과(세대 단위 값은 읽지 않는다)", async () => {
    const designated = row("h1", {
      region: "non_capital", regionCode: BUSAN, oneHouseUnavoidableOutsideCapital: true,
      unavoidableOutsideCapitalReason: "work", unavoidableOutsideCapitalUnresolved: true,
    });
    const f = of({}, [designated]);
    expect(blockedFields(f)).not.toContain(FIELD);
    expect(fields(validateStepByIndex(menuForm(f), 2))).toEqual([]);
    expect(await statusOf(CALC_POST, buildTransferTaxRequestBody(f))).toBe(200);
  });

  it("대조 — 선언을 지우면 통과 · 토지 양도는 싣지 않으므로 묻지 않는다", async () => {
    expect(blockedFields(of({ unavoidableOutsideCapitalSpecial: false }))).not.toContain(FIELD);
    const land = of();
    land.assets = [{ ...land.assets[0], assetKind: "land" }];
    expect(blockedFields(land)).not.toContain(FIELD);
    expect((buildTransferTaxRequestBody(land) as { unavoidableOutsideCapitalHouse?: unknown }).unavoidableOutsideCapitalHouse).toBeUndefined();
  });
});
