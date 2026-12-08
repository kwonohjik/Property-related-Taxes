/**
 * RO2612 pdf-core-14 · r2-pdf-robust-08 — 파일 다운로드 유틸.
 *  - 파일명 날짜는 한국 달력일(KST). 종전 `toISOString().slice(0,10)`(UTC)은 KST 00:00~08:59에 전날이 붙었다.
 *  - blob URL은 클릭 직후 같은 틱에 해제하지 않는다(다운로드가 비동기로 시작되는 브라우저에서 저장 실패 방지 — 40초 뒤 해제).
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { formatIsoStamp, downloadBlob } from "@/lib/utils/file-download";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("formatIsoStamp — KST 달력일", () => {
  it("KST 2026-12-07 08:30 (= UTC 12-06 23:30) → 2026-12-07", () => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2026, 11, 6, 23, 30));
    expect(formatIsoStamp()).toBe("2026-12-07");
  });
  it("KST 2026-12-07 23:59 (= UTC 12-07 14:59) → 2026-12-07", () => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2026, 11, 7, 14, 59));
    expect(formatIsoStamp()).toBe("2026-12-07");
  });
});

describe("downloadBlob — blob URL 해제 시점", () => {
  it("클릭 직후에는 해제하지 않고 40초 뒤 해제한다", () => {
    vi.useFakeTimers();
    const revoke = vi.fn();
    const clicked: string[] = [];
    const a = { href: "", download: "", click: () => clicked.push(a.href), remove: vi.fn() };
    vi.stubGlobal("URL", { createObjectURL: () => "blob:x", revokeObjectURL: revoke });
    vi.stubGlobal("document", { createElement: () => a, body: { appendChild: vi.fn() } });
    downloadBlob({} as Blob, "f.pdf");
    expect(clicked).toEqual(["blob:x"]);
    expect(revoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(40_000);
    expect(revoke).toHaveBeenCalledWith("blob:x");
  });
});
