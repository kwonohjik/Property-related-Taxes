/**
 * 부표 4(갑)(을)의 서식 문구·열·줄 — 화면(HTML 표)과 PDF(react-pdf)가 함께 쓰는 단일 출처.
 * 문구는 상증법 시행규칙 별지 제9호서식 부표 4 〈개정 2020. 3. 13.〉 원문. 열 폭(%)은 서식 원본과 다르다 —
 * 원본의 ⑯ 차입금액 칸이 좁아 백억 원대 금액이 들어가지 않으므로 금액 칸을 넓혔다(A4 가로 기준).
 */
import type { Buppyo4AssetSummary, Buppyo4Data, Buppyo4DetailRow, Buppyo4Summary } from "@/lib/calc/besshi-buppyo-4-data";
import type { PresumedUse } from "@/lib/tax-engine/types/inheritance-gift.types";

export const BP4 = {
  subtitleGap: "[별지 제9호서식 부표 4(갑)] (2020. 3. 13. 개정)",
  subtitleEul: "[별지 제9호서식 부표 4(을)] (2020. 3. 13. 개정)",
  titleGap: "상속개시전 1(2)년 이내 처분재산ㆍ채무부담내역 및 사용처소명명세서 (갑)",
  titleEul: "상속개시전 1(2)년 이내 처분재산ㆍ채무부담내역 및 사용처소명명세서 (을)",
  side: "(앞쪽)",
  gapAsset: "가. 처분재산(인출금액) 명세",
  gapDebt: "나. 부담채무 명세",
  gapTotal: "다. 추정상속재산가액 합계액(⑨ + ⑱) :",
  eulAsset: "가. 처분재산 및 인출내역 사용명세내역",
  eulDebt: "나. 부담채무 상세내역",
  attachLabel: "신고인 제출서류",
  attach: "사용처를 확인할 수 있는 증명서류",
  footer: "210mm×297mm[백상지 80g/㎡]",
} as const;

export const BP4_HANDWRITE_NOTE =
  "(을)에서 비어 있는 칸은 추정상속재산 편집 창의 「사용처 소명」에서 입력하거나 인쇄 후 수기로 작성하세요.";

/** (을) 가·나의 서식 줄 수 — 넘으면 줄이 늘어난다 */
const MIN_ROWS = 10;

export type Bp4Col = { label: string; w: number } | { label: string; children: Bp4Col[] };

export const bp4ColWidth = (c: Bp4Col): number =>
  "children" in c ? c.children.reduce((s, x) => s + bp4ColWidth(x), 0) : c.w;
export const bp4Leaves = (cols: Bp4Col[]): { label: string; w: number }[] =>
  cols.flatMap((c) => ("children" in c ? bp4Leaves(c.children) : [c]));

export const BP4_GAP_ASSET_COLS: Bp4Col[] = [
  { label: "① 재산 구분", w: 16 },
  { label: "② 처분(인출)\n금액 합계", w: 12 },
  { label: "③ ②금액 1년 이내\n2억 이상 여부\n(2년 이내 5억 이상)", w: 13 },
  { label: "④ 소명금액 합계", w: 12 },
  { label: "⑤ 미소명금액\n합계", w: 12 },
  { label: "⑥ 차감가액\n[(②)×20%, 2억원) 중\n작은 금액]", w: 13 },
  { label: "⑦ 상속추정여부\n(⑤ > ⑥)", w: 10 },
  { label: "⑧ 추정상속재산가액\n(⑤ - ⑥)", w: 12 },
];

