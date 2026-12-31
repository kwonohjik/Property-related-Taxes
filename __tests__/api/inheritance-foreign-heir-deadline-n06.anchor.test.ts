/**
 * 상속세 신고기한 9개월 — 외국에 주소를 둔 상속인 (별지 제9호 리뷰 묶음 H · N-06, 사용자 결정 Q-1 = 토글 1개)
 *
 * 법령·회신(2026-12-25 KoreanLaw MCP 본문):
 *  - 상증법 §67④ 「피상속인이나 상속인이 외국에 주소를 둔 경우에는 제1항의 기간을 9개월로 한다.」
 *  - 사전-2026-법규재산-0134 「상속개시일 당시 외국에 주소를 둔 상속인이 있는 경우 … 9개월로 연장되는 것」
 *  - 서면-2025-법규재산-0574 — 상속을 포기한 상속인이 외국에 있어도 같다. 같은 회신에 실린 기본통칙 67-0…1:
 *    2024.3.15. 이후 상속개시분은 「외국에 주소를 둔 상속인이 있는 경우」, 그 전은 「상속인 전원이 외국에 주소를 둔 경우」.
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST } from "@/app/api/calc/inheritance/route";
import { callInheritanceTaxAPI } from "@/lib/calc/inheritance-api";
import {
  asksAllHeirsAbroad,
  foreignAddressHeirDescription,
  getInheritanceFilingDueDates,
  inheritanceFilingAddressOf,
  type ForeignAddressHeirAnswer,
} from "@/lib/calc/inheritance-gift-filing-deadline";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { buildFilingForm9Data } from "@/lib/calc/filing-form-9-data";
import type { Heir, InheritanceTaxInput, InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

const KID = { id: "k", relation: "child", name: "딸", birthDate: "1970-05-05" } as Heir;
const D = "2026-02-20";
const address = (foreignAddressHeir: boolean | undefined, decedentType: "resident" | "non_resident" = "resident") => ({ decedentType, foreignAddressHeir });

/** 화면이 만드는 엔진 입력(④) — 딸 단독, 현금 15억. 신고기한은 화면과 같은 헬퍼로 넣는다 */
function input(over: Partial<InheritanceTaxInput> & { deduction?: object } = {}): InheritanceTaxInput {
  const { deduction, ...rest } = over;
  return {
    decedentType: "resident", deathDate: D, heirs: [KID], preGiftsWithin10Years: [],
    estateItems: [{ id: "e", category: "cash", name: "현금", marketValue: 1_500_000_000, heirAllocations: [{ heirId: "k", amount: 1_500_000_000 }] }],
    funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    deductionInput: { heirs: [KID], ...deduction }, creditInput: { isFiledOnTime: true }, ...rest,
  } as InheritanceTaxInput;
}
/** ④⑬ 본문 조립 → ⑫⑭ 라우트까지 실제 경로 */
async function calc(i: InheritanceTaxInput): Promise<InheritanceTaxResult> {
  vi.stubGlobal("fetch", (_url: string, init: RequestInit) =>
    POST(new NextRequest("http://localhost/api/calc/inheritance", { method: "POST", headers: { "Content-Type": "application/json" }, body: init.body as string })));
  try {
    const res = await callInheritanceTaxAPI(i);
    expect(res.status, JSON.stringify(res.data).slice(0, 400)).toBe(200);
    return (res.data as { result: InheritanceTaxResult }).result;
  } finally {
    vi.unstubAllGlobals();
  }
}

describe("신고기한", () => {
  it("외국 주소 상속인이 있으면 9개월, 없으면 6개월 · 비거주자 피상속인은 그대로 9개월", () => {
    expect(getInheritanceFilingDueDates(D, address(true)).filing).toBe("2026-11-30");
    expect(getInheritanceFilingDueDates(D, address(false)).filing).toBe("2026-08-31");
    expect(getInheritanceFilingDueDates(D, address(undefined)).filing).toBe("2026-08-31");
    expect(getInheritanceFilingDueDates(D, address(false, "non_resident")).filing).toBe("2026-11-30");
  });
  it("2009.1.1. 전 상속개시는 구법대로 상속개시일부터 9월", () => {
    expect(getInheritanceFilingDueDates("2008-06-10", address(true)).filing).toBe("2009-03-10");
  });
});

