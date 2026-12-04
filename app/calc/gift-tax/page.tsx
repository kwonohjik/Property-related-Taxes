import { GiftTaxForm } from "@/components/calc/GiftTaxForm";
import { ProfessionalClientGate } from "@/components/calc/ProfessionalClientGate";

/** 공제액은 증여일마다 다르다 — 검색 설명의 금액은 현행 기준임을 밝힌다 */
const DESCRIPTION =
  "증여세 자동 계산 — 증여일 기준 관계별 증여재산공제(현행 기준 배우자 6억·직계존속 5천만), 세대생략 할증(30%), 10년 합산 (상증법 §53~§58)";

export const metadata = {
  title: "증여세 계산기",
  description: DESCRIPTION,
  openGraph: {
    title: "증여세 계산기",
    description: DESCRIPTION,
    type: "website",
  },
};

export default function GiftTaxPage() {
  return (
    <ProfessionalClientGate>
      <div className="mx-auto max-w-2xl px-4 py-8">
        <div className="mb-6">
          <h1 className="text-2xl font-bold">증여세 계산기</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            증여재산 평가 → 관계별 공제 → 세액공제까지 자동 계산 (상증법 §31~§59)
          </p>
        </div>
        <GiftTaxForm />
      </div>
    </ProfessionalClientGate>
  );
}
