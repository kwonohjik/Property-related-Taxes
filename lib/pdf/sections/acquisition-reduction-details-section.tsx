/**
 * react-pdf 섹션 — 취득세 감면 상세 묶음
 * 화면 결과 카드 묶음(`ReductionDetailCards`)과 같은 순서·같은 정보:
 * 자경농지(§6①) · 민간임대사업자(§31①②·§31의3①②) · 토지수용 대체취득(§73) · 주거환경개선·재개발(§74④⑤) ·
 * 농업용 시설(§6②) · 귀농인(§6④) · 서민주택(§33②) · 천재지변 피해(§92) · 국가유공자 대부금(§29①) ·
 * 인구감소지역 주택(§75의5④) · 지방 미분양 아파트(§33의3④) · 농어촌 주택개량(§16) · 빈집 정비(§75의6) · 지식산업센터(§58의2) · 창업중소기업(§58의3) · 공장 지방 이전(§80).
 * 산식·사유·확인 필요 문장은 엔진이 만든 문장을 그대로 싣는다.
 * 순차 적용(§180 단서)의 「다른 감면 1건」(`stackedReduction`)은 1차 감면 섹션(`reductionType`)에만 싣는다.
 */
import { Text, View } from "@react-pdf/renderer";
import { type R, C, s, fmt, fmtRate, fmtRatePrecise, num, str, bool, isRecord } from "../ResultPdfPrimitives";
import { AcquisitionUrbanRedevPdf } from "./acquisition-urban-redev-section";
import { AcquisitionBusinessReductionPdf } from "./acquisition-business-reduction-section";
import { selfCultivationShareText } from "@/lib/tax-engine/acquisition-self-cultivation-reduction";
import { ACQUISITION_REPLACEMENT } from "@/lib/tax-engine/legal-codes";
import { notAppliedHeading } from "@/lib/tax-engine/acquisition-reduction-unselected";
import { natHousingResultLines } from "@/lib/print/acquisition-nat-housing-lines";
import type { AcquisitionTaxResult } from "@/lib/tax-engine/types/acquisition.types";

const note = { fontSize: 8, color: C.muted, marginTop: 2 } as const;
const warn = { fontSize: 8, color: "#b45309", marginTop: 2 } as const;

const strList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

const RENTAL_PATH_LABEL: Record<string, string> = {
  build: "건축(신축)한 임대용 부동산 — 한도 없음",
  presale: "건축주로부터 최초 분양·유상거래로 취득",
  land: "건축할 토지",
};
const RENTAL_TIER_LABEL: Record<string, string> = {
  exempt: "취득세 면제",
  exempt_min_tax: "면제 대상이나 최소납부로 100분의 85 감면",
  half: "장기임대주택 50% 경감",
  quarter: "장기임대주택 25% 경감",
};

/** 불성립 사유 · 확인 필요 경고 · 근거 조문 — 감면 섹션 공통 꼬리 */
function DetailTail({ d, showReasons }: { d: R; showReasons: boolean }) {
  const basis = strList(d.legalBasis);
  return (
    <>
      {showReasons && (
        <>
          <Text style={warn}>{notAppliedHeading(strList(d.ineligibleReasons))}</Text>
          {strList(d.ineligibleReasons).map((x, i) => <Text key={i} style={note}>{`• ${x}`}</Text>)}
        </>
      )}
      {strList(d.warnings).map((w, i) => <Text key={i} style={warn}>{`• ${w}`}</Text>)}
      {basis.length > 0 && <Text style={note}>{`근거: ${basis.join(" · ")}`}</Text>}
    </>
  );
}

function SelfCultivationPdf({ d }: { d: R }) {
  const eligible = bool(d.isEligible);
  return (
    <>
      <Text style={s.sectionTitle}>자경농지 감면 (지특법 §6①)</Text>
      {eligible && (
        <View style={{ ...s.table, marginTop: 4 }}>
          <View style={s.rowLast}><Text style={s.lbl}>감면 취득세 (50% 감면)</Text><Text style={s.valAccent}>{fmt(d.reductionAmount)}</Text></View>
        </View>
      )}
      <DetailTail d={d} showReasons={!eligible} />
    </>
  );
}

