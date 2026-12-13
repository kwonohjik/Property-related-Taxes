"use client";

/**
 * 별지 제10호의3서식 부표 5 「수증자 등 및 과세가액 계산명세서(Ⅱ)」 재현 — 출자관계마다 1장.
 * 서식 원문: 상증칙 [별지 제10호의3서식 부표 5] 〈개정 2023. 3. 20.〉(KoreanLaw MCP 2026-12-13 조회). 칸 번호·testid는 원문 번호 그대로.
 * 시트 묶음(부표4 행·⑮⑯ 값이 같은 관계는 한 장 — 계획서 Q-4)은 PR-2 — 여기서는 관계마다 1장이다.
 * 비율 칸은 책자대로 전부 소수 둘째 자리(60.00% · 35.00% …). 정확 분수는 `title`에 둔다.
 * ①②④⑤(영업손익·세무조정·산출세액·공제감면)는 엔진 입력이 ③⑥⑦뿐이라 입력 칸이 생기는 PR-4 전까지 빈칸이다.
 */

import type { RcSchedule5Row } from "@/lib/calc/gift-deemed-rc-besshi";
import { rcFracTitle, rcPctText } from "@/lib/calc/gift-deemed-rc-form";

const CELL = "border border-black p-1 align-middle text-caption";
const TH = `${CELL} text-center font-medium`;
const NUM = `${CELL} text-right font-mono tabular-nums whitespace-nowrap`;
const BOX = "border-2 border-black bg-white dark:bg-white p-3 text-black print:bg-white print:text-black space-y-2";

const won = (n: number | undefined) => (n === undefined ? "" : n.toLocaleString("ko-KR"));

const sheetTitle = (row: RcSchedule5Row, no: number, total: number): string => {
  if (total === 1) return "";
  return row.kind === "direct" ? `[${no}] 직접출자 관계` : `[${no}] ${row.viaCorpNames.join("·")}을(를) 통한 간접출자 관계`;
};

