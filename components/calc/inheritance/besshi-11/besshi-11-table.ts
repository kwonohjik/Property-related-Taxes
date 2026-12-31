/**
 * 별지 제11호서식(+부표) 문안·줄 정의 — 화면·PDF 공유. 항목명은 서식 원문을 그대로 적는다.
 */
import type { Besshi11Data } from "@/lib/calc/besshi-11-installment-data";
import type { Bfb1Cell, Bfb1Row, Bfb1Block } from "../besshi-1-buppyo-1/besshi-1-buppyo-1-table";

export const B11 = {
  subtitle: "[별지 제11호서식] (2024. 3. 22. 개정)",
  title: "상속세 연부연납허가(변경, 철회) 신청서",
  statement:
    "「상속세 및 증여세법」 제71조 및 같은 법 시행령 제67조ㆍ제68조에 따라 위와 같이 연부연납 허가를 신청([ ]최초,[ ]변경,[ ]철회)합니다.",
  date: "년    월    일",
  signer: "신청인",
  sign: "(서명 또는 인)",
  agent: "세무대리인",
  consentTitle: "등기승낙서",
  consent: "년    월    일 납세담보제공서에 표시된 부동산에 대하여 납세담보의 목적으로 저당권을 설정할 것을 승낙합니다.",
  office: "세무서장  귀하",
  attachLabel: "신청인 제출서류",
  attach: ["1. 유가증권인 경우 공탁영수증 1부", "2. 은행의 지급보증서 1부", "3. 납세담보제공서 1부"],
  officerLabel: "담당공무원 확인사항",
  officer: ["1. 토지 등기사항증명서", "2. 건물 등기사항증명서"],
  infoTitle: "행정정보 공동이용 동의서",
  info: "본인은 이 건 업무처리와 관련하여 담당 공무원이 「전자정부법」 제36조제1항에 따른 행정정보의 공동이용을 통하여 위의 담당 공무원 확인사항을 확인하는 것에 동의합니다. * 동의하지 않는 경우에는 신청인이 직접 관련 서류를 제출해야 합니다.",
  footer: "210mm×297mm[백상지 80g/㎡]",
} as const;

export const B11_SUB = {
  subtitle: "[별지 제11호서식 부표] (2025. 3. 21. 개정)",
  title: "연부연납세액 계산명세",
  attachLabel: "신청인 제출서류",
  attach: [
    "1. 「소득세법」을 적용받는 기업의 경우, 기업에 직접 사용되는 사업용 자산 입증서류",
    "2. 「법인세법」을 적용받는 기업의 경우, 주식평가내역 및 사업무관자산 가액을 확인할 수 있는 입증서류(재무상태표 등)",
  ],
  footer: "210mm×297mm[백상지 80g/㎡(재활용품)]",
} as const;