function RentalPdf({ d }: { d: R }) {
  const eligible = bool(d.isEligible);
  const sec = d.provision === "sec31_3" ? "§31의3①②" : "§31①②";
  const path = str(d.path) ? RENTAL_PATH_LABEL[str(d.path)!] : undefined;
  const tier = str(d.tier) ? RENTAL_TIER_LABEL[str(d.tier)!] : undefined;
  return (
    <>
      <Text style={s.sectionTitle}>{`민간임대사업자 감면 (지특법 ${sec})`}</Text>
      {path && <Text style={note}>{`감면 경로: ${path}`}</Text>}
      {eligible && (
        <>
          {tier && <Text style={note}>{`감면 구분: ${tier}`}</Text>}
          {num(d.reductionRate) !== undefined && <Text style={note}>{`취득세 감면율: ${fmtRate(d.reductionRate)}`}</Text>}
          {num(d.minTaxJudgedTax) !== undefined && (
            <Text style={note}>
              {`최소납부(§177의2①) 판정: 산출 취득세(1년 이내 동일 소유자·연접 부동산 합산 포함) ${fmt(d.minTaxJudgedTax)}원 → ${
                bool(d.minTaxApplied) ? "200만원 초과로 100분의 85 감면 적용" : "200만원 이하로 면제 유지"
              }`}
            </Text>
          )}
          {str(d.formula) && <Text style={note}>{`산식: ${str(d.formula)}`}</Text>}
          <View style={{ ...s.table, marginTop: 4 }}>
            <View style={s.rowLast}><Text style={s.lbl}>감면 취득세</Text><Text style={s.valAccent}>{fmt(d.amount)}</Text></View>
          </View>
        </>
      )}
      <DetailTail d={d} showReasons={!eligible} />
    </>
  );
}

function ReplacementPdf({ d, stacked }: { d: R; stacked?: R }) {
  const eligible = bool(d.isEligible);
  return (
    <>
      <Text style={s.sectionTitle}>토지수용 등 대체취득 면제 (지특법 §73)</Text>
      {eligible && (
        <>
          <Text style={note}>{d.path === "repurchase" ? "구분: 환매권 행사 매수(§73③) — 취득세 전액 면제" : "구분: 대체취득(§73①)"}</Text>
          {str(d.deadline) && <Text style={note}>{`대체취득 기한: ${str(d.deadline)}`}</Text>}
          {str(d.formula) && <Text style={note}>{`산식: ${str(d.formula)}`}</Text>}
          <View style={{ ...s.table, marginTop: 4 }}>
            {num(d.excessTax) !== undefined && (
              <View style={s.row}><Text style={s.lbl}>초과액에 부과하는 취득세</Text><Text style={s.val}>{fmt(d.excessTax)}</Text></View>
            )}
            <View style={s.rowBg}><Text style={s.lbl}>면제 취득세</Text><Text style={s.valAccent}>{fmt(d.amount)}</Text></View>
            {(num(d.localEducationTaxReduction) ?? 0) > 0 && (
              <View style={s.row}><Text style={s.lbl}>면제되는 지방교육세</Text><Text style={s.val}>{fmt(d.localEducationTaxReduction)}</Text></View>
            )}
            {(num(d.ruralSpecialTaxReduction) ?? 0) > 0 && (
              <View style={s.rowLast}><Text style={s.lbl}>줄어드는 농어촌특별세(본세분)</Text><Text style={s.val}>{fmt(d.ruralSpecialTaxReduction)}</Text></View>
            )}
          </View>
          {stacked && num(stacked.amount) !== undefined && (
            <>
              <Text style={note}>{`함께 적용된 다른 감면 — ${str(stacked.label) ?? ""} (${ACQUISITION_REPLACEMENT.DUPLICATE_EXCLUSION_180} 단서): §73 면제 뒤 남은 초과액 세액 ${fmt(stacked.remainingTax)}원에 적용합니다.`}</Text>
              {str(stacked.formula) && <Text style={note}>{`산식: ${str(stacked.formula)}`}</Text>}
              <View style={s.table}>
                <View style={s.rowLast}><Text style={s.lbl}>{`${str(stacked.label) ?? "다른 감면"} 취득세 감면`}</Text><Text style={s.val}>{fmt(stacked.amount)}</Text></View>
              </View>
            </>
          )}
        </>
      )}
      <DetailTail d={d} showReasons={!eligible} />
    </>
  );
}