/** 부표 5 한 장 = 출자관계 1개. `grandTotal`은 마지막 장의 ㊴에만 적는다 */
export function RcBesshiSchedule5Sheet({ row, sheet, total, grandTotal }: { row: RcSchedule5Row; sheet: number; total: number; grandTotal?: number }) {
  const t = (cell: string) => `rc-form-s5-${sheet}-${cell}`;
  const num = (cell: string, v: string, title?: string) => (
    <td className={NUM} data-testid={t(cell)} title={title}>{v}</td>
  );
  const pct = (cell: string, c: RcSchedule5Row["taxableSalesRatio"] | undefined) => num(cell, rcPctText(c), rcFracTitle(c));
  const d1 = row.dividend1;
  const d2 = row.dividend2;
  const title = sheetTitle(row, sheet + 1, total);
  return (
    <div className={BOX} data-testid={`rc-form-s5-${sheet}`}>
      <div className="space-y-1">
        <div className="flex justify-between text-micro">
          <span>■ 상속세 및 증여세법 시행규칙 [별지 제10호의3서식 부표 5] 〈개정 2023. 3. 20.〉</span>
          <span>(앞쪽)</span>
        </div>
        <h3 className="text-center text-base font-bold">수증자 등 및 과세가액 계산명세서(Ⅱ)</h3>
        {title && (
          <p className="text-center text-xs font-semibold" data-testid={t("title")}>{title}</p>
        )}
      </div>
      <p className="text-xs font-semibold">Ⅱ. 증여세 과세가액 — 가. 세후 영업이익</p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse">
          <thead>
            <tr>
              <th className={TH} rowSpan={2}>① 영업손익</th>
              <th className={TH} rowSpan={2}>② 세무조정</th>
              <th className={TH} rowSpan={2}>③ 세무조정 후 영업손익(①±②)</th>
              <th className={TH} colSpan={3}>법인세상당액</th>
            </tr>
            <tr>
              <th className={TH}>④ 산출세액</th>
              <th className={TH}>⑤ 공제·감면세액</th>
              <th className={TH}>⑥ 차감후세액(④-⑤)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className={NUM} data-testid={t("①")}>{""}</td>
              <td className={CELL}>
                <div className="flex justify-between gap-2">
                  <span>+)</span>
                  <span className="font-mono tabular-nums" data-testid={t("②+")}>{""}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span>−)</span>
                  <span className="font-mono tabular-nums" data-testid={t("②−")}>{""}</span>
                </div>
              </td>
              {num("③", won(row.operatingIncomeAdjusted))}
              {num("④", "")}
              {num("⑤", "")}
              {num("⑥", won(row.corporateTaxNet))}
            </tr>
            <tr>
              <th className={TH} colSpan={2}>⑦ 각 사업연도소득</th>
              <th className={TH} colSpan={2}>⑧ 과세매출비율(라-1.의 ⑮)</th>
              <th className={TH} colSpan={2}>⑨ 세후 영업이익 [③-{"{"}⑥×(③/⑦){"}"}]×⑧</th>
            </tr>
            <tr>
              <td className={NUM} colSpan={2} data-testid={t("⑦")}>{won(row.taxableIncome)}</td>
              <td className={NUM} colSpan={2} data-testid={t("⑧")} title={rcFracTitle(row.taxableSalesRatio)}>{rcPctText(row.taxableSalesRatio)}</td>
              <td className={NUM} colSpan={2} data-testid={t("⑨")}>{won(row.profit)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <p className="text-xs font-semibold">나. 정상거래비율을 초과하는 특수관계법인거래비율</p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse">
          <thead>
            <tr>
              <th className={TH}>⑩ 수혜법인 매출액(라-1.의 ⑫)</th>
              <th className={TH}>⑪ 특수관계법인 매출액(라-1 ④의 ⑩소계)</th>
              <th className={TH}>⑫ 제외매출액(라-1의 ⑤의 ⑩소계)</th>
              <th className={TH}>⑬ 과세제외매출액(라-1.의 ⑥+⑦의 각 ⑩소계)</th>
              <th className={TH}>⑭ 특수관계법인거래비율((⑪-⑫-⑬)/(⑩-⑬))</th>
              <th className={TH}>⑮ 초과비율(⑭-5% 또는 ⑭-50% 또는 ⑭-20%)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              {num("⑩", won(row.totalSales))}
              {num("⑪", won(row.relatedSales))}
              {num("⑫", won(row.excludedSales))}
              {num("⑬", won(row.taxableExcludedSales))}
              {pct("⑭", row.tradeRatio)}
              {pct("⑮", row.tradeOver)}
            </tr>
          </tbody>
        </table>
      </div>

      <p className="text-xs font-semibold">다. 한계보유비율을 초과하는 주식보유비율</p>
      <table className="w-full border-collapse">
        <thead>
          <tr>
            <th className={TH} rowSpan={2}>⑯ 주주명(수증자)</th>
            <th className={TH} rowSpan={2}>⑰ 직접보유비율</th>
            <th className={TH} rowSpan={2}>⑱ 간접보유비율</th>
            <th className={TH} colSpan={2}>⑲ 보유비율(0%, 10% 또는 5% 초과 보유비율)[⑱에서 10%(5%) 우선 차감]</th>
          </tr>
          <tr>
            <th className={TH}>⑳ 직접보유비율</th>
            <th className={TH}>㉑ 간접보유비율</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className={CELL} data-testid={t("⑯")}>{row.shareholderName}</td>
            {pct("⑰", row.directRaw)}
            {pct("⑱", row.indirectRaw)}
            {pct("⑳", row.overDirect)}
            {pct("㉑", row.overIndirect)}
          </tr>
          <tr>
            <td className={TH}>계</td>
            <td className={NUM} />
            <td className={NUM} />
            <td className={NUM} />
            <td className={NUM} />
          </tr>
        </tbody>
      </table>

      <p className="text-xs font-semibold">라. 증여세 과세가액 계산</p>
      <table className="w-full border-collapse">
        <tbody>
          <tr>
            <th className={TH}>㉒ 직접보유분 증여의제이익(⑨×⑮×⑳)</th>
            {num("㉒", won(row.gainDirect))}
          </tr>
          <tr>
            <th className={TH}>㉓ 간접보유분 증여의제이익(⑨×⑮×㉑)</th>
            {num("㉓", won(row.gainIndirect))}
          </tr>
        </tbody>
      </table>

      <p className="text-xs font-semibold">마. 배당소득의 공제</p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse">
          <thead>
            <tr>
              <th className={TH}>㉔ 수혜법인의 배당 시</th>
              <th className={TH}>㉕ 배당소득</th>
              <th className={TH}>㉖ 배당가능이익</th>
              <th className={TH}>㉗ 직접보유비율(⑰)</th>
              <th className={TH}>㉘ 공제대상금액 ㉕×[㉒/(㉖×㉗)]</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className={TH} />
              {num("㉕", won(d1?.income))}
              {num("㉖", won(d1?.distributable))}
              {pct("㉗", d1?.directRatio)}
              {num("㉘", won(d1?.deduction))}
            </tr>
          </tbody>
        </table>
        <table className="mt-1 w-full min-w-[640px] border-collapse">
          <thead>
            <tr>
              <th className={TH}>㉙ 간접출자법인의 배당 시</th>
              <th className={TH}>㉚ 배당소득</th>
              <th className={TH}>㉛ 배당가능이익</th>
              <th className={TH}>㉜ 수혜법인의 배당가능이익(㉖)</th>
              <th className={TH}>㉝ 간접출자법인의 수혜법인에 대한 주식보유비율</th>
              <th className={TH}>㉞ 간접출자법인에 대한 직접보유비율</th>
              <th className={TH}>㉟ 공제대상금액 ㉚×[㉓/{"{"}(㉛+(㉜×㉝))×㉞{"}"}]</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className={TH} />
              {num("㉚", won(d2?.income))}
              {num("㉛", won(d2?.corpDistributable))}
              {num("㉜", won(d2?.beneficiaryDistributable))}
              {pct("㉝", d2?.holding)}
              {pct("㉞", d2?.ownerRatio)}
              {num("㉟", won(d2?.deduction))}
            </tr>
          </tbody>
        </table>
      </div>

      <table className="w-full border-collapse">
        <tbody>
          <tr>
            <th className={TH} rowSpan={2}>㊱ 증여세 과세가액</th>
            <th className={TH}>㊲ 직접보유분(㉒-㉘)</th>
            {num("㊲", won(row.netDirect))}
          </tr>
          <tr>
            <th className={TH}>㊳ 간접보유분(㉓-㉟)</th>
            {num("㊳", won(row.netIndirect))}
          </tr>
          <tr>
            <th className={TH} colSpan={2}>㊴ 증여세 과세가액 합계(㊲+㊳)</th>
            {num("㊴", won(grandTotal))}
          </tr>
        </tbody>
      </table>
      <p className="text-right text-micro">210mm×297mm[백상지 80g/㎡(재활용품)]</p>
    </div>
  );
}
