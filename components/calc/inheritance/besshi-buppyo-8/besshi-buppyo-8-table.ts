/**
 * 별지 제9호서식 부표 8 문안·줄 정의 — 화면·PDF 공유. 항목명은 서식 원문을 그대로 적는다.
 */
import type { Besshi8Data } from "@/lib/calc/besshi-buppyo-8-data";
import type { Bfb1Cell, Bfb1Block } from "../besshi-1-buppyo-1/besshi-1-buppyo-1-table";

export const BP8 = {
  subtitle: "[별지 제9호서식 부표 8] (2025. 3. 21. 신설)",
  title: "서화ㆍ골동품 등 상속재산 명세서",
  footer: "210mm×297mm(백상지 80g/㎡)",
} as const;

const HEADS = ["① 일련 번호", "② 상속인 성명", "③ 주민등록번호", "④ 작품 코드", "⑤ 작가명", "⑥ 작품명", "⑦ 제작 년도", "⑧ 재질", "⑨ 크기", "⑩ 평가가액"];
const WIDTHS = [6, 10, 15, 6, 9, 12, 7, 8, 11, 16];
/** 서식의 빈 줄 수 */
const MIN_ROWS = 20;

export function bp8Blocks(d: Besshi8Data): Bfb1Block[] {
  const cells = (texts: string[], kind: Bfb1Cell["kind"]): Bfb1Cell[] =>
    texts.map((text, i) => ({ text, w: WIDTHS[i], kind: kind === "head" ? "head" : i === 9 ? "amount" : "label" }));
  return [
    {
      title: "",
      rows: [
        { key: "head", cells: cells(HEADS, "head") },
        ...Array.from({ length: Math.max(MIN_ROWS, d.rows.length) }, (_, i) => {
          const r = d.rows[i];
          return {
            key: `row-${i + 1}`,
            cells: cells(
              r
                ? [String(i + 1), r.heirName, r.residentNumber, r.workCode, r.artist, r.title, r.year, r.material, r.size, r.value.toLocaleString("ko-KR")]
                : HEADS.map(() => ""),
              "label",
            ),
          };
        }),
      ],
    },
  ];
}
