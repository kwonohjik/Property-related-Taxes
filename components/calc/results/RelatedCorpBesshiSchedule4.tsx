"use client";

/**
 * 별지 제10호의3서식 부표 4 「라-1. 지배주주 등과 특수관계법인(증여자 등)」 재현 — 시트(출자관계 묶음, 계획서 Q-4)마다 1장.
 * 서식 원문: 상증칙 [별지 제10호의3서식 부표 4] 〈개정 2023. 3. 20.〉(KoreanLaw MCP 2026-12-13 조회). 칸 번호·testid는 원문 번호 그대로.
 * 값은 `RcSheet.schedule4`(`gift-deemed-rc-besshi-schedule4.ts`)만 읽는다 — 화면이 금액·호를 다시 계산하지 않는다.
 *
 * - 표기(책자 사례 1·2 부표4): 금액은 천 단위 콤마, ⑥·⑦은 0이면 공란(⑨·④는 0도 적는다 — 책자 ⑨ 「0」), ⑬·⑯는 소수 둘째 자리(66.67% · 58.33%),
 *   ⑮는 정수면 정수(사례 1 「60%」)·아니면 둘째 자리(사례 2 「79.33%」). 정확 분수는 `title`.
 * - ② 사업자등록번호·③ 특수관계유형·⑭ 대표증여자 사업자등록번호는 표시 전용 입력(`RelatedCorpIdentity`, PR-4 — 매출처 id 키)이 있을 때만 채우고 없으면 빈칸(칸 번호·라벨은 그린다).
 *   특수관계유형은 자동으로 정하지 않는다(6호·7호가 겹칠 수 있다).
 *   ⑤ (부칙)제외매출액은 2016.12.31. 이전 종료 사업연도용이라 이 계산(2018.1.1. 이후)에서는 항상 빈칸이다.
 * - 원문 ① 표에는 데이터 행 30개가 인쇄돼 있다(`RC_S4_FORM_ROWS`) — 데이터가 적으면 빈 행으로 채우고, 넘으면 자르지 않고 이어 그린다(안내).
 * - ⑪ 대표증여자 = ⑨ 조정후 매출액 최대 법인(작성방법 6). 동액이면 전원을 적고 「신고인이 선택」 안내.
 */

import type { RcSheet } from "@/lib/calc/gift-deemed-rc-besshi";
import { rcFracTitle, rcPctText, rcPctTrimText, rcSheetTitle } from "@/lib/calc/gift-deemed-rc-form";
import { rcSpecialRelationText } from "@/lib/tax-engine/gift-deemed/related-corp-identity";
import { FilingNotesFrame } from "@/components/calc/results/shared/FilingAnnotationList";

/** 원문 부표4 ① 표의 인쇄된 데이터 행 수 — KoreanLaw MCP get_annexes(2026-12-13) 두 번 계수 */
export const RC_S4_FORM_ROWS = 30;

const CELL = "border border-black p-1 align-middle text-caption";
const TH = `${CELL} text-center font-medium`;
const NUM = `${CELL} text-right font-mono tabular-nums whitespace-nowrap`;
const BOX = "border-2 border-black bg-white dark:bg-white p-3 text-black print:bg-white print:text-black print:break-before-page space-y-2";

const won = (n: number) => n.toLocaleString("ko-KR");
/** ⑥·⑦ — 해당 없으면 서식 공란(책자 기재례) */
const wonOrBlank = (n: number) => (n ? won(n) : "");
const BLANK = " ";

