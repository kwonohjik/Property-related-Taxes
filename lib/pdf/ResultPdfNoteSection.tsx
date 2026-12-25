/**
 * 결과 PDF — 「계산 상세 주석」 섹션.
 *
 * 신고서 양식에는 항목명과 금액만 둔다(2026-12-18 사용자 요청 · 계획서 `filing-form-annotation-cleanup.plan.md` Q-4).
 * 신고서 섹션 안에 섞여 있던 ※ 줄(칸 주석·가격 조정·신축 가산세·매입분 등)을 이 섹션 하나로 모은다. 줄이 없으면 그리지 않는다.
 * 지방소득세 안내는 `localTaxOf`(결과 · 자산 · 정정 상세)에서 읽는다 — 정정 상세의 지방소득세 안내와, 가산세의 가정 중 이 결과에만 해당하는 문장이다.
 * 가산세의 공통 가정은 화면 고지에만 둔다.
 */
import { Text, View } from "@react-pdf/renderer";
import { C, s, type R } from "./ResultPdfPrimitives";
import { specificLocalPenaltyAssumptions, type LocalPenaltyDetails } from "@/lib/calc/local-income-penalty-notice";

export function PdfNoteSection({ lines, localTaxOf = [] }: { lines: readonly string[]; localTaxOf?: readonly unknown[] }) {
  const localPenalties = localTaxOf.map((r) => (r as R | undefined)?.localIncomePenalty) as LocalPenaltyDetails;
  const localTaxNotes = localTaxOf.flatMap((r) => (r as { localIncomeTaxNote?: string } | undefined)?.localIncomeTaxNote ?? []);
  const unique = [...new Set([...lines, ...localTaxNotes, ...specificLocalPenaltyAssumptions(localPenalties)].filter((l) => l.trim() !== ""))];
  if (unique.length === 0) return null;
  return (
    <>
      <Text style={s.sectionTitle}>계산 상세 주석</Text>
      <View>
        {unique.map((line, i) => (
          <Text key={i} style={{ fontSize: 7, color: C.muted, marginBottom: 2 }}>{`※ ${line}`}</Text>
        ))}
      </View>
    </>
  );
}
