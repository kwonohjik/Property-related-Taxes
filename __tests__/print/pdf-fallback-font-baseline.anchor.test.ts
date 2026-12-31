/**
 * 대체 글꼴(원문자·한자)이 섞인 칸도 같은 행의 다른 칸과 글자 기준선·행 높이가 같아야 한다.
 * react-pdf는 줄의 기준선을 그 줄 글꼴 ascent의 최댓값으로 잡는다 — `alignFallbackMetrics`가 대체 글꼴을 본문에 맞춘다.
 * 로컬 시험 글꼴은 치수가 모두 같아, 대체 글꼴에 IBM Plex·Noto의 치수를 입혀 재현한다.
 */
import path from "node:path";
import React from "react";
import { Document, Font, Page, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { describe, expect, it, vi } from "vitest";

const FILE = path.resolve(__dirname, "../../node_modules/pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf");
type Metrics = { ascent: number; descent: number; unitsPerEm: number };
type Fonts = typeof import("@/lib/pdf/fonts");

/** 같은 파일을 등록하고, 로드 뒤 세로 치수를 주어진 em 값으로 바꾼다 */
function register(family: string, ascent: number, descent: number) {
  Font.register({ family, src: FILE });
  const source = Font.getRegisteredFonts()[family].sources[0];
  const load = source.load.bind(source);
  source.load = async () => {
    await load();
    const data = source.data as unknown as Metrics;
    Object.defineProperty(data, "ascent", { value: ascent * data.unitsPerEm, configurable: true });
    Object.defineProperty(data, "descent", { value: descent * data.unitsPerEm, configurable: true });
  };
}

/** 2행 표 — 1행 왼쪽 칸에만 대체 글꼴 글자 「X」가 섞인다. 각 글자의 기준선 y */
async function baselines(body: string, fallback: string) {
  const cell = (child: React.ReactNode) => React.createElement(Text, { style: { width: 100, fontSize: 10 } }, child);
  const row = (...cells: React.ReactNode[]) => React.createElement(View, { style: { flexDirection: "row" } }, ...cells);
  const mark = React.createElement(Text, { style: { fontFamily: fallback } }, "X");
  const doc = React.createElement(
    Document,
    null,
    React.createElement(
      Page,
      { style: { fontFamily: body, padding: 30 } },
      row(cell(["name", mark]), cell("amount")),
      row(cell("next")),
    ),
  );
  const buf = await renderToBuffer(doc);
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(buf), verbosity: 0 }).promise;
  const items = (await (await pdf.getPage(1)).getTextContent()).items as { str: string; transform: number[] }[];
  const y = (s: string) => items.find((i) => i.str.includes(s))!.transform[5];
  return { name: y("name"), amount: y("amount"), next: y("next") };
}

describe("PDF 대체 글꼴 기준선", () => {
  it.each([
    ["IBM Plex(원문자)", 1.085, -0.415],
    ["Noto(한자)", 1.16, -0.288],
  ])("%s — 보정하면 같은 행 기준선과 행 높이가 같다", async (name, ascent, descent) => {
    const { alignFallbackMetrics } = await vi.importActual<Fonts>("@/lib/pdf/fonts");
    register(`body ${name}`, 0.844, -0.156);
    register(`raw ${name}`, ascent, descent);
    register(`aligned ${name}`, ascent, descent);
    alignFallbackMetrics(`body ${name}`, [`aligned ${name}`]);

    const raw = await baselines(`body ${name}`, `raw ${name}`);
    expect(raw.amount - raw.name).toBeCloseTo((ascent - 0.844) * 10, 1); // 보정이 없으면 어긋난다

    const aligned = await baselines(`body ${name}`, `aligned ${name}`);
    expect(aligned.name).toBeCloseTo(aligned.amount, 2);
    const plain = await baselines(`body ${name}`, `body ${name}`); // 대체 글꼴이 없는 같은 표
    expect(aligned.name - aligned.next).toBeCloseTo(plain.name - plain.next, 2); // 행 높이
    expect(raw.name - raw.next).not.toBeCloseTo(plain.name - plain.next, 0);
  });

  it("registerFonts가 두 대체 글꼴에 보정을 건다", async () => {
    const actual = await vi.importActual<Fonts>("@/lib/pdf/fonts");
    actual.registerFonts();
    const fonts = Font.getRegisteredFonts();
    const stub = (family: string, data: Metrics) => {
      const source = fonts[family].sources.find((s) => s.fontWeight === 400)!;
      source.data = data as never;
      source.loadResultPromise = Promise.resolve();
      return source;
    };
    stub("NanumGothic", { ascent: 844, descent: -156, unitsPerEm: 1000 });
    for (const family of ["BesshiEnclosed", "HanjaFallback"]) {
      const data = { ascent: 1160, descent: -288, unitsPerEm: 1000 };
      await stub(family, data).load();
      expect([data.ascent, data.descent]).toEqual([844, -156]);
    }
  });
});
