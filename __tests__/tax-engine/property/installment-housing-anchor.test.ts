/**
 * 주택 재산세 분납 — 본세 + 부가세 총액 분할 (지방세법 §115①3호) 버그 회귀.
 *
 * 버그: calcInstallment가 본세(determinedTax)만 1/2 분할 → 도시지역분·지역자원시설세·지방교육세 누락.
 * 수정: 주택은 §115①3호(본세) + 도시지역분(§112)·지역자원시설세(§147)·지방교육세(§152) 동일 납기로
 *   함께 분할 고지 → 각 기분 실납부액 = 총 납부세액 ÷ 2.
 *   비주택(§118)은 본세 + 도시지역분(§112①·운영예규 법118-1 1.①)이 기준 — 지방교육세·지역자원시설세는 기준에서 제외
 *   (RO2612 prop-118-installment: 종전 「비주택 본세 기준 유지」 전제를 정정. 도시지역분 포함 anchor는 installment-118-urban-eras.anchor).
 * 실측 화면: 본세 266,072 + 부가세 365,464 = 631,536 → 1차/2차 각 315,768.
 */

import { describe, it, expect } from "vitest";
import { calcInstallment } from "../../../lib/tax-engine/property-tax-surtax";

// 도시지역분 0 — 이 파일의 케이스는 도시지역분이 §118 기준에 영향 주지 않는 입력
const ctx = (totalSurtax: number) => ({ totalSurtax, urbanAreaTax: 0, taxYear: 2026 });

describe("주택 분납 총액 분할 (§115①3호 버그 수정)", () => {
  it("주택: 본세 266,072 + 부가세 365,464 = 631,536 → 1차/2차 315,768", () => {
    const r = calcInstallment(266_072, "housing", ctx(365_464));
    expect(r.eligible).toBe(true);
    expect(r.firstPayment).toBe(315_768);
    expect(r.secondPayment).toBe(315_768);
    expect(r.firstPayment + r.secondPayment).toBe(631_536);
  });

  it("주택 20만원 이하: 전액 7월 (부가세 포함 총액)", () => {
    const r = calcInstallment(150_000, "housing", ctx(30_000));
    expect(r.eligible).toBe(false);
    expect(r.firstPayment).toBe(180_000);
    expect(r.secondPayment).toBe(0);
  });

  it("비주택(건축물): 도시지역분이 없으면 본세 기준 — 지방교육세 등 totalSurtax 무관(§118) · 분할납부세액은 시행령 §116①1호(250만원 초과분)", () => {
    const r = calcInstallment(3_000_000, "building", ctx(500_000));
    expect(r.eligible).toBe(true);
    expect(r.firstPayment).toBe(2_500_000);
    expect(r.secondPayment).toBe(500_000);
  });

  it("부가세 0 — 본세만 분할", () => {
    const r = calcInstallment(266_072, "housing", ctx(0));
    expect(r.firstPayment + r.secondPayment).toBe(266_072);
  });
});
