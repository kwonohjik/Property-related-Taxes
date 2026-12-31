/**
 * 결과 PDF — 「계산 상세 주석」 섹션.
 *
 * 신고서 양식에는 항목명과 금액만 둔다(2026-12-18 사용자 요청 · 계획서 `filing-form-annotation-cleanup.plan.md` Q-4).
 * 신고서 섹션 안에 섞여 있던 ※ 줄(칸 주석·가격 조정·신축 가산세·매입분 등)을 이 섹션 하나로 모은다. 줄이 없으면 그리지 않는다.
 * 지방소득세 안내는 `localTaxOf`(결과 · 자산 · 정정 상세)에서 읽는다 — 정정 상세의 지방소득세 안내와, 가산세의 가정 중 이 결과에만 해당하는 문장이다.
 * 가산세의 공통 가정은 화면 고지에만 둔다.
 * `confirmLines`(「확인이 필요한 사항」에 실리는 문장)와 같은 줄은 자산 라벨이 달라도 빼 두 번 찍지 않는다.
 */
import { Text, View } from "@react-pdf/renderer";
import { C, s, type R } from "./ResultPdfPrimitives";
import { specificLocalPenaltyAssumptions, type LocalPenaltyDetails } from "@/lib/calc/local-income-penalty-notice";

/** 자산 라벨 접두(「[건물] 」)를 뗀 문장 — 고지와 주석은 라벨을 붙이는 자리가 서로 달라(일반건물 증여자 신축) 문장으로 견준다. */
const bare = (l: string): string => l.replace(/^\[[^\]]+\] /, "");

export function PdfNoteSection({ lines, localTaxOf = [], confirmLines = [] }: { lines: readonly string[]; localTaxOf?: readonly unknown[]; confirmLines?: readonly string[] }) {
  const localPenalties = localTaxOf.map((r) => (r as R | undefined)?.localIncomePenalty) as LocalPenaltyDetails;
  const localTaxNotes = localTaxOf.flatMap((r) => (r as { localIncomeTaxNote?: string } | undefined)?.localIncomeTaxNote ?? []);
  const confirmed = new Set(confirmLines.map(bare));
  const unique = [...new Set([...lines, ...localTaxNotes, ...specificLocalPenaltyAssumptions(localPenalties)].filter((l) => l.trim() !== "" && !confirmed.has(bare(l))))];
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
