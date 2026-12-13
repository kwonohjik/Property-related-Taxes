"use client";

/**
 * 별지 제10호의3서식(§45의3 일감몰아주기 증여세 신고용) 본표·부표1~5 react-pdf 페이지 — 증여세 결과 PDF의 `filing-form-10-3`.
 * 계획: docs/02-design/features/gift-related-corp-45-3-besshi10-3.plan.md PR-5.
 *
 * 단일 출처: 화면(`RelatedCorpBesshiSection`)과 같은 모델(`deriveRcBesshi`)·같은 세액 입력(`rcGiftSectionProps`)·같은 표기 헬퍼(`rcPctText` 등)를 소비한다 —
 * PDF가 다시 계산하지 않는다(dual-truth 0). 모양은 §45의4 PDF(`GiftBusinessOpportunityBesshiPdf`)처럼 «칸 번호 | 구분 | 값» 행과 열 표다(서식의 병합 칸을 그대로 그리지 않는다).
 * 쪽 순서: 본표 → 부표1 → 부표2(작성 대상일 때) → 부표3 → 부표4[n] → 부표5[n]. 이 파일은 본표·부표1과 조립을, 부표2·3은 `-Tiers`, 부표4·5는 `-Sheets`가 맡는다.
 * 인적사항이 입력되지 않은 칸은 빈칸 + 화면과 같은 안내다(출력 후 수기).
 */

