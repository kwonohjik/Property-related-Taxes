/**
 * anchor: SR1225-32 — 연간 합산 · 함께 양도 결과의 다주택 중과 상세 카드가 한시 유예를 말하지 않았다 (계획서 E §2.2 — PR E1).
 * 엔진은 유예 여부와 근거 호(`multiHouseSurchargeEvaluation.isSurchargeSuspended` · `surchargeSuspensionClause`)를 이미 싣는다 — 표시만 더한다.
 * 단건 · 겸용은 유예 배너가 따로 있어 이 줄을 넘기지 않는다.
 * 시료: 화면 폼 → ④ → 다건 route → 자산별 결과 → `ValuationDetailCards`(연간 합산 · 함께 양도가 쓰는 자리).
 *   강남 2주택 2026-05-09 양도(가목 유예) / 2026-05-10(유예 아님) · 구리(나목4) 표 밖 — SR1225-49) 다목 2026-08-10 양도(유예).
 */
import { describe, expect, it, vi, afterEach } from "vitest";
import { cleanup, render } from "@testing-library/react";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));

import { runMulti } from "@/__tests__/calc/_helpers/single-multi-route-parity";
import { daGrace, graceForm } from "@/__tests__/api/_helpers/sr1225-grace-form";
import { ValuationDetailCards } from "@/components/calc/results/transfer/ValuationDetailCards";

afterEach(cleanup);

async function cardText(form: ReturnType<typeof graceForm>) {
  const m = await runMulti([form]);
  expect(m.status).toBe(200);
  const p = m.props[0] as Record<string, unknown>;
  const { container } = render(<ValuationDetailCards result={p as never} transferPrice={0} />);
  return { text: container.textContent ?? "", suspended: (p.multiHouseSurchargeEvaluation as { isSurchargeSuspended?: boolean } | undefined)?.isSurchargeSuspended };
}

describe("SR1225-32 연간 합산 결과 — 다주택 중과 상세 카드의 한시 유예 줄", () => {
  it("E1-32a 강남 2주택 2026-05-09 양도 — 「2주택 중과 — 한시 유예」와 근거 호(§167의10①12의2)", async () => {
    const r = await cardText(graceForm({ transferDate: "2026-05-09" }));
    expect(r.suspended).toBe(true);
    expect(r.text).toContain("2주택 중과 — 한시 유예");
    expect(r.text).toContain("§167의10①12의2");
  });
  it("E1-32b 표 밖 조정대상지역(구리 · 나목4) 다목 2026-08-10 양도 — 유예 줄", async () => {
    const r = await cardText(graceForm({ asset: { regionCode: "4131010100", addressJibun: "경기도 구리시 갈매동 1" }, transferDate: "2026-08-10", gracePeriod: daGrace() }));
    expect(r.suspended).toBe(true);
    expect(r.text).toContain("2주택 중과 — 한시 유예");
  });
  it("긍정 짝 — 2026-05-10 양도(유예 아님)에는 「한시 유예」가 없다", async () => {
    const r = await cardText(graceForm({ transferDate: "2026-05-10" }));
    expect(r.suspended).toBe(false);
    expect(r.text).toContain("다주택 중과세 판정 상세");
    expect(r.text).not.toContain("한시 유예");
  });
});
