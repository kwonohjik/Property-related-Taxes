/**
 * anchor — 양도세 단건 출력 항목 목록의 PHD 이름이 주택 종류를 따른다 (2026-12-22 교재 서현동 아파트 사례)
 *
 * 본문 제목은 공동주택이면 「공동주택가격 미공시 취득 환산」인데 목록만 고정 문구 「개별주택가격 미공시 환산」이었다.
 */
import { describe, it, expect } from "vitest";
import { TRANSFER_PRINT_SECTIONS, transferPrintSectionsFor } from "@/lib/print/transfer-print-sections";

const phdLabel = (groups: typeof TRANSFER_PRINT_SECTIONS) =>
  groups.flatMap((g) => g.children).find((c) => c.id === "phd")?.label;

describe("transferPrintSectionsFor — PHD 항목 이름", () => {
  it("공동주택 → 「공동주택가격 미공시 환산」", () => {
    expect(phdLabel(transferPrintSectionsFor(true))).toBe("공동주택가격 미공시 환산");
  });
  it("단독·다가구 → 종전 이름 그대로 · 트리 동일 객체", () => {
    expect(transferPrintSectionsFor(false)).toBe(TRANSFER_PRINT_SECTIONS);
    expect(phdLabel(transferPrintSectionsFor(false))).toBe("개별주택가격 미공시 환산");
  });
  it("공동주택이어도 PHD 외 항목·id·순서·channel은 그대로", () => {
    const strip = (gs: typeof TRANSFER_PRINT_SECTIONS) =>
      gs.map((g) => ({ ...g, children: g.children.map((c) => ({ ...c, label: c.id === "phd" ? "" : c.label })) }));
    expect(strip(transferPrintSectionsFor(true))).toEqual(strip(TRANSFER_PRINT_SECTIONS));
  });
});
