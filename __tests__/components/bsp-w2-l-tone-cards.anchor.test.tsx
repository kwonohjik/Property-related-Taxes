/**
 * anchor — 건물 기준시가 리뷰(2026-11-30) 묶음 L: F-42 인라인 톤 → <ToneCard>(tones.ts 단일 소스).
 *
 * 안내 박스·섹션 카드가 `rounded-md bg-violet-50 … text-violet-700` 같은 인라인 톤으로 박혀 있어
 * tones.ts 를 바꿔도 따라가지 못했다(check-tone-classes.sh 는 정적 리터럴을 못 잡는다).
 *
 * 1. 소스 가드 — 대상 6개 파일에 「둥근 모서리 + 연한 톤 배경」 인라인 박스가 다시 생기지 않는다.
 * 2. 렌더 — 교체한 박스가 ToneCard 의 톤 토큰(TONE[tone].card)을 달고, **문구·data-testid 는 그대로**다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { BuildingStdPriceForm } from "@/components/calc/building-std-price/BuildingStdPriceForm";
import { ApartmentConversionSection } from "@/components/calc/building-std-price/ApartmentConversionSection";
import { initialApartmentConversionForm } from "@/lib/calc/building-std-price-form";
import { TONE } from "@/components/calc/shared/tones";

afterEach(cleanup);

const DIR = "components/calc/building-std-price";
const FILES = [
  "BuildingStdTransferSections.tsx",
  "AdjustmentRateModal.tsx",
  "ApartmentConversionSection.tsx",
  "CompositePartsSection.tsx",
  "BuildingStdPriceForm.tsx",
  "BuildingStdValuationSections.tsx",
];

describe("F-42 소스 가드 — 인라인 톤 박스 금지", () => {
  it.each(FILES)("%s: 둥근 박스 + 연한 톤 배경 인라인이 없다", (file) => {
    const src = readFileSync(path.join(process.cwd(), DIR, file), "utf8");
    const hits = src
      .split("\n")
      .map((line, i) => ({ line, n: i + 1 }))
      .filter(({ line }) => !/^\s*(\*|\/\/|\/\*)/.test(line))
      .filter(({ line }) =>
        /rounded-(md|lg)[^"`]*\bbg-(amber|violet|rose|sky|emerald)-(50|100)/.test(line),
      );
    expect(hits).toEqual([]);
  });
});

/** 안내 문장 `<p>` 바로 위 = ToneCard 외곽. */
function noteCardOf(p: HTMLElement): HTMLElement {
  return p.parentElement!;
}
/** 제목 `<p>` → 헤더 flex → ToneCard 외곽. */
function titledCardOf(title: HTMLElement): HTMLElement {
  return title.parentElement!.parentElement!;
}

describe("F-42 렌더 — 문구·testid 불변 + ToneCard 톤 토큰", () => {
  it("양도 전용 취득 시점 안내(bsp-transfer-only-note)", () => {
    render(
      <BuildingStdPriceForm
        lockedTaxType="transfer"
        initialForm={{ singleTimePoint: "transfer", acquisitionYear: "2015", transferYear: "2025" }}
        onResult={() => {}}
      />,
    );
    const note = screen.getByTestId("bsp-transfer-only-note");
    expect(note.textContent).toContain("양도당시 기준시가는 양도 시점 정보만으로 산정됩니다");
    expect(noteCardOf(note).className).toContain(TONE.amber.card);
  });

  it("소재지(공시지가 조회용) 섹션 카드", () => {
    render(<BuildingStdPriceForm lockedTaxType="transfer" onResult={() => {}} />);
    const title = screen.getByText("소재지 (공시지가 조회용)");
    expect(titledCardOf(title).className).toContain(TONE.rose.card);
  });

  it("공동주택 환산 안내 박스", () => {
    render(
      <ApartmentConversionSection
        value={{ ...initialApartmentConversionForm }}
        onChange={() => {}}
        acquisitionYear="1995"
      />,
    );
    const note = screen.getByText(/공동주택기준시가가 고시되기 전에 취득한 경우/);
    expect(noteCardOf(note).className).toContain(TONE.violet.card);
  });
});