describe("가산세·신고세액공제 — 2026-10-20 신고", () => {
  const late = (foreignAddressHeir: boolean) =>
    input({
      foreignAddressHeir,
      creditInput: { isFiledOnTime: false } as never,
      filingPenalty: {
        filingStatus: "late", actualFilingDate: "2026-10-20",
        statutoryDeadline: getInheritanceFilingDueDates(D, address(foreignAddressHeir)).filing,
      } as never,
    });
  it("토글이 꺼지면 종전대로 기한후신고 가산세, 켜면 「기한 안」이라 막는다", async () => {
    const r = await calc(late(false));
    expect(r.underreportPenalty).toBeGreaterThan(0);
    expect(validateInheritanceTaxInput(late(false))).toBeNull();
    expect(validateInheritanceTaxInput(late(true))).toContain("2026-11-30");
  });
  it("켜고 기한 내 신고로 고르면 가산세 0·신고세액공제 3%", async () => {
    const r = await calc(input({ foreignAddressHeir: true }));
    expect([r.underreportPenalty ?? 0, r.creditDetail.filingCredit > 0]).toEqual([0, true]);
    expect(r.foreignAddressHeir).toBe(true);
  });
});

describe("재해손실공제(§23) — 신고기한 안의 재난", () => {
  const loss = (disasterDate: string, foreignAddressHeir?: boolean) =>
    input({ foreignAddressHeir, deduction: { casualtyLoss: { items: [{ estateItemId: "e", lossValue: 200_000_000, compensatedValue: 0 }], disasterType: "fire", disasterDate } } });
  it("7~9개월째 재난은 외국 주소 상속인이 있을 때만 공제 — ⑧과 엔진이 같은 기한", async () => {
    expect(validateInheritanceTaxInput(loss("2026-10-10"))).toContain("2026-08-31");
    expect(validateInheritanceTaxInput(loss("2026-10-10", true))).toBeNull();
    expect((await calc(loss("2026-10-10"))).deductionDetail.casualtyLossDeduction ?? 0).toBe(0);
    expect((await calc(loss("2026-10-10", true))).deductionDetail.casualtyLossDeduction).toBe(200_000_000);
    expect(validateInheritanceTaxInput(loss("2026-12-01", true))).toContain("2026-11-30");
    expect((await calc(loss("2026-12-01", true))).deductionDetail.casualtyLossDeduction ?? 0).toBe(0);
  });
});

describe("가업상속공제 — 임원 취임 기한(상증령 §15③2호다)과 사후관리 신고기한", () => {
  const fb = {
    businessType: "corporate", operatingYears: 15, enterpriseSize: "sme", totalAssets: 10_000_000_000, isEligibleIndustry: true,
    decedentMajorShareholdingMet: true, isListedOnExchange: false, decedentCEORequirementMet: true, heirId: "k", heirIsAdult: true, heirTwoYearEngagement: true,
    heirOfficerByFilingDeadline: false, heirCEOWithinTwoYears: true, unrelatedAssetsAcknowledged: true, postManagementAcknowledged: true,
    heirOfficerAppointDate: "2026-10-20",
  };
  const calcFb = (foreignAddressHeir?: boolean) => calc(input({ foreignAddressHeir, deduction: { familyBusiness: fb, familyBusinessValue: 500_000_000 } }));
  it("8개월째 취임 — 6개월이면 공제 0, 외국 주소 상속인이 있으면 공제되고 사후관리 기한도 9개월", async () => {
    expect((await calcFb()).deductionDetail.familyBusinessDeduction).toBe(0);
    const on = await calcFb(true);
    expect(on.deductionDetail.familyBusinessDeduction).toBe(500_000_000);
    expect(on.familyBusinessPostMgmtMeta?.filingDeadline).toBe("2026-11-30");
  });
});

