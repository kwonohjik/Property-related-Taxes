/**
 * 별지 제9호서식 부표 7 문안·줄 정의 — 화면·PDF 공유. 항목명은 서식 원문을 그대로 적는다.
 */
import type { DeferralRecaptureResult, DeferralViolationCode } from "@/lib/tax-engine/deductions/family-business-deferral-recapture";
import { TAX_CREDIT } from "@/lib/tax-engine/legal-codes/inheritance-gift-tax-credit";
import type { Bfb1Cell, Bfb1Block } from "../besshi-1-buppyo-1/besshi-1-buppyo-1-table";

export interface Besshi7Data {
  deathDate: string;
  code: DeferralViolationCode;
  deferredTax: number;
  result: DeferralRecaptureResult;
  /** 6. 재차 납부유예를 신청하는가 (법 §72의2⑥ — 03·05) */
  reapply: boolean;
}

export const BP7 = {
  subtitle: "[별지 제9호서식 부표 7] (2024. 3. 22. 개정)",
  title: "가업상속 납부유예 사후관리추징사유 신고 및 자진납부 계산서",
  statement: "「상속세 및 증여세법」 제72조의2제4항 및 같은 법 시행령 제69조의3제8항에 따라 가업상속 납부유예 사후관리추징사유 신고 및 자진납부 계산서를 제출합니다.",
  reapplyStatement: "「상속세 및 증여세법」 제72조의2제6항에 따라 납부유예를 신청합니다.",
  sign: "년    월    일        신고인 (서명 또는 인)        세무대리인 (서명 또는 인)",
  office: "세무서장  귀하",
  footer: "210mm×297mm[백상지 80g/㎡]",
} as const;

const won = (n: number) => n.toLocaleString("ko-KR");
const pct = (n: number) => `${Number(n.toFixed(2))}%`;

function ratioText(r: DeferralRecaptureResult): string {
  return pct((r.numerator / r.denominator) * 100);
}

export function bp7Blocks(d: Besshi7Data): Bfb1Block[] {
  const c = (text: string, w: number, kind: Bfb1Cell["kind"] = "label"): Bfb1Cell => ({ text, w, kind });
  const line = (key: string, label: string, value: string) => ({ key, cells: [c(label, 55, "head"), c(value, 45, "amount")] });
  const list = (prefix: string, heads: string[]) => [
    { key: `${prefix}-head`, cells: heads.map((t) => c(t, 20, "head")) },
    { key: `${prefix}-1`, cells: heads.map(() => c("", 20)) },
    { key: `${prefix}-2`, cells: heads.map(() => c("", 20)) },
    { key: `${prefix}-sum`, cells: [c("계", 80, "head"), c("", 20)] },
  ];
  const { result: r } = d;
  const rates = [...new Set(r.segments.map((s) => pct(s.annualRate * 100)))].join(" → ");
  return [
    {
      title: "",
      rows: [
        { key: "filer", cells: [c("신고인", 12, "head"), c("① 성 명", 14), c("", 24), c("② 주민등록번호", 18), c("", 18), c("피상속인과의 관계", 14)] },
        { key: "filer-addr", cells: [c("", 12, "head"), c("③ 주 소", 14), c("", 60), c("전자우편주소", 14)] },
        { key: "decedent", cells: [c("피상속인", 12, "head"), c("④ 성 명", 14), c("", 24), c("⑤ 주민등록번호", 18), c("", 32)] },
        { key: "decedent-addr", cells: [c("", 12, "head"), c("⑥ 주 소", 14), c("", 74)] },
        { key: "date", cells: [c("⑦ 상속개시일", 26, "head"), c(d.deathDate, 74)] },
      ],
    },
    { title: "1. 「소득세법」을 적용받는 가업상속 재산명세", rows: list("indiv", ["⑧ 종류", "⑨ 소재지", "⑩ 수량(면적,톤수)", "⑪ 단 가", "⑫ 가 액"]) },
    { title: "2. 「법인세법」을 적용받는 가업상속 재산명세", rows: list("corp", ["⑬ 상호", "⑭ 사업자등록번호", "⑮ 주식수", "⑯ 1주당 가액 등", "⑰ 가 액"]) },
    { title: "", rows: [line("code", "⑱ 추징사유 유형 코드", d.code)] },
    {
      title: "3. 사후관리 위반에 따라 납부할 상속세액",
      rows: [
        line("19", "⑲ 가업상속 납부유예 받은 상속세", won(d.deferredTax)),
        line("20", "⑳ 처분비율(또는 감소한 지분율 ÷ 상속개시일 현재 지분율)", ratioText(r)),
        line("21", "㉑ 추징되는 상속세(⑲ × ⑳)", won(r.recaptureTax)),
      ],
    },
    {
      title: "4. 이자상당액",
      rows: [line("22", "㉒ 일수", won(r.days)), line("23", "㉓ 이자율", rates), line("24", "㉔ 이자상당액(㉑ × ㉒ × ㉓)", won(r.interest))],
    },
    { title: "5. 납부할 세액", rows: [line("25", "㉕ 납부할 세액(㉑ + ㉔)", won(r.payable))] },
  ];
}

export const reapplyBlocks = (d: Besshi7Data): Bfb1Block[] => [
  {
    title: "",
    rows: [
      {
        key: "reapply",
        cells: [
          { text: "6. 재차 납부유예를 신청하는 상속세 (5. 납부할 세액)", w: 55, kind: "head" },
          { text: d.reapply ? won(d.result.payable) : "", w: 45, kind: "amount" },
        ],
      },
    ],
  },
];

export function bp7Notes(d: Besshi7Data): string[] {
  const notes = [
    "신고인·피상속인 인적사항과 재산명세(⑧~⑰)는 이 화면에 입력이 없어 비웠습니다. 인쇄 후 작성합니다.",
    "㉒·㉓은 당초 신고기한의 다음 날부터 사유 발생일까지입니다. 이자율이 바뀐 구간은 구간별 율로 계산해 합산했습니다(상증령 §69의3⑦).",
    "신고·납부 기한은 사유가 발생한 날이 속하는 달의 말일부터 6개월입니다(법 §72의2④). 정당한 사유(영 §69의3②)가 있으면 추징하지 않으며, 이 화면은 그 해당 여부를 판정하지 않습니다.",
  ];
  if (d.code === "03") {
    const years = d.result.fullRecaptureYears;
    notes.push(
      years === undefined
        ? `재차 납부유예분의 지분 감소는 기간과 관계없이 감소한 지분 비율만 징수합니다(${TAX_CREDIT.DEFERRAL_RENEWED}).`
        : `지분 감소는 상속개시일부터 ${years}년 이내이면 전부, 그 뒤이면 감소한 지분 비율을 징수합니다(${TAX_CREDIT.DEFERRAL_RECAPTURE}3호 — 2027.7.1. 전 상속은 5년, 이후는 10년에 경영 20년대 가산).`,
    );
  }
  if (d.result.segments.length > 1) {
    notes.push(`구간별: ${d.result.segments.map((s) => `${s.days}일 × ${pct(s.annualRate * 100)} = ${won(s.interest)}원`).join(", ")}`);
  }
  return notes;
}
