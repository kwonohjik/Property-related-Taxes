/**
 * RPU-1 ~ RPU-4 — 재개발 환산 기준시가 조회는 «종전» 공동주택의 동·호로 한다.
 * 소재지(①)의 동·호는 완공된 신축 세대라 쓰지 않는다.
 */
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { afterEach, describe, it, expect, vi } from "vitest";
import { RedevelopmentValuationSection } from "@/components/calc/transfer/RedevelopmentValuationSection";
import { ORIGINAL_ASSET_OPTIONS, SETTLEMENT_OPTIONS } from "@/components/calc/transfer/RedevelopmentBlockOptions";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { migrateAsset } from "@/lib/stores/calc-wizard-asset-migrate";
import { computeConvertedAcquisitionPrice } from "@/lib/tax-engine/redevelopment-valuation";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const asset = (p: Partial<AssetForm> = {}): AssetForm => ({
  ...makeDefaultAsset(1), assetKind: "redevelopment_apt", redevSubject: "apt", useEstimatedAcquisition: true,
  addressJibun: "서울특별시 송파구 잠실동 27", addressDong: "101", addressHo: "2001",
  acquisitionDate: "2012-04-09", redevApprovalDate: "2016-10-23", redevRightsValue: "250000000", ...p,
});
function stubFetch() {
  const urls: URL[] = [];
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    urls.push(new URL(u, "http://localhost"));
    return new Response(JSON.stringify({ priceType: "apart_housing_price", price: 1, year: "2016" }), { status: 200 });
  }));
  return urls;
}

describe("재개발 환산 — 종전 공동주택 동·호", () => {
  it("RPU-1 인가일·취득당시 두 조회 모두 종전 동·호와 requireUnit을 보낸다(신축 동·호 아님)", async () => {
    const urls = stubFetch();
    render(<RedevelopmentValuationSection asset={asset({ redevPriorHouseDong: "511", redevPriorHouseHo: "1504" })} onChange={vi.fn()} />);
    const buttons = screen.getAllByRole("button", { name: /공시가격 조회/ });
    expect(buttons).toHaveLength(2);
    for (const b of buttons) fireEvent.click(b);
    await waitFor(() => expect(urls.map((u) => u.searchParams.get("year"))).toEqual(expect.arrayContaining(["2016", "2011"])));
    for (const u of urls) {
      expect([u.searchParams.get("dong"), u.searchParams.get("ho"), u.searchParams.get("requireUnit")]).toEqual(["511", "1504", "1"]);
    }
  });

  it("RPU-2 종전 동·호가 비면 신축 동·호로 대신하지 않는다", async () => {
    const urls = stubFetch();
    render(<RedevelopmentValuationSection asset={asset()} onChange={vi.fn()} />);
    fireEvent.click(screen.getAllByRole("button", { name: /공시가격 조회/ })[0]);
    await waitFor(() => expect(urls.length).toBeGreaterThan(0));
    expect(urls[0].searchParams.has("dong")).toBe(false);
    expect(urls[0].searchParams.get("requireUnit")).toBe("1");
  });

  it("RPU-3 동·호 칸이 폼에 저장되고, 필드가 없는 옛 이력은 빈 값으로 채워진다", () => {
    const onChange = vi.fn();
    render(<RedevelopmentValuationSection asset={asset()} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText("종전 공동주택 동"), { target: { value: "511" } });
    fireEvent.change(screen.getByLabelText("종전 공동주택 호"), { target: { value: "1504" } });
    expect(onChange.mock.calls).toEqual([[{ redevPriorHouseDong: "511" }], [{ redevPriorHouseHo: "1504" }]]);
    const old = { ...asset() } as Record<string, unknown>;
    delete old.redevPriorHouseDong;
    delete old.redevPriorHouseHo;
    expect(migrateAsset(old as never)).toMatchObject({ redevPriorHouseDong: "", redevPriorHouseHo: "" });
  });

  it("RPU-4 화면 문구에 내부 식별자·교재 사례 번호·「개별주택공시가격」 고정 라벨이 없다", () => {
    const { container } = render(<RedevelopmentValuationSection asset={asset()} onChange={vi.fn()} />);
    expect(container.textContent).not.toContain("개별주택공시가격");
    expect([...ORIGINAL_ASSET_OPTIONS, ...SETTLEMENT_OPTIONS].map((o) => o.description).join()).not.toMatch(/사례/);
    for (const firstDisclosureDate of [undefined, new Date("2006-04-28"), new Date("2013-04-30")]) {
      const { meta } = computeConvertedAcquisitionPrice({
        rightsValue: 250_000_000, acquisitionDate: new Date("2012-04-09"), managementDisposalHousingPrice: 150_000_000,
        acquisitionHousingPrice: 120_000_000, firstDisclosureDate,
      });
      expect(meta.rationale).not.toMatch(/method=|landArea|라목값/);
    }
  });
});
