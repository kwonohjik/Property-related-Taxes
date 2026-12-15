// @vitest-environment jsdom
/**
 * ⑤ UI 위젯 anchor — 「개발제한구역 조회」 버튼 (사용자 결정 2026-12-15: 수동 조회·결과로 토글을 바꾸지 않는다).
 * 현재 시점 자료라 양도일 당시와 다를 수 있다는 고지를 결과마다 단다. 「저촉」=토지 일부가 구역과 겹침(사용자 결정) — 전체를 구역 안으로 보는 판정은 안 하고 확인 필요로 올린다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { DevelopmentRestrictionZoneLookup } from "@/components/calc/transfer/nbl/shared/DevelopmentRestrictionZoneLookup";
import { DevelopmentRestrictionZoneField } from "@/components/calc/transfer/nbl/shared/DevelopmentRestrictionZoneField";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function mockFetch(status: number, body: unknown) {
  const fn = vi.fn(async (_input?: unknown) => ({ ok: status < 400, status, json: async () => body }) as unknown as Response);
  global.fetch = fn as unknown as typeof fetch;
  return fn;
}
const btn = () => screen.getByRole("button", { name: /개발제한구역 조회|조회 중/ });

describe("개발제한구역 조회 버튼", () => {
  it("주소가 없으면 비활성 + 안내", () => {
    render(<DevelopmentRestrictionZoneLookup />);
    expect((btn() as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("자산 소재지(지번)를 먼저 입력하세요")).toBeTruthy();
  });

  it.each([
    ["inside", "「포함」으로 나옵니다"],
    ["partial", "토지 일부가 개발제한구역과 겹칩니다\\(「저촉」\\)"],
    ["adjacent", "「접함」으로만 나옵니다"],
    ["none", "나오지 않습니다"],
    ["unknown", "해석하지 못했습니다"],
  ])("%s → 결과 문장과 현재 시점 고지", async (relation, phrase) => {
    const fn = mockFetch(200, { relation, updatedAt: "2026-12-06", pnu: "4145011300100010000" });
    render(<DevelopmentRestrictionZoneLookup pnu="4145011300100010000" jibun="경기도 하남시 감북동 1" />);
    fireEvent.click(btn());
    await waitFor(() => expect(screen.getByText(new RegExp(phrase))).toBeTruthy());
    expect(screen.getByText(/양도일 당시의 지정·해제 상태와 다를 수 있습니다/).textContent).toContain("2026-12-06 갱신");
    expect(String(fn.mock.calls[0]?.[0])).toContain("pnu=4145011300100010000"); // PNU 우선
  });

  it("저촉·알 수 없음은 확인 필요로 올린다", async () => {
    mockFetch(200, { relation: "partial" });
    render(<DevelopmentRestrictionZoneLookup jibun="서울특별시 서초구 신원동 280" />);
    fireEvent.click(btn());
    await waitFor(() => expect(screen.getByText(/확인 필요/)).toBeTruthy());
  });

  it("조회 실패는 서버 메시지를 보여 준다(없음으로 위장하지 않는다)", async () => {
    mockFetch(502, { error: { message: "토지이용계획 조회 서비스 오류: 등록되지 않은 인증키입니다. (INVALID_KEY)" } });
    render(<DevelopmentRestrictionZoneLookup jibun="경기도 하남시 감북동 1" />);
    fireEvent.click(btn());
    await waitFor(() => expect(screen.getByText(/INVALID_KEY/)).toBeTruthy());
    expect(screen.queryByText(/나오지 않습니다/)).toBeNull();
  });

  it("조회 뒤 주소가 바뀌면 이전 결과를 숨긴다", async () => {
    mockFetch(200, { relation: "inside" });
    const { rerender } = render(<DevelopmentRestrictionZoneLookup jibun="경기도 하남시 감북동 1" />);
    fireEvent.click(btn());
    await waitFor(() => expect(screen.getByText(/「포함」으로 나옵니다/)).toBeTruthy());
    rerender(<DevelopmentRestrictionZoneLookup jibun="서울특별시 서초구 내곡동 10" />);
    expect(screen.queryByText(/「포함」으로 나옵니다/)).toBeNull();
  });
});

describe("DevelopmentRestrictionZoneField — 버튼 배선과 토글 불변", () => {
  it("자산의 addressPnu·addressJibun이 조회 대상이고, 결과가 와도 토글은 그대로다", async () => {
    mockFetch(200, { relation: "inside" });
    const onAssetChange = vi.fn();
    const asset = { ...makeDefaultAsset(1), nblLandType: "farmland" as const, addressPnu: "4145011300100010000", addressJibun: "경기도 하남시 감북동 1" };
    render(<DevelopmentRestrictionZoneField asset={asset} onAssetChange={onAssetChange} />);
    fireEvent.click(btn());
    await waitFor(() => expect(screen.getByText(/「포함」으로 나옵니다/)).toBeTruthy());
    expect(onAssetChange).not.toHaveBeenCalled();
    expect(String((global.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0]?.[0])).toContain("pnu=4145011300100010000");
  });
});