const amount = (n: number | null | undefined) => (n === null || n === undefined ? "" : n.toLocaleString("ko-KR"));
/** 2027-08-31 → 2027.8.31 (칸 폭) */
const shortDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${y}.${m}.${d}`;
};
const label = (text: string, w: number): Bfb1Cell => ({ text, w, kind: "label" });
const head = (text: string, w: number): Bfb1Cell => ({ text, w, kind: "head" });
const money = (text: string, w: number): Bfb1Cell => ({ text, w, kind: "amount" });
const check = (on: boolean) => (on ? "[√]" : "[ ]");

/** 1~10회, 11~20회 — 구분·납부예정일·납부예정 세액 3줄씩 */
function roundRows(d: Besshi11Data, from: number): Bfb1Row[] {
  const nos = Array.from({ length: 10 }, (_, i) => from + i);
  const of = (n: number) => d.rounds.find((r) => r.no === n);
  const row = (key: string, title: string, cell: (n: number) => Bfb1Cell): Bfb1Row => ({
    key,
    cells: [head(title, 7), ...nos.map(cell)],
  });
  return [
    row(`no-${from}`, "구 분", (n) => head(`${n}회`, 9.3)),
    row(`date-${from}`, "납부예정일", (n) => head(of(n) ? shortDate(of(n)!.dueDate) : "", 9.3)),
    row(`tax-${from}`, "납부예정 세액", (n) => money(amount(of(n)?.total), 9.3)),
  ];
}

export function b11Blocks(d: Besshi11Data): Bfb1Block[] {
  return [
    {
      title: "",
      rows: [
        { key: "box-1", cells: [head("신청인", 15), label("① 성 명", 10), label(d.applicantName, 30), label("② 주민등록번호", 18), label(d.applicantResidentNumber, 27)] },
        { key: "box-3", cells: [head("", 15), label("③ 주 소 (☎ :      )", 18), label("", 22), label("④ 전자우편주소", 18), label("", 27)] },
        {
          key: "box-5",
          cells: [
            head("재산별 구분", 15),
            label(
              `⑤ ${check(d.hasFamilyBusinessPortion)} 「상속세 및 증여세법」 제71조제2항제1호가목의 상속재산  ${check(d.hasGeneralPortion)} 그 밖의 상속재산  [ ] 「조세특례제한법」 제30조의6을 적용받은 증여재산  [ ] 그 밖의 증여재산`,
              85,
            ),
          ],
        },
        { key: "box-6", cells: [head("피상속인(증여자)", 15), label("⑥ 성 명", 10), label(d.decedentName, 30), label("⑦ 주민등록번호", 18), label(d.decedentResidentNumber, 27)] },
        { key: "agent", cells: [head(B11.agent, 15), label("성 명", 25), label("사업자등록번호", 25), label("생년월일", 20), label("연락처", 15)] },
      ],
    },
    {
      title: "",
      rows: [
        {
          key: "box-8",
          cells: [
            head("⑧ 신고(고지납부)기한", 14), head(shortDate(d.filingDeadline), 11),
            head("⑨ 총 납부세액", 12), money(amount(d.totalPayable), 13),
            head("⑩ 최초 납부세액", 12), money(amount(d.firstPayment), 13),
            head("⑪ 연부연납 대상금액(⑨-⑩)", 12), money(amount(d.deferred), 13),
          ],
        },
        ...roundRows(d, 1),
        ...roundRows(d, 11),
      ],
    },
  ];
}

export function b11AttachmentBlocks(a: NonNullable<Besshi11Data["attachment"]>): Bfb1Block[] {
  const ind = a.details?.individual;
  const c = a.details?.corporate;
  const indRow = (key: string, name: string, v?: { value: number; debt: number; target: number }): Bfb1Row => ({
    key,
    cells: [label(name, 25), money(amount(v?.value), 25), money(amount(v?.debt), 25), money(amount(v?.target), 25)],
  });
  const pair = (key: string, text: string, value: string): Bfb1Row => ({ key, cells: [label(text, 70), money(value, 30)] });
  const totals = ind && {
    value: ind.rows.reduce((t, r) => t + r.value, 0),
    debt: ind.rows.reduce((t, r) => t + r.debt, 0),
    target: ind.total,
  };
  return [
    {
      title: "가. 「소득세법」을 적용받는 기업",
      rows: [
        { key: "sub-head", cells: [head("자산종류", 25), head("㉮ 금 액", 25), head("㉯ 담보채무액", 25), head("순익(㉮-㉯)", 25)] },
        ...(["토지", "건축물", "기계장치", "기타"] as const).map((k) => indRow(`sub-${k}`, k, ind?.rows.find((r) => r.kind === k))),
        indRow("sub-1", "① 계", totals ?? undefined),
      ],
    },
    {
      title: "나. 「법인세법」을 적용받는 기업",
      rows: [
        pair("sub-2", "② 상속개시일 현재 주식 등의 가액", amount(c?.stockValue)),
        pair("sub-3", "③ 총자산가액", amount(c?.totalAssets)),
        pair("sub-a", "㉮ 「법인세법」 제55조의2 해당자산", amount(c?.lines?.land)),
        pair("sub-b", "㉯ 「법인세법 시행령」 제49조 해당자산 및 임대용부동산", amount(c?.lines?.rented)),
        pair("sub-c", "㉰ 「법인세법 시행령」 제61조제1항제2호 해당자산", amount(c?.lines?.loans)),
        pair("sub-d", "㉱ 과다보유현금", amount(c?.lines?.excessCash)),
        pair("sub-e", "㉲ 영업활동과 직접 관련없이 보유하는 주식ㆍ채권 및 금융상품", amount(c?.lines?.financial)),
        pair("sub-4", "④ 사업무관자산 가액 계", amount(c?.nonBusinessTotal)),
        pair("sub-5", "⑤ 사업관련 자산가액 (③ - ④)", amount(c?.businessAssets)),
        pair("sub-6", "⑥ 사업관련 자산가액 비율 (⑤ ÷ ③)", c?.ratio ?? ""),
        pair("sub-7", "⑦ 기업상속 재산가액 (② × ⑥)", amount(c?.target)),
      ],
    },
    {
      title: "다. 기업상속재산에 해당하는 연부연납세액",
      rows: [
        {
          key: "sub-8",
          cells: [
            head("⑧ 상속세 납부세액", 14), money(amount(a.payableTax), 19),
            head("⑨ 총 상속재산가액", 14), money(amount(a.grossEstate), 19),
            head("⑩ 법 제18조의2에 따른 가업상속공제금액", 17), money(amount(a.deduction), 17),
          ],
        },
        pair("sub-11", "⑪ 연부연납세액 [⑧ × {(① 또는 ⑦) - ⑩} ÷ (⑨ - ⑩)]", amount(a.installmentTax)),
      ],
    },
  ];
}
