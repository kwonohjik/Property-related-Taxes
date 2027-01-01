/**
 * react-pdf 섹션 — 주거환경개선·재개발 취득세 감면 상세 (지특법 §74④⑤ · §177의2)
 * 화면 결과 카드(`UrbanRedevReductionDetailCard`)와 같은 정보 — 적용 규정 경로 · 면제분/과세분 · 최소납부 85% ·
 * 불성립 사유 · 확인 필요 경고 · 근거 조문. 엔진 `urbanRedevDetail` 문장을 그대로 싣는다(근거 조문 중복은 엔진이 이미 제거).
 * 다른 감면 상세는 `acquisition-reduction-details-section.tsx`가 이 섹션과 함께 화면 순서대로 싣는다.
 */
import { Text, View } from "@react-pdf/renderer";
import { type R, C, s, fmt, num, str, bool, isRecord } from "../ResultPdfPrimitives";
import { notAppliedHeading } from "@/lib/tax-engine/acquisition-reduction-unselected";
import { ACQUISITION_REPLACEMENT } from "@/lib/tax-engine/legal-codes";

const ROUTE_LABEL: Record<string, string> = {
  current: "현행 §74④⑤⑥",
  legacy_a: "종전 규정 — 사업시행계획 인가 2020.1.1. 전 (종전 §74①·③)",
  legacy_bc: "종전 규정 — 재개발 소유자 (종전 §74①② + 종전 ⑤3호)",
};
const CLAUSE_LABEL: Record<string, string> = {
  developer_site: "시행자 대지조성 취득",
  developer_reserved: "시행자 체비지·보류지 취득",
  developer_plan_house: "시행자 관리처분계획 주택 취득",
  developer_compulsory: "시행자 협의·수용·매도청구 취득",
  owner: "정비구역지정 고시일 현재 소유자",
};
const note = { fontSize: 8, color: C.muted, marginTop: 2 } as const;
const warn = { fontSize: 8, color: "#b45309", marginTop: 2 } as const;

const strList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

export function AcquisitionUrbanRedevPdf({ r }: { r: R }) {
  const d = r.urbanRedevDetail;
  if (!isRecord(d)) return null;
  const eligible = bool(d.isEligible);
  const stacked = r.reductionType === "urban_redev" && isRecord(r.stackedReduction) ? r.stackedReduction : undefined;
  const split = num(d.exemptTax) !== undefined;
  const project = d.project === "housing_improvement" ? "주거환경개선사업(④)" : "재개발사업(⑤)";
  const clause = str(d.clause) ? CLAUSE_LABEL[str(d.clause)!] : undefined;
  const route = str(d.route) ? ROUTE_LABEL[str(d.route)!] : undefined;
  const basis = strList(d.legalBasis);
  return (
    <>
      <Text style={s.sectionTitle}>주거환경개선·재개발 감면 (지특법 §74④⑤⑥)</Text>
      {eligible ? (
        <>
          <Text style={note}>{`구분: ${project}${clause ? ` · ${clause}` : ""}`}</Text>
          {route && <Text style={note}>{`적용 규정: ${route}`}</Text>}
          {str(d.formula) && <Text style={note}>{`산식: ${str(d.formula)}`}</Text>}
          <View style={{ ...s.table, marginTop: 4 }}>
            {split && (
              <>
                <View style={s.row}><Text style={s.lbl}>면제분 취득세 (청산금·초과액 과세분 제외)</Text><Text style={s.val}>{fmt(d.exemptTax)}</Text></View>
                <View style={s.row}><Text style={s.lbl}>과세분 과세표준 (청산금·초과액)</Text><Text style={s.val}>{fmt(d.taxablePart ?? 0)}</Text></View>
                <View style={s.row}><Text style={s.lbl}>과세분 취득세</Text><Text style={s.val}>{fmt(d.taxablePartTax ?? 0)}</Text></View>
              </>
            )}
            {bool(d.minTaxApplied) && num(d.minTaxJudgedTax) !== undefined && (
              <View style={s.row}>
                <Text style={s.lbl}>{`최소납부(§177의2): 산출세액 ${fmt(d.minTaxJudgedTax)}원이 200만원을 넘어 면제 대신 100분의 85 감면`}</Text>
              </View>
            )}
            <View style={s.rowBg}><Text style={s.lbl}>감면 취득세</Text><Text style={s.valAccent}>{fmt(d.amount)}</Text></View>
            {(num(d.localEducationTaxReduction) ?? 0) > 0 && (
              <View style={s.row}><Text style={s.lbl}>감면되는 지방교육세</Text><Text style={s.val}>{fmt(d.localEducationTaxReduction)}</Text></View>
            )}
            {(num(d.ruralSpecialTaxReduction) ?? 0) > 0 && (
              <View style={s.rowLast}><Text style={s.lbl}>줄어드는 농어촌특별세(본세분)</Text><Text style={s.val}>{fmt(d.ruralSpecialTaxReduction)}</Text></View>
            )}
          </View>
          {stacked && num(stacked.amount) !== undefined && (
            <>
              <Text style={note}>{`함께 적용된 다른 감면 — ${str(stacked.label) ?? ""} (${ACQUISITION_REPLACEMENT.DUPLICATE_EXCLUSION_180} 단서): §74 감면 뒤 남은 세액 ${fmt(stacked.remainingTax)}원에 적용합니다.`}</Text>
              {str(stacked.formula) && <Text style={note}>{`산식: ${str(stacked.formula)}`}</Text>}
              <View style={s.table}>
                <View style={s.rowLast}><Text style={s.lbl}>{`${str(stacked.label) ?? "다른 감면"} 취득세 감면`}</Text><Text style={s.val}>{fmt(stacked.amount)}</Text></View>
              </View>
            </>
          )}
        </>
      ) : (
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
