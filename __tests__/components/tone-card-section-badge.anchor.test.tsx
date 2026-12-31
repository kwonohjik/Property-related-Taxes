/**
 * @vitest-environment jsdom
 *
 * ToneCard 번호 배지(20px 원)에 긴 글이 들어가 겹치던 것 — 취득 경위 블록 3곳은 배지를 없애고(제목이 이미 설명한다),
 * 짧은 조문 표시(`§71의2`·`§53의2`)는 줄바꿈 없이 가로로 늘어나는 배지가 된다. jsdom은 배치를 계산하지 않아 클래스·DOM으로 확인한다.
 * (헤드리스 Chromium 실측 — 수정 전: 「§71의2」 scrollHeight 25px · 「양도 주택 취득 경위」 40px > 배지 20px)
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, screen } from "@testing-library/react";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { SellingHouseOriginBlock } from "@/components/calc/transfer/SellingHouseOriginBlock";
import { HouseEntryNewHouseOriginBlock } from "@/components/calc/transfer/HouseEntryNewHouseOriginBlock";
import { HouseEntrySecondHomeCompareBlock } from "@/components/calc/transfer/HouseEntrySecondHomeCompareBlock";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";

afterEach(cleanup);

const row = { id: "b", region: "capital", acquisitionDate: "2025-09-15" } as HouseEntry;
const badges = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>("span.rounded-full")];

describe("번호 배지", () => {
  it.each([
    ["양도 주택 취득 경위", () => <SellingHouseOriginBlock asset={{}} onUpdate={vi.fn()} />],
    ["취득 경위", () => <HouseEntryNewHouseOriginBlock house={row} onUpdate={vi.fn()} />],
    ["세컨드홈 비교", () => <HouseEntrySecondHomeCompareBlock house={row} onUpdate={vi.fn()} />],
  ])("「%s」 배지를 두지 않는다", (badge, ui) => {
    const { container } = render(ui());
    expect(badges(container).map((e) => e.textContent)).not.toContain(badge);
  });

  it("짧은 조문 표시는 줄바꿈 없이 가로로 늘어난다 · 높이는 그대로", () => {
    render(<ToneCard tone="rose" sectionNum="§71의2" title="제목" />);
    const cls = screen.getByText("§71의2").className.split(/\s+/);
    expect(cls).toEqual(expect.arrayContaining(["min-w-5", "h-5", "whitespace-nowrap", "shrink-0"]));
    expect(cls).not.toContain("w-5");
  });

  it("대조 — 1~2자 번호 배지는 20px 원 그대로", () => {
    render(<ToneCard tone="rose" sectionNum={2} title="제목" />);
    const cls = screen.getByText("2").className.split(/\s+/);
    expect(cls).toEqual(expect.arrayContaining(["h-5", "w-5"]));
    expect(cls).not.toContain("px-0.5");
  });
});
