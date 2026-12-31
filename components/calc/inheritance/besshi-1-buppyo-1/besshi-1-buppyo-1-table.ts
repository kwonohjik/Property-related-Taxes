/**
 * 별지 제1호서식 부표 1 문안·줄 정의 — 화면·PDF 공유. 항목명은 서식 원문(<개정 2025. 3. 21.>)을 그대로 적는다.
 */
import type { Besshi1Buppyo1Data, Bfb1AssetKind } from "@/lib/calc/besshi-1-buppyo-1-data";

export const BFB1 = {
  subtitle: "[별지 제1호서식 부표 1] (2025. 3. 21. 개정)",
  title: "가업상속재산명세서",
  attachLabel: "신고인 제출서류",
  attach: [
    "1. 「소득세법」을 적용받는 가업의 경우: 가업에 직접 사용되는 사업용 자산 입증서류",
    "2. 「법인세법」을 적용받는 가업의 경우: 주식평가내역 및 사업무관자산 가액을 확인할 수 있는 입증서류(재무상태표 등)",
  ],
  footer: "210mm×297mm[백상지 80g/㎡(재활용품)]",
} as const;

export interface Bfb1Cell {
  text: string;
  /** 폭(%) */
  w: number;
  kind: "label" | "head" | "amount";
}
export interface Bfb1Row {
  key: string;
  cells: Bfb1Cell[];
}
export interface Bfb1Block {
  title: string;
  rows: Bfb1Row[];
}

const amount = (n: number | null | undefined) => (n === null || n === undefined ? "" : n.toLocaleString("ko-KR"));
const label = (text: string, w: number): Bfb1Cell => ({ text, w, kind: "label" });
const head = (text: string, w: number): Bfb1Cell => ({ text, w, kind: "head" });
const money = (text: string, w: number): Bfb1Cell => ({ text, w, kind: "amount" });
const pair = (key: string, text: string, value: string): Bfb1Row => ({ key, cells: [label(text, 70), money(value, 30)] });

const KINDS: Bfb1AssetKind[] = ["토지", "건축물", "기계장치", "기타"];
const CAP_ROWS = [
  { key: "10", text: "10년 이상 20년 미만", cap: "300억원", min: 10, max: 20 },
  { key: "20", text: "20년 이상 30년 미만", cap: "400억원", min: 20, max: 30 },
  { key: "30", text: "30년 이상", cap: "600억원", min: 30, max: Infinity },
];

export function bfb1Blocks(d: Besshi1Buppyo1Data): Bfb1Block[] {
  const ind = d.individual;
  const c = d.corporate;
  const indRow = (key: string, name: string, v?: { value: number; debt: number; target: number }): Bfb1Row => ({
    key,
    cells: [label(name, 25), money(amount(v?.value), 25), money(amount(v?.debt), 25), money(amount(v?.target), 25)],
  });
  const totals = ind && {
    value: ind.rows.reduce((t, r) => t + r.value, 0),
    debt: ind.rows.reduce((t, r) => t + r.debt, 0),
    target: ind.total,
  };
  return [
    {
      title: "가. 「소득세법」을 적용받는 가업",
      rows: [
        {
          key: "ga-head",
          cells: [head("자산종류", 25), head("㉮ 금 액", 25), head("㉯ 담보채무액", 25), head("가업상속공제 대상금액(㉮-㉯)", 25)],
        },
        ...KINDS.map((k) => indRow(`ga-${k}`, k, ind?.rows.find((r) => r.kind === k))),
        indRow("box-1", "① 계", totals ?? undefined),
      ],
    },
    {
      title: "나. 「법인세법」을 적용받는 가업",
      rows: [
        pair("box-2", "② 상속개시일 현재 주식 등의 가액", amount(c?.stockValue)),
        pair("box-3", "③ 총자산가액", amount(c?.totalAssets)),
        pair("na-a", "㉮ 「법인세법」 제55조의2 해당자산", amount(c?.lines?.land)),
        pair("na-b", "㉯ 「법인세법 시행령」 제49조 해당자산 및 임대용부동산", amount(c?.lines?.rented)),
        pair("na-c", "㉰ 「법인세법 시행령」 제61조제1항제2호 해당자산", amount(c?.lines?.loans)),
        pair("na-d", "㉱ 과다보유현금", amount(c?.lines?.excessCash)),
        pair("na-e", "㉲ 영업활동과 직접 관련없이 보유하는 주식ㆍ채권 및 금융상품", amount(c?.lines?.financial)),
        pair("box-4", "④ 사업무관자산 가액 계", amount(c?.nonBusinessTotal)),
        pair("box-5", "⑤ 사업관련 자산가액 (③ - ④)", amount(c?.businessAssets)),
        pair("box-6", "⑥ 사업관련 자산가액 비율 (⑤ ÷ ③)", c?.ratio ?? ""),
        pair("box-7", "⑦ 가업상속공제 대상금액 (② × ⑥)", amount(c?.target)),
      ],
    },
    {
      title: "다. 한도액 계산",
      rows: [
        {
          key: "da-head",
          cells: [
            head("⑧ 가업영위기간", 28),
            head("⑨ 가업상속공제 대상금액 (① 또는 ⑦)", 26),
            head("⑩ 한도액", 20),
            head("⑪ 가업상속공제액 (⑨와 ⑩ 중 적은 금액)", 26),
          ],
        },
        ...CAP_ROWS.map((r) => {
          const mine = d.limit && d.limit.operatingYears >= r.min && d.limit.operatingYears < r.max ? d.limit : null;
          return {
            key: `da-${r.key}`,
            cells: [label(r.text, 28), money(amount(mine?.target), 26), money(r.cap, 20), money(amount(mine?.deduction), 26)],
          };
        }),
      ],
    },
    {
      title: "라. 중견기업 적용 요건",
      rows: [
        pair("ra-a", "㉮ 가업상속인의 가업상속재산 외의 상속재산의 가액(사전증여재산 포함)", amount(d.medium?.otherEstate)),
        pair(
          "ra-b",
          "㉯ 가업상속인이 상속세로 납부할 금액(가업상속공제를 받지 않았을 경우를 가정하여 산정한 산출세액 중 가업상속인의 부담분) × 200%",
          amount(d.medium?.cap200pct),
        ),
        pair("ra-c", "㉮ - ㉯ (해당 가액이 양수인 경우 가업상속공제 적용 배제)", amount(d.medium?.difference)),
      ],
    },
  ];
}