import React from "react";
import { Document, Page, Text } from "@react-pdf/renderer";
import { registerFonts } from "./fonts";
import { s } from "./besshi-pdf-styles";
import { PdfGrid, PdfRow, won } from "./GiftBoPdfPrimitives";
import { RcBesshiTiersPdfPages } from "./GiftRelatedCorpBesshiPdfTiers";
import { RcBesshiSheetsPdfPages } from "./GiftRelatedCorpBesshiPdfSheets";
import { RcNotes, RcPageHead } from "./GiftRelatedCorpBesshiPdfParts";
import { deriveRcBesshi, type RcBesshiModel, type RcBesshiResultLike, type RcMainLine } from "@/lib/calc/gift-deemed-rc-besshi";
import type { BoBesshiTaxCells } from "@/lib/calc/gift-deemed-bo-besshi";
import { boCorpKindText } from "@/lib/calc/gift-deemed-bo-identity";
import { pickRcRecipient, rcCorpKindText, rcDateText, rcFormSlim, rcGiftSectionProps, rcMainOwnershipText, rcPctText, rcPctTrimText } from "@/lib/calc/gift-deemed-rc-form";
import { RC_FORM_CAPACITY } from "@/lib/calc/gift-deemed-rc-besshi-schedule23";
import { providerValue } from "@/components/calc/results/RelatedCorpBesshiMainForm";
import { MISSING_TEXT, partnerCells } from "@/components/calc/results/RelatedCorpBesshiSchedule1";
import { rcSpecialRelationText } from "@/lib/tax-engine/gift-deemed/related-corp-identity";
import type { RelatedCorpIdentity } from "@/lib/tax-engine/gift-deemed/related-corp-identity";
import type { DeemedGiftResult } from "@/lib/tax-engine/gift-deemed/types";
import type { EstateItem, GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { RcSchedule1Model } from "@/lib/calc/gift-deemed-rc-besshi-schedule1";

registerFonts();

const wonOrBlank = (n: number | undefined): string => (n ? won(n) : "");
const CAP = RC_FORM_CAPACITY.schedule1;

/** 본표 ⑱~㉒ 직접·간접 한 줄 — 줄이 없으면 칸만 비운다 */
function lineRow(kind: string, line: RcMainLine | undefined): string[] {
  return [
    kind,
    won(line?.profit),
    rcPctText(line?.tradeOver),
    rcMainOwnershipText(line?.ownershipOver),
    line && line.dividendDeduction > 0 ? won(line.dividendDeduction) : "",
    won(line?.value),
  ];
}

/** 인적사항 한 줄(역할별) — 칸 번호·이름을 머리에, 값을 한 행에 둔다. 값이 없으면 빈칸(출력 후 수기) */
function IdGrid({ role, cells }: { role: string; cells: [string, string | undefined][] }) {
  return (
    <>
      <Text style={{ fontSize: 8, fontWeight: 700, marginTop: 4 }}>{role}</Text>
      <PdfGrid head={cells.map(([h]) => h)} rows={[cells.map(([, v]) => v ?? "")]} align={cells.map(() => "left" as const)} />
    </>
  );
}

/** 본표 각주 — 화면 `RcBesshiMainForm`의 목록과 같은 조건·같은 문구 */
function mainNotes(model: RcBesshiModel, notes: string[]): string[] {
  const idn = model.identity;
  const out: string[] = [
    idn
      ? "③~⑤·⑦⑧·⑨⑩·⑫~⑯ 인적사항은 입력한 칸만 적었습니다 — 입력하지 않은 칸은 빈칸이니 출력 후 기재하세요. ② 성명은 선택한 수증자입니다."
      : "③~⑤·⑦⑧·⑩·⑫~⑯ 인적사항은 입력하지 않아 비워 두었습니다 — 출력 후 기재하세요. ② 성명은 선택한 수증자입니다.",
  ];
  if (idn?.donee.ambiguous) {
    out.push("③④⑤ 수증자 인적사항: 같은 이름의 수증자가 둘 이상이라 어느 주주 항목인지 정할 수 없어 비워 두었습니다 — 주주 이름을 서로 다르게 하세요.");
  }
  if (model.donor) {
    out.push("⑥ 증여자는 부표 4 ⑪ 대표증여자(⑨ 조정후 매출액이 가장 많은 법인)에 「외 ○」(⑨ 조정후 매출액이 있는 다른 특수관계법인 수 — 부표 4 작성방법 6)를 붙여 적었습니다.");
  }
  if (model.donor?.tied) {
    out.push("⑥ 증여자: ⑨ 조정후 매출액이 같은 법인이 둘 이상이라 모두 보였습니다 — 서식에 정한 규칙이 없으니 신고인이 선택하세요.");
  }
  if (model.donor?.sheetsDisagree) {
    out.push("출자관계 시트마다 대표증여자가 달라 ⑥은 첫 시트(부표 4 [1]) 기준입니다.");
  }
  if (model.enterpriseSize === "large" && !idn) {
    out.push("⑪ 법인구분: 일반 규모 법인은 「상호」(상호출자제한기업집단)와 「일반」을 구분하는 입력이 없어 고르지 않았습니다 — 직접 표시하세요.");
  }
  if (model.enterpriseSize === "large" && idn && idn.corpKind === "") {
    out.push("⑪ 법인구분: 일반 규모 법인의 「상호」(상호출자제한기업집단)·「일반」 구분을 입력하지 않아 고르지 않았습니다 — 서식 기재 사항 입력에서 고르거나 직접 표시하세요.");
  }
  if (!model.fiscalYearEnd) out.push("⑰ 증여일은 수혜법인의 사업연도 종료일입니다 — 입력하지 않아 비워 두었습니다.");
  return [...out, ...notes];
}

/** 별지 제10호의3서식 본표 */
function MainPage({ model, recipientName, tax, notes }: { model: RcBesshiModel; recipientName: string; tax?: BoBesshiTaxCells; notes: string[] }) {
  const main = model.main;
  if (!main) return null;
  const idn = model.identity;
  return (
    <Page size="A4" style={[s.page, { paddingVertical: 18 }]}>
      <RcPageHead
        form={`[별지 제10호의3서식] ${"<개정 2025. 3. 21.>"} — 상속세 및 증여세법 시행규칙`}
        title="증여세과세표준신고 및 자진납부계산서"
        sub="(특수관계법인과의 거래를 통한 증여의제이익 신고용)"
      />
      <Text style={{ fontSize: 8, textAlign: "center", marginBottom: 2 }}>[ ]확정신고 [ ]수정신고 [ ]기한후신고</Text>

      <Text style={s.sectionTitle}>신고인·증여자·수혜법인</Text>
      <PdfRow no="①" label="접수번호" />
      <IdGrid
        role="수증자"
        cells={[
          ["② 성명", recipientName.trim()],
          ["③ 주민등록번호", idn?.donee.idNo],
          ["④ 전자우편주소", idn?.donee.email],
          ["⑤ 주소", idn?.donee.address],
          ...(idn ? [["전화번호", idn.donee.phone] as [string, string | undefined]] : []),
        ]}
      />
      <IdGrid
        role="증여자"
        cells={[
          ["⑥ 법인명", model.donor?.labels.join(" / ")],
          ["⑦ 사업자등록번호", idn && providerValue(idn.provider, "bizNo")],
          ["⑧ 소재지", idn && providerValue(idn.provider, "address")],
          ...(idn ? [["전화번호", providerValue(idn.provider, "phone")] as [string, string | undefined]] : []),
        ]}
      />
      <IdGrid
        role="수혜법인"
        cells={[
          ["⑨ 법인명", idn?.beneficiary.name],
          ["⑩ 사업자등록번호", idn?.beneficiary.bizNo],
          ["⑪ 법인구분", idn ? boCorpKindText(idn.corpKind) : rcCorpKindText(model.enterpriseSize)],
        ]}
      />
      <IdGrid
        role="세무대리인"
        cells={[
          ["⑫ 성명(상호)", idn?.agent.name],
          ["⑬ 사업자등록번호", idn?.agent.bizNo],
          ["⑭ 관리번호", idn?.agent.mgmtNo],
          ["⑮ 생년월일", idn?.agent.birthDate],
          ["⑯ 전화번호", idn?.agent.phone],
        ]}
      />

      <Text style={s.sectionTitle}>증여재산가액</Text>
      <PdfRow no="⑰" label="증여일" value={rcDateText(model.fiscalYearEnd)} />
      <PdfGrid
        head={["구분", "⑱ 세후영업이익", "⑲ 특수관계법인거래비율 –5%(50%, 20%)", "⑳ 주식보유비율 -0%(10%, 5%)", "㉑ 배당소득공제", "㉒ 증여재산가액"]}
        flex={[0.6, 1.3, 1.2, 1.1, 1.1, 1.3]}
        rows={[lineRow("직접", main.direct), lineRow("간접", main.indirect), ["계", "", "", "", "", won(main.total)]]}
      />

      <Text style={s.sectionTitle}>세액 계산</Text>
      <PdfRow no="㉓" label="증여세과세가액" value={won(tax?.taxableValue)} />
      <PdfRow no="㉔" label="과세표준" value={won(tax?.taxBase)} />
      <PdfRow no="㉕" label="세율" value={tax ? `${tax.ratePct}%` : ""} />
      <PdfRow no="㉖" label="산출세액" value={won(tax?.computedTax)} />
      <PdfRow no="㉗" label="신고세액공제(「상속세 및 증여세법」 제69조)" value={won(tax?.filingCredit)} />
      <PdfRow no="㉘" label="신고불성실가산세" value={wonOrBlank(tax?.underreportPenalty)} />
      <PdfRow no="㉙" label="납부지연가산세" value={wonOrBlank(tax?.latePaymentPenalty)} />
      <PdfRow no="㉚" label="차가감 자진납부할 세액(㉖-㉗+㉘+㉙)" value={won(tax?.payable)} />
      <PdfRow no="㉛" label="납부방법 연부연납" value={wonOrBlank(tax?.installment)} />
      <PdfRow no="㉜" label="현금 분납" value={wonOrBlank(tax?.split)} />
      <PdfRow no="㉝" label="현금 신고납부" value={won(tax?.reportPay)} />

      <Text style={{ fontSize: 7, marginTop: 4 }}>
        「상속세 및 증여세법」 제68조 및 같은 법 시행령 제65조제1항에 따라 증여세과세표준신고 및 자진납부계산서를 제출합니다. 　년 월 일 　신고인 (서명 또는 인) 　세무대리인 (서명 또는 인) 　세무서장 귀하
      </Text>
      <Text style={{ fontSize: 7, marginTop: 2 }}>
        제출서류: 1. 수증자 등 및 과세가액 계산명세서 1부 2. 「법인세법 시행규칙」 별지 제15호서식 부표 1 및 같은 서식 부표 2에 따른 과목별 소득금액조정명세서 1부 3. 과세제외 매출 등 그 밖의 입증서류 4. 지배주주와 특수관계법인과의 관계를 확인할 수 있는 서류 5. 「상속세 및 증여세법 시행령」 제34조의3제3항 각 호의 요건을 충족하여 사업부문별 과세를 적용하는 경우 수혜법인 및 지배주주의 특수관계법인의 직전 2개 사업연도의 사업부문별 재무제표 · 수수료 없음
      </Text>
      <RcNotes items={mainNotes(model, notes)} />
      {main.indirect && (
        <RcNotes
          items={[
            "간접 행의 ⑱·⑲는 출자관계별 값의 단순평균(⑱ 원 미만 절사 · ⑲ 정확 분수 평균 후 소수 둘째 자리 반올림)이고 ⑳·㉑·㉒는 합계입니다 — 출자관계별 단순평균이므로 ⑱×⑲×⑳은 ㉒와 다를 수 있음(㉒는 부표 5의 출자관계별 금액을 합한 값입니다).",
          ]}
        />
      )}
    </Page>
  );
}

/** 부표1 — 수증자 등 및 과세가액 계산명세서(Ⅰ). 칸 값은 `RcSchedule1Model`만 읽는다 */
function Schedule1Page({ model }: { model: RcSchedule1Model }) {
  const { holders, indirect, controller, donees, donor, maxHolders } = model;
  const shown = maxHolders ? maxHolders.rows : holders;
  const topCorps = holders.filter((h) => h.isMax && h.isCorporate).length;
  const showFirstLabel = donees[0]?.isController === true;
  const endText = rcDateText(model.fiscalYearEnd);
  const startText = rcDateText(model.fiscalYearStart);
  const periodText = endText ? (startText ? `${startText} ~ ${endText}` : `~ ${endText}`) : startText ? `${startText} ~` : "";
  const bene = model.beneficiary;
  const donorBizNo = donor.partners ? partnerCells(donor.partners.map((p) => ({ name: p.name, value: p.bizNo }))) : "";
  const donorRelation = donor.partners
    ? partnerCells(donor.partners.map((p) => ({ name: p.name, value: p.specialRelation ? rcSpecialRelationText(p.specialRelation) : undefined })))
    : "";
  const notes: string[] = [];
  if (maxHolders?.status === "partial") {
    notes.push(
      `㉠ 최대주주등: 일부 주주만 응답해 계를 적지 않았습니다 — 「포함」으로 답한 ${maxHolders.rows.length}명만 표에 적었고, 아직 답하지 않은 주주 ${maxHolders.undecided}명이 최대주주등에 해당하는지에 따라 ⑨ 계가 달라져 부분 합계는 적지 않았습니다.`,
    );
  }
  if (shown.length > CAP.maxHolderRows) {
    notes.push(`주주가 서식에 인쇄된 ${CAP.maxHolderRows}행을 넘어 모두 이어 그렸습니다 — 인쇄 후 별지에 이어 적는 모양입니다.`);
  }
  const indNotes: string[] = [];
  if (!indirect.applicable) indNotes.push("⑩ 최대주주가 법인이 아니어서 ㉡은 비워 둡니다(작성방법 4).");
  if (indirect.applicable && indirect.needsSchedule2) {
    indNotes.push("법인주주가 둘 이상이거나 그 법인주주의 주주 중 법인이 있어 부표 2를 작성합니다 — ⑮는 비우고 ⑯은 부표 2의 간접보유비율 합계를 적었습니다(작성방법 4).");
  }
  if (topCorps > 1) indNotes.push("⑩ 최대주주(법인)가 동률로 둘 이상이라 ⑪에는 첫째 법인만 적었습니다.");
  const ctrlNotes: string[] = [];
  if (controller.tied) ctrlNotes.push(controller.text);
  if (controller.provisoNote) ctrlNotes.push(controller.provisoNote);
  const missing: string[] = [];
  if (model.missingInputs.length > 0) {
    missing.push(
      `입력하지 않아 비워 둔 칸: ${model.missingInputs.map((k) => MISSING_TEXT[k]).join(" · ")}.${maxHolders ? "" : " ㉠에는 수혜법인의 직접 주주 전원을 적었으니 최대주주등이 아닌 주주는 지우고 ⑨ 계를 적으세요."}`,
    );
  }
  return (
    <Page size="A4" style={s.page}>
      <RcPageHead form={`[별지 제10호의3서식 부표 1] ${"<개정 2023. 3. 20.>"}`} title="수증자 등 및 과세가액 계산명세서(Ⅰ)" />

      <Text style={s.sectionTitle}>Ⅰ. 수증자 및 증여자 — 가. 수혜법인</Text>
      <PdfRow no="①" label="법인명" value={bene?.name} />
      <PdfRow no="②" label="사업자등록번호" value={bene?.bizNo} />
      <PdfRow no="③" label="소재지" value={bene?.address} />
      <PdfRow no="④" label="사업연도" value={periodText} />
      <PdfRow no="⑤" label="법인구분" value={model.corpKind ? boCorpKindText(model.corpKind) : rcCorpKindText(model.enterpriseSize)} />

      <Text style={s.sectionTitle}>나. 수혜법인의 지배주주 — ㉠ 최대주주등</Text>
      <PdfGrid
        head={["⑥ 주주명", "⑦ 주민등록번호\n(사업자등록번호)", "⑧ 관계", "⑨ 지분율", "⑩ 최대주주"]}
        flex={[1.2, 1.6, 0.8, 0.8, 0.7]}
        align={["left", "left", "center", "right", "center"]}
        rows={[
          ...shown.map((h) => [h.name, h.idNo ?? "", h.relationLabel ?? "", rcPctText(h.ratio), h.isMax ? "○" : ""]),
          ["계", "", "", maxHolders?.total ? rcPctText(maxHolders.total) : "", ""],
        ]}
      />
      <RcNotes items={notes} />

      <Text style={s.sectionTitle}>㉡ 간접보유비율(⑩이 법인인 경우)</Text>
      <PdfGrid
        head={["⑪ 간접출자법인", "⑫ 수혜법인 등\n지분율", "⑬ 주주명", "⑭ 주민등록번호", "⑮ 지분율", "⑯ 간접보유비율\n(⑫×⑮)"]}
        flex={[1.4, 0.9, 1, 1.3, 0.8, 1]}
        align={["left", "right", "left", "left", "right", "right"]}
        rows={(indirect.rows.length > 0 ? indirect.rows : [undefined]).map((r, i) => [
          i === 0 ? `${indirect.corpName ?? ""}${indirect.corpBizNo ? `\n사업자등록번호 ${indirect.corpBizNo}` : ""}` : "",
          i === 0 ? rcPctText(indirect.corpStake) : "",
          r?.personName ?? "",
          r?.idNo ?? "",
          rcPctText(r?.stake),
          rcPctTrimText(r?.indirect),
        ])}
      />
      <RcNotes items={indNotes} />

      <PdfRow no="㉢" label="지배주주(⑩ 최대주주등 중 직접·간접보유비율이 가장 큰 개인)" value={controller.name ?? (controller.tied ? "판정 불가" : "")} />
      <RcNotes items={ctrlNotes} />

      <Text style={s.sectionTitle}>다. 지배주주와 그 친족으로서 수증자 요건 해당자</Text>
      <PdfGrid
        head={["⑰ 주주명", "⑱ 주민등록번호", "⑲ 관계", "⑳ 직접지분율", "㉑ 간접지분율", "㉒ 지분율 합계", "㉓ 수증자 해당\n여부(㉒>3%(10%))"]}
        flex={[1, 1.3, 0.8, 0.8, 0.8, 0.8, 1]}
        align={["left", "left", "center", "right", "right", "right", "center"]}
        rows={(donees.length > 0 ? donees : [undefined]).map((d, i) => [
          d?.name ?? "",
          d?.idNo ?? "",
          i === 0 && showFirstLabel ? "지배주주" : (d?.relationLabel ?? ""),
          rcPctTrimText(d?.direct),
          rcPctTrimText(d?.indirect),
          rcPctTrimText(d?.total),
          d ? (d.isDonee ? "여" : "부") : "",
        ])}
      />
      <RcNotes
        items={[
          `㉓은 ㉒ 지분율 합계가 ${model.thresholdPct}%(이 수혜법인의 한계보유비율)를 초과하는 주주에 「여」입니다. ㉑은 부표 3 ㉕의 간접보유비율 합계이고, ㉡ ⑯(지배주주 판정용)과 모드가 달라 값이 다를 수 있습니다.`,
        ]}
      />

      <Text style={s.sectionTitle}>라. 지배주주 등과 특수관계법인 및 증여자 해당 여부</Text>
      <PdfRow no="㉔" label="법인명" value={donor.labels.join(" / ")} />
      <PdfRow no="㉕" label="사업자등록번호" value={donorBizNo} />
      <PdfRow no="㉖" label="유형" value={donorRelation} />
      <PdfRow no="㉗" label="수혜법인의 매출액(라-1의 ④ 소계)" value={won(donor.relatedSales)} />
      <PdfRow no="㉘" label="제외매출액(라-1의 ⑤ 소계)" value={won(donor.excludedSales)} />
      <PdfRow no="㉙" label="과세제외매출액(라-1의 ⑥ 소계)" value={won(donor.taxableExcludedSales)} />
      <PdfRow no="㉚" label="특수관계법인거래비율(라-1의 ⑬)" value={rcPctText(donor.tradeRatio)} />
      <PdfRow no="㉛" label="과세요건 해당 여부(㉚>30%(50%·40%·20%))" value={donor.requirementMet ? "여" : "부"} />
      <RcNotes
        items={[
          ...(donor.tied ? ["㉔ 대표증여자: ⑨ 조정후 매출액이 같은 법인이 둘 이상입니다 — 서식에 정한 규칙이 없어 모두 보였으니 신고인이 선택하세요."] : []),
          ...missing,
        ]}
      />
    </Page>
  );
}

/** 부표4 안내 문구 — 화면 `Form`의 `rc-form-s4-note` / `rc-form-s4-note-old` 와 같다 */
function s4Note(hasSchedule4: boolean, hasInput: boolean): string {
  if (!hasSchedule4) return "부표 4는 매출처별 명세(이 화면의 계산 결과에 저장되는 값)가 없는 옛 계산 결과라 싣지 않았습니다 — 다시 계산하면 나옵니다.";
  return `${
    hasInput
      ? "부표 4의 ② 사업자등록번호·③ 특수관계유형·⑭ 대표증여자 사업자등록번호는 입력한 칸만 적었고(입력하지 않은 칸은 빈칸 — 특수관계유형은 자동으로 정하지 않습니다), "
      : "부표 4의 ② 사업자등록번호·③ 특수관계유형·⑭ 대표증여자 사업자등록번호는 입력하지 않아 비워 두었고, "
  }⑤ (부칙)제외매출액은 2016.12.31. 이전에 종료하는 사업연도용 칸이라(이 계산은 2018.1.1. 이후만 계산) 비워 두었습니다. ⑧ 사유는 ⑥·⑦에 동시에 해당하는 호가 둘 이상이면 모두 적습니다.`;
}

/** 부표5 안내 문구 — 화면 `Form`의 `rc-form-s5-note` 와 같다 */
function s5Note(hasInput: boolean, skipped: number): string {
  return `${
    hasInput
      ? "부표 5의 ① 영업손익·② 세무조정·④ 산출세액·⑤ 공제·감면세액은 입력한 칸만 적었습니다(입력하지 않은 칸은 빈칸 — ③ 세무조정 후 영업손익·⑥ 차감후세액은 계산에 쓴 입력값 그대로이고 입력으로 덮어쓰지 않습니다). 부표 4 행과 ⑮·⑯이 같은 출자관계는 한 장에 함께 싣습니다."
      : "부표 5의 ① 영업손익·② 세무조정·④ 산출세액·⑤ 공제·감면세액은 입력하지 않아 비워 두었습니다(③ 세무조정 후 영업손익·⑥ 차감후세액만 계산에 씁니다). 부표 4 행과 ⑮·⑯이 같은 출자관계는 한 장에 함께 싣습니다."
  }${skipped > 0 ? ` 간접보유비율 1천분의 1 미만이라 이익 계산에서 제외된 출자관계 ${skipped}건은 싣지 않았습니다.` : ""}`;
}

/** 별지 제10호의3서식 한 벌 — 본표 → 부표1 → 부표2 → 부표3 → 부표4[n] → 부표5[n]. 그릴 재료가 없으면(옛 결과) null */
export function RcBesshiFormPdfPages({
  slim,
  tax,
  notes,
  identity,
}: {
  slim: RcBesshiResultLike;
  tax?: BoBesshiTaxCells;
  notes: string[];
  identity?: Partial<RelatedCorpIdentity> | null;
}) {
  const model = deriveRcBesshi(slim, 0, identity);
  const recipient = slim.recipientBreakdown?.[0];
  if (!model.available || !recipient) return null;
  const skipped = model.schedule5.filter((x) => x.sec13Excluded).length;
  const hasSchedule4 = model.sheets.some((x) => x.schedule4);
  const hasInput = model.identity !== undefined;
  return (
    <>
      <MainPage model={model} recipientName={recipient.recipientName} tax={tax} notes={notes} />
      {model.schedule1 && <Schedule1Page model={model.schedule1} />}
      <RcBesshiTiersPdfPages schedule2={model.schedule2} schedule3={model.schedule3} sec18Known={slim.sec18Classification !== undefined} hasInput={hasInput} />
      <RcBesshiSheetsPdfPages sheets={model.sheets} s4Note={s4Note(hasSchedule4, hasInput)} s5Note={s5Note(hasInput, skipped)} />
    </>
  );
}

type Item = Pick<EstateItem, "marketValue" | "relatedCorpForm" | "relatedCorpIdentity">;

/** 증여세 결과 PDF의 별지 제10호의3서식 — 화면 `RcBesshiGiftSection`과 같은 가드·같은 세액 입력(Q-6) */
export function RcBesshiGiftPdfPages({ item, result, singleItem, giftDate }: { item: Item; result: GiftTaxResult; singleItem: boolean; giftDate?: string }) {
  const slim = item.relatedCorpForm;
  if (!slim || !deriveRcBesshi(slim, 0).available) return null;
  const { tax, notes } = rcGiftSectionProps(item, result, singleItem, giftDate);
  return <RcBesshiFormPdfPages slim={slim} tax={tax} notes={notes} identity={item.relatedCorpIdentity} />;
}

const DEEMED_NOTE = "㉓~㉝ 세액 칸은 「증여세 계산하기」로 넘긴 증여세 결과 화면의 같은 서식에서 채워집니다. 서식은 위에서 고른 수증자(이관 대상) 1명분입니다.";

/** 증여의제 결과 화면의 별지 제10호의3서식 PDF 한 벌 — 화면 `RcBesshiDeemedSection`과 같다(세액 칸 ㉓~㉝는 빈칸) */
export function RcBesshiDeemedPdfDocument({ result, selectedDoneeIndex, identity }: { result: DeemedGiftResult; selectedDoneeIndex: number; identity?: Partial<RelatedCorpIdentity> | null }) {
  const recipient = pickRcRecipient(result.recipientBreakdown, selectedDoneeIndex);
  const slim = recipient ? rcFormSlim(result, recipient) : undefined;
  return (
    <Document title="별지 제10호의3서식 — 일감몰아주기 증여의제이익(세액 칸 제외)">
      {slim && deriveRcBesshi(slim, 0).available ? <RcBesshiFormPdfPages slim={slim} notes={[DEEMED_NOTE]} identity={identity} /> : null}
    </Document>
  );
}

export const rcDeemedPdfFilename = (fiscalYearEnd: string | undefined): string => `별지제10호의3_일감몰아주기_${(fiscalYearEnd ?? "").slice(0, 10)}.pdf`;
