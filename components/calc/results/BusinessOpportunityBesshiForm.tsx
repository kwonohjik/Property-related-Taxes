"use client";

/**
 * 별지 제10호의4서식(본표) + 부표 3 재현 — §45의4 사업기회 증여의제 신고용.
 * 계획: docs/02-design/features/gift-45-4-besshi10-4.plan.md. 서식 원문: 상증칙 [별지 제10호의4서식] 〈개정 2025. 3. 21.〉 ·
 * [같은 서식 부표 3] 〈개정 2023. 3. 20.〉(KoreanLaw MCP 2026-12-11 조회).
 * 인적사항(②~⑯·부표3 ①②③)은 빈칸 — 출력 후 기재(사용자 결정). ⑳·㉒는 간접보유비율을 입력했으면 직접·간접 두 행,
 * 아니면 두 행을 합쳐 합계로 적는다(`boDirectIndirectSplit`).
 * 엔진 echo(`businessOpportunityDetail.form`)와 세액 칸 파생(`lib/calc/gift-deemed-bo-besshi.ts`)만 그린다.
 */

import type { DeemedGiftResult } from "@/lib/tax-engine/gift-deemed/types";
import type { BoBesshiTaxCells } from "@/lib/calc/gift-deemed-bo-besshi";
import { boDirectIndirectSplit } from "@/lib/calc/gift-deemed-bo-besshi";
import { boMainIdentityGroups } from "@/lib/calc/gift-deemed-bo-identity";
import type { BusinessOpportunityIdentity } from "@/lib/tax-engine/gift-deemed/business-opportunity-identity";
import { boCorpKindLabel, boIdText, boIdentityOf } from "@/lib/tax-engine/gift-deemed/business-opportunity-identity";
import { boStatementPreAdjust } from "@/lib/tax-engine/gift-deemed/business-opportunity-calc";
import { FilingNotesFrame } from "@/components/calc/results/shared/FilingAnnotationList";

type Detail = NonNullable<DeemedGiftResult["businessOpportunityDetail"]>;
type Form = NonNullable<Detail["form"]>;

const CELL = "border border-black p-1 align-middle text-caption";
const TH = `${CELL} text-center font-medium`;
const NUM = `${CELL} text-right font-mono tabular-nums whitespace-nowrap`;
const C = `${CELL} text-center`;
const BOX = "border-2 border-black bg-white dark:bg-white p-3 text-black print:bg-white print:text-black space-y-2";

const won = (n: number | undefined) => (n === undefined ? "" : n.toLocaleString("ko-KR"));
const pct = (r: { numer: number; denom: number }) =>
  `${(r.denom > 0 ? (r.numer / r.denom) * 100 : 0).toLocaleString("ko-KR", { maximumFractionDigits: 4 })}%`;
const dot = (d: string) => d.slice(0, 10).replaceAll("-", ".");

function FormHeader({ ref_, title, sub }: { ref_: string; title: string; sub?: string }) {
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-micro">
        <span>■ 상속세 및 증여세법 시행규칙 {ref_}</span>
        <span>(앞쪽)</span>
      </div>
      <h3 className="text-center text-base font-bold">{title}</h3>
      {sub && <p className="text-center text-xs">{sub}</p>}
    </div>
  );
}

