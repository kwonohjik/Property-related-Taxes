"use client";

/**
 * Besshi2FormTable — 별지 제2호서식 「영농상속공제신고서」 화면 재현.
 * 출력 전용. `buildBesshi2Data` 결과만 소비한다. 설명(신고서 항목 주석)은 표 밖에서 그린다.
 */

import type { Besshi2Data } from "@/lib/calc/besshi-2-farming-data";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { FormPaperScroll } from "../shared/FormPaperScroll";
import { B2, B2_COLS, B2_FOOT, PAPER_FOOTER, HANDWRITE_NOTE } from "./deduction-besshi-constants";

const HEAD = "border border-black p-1 bg-gray-100 text-micro font-medium text-center align-middle";
const VAL = "border border-black p-1 text-micro align-middle";
const AMT = "border border-black p-1 text-micro text-right font-mono tabular-nums whitespace-nowrap align-middle";
const BLANK = " ";

const money = (n: number | null | undefined): string => (n == null ? BLANK : formatKRW(n));

/** colgroup — 값 셀이 비어도 폭 확보(table-fixed). 화면·PDF 동일 비율(B2_COLS). */
function ColGroup({ widths }: { widths: readonly string[] }) {
  return (
    <colgroup>
      {widths.map((w, i) => (
        <col key={i} style={{ width: w }} />
      ))}
    </colgroup>
  );
}

interface Column {
  head: string;
  testId: string;
  amount?: boolean;
}

