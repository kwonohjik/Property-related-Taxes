/**
 * anchor: 미분양 · 신축주택 과세특례(§98 계열 · §99의2)를 둘 이상 받으면 하나씩 계산해 세액 합계가 작은 것을 쓴다 (조특법 §127⑦)
 *
 * 종전에는 중과 배제 · 소득 차감(5년 후) · 세액감면(5년 이내) 세 단계가 모두 `reductions[]`의 첫 항목만 읽어 순서가 세액을 정했다.
 * 화면은 미분양 범주에서 하나만 고르게 하므로(`toggleGroupRadio`) 직접 API 호출에서만 생긴다.
 */
import { describe, expect, it } from "vitest";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { baseTransferInput, makeMockRates } from "../_helpers/mock-rates";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";

type Rows = NonNullable<TransferTaxInput["reductions"]>;
const D = (s: string) => new Date(s);

/** §98의5 — 인하율 0% → 60%, 농특세 비과세 */
const R985 = {
  type: "unsold_98_5", contractDate985: D("2011-04-15"), announcedPrice985: 500_000_000, contractPrice985: 500_000_000,
  isNonCapitalUnsoldAtCutoff985: true, isFirstContract985: true, isNotOccupiedAtContract985: true, isNotRecontract985: true,
  standardPriceAtAcquisition985: 200_000_000, standardPriceAt5Years985: 300_000_000, standardPriceAtTransfer985: 400_000_000,
} as unknown as Rows[number];
/** §98의6 1호 — 50%, 농특세 과세 */
const R986 = {
  type: "unsold_98_6", hoType986: "seller_rented", stdPriceSumAtBase986: 300_000_000, floorAreaSqm986: 84,
  isUnsoldAfterCompletion986: true, isFirstContract986: true, isNotOccupiedAfterCompletion986: true, isNotRecontract986: true, sellerRented2Years986: true,
  standardPriceAtAcquisition986: 200_000_000, standardPriceAt5Years986: 300_000_000, standardPriceAtTransfer986: 400_000_000,
} as unknown as Rows[number];
/** 요건을 갖추지 못한 §98의3 */
const R983_NONE = { type: "unsold_98_3" } as unknown as Rows[number];
const E77 = { type: "public_expropriation", cashCompensation: 800_000_000, bondCompensation: 0, bondHoldingYears: null, businessApprovalDate: D("2013-01-01") } as Rows[number];

const calc = (transferDate: string, reductions: Rows) =>
  calculateTransferTax(
    baseTransferInput({ transferPrice: 800_000_000, acquisitionPrice: 500_000_000, acquisitionDate: D("2011-08-01"), transferDate: D(transferDate), householdHousingCount: 2, reductions }),
    makeMockRates(),
  );
const net = (r: ReturnType<typeof calc>) => r.determinedTax + r.localIncomeTax + (r.ruralSurtax ?? 0);

describe.each([
  ["5년 이내 — 세액감면", "2015-06-01"],
  ["5년 후 — 소득 차감", "2020-06-01"],
])("%s", (_n, date) => {
  it("둘 다 요건을 갖추면 하나만 고른 세액 중 작은 쪽이고, 순서와 무관하다", () => {
    const solo = [calc(date, [R985]), calc(date, [R986])];
    expect(solo[0].unsold985Detail?.isEligible).toBe(true);
    expect(solo[1].unsold986Detail?.isEligible).toBe(true);
    expect(net(solo[0])).not.toBe(net(solo[1])); // 구별력
    const min = Math.min(...solo.map(net));
    expect([net(calc(date, [R985, R986])), net(calc(date, [R986, R985]))]).toEqual([min, min]);
  });

  it("요건을 갖추지 못한 조문이 앞에 있어도 뒤의 조문을 적용한다", () => {
    const solo = calc(date, [R986]);
    for (const rows of [[R983_NONE, R986], [R986, R983_NONE]]) {
      const r = calc(date, rows);
      expect(r.totalTax).toBe(solo.totalTax);
      expect(r.unsold986Detail?.isEligible).toBe(true);
    }
  });
});

it("5년 이내 — §77까지 셋을 받아도 하나만 고른 세액 중 가장 작은 쪽이다", () => {
  const rows = [E77, R986, R985];
  const min = Math.min(...rows.map((r) => net(calc("2015-06-01", [r]))));
  expect(net(calc("2015-06-01", rows))).toBe(min);
  expect(net(calc("2015-06-01", [...rows].reverse()))).toBe(min);
});
