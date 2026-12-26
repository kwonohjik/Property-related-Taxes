/**
 * SR1225-133 (B3 브라우저 확인 중 발견) — 겸용주택 기준시가 고지(SR1225-73)의 1호 문장도 「지방」이라고 적지 않는다.
 *
 * 1호(영 §167의3①1호)의 지역 요건은 「수도권 및 광역시ㆍ특별자치시(… 읍ㆍ면 … 제외) 외의 지역」이라 수도권 읍·면 주택도 해당한다.
 * 단건 카드 라벨·엔진 detail·미입력 경고는 「가액기준 지역 · 양도 당시 기준시가 3억원 이하」로 고쳤는데(SR1225-133),
 * 겸용 경로의 「주택분만 보면 3억원 이하이나 건물 전체는 넘어 배제하지 않았다」 고지만 「지방 저가주택 중과배제를」로 남아 있었다.
 * 고치기 전 관측(화성시 봉담읍 · 2022-03-01): 「… 판정하므로 지방 저가주택 중과배제를 적용하지 않았습니다 (…) — … 확인 필요」.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));

import { loadFallbackTransferRates, preloadTaxRates } from "@/lib/db/tax-rates";
import { MIX, count, mkForm, run, type J } from "./_helpers/sr1225-mixed-forms";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});

const BONGDAM = (housing: string): J =>
  MIX({
    regionCode: "4159025321", addressJibun: "경기도 화성시 봉담읍 상리 1", // 수도권 읍(2022년 당시 코드)
    mixedTransferHousingPrice: housing, mixedTransferCommercialBuildingPrice: "44000000", mixedTransferLandPricePerSqm: "100000",
  });
const NOTICE = "가액기준 지역 · 양도 당시 기준시가 3억원 이하 주택 중과배제를 적용하지 않았습니다";

describe("SR1225-133 겸용 · 수도권 읍(화성시 봉담읍) · 2022-03-01 양도 — 주택분 2.9억, 건물 전체 3억 초과", () => {
  it("고지는 1건 · 「가액기준 지역」으로 적고 「지방」이 없다 · 세액은 그대로", async () => {
    const r = await run(mkForm({ assets: [BONGDAM("290000000")], transferDate: "2022-03-01" }));
    expect(r.tax).toBe(833_494_630);
    expect(count(r.warnings, NOTICE)).toBe(1);
    const all = r.warnings.join("\n");
    expect(all).not.toContain("지방 저가주택");
  });
});
