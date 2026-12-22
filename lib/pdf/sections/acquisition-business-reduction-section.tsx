/**
 * react-pdf 섹션 — 지식산업센터(§58의2)·창업중소기업(§58의3)·공장 지방 이전(§80) 취득세 감면 상세
 * 화면 결과 카드(`BusinessReductionDetailCards`)와 같은 정보 — 경로 · 감면율 · 취득 기간 만료일 · 초과액·초과액 세액·최소납부 85% ·
 * 줄어드는 지방교육세·농어촌특별세 · 불성립 사유 · 확인 필요 경고 · 근거 조문. 엔진이 만든 한국어 문장을 그대로 싣는다.
 * 다른 감면 상세는 `acquisition-reduction-details-section.tsx`가 이 섹션과 함께 화면 순서대로 싣는다.
 */
import { Text, View } from "@react-pdf/renderer";
import { type R, C, s, fmt, fmtRatePrecise, num, str, bool, isRecord } from "../ResultPdfPrimitives";
import { notAppliedHeading } from "@/lib/tax-engine/acquisition-reduction-unselected";

const note = { fontSize: 8, color: C.muted, marginTop: 2 } as const;
const warn = { fontSize: 8, color: "#b45309", marginTop: 2 } as const;
const strList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

const PATH_LABEL: Record<string, string> = {
  founder: "설립자(§58의2①) — 신축·증축 또는 건축할 토지 매매",
  first_buyer: "설립자로부터 최초 분양받은 입주자(§58의2②)",
};

function BusinessPdf({ title, d, amountLabel, rateLabel, periodLabel }: { title: string; d: R; amountLabel: string; rateLabel: string; periodLabel?: string }) {
  const eligible = bool(d.isEligible);
  const basis = strList(d.legalBasis);
  const excess = num(d.excess) ?? 0;
  return (
    <>
      <Text style={s.sectionTitle}>{title}</Text>
      {eligible && (
        <>
          {str(d.path) && PATH_LABEL[str(d.path)!] && <Text style={note}>{`경로: ${PATH_LABEL[str(d.path)!]}`}</Text>}
          {str(d.formula) && <Text style={note}>{`산식: ${str(d.formula)}`}</Text>}
          <View style={{ ...s.table, marginTop: 4 }}>
            {num(d.reductionRate) !== undefined && (
              <View style={s.row}><Text style={s.lbl}>{rateLabel}</Text><Text style={s.val}>{fmtRatePrecise(d.reductionRate)}</Text></View>
            )}
            {periodLabel && str(d.periodEnd) && (
              <View style={s.row}><Text style={s.lbl}>{periodLabel}</Text><Text style={s.val}>{str(d.periodEnd)}</Text></View>
            )}
            {excess > 0 && (
              <View style={s.row}><Text style={s.lbl}>초과액 중 이번 취득분(토지·건축물 가액 비율로 나눈 몫)</Text><Text style={s.val}>{fmt(excess)}</Text></View>
            )}
            {excess > 0 && num(d.excessTax) !== undefined && (
              <View style={s.row}><Text style={s.lbl}>초과액에 부과하는 취득세(면제하지 않음)</Text><Text style={s.val}>{fmt(d.excessTax)}</Text></View>
            )}
            <View style={s.rowBg}><Text style={s.lbl}>{amountLabel}</Text><Text style={s.valAccent}>{fmt(d.amount)}</Text></View>
            {(num(d.localEducationTaxReduction) ?? 0) > 0 && (
              <View style={s.row}><Text style={s.lbl}>줄어드는 지방교육세</Text><Text style={s.val}>{fmt(d.localEducationTaxReduction)}</Text></View>
            )}
            {(num(d.ruralSpecialTaxReduction) ?? 0) > 0 && (
              <View style={s.rowLast}><Text style={s.lbl}>줄어드는 농어촌특별세(본세분)</Text><Text style={s.val}>{fmt(d.ruralSpecialTaxReduction)}</Text></View>
            )}
          </View>
          {bool(d.minTaxApplied) && <Text style={note}>산출세액이 200만원을 넘어 면제 대상 세액의 85%만 감면했습니다(지방세특례제한법 §177의2①).</Text>}
        </>
      )}
      {!eligible && (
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

export function AcquisitionBusinessReductionPdf({ r }: { r: R }) {
  return (
    <>
      {isRecord(r.knowledgeCenterDetail) && (
        <BusinessPdf title="지식산업센터 감면 (지특법 §58의2)" d={r.knowledgeCenterDetail} amountLabel="감면 취득세" rateLabel="취득세 감면율(지방교육세 연동)" />
      )}
      {isRecord(r.startupDetail) && (
        <BusinessPdf title="창업중소기업 감면 (지특법 §58의3)" d={r.startupDetail} amountLabel="감면 취득세" rateLabel="취득세 감면율(지방교육세 연동)" periodLabel="창업일(벤처는 확인일)부터 취득 기간 만료일" />
      )}
      {isRecord(r.factoryRelocDetail) && (
        <BusinessPdf title="공장 지방 이전 감면 (지특법 §80)" d={r.factoryRelocDetail} amountLabel="감면(면제) 취득세" rateLabel="면제 대상 세액에 거는 감면율(100%는 면제 유지 · 85%는 최소납부)" />
      )}
    </>
  );
}
