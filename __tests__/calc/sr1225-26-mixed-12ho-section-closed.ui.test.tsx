/**
 * SR1225-26(결정 Q-12) — 겸용주택은 이 화면에서 12호(소형 신축주택·준공 후 미분양주택)를 판정하지 않는다.
 *
 * 종전에는 일반 주택으로 켠 선언이 겸용으로 바꾼 뒤에도 입력 칸째 남고, ④는 조용히 싣지 않아 켜져 있는데 중과로 계산됐다.
 * 입력 칸을 닫고 「확인 필요」를 보인다. 켜진 선언은 끌 수 있어야 한다. ④·⑧은 이미 겸용을 뺀다(바꾸지 않았다).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));

import { loadFallbackTransferRates, preloadTaxRates } from "@/lib/db/tax-rates";
import { SellingHouseSmallHouseFactsSection, sellingSmallHouseFactsSectionVisible } from "@/components/calc/transfer/SellingHouseSmallHouseFactsSection";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { HOUSE, MIX, blockedFields, mkForm, run, type J } from "../api/_helpers/sr1225-mixed-forms";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});
afterEach(cleanup);

const DECLARED = { smallNewHouseDeclared: true, acquisitionPrice: "300000000", exclusiveArea: "50", completionDate: "2024-05-01", isApartment: false };
const SALE = { acquisitionDate: "2024-06-01", fixedAcquisitionPrice: "300000000", actualSalePrice: "1000000000" };
const form = (asset: J, se?: J, o: J = {}): TransferFormData => mkForm({ assets: [asset], form: { sellingHouseExclusion: se }, ...o });

function mount(f: TransferFormData, judgmentMenu = false) {
  const onChange = vi.fn();
  render(<SellingHouseSmallHouseFactsSection form={f} onChange={onChange} judgmentMenu={judgmentMenu} />);
  return onChange;
}
const notice = () => screen.queryByTestId("selling-small-new-house-mixed-notice");
const toggle = () => document.querySelector('[data-testid="selling-small-new-house-toggle"] [data-slot="switch"]');
const priceCell = () => document.querySelector('[data-field="sellingHouseExclusion.acquisitionPrice"]');

describe("SR1225-26 겸용주택 — 12호 칸을 닫고 확인 필요를 보인다", () => {
  it("선언하지 않은 겸용 — 칸 없이 안내만", () => {
    const f = form(MIX(SALE));
    expect(sellingSmallHouseFactsSectionVisible(f, false)).toBe(true);
    mount(f);
    expect(notice()?.textContent).toContain("겸용주택은 이 화면에서 12호를 판정하지 않습니다");
    expect(notice()?.textContent).toContain("확인 필요");
    expect(toggle()).toBeNull();
    expect(priceCell()).toBeNull();
  });

  it("켜진 채 겸용으로 바꾼 선언 — 입력 칸 대신 안내가 보이고 끌 수 있다", () => {
    const onChange = mount(form(MIX(SALE), DECLARED));
    expect(notice()).not.toBeNull();
    expect(priceCell()).toBeNull();
    fireEvent.click(toggle()!);
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ smallNewHouseDeclared: undefined, acquisitionPrice: undefined }));
  });

  it("안내 범위 = 일반 주택에서 12호 칸이 열리는 범위", () => {
    // 다른 주택 0채 · 비조정대상지역(전주) · 2024-02-29 전 양도 · 유예 창 안(계산기)
    const opened: boolean[] = [];
    const samples: J[] = [
      { n: 0 }, { region: "5211113600" }, { transferDate: "2024-02-28" }, { transferDate: "2026-05-09" }, {},
    ];
    for (const { region, ...o } of samples) {
      const f = (asset: J) => mkForm({ assets: [region ? { ...asset, regionCode: region } : asset], ...o });
      const house = f(HOUSE({ ...SALE, acquisitionDate: "2014-03-15" }));
      mount(house);
      const houseCell = toggle() !== null;
      cleanup();
      mount(f(MIX({ ...SALE, acquisitionDate: "2014-03-15" })));
      expect(notice() !== null, JSON.stringify({ region, ...o })).toBe(houseCell);
      cleanup();
      opened.push(houseCell);
    }
    expect(opened).toEqual([false, false, false, false, true]);
  });

  it("일반 주택은 종전대로 입력 칸이 열린다", () => {
    mount(form(HOUSE(SALE), DECLARED));
    expect(notice()).toBeNull();
    expect(priceCell()).not.toBeNull();
  });

  it("겸용 세액은 선언과 무관하고 ⑧도 막지 않는다", async () => {
    for (const se of [undefined, DECLARED, { smallNewHouseDeclared: true }]) {
      const f = form(MIX(SALE), se);
      expect(blockedFields(f).filter((x) => x.startsWith("sellingHouseExclusion"))).toEqual([]);
      expect((await run(f)).tax).toBe(320_301_648);
    }
  });
});