/** 농업용 시설(§6②)·귀농인(§6④)·서민주택(§33②) — 화면 `ReductionDetailBody`와 같은 틀 */
function RateReductionPdf({ title, d, amountLabel }: { title: string; d: R; amountLabel: string }) {
  const eligible = bool(d.isEligible);
  const share = isRecord(d.eligibleAreaShare) && num(d.eligibleAreaShare.eligibleArea) !== undefined && num(d.eligibleAreaShare.totalArea) !== undefined
    ? { eligibleArea: d.eligibleAreaShare.eligibleArea as number, totalArea: d.eligibleAreaShare.totalArea as number }
    : undefined;
  return (
    <>
      <Text style={s.sectionTitle}>{title}</Text>
      {eligible && (
        <>
          {str(d.formula) && <Text style={note}>{`산식: ${str(d.formula)}`}</Text>}
          {share && (
            <Text style={note}>{`경감 대상 면적 — 취득 면적 ${share.totalArea.toLocaleString("ko-KR")}㎡ 중 ${selfCultivationShareText(share)} (한도 초과분은 경감 대상에서 제외)`}</Text>
          )}
          <View style={{ ...s.table, marginTop: 4 }}>
            {num(d.reductionRate) !== undefined && (
              <View style={s.row}><Text style={s.lbl}>감면율</Text><Text style={s.val}>{fmtRate(d.reductionRate)}</Text></View>
            )}
            <View style={s.rowLast}><Text style={s.lbl}>{amountLabel}</Text><Text style={s.valAccent}>{fmt(d.amount)}</Text></View>
          </View>
        </>
      )}
      <DetailTail d={d} showReasons={!eligible} />
    </>
  );
}

/** 국가유공자 대부금(§29①)·천재지변 피해(§92) — 화면 `VeteranCalamityDetailCards`와 같은 틀 */
function VeteranCalamityPdf({ title, d, lead, stacked }: { title: string; d: R; lead: string[]; stacked?: R }) {
  const eligible = bool(d.isEligible);
  return (
    <>
      <Text style={s.sectionTitle}>{title}</Text>
      {eligible && (
        <>
          {lead.map((l, i) => <Text key={i} style={note}>{l}</Text>)}
          {str(d.formula) && <Text style={note}>{`산식: ${str(d.formula)}`}</Text>}
          <View style={{ ...s.table, marginTop: 4 }}>
            {(num(d.excess) ?? 0) > 0 && (
              <View style={s.row}><Text style={s.lbl}>초과분 과세표준</Text><Text style={s.val}>{fmt(d.excess)}</Text></View>
            )}
            {num(d.excessTax) !== undefined && (
              <View style={s.row}><Text style={s.lbl}>초과분에 부과하는 취득세</Text><Text style={s.val}>{fmt(d.excessTax)}</Text></View>
            )}
            <View style={s.rowBg}><Text style={s.lbl}>면제 취득세</Text><Text style={s.valAccent}>{fmt(d.amount)}</Text></View>
            {(num(d.localEducationTaxReduction) ?? 0) > 0 && (
              <View style={s.row}><Text style={s.lbl}>줄어드는 지방교육세</Text><Text style={s.val}>{fmt(d.localEducationTaxReduction)}</Text></View>
            )}
            {(num(d.ruralSpecialTaxReduction) ?? 0) > 0 && (
              <View style={s.rowLast}><Text style={s.lbl}>줄어드는 농어촌특별세(본세분)</Text><Text style={s.val}>{fmt(d.ruralSpecialTaxReduction)}</Text></View>
            )}
          </View>
          {stacked && num(stacked.amount) !== undefined && (
            <>
              <Text style={note}>{`함께 적용된 다른 감면 — ${str(stacked.label) ?? ""} (${ACQUISITION_REPLACEMENT.DUPLICATE_EXCLUSION_180} 단서): §92 면제 뒤 남은 초과분 세액 ${fmt(stacked.remainingTax)}원에 적용합니다.`}</Text>
              {str(stacked.formula) && <Text style={note}>{`산식: ${str(stacked.formula)}`}</Text>}
              <View style={s.table}>
                <View style={s.rowLast}><Text style={s.lbl}>{`${str(stacked.label) ?? "다른 감면"} 취득세 감면`}</Text><Text style={s.val}>{fmt(stacked.amount)}</Text></View>
              </View>
            </>
          )}
        </>
      )}
      <DetailTail d={d} showReasons={!eligible} />
    </>
  );
}

