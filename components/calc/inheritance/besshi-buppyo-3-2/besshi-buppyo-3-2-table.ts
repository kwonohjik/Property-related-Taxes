/**
 * 부표 3의2 문안·줄 정의 — 화면·PDF 공유. 항목명은 서식 원문(<개정 2020. 3. 13.>)을 그대로 적는다.
 */
import type { Buppyo32Data } from "@/lib/calc/besshi-buppyo-3-2-data";

export const BP32 = {
  subtitle: "[별지 제9호서식 부표 3의2] (2020. 3. 13. 개정)",
  title: "배우자 상속공제 명세서",
  attachLabel: "신청(신고)인 제출서류",
  attach: "협의분할서, 기타 분할사실을 입증할 수 있는 서류",
  footer: "210mm×297mm[백상지 80g/㎡]",
} as const;

export interface Bp32Row {
  box: number;
  label: string;
  value: string;
}
export interface Bp32Block {
  title: string;
  rows: Bp32Row[];
}

const amount = (n: number | null) => (n === null ? "" : n.toLocaleString("ko-KR"));

export function bp32Blocks(d: Buppyo32Data): Bp32Block[] {
  return [
    {
      title: "가. 배우자가 실제 상속받은 금액",
      rows: [
        { box: 1, label: "① 배우자가 상속받은 상속재산가액", value: amount(d.spouseEstate) },
        { box: 2, label: "② 배우자가 승계하기로 한 채무ㆍ공과금", value: amount(d.spouseDebt) },
        { box: 3, label: "③ 배우자가 상속받은 비과세 재산가액", value: amount(d.spouseExempt) },
        { box: 4, label: "④ 배우자가 실제 상속받은 금액(①-②-③)", value: amount(d.actualAmount) },
      ],
    },
    {
      title: "나. 배우자 상속공제 한도액",
      rows: [
        { box: 5, label: "⑤ 총 상속재산가액", value: amount(d.grossTotal) },
        { box: 6, label: "⑥ 비과세되는 상속재산", value: amount(d.nonTaxable) },
        { box: 7, label: "⑦ 공과금 및 채무", value: amount(d.debts) },
        { box: 8, label: "⑧ 과세가액 불산입 재산", value: amount(d.excluded) },
        { box: 9, label: "⑨ 상속재산의 가액(⑤-⑥-⑦-⑧)", value: amount(d.base) },
        { box: 10, label: "⑩ 상속재산 중 상속인이 아닌 수유자가 유증 등을 받은 재산의 가액", value: amount(d.legateeNonHeir) },
        { box: 11, label: "⑪ 상속개시일 전 10년 이내에 피상속인이 상속인에게 증여한 재산가액", value: amount(d.heirPriorGift) },
        { box: 12, label: "⑫ 배우자의 법정상속분", value: d.ratio },
        {
          box: 13,
          label: "⑬ 상속 재산에 가산한 증여재산 중 배우자가 사전 증여받은 재산에 대한 과세표준(「상속세및증여세법」 제55조 제1항)",
          value: amount(d.spouseGiftTaxBase),
        },
        { box: 14, label: "⑭ 배우자상속공제 한도액[{(⑨-⑩+⑪)×⑫}-⑬] (다만, 30억원을 초과하는 경우는 30억원)", value: amount(d.limit) },
      ],
    },
    {
      title: "다. 배우자 상속공제 금액",
      rows: [
        {
          box: 15,
          label:
            "⑮ 배우자 상속공제 금액(④와 ⑭ 중 적은금액) (다만, 배우자가 실제 상속받은 금액이 없거나 실제 상속받은 금액이 5억원 미만인 경우는 5억원)",
          value: amount(d.deduction),
        },
      ],
    },
  ];
}
