/**
 * N-20(영리법인 경로, 별지9호 리뷰) — 추정상속재산을 영리법인에 배분한 옛 이력·API 입력은 계산 전에 막는다
 *
 * 상증법 §3의2①은 영리법인을 상속세 납부의무자에서 빼고, 추정상속재산(§15)은 상속인이 받은 것으로 본다
 * (재삼46014-1069, 1999.6.4. — 상속인이 법정상속분으로 상속받은 것으로 봄). 막지 않으면 영리법인 몫의 산출세액이 면제돼 세액이 준다.
 *
 * 2026-06-10 개시 · 배우자·자녀 예금 각 10억 · 추정상속재산 인출 7.75억(가산액 = 7.75억 − min(20%, 2억) = 6.2억)
 *  - 배분 없음(법정상속분): 과세가액 2,615,000,000(장례비 최소 500만원) − 일괄 5억 − 배우자 10억 = 과세표준 1,115,000,000
 *    산출세액 286,000,000 × 97% = 결정세액 277,420,000
 *  - 영리법인에 6.2억 배분: (고치기 전) 211,645,469 · 경고 0건 → (고친 뒤) 400
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/inheritance/route";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { releaseForProfitPresumedAllocations } from "@/lib/calc/inheritance-validate-items";
import type { Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

const heir = (id: string, relation: Heir["relation"], over: Partial<Heir> = {}): Heir => ({
  id,
  name: id,
  relation,
  birthDate: "1975-03-03",
  gender: "male",
  ...over,
});
const SPOUSE = heir("처", "spouse", { birthDate: "1960-03-03", gender: "female" });
const CHILD = heir("자", "child");
const CORP: Heir = { id: "법인", name: "법인", relation: "corporate" };
const NON_PROFIT: Heir = { ...CORP, isForProfit: false };

const inputOf = (
  heirs: Heir[],
  presumedAllocations?: { heirId: string; amount: number }[],
  amountWithin1Y = 775_000_000,
): InheritanceTaxInput =>
  ({
    decedentType: "resident",
    deathDate: "2026-06-10",
    estateItems: [
      {
        id: "e1",
        category: "cash",
        name: "예금",
        marketValue: 2_000_000_000,
        heirAllocations: [
          { heirId: "처", amount: 1_000_000_000 },
          { heirId: "자", amount: 1_000_000_000 },
        ],
      },
    ],
    presumedItems: [
      {
        id: "p1",
        category: "deposit",
        amountWithin1Y,
        amountWithin2Y: 0,
        verifiedUseAmount: 0,
        ...(presumedAllocations ? { heirAllocations: presumedAllocations } : {}),
      },
    ],
    funeralExpense: 0,
    debts: 0,
    preGiftsWithin10Years: [],
    heirs,
    deductionInput: { heirs },
    creditInput: { isFiledOnTime: true, priorGifts: [] },
  }) as unknown as InheritanceTaxInput;

const post = async (input: InheritanceTaxInput) => {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/inheritance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }),
  );
  return { status: res.status, json: await res.json() };
};

describe("[N-20] 추정상속재산 × 영리법인 배분", () => {
  it("영리법인에 배분하면 ⑧·Route가 같은 경로·문구로 막는다", async () => {
    const input = inputOf([SPOUSE, CHILD, CORP], [{ heirId: "법인", amount: 620_000_000 }]);
    const message = validateInheritanceTaxInput(input);
    expect(message).toContain("추정상속재산 「");
    expect(message).toContain("「법인」(영리법인)에게는 배분할 수 없습니다");
    const { status, json } = await post(input);
    expect(status).toBe(400);
    expect(json.issues).toHaveLength(1);
    expect(json.issues[0].path.join(".")).toBe("presumedItems.0.heirAllocations");
    expect(json.issues[0].message).toBe(message);
  });

  it("일부만 영리법인에 배분해도 막는다", async () => {
    const input = inputOf(
      [SPOUSE, CHILD, CORP],
      [
        { heirId: "자", amount: 619_000_000 },
        { heirId: "법인", amount: 1_000_000 },
      ],
    );
    expect(validateInheritanceTaxInput(input)).toContain("영리법인");
    expect((await post(input)).status).toBe(400);
  });

  it("배분을 비우면 상속인의 법정상속분 — 277,420,000 (영리법인 카드는 남아 있어도 된다)", async () => {
    const input = inputOf([SPOUSE, CHILD, CORP]);
    expect(validateInheritanceTaxInput(input)).toBeNull();
    const { status, json } = await post(input);
    expect(status).toBe(200);
    expect(json.result.finalTax).toBe(277_420_000);
  });

  it("「영리법인 배분 해제」 뒤에는 남아 있던 일부 배분도 지워져 법정상속분 — 277,420,000", async () => {
    const input = inputOf(
      [SPOUSE, CHILD, CORP],
      [
        { heirId: "자", amount: 1_000_000 },
        { heirId: "법인", amount: 619_000_000 },
      ],
    );
    const released = { ...input, presumedItems: releaseForProfitPresumedAllocations(input.presumedItems!, input.heirs) };
    const { status, json } = await post(released);
    expect(status).toBe(200);
    expect(json.result.finalTax).toBe(277_420_000);
    // 총세액은 배분에 따라 같다 — 가르는 것은 상속인별 몫(배우자 3/5 · 자녀 2/5)
    expect(json.result.heirAllocationResult.perHeir["처"].presumedAmount).toBe(372_000_000);
    expect(json.result.heirAllocationResult.perHeir["자"].presumedAmount).toBe(248_000_000);
  });

  it("가산액이 0원인 항목의 배분·0원 배분은 막지 않는다 — 엔진이 읽지 않고 화면에 배분 칸도 없다", async () => {
    const zeroAdded = inputOf([SPOUSE, CHILD, CORP], [{ heirId: "법인", amount: 100_000_000 }], 100_000_000);
    expect(validateInheritanceTaxInput(zeroAdded)).toBeNull();
    expect((await post(zeroAdded)).status).toBe(200);
    const zeroAlloc = inputOf([SPOUSE, CHILD, CORP], [{ heirId: "법인", amount: 0 }]);
    expect(validateInheritanceTaxInput(zeroAlloc)).toBeNull();
    expect((await post(zeroAlloc)).status).toBe(200);
  });

  it("비영리법인 배분은 바꾸지 않는다(Q-19 결정 대기)", async () => {
    const input = inputOf([SPOUSE, CHILD, NON_PROFIT], [{ heirId: "법인", amount: 620_000_000 }]);
    expect(validateInheritanceTaxInput(input)).toBeNull();
    expect((await post(input)).status).toBe(200);
  });
});
