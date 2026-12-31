/**
 * anchor — 「소득세법 시행령」 §155⑳ 「거주기간 2년」 × 헐고 다시 지은 주택(§154⑧1호) — 화면과 엔진이 같은 개월을 센다(화면 ④ → route).
 *  - 계산기 카드(⑤)·⑧도 엔진처럼 헐린 주택 거주를 더한다
 *  - 거주기간 통산 문구는 헐린 주택 거주를 「증여 전 같은 세대 거주」로 적지 않는다
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
}));

import { rentalResidenceRequirementStatus } from "@/lib/calc/rental-residence-requirement-status";
import { validateRentalHousingException } from "@/lib/calc/transfer-tax-validate-rental-exception";
import { card, mkForm as mkCardForm, run as runCard, blockedFields as cardBlocked, type Obj } from "./_helpers/sr1225-card-only-forms";

const MEMBER: Obj = { sellingHouseRebuildKind: "original_member_house", sellingHouseExistingAcquisitionDate: "2012-05-01" };

/** §155⑳ A — 원조합원 2012-05-01 → 사용승인 2022-01-01 · 새 주택 거주 6 + 헐린 주택 24 */
describe("§155⑳ 거주 2년 — 헐린 주택 거주", () => {
  const asset: Obj = { ...card(1), ...MEMBER, acquisitionDate: "2022-01-01", residencePeriodMonthsAsset: "6", selfRebuildPriorResidenceMonths: "24" };
  const form = mkCardForm({ asset, transferDate: "2024-05-01", price: "800000000" });

  it("카드(⑤)·⑧이 엔진과 같이 충족으로 본다", async () => {
    const a = form.assets[0];
    const s = rentalResidenceRequirementStatus(a.rentalHousingException, a, 0, form.transferDate);
    expect([s.residenceMonths, s.residenceMet]).toEqual([30, true]);
    expect(validateRentalHousingException(a.rentalHousingException, a, 0, "자산1", form.transferDate, "full")).toBeNull();
    expect(cardBlocked(form)).toEqual([]);
    expect((await runCard(form)).totalTax).toBe(0);
  });

  it("통산 문구 — 헐린 주택 거주로 적고 증여 문장·예규를 내지 않는다", async () => {
    const text = (await runCard(form)).warnings.join("\n");
    expect(text).toContain("본인 거주 6개월 + 헐린 주택 거주 24개월");
    expect(text).not.toContain("같은 세대 거주");
    expect(text).not.toContain("서면-2022-부동산-2643");
    // 통산은 국세청 회신(부동산납세과-827 · 서면-2015-부동산-1491)이 있어 「확인 필요」를 붙이지 않는다.
    expect(text).not.toContain("「거주기간 2년」 판정에 헐린 주택");
  });
});
