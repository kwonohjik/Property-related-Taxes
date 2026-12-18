"use client";

/**
 * 별지 제10호의3서식 부표 5 「수증자 등 및 과세가액 계산명세서(Ⅱ)」 재현 — 시트(부표4 행·⑮⑯ 값이 같은 출자관계의 묶음 — 계획서 Q-4)마다 1장.
 * 서식 원문: 상증칙 [별지 제10호의3서식 부표 5] 〈개정 2023. 3. 20.〉(KoreanLaw MCP 2026-12-13 조회). 칸 번호·testid는 원문 번호 그대로.
 * 한 시트 안에서 가·나(③⑥~⑩~⑮)와 ⑯ 주주명은 한 번만 적고(시트 안 모든 관계가 같다), 다 ⑰·⑳·라 ㉒·마 ㉔~㉘·㊲은 직접 관계가, 다 ⑱·㉑·마 ㉙~㉟은 간접 관계가
 * 낸다(간접출자관계가 둘 이상이면 «각각을 구분하여» — 작성방법 12 → 둘째부터 testid 끝에 `-{j}`). 초과분이 없는 간접 관계의 ㉑·㉓·㊳은 공란(0을 만들어 적지 않는다 — 책자 사례 1).
 * ㊴는 마지막 시트에만 적는다.
 * 비율 칸은 책자대로 전부 소수 둘째 자리(60.00% · 35.00% …). 정확 분수는 `title`에 둔다.
 * ①②④⑤(영업손익·세무조정·산출세액·공제감면)는 엔진 입력이 ③⑥⑦뿐이라 표시 전용 입력(`RelatedCorpIdentity.statement`, PR-4 Q-13)이 있을 때만 채우고 없으면 빈칸이다.
 * ③·⑥은 엔진 입력값 그대로이고 입력으로 덮어쓰지 않는다 — ①+②(+)−②(−)≠③ 또는 ④−⑤≠⑥이면 **차단 없이** 안내만 한다(빈칸을 0으로 가정해 판정하지 않는다).
 */

import type { RcSchedule5Row, RcSheet } from "@/lib/calc/gift-deemed-rc-besshi";
import { rcFracTitle, rcPctText, rcSheetTitle } from "@/lib/calc/gift-deemed-rc-form";
import { FilingNotesFrame } from "@/components/calc/results/shared/FilingAnnotationList";

const CELL = "border border-black p-1 align-middle text-caption";
const TH = `${CELL} text-center font-medium`;
const NUM = `${CELL} text-right font-mono tabular-nums whitespace-nowrap`;
const BOX = "border-2 border-black bg-white dark:bg-white p-3 text-black print:bg-white print:text-black print:break-before-page space-y-2";

const won = (n: number | undefined) => (n === undefined ? "" : n.toLocaleString("ko-KR"));