export const BP4_GAP_DEBT_COLS: Bp4Col[] = [
  { label: "⑩ 재산 구분", w: 16 },
  { label: "⑪ 차입금액 합계", w: 12 },
  { label: "⑫ ⑪금액 1년 이내\n2억 이상 여부\n(2년 이내 5억 이상)", w: 13 },
  { label: "⑬ 소명금액 합계", w: 12 },
  { label: "⑭ 미소명금액\n합계", w: 12 },
  { label: "⑮ 차감가액\n[(⑪)×20%, 2억원) 중\n작은 금액]", w: 13 },
  { label: "⑯ 상속추정여부\n(⑭ > ⑮)", w: 10 },
  { label: "⑰ 상속추정재산가액\n(⑭ - ⑮)", w: 12 },
];

export const BP4_EUL_ASSET_COLS: Bp4Col[] = [
  { label: "① 재산종류\n코드", w: 6 },
  { label: "② 재산 소재지\n(계좌번호, 사업자번호 등)", w: 17 },
  { label: "③ 처분일\n(인출일)", w: 8 },
  { label: "④ 처분금액\n(인출금액)", w: 10 },
  {
    label: "사용처",
    children: [
      { label: "⑤ 사용용도", w: 7.5 },
      { label: "⑥ 사용일자", w: 7 },
      { label: "⑦ 사용처\n소명금액", w: 10 },
      { label: "⑧ 소명증빙", w: 6.5 },
      {
        label: "⑨ 거래상대방",
        children: [
          { label: "주민등록번호\n(사업자번호)", w: 8 },
          { label: "성명\n(상호)", w: 6 },
          { label: "관계", w: 4 },
        ],
      },
    ],
  },
  { label: "⑩ 미소명\n금액\n(④ - ⑦)", w: 10 },
];

export const BP4_EUL_DEBT_COLS: Bp4Col[] = [
  { label: "⑪ 금융기관등\n차입여부", w: 7.5 },
  {
    label: "⑫ 채권자",
    children: [
      { label: "주민등록번호\n(사업자번호)", w: 7 },
      { label: "성명\n(상호)", w: 8.5 },
    ],
  },
  { label: "⑬ 차입일", w: 7 },
  { label: "⑭ 상환\n(예정)일", w: 5 },
  { label: "⑮ 약정\n이자율", w: 4.5 },
  { label: "⑯ 차입\n금액", w: 10.3 },
  {
    label: "사용처",
    children: [
      { label: "⑰ 사용\n용도", w: 5 },
      { label: "⑱ 사용\n일자", w: 5 },
      { label: "⑲ 사용처\n소명금액", w: 10.3 },
      { label: "⑳ 소명\n증빙", w: 5 },
      {
        label: "㉑ 거래상대방",
        children: [
          { label: "주민등록번호\n(사업자번호)", w: 7 },
          { label: "성명\n(상호)", w: 4.6 },
          { label: "관계", w: 3 },
        ],
      },
    ],
  },
  { label: "㉒ 미소명\n금액\n(⑯ - ⑲)", w: 10.3 },
];

/** shaded = 서식에서 회색으로 막아 둔 칸 */
export interface Bp4Cell {
  text: string;
  kind: "label" | "center" | "text" | "amount" | "shaded";
}
export interface Bp4Row {
  id: string;
  cells: Bp4Cell[];
}

const amount = (v: number | null): Bp4Cell => ({ kind: "amount", text: v === null ? "" : v.toLocaleString("ko-KR") });
const label = (text: string): Bp4Cell => ({ kind: "label", text });
const center = (text = ""): Bp4Cell => ({ kind: "center", text });
const shaded: Bp4Cell = { kind: "shaded", text: "" };
const yesNo = (v: boolean | null): Bp4Cell => center(`[${v === true ? "√" : " "}]여 [${v === false ? "√" : " "}]부`);

const ASSET_LABEL: Record<Buppyo4AssetSummary["code"], string> = {
  "01": "01.현금ㆍ예금 및\n유가증권",
  "02": "02.부동산 및\n부동산에 관한 권리",
  "03": "03.기타재산\n(위 재산 제외)",
};

const totalRow = (id: string, text: string, v: number | null): Bp4Row => ({
  id,
  cells: [label(text), shaded, shaded, shaded, shaded, shaded, shaded, amount(v)],
});

