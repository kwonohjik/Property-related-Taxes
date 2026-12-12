"use client";

/**
 * 별지 제10호의4서식 부표 1(수증자 등 및 과세가액 계산명세서(A))·부표 2(A-1, 수증자 간접보유비율) react-pdf 페이지.
 * 주주 명부로 비율을 계산한 경우(`form.roster`)만 그린다. 화면(`BusinessOpportunityBesshiSchedule1`)과 같은 echo·같은 술어
 * (`boNeedsSchedule2`)를 소비한다. 인적사항·법인명은 입력이 없어 비워 둔다.
 */

import React from "react";
import { Page, Text } from "@react-pdf/renderer";
import { registerFonts } from "./fonts";
import { s } from "./besshi-pdf-styles";
import { PdfGrid, PdfRow, boPdfBlankNote, pct, won } from "./GiftBoPdfPrimitives";
import { boIdNo } from "@/lib/calc/gift-deemed-bo-identity";
import type { BusinessOpportunityIdentity } from "@/lib/tax-engine/gift-deemed/business-opportunity-identity";
import { boCorpKindLabel, boIdText, boIdentityOf } from "@/lib/tax-engine/gift-deemed/business-opportunity-identity";
import { BO_PROVIDER_EXCLUSION_NONE } from "@/lib/calc/gift-deemed-bo-besshi";
import { boNeedsSchedule2 } from "@/lib/calc/gift-deemed-bo-besshi";
import type { DeemedGiftResult } from "@/lib/tax-engine/gift-deemed/types";

registerFonts();

type Detail = NonNullable<DeemedGiftResult["businessOpportunityDetail"]>;
type Form = NonNullable<Detail["form"]>;
type Roster = NonNullable<Form["roster"]>;
type Frac = { numer: number; denom: number };

const REL_TEXT = { self: "지배주주(본인)", relative: "친족", other: "해당 없음" } as const;
const sum = (fs: Frac[]): Frac =>
  fs.reduce((acc, f) => ({ numer: acc.numer * f.denom + f.numer * acc.denom, denom: acc.denom * f.denom }), { numer: 0, denom: 1 });
const atLeast30 = (f: Frac): boolean => f.denom > 0 && f.numer * 100 >= f.denom * 30;

/** 법인 칸 — 법인명 + 입력한 사업자등록번호(괄호) */
const corpWithIdNo = (idn: BusinessOpportunityIdentity, c: { id: string; name: string }): string => {
  const no = boIdNo(idn, c.id);
  return no ? `${c.name} (${no})` : c.name;
};

