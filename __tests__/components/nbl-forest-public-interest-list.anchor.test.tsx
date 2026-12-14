// @vitest-environment jsdom
/**
 * 임야 「공익림」 토글 — 해당 구분 목록 (집행기준 104의3-168의9-1 · 「소득세법 시행령」 §168조의9①)
 *
 * 토글 하나가 ①1호·3~14호를 모두 받는데, 화면에는 4개 예시만 있어 개발제한구역·접도구역 등 안의 임야 소유자가
 * 이 칸이 자기 사유에 해당하는지 알 수 없었다(칸을 켜지 않으면 비사업용으로 계산된다).
 * 접힌 목록이 호별 구분을 모두 싣고, 접혀 있어도 인쇄 시 노출되는 형태(`hidden print:block`)인지 고정한다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

import { ForestDetailSection } from "@/components/calc/transfer/nbl/ForestDetailSection";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

afterEach(cleanup);

const renderSection = () =>
  render(<ForestDetailSection asset={makeDefaultAsset(1) as AssetForm} onAssetChange={() => {}} />);

/** 현행 영 §168조의9① 호별 핵심어 (KoreanLaw MCP 본문 실독 2026-12-14, 시행 2026-12-03) */
const ITEMS: ReadonlyArray<readonly [string, string]> = [
  ["1호", "채종림 또는 시험림"],
  ["3호", "사찰림 또는 동유림"],
  ["4호", "공원자연보존지구 및 공원자연환경지구"],
  ["5호", "도시공원"],
  ["6호", "자연유산의 보존 및 활용에 관한 법률"],
  ["7호", "전통사찰이 소유하고 있는 전통사찰보존지"],
  ["8호", "개발제한구역"],
  ["9호", "군사기지 및 군사시설 보호구역"],
  ["10호", "접도구역"],
  ["11호", "철도보호지구"],
  ["12호", "홍수관리구역"],
  ["13호", "상수원보호구역"],
  ["14호", "재정경제부령이 정하는 임야"],
];

describe("[FPI-1] 공익림 구분 목록 — 호별 구분이 화면에 있다", () => {
  it.each(ITEMS)("%s: %s", (ho, keyword) => {
    renderSection();
    const li = screen.getByText((_, el) => el?.tagName === "LI" && (el.textContent ?? "").startsWith(`${ho}:`));
    expect(li.textContent).toContain(keyword);
  });

  it("2호는 공익림 토글이 아니라 별도 칸에 입력한다는 안내와 편입 3년 제외(보전녹지 제외) 안내가 있다", () => {
    renderSection();
    const li = screen.getByText((_, el) => el?.tagName === "LI" && (el.textContent ?? "").startsWith("2호("));
    expect(li.textContent).toContain("산림경영계획 인가");
    expect(li.textContent).toContain("특수산림사업지구");
    expect(li.textContent).toContain("도시지역 편입일부터 3년");
    expect(li.textContent).toContain("보전녹지지역");
  });

  it("공익림 토글 설명은 목록을 가리킨다(4개 예시로 끝나지 않는다)", () => {
    renderSection();
    expect(screen.getByText(/어떤 임야가 해당하는지는 아래 목록을 보세요/)).toBeTruthy();
  });
});

describe("[FPI-2] 접힘 형태 — 접혀도 인쇄에는 남는다", () => {
  it("목록 본문이 화면에서는 hidden, 인쇄에서는 block", () => {
    renderSection();
    const li = screen.getByText((_, el) => el?.tagName === "LI" && (el.textContent ?? "").startsWith("10호:"));
    const body = li.closest("div");
    expect(body?.className).toContain("hidden");
    expect(body?.className).toContain("print:block");
  });
});
