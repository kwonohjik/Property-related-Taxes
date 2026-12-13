"use client";

/**
 * 별지 제10호의3서식 부표4(매출처별 명세)·부표5(수증자 등 및 과세가액 계산명세서 Ⅱ) PDF 쪽 — 출자관계 시트마다 부표4 한 장 + 부표5 한 장(Q-4).
 * 화면 `RelatedCorpBesshiSchedule4/5`와 같은 `RcSheet` 모델·같은 표기 헬퍼만 읽는다. 부표4의 서식 빈 행(30행 고정)은 그리지 않는다 — 매출처 행이 많으면 쪽을 이어 넘어간다.
 */

import React from "react";
import { Page, Text } from "@react-pdf/renderer";
import { s } from "./besshi-pdf-styles";
import { PdfGrid, PdfRow, won } from "./GiftBoPdfPrimitives";
import { RcNotes, RcPageHead } from "./GiftRelatedCorpBesshiPdfParts";
import { rcPctText, rcPctTrimText, rcSheetTitle } from "@/lib/calc/gift-deemed-rc-form";
import type { RcSchedule5Row, RcSheet } from "@/lib/calc/gift-deemed-rc-besshi";
import { RC_S4_FORM_ROWS } from "@/components/calc/results/RelatedCorpBesshiSchedule4";
import { rcSpecialRelationText } from "@/lib/tax-engine/gift-deemed/related-corp-identity";

const wonOrBlank = (n: number | undefined): string => (n ? won(n) : "");

// ── 부표4 ───────────────────────────────────────────────────────────────────

function Schedule4Page({ sheet, index, total, note }: { sheet: RcSheet; index: number; total: number; note?: string }) {
  const s4 = sheet.schedule4;
  if (!s4) return null;
  const rep = s4.representative;
  const repBizNo = (() => {
    const rows = rep.names.map((name, i) => ({ name, no: rep.bizNos?.[i] ?? "" })).filter((x) => x.no);
    return rows.length === 0 ? "" : rep.names.length === 1 ? rows[0].no : rows.map((x) => `${x.name} ${x.no}`).join(" / ");
  })();
  const title = rcSheetTitle(sheet, index + 1, total);
  return (
    <Page size="A4" style={s.page}>
      <RcPageHead form={`[별지 제10호의3서식 부표 4] ${"<개정 2023. 3. 20.>"}`} title="라-1. 지배주주 등과 특수관계법인(증여자 등)" sub={title || undefined} />
      <Text style={s.sectionTitle}>1. 수혜법인과 특수관계법인과의 매출액 및 조정후 매출액</Text>
      <PdfGrid
        head={["① 법인명", "② 사업자\n등록번호", "③ 특수관계\n유형", "④ 매출액", "⑤ (부칙)\n제외매출액", "⑥ 과세제외\n매출액", "⑦ 추가 과세\n제외매출액", "⑧ 사유", "⑨ 조정후 매출액\n(④-⑤-⑥-⑦)"]}
        flex={[1.1, 1, 0.8, 1.2, 1, 1.1, 1.1, 0.7, 1.3]}
        align={["left", "left", "center", "right", "right", "right", "right", "center", "right"]}
        rows={[
          ...s4.rows.map((r) => [
            r.partnerName,
            r.bizNo ?? "",
            rcSpecialRelationText(r.specialRelation),
            won(r.sales),
            "",
            wonOrBlank(r.excluded10),
            wonOrBlank(r.additional14),
            r.reason?.text ?? "",
            won(r.adjusted),
          ]),
          ["⑩ 소계", "", "", won(s4.subtotal.sales), "", wonOrBlank(s4.subtotal.excluded10), wonOrBlank(s4.subtotal.additional14), "", won(s4.subtotal.adjusted)],
        ]}
      />
      <RcNotes items={s4.rows.length > RC_S4_FORM_ROWS ? [`매출처가 서식에 인쇄된 ${RC_S4_FORM_ROWS}행을 넘어 모두 이어 그렸습니다 — 인쇄 후 별지에 이어 적는 모양입니다.`] : []} />

      <Text style={s.sectionTitle}>2. 수혜법인과 특수관계법인과의 거래비율 등</Text>
      <PdfRow no="⑪" label="대표 증여자 법인명(특수관계법인)" value={rep.names.join(" / ")} />
      <PdfRow no="⑫" label="수혜법인의 총매출액" value={won(s4.totalSales)} />
      <PdfRow no="⑬" label="특수관계법인거래비율(과세요건)" value={rcPctText(s4.tradeRatioRequirement)} />
      <PdfRow no="⑭" label="대표증여자 사업자등록번호" value={repBizNo} />
      <PdfRow no="⑮" label="과세매출비율" value={rcPctTrimText(s4.taxableSalesRatio)} />
      <PdfRow no="⑯" label="특수관계법인거래비율(증여의제이익)" value={rcPctText(s4.tradeRatioGain)} />
      <RcNotes
        items={[
          ...(rep.tied ? ["⑪ 대표증여자: ⑨ 조정후 매출액이 같은 법인이 둘 이상입니다 — 서식에 정한 규칙이 없어 모두 보였으니 신고인이 선택하세요."] : []),
          ...(note ? [note] : []),
        ]}
      />
    </Page>
  );
}

