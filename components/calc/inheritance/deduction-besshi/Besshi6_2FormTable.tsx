"use client";

/**
 * Besshi6_2FormTable — 별지 제6호의2서식 「동거주택상속공제신고서」 화면 재현.
 * (상속세 및 증여세법 시행규칙 [별지 제6호의2서식], 2020.3.13. 개정)
 * KoreanLaw MCP bylSeq=000602 서식 구조 검증 완료.
 *
 * 19열 그리드 — 각 섹션은 sub-component로 분리 (800줄 정책).
 *  - Besshi6_2Section1: 1. 신고자
 *  - Besshi6_2Section2: 2. 동거주택 현황 (동거주택 현황표 + 상속인별 표)
 *  - Besshi6_2Section3: 3. 동거주택 상속공제
 *
 * 미수집 칸(주소·취득일·④예외유형·⑦무주택): 공란 → 인쇄 후 수기 작성.
 * print:block — 인쇄 시 자동 펼침 (besshi-form-replica 스킬 패턴).
 *
 * testid 규칙: "cohabit-besshi-row-{N}" (1=신고자, 2=동거주택, 3=상속인별,
 *              9=⑨계, 10=공제테이블, 12=⑫공제액행)
 */

import type { Besshi6_2Data } from "@/lib/calc/cohabit-besshi-data";
import { PAPER_FOOTER, HANDWRITE_NOTE } from "./deduction-besshi-constants";
import { B6_2 } from "./deduction-besshi-constants";
import { B6_2_FOOT } from "./deduction-besshi-constants";
import { FormPaperScroll } from "../shared/FormPaperScroll";
import { Besshi6_2Section1 } from "./Besshi6_2Section1";
import { Besshi6_2Section2 } from "./Besshi6_2Section2";
import { Besshi6_2Section3 } from "./Besshi6_2Section3";

const FOOT_HEAD = "border border-black p-1 bg-gray-100 font-medium text-center align-middle";
const FOOT_CELL = "border border-black p-1 align-middle";

export function Besshi6_2FormTable({ data }: { data: Besshi6_2Data }) {
  return (
    <div
      className="bg-white p-3 text-black print:break-before-page print:bg-white print:p-0 print:text-black print:[&_*]:leading-tight"
      data-testid="b6-2-root"
    >
      <FormPaperScroll>
        {/* 서식 머리글 */}
        <div className="flex items-start justify-between mb-1">
          <p className="text-micro text-gray-600">{B6_2.subtitle}</p>
          <p className="text-micro text-gray-500">(앞쪽)</p>
        </div>
        <h3 className="my-1 text-left text-base font-bold sm:text-center print:text-center">
          {B6_2.title}
        </h3>
        <p className="mb-2 text-micro text-gray-500">
          ※ 뒤쪽의 작성방법을 읽고 작성하시기 바랍니다.
        </p>

        {/* 1. 신고자 */}
        <p className="mb-1 mt-2 text-caption font-bold">1. 신고자</p>
        <Besshi6_2Section1 data={data} />

        {/* 2. 동거주택 현황 */}
        <p className="mb-1 mt-3 text-caption font-bold print:mt-1">2. 동거주택 현황</p>
        <Besshi6_2Section2 data={data} />

        {/* 3. 동거주택 상속공제 */}
        <p className="mb-1 mt-3 text-caption font-bold print:mt-1">3. 동거주택 상속공제</p>
        <Besshi6_2Section3 data={data} />

        {/* 제출 문구 */}
        <div className="mt-3 text-micro text-gray-700 space-y-1 print:mt-1 print:space-y-0">
          <p>
            「상속세 및 증여세법」 제23조의2 및 같은 법 시행령 제20조의2에 따라
            동거주택상속공제신고서를 제출합니다.
          </p>
          <p className="text-right">
            년&nbsp;&nbsp;&nbsp;월&nbsp;&nbsp;&nbsp;일
            &nbsp;&nbsp;&nbsp;&nbsp;신고인 (서명 또는 인)&nbsp;&nbsp;세무서장 귀하
          </p>
        </div>

        {/* 제출서류 · 행정정보 공동이용 동의서 */}
        <div className="mt-3 text-micro print:mt-1" data-testid="b6-2-foot">
          <table className="w-full table-fixed border-collapse">
            <colgroup>
              <col style={{ width: "18%" }} />
              <col style={{ width: "70%" }} />
              <col style={{ width: "12%" }} />
            </colgroup>
            <tbody>
              <tr>
                <th className={FOOT_HEAD}>신청(신고)인<br />제출서류</th>
                <td className={FOOT_CELL}>
                  {B6_2_FOOT.attach.map((line) => (
                    <p key={line}>{line}</p>
                  ))}
                </td>
                <td className={`${FOOT_CELL} text-center`} rowSpan={2}>{B6_2_FOOT.fee}</td>
              </tr>
              <tr>
                <th className={FOOT_HEAD}>담당공무원<br />확인사항</th>
                <td className={FOOT_CELL}>
                  {B6_2_FOOT.official.map((line) => (
                    <p key={line}>{line}</p>
                  ))}
                </td>
              </tr>
            </tbody>
          </table>
          <p className="mt-2 text-center font-bold print:mt-1">{B6_2_FOOT.consentTitle}</p>
          <p className="mt-1 print:mt-0">{B6_2_FOOT.consent}</p>
          <p className="mt-2 text-right print:mt-1">{B6_2_FOOT.consentSign}</p>
        </div>

        <p className="mt-3 text-micro text-gray-500 print:mt-1">{HANDWRITE_NOTE}</p>
        <p className="mt-1 text-micro text-gray-400 print:mt-0">{PAPER_FOOTER}</p>
      </FormPaperScroll>
    </div>
  );
}
