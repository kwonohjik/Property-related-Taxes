/**
 * 별지 제1호서식 부표 2 문안·줄 정의 — 화면·PDF 공유. 항목명은 서식 원문을 그대로 적는다.
 */
import type { Besshi1Buppyo2Data } from "@/lib/calc/besshi-1-buppyo-2-data";
import type { Bfb1Cell, Bfb1Block } from "../besshi-1-buppyo-1/besshi-1-buppyo-1-table";

export const BFB2 = {
  subtitle: "[별지 제1호서식 부표 2] (2025. 3. 21. 개정)",
  title: "가업용 자산 명세",
  unit: "(단위 : 원)",
  footer: "210mm×297mm[백상지 80g/㎡(재활용품)]",
} as const;

/** 서식의 빈 줄 수 */
const MIN_ROWS = 18;

export function bfb2Blocks(d: Besshi1Buppyo2Data): Bfb1Block[] {
  const cell = (text: string, w: number, kind: Bfb1Cell["kind"]): Bfb1Cell => ({ text, w, kind });
  const count = Math.max(MIN_ROWS, d.rows.length);
  return [
    {
      title: "",
      rows: [
        { key: "head", cells: [cell("일련번호", 10, "head"), cell("구분코드", 10, "head"), cell("소재지, 지목, 명칭 등", 55, "head"), cell("평가액", 25, "head")] },
        ...Array.from({ length: count }, (_, i) => {
          const r = d.rows[i];
          return {
            key: `row-${i + 1}`,
            cells: [
              cell(r ? String(i + 1) : "", 10, "head"),
              cell(r?.code ?? "", 10, "head"),
              cell(r?.name ?? "", 55, "label"),
              cell(r?.value === null || r?.value === undefined ? "" : r.value.toLocaleString("ko-KR"), 25, "amount"),
            ],
          };
        }),
      ],
    },
  ];
}