// ── 부표5 ───────────────────────────────────────────────────────────────────

function Schedule5Page({ sheet, index, total, headNote, tailNote }: { sheet: RcSheet; index: number; total: number; headNote?: string; tailNote?: string }) {
  const sh = sheet.schedule5;
  const row: RcSchedule5Row = sh.head;
  const d = sh.direct;
  const d1 = d?.dividend1;
  const dRows = Math.max(1, sh.indirects.length);
  const div2 = sh.indirects.filter((x) => x.dividend2);
  const st = sh.statement;
  const title = rcSheetTitle(sheet, index + 1, total);
  const mismatch: string[] = [];
  if (st?.incomeMismatch) {
    mismatch.push(
      `입력한 ① 영업손익 ± ② 세무조정은 ${won(st.incomeMismatch.expected)}원이어서 계산에 쓴 ③ 세무조정 후 영업손익 ${won(st.incomeMismatch.engine)}원과 맞지 않습니다 — ③은 계산에 쓴 값 그대로 적었고 입력은 막지 않았으니 확인하세요.`,
    );
  }
  if (st?.taxMismatch) {
    mismatch.push(
      `입력한 ④ 산출세액 − ⑤ 공제·감면세액은 ${won(st.taxMismatch.expected)}원이어서 계산에 쓴 ⑥ 차감후세액 ${won(st.taxMismatch.engine)}원과 맞지 않습니다 — ⑥은 계산에 쓴 값 그대로 적었고 입력은 막지 않았으니 확인하세요.`,
    );
  }
  return (
    <Page size="A4" style={s.page}>
      <RcPageHead form={`[별지 제10호의3서식 부표 5] ${"<개정 2023. 3. 20.>"}`} title="수증자 등 및 과세가액 계산명세서(Ⅱ)" sub={title || undefined} />
      <RcNotes items={headNote ? [headNote] : []} />

      <Text style={s.sectionTitle}>Ⅱ. 증여세 과세가액 — 가. 세후 영업이익</Text>
      <PdfRow no="①" label="영업손익" value={won(st?.operatingIncome)} />
      <PdfRow no="②" label="세무조정 +)" value={won(st?.adjustPlus)} />
      <PdfRow no="" label="세무조정 −)" value={won(st?.adjustMinus)} />
      <PdfRow no="③" label="세무조정 후 영업손익(①±②)" value={won(row.operatingIncomeAdjusted)} />
      <PdfRow no="④" label="법인세상당액 산출세액" value={won(st?.taxComputed)} />
      <PdfRow no="⑤" label="법인세상당액 공제·감면세액" value={won(st?.taxCredits)} />
      <PdfRow no="⑥" label="법인세상당액 차감후세액(④-⑤)" value={won(row.corporateTaxNet)} />
      <PdfRow no="⑦" label="각 사업연도소득" value={won(row.taxableIncome)} />
      <PdfRow no="⑧" label="과세매출비율(라-1.의 ⑮)" value={rcPctText(row.taxableSalesRatio)} />
      <PdfRow no="⑨" label="세후 영업이익 [③-{⑥×(③/⑦)}]×⑧" value={won(row.profit)} />
      <RcNotes items={mismatch} />

      <Text style={s.sectionTitle}>나. 정상거래비율을 초과하는 특수관계법인거래비율</Text>
      <PdfRow no="⑩" label="수혜법인 매출액(라-1.의 ⑫)" value={won(row.totalSales)} />
      <PdfRow no="⑪" label="특수관계법인 매출액(라-1 ④의 ⑩소계)" value={won(row.relatedSales)} />
      <PdfRow no="⑫" label="제외매출액(라-1의 ⑤의 ⑩소계)" value={won(row.excludedSales)} />
      <PdfRow no="⑬" label="과세제외매출액(라-1.의 ⑥+⑦의 각 ⑩소계)" value={won(row.taxableExcludedSales)} />
      <PdfRow no="⑭" label="특수관계법인거래비율((⑪-⑫-⑬)/(⑩-⑬))" value={rcPctText(row.tradeRatio)} />
      <PdfRow no="⑮" label="초과비율(⑭-5% 또는 ⑭-50% 또는 ⑭-20%)" value={rcPctText(row.tradeOver)} />

      <Text style={s.sectionTitle}>다. 한계보유비율을 초과하는 주식보유비율</Text>
      <PdfGrid
        head={["⑯ 주주명(수증자)", "⑰ 직접보유비율", "⑱ 간접보유비율", "⑳ 직접보유비율\n(초과분)", "㉑ 간접보유비율\n(초과분)"]}
        flex={[1.3, 1, 1, 1.1, 1.1]}
        align={["left", "right", "right", "right", "right"]}
        rows={Array.from({ length: dRows }, (_, j) => {
          const ind = sh.indirects[j];
          return [j === 0 ? row.shareholderName : "", j === 0 ? rcPctText(d?.directRaw) : "", rcPctText(ind?.indirectRaw), j === 0 ? rcPctText(d?.overDirect) : "", rcPctText(ind?.overIndirect)];
        })}
      />

      <Text style={s.sectionTitle}>라. 증여세 과세가액 계산</Text>
      <PdfRow no="㉒" label="직접보유분 증여의제이익(⑨×⑮×⑳)" value={won(d?.gainDirect)} />
      <PdfRow no="㉓" label="간접보유분 증여의제이익(⑨×⑮×㉑)" value={won(sh.gainIndirect)} />

      <Text style={s.sectionTitle}>마. 배당소득의 공제</Text>
      <PdfRow no="㉕" label="수혜법인의 배당 시 배당소득" value={won(d1?.income)} />
      <PdfRow no="㉖" label="배당가능이익" value={won(d1?.distributable)} />
      <PdfRow no="㉗" label="직접보유비율(⑰)" value={rcPctText(d1?.directRatio)} />
      <PdfRow no="㉘" label="공제대상금액 ㉕×[㉒/(㉖×㉗)]" value={won(d1?.deduction)} />
      <PdfGrid
        head={["㉙ 간접출자법인의\n배당 시 ㉚ 배당소득", "㉛ 배당가능이익", "㉜ 수혜법인의\n배당가능이익(㉖)", "㉝ 수혜법인에 대한\n주식보유비율", "㉞ 간접출자법인에 대한\n직접보유비율", "㉟ 공제대상금액"]}
        flex={[1.2, 1, 1.1, 1, 1, 1.1]}
        rows={(div2.length > 0 ? div2 : [undefined]).map((x) => {
          const d2 = x?.dividend2;
          return [won(d2?.income), won(d2?.corpDistributable), won(d2?.beneficiaryDistributable), rcPctText(d2?.holding), rcPctText(d2?.ownerRatio), won(d2?.deduction)];
        })}
      />

      <Text style={s.sectionTitle}>㊱ 증여세 과세가액</Text>
      <PdfRow no="㊲" label="직접보유분(㉒-㉘)" value={won(d?.netDirect)} />
      <PdfRow no="㊳" label="간접보유분(㉓-㉟)" value={won(sh.netIndirect)} />
      <PdfRow no="㊴" label="증여세 과세가액 합계(㊲+㊳)" value={won(sh.subtotal)} />
      <RcNotes items={tailNote ? [tailNote] : []} />
    </Page>
  );
}

