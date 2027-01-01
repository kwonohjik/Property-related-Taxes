/**
 * 별지 제9호서식 부표 6 문안·줄 정의 — 화면·PDF 공유. 항목명은 서식 원문을 그대로 적는다.
 */
import type { Besshi6Data } from "@/lib/calc/besshi-buppyo-6-data";
import type { Bfb1Cell, Bfb1Row, Bfb1Block } from "../besshi-1-buppyo-1/besshi-1-buppyo-1-table";

export const BP6 = {
  subtitle: "[별지 제9호서식 부표 6] (2024. 3. 22. 개정)",
  title: "가업(영농)상속공제 사후관리추징사유 신고 및 자진납부 계산서",
  statement:
    "「상속세 및 증여세법」 제18조의2(제18조의3) 및 같은 법 시행령 제15조제23항(제16조제12항)에 따라 가업(영농)상속공제 사후관리추징사유 신고 및 자진납부 계산서를 제출합니다.",
  signLines: ["년    월    일", "신 고 인  (서명 또는 인)", "세무대리인  (서명 또는 인)", "(관리번호:          ☎          )"],
  office: "세무서장  귀하",
  footer: "210mm×297mm[백상지 80g/㎡]",
} as const;

const amount = (n: number | null) => (n === null ? "" : n.toLocaleString("ko-KR"));
const label = (text: string, w: number): Bfb1Cell => ({ text, w, kind: "label" });
const head = (text: string, w: number): Bfb1Cell => ({ text, w, kind: "head" });
const money = (text: string, w: number): Bfb1Cell => ({ text, w, kind: "amount" });

/** 가업상속공제 · 영농상속공제 두 단 */
const pair = (key: string, left: [string, string], right: [string, string]): Bfb1Row => ({
  key,
  cells: [label(left[0], 28), money(left[1], 22), label(right[0], 28), money(right[1], 22)],
});
const twoHead: Bfb1Row = { key: "two-head", cells: [head("가업상속공제", 50), head("영농상속공제", 50)] };

/** 재산명세 — 머리 1줄·빈 줄 2개·계 */
function assetRows(key: string, heads: string[]): Bfb1Row[] {
  const blank = (k: string, first: string): Bfb1Row => ({
    key: k,
    cells: heads.map((_, i) => label(i === 0 ? first : "", 20)),
  });
  return [{ key: `${key}-head`, cells: heads.map((h) => head(h, 20)) }, blank(`${key}-1`, ""), blank(`${key}-2`, ""), blank(`${key}-sum`, "계")];
}

export function bp6Blocks(d: Besshi6Data): Bfb1Block[] {
  const fb = d.kind === "familyBusiness";
  const on = (mine: boolean, v: string) => (mine ? v : "");
  const percent = d.noInterest ? "" : `${Number((d.rate * 100).toFixed(3))}%`;
  return [
    {
      title: "",
      rows: [
        { key: "who-1", cells: [head("신고인", 12), label("① 성 명", 13), label("", 20), label("② 주민등록번호", 17), label("", 20), label("피상속인과의 관계", 18)] },
        { key: "who-3", cells: [head("", 12), label("③ 주 소", 13), label("", 57), label("전자우편주소", 18)] },
        { key: "who-4", cells: [head("피상속인", 12), label("④ 성 명", 13), label("", 30), label("⑤ 주민등록번호", 20), label("", 25)] },
        { key: "who-6", cells: [head("", 12), label("⑥ 주 소", 13), label("", 75)] },
        { key: "who-7", cells: [label("⑦ 상속공제의 종류", 25), label(fb ? "가업상속공제" : "영농상속공제", 30), label("⑧ 상속개시일", 20), label(d.deathDate, 25)] },
      ],
    },
    { title: "1. 「소득세법」을 적용받는 가업상속 및 영농상속 재산명세", rows: assetRows("indiv", ["⑨ 종류", "⑩ 소재지", "⑪ 수량 (면적,톤수)", "⑫ 단 가", "⑬ 가 액"]) },
    {
      title: "2. 「법인세법」을 적용받는 가업상속 및 영농상속 재산명세",
      rows: [
        ...assetRows("corp", ["⑭ 상호", "⑮ 사업자등록번호", "⑯ 주식수", "⑰ 1주당 가액 등", "⑱ 가 액"]),
        { key: "code", cells: [label("⑲ 사후관리 위반유형코드", 40), label(d.code, 60)] },
      ],
    },
    {
      title: "3. 사후관리 위반으로 상속세가 부과되는 금액",
      rows: [
        twoHead,
        pair("r20", ["⑳ 가업상속 공제금액", on(fb, amount(d.deduction))], ["㉓ 영농상속 공제금액", on(!fb, amount(d.deduction))]),
        pair("r21", ["㉑ 추징율", on(fb, "100%")], ["㉔ 영농상속받은 재산 중 처분재산가액", on(!fb, amount(d.disposedValue))]),
        pair("r22", ["㉒ 금액(⑳ × ㉑)", on(fb, amount(d.addback))], ["㉕ 영농상속받은 재산가액", on(!fb, amount(d.totalValue))]),
        pair("r26", ["", ""], ["㉖ 금액(㉓ × (㉔/㉕))", on(!fb, amount(d.addback))]),
      ],
    },
    {
      title: "4. 사후관리 위반에 따라 결정한 상속세액",
      rows: [twoHead, pair("r27", ["㉗ 상속세액", on(fb, amount(d.tax))], ["㉘ 상속세액", on(!fb, amount(d.tax))])],
    },
    {
      title: "5. 이자상당액",
      rows: [
        twoHead,
        pair("r29", ["㉙ 일수", on(fb, d.noInterest ? "" : amount(d.days))], ["㉜ 일수", on(!fb, d.noInterest ? "" : amount(d.days))]),
        pair("r30", ["㉚ 이자율", on(fb, percent)], ["㉝ 이자율", on(!fb, percent)]),
        pair("r31", ["㉛ 이자상당액 (㉗ × ㉙ × ㉚/365)", on(fb, amount(d.interest))], ["㉞ 이자상당액 (㉘ × ㉜ × ㉝/365)", on(!fb, amount(d.interest))]),
      ],
    },
    {
      title: "6. 납부할 세액",
      rows: [twoHead, pair("r35", ["㉟ 납부할 세액(㉗ + ㉛)", on(fb, amount(d.payable))], ["㊱ 납부할 세액(㉘ + ㉞)", on(!fb, amount(d.payable))])],
    },
  ];
}