/** 인구감소지역 주택(§75의5)·지방 미분양 아파트(§33의3)·농어촌 주택개량(§16)·빈집 정비(§75의6) — 화면 `LocalReductionDetailCards`와 같은 틀 */
function RegionalHousingPdf({ title, d }: { title: string; d: R }) {
  const eligible = bool(d.isEligible);
  const uncapped = num(d.baseUncapped);
  const base = num(d.baseAmount);
  return (
    <>
      <Text style={s.sectionTitle}>{title}</Text>
      {eligible && (
        <>
          {str(d.formula) && <Text style={note}>{`산식: ${str(d.formula)}`}</Text>}
          <View style={{ ...s.table, marginTop: 4 }}>
            {num(d.reductionRate) !== undefined && (
              <View style={s.row}><Text style={s.lbl}>취득세 감면율(지방교육세 연동)</Text><Text style={s.val}>{fmtRatePrecise(d.reductionRate)}</Text></View>
            )}
            {uncapped !== undefined && (
              <View style={s.row}><Text style={s.lbl}>법률분 25% 경감 (한도 적용 전)</Text><Text style={s.val}>{fmt(uncapped)}</Text></View>
            )}
            {uncapped !== undefined && base !== undefined && base < uncapped && (
              <View style={s.row}><Text style={s.lbl}>법률분 25% 경감 (한도 적용 후)</Text><Text style={s.val}>{fmt(base)}</Text></View>
            )}
            {(num(d.ordinanceExtra) ?? 0) > 0 && (
              <View style={s.row}><Text style={s.lbl}>지자체 조례 추가 경감</Text><Text style={s.val}>{fmt(d.ordinanceExtra)}</Text></View>
            )}
            {(num(d.ordinanceExtra) ?? 0) > 0 && base !== undefined && (num(d.amount) ?? 0) < base + (num(d.ordinanceExtra) ?? 0) && (
              <View style={s.row}><Text style={s.lbl}>합산 한도 적용(법률분 + 조례 추가 경감)</Text><Text style={s.val}>{fmt(d.amount)}</Text></View>
            )}
            <View style={s.rowLast}><Text style={s.lbl}>감면 취득세</Text><Text style={s.valAccent}>{fmt(d.amount)}</Text></View>
          </View>
        </>
      )}
      <DetailTail d={d} showReasons={!eligible} />
    </>
  );
}

const veteranLead = (d: R): string[] => [
  ...(d.clause === "ho1" ? ["구분: 전용 85㎡ 이하 주택(1호) — 대부금 초과분 포함 전액 면제"] : d.clause === "ho2" ? ["구분: 그 밖의 부동산(2호) — 대부금을 초과하는 부분은 과세"] : []),
  ...(str(d.receiptDeadline) ? [`대부금 수령 기한: ${str(d.receiptDeadline)}`] : []),
];
const calamityLead = (d: R): string[] => [
  ...(d.path === "bereaved" ? ["구분: 유족 상속(§92⑤) — 취득세 전액 면제"] : d.path === "building" ? ["구분: 복구·대체취득(§92①) — 연면적 초과분은 과세"] : []),
  ...(str(d.deadline) ? [`복구·대체취득 기한: ${str(d.deadline)}`] : []),
];

