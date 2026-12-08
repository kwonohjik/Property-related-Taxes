/**
 * PDF 글꼴 — CDN 첫 로드가 실패해도 같은 세션에서 다시 시도하면 받아진다 (RO2612 pdf-core-12).
 *
 * 결함: react-pdf `FontSource.load`는 첫 로드 promise(`loadResultPromise`)를 캐시한다. 거부된 promise도
 * 그대로 남아 다시 fetch하지 않았다 → 네트워크가 잠깐 끊겨 PDF가 한 번 실패하면, 복구 뒤 다시 눌러도
 * 새로 고치기 전까지 같은 오류가 즉시 반복됐다.
 *
 * node 프로젝트(`.test.ts`)라 jsdom 쪽 setup의 `registerFonts` 대체(로컬 글꼴) mock이 걸리지 않는다 —
 * 실제 `registerFonts()`가 CDN URL로 등록하고, fetch만 가짜로 바꾼다.
 */
import fs from "node:fs";
import path from "node:path";
import { it, expect, vi, afterEach } from "vitest";
import { Font } from "@react-pdf/renderer";
import { registerFonts, BESSHI_FONT_STACK } from "@/lib/pdf/fonts";

const FONT_BYTES = fs.readFileSync(
  path.resolve(__dirname, "../../../node_modules/pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf"),
);

afterEach(() => {
  vi.unstubAllGlobals();
});

it("글꼴 첫 fetch 실패 → 두 번째 시도는 다시 받아서 성공한다", async () => {
  let calls = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      calls += 1;
      if (calls === 1) throw new TypeError("fetch failed");
      return new Response(FONT_BYTES);
    }),
  );
  registerFonts();
  const descriptor = { fontFamily: "NanumGothic", fontWeight: 400 };

  await expect(Font.load(descriptor)).rejects.toThrow("fetch failed");
  await expect(Font.load(descriptor)).resolves.toBeUndefined();
  expect(calls).toBe(2);
  expect(Font.getFont(descriptor)?.data).toBeTruthy();

  // 성공한 뒤에는 다시 받지 않는다(캐시 유지)
  await Font.load(descriptor);
  expect(calls).toBe(2);
});

it("한자 대체 글꼴이 스택 맨 끝에 등록된다 (RO2612 r2-pdf-robust-03)", () => {
  registerFonts();
  const last = BESSHI_FONT_STACK[BESSHI_FONT_STACK.length - 1];
  expect(BESSHI_FONT_STACK[0]).toBe("NanumGothic");
  expect(Font.getRegisteredFontFamilies()).toContain(last);
  const src = Font.getRegisteredFonts()[last].sources[0].src;
  expect(src).toMatch(/NotoSansKR-Regular\.otf$/);
});