function Schedule1({ detail, form, roster, identity }: { detail: Detail; form: Form; roster: Roster; identity?: BusinessOpportunityIdentity }) {
  const idn = boIdentityOf(identity);
  const persons = [...roster.persons].sort((a, b) => (a.relation === b.relation ? 0 : a.relation === "self" ? -1 : 1));
  const direct1 = roster.paths.filter((p) => p.chain.length === 1);
  const st = form.years[0]?.statement;
  const division = detail.profitMode === "division";
  const controller = roster.persons.find((p) => p.id === roster.controllerId)?.name ?? "";
  return (
    <Page size="A4" style={s.page}>
      <Text style={s.subtitle}>[별지 제10호의4서식 부표 1] {"<개정 2018. 3. 19.>"}</Text>
      <Text style={s.title}>수증자 등 및 과세가액 계산명세서(A)</Text>
      <Text style={{ fontSize: 8, textAlign: "center", marginBottom: 4 }}>(특수관계법인으로부터 제공받은 사업기회로 발생한 이익의 증여의제 신고용)</Text>

      <Text style={s.sectionTitle}>Ⅰ. 수증자 및 증여자 · 가. 수혜법인</Text>
      <PdfRow no="①" label="법인명" value={boIdText(idn.beneficiaryName)} />
      <PdfRow no="②" label="사업자등록번호" value={boIdText(idn.beneficiaryBizNo)} />
      <PdfRow no="③" label="소재지" value={boIdText(idn.beneficiaryAddress)} />
      <PdfRow no="④" label="사업연도" value={`${form.fiscalYearEndDate.slice(0, 4)}년 (${detail.fiscalYearMonths}개월)`} />
      <PdfRow no="⑤" label="법인구분" value={boCorpKindLabel(idn.beneficiaryKind)} />

      <Text style={s.sectionTitle}>나. 수혜법인의 최대주주등과 지배주주 선정 · ㉠ 최대주주 등</Text>
      <PdfGrid
        head={["⑥ 주주명", "⑦ 주민등록번호(사업자등록번호)", "⑧ 관계", "⑨ 지분율", "⑩ 최대주주 여부"]}
        flex={[1.4, 1.4, 1.1, 1, 1]}
        rows={[
          ...roster.holders.map((h) => [h.name, boIdNo(idn, h.id), h.isCorporate ? "법인주주" : REL_TEXT[h.relation], pct(h.direct), h.isMax ? "○" : ""]),
          ["계", "", "", pct(sum(roster.holders.map((h) => h.direct))), ""],
        ]}
      />

      <Text style={s.sectionTitle}>㉡ 간접보유비율</Text>
      <PdfGrid
        head={["⑪ 간접출자법인(사업자등록번호)", "⑫ 수혜법인 등 지분율", "⑬ 주주명", "⑭ 주민등록번호", "⑮ 지분율", "⑯ 간접보유비율(⑫×⑮)"]}
        flex={[1.5, 1, 1.1, 1.3, 1, 1.3]}
        rows={direct1.map((p) => [corpWithIdNo(idn, p.chain[0]), pct(p.chain[0].stakeInNext), p.personName, boIdNo(idn, p.personId), pct(p.personStake), pct(p.ratio)])}
      />
      {boNeedsSchedule2(roster) && (
        <Text style={{ fontSize: 7, marginTop: 3 }}>※ 법인주주가 둘 이상이거나 법인주주의 주주 중 법인이 있어 부표 2에 출자관계별로 적고 각 주주의 간접보유비율 합계를 ㉑에 적었습니다(작성방법 4).</Text>
      )}
      <PdfRow no="㉢" label="지배주주 (⑩ 최대주주등 중 직접·간접보유비율이 가장 큰 개인)" value={controller} />
      <PdfRow no="㉢" label="지배주주 주민등록번호" value={boIdNo(idn, roster.controllerId)} />
      {roster.controllerNotice && <Text style={{ fontSize: 7, marginTop: 3 }}>{`※ ${roster.controllerNotice}`}</Text>}

      <Text style={s.sectionTitle}>다. 지배주주 및 그의 친족의 직·간접보유비율 합계</Text>
      <PdfGrid
        head={["⑰ 주주명", "⑱ 주민등록번호", "⑲ 관계", "⑳ 직접보유비율", "㉑ 간접보유비율", "㉒ 지분율 합계", "㉓ 수증자 해당여부(≧30%)"]}
        flex={[1.3, 1.3, 1, 1.1, 1.1, 1.1, 1.3]}
        rows={[
          ...persons.map((p) => [p.name, boIdNo(idn, p.id), p.relation === "self" ? "지배주주" : "친족", pct(p.direct), pct(p.indirect), pct(p.total), atLeast30(p.total) ? "○" : ""]),
          ["계", "", "", pct(sum(persons.map((p) => p.direct))), pct(sum(persons.map((p) => p.indirect))), pct(roster.group), ""],
        ]}
      />
      <Text style={{ fontSize: 7.5, marginTop: 3 }}>{`이 신고서의 수증자: ${roster.persons.find((p) => p.id === roster.doneeId)?.name || "(이름 없음)"}`}</Text>

      <Text style={s.sectionTitle}>라. 사업기회를 제공한 특수관계법인(증여자)</Text>
      <PdfRow no="㉔" label="법인명" value={boIdText(idn.providerName)} />
      <PdfRow no="㉕" label="사업자등록번호" value={boIdText(idn.providerBizNo)} />
      <PdfRow no="㉖" label="중소기업 또는 수혜법인이 50% 이상 출자한 법인여부" value={BO_PROVIDER_EXCLUSION_NONE} />
      <PdfRow no="㉗" label="수혜법인의 부문별 총매출액" value={won(st?.divisionSales)} />
      <PdfRow no="㉘" label="수혜법인의 부문별 총매출원가" value={division ? won(st?.divisionCostOfSales) : ""} />
      <Text style={s.footer}>{boPdfBlankNote(identity)}</Text>
    </Page>
  );
}

