"use client";

/**
 * 별지 제10호의3서식 부표 1 「수증자 등 및 과세가액 계산명세서(Ⅰ)」 재현 — 가(수혜법인) · 나(㉠ 최대주주등 · ㉡ 간접보유비율 · ㉢ 지배주주) · 다(수증자 요건 해당자) · 라(증여자 해당 여부).
 * 서식 원문: 상증칙 [별지 제10호의3서식 부표 1] 〈개정 2023. 3. 20.〉(KoreanLaw MCP `get_annexes` 2026-12-13 조회). 칸 번호·testid(`rc-form-s1-…`)는 원문 번호 그대로.
 * 값은 `RcBesshiModel.schedule1`(`gift-deemed-rc-besshi-schedule1.ts`)만 읽는다 — 화면이 판정·비율을 다시 계산하지 않는다.
 *
 * - 표시 전용 입력(최대주주등 포함 여부·관계 라벨·법인명·사업자등록번호·소재지·사업연도 개시일·㉖ 유형 — `RelatedCorpIdentity`, PR-4)이 없는 값은 **빈칸**이고, 모델의 `missingInputs`가
 *   어느 칸이 왜 비었는지 안내한다(입력이 있으면 채운 종류는 빠진다). 개시일을 종료일−12개월로 되메우지 않고 ㉢을 다른 값으로 대체하지 않는다(자동 fallback 금지).
 *   ㉠은 「최대주주등 포함」 응답이 있으면 «포함» 행만 그리고, 전원이 응답했을 때만 ⑨ 계를 적는다(일부 응답이면 부분 합계는 거짓이라 적지 않고 안내).
 * - 표기(책자 사례 1·2 부표1): ⑨ 지분율·㉚ 거래비율은 소수 둘째 자리(30.00% · 66.67%), ㉡ ⑯·다 ⑳㉑㉒는 정수면 정수·아니면 둘째 자리(8% · 37% · 1.35%),
 *   ㉓ 「여」「부」, ⑩ 「○」, ㉘ 제외매출액 「0」. 정확 분수는 `title`.
 * - 원문 고정 행 수(`RC_FORM_CAPACITY.schedule1`)까지 빈 행으로 채우고, 넘으면 자르지 않고 이어 그린다(안내).
 */

import type { RcSchedule1Model, RcMissingInput } from "@/lib/calc/gift-deemed-rc-besshi-schedule1";
import { RC_FORM_CAPACITY } from "@/lib/calc/gift-deemed-rc-besshi-schedule23";
import { boCorpKindText } from "@/lib/calc/gift-deemed-bo-identity";
import { rcCorpKindText, rcDateText, rcFracTitle, rcPctText, rcPctTrimText } from "@/lib/calc/gift-deemed-rc-form";
import { rcSpecialRelationText } from "@/lib/tax-engine/gift-deemed/related-corp-identity";
import { FilingNotesFrame } from "@/components/calc/results/shared/FilingAnnotationList";

const CELL = "border border-black p-1 align-middle text-caption";
const TH = `${CELL} text-center font-medium`;
const NUM = `${CELL} text-right font-mono tabular-nums whitespace-nowrap`;
const C = `${CELL} text-center`;
const BOX = "border-2 border-black bg-white dark:bg-white p-3 text-black print:bg-white print:text-black print:break-before-page space-y-2";
const BLANK = " ";
const CAP = RC_FORM_CAPACITY.schedule1;

const won = (n: number | undefined) => (n === undefined ? "" : n.toLocaleString("ko-KR"));
/** 데이터 행 수 — 서식 고정 행 수까지 빈 행을 더하고, 넘으면 모두 이어 그린다 */
const rowsFor = (n: number, cap: number) => Math.max(n, cap);

/** 입력하지 않아 비운 칸 안내 — 칸 번호와 사유(PR-4에서 입력 칸이 생기면 사라진다) */
export const MISSING_TEXT: Record<RcMissingInput, string> = {
  max_holder_flag: "㉠ 최대주주등 포함 여부(그래서 ㉠ 계 ⑨)",
  relation_label: "⑧·⑲ 관계",
  corp_identity: "①·③ 수혜법인 법인명·소재지와 ㉔ 대표증여자 법인명 중 입력에 없는 것",
  business_number: "⑦·⑭·⑱·㉕ 주민등록번호·사업자등록번호",
  fiscal_year_start: "④ 사업연도 개시일",
  donor_type: "㉖ 유형(영 제2조의2제1항 3~8호)",
};

/** 대표증여자 매출처별 값 — 한 곳이면 값만, 동액이라 여럿이면 「이름 값」으로 잇는다(어느 법인의 값인지 섞이지 않게). 값이 없으면 "" */
export function partnerCells(items: { name: string; value: string | undefined }[]): string {
  const rows = items.filter((x) => x.value);
  if (rows.length === 0) return "";
  return items.length === 1 ? (rows[0].value ?? "") : rows.map((x) => `${x.name} ${x.value}`).join(" / ");
}

