/**
 * 결과 PDF — 「계산 상세 주석」 섹션.
 *
 * 신고서 양식에는 항목명과 금액만 둔다(2026-12-18 사용자 요청 · 계획서 `filing-form-annotation-cleanup.plan.md` Q-4).
 * 신고서 섹션 안에 섞여 있던 ※ 줄(칸 주석·가격 조정·신축 가산세·매입분 등)을 이 섹션 하나로 모은다. 줄이 없으면 그리지 않는다.
 */
import { Text, View } from "@react-pdf/renderer";
import { C, s } from "./ResultPdfPrimitives";

export function PdfNoteSection({ lines }: { lines: readonly string[] }) {
  const unique = [...new Set(lines.filter((l) => l.trim() !== ""))];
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
