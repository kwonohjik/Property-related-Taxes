/**
 * 부표 1의 서식 문구·열·줄 — 화면(HTML 표)과 PDF(react-pdf)가 함께 쓰는 단일 출처.
 * 문구는 상증법 시행규칙 별지 제9호서식 부표 1 〈개정 2025. 3. 21.〉 원문.
 */
import type { Buppyo1Box } from "@/lib/calc/besshi-buppyo-1-data";
import type { Buppyo1Data } from "@/lib/calc/besshi-buppyo-1-data";
import type { Buppyo1ItemRow } from "@/lib/calc/besshi-buppyo-1-data";

export const BP1 = {
  subtitle: "[별지 제9호서식 부표 1] (2025. 3. 21. 개정)",
  title: "상속세과세가액계산명세서",
  ga: "가. 상속받은 총재산명세",
  na: "나. 상속세 과세가액 계산",
  place: "③ 소재지·법인명 등",
  footer: "210mm×297mm[백상지 80g/㎡]",
} as const;

export interface Bp1Cell {
  text: string;
  kind: "center" | "text" | "amount";
  /** 열 폭(%) */
  w: number;
  colSpan?: number;
  /** 금액이 아닌 숫자 칸 — 칸보다 길면 줄을 바꾼다 */
  wrap?: boolean;
}

type Column = Omit<Bp1Cell, "text"> & { label: string };

/** 가. 10열 — 3~5번째 열이 ③(국외자산 여부·국가명·소재지)이다. 소재지 열은 서식대로 아랫머리가 비어 있다 */
export const BP1_GA_COLS: readonly Column[] = [
  { label: "① 재산구분코드", kind: "center", w: 6 },
  { label: "② 재산종류 코드", kind: "center", w: 6 },
  { label: "국외자산 여부", kind: "center", w: 8 },
  { label: "국외재산 국가명", kind: "center", w: 7 },
  { label: "", kind: "text", w: 25 },
  { label: "④ 사업자등록번호 (계좌번호,지분)", kind: "center", w: 13 },
  { label: "⑤ 수량(면적)", kind: "amount", w: 9, wrap: true },
  { label: "⑥ 단가", kind: "amount", w: 9 },
  { label: "⑦ 평가가액", kind: "amount", w: 12 },
  { label: "⑧ 평가 기준 코드", kind: "center", w: 5 },
];
/** ③이 묶는 열의 [시작, 끝) */
export const BP1_PLACE_COLS = [2, 5] as const;

/** 가.의 서식 줄 수 — 재산이 넘으면 줄이 늘어난다 */
const MIN_ROWS = 5;
const OVERSEAS = "[ ]여 [ ]부";

const won = (v: number): string => v.toLocaleString("ko-KR");
/** ⑤ — 가상자산 수량은 소수 8자리까지 */
const quantity = (v: number): string => v.toLocaleString("ko-KR", { maximumFractionDigits: 8 });

function gaCells(r: Buppyo1ItemRow | undefined): Bp1Cell[] {
  const texts = [
    r?.kindCode ?? "",
    r?.typeCode ?? "",
    OVERSEAS,
    "",
    r?.locationOrName ?? "",
    r?.bizNo ?? "",
    r?.quantityOrArea == null ? "" : quantity(r.quantityOrArea),
    r?.unitPrice == null ? "" : won(r.unitPrice),
    r ? won(r.valuatedAmount) : "",
    r?.valuationMethodCode ?? "",
  ];
  return BP1_GA_COLS.map(({ kind, w, wrap }, i) => ({ kind, w, wrap, text: texts[i] }));
}

export function bp1GaRows(data: Buppyo1Data): Bp1Cell[][] {
  return Array.from({ length: Math.max(MIN_ROWS, data.rows.length) }, (_, i) => gaCells(data.rows[i]));
}

/** ⑨ 계 — ⑦만 적고 ④⑤⑥⑧은 비운다 */
export function bp1GaTotalRow(data: Buppyo1Data): Bp1Cell[] {
  const labelSpan = BP1_PLACE_COLS[1];
  const label: Bp1Cell = {
    kind: "center",
    text: "⑨ 계",
    colSpan: labelSpan,
    w: BP1_GA_COLS.slice(0, labelSpan).reduce((s, c) => s + c.w, 0),
  };
  const rest = BP1_GA_COLS.slice(labelSpan).map(({ kind, w }, i): Bp1Cell => ({
    kind,
    w,
    text: labelSpan + i === 8 ? won(data.rowsTotal) : "",
  }));
  return [label, ...rest];
}

export interface Bp1NaRow {
  box: Buppyo1Box;
  no: string;
  label: string;
}

/** 나. 열 폭(%) — 묶음 · 칸 번호 · 항목 · 금액 */
export const BP1_NA_WIDTHS = { group: 22, no: 6, label: 50, amount: 22 } as const;

export const BP1_NA_GROUPS: readonly { group: string; rows: readonly Bp1NaRow[] }[] = [
  {
    group: "총상속재산가액",
    rows: [
      { box: "10", no: "⑩", label: "상속재산가액" },
      { box: "11", no: "⑪", label: "상속개시 전 처분재산등 산입액(「상속세 및 증여세법」 제15조)" },
      { box: "12", no: "⑫", label: "합 계" },
    ],
  },
  {
    group: "비과세 재산가액\n(「상속세 및 증여세법」 제12조)",
    rows: [
      { box: "13", no: "⑬", label: "계" },
      { box: "14", no: "⑭", label: "금양(禁養)임야등 가액(「민법」 제1008조의3)" },
      { box: "15", no: "⑮", label: "공공단체 유증 재산가액" },
      { box: "16", no: "⑯", label: "기 타" },
    ],
  },
  {
    group: "과세가액 불산입액",
    rows: [
      { box: "17", no: "⑰", label: "계" },
      { box: "18", no: "⑱", label: "공익법인 출연재산가액(「상속세 및 증여세법」 제16조)" },
      { box: "19", no: "⑲", label: "공익신탁재산가액(「상속세 및 증여세법」 제17조)" },
      { box: "20", no: "⑳", label: "기 타" },
    ],
  },
  {
    group: "공제금액\n(「상속세 및 증여세법」 제14조)",
    rows: [
      { box: "21", no: "㉑", label: "계" },
      { box: "22", no: "㉒", label: "공과금" },
      { box: "23", no: "㉓", label: "장례비용" },
      { box: "24", no: "㉔", label: "채 무" },
    ],
  },
  {
    group: "가산하는 증여재산가액",
    rows: [
      { box: "25", no: "㉕", label: "계(㉖ + ㉗ 또는 ㉖ + ㉘)" },
      { box: "26", no: "㉖", label: "「상속세 및 증여세법」 제13조" },
      { box: "27", no: "㉗", label: "「조세특례제한법」 제30조의5" },
      { box: "28", no: "㉘", label: "「조세특례제한법」 제30조의6" },
    ],
  },
];

export const BP1_NA_LAST: Bp1NaRow = {
  box: "29",
  no: "㉙",
  label: "상 속 세 과 세 가 액 [⑫ - (⑬ + ⑰ + ㉑) + ㉕]",
};

/** 0은 본체 서식과 같은 「—」. 합계 ⑫·㉙는 0도 금액으로 적는다 */
export function bp1Amount(data: Buppyo1Data, box: Buppyo1Box): string {
  const value = data.b[box];
  return value === 0 && box !== "12" && box !== "29" ? "—" : won(value);
}