export function RcBesshiSchedule1({ model }: { model: RcSchedule1Model }) {
  const t = (k: string) => `rc-form-s1-${k}`;
  const { holders, indirect, controller, donees, donor, maxHolders } = model;
  // ㉠에 실제로 적히는 행 — 「최대주주등 포함」 응답이 있으면 «포함» 행, 없으면 후보 전체(PR-3 표시)
  const shown = maxHolders ? maxHolders.rows : holders;
  const holderRows = rowsFor(shown.length, CAP.maxHolderRows);
  const indRows = rowsFor(indirect.rows.length, CAP.indirectRows);
  const doneeRows = rowsFor(donees.length, CAP.doneeRows);
  const topCorps = holders.filter((h) => h.isMax && h.isCorporate).length;
  const showFirstLabel = donees[0]?.isController === true;
  const endText = rcDateText(model.fiscalYearEnd);
  // ④ 사업연도 — 개시일이 입력돼 있을 때만 「개시일 ~ 종료일」. 비우면 「~ 종료일」만(종료일에서 되메우지 않는다)
  const startText = rcDateText(model.fiscalYearStart);
  const periodText = endText ? (startText ? `${startText} ~ ${endText}` : `~ ${endText}`) : startText ? `${startText} ~` : BLANK;
  const bene = model.beneficiary;
  const donorBizNo = donor.partners ? partnerCells(donor.partners.map((p) => ({ name: p.name, value: p.bizNo }))) : "";
  const donorRelation = donor.partners ? partnerCells(donor.partners.map((p) => ({ name: p.name, value: p.specialRelation ? rcSpecialRelationText(p.specialRelation) : undefined }))) : "";
  return (
    <>
    <div className={BOX} data-testid="rc-form-s1">
      <div className="space-y-1">
        <div className="flex justify-between text-micro">
          <span>■ 상속세 및 증여세법 시행규칙 [별지 제10호의3서식 부표 1] 〈개정 2023. 3. 20.〉</span>
          <span>(앞쪽)</span>
        </div>
        <h3 className="text-center text-base font-bold">수증자 등 및 과세가액 계산명세서(Ⅰ)</h3>
      </div>

      <p className="text-xs font-semibold">Ⅰ. 수증자 및 증여자 — 가. 수혜법인</p>
      <table className="w-full border-collapse">
        <thead>
          <tr>
            {["① 법인명", "② 사업자등록번호", "③ 소재지", "④ 사업연도", "⑤ 법인구분"].map((h) => (
              <th key={h} className={TH}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className={C} data-testid={t("①")}>{bene?.name ?? BLANK}</td>
            <td className={C} data-testid={t("②")}>{bene?.bizNo ?? BLANK}</td>
            <td className={C} data-testid={t("③")}>{bene?.address ?? BLANK}</td>
            <td className={C} data-testid={t("④")}>{periodText}</td>
            <td className={C} data-testid={t("⑤")}>{model.corpKind ? boCorpKindText(model.corpKind) : rcCorpKindText(model.enterpriseSize)}</td>
          </tr>
        </tbody>
      </table>

      <p className="text-xs font-semibold">나. 수혜법인의 지배주주 — ㉠ 최대주주등</p>
      <table className="w-full border-collapse">
        <thead>
          <tr>
            {["⑥ 주주명", "⑦ 주민등록번호(사업자등록번호)", "⑧ 관계", "⑨ 지분율", "⑩ 최대주주", "비고"].map((h) => (
              <th key={h} className={TH}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: holderRows }, (_, i) => {
            const h = shown[i];
            const c = (k: string) => t(`row${i}-${k}`);
            return (
              <tr key={i} data-s1-holder-row>
                <td className={C} data-testid={c("⑥")}>{h?.name ?? BLANK}</td>
                <td className={C} data-testid={c("⑦")}>{h?.idNo ?? BLANK}</td>
                <td className={C} data-testid={c("⑧")}>{h?.relationLabel ?? BLANK}</td>
                <td className={NUM} data-testid={c("⑨")} title={rcFracTitle(h?.ratio)}>{rcPctText(h?.ratio)}</td>
                <td className={C} data-testid={c("⑩")}>{h?.isMax ? "○" : BLANK}</td>
                <td className={CELL} />
              </tr>
            );
          })}
          <tr>
            <td className={C} colSpan={3}>계</td>
            <td className={NUM} data-testid={t("sum-⑨")} title={rcFracTitle(maxHolders?.total)}>{maxHolders?.total ? rcPctText(maxHolders.total) : BLANK}</td>
            <td className={CELL} colSpan={2} />
          </tr>
        </tbody>
      </table>

      <p className="text-xs font-semibold">㉡ 간접보유비율(⑩이 법인인 경우)</p>
      <table className="w-full border-collapse">
        <thead>
          <tr>
            {["⑪ 간접출자법인", "⑫ 수혜법인 등 지분율", "⑬ 주주명", "⑭ 주민등록번호", "⑮ 지분율", "⑯ 간접보유비율(⑫×⑮)"].map((h) => (
              <th key={h} className={TH}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: indRows }, (_, i) => {
            const r = indirect.rows[i];
            const c = (k: string) => t(`ind${i}-${k}`);
            return (
              <tr key={i} data-s1-ind-row>
                {i === 0 ? (
                  <>
                    <td className={C} data-testid={t("⑪")}>
                      {indirect.corpName ?? BLANK}
                      {indirect.corpBizNo && (
                        <span className="block" data-testid={t("⑪-bizno")}>
                          사업자등록번호 {indirect.corpBizNo}
                        </span>
                      )}
                    </td>
                    <td className={NUM} data-testid={t("⑫")} title={rcFracTitle(indirect.corpStake)}>{rcPctText(indirect.corpStake)}</td>
                  </>
                ) : (
                  <>
                    <td className={CELL} />
                    <td className={CELL} />
                  </>
                )}
                <td className={C} data-testid={c("⑬")}>{r?.personName ?? BLANK}</td>
                <td className={C} data-testid={c("⑭")}>{r?.idNo ?? BLANK}</td>
                <td className={NUM} data-testid={c("⑮")} title={rcFracTitle(r?.stake)}>{rcPctText(r?.stake)}</td>
                <td className={NUM} data-testid={c("⑯")} title={rcFracTitle(r?.indirect)}>{rcPctTrimText(r?.indirect)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <table className="w-full border-collapse">
        <tbody>
          <tr>
            <th className={TH}>㉢ 지배주주</th>
            <td className={CELL}>⑩ 최대주주등 중 직접·간접보유비율이 가장 큰 개인</td>
            <td className={`${C} font-semibold`} data-testid={t("㉢")}>{controller.name ?? (controller.tied ? "판정 불가" : BLANK)}</td>
          </tr>
        </tbody>
      </table>

      <p className="text-xs font-semibold">다. 지배주주와 그 친족으로서 수증자 요건 해당자</p>
      <table className="w-full border-collapse">
        <thead>
          <tr>
            <th className={TH} rowSpan={2}>⑰ 주주명</th>
            <th className={TH} rowSpan={2}>⑱ 주민등록번호</th>
            <th className={TH} rowSpan={2}>⑲ 관계</th>
            <th className={TH} colSpan={2}>직·간접 지분율</th>
            <th className={TH} rowSpan={2}>㉒ 지분율 합계</th>
            <th className={TH} rowSpan={2}>㉓ 수증자 해당 여부(㉒&gt;3%(10%))</th>
          </tr>
          <tr>
            <th className={TH}>⑳ 직접지분율</th>
            <th className={TH}>㉑ 간접지분율</th>
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: doneeRows }, (_, i) => {
            const d = donees[i];
            const c = (k: string) => t(`donee${i}-${k}`);
            return (
              <tr key={i} data-s1-donee-row>
                <td className={C} data-testid={c("⑰")}>{d?.name ?? BLANK}</td>
                <td className={C} data-testid={c("⑱")}>{d?.idNo ?? BLANK}</td>
                <td className={C} data-testid={c("⑲")}>{i === 0 && showFirstLabel ? "지배주주" : (d?.relationLabel ?? BLANK)}</td>
                <td className={NUM} data-testid={c("⑳")} title={rcFracTitle(d?.direct)}>{rcPctTrimText(d?.direct)}</td>
                <td className={NUM} data-testid={c("㉑")} title={rcFracTitle(d?.indirect)}>{rcPctTrimText(d?.indirect)}</td>
                <td className={NUM} data-testid={c("㉒")} title={rcFracTitle(d?.total)}>{rcPctTrimText(d?.total)}</td>
                <td className={C} data-testid={c("㉓")}>{d ? (d.isDonee ? "여" : "부") : BLANK}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <p className="text-xs font-semibold">라. 지배주주 등과 특수관계법인 및 증여자 해당 여부</p>
      <div className="overflow-x-auto print:overflow-visible">
        <table className="w-full min-w-[720px] print:min-w-0 border-collapse">
          <thead>
            <tr>
              <th className={TH}>㉔ 법인명</th>
              <th className={TH}>㉕ 사업자등록번호</th>
              <th className={TH}>㉖ 유형</th>
              <th className={TH}>㉗ 수혜법인의 매출액(라-1의 ④ 소계)</th>
              <th className={TH}>㉘ 제외매출액(라-1의 ⑤ 소계)</th>
              <th className={TH}>㉙ 과세제외매출액(라-1의 ⑥ 소계)</th>
              <th className={TH}>㉚ 특수관계법인거래비율(라-1의 ⑬)</th>
              <th className={TH}>㉛ 과세요건 해당 여부(㉚&gt;30%(50%·40%·20%))</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className={C} data-testid={t("㉔")}>{donor.labels.join(" / ") || BLANK}</td>
              <td className={C} data-testid={t("㉕")}>{donorBizNo || BLANK}</td>
              <td className={C} data-testid={t("㉖")}>{donorRelation || BLANK}</td>
              <td className={NUM} data-testid={t("㉗")}>{won(donor.relatedSales)}</td>
              <td className={NUM} data-testid={t("㉘")}>{won(donor.excludedSales)}</td>
              <td className={NUM} data-testid={t("㉙")}>{won(donor.taxableExcludedSales)}</td>
              <td className={NUM} data-testid={t("㉚")} title={rcFracTitle(donor.tradeRatio)}>{rcPctText(donor.tradeRatio)}</td>
              <td className={C} data-testid={t("㉛")}>{donor.requirementMet ? "여" : "부"}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <p className="text-right text-micro">210mm×297mm[백상지 80g/㎡(재활용품)]</p>
    </div>
    <FilingNotesFrame>
      {maxHolders?.status === "partial" && (
        <p className="text-micro" data-testid={t("maxholder-note")}>
          ㉠ 최대주주등: 일부 주주만 응답해 계를 적지 않았습니다 — 「포함」으로 답한 {maxHolders.rows.length}명만 표에 적었고, 아직 답하지 않은 주주 {maxHolders.undecided}명이 최대주주등에 해당하는지에 따라 ⑨ 계가 달라져 부분 합계는 적지 않았습니다.
        </p>
      )}
      {shown.length > CAP.maxHolderRows && (
        <p className="text-micro" data-testid={t("overflow-holders")}>
          주주가 서식에 인쇄된 {CAP.maxHolderRows}행을 넘어 모두 이어 그렸습니다 — 인쇄 후 별지에 이어 적는 모양입니다.
        </p>
      )}
      {!indirect.applicable && (
        <p className="text-micro" data-testid={t("ind-note")}>
          ⑩ 최대주주가 법인이 아니어서 ㉡은 비워 둡니다(작성방법 4).
        </p>
      )}
      {indirect.applicable && indirect.needsSchedule2 && (
        <p className="text-micro" data-testid={t("ind-note")}>
          법인주주가 둘 이상이거나 그 법인주주의 주주 중 법인이 있어 부표 2를 작성합니다 — ⑮는 비우고 ⑯은 부표 2의 간접보유비율 합계를 적었습니다(작성방법 4).
        </p>
      )}
      {topCorps > 1 && (
        <p className="text-micro" data-testid={t("ind-tie-note")}>
          ⑩ 최대주주(법인)가 동률로 둘 이상이라 ⑪에는 첫째 법인만 적었습니다.
        </p>
      )}
      {controller.tied && (
        <p className="text-micro" data-testid={t("controller-tie-note")}>{controller.text}</p>
      )}
      {controller.provisoNote && (
        <p className="text-micro" data-testid={t("proviso-note")}>{controller.provisoNote}</p>
      )}
      <p className="text-micro" data-testid={t("donee-note")}>
        ㉓은 ㉒ 지분율 합계가 {model.thresholdPct}%(이 수혜법인의 한계보유비율)를 초과하는 주주에 「여」입니다. ㉑은 부표 3 ㉕의 간접보유비율 합계이고, ㉡ ⑯(지배주주 판정용)과 모드가 달라 값이 다를 수 있습니다.
      </p>
      {donor.tied && (
        <p className="text-micro" data-testid={t("donor-tie-note")}>
          ㉔ 대표증여자: ⑨ 조정후 매출액이 같은 법인이 둘 이상입니다 — 서식에 정한 규칙이 없어 모두 보였으니 신고인이 선택하세요.
        </p>
      )}
      {model.missingInputs.length > 0 && (
        <p className="text-micro text-muted-foreground" data-testid={t("missing-note")}>
          입력하지 않아 비워 둔 칸: {model.missingInputs.map((k) => MISSING_TEXT[k]).join(" · ")}.
          {maxHolders ? "" : " ㉠에는 수혜법인의 직접 주주 전원을 적었으니 최대주주등이 아닌 주주는 지우고 ⑨ 계를 적으세요."}
        </p>
      )}
    </FilingNotesFrame>
    </>
  );
}