/** 본표 — 「증여세과세표준신고 및 자진납부계산서」 */
export function BoBesshiMainForm({
  form,
  phase,
  profit,
  dividendDeduction,
  value,
  tax,
  notes,
  identity,
}: {
  form: Form;
  /** 인적사항(②~⑯) — 입력 폼의 표시 전용 값. 없으면 빈칸 */
  identity?: BusinessOpportunityIdentity;
  phase: "initial" | "settlement";
  /** ⑲ — 당초는 개시사업연도 이익, 정산은 개시~정산사업연도 이익 합계(부표3 ㉘) */
  profit: number;
  dividendDeduction: number;
  /** ㉒ (정산)증여재산가액 */
  value: number;
  /** ㉓~㉞ — 없으면 빈칸 */
  tax?: BoBesshiTaxCells;
  notes?: string[];
}) {
  const split = boDirectIndirectSplit(form.doneeRatio, form.doneeIndirectRatio, value);
  const idRow = (g: ReturnType<typeof boMainIdentityGroups>[number]) => (
    <tr key={g.role} data-testid={`bo104-id-${g.role}`}>
      <td className={`${TH} w-1/6`}>{g.role}</td>
      <td className={CELL}>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {g.cells.map((c) => (
            <span key={c.key}>
              {c.no ? `${c.no} ` : ""}
              {c.label}{" "}
              <span className="inline-block min-w-12 border-b border-black px-1 text-center" data-testid={`bo104-id-${c.key}`}>
                {c.value || "\u00a0"}
              </span>
            </span>
          ))}
        </div>
      </td>
    </tr>
  );
  return (
    <>
    <div className={BOX} data-testid="bo104-main">
      <FormHeader
        ref_="[별지 제10호의4서식] 〈개정 2025. 3. 21.〉"
        title="증여세과세표준신고 및 자진납부계산서"
        sub="(특수관계법인으로부터 제공받은 사업기회로 발생한 증여의제이익 신고용)"
      />
      <p className="text-center text-xs">[ ]확정신고 [ ]수정신고 [ ]기한후신고</p>
      <table className="w-full border-collapse" aria-label="신고인·증여자·수혜법인">
        <tbody>
          {boMainIdentityGroups(identity, form.roster).map(idRow)}
        </tbody>
      </table>

      <p className="text-xs font-semibold">증여재산가액</p>
      <div className="overflow-x-auto print:overflow-visible">
        <table className="w-full min-w-[560px] print:min-w-0 border-collapse" aria-label="증여재산가액">
          <thead>
            <tr>
              <th className={TH}>⑰ 증여일</th>
              <th className={TH}>⑱ 사업연도 구분</th>
              <th className={TH}>⑲ 세무조정후 수혜법인의 (부문별)영업이익</th>
              <th className={TH} colSpan={2}>⑳ 주식보유비율</th>
              <th className={TH}>㉑ 배당소득 공제</th>
              <th className={TH} colSpan={2}>㉒ (정산)증여재산가액</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className={C} rowSpan={2} data-testid="bo104-17">{dot(form.fiscalYearEndDate)}</td>
              <td className={C} rowSpan={2} data-testid="bo104-18">
                1. 개시사업연도[{phase === "initial" ? "○" : " "}]
                <br />
                2. 2년경과연도[{phase === "settlement" ? "○" : " "}]
              </td>
              <td className={NUM} rowSpan={2} data-testid="bo104-19">{won(profit)}</td>
              {split ? (
                <>
                  <td className={`${C} whitespace-nowrap`}>직접</td>
                  <td className={NUM} data-testid="bo104-20-direct">{pct(split.directRatio)}</td>
                </>
              ) : (
                <>
                  <td className={`${C} whitespace-nowrap`}>직접·간접</td>
                  <td className={NUM} rowSpan={2} data-testid="bo104-20">{pct(form.doneeRatio)}</td>
                </>
              )}
              <td className={NUM} rowSpan={2} data-testid="bo104-21">{won(dividendDeduction)}</td>
              {split ? (
                <>
                  <td className={`${C} whitespace-nowrap`}>직접</td>
                  <td className={NUM} data-testid="bo104-22-direct">{won(split.directValue)}</td>
                </>
              ) : (
                <>
                  <td className={`${C} whitespace-nowrap`}>직접·간접</td>
                  <td className={NUM} rowSpan={2} data-testid="bo104-22">{won(value)}</td>
                </>
              )}
            </tr>
            <tr>
              {split ? (
                <>
                  <td className={`${C} whitespace-nowrap`}>간접</td>
                  <td className={NUM} data-testid="bo104-20-indirect">{pct(split.indirectRatio)}</td>
                  <td className={`${C} whitespace-nowrap`}>간접</td>
                  <td className={NUM} data-testid="bo104-22-indirect">{won(split.indirectValue)}</td>
                </>
              ) : (
                <>
                  <td className={`${C} whitespace-nowrap`}>합계</td>
                  <td className={`${C} whitespace-nowrap`}>합계</td>
                </>
              )}
            </tr>
          </tbody>
        </table>
      </div>

      <table className="w-full border-collapse" aria-label="세액 계산">
        <tbody>
          {(
            [
              ["㉓ 증여세과세가액", "23", tax?.taxableValue, "㉚ 납부지연가산세", "30", tax?.latePaymentPenalty],
              ["㉔ 과세표준", "24", tax?.taxBase, "㉛ 차가감 자진납부할 세액(㉖−㉗−㉘+㉙+㉚)", "31", tax?.payable],
              ["㉕ 세율", "25", undefined, "㉜ 연부연납", "32", tax?.installment],
              ["㉖ 산출세액", "26", tax?.computedTax, "㉝ 분납(현금)", "33", tax?.split],
              ["㉗ 개시사업연도 산출세액", "27", tax?.initialComputedTax, "㉞ 신고납부(현금)", "34", tax?.reportPay],
              ["㉘ 신고세액공제(「상속세 및 증여세법」 제69조)", "28", tax?.filingCredit, "", "", undefined],
              ["㉙ 신고불성실가산세", "29", tax?.underreportPenalty, "", "", undefined],
            ] as const
          ).map(([l1, n1, v1, l2, n2, v2]) => (
            <tr key={n1}>
              <td className={TH}>{l1}</td>
              <td className={NUM} data-testid={`bo104-${n1}`}>
                {n1 === "25" ? (tax ? `${tax.ratePct}%` : "") : won(v1)}
              </td>
              <td className={TH}>{l2}</td>
              <td className={NUM} data-testid={n2 ? `bo104-${n2}` : undefined}>{won(v2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-micro">
        「상속세 및 증여세법」 제68조 및 같은 법 시행령 제65조제1항에 따라 증여세과세표준신고 및 자진납부계산서를 제출합니다. 　년 월 일 　신고인
        (서명 또는 인) 　세무서장 귀하
      </p>
      <p className="text-micro">
        신고인 제출서류: 1. 수증자 등 및 과세가액 계산명세서 1부 2. 「법인세법 시행규칙」 별지 제15호서식 부표 1 및 같은 서식 부표 2에 따른 과목별
        소득금액조정명세서 1부 3. 과세제외 매출 등 그 밖의 입증서류 4. 지배주주와 특수관계법인과의 관계를 확인할 수 있는 서류 · 수수료 없음
      </p>
      <p className="text-right text-micro">210mm×297mm[백상지 80g/㎡]</p>
    </div>
    <FilingNotesFrame>
      <ul className="list-disc pl-4 text-micro" data-testid="bo104-notes">
        {split ? (
          <li>㉒ 직접·간접은 (정산)증여재산가액을 수증자의 직접·간접 주식보유비율로 나눈 금액입니다(직접분 원 미만 절사, 간접분은 나머지 — 국세청 2026 신고안내 사례 1 기재례). 세액은 직·간접 합계로 계산합니다.</li>
        ) : (
          <li>⑳·㉒는 간접보유비율을 입력하지 않아 수증자의 직·간접 합계 비율과 그 금액을 적었습니다 — 서식에는 직접분·간접분을 나눠 적습니다(작성방법 13). 사업기회 입력의 「그중 간접보유비율」을 넣으면 나눠 적습니다.</li>
        )}
        {(notes ?? []).map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
    </FilingNotesFrame>
    </>
  );
}

/** 부표 3 — 「수증자 등 및 과세가액 계산명세서(B)」 */
export function BoBesshiScheduleB({ detail, form, identity }: { detail: Detail; form: Form; identity?: BusinessOpportunityIdentity }) {
  const idn = boIdentityOf(identity);
  const s = detail.settlement;
  const sales = detail.profitMode === "sales_ratio";
  const rows = Math.max(3, form.years.length);
  const year = (i: number) => form.years[i];
  const yLabel = (i: number) => `${i + 1}년차`;
  const idx = Array.from({ length: rows }, (_, i) => i);
  return (
    <>
    <div className={BOX} data-testid="bo104b">
      <FormHeader ref_="[별지 제10호의4서식 부표 3] 〈개정 2023. 3. 20.〉" title="수증자 등 및 과세가액 계산명세서(B)" />
      <p className="text-xs font-semibold">Ⅱ. 증여세 과세가액 — 가. 수혜법인</p>
      <table className="w-full border-collapse">
        <thead>
          <tr>
            {["① 상호", "② 사업자번호", "③ 법인구분", "④ 사업연도(월수)", "⑤ 부문별 영업이익 계산방법"].map((h) => (
              <th key={h} className={TH}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className={CELL} data-testid="bo104b-1">{boIdText(idn.beneficiaryName) || "\u00a0"}</td>
            <td className={CELL} data-testid="bo104b-2">{boIdText(idn.beneficiaryBizNo) || "\u00a0"}</td>
            <td className={CELL} data-testid="bo104b-3">{boCorpKindLabel(idn.beneficiaryKind) || "\u00a0"}</td>
            <td className={C} data-testid="bo104b-4">{detail.fiscalYearMonths}</td>
            <td className={C} data-testid="bo104b-5">{sales ? "나" : "나-1"}</td>
          </tr>
        </tbody>
      </table>

      <p className="text-xs font-semibold">나. 부문별 영업이익(실제이익을 계산할 수 없는 경우)</p>
      <div className="overflow-x-auto print:overflow-visible">
        <table className="w-full min-w-[680px] print:min-w-0 border-collapse">
          <thead>
            <tr>
              {["구분", "⑥ 전체영업이익", "⑦ 세무조정(+)", "⑦ 세무조정(−)", "⑧ 세무조정후 전체영업이익", "⑨ 해당사업부분의 매출액", "⑩ 전체매출액", "⑪ 세무조정 후 수혜법인의 부문별 이익 {⑧×(⑨÷⑩)}", "⑫ 각 사업연도소득"].map((h) => (
                <th key={h} className={TH}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {idx.map((i) => {
              const y = sales ? year(i) : undefined;
              return (
                <tr key={i} data-testid={`bo104b-na-${i + 1}`}>
                  <td className={C}>{yLabel(i)}</td>
                  <td className={NUM} data-testid={`bo104b-6-${i + 1}`}>{won(y?.statement && boStatementPreAdjust("sales_ratio", y.statement))}</td>
                  <td className={NUM} data-testid={`bo104b-7p-${i + 1}`}>{won(y?.statement?.adjustmentPlus)}</td>
                  <td className={NUM} data-testid={`bo104b-7m-${i + 1}`}>{won(y?.statement?.adjustmentMinus)}</td>
                  <td className={NUM} data-testid={`bo104b-8-${i + 1}`}>{won(y?.totalOperatingProfit)}</td>
                  <td className={NUM} data-testid={`bo104b-9-${i + 1}`}>{won(y?.divisionSales)}</td>
                  <td className={NUM} data-testid={`bo104b-10-${i + 1}`}>{won(y?.totalSales)}</td>
                  <td className={NUM} data-testid={`bo104b-11-${i + 1}`}>{won(y?.profit)}</td>
                  <td className={NUM} data-testid={`bo104b-12-${i + 1}`}>{won(y?.corpIncome)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="text-xs font-semibold">나-1. 부문별 영업이익(실제이익을 계산할 수 있는 경우)</p>
      <table className="w-full border-collapse">
        <thead>
          <tr>
            {["구분", "⑬ 부문별영업이익", "⑭ 세무조정(+)", "⑭ 세무조정(−)", "⑮ 세무조정 후 수혜법인의 이익(⑬±⑭)", "⑯ 각 사업연도소득"].map((h) => (
              <th key={h} className={TH}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {idx.map((i) => {
            const y = sales ? undefined : year(i);
            return (
              <tr key={i} data-testid={`bo104b-na1-${i + 1}`}>
                <td className={C}>{yLabel(i)}</td>
                <td className={NUM} data-testid={`bo104b-13-${i + 1}`}>{won(y?.statement && boStatementPreAdjust("division", y.statement))}</td>
                <td className={NUM} data-testid={`bo104b-14p-${i + 1}`}>{won(y?.statement?.adjustmentPlus)}</td>
                <td className={NUM} data-testid={`bo104b-14m-${i + 1}`}>{won(y?.statement?.adjustmentMinus)}</td>
                <td className={NUM} data-testid={`bo104b-15-${i + 1}`}>{won(y?.profit)}</td>
                <td className={NUM} data-testid={`bo104b-16-${i + 1}`}>{won(y?.corpIncome)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <p className="text-xs font-semibold">다. 법인세 납부세액 상당액</p>
      <table className="w-full border-collapse">
        <thead>
          <tr>
            {["구분", "⑰ 산출세액", "⑱ 공제·감면세액", "⑲ 차감후세액(⑰−⑱)", "⑳ 법인세 납부세액 중 상당액 {⑲×(⑪÷⑫)} 또는 {⑲×(⑮÷⑯)}"].map((h) => (
              <th key={h} className={TH}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {idx.map((i) => {
            const y = year(i);
            return (
              <tr key={i}>
                <td className={C}>{yLabel(i)}</td>
                <td className={NUM} data-testid={`bo104b-17-${i + 1}`}>{won(y?.corpTaxComputed)}</td>
                <td className={NUM} data-testid={`bo104b-18-${i + 1}`}>{won(y?.corpTaxCredits)}</td>
                <td className={NUM} data-testid={`bo104b-19-${i + 1}`}>{won(y?.corpTaxNet)}</td>
                <td className={NUM} data-testid={`bo104b-20-${i + 1}`}>{won(y?.corpTaxEquivalent)}</td>
              </tr>
            );
          })}
          <tr>
            <td className={TH} colSpan={4}>㉑ 3년(추정) 정산 증여의제이익 [{"{"}(⑪ 또는 ⑮ × 수증자 및 과세가액 명세서A.다.㉒) − ⑳{"}"} ÷ ④ × 12] × 3</td>
            <td className={NUM} data-testid="bo104b-21">{s ? "" : won(detail.preDividendValue)}</td>
          </tr>
        </tbody>
      </table>

      <p className="text-xs font-semibold">라. 배당소득의 공제</p>
      <table className="w-full border-collapse">
        <thead>
          <tr>
            {["구분", "㉓ 배당소득", "㉔ 배당가능이익", "㉕ 수증자의 주식보유비율", "㉖ 공제대상금액 [㉓×{㉑/(㉔×㉕)}]"].map((h) => (
              <th key={h} className={TH}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className={C}>㉒ 수혜법인의 배당 시</td>
            <td className={NUM} data-testid="bo104b-23">{won(form.dividendIncome)}</td>
            <td className={NUM} data-testid="bo104b-24">{won(form.distributableProfit)}</td>
            <td className={NUM} data-testid="bo104b-25">{pct(form.doneeRatio)}</td>
            <td className={NUM} data-testid="bo104b-26">{won(s ? s.dividendDeduction : detail.dividendDeduction)}</td>
          </tr>
          <tr>
            <td className={TH} colSpan={4}>㉗ 차감 증여의제이익(㉑−㉖)</td>
            <td className={NUM} data-testid="bo104b-27">{s ? "" : won(detail.preDividendValue - detail.dividendDeduction)}</td>
          </tr>
        </tbody>
      </table>

      <p className="text-xs font-semibold">마. 실제정산 증여의제이익</p>
      <table className="w-full border-collapse">
        <thead>
          <tr>
            {["㉘ 개시사업연도부터 정산사업연도까지 수혜법인의 이익 합계액(⑪ 또는 ⑮의 합계)", "㉙ 수증자의 주식보유비율", "㉚ 같은 기간 법인세 납부세액 중 상당액(⑳의 합계)", "㉛ 정산증여의제이익 {(㉘×㉙)−㉚}"].map((h) => (
              <th key={h} className={TH}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className={NUM} data-testid="bo104b-28">{won(s?.profitTotal)}</td>
            <td className={NUM} data-testid="bo104b-29">{s ? pct(form.doneeRatio) : ""}</td>
            <td className={NUM} data-testid="bo104b-30">{won(s?.corpTaxEquivalentTotal)}</td>
            <td className={NUM} data-testid="bo104b-31">{won(s?.preDividendValue)}</td>
          </tr>
          <tr>
            <td className={TH} colSpan={3}>㉜ 실제 정산 증여의제이익(㉛−㉖)</td>
            <td className={NUM} data-testid="bo104b-32">{won(s?.settlementValue)}</td>
          </tr>
        </tbody>
      </table>
      <p className="text-right text-micro">210mm×297mm[백상지(80g/㎡) 또는 중질지(80g/㎡)]</p>
    </div>
    <FilingNotesFrame>
      {form.years.some((y) => !y.statement) && (
        <p className="text-micro" data-testid="bo104b-note-preadjust">
          ⑥⑦·⑬⑭(세무조정 전 금액·세무조정 가감)는 세무조정 후 금액만 입력받아 비워 두었습니다 — 사업기회 입력에서 「손익 명세로 계산」을 고르면 채웁니다.
        </p>
      )}
    </FilingNotesFrame>
    </>
  );
}