describe("1단계 답 — 물은 뜻이 달라지면 쓰지 않는다", () => {
  const form = (deathDate: string, foreignAddressHeir: ForeignAddressHeirAnswer) => inheritanceFilingAddressOf({ deathDate, decedentType: "resident", foreignAddressHeir }).foreignAddressHeir;
  it("「한 명이라도」 답은 2024.3.15. 전 상속개시로 바꾸면 꺼지고, 날짜를 되돌리면 다시 켜진다 · 「전원」 답은 어느 때나 유효", () => {
    expect([form("2024-03-15", "some"), form("2024-03-14", "some"), form("", "some")]).toEqual([true, false, true]);
    expect([form("2024-03-15", "all"), form("2024-03-14", "all")]).toEqual([true, true]);
    expect(form("2026-01-01", "")).toBe(false);
  });
  it("피상속인이 비거주자면 기한은 이미 9개월이라 ⑦용으로 「한 명이라도」를 묻는다", () => {
    const f = { deathDate: "2024-03-14", decedentType: "non_resident", foreignAddressHeir: "some" } as const;
    expect([asksAllHeirsAbroad(f), inheritanceFilingAddressOf(f).foreignAddressHeir]).toEqual([false, true]);
    expect(asksAllHeirsAbroad({ ...f, decedentType: "resident" })).toBe(true);
  });
  it("설명 — 상속개시일 당시·전원·비거주자", () => {
    expect(foreignAddressHeirDescription("2026-02-20", "resident")).toContain("상속개시일 당시 한 명이라도");
    expect(foreignAddressHeirDescription("2024-03-14", "resident")).toContain("상속인 전원이 외국에 주소를 둔 경우에만");
    expect(foreignAddressHeirDescription("2026-02-20", "non_resident")).toContain("이미 9개월");
    for (const d of ["2026-02-20", "2024-03-14"]) expect(foreignAddressHeirDescription(d, "resident").length).toBeLessThan(150);
  });
});

describe("별지 제9호 — ⑦·신고기한 주석", () => {
  const note = (d: ReturnType<typeof buildFilingForm9Data>, n: string) => d.rightRows.find((r) => r.number === n)?.note ?? "";
  it("켜면 ⑦ 「있음」, 9개월 기한과 이유를 적는다 · 끄면 ⑦은 빈칸(없다고 확인한 것이 아니다)", async () => {
    const on = buildFilingForm9Data(await calc(input({ foreignAddressHeir: true })), [KID], D);
    expect(on.foreignAddressHeir).toBe(true);
    expect(on.filingDueDate).toBe("2026-11-30");
    expect(note(on, "㊺")).toContain("2026-11-30");
    expect(note(on, "㊺")).toContain("외국에 주소를 둔 상속인이 있어 9개월");
    const off = buildFilingForm9Data(await calc(input()), [KID], D);
    expect([off.foreignAddressHeir, off.filingDueDate]).toEqual([false, "2026-08-31"]);
    expect(note(off, "㊺")).not.toContain("9개월");
  });
  it("2024.3.15. 전 상속개시는 「상속인 전원」이라고 적는다", async () => {
    const r = await calc(input({ deathDate: "2024-03-14", foreignAddressHeir: true }));
    expect(note(buildFilingForm9Data(r, [KID], "2024-03-14"), "㊺")).toContain("상속인 전원이 외국에 주소를 두어 9개월");
    const r2 = await calc(input({ deathDate: "2024-03-15", foreignAddressHeir: true }));
    expect(note(buildFilingForm9Data(r2, [KID], "2024-03-15"), "㊺")).toContain("외국에 주소를 둔 상속인이 있어 9개월");
  });
});
