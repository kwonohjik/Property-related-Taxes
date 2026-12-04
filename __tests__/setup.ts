import "@testing-library/jest-dom/vitest";
import { vi } from "vitest";

// PDF 글꼴: CDN 대신 로컬 글꼴(`_helpers/pdf-local-fonts.ts` 헤더 — 네트워크 속도로 pre-push가 막히던 것).
vi.mock("@/lib/pdf/fonts", async (importActual) => {
  const { registerLocalTestFonts } = await import("./_helpers/pdf-local-fonts");
  return { ...(await importActual<typeof import("@/lib/pdf/fonts")>()), registerFonts: registerLocalTestFonts };
});