/** 부표 5 한 장 = 시트 1개(직접 관계 0~1 + 간접 관계 0~n). `index`는 시트 순서(부표4와 같은 번호) */
export function RcBesshiSchedule5Sheet({ sheet, index, total }: { sheet: RcSheet; index: number; total: number }) {
  const sh = sheet.schedule5;
  const row: RcSchedule5Row = sh.head;
  const t = (cell: string) => `rc-form-s5-${index}-${cell}`;
  const num = (cell: string, v: string, title?: string) => (
    <td className={NUM} data-testid={t(cell)} title={title}>{v}</td>
  );
  const pct = (cell: string, c: RcSchedule5Row["taxableSalesRatio"] | undefined) => num(cell, rcPctText(c), rcFracTitle(c));
  /** 간접 관계 j번째 칸 — 첫 번째는 칸 번호 그대로, 둘째부터 `-{j}` */
  const tj = (cell: string, j: number) => (j === 0 ? cell : `${cell}-${j}`);
  const d = sh.direct;
  const d1 = d?.dividend1;
  // 다 — 줄 수 = 간접 관계 수(없으면 1줄). 첫 줄에 직접 관계(⑰·⑳)를 같이 적는다(책자 사례 1: ⑰ 30 ⑱ 7 ⑳ 27 한 줄)
  const dRows = Math.max(1, sh.indirects.length);
  const div2 = sh.indirects.map((x, j) => ({ x, j })).filter(({ x }) => x.dividend2);
  const title = rcSheetTitle(sheet, index + 1, total);
  const st = sh.statement;
  return (
    <>
    <div className={BOX} data-testid={`rc-form-s5-${index}`}>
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
      <div className="overflow-x-auto print:overflow-visible">
        <table className="w-full min-w-[640px] print:min-w-0 border-collapse">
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
              <td className={NUM} data-testid={t("①")}>{won(st?.operatingIncome)}</td>
              <td className={CELL}>
                <div className="flex justify-between gap-2">
                  <span>+)</span>
                  <span className="font-mono tabular-nums" data-testid={t("②+")}>{won(st?.adjustPlus)}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span>−)</span>
                  <span className="font-mono tabular-nums" data-testid={t("②−")}>{won(st?.adjustMinus)}</span>
                </div>
              </td>
              {num("③", won(row.operatingIncomeAdjusted))}
              {num("④", won(st?.taxComputed))}
              {num("⑤", won(st?.taxCredits))}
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
      <div className="overflow-x-auto print:overflow-visible">
        <table className="w-full min-w-[640px] print:min-w-0 border-collapse">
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
          {Array.from({ length: dRows }, (_, j) => {
            const ind = sh.indirects[j];
            return (
              <tr key={j}>
                <td className={CELL} data-testid={j === 0 ? t("⑯") : undefined}>{j === 0 ? row.shareholderName : ""}</td>
                {j === 0 ? pct("⑰", d?.directRaw) : <td className={NUM} />}
                {num(tj("⑱", j), rcPctText(ind?.indirectRaw), rcFracTitle(ind?.indirectRaw))}
                {j === 0 ? pct("⑳", d?.overDirect) : <td className={NUM} />}
                {num(tj("㉑", j), rcPctText(ind?.overIndirect), rcFracTitle(ind?.overIndirect))}
              </tr>
            );
          })}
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
            {num("㉒", won(d?.gainDirect))}
          </tr>
          <tr>
            <th className={TH}>㉓ 간접보유분 증여의제이익(⑨×⑮×㉑)</th>
            {num("㉓", won(sh.gainIndirect))}
          </tr>
        </tbody>
      </table>

      <p className="text-xs font-semibold">마. 배당소득의 공제</p>
      <div className="overflow-x-auto print:overflow-visible">
        <table className="w-full min-w-[640px] print:min-w-0 border-collapse">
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
        <table className="mt-1 w-full min-w-[640px] print:min-w-0 border-collapse">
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
            {(div2.length > 0 ? div2 : [{ x: undefined, j: 0 }]).map(({ x, j }) => {
              const d2 = x?.dividend2;
              return (
                <tr key={j}>
                  <td className={TH} />
                  {num(tj("㉚", j), won(d2?.income))}
                  {num(tj("㉛", j), won(d2?.corpDistributable))}
                  {num(tj("㉜", j), won(d2?.beneficiaryDistributable))}
                  {num(tj("㉝", j), rcPctText(d2?.holding), rcFracTitle(d2?.holding))}
                  {num(tj("㉞", j), rcPctText(d2?.ownerRatio), rcFracTitle(d2?.ownerRatio))}
                  {num(tj("㉟", j), won(d2?.deduction))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <table className="w-full border-collapse">
        <tbody>
          <tr>
            <th className={TH} rowSpan={2}>㊱ 증여세 과세가액</th>
            <th className={TH}>㊲ 직접보유분(㉒-㉘)</th>
            {num("㊲", won(d?.netDirect))}
          </tr>
          <tr>
            <th className={TH}>㊳ 간접보유분(㉓-㉟)</th>
            {num("㊳", won(sh.netIndirect))}
          </tr>
          <tr>
            <th className={TH} colSpan={2}>㊴ 증여세 과세가액 합계(㊲+㊳)</th>
            {num("㊴", won(sh.subtotal))}
          </tr>
        </tbody>
      </table>
      <p className="text-right text-micro">210mm×297mm[백상지 80g/㎡(재활용품)]</p>
    </div>
    <FilingNotesFrame>
      {st?.incomeMismatch && (
        <p className="text-micro" data-testid={t("income-mismatch")}>
          입력한 ① 영업손익 ± ② 세무조정은 {won(st.incomeMismatch.expected)}원이어서 계산에 쓴 ③ 세무조정 후 영업손익 {won(st.incomeMismatch.engine)}원과 맞지 않습니다 — ③은 계산에 쓴 값 그대로 적었고 입력은 막지 않았으니 확인하세요.
        </p>
      )}
      {st?.taxMismatch && (
        <p className="text-micro" data-testid={t("tax-mismatch")}>
          입력한 ④ 산출세액 − ⑤ 공제·감면세액은 {won(st.taxMismatch.expected)}원이어서 계산에 쓴 ⑥ 차감후세액 {won(st.taxMismatch.engine)}원과 맞지 않습니다 — ⑥은 계산에 쓴 값 그대로 적었고 입력은 막지 않았으니 확인하세요.
        </p>
      )}
    </FilingNotesFrame>
    </>
  );
}