const summaryCells = (s: Buppyo4Summary): Bp4Cell[] => [
  amount(s.amount),
  yesNo(s.threshold),
  amount(s.verified),
  amount(s.unverified),
  amount(s.deduction),
  yesNo(s.presumed),
  amount(s.added),
];

export const bp4GapAssetRows = (d: Buppyo4Data): Bp4Row[] => [
  ...d.assets.map((a) => ({
    id: `gap-${a.code}`,
    cells: [label(ASSET_LABEL[a.code]), ...summaryCells(a)],
  })),
  totalRow("gap-asset-total", "⑨ 계", d.assetTotal),
];

/** Ⅱ의 ⑫·⑮는 서식이 막아 둔 칸이다. */
export const bp4GapDebtRows = (d: Buppyo4Data): Bp4Row[] => [
  {
    id: "gap-debt-1",
    cells: [label("부담채무Ⅰ\n(국가, 지자체,\n금융기관으로부터 차입)"), ...summaryCells(d.debtInstitution)],
  },
  {
    id: "gap-debt-2",
    cells: [
      label("부담채무Ⅱ\n(국가, 지자체, 금융기관이\n아닌 자로부터 차입)"),
      ...summaryCells(d.debtOther).map((c, i) => (i === 1 || i === 4 ? shaded : c)),
    ],
  },
  totalRow("gap-debt-total", "⑱ 계", d.debtTotal),
];

/** 사용처가 여럿이면 둘째부터 이어지는 줄에 적는다 — 그 줄의 재산·금액·미소명 칸은 비운다 */
type EulLine = { r: Buppyo4DetailRow; use?: PresumedUse; first: boolean } | null;

const eulLines = (rows: Buppyo4DetailRow[]): EulLine[] =>
  rows.flatMap((r) => (r.detail?.uses?.length ? r.detail.uses : [undefined]).map((use, i) => ({ r, use, first: i === 0 })));

function padRows(idPrefix: string, rows: Buppyo4DetailRow[], toCells: (line: EulLine) => Bp4Cell[]): Bp4Row[] {
  const lines = eulLines(rows);
  const count = Math.max(MIN_ROWS, lines.length);
  return Array.from({ length: count }, (_, i) => ({ id: `${idPrefix}-${i}`, cells: toCells(lines[i] ?? null) }));
}

const text = (v = ""): Bp4Cell => ({ kind: "text", text: v });

/** 사용용도 · 사용일자 · 소명금액 · 증빙 · 상대방 번호 · 성명 · 관계 — 사용처 상세가 없으면 확인 금액만 */
const useCells = (line: EulLine): Bp4Cell[] => {
  const u = line?.use;
  return [
    text(u?.purpose),
    center(u?.date),
    amount(u ? u.amount : (line?.r.verified ?? null)),
    text(u?.evidence),
    center(u?.payeeId),
    text(u?.payeeName),
    center(u?.payeeRelation),
  ];
};

export const bp4EulAssetRows = (d: Buppyo4Data): Bp4Row[] =>
  padRows("eul-asset", d.assetRows, (line) => {
    const r = line?.first ? line.r : null;
    return [center(r?.code), text(r?.name), center(r?.date), amount(r?.amount ?? null), ...useCells(line), amount(r?.unverified ?? null)];
  });

export const bp4EulDebtRows = (d: Buppyo4Data): Bp4Row[] =>
  padRows("eul-debt", d.debtRows, (line) => {
    const r = line?.first ? line.r : null;
    return [
      yesNo(r?.lender ? r.lender === "institution" : null),
      center(r?.detail?.creditorId),
      text(r?.name),
      center(r?.date),
      center(r?.detail?.repayDate),
      center(r?.detail?.interestRate),
      amount(r?.amount ?? null),
      ...useCells(line),
      amount(r?.unverified ?? null),
    ];
  });
