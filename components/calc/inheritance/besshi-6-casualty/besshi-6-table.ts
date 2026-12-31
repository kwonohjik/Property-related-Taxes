/**
 * 별지 제6호서식 문안·줄 정의 — 화면·PDF 공유. 항목명은 서식 원문(<개정 2016.3.21.>)을 그대로 적는다.
 */
import type { Besshi6CasualtyData } from "@/lib/calc/besshi-6-casualty-data";
import type { Bfb1Block, Bfb1Cell } from "../besshi-1-buppyo-1/besshi-1-buppyo-1-table";

export const B6 = {
  subtitle: "[별지 제6호서식] (2016. 3. 21. 개정)",
  title: "재해손실 공제신고서",
  statement: "「상속세 및 증여세법」 제23조 ㆍ제54조 및 같은 법 시행령 제20조ㆍ제47조에 따라 재해손실 공제신고서를 제출합니다.",
  date: "년  월  일",
  signer: "신고인",
  sign: "(서명 또는 인)",
  office: "세 무 서 장  귀하",
  guideTitle: "작성방법",
  guide: [
    "※ 이 서식은 상속세 및 증여세 신고 중 재해손실공제(「상속세 및 증여세법」 제23조 및 제54조)와 관련한 공제신고서식입니다.",
    "1. \"2. 재난사항\"의 \"재난의 종류\"란은 해당되는 사유에 √ 표시를 적습니다.",
    "2. \"② 보상금 등\"란은 보험금 등의 수령 또는 구상권 등의 행사에 의하여 보전받았거나 보전받을 수 있는 금액의 합계를 적습니다.",
    "3. \"③ 차감액\"란은 \"① 재난으로 손실된 재산가액\"에서 \"② 보상금 등\"을 뺀 가액을 적습니다.",
  ],
  footer: "210mm×297mm[백상지 80g/㎡(재활용품)]",
} as const;

/** 표제 아래 세목 표시 칸 */
export const b6KindLine = (kind: Besshi6CasualtyData["taxKind"]) =>
  `([${kind === "inheritance" ? "√" : " "}] 상속세, [${kind === "gift" ? "√" : " "}] 증여세)`;

const DISASTERS = [
  ["fire", "화재"],
  ["collapse", "붕괴"],
  ["explosion", "폭발"],
  ["environmental", "환경오염사고"],
  ["natural", "자연재해 등"],
] as const;

/** 서식의 명세 줄 수 */
const MIN_ROWS = 10;

const label = (text: string, w: number): Bfb1Cell => ({ text, w, kind: "label" });
const head = (text: string, w: number): Bfb1Cell => ({ text, w, kind: "head" });
const money = (text: string, w: number): Bfb1Cell => ({ text, w, kind: "amount" });
const won = (n: number) => n.toLocaleString("ko-KR");

/** 「신고인 제출서류 · 수수료」 상자 */
export const B6_ATTACH_BLOCKS: Bfb1Block[] = [
  {
    title: "",
    rows: [{ key: "attach", cells: [head("신고인 제출서류", 18), label("재해손실의 사실을 입증할 수 있는 서류", 64), head("수수료 없음", 18)] }],
  },
];

export function b6Blocks(d: Besshi6CasualtyData): Bfb1Block[] {
  // 「기타」는 서식에 칸이 없어 「자연재해 등」에 표시한다(주석은 어댑터)
  const picked = new Set<string>(d.disasterTypes.map((t) => (t === "other" ? "natural" : t)));
  return [
    {
      title: "1. 신고인",
      rows: [
        {
          key: "transferor",
          cells: [head("피상속인(증여자)", 22), head("성명", 12), label(d.transferorName, 24), head("주민등록번호", 18), label(d.transferorResidentNumber, 24)],
        },
        {
          key: "filer",
          cells: [head("신고인 (상속인, 수증자)", 22), head("성명", 12), label(d.filerName, 24), head("주민등록번호", 18), label(d.filerResidentNumber, 24)],
        },
        { key: "address", cells: [head("", 22), head("주소", 12), label("", 66)] },
        { key: "phone", cells: [head("", 22), head("전화번호", 12), label("", 66)] },
      ],
    },
    {
      title: "2. 재난사항",
      rows: [
        {
          key: "disaster",
          cells: [
            head("재난의 종류", 18),
            label(DISASTERS.map(([key, name]) => `[${picked.has(key) ? "√" : " "}]${name}`).join(" "), 46),
            head("재난발생일", 14),
            label(d.disasterDate, 22),
          ],
        },
      ],
    },
    {
      title: "3. 재난으로 인하여 손실ㆍ훼손된 상속(증여) 재산 명세",
      rows: [
        {
          key: "head",
          cells: [head("재산종류", 18), head("소재지", 34), head("① 재난으로 손실된 재산가액", 16), head("② 보상금 등", 16), head("③ 차감액 (① - ②)", 16)],
        },
        ...Array.from({ length: Math.max(MIN_ROWS, d.rows.length) }, (_, i) => {
          const r = d.rows[i];
          return {
            key: `row-${i + 1}`,
            cells: [
              label(r?.kind ?? "", 18),
              label(r?.location ?? "", 34),
              money(r ? won(r.loss) : "", 16),
              money(r ? won(r.compensated) : "", 16),
              money(r ? won(r.net) : "", 16),
            ],
          };
        }),
        { key: "total", cells: [label("", 18), label("", 34), label("", 16), head("④ 합계", 16), money(won(d.total), 16)] },
      ],
    },
  ];
}