/** 농특세 서민주택 판정(일부만 서민주택) — 화면 카드와 같은 문장(`natHousingResultLines`) */
function NatHousingPdf({ r }: { r: R }) {
  const lines = natHousingResultLines({
    natHousingScope: r.natHousingScope as AcquisitionTaxResult["natHousingScope"],
    ruralSpecialTax: num(r.ruralSpecialTax) ?? 0,
    reductionAmount: num(r.reductionAmount) ?? 0,
    ruralSpecialTaxOnReduction: num(r.ruralSpecialTaxOnReduction),
    ruralSpecialTaxReduction: num(r.ruralSpecialTaxReduction),
    stackedReduction: isRecord(r.stackedReduction) ? { amount: num(r.stackedReduction.amount) ?? 0 } : undefined,
  });
  if (!lines) return null;
  return (
    <>
      <Text style={s.sectionTitle}>농특세 서민주택 판정 (농어촌특별세법 시행령 §4⑤)</Text>
      <Text style={note}>{lines.verdict}</Text>
      {lines.formulas.map((f, i) => <Text key={i} style={note}>{f}</Text>)}
      {lines.notices.map((w, i) => <Text key={i} style={warn}>{`• ${w}`}</Text>)}
      <Text style={note}>{`근거: ${lines.legalBasis}`}</Text>
    </>
  );
}

export function AcquisitionReductionDetailsPdf({ r }: { r: R }) {
  const stacked = isRecord(r.stackedReduction) ? r.stackedReduction : undefined;
  return (
    <>
      {isRecord(r.natHousingScope) && r.natHousingScope.mode === "partial" && <NatHousingPdf r={r} />}
      {isRecord(r.selfCultivationReductionDetail) && <SelfCultivationPdf d={r.selfCultivationReductionDetail} />}
      {isRecord(r.privateRentalDetail) && <RentalPdf d={r.privateRentalDetail} />}
      {isRecord(r.replacementDetail) && (
        <ReplacementPdf d={r.replacementDetail} stacked={r.reductionType === "urban_redev" || r.reductionType === "calamity" ? undefined : stacked} />
      )}
      <AcquisitionUrbanRedevPdf r={r} />
      {isRecord(r.agriFacilityDetail) && <RateReductionPdf title="농업용 시설 감면 (지특법 §6②)" d={r.agriFacilityDetail} amountLabel="감면 취득세" />}
      {isRecord(r.returnFarmerDetail) && <RateReductionPdf title="귀농인 감면 (지특법 §6④)" d={r.returnFarmerDetail} amountLabel="감면 취득세" />}
      {isRecord(r.seominHouseDetail) && <RateReductionPdf title="서민주택 면제 (지특법 §33②)" d={r.seominHouseDetail} amountLabel="면제 취득세" />}
      {isRecord(r.calamityDetail) && (
        <VeteranCalamityPdf title="천재지변 피해 감면 (지특법 §92)" d={r.calamityDetail} lead={calamityLead(r.calamityDetail)} stacked={r.reductionType === "calamity" ? stacked : undefined} />
      )}
      {isRecord(r.veteranLoanDetail) && <VeteranCalamityPdf title="국가유공자 대부금 감면 (지특법 §29①)" d={r.veteranLoanDetail} lead={veteranLead(r.veteranLoanDetail)} />}
      {isRecord(r.popDeclineDetail) && <RegionalHousingPdf title="인구감소지역 주택 감면 (지특법 §75의5④)" d={r.popDeclineDetail} />}
      {isRecord(r.unsoldAptDetail) && <RegionalHousingPdf title="지방 미분양 아파트 감면 (지특법 §33의3④)" d={r.unsoldAptDetail} />}
      {isRecord(r.ruralHousingDetail) && <RegionalHousingPdf title="농어촌 주택개량 감면 (지특법 §16)" d={r.ruralHousingDetail} />}
      {isRecord(r.vacantHouseDetail) && <RegionalHousingPdf title="빈집 정비 감면 (지특법 §75의6)" d={r.vacantHouseDetail} />}
      <AcquisitionBusinessReductionPdf r={r} />
    </>
  );
}
