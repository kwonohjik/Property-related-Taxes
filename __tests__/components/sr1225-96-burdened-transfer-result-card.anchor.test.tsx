/**
 * @vitest-environment jsdom
 *
 * SR1225-96 — 부담부증여 결과 카드(증여세 마법사)가 중과 결과의 장기보유특별공제를 「해당 없음」 대신 배제 사유로 적고,
 * 세율에 중과 가산을 밝힌다. 배제 문구는 양도일 연혁 함수(`lthdExclusionLabel` — 2028.1.1. 이후 §95④)를 쓴다.
 *
 * 수정 전 관측(route 경유 · 시드 세율, 증여 2026-07-01 · 9억 · 채무 4억 · 2주택): 「장기보유특별공제: 해당 없음」 · 「산출세액: 과세표준 × 60%」.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";

vi.mock("@/lib/db/tax-rates", async (o) => {
  const a = await o<typeof import("@/lib/db/tax-rates")>();
  return { ...a, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => a.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", async (o) => ({
  ...(await o<typeof import("@/lib/api/rate-limit")>()),
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60000 }),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));

import { gift } from "../api/_gift-burdened-pr7-harness";
import { BurdenedTransferTaxResultCard } from "@/components/calc/results/BurdenedTransferTaxResultCard";
import { LTHD_EXCLUSION_LABEL } from "@/lib/tax-engine/legal-codes/transfer-house";
import type { TransferTaxResult } from "@/lib/tax-engine/types/transfer.types";

afterEach(cleanup);

const PNU = "1168010600100120034";
const OPTS = { pnu: PNU, standardPrice: 900_000_000, debt: 400_000_000 };
const BASE = { acquisitionDate: new Date("2005-01-01"), standardPriceAtAcquisition: 200_000_000, isRegulatedArea: undefined };

describe("SR1225-96 부담부증여 결과 카드 — 장기보유특별공제 배제 사유 · 중과 가산", () => {
  it("F3-96: 2주택 중과 결과 — 「해당 없음」 대신 배제 사유, 세율에 「중과 20%p 포함」", async () => {
    const r = await gift("2026-07-01", { ...BASE, householdHousingCount: 2 }, OPTS);
    expect(r.lthdExclusionReason).toBe("multi_house_surcharge");
    const { container } = render(<BurdenedTransferTaxResultCard transferTaxResults={[r as unknown as TransferTaxResult]} transferDate="2026-07-01" />);
    const text = container.textContent ?? "";
    expect(text).toContain(`장기보유특별공제: ${LTHD_EXCLUSION_LABEL.multi_house_surcharge}`);
    expect(text).not.toContain("장기보유특별공제: 해당 없음");
    expect(text).toContain("60% (중과 20%p 포함)");
  });

  it("F3-96 대조: 중과 없는 결과는 그대로 — 공제가 있으면 산식, 가산 표기 없음", async () => {
    const r = await gift("2026-07-01", { ...BASE, householdHousingCount: 1, isOneHousehold: false }, OPTS);
    const { container } = render(<BurdenedTransferTaxResultCard transferTaxResults={[r as unknown as TransferTaxResult]} transferDate="2026-07-01" />);
    const text = container.textContent ?? "";
    expect(text).toContain("장기보유특별공제: 과세 양도차익 ×");
    expect(text).not.toContain("%p 포함");
  });
});
