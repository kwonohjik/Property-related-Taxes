// @vitest-environment jsdom
/**
 * 집행기준 104의3-168의14-25 (양도일로 보는 날 4·5호 요건) · -26 (20년 이상 소유 — 지목 변경 합산) 안내 anchor.
 * 입력·계산은 바꾸지 않는다 — 화면 안내와 «확인 필요» 문구만 확인한다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

import { DeemedTransferSection } from "@/components/calc/transfer/nbl/DeemedTransferSection";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { NBL_DEEMED_NEWSPAPER_NOTICE, NBL_DEEMED_REPUBLICATION_NOTICE } from "@/lib/tax-engine/nbl-confirm-notices";
import { NBL } from "@/lib/tax-engine/legal-codes/transfer-nbl";

afterEach(cleanup);

const withReason = (r: string) => ({ ...makeDefaultAsset(1), nblDeemedTransferReason: r });

describe("[168의14-25] 신문 매각공고·재공고 요건 안내", () => {
  it("신문 매각공고 선택 → 요건 ①②③ 안내 노출", () => {
    render(<DeemedTransferSection asset={withReason("newspaper_public_offering")} onAssetChange={() => {}} />);
    const el = screen.getByTestId("nbl-deemed-offering-notice");
    expect(el.textContent).toBe(NBL_DEEMED_NEWSPAPER_NOTICE);
    expect(el.textContent).toContain("전국을 보급지역으로 하는 일간신문");
    expect(el.textContent).toContain("시가");
    expect(el.textContent).toContain("70%");
    expect(el.textContent).toContain("6개월 이후");
    expect(el.textContent).toContain("확인 필요");
    expect(el.textContent).toContain(NBL.TRANSFER_DATE_PRESUMED_NEWSPAPER);
  });

  it("재공고 선택 → 매년 재공고·10% 차감·재공고일부터 1년·최초 공고일 안내", () => {
    render(<DeemedTransferSection asset={withReason("republication")} onAssetChange={() => {}} />);
    const el = screen.getByTestId("nbl-deemed-offering-notice");
    expect(el.textContent).toBe(NBL_DEEMED_REPUBLICATION_NOTICE);
    expect(el.textContent).toContain("매년");
    expect(el.textContent).toContain("10%");
    expect(el.textContent).toContain("재공고일부터 1년");
    expect(el.textContent).toContain("최초 공고일");
    expect(el.textContent).toContain(NBL.TRANSFER_DATE_PRESUMED_REPUBLICATION);
  });

  it("재공고 선택 → 날짜 칸 힌트가 «재공고일이 아니라 최초 공고일»", () => {
    render(<DeemedTransferSection asset={withReason("republication")} onAssetChange={() => {}} />);
    expect(screen.getByText("재공고일이 아니라 최초 공고일")).toBeTruthy();
  });

  it.each(["none", "auction", "public_sale", "kamco_consignment"])("%s 선택 → 요건 안내 없음", (r) => {
    render(<DeemedTransferSection asset={withReason(r)} onAssetChange={() => {}} />);
    expect(screen.queryByTestId("nbl-deemed-offering-notice")).toBeNull();
  });
});