/** 부표4[n] → 부표5[n] — 화면 `Form`과 같은 순서(부표4 전부 뒤에 부표5 전부). 안내 문구는 화면처럼 각 묶음의 끝에 한 번 싣는다 */
export function RcBesshiSheetsPdfPages({ sheets, s4Note, s5Note }: { sheets: RcSheet[]; s4Note: string; s5Note: string }) {
  const s4Sheets = sheets.map((sheet, i) => ({ sheet, i })).filter(({ sheet }) => sheet.schedule4);
  return (
    <>
      {s4Sheets.map(({ sheet, i }, k) => (
        <Schedule4Page key={`s4-${sheet.relationIndexes[0]}`} sheet={sheet} index={i} total={sheets.length} note={k === s4Sheets.length - 1 ? s4Note : undefined} />
      ))}
      {sheets.map((sheet, i) => (
        <Schedule5Page
          key={`s5-${sheet.relationIndexes[0]}`}
          sheet={sheet}
          index={i}
          total={sheets.length}
          // 부표4가 하나도 없으면(옛 결과) 그 사실을 부표5 첫 쪽 머리에서 알린다
          headNote={i === 0 && s4Sheets.length === 0 ? s4Note : undefined}
          tailNote={i === sheets.length - 1 ? s5Note : undefined}
        />
      ))}
    </>
  );
}
