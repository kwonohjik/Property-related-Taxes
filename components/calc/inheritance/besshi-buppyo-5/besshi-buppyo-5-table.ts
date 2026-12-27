/**
 * 부표 5의 서식 문구·열·줄 — 화면(HTML 표)과 PDF(react-pdf)가 함께 쓰는 단일 출처.
 * 문구는 상증법 시행규칙 별지 제9호서식 부표 5 〈개정 2020. 3. 13.〉 원문.
 */
import type { Buppyo5Sheet } from "@/lib/calc/besshi-buppyo-5-data";

export const BP5 = {
  subtitle: "[별지 제9호서식 부표 5] (2020. 3. 13. 개정)",
  title: "영리법인 상속세 면제 및 납부 명세서",
  ga: "가. 상속세 면제대상 영리법인",
  na: "나. 상속세 납부 대상자",
  footer: "210mm×297mm[백상지 80g/㎡]",
} as const;

export interface Bp5Cell {
  text: string;
  kind: "center" | "text" | "amount";
  /** 열 폭(%) */
  w: number;
  colSpan?: number;
}

/** 가. 2단 — 5칸 격자(② ③ ④ ⑤는 2칸씩) */
export const BP5_GA_COLS = [22, 20, 14, 22, 22];

export const BP5_GA_HEADS: Omit<Bp5Cell, "kind">[][] = [
  [
    { text: "① 법인명", w: 22 },
    { text: "② 사업자등록번호", w: 34, colSpan: 2 },
    { text: "③ 사업장 소재지", w: 44, colSpan: 2 },
  ],
  [
    { text: "④ 영리법인이 받았거나 받을 상속 재산가액 (유증 등 재산가액)", w: 42, colSpan: 2 },
    { text: "⑤ 영리법인에게 면제된 상속세액\n(면제세액)", w: 36, colSpan: 2 },
    { text: "⑥ (④ ×10%)", w: 22 },
  ],
];

export const BP5_NA_COLS: { label: string; w: number }[] = [
  { label: "⑦ 구분", w: 24 },
  { label: "⑧ 성명", w: 16 },
  { label: "⑨ 주민등록번호", w: 24 },
  { label: "⑩ 지분율", w: 14 },
  { label: "⑪ 면제분 납부세액\n[(⑤-⑥)×⑩]", w: 22 },
];

/** 나.의 서식 줄 수 — 주주가 넘으면 줄이 늘어난다 */
const MIN_ROWS = 5;

const won = (v: number): string => v.toLocaleString("ko-KR");

/** 가.의 값 2줄 — 순서·폭은 BP5_GA_HEADS와 같다 */
export function bp5GaRows(s: Buppyo5Sheet): Bp5Cell[][] {
  const [identity, money] = BP5_GA_HEADS;
  const fill = (heads: Omit<Bp5Cell, "kind">[], kind: Bp5Cell["kind"], texts: string[]) =>
    heads.map((h, i): Bp5Cell => ({ ...h, kind, text: texts[i] }));
  return [
    fill(identity, "text", [s.name, s.bizNo, s.address]),
    fill(money, "amount", [won(s.value), won(s.exempted), won(s.tenPercent)]),
  ];
}

export function bp5NaRows(s: Buppyo5Sheet): Bp5Cell[][] {
  return Array.from({ length: Math.max(MIN_ROWS, s.rows.length) }, (_, i) => {
    const r = s.rows[i];
    const [relation, name, rrn, ratio, payment] = BP5_NA_COLS;
    return [
      { kind: "center", w: relation.w, text: r?.relation ?? "" },
      { kind: "center", w: name.w, text: r?.name ?? "" },
      { kind: "center", w: rrn.w, text: r?.residentNumber ?? "" },
      { kind: "amount", w: ratio.w, text: r?.ratioText ?? "" },
      { kind: "amount", w: payment.w, text: r ? won(r.payment) : "" },
    ];
  });
}

export function bp5TotalRow(s: Buppyo5Sheet): Bp5Cell[] {
  const [relation, name, rrn, ratio, payment] = BP5_NA_COLS;
  return [
    { kind: "center", w: relation.w, text: "계" },
    { kind: "center", w: name.w + rrn.w, text: "", colSpan: 2 },
    { kind: "amount", w: ratio.w, text: s.ratioTotalText },
    { kind: "amount", w: payment.w, text: won(s.paymentTotal) },
  ];
}