function Schedule2({ roster, identity }: { roster: Roster; identity?: BusinessOpportunityIdentity }) {
  const idn = boIdentityOf(identity);
  const tiers = [
    { key: "a", label: "ⓐ 수혜법인에 출자한 법인", head: ["⑪ 간접출자법인", "⑫ 수혜법인 지분율", "⑬ 주주명", "⑭ 주민등록번호(사업자등록번호)", "⑮ 지분율", "⑯ 간접보유비율(⑫×⑮)"], paths: roster.paths.filter((p) => p.chain.length === 1) },
    { key: "b", label: "ⓑ 2차법인[간접출자법인(ⓐ)에 출자한 법인]", head: ["㉠ 출자법인(경유 법인)", "㉡ 간접출자법인 지분율", "㉢ 주주명", "㉣ 주민등록번호(사업자등록번호)", "㉤ 지분율", "㉥ 간접보유비율(⑫×㉡×㉤)"], paths: roster.paths.filter((p) => p.chain.length === 2) },
    { key: "c", label: "ⓒ 3차법인[2차법인(ⓑ)에 출자한 법인]", head: ["㉦ 출자법인(경유 법인)", "㉧ 간접출자법인 지분율", "㉨ 주주명", "㉩ 주민등록번호(사업자등록번호)", "㉪ 지분율", "㉫ 간접보유비율(⑫×㉡×㉧×㉪)"], paths: roster.paths.filter((p) => p.chain.length >= 3) },
  ];
  return (
    <Page size="A4" style={s.page}>
      <Text style={s.subtitle}>[별지 제10호의4서식 부표 2] {"<신설 2017. 3. 10.>"}</Text>
      <Text style={s.title}>수증자 등 및 과세가액 계산명세서(A-1)(수증자 간접보유비율)</Text>
      {tiers.map((t) =>
        t.paths.length === 0 ? null : (
          <React.Fragment key={t.key}>
            <Text style={s.sectionTitle}>{t.label}</Text>
            <PdfGrid
              head={t.head}
              flex={[1.6, 1.1, 1.1, 1.3, 1, 1.4]}
              rows={t.paths.map((p) => [
                p.chain.length > 1 ? `${corpWithIdNo(idn, p.chain[0])} → ${p.chain.slice(1).map((c) => corpWithIdNo(idn, c)).join(" → ")}` : corpWithIdNo(idn, p.chain[0]),
                pct(p.chain[0].stakeInNext),
                p.personName,
                boIdNo(idn, p.personId),
                pct(p.personStake),
                pct(p.ratio),
              ])}
            />
          </React.Fragment>
        ),
      )}
      {roster.paths.some((p) => p.chain.length > 3) && (
        <Text style={{ fontSize: 7, marginTop: 3 }}>※ 4단계 이상 법인을 거치는 출자관계는 서식에 칸이 없어 ⓒ와 같은 방식으로 이어 적었습니다(경유 법인을 출자법인 옆에 표시).</Text>
      )}
      <Text style={s.footer}>{boPdfBlankNote(identity)}</Text>
    </Page>
  );
}

export function GiftBoRosterPdfPages({ detail, form, roster, identity }: { detail: Detail; form: Form; roster: Roster; identity?: BusinessOpportunityIdentity }) {
  return (
    <>
      <Schedule1 detail={detail} form={form} roster={roster} identity={identity} />
      {boNeedsSchedule2(roster) && <Schedule2 roster={roster} identity={identity} />}
    </>
  );
}