/** 가-1·가-2 — 데이터 3행(서식 원문, 넘으면 늘어남) + 합계행 */
function ListTable({ widths, columns, rows, testId, totalLabel, total, totalTestId }: {
  widths: readonly string[];
  columns: Column[];
  rows: string[][];
  testId: string;
  totalLabel: string;
  total: number | null;
  totalTestId: string;
}) {
  return (
    <table className="w-full table-fixed border-collapse" data-testid={`${testId}-table`}>
      <ColGroup widths={widths} />
      <thead>
        <tr>
          {columns.map((c) => (
            <th key={c.testId} className={HEAD}>{c.head}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((cells, i) => (
          <tr key={i}>
            {columns.map((c, col) => (
              <td key={c.testId} className={c.amount ? AMT : VAL} data-testid={`${testId}-row-${i}-${c.testId}`}>
                {cells[col]}
              </td>
            ))}
          </tr>
        ))}
        {Array.from({ length: Math.max(0, B2.rows - rows.length) }).map((_, i) => (
          <tr key={`e-${i}`} data-testid={`${testId}-empty-${i}`}>
            {columns.map((c) => (
              <td key={c.testId} className={c.amount ? AMT : VAL}>{BLANK}</td>
            ))}
          </tr>
        ))}
        <tr>
          <td className={HEAD} colSpan={columns.length - 1}>{totalLabel}</td>
          <td className={AMT} data-testid={totalTestId}>{money(total)}</td>
        </tr>
      </tbody>
    </table>
  );
}

const PERSONAL_COLUMNS: Column[] = [
  { head: "종류(코드)", testId: "code" },
  { head: "소재지", testId: "location" },
  { head: "수량 (면적, 톤수)", testId: "quantity" },
  { head: "단가", testId: "unit", amount: true },
  { head: "가액", testId: "amount", amount: true },
];

const CORPORATE_COLUMNS: Column[] = [
  { head: "상호", testId: "name" },
  { head: "사업자등록번호", testId: "bizno" },
  { head: "주식수 등", testId: "shares", amount: true },
  { head: "1주당 가액 등", testId: "pershare", amount: true },
  { head: "가액", testId: "amount", amount: true },
];

export function Besshi2FormTable({ data }: { data: Besshi2Data }) {
  const c = data.corporate;
  const persons = [
    { role: "피상속인", name: data.decedentName, no: data.decedentResidentNumber },
    { role: "상속인", name: data.heirName, no: data.heirResidentNumber },
  ];
  return (
    <div className="bg-white p-3 text-black print:bg-white print:text-black print:break-before-page" data-testid="b2-root">
      <FormPaperScroll>
        <p className="text-micro text-gray-600">{B2.subtitle}</p>
        <h3 className="my-1 text-left text-base font-bold sm:text-center print:text-center">{B2.title}</h3>

        {/* 1. 인적사항 */}
        <p className="mb-1 mt-2 text-caption font-bold">1. 피상속인 및 신고인(상속인) 인적사항</p>
        <table className="w-full table-fixed border-collapse">
          <ColGroup widths={B2_COLS.person} />
          <tbody>
            {persons.map((p) => (
              <tr key={p.role}>
                <th className={HEAD}>{p.role}</th>
                <th className={HEAD}>성명</th>
                <td className={VAL} data-testid={`b2-${p.role}-성명`}>{p.name ?? BLANK}</td>
                <th className={HEAD}>주민등록번호</th>
                <td className={VAL} data-testid={`b2-${p.role}-주민번호`}>{p.no ?? BLANK}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* 2. 영농상속재산명세 */}
        <p className="mb-1 mt-3 text-caption font-bold">2. 영농상속재산명세</p>
        <p className="text-micro text-gray-700">가-1. 「소득세법」을 적용받는 영농</p>
        <ListTable
          widths={B2_COLS.personal}
          columns={PERSONAL_COLUMNS}
          rows={data.personalRows.map((r) => [r.code, r.location ?? BLANK, r.quantity ?? BLANK, BLANK, formatKRW(r.amount)])}
          testId="b2-가1"
          totalLabel="① 합계"
          total={data.personalTotal}
          totalTestId="b2-①"
        />
        <p className="mt-2 text-micro text-gray-700">가-2. 「법인세법」을 적용받는 영농</p>
        <ListTable
          widths={B2_COLS.corporate}
          columns={CORPORATE_COLUMNS}
          rows={data.corporateRows.map((r) => [
            r.name,
            r.bizNo ?? BLANK,
            money(r.shares),
            money(r.perShare),
            formatKRW(r.amount),
          ])}
          testId="b2-가2"
          totalLabel="② 합계"
          total={data.corporateTotal}
          totalTestId="b2-②"
        />

        {/* 3. 영농상속공제액 */}
        <p className="mb-1 mt-3 text-caption font-bold">3. 영농상속공제액</p>
        <table className="w-full table-fixed border-collapse">
          <ColGroup widths={B2_COLS.amount} />
          <tbody>
            <tr>
              <td className={VAL} colSpan={3}>가-1. 「소득세법」을 적용받는 영농(①)</td>
              <td className={AMT}>{money(data.personalTotal)}</td>
            </tr>
            <tr>
              <td className={VAL} colSpan={3}>가-2. 「법인세법」을 적용받는 영농(③ × ⑦)</td>
              <td className={AMT} data-testid="b2-corp-target">{money(data.corporateTarget)}</td>
            </tr>
            <tr>
              <td className={VAL} colSpan={3}>③ 상속개시일 현재 주식 등의 가액(=②)</td>
              <td className={AMT} data-testid="b2-③">{money(data.corporateTotal)}</td>
            </tr>
            <tr>
              <td className={VAL} rowSpan={9}>사업관련 자산가액 비율</td>
              <td className={VAL} colSpan={2}>④ 총자산가액</td>
              <td className={AMT} data-testid="b2-④">{money(c?.totalAssets)}</td>
            </tr>
            <tr>
              <td className={VAL} rowSpan={6}>사업무관<br />자산 가액</td>
              <td className={VAL}>㉮ 「법인세법」 제55조의2 해당자산</td>
              <td className={AMT} data-testid="b2-㉮">{money(c?.lines.land)}</td>
            </tr>
            <tr>
              <td className={VAL}>㉯ 「법인세법 시행령」 제49조 해당자산 및 임대용부동산</td>
              <td className={AMT} data-testid="b2-㉯">{money(c?.lines.rented)}</td>
            </tr>
            <tr>
              <td className={VAL}>㉰ 「법인세법 시행령」 제61조제1항제2호 해당자산</td>
              <td className={AMT} data-testid="b2-㉰">{money(c?.lines.loans)}</td>
            </tr>
            <tr>
              <td className={VAL}>㉱ 과다보유현금</td>
              <td className={AMT} data-testid="b2-㉱">{money(c?.lines.excessCash)}</td>
            </tr>
            <tr>
              <td className={VAL}>㉲ 영업활동과 직접 관련없이 보유하는 주식ㆍ채권 및 금융상품(㉱에 해당하는 가액 제외)</td>
              <td className={AMT} data-testid="b2-㉲">{money(c?.lines.financial)}</td>
            </tr>
            <tr>
              <td className={VAL}>⑤ 사업무관자산 가액 계(㉮+㉯+㉰+㉱+㉲)</td>
              <td className={AMT} data-testid="b2-⑤">{money(c?.nonBusinessTotal)}</td>
            </tr>
            <tr>
              <td className={VAL} colSpan={2}>⑥ 사업관련 자산가액 (④ - ⑤)</td>
              <td className={AMT} data-testid="b2-⑥">{money(c?.businessAssets)}</td>
            </tr>
            <tr>
              <td className={VAL} colSpan={2}>⑦ 사업관련 자산가액 비율 (⑥ ÷ ④)</td>
              <td className={AMT} data-testid="b2-⑦">{c?.ratio ?? BLANK}</td>
            </tr>
            <tr>
              <td className={VAL} colSpan={3}>가-3. 영농상속공제 대상금액[⑧ = ① + ( ③ × ⑦ ) ]</td>
              <td className={AMT} data-testid="b2-⑧">{formatKRW(data.target)}</td>
            </tr>
            <tr>
              <td className={VAL} colSpan={3}>가-4. 영농상속공제 한도액(⑨)</td>
              <td className={AMT} data-testid="b2-⑨">{formatKRW(data.limit)}</td>
            </tr>
            <tr>
              <td className={VAL} colSpan={3}>가-5. 영농상속공제액(⑩ = ⑧ 과 ⑨ 중 적은 금액)</td>
              <td className={AMT} data-testid="b2-⑩">{formatKRW(data.deduction)}</td>
            </tr>
          </tbody>
        </table>

        <div data-testid="b2-foot">
          <p className="mt-3 text-micro">{B2_FOOT.statement}</p>
          <p className="mt-2 text-right text-micro">{B2_FOOT.date}</p>
          <p className="text-right text-micro">{B2_FOOT.sign}</p>
          <p className="mb-2 text-micro font-medium">{B2_FOOT.office}</p>
          <table className="w-full table-fixed border-collapse">
            <ColGroup widths={["16%", "72%", "12%"]} />
            <tbody>
              <tr>
                <th className={HEAD}>신고인<br />제출서류</th>
                <td className={VAL}>
                  {B2_FOOT.attach.map((line) => (
                    <p key={line}>{line}</p>
                  ))}
                </td>
                <td className={`${VAL} text-center`} rowSpan={2}>{B2_FOOT.fee}</td>
              </tr>
              <tr>
                <th className={HEAD}>담당공무원<br />확인사항</th>
                <td className={VAL}>
                  {B2_FOOT.official.map((line) => (
                    <p key={line}>{line}</p>
                  ))}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <p className="mt-2 text-micro text-gray-600">{HANDWRITE_NOTE}</p>
        <p className="mt-1 text-right text-micro text-gray-600">{PAPER_FOOTER}</p>
      </FormPaperScroll>
    </div>
  );
}