export function RcBesshiSchedule4Sheet({ sheet, index, total }: { sheet: RcSheet; index: number; total: number }) {
  const s4 = sheet.schedule4;
  if (!s4) return null;
  const t = (k: string) => `rc-form-s4-${index}-${k}`;
  const title = rcSheetTitle(sheet, index + 1, total);
  const blanks = Math.max(0, RC_S4_FORM_ROWS - s4.rows.length);
  const rep = s4.representative;
  // ⑭ 대표증여자 사업자등록번호 — 한 곳이면 값만, 동액이라 여럿이면 「이름 값」(입력 없는 법인은 뺀다). 표시 전용 입력이 없으면 빈칸
  const repBizNo = (() => {
    const rows = rep.names.map((name, i) => ({ name, no: rep.bizNos?.[i] ?? "" })).filter((x) => x.no);
    return rows.length === 0 ? "" : rep.names.length === 1 ? rows[0].no : rows.map((x) => `${x.name} ${x.no}`).join(" / ");
  })();
  return (
    <>
    <div className={BOX} data-testid={`rc-form-s4-${index}`}>
      <div className="space-y-1">
        <div className="flex justify-between text-micro">
          <span>■ 상속세 및 증여세법 시행규칙 [별지 제10호의3서식 부표 4] 〈개정 2023. 3. 20.〉</span>
          <span>(앞쪽)</span>
        </div>
        <h3 className="text-center text-base font-bold">라-1. 지배주주 등과 특수관계법인(증여자 등)</h3>
        {title && (
          <p className="text-center text-xs font-semibold" data-testid={t("title")}>{title}</p>
        )}
      </div>
      <p className="text-xs font-semibold">1. 수혜법인과 특수관계법인과의 매출액 및 조정후 매출액</p>
      <div className="overflow-x-auto print:overflow-visible">
        <table className="w-full min-w-[720px] print:min-w-0 border-collapse">
          <thead>
            <tr>
              <th className={TH} rowSpan={2}>① 법인명</th>
              <th className={TH} rowSpan={2}>② 사업자등록번호</th>
              <th className={TH} rowSpan={2}>③ 특수관계유형</th>
              <th className={TH} colSpan={5}>매출액조정</th>
              <th className={TH} rowSpan={2}>⑨ 조정후 매출액(④-⑤-⑥-⑦)</th>
            </tr>
            <tr>
              <th className={TH}>④ 매출액(①에 대한 수혜법인의 매출액)</th>
              <th className={TH}>⑤ (부칙)제외매출액</th>
              <th className={TH}>⑥ 과세제외매출액</th>
              <th className={TH}>⑦ 추가 과세제외매출액</th>
              <th className={TH}>⑧ 사유</th>
            </tr>
          </thead>
          <tbody>
            {s4.rows.map((r, i) => {
              const c = (k: string) => t(`row${i}-${k}`);
              return (
                <tr key={r.key} data-s4-row>
                  <td className={CELL} data-testid={c("①")}>{r.partnerName}</td>
                  <td className={CELL} data-testid={c("②")}>{r.bizNo}</td>
                  <td className={`${CELL} text-center`} data-testid={c("③")}>{rcSpecialRelationText(r.specialRelation)}</td>
                  <td className={NUM} data-testid={c("④")}>{won(r.sales)}</td>
                  <td className={NUM} data-testid={c("⑤")} />
                  <td className={NUM} data-testid={c("⑥")}>{wonOrBlank(r.excluded10)}</td>
                  <td className={NUM} data-testid={c("⑦")}>{wonOrBlank(r.additional14)}</td>
                  <td className={`${CELL} text-center whitespace-nowrap`} data-testid={c("⑧")}>{r.reason?.text ?? ""}</td>
                  <td className={NUM} data-testid={c("⑨")}>{won(r.adjusted)}</td>
                </tr>
              );
            })}
            {Array.from({ length: blanks }, (_, i) => (
              <tr key={`blank-${i}`} data-s4-row aria-hidden="true">
                {Array.from({ length: 9 }, (_, k) => (
                  <td key={k} className={CELL}>{BLANK}</td>
                ))}
              </tr>
            ))}
            <tr>
              <td className={TH} colSpan={3}>⑩ 소계</td>
              <td className={NUM} data-testid={t("10-④")}>{won(s4.subtotal.sales)}</td>
              <td className={NUM} data-testid={t("10-⑤")} />
              <td className={NUM} data-testid={t("10-⑥")}>{wonOrBlank(s4.subtotal.excluded10)}</td>
              <td className={NUM} data-testid={t("10-⑦")}>{wonOrBlank(s4.subtotal.additional14)}</td>
              <td className={CELL} />
              <td className={NUM} data-testid={t("10-⑨")}>{won(s4.subtotal.adjusted)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <p className="text-xs font-semibold">2. 수혜법인과 특수관계법인과의 거래비율 등</p>
      <table className="w-full border-collapse">
        <tbody>
          <tr>
            <th className={TH}>⑪ 대표 증여자 법인명(특수관계법인)</th>
            <td className={CELL} data-testid={t("11")}>{rep.names.join(" / ")}</td>
            <th className={TH}>⑭ 대표증여자 사업자등록번호</th>
            <td className={CELL} data-testid={t("14")}>{repBizNo}</td>
          </tr>
          <tr>
            <th className={TH}>⑫ 수혜법인의 총매출액</th>
            <td className={NUM} data-testid={t("12")}>{won(s4.totalSales)}</td>
            <th className={TH}>⑮ 과세매출비율</th>
            <td className={NUM} data-testid={t("15")} title={rcFracTitle(s4.taxableSalesRatio)}>{rcPctTrimText(s4.taxableSalesRatio)}</td>
          </tr>
          <tr>
            <th className={TH}>⑬ 특수관계법인거래비율(과세요건)</th>
            <td className={NUM} data-testid={t("13")} title={rcFracTitle(s4.tradeRatioRequirement)}>{rcPctText(s4.tradeRatioRequirement)}</td>
            <th className={TH}>⑯ 특수관계법인거래비율(증여의제이익)</th>
            <td className={NUM} data-testid={t("16")} title={rcFracTitle(s4.tradeRatioGain)}>{rcPctText(s4.tradeRatioGain)}</td>
          </tr>
        </tbody>
      </table>
      <p className="text-right text-micro">210mm×297mm[백상지 80g/㎡(재활용품)]</p>
    </div>
    <FilingNotesFrame>
      {s4.rows.length > RC_S4_FORM_ROWS && (
        <p className="text-micro" data-testid={t("overflow")}>
          매출처가 서식에 인쇄된 {RC_S4_FORM_ROWS}행을 넘어 모두 이어 그렸습니다 — 인쇄 후 별지에 이어 적는 모양입니다.
        </p>
      )}
      {rep.tied && (
        <p className="text-micro" data-testid={t("11-note")}>
          ⑪ 대표증여자: ⑨ 조정후 매출액이 같은 법인이 둘 이상입니다 — 서식에 정한 규칙이 없어 모두 보였으니 신고인이 선택하세요.
        </p>
      )}
    </FilingNotesFrame>
    </>
  );
}
