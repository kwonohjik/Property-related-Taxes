"use client";

/**
 * CulturalHeritageSection — §74 지정문화유산 등 징수유예 자산-수준 토글.
 *
 * ToggleCard(emerald) + 4개호 RadioCardGroup. ON 시 culturalHeritageType 설정(기본 designated),
 * OFF 시 undefined. 3·4호 선택 시 담보 면제(§74⑤) 안내.
 * 징수유예세액은 엔진(calcCulturalHeritageDeferral)이 산정 — UI 자체 계산 없음.
 *
 * 정책: onUpdate 단방향(useEffect→store 미러링 0). 설계: inheritance-cultural-heritage-tax-deferral.ui.design.md
 */

import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { isLegacyNonTaxableCulturalHeritage } from "@/lib/tax-engine/inheritance-legacy-cultural-nontaxable";
import { EXEMPTION } from "@/lib/tax-engine/legal-codes";

type HeritageType = NonNullable<EstateItem["culturalHeritageType"]>;

/** 상속개시일 당시의 법 이름·용어 — 개시일이 없으면 현행 */
function heritageNaming(deathDate: string | undefined) {
  const old = !!deathDate && deathDate < EXEMPTION.HERITAGE_ACT_SPLIT_FROM;
  const hasModernAct = !deathDate || deathDate >= EXEMPTION.HERITAGE_ACT_MODERN_FROM;
  const acts = old
    ? [EXEMPTION.HERITAGE_ACT_OLD]
    : [
        EXEMPTION.HERITAGE_ACT_CULTURAL,
        EXEMPTION.HERITAGE_ACT_NATURAL,
        ...(hasModernAct ? [EXEMPTION.HERITAGE_ACT_MODERN] : []),
      ];
  return {
    term: old ? "문화재" : "문화유산",
    acts: acts.join("·"),
    naturalAct: old ? EXEMPTION.HERITAGE_ACT_OLD : EXEMPTION.HERITAGE_ACT_NATURAL,
  };
}

function heritageOptions({ term, naturalAct }: ReturnType<typeof heritageNaming>): {
  value: HeritageType;
  label: string;
  description: string;
}[] {
  return [
    {
      value: "heritage_data",
      label: `1호 — ${term}자료등`,
      description: `${term}자료·국가등록${term}·보호구역 토지`,
    },
    {
      value: "museum",
      label: "2호 — 박물관자료등",
      description: "박물관·미술관에 전시·보존 중인 재산 (사립은 공익법인등만)",
    },
    {
      value: "designated",
      label: `3호 — 국가지정${term}등`,
      description: `국가·시도지정${term}·보호구역 토지 (담보 면제 가능)`,
    },
    {
      value: "natural_monument",
      label: "4호 — 천연기념물등",
      description: `${naturalAct}에 따라 지정된 천연기념물·보호구역 토지 (담보 면제 가능)`,
    },
  ];
}

export interface CulturalHeritageSectionProps {
  item: EstateItem;
  onUpdate: (updated: EstateItem) => void;
  /** 상속개시일 — 2023.1.1. 전이면 3호·4호는 구 §12 2호 비과세 안내 (엔진과 같은 판정 헬퍼) */
  deathDate?: string;
}

export function CulturalHeritageSection({ item, onUpdate, deathDate }: CulturalHeritageSectionProps) {
  const type = item.culturalHeritageType;
  const isLegacyNonTaxable = isLegacyNonTaxableCulturalHeritage(item, deathDate);
  const naming = heritageNaming(deathDate);
  const isCollateralExemptible = !isLegacyNonTaxable && (type === "designated" || type === "natural_monument");

  return (
    <ToggleCard
      lawLinks="상증법"
      tone="emerald"
      title={`지정${naming.term} 등 (§74 징수유예 대상)`}
      description={`${naming.acts}에 따라 지정·등록된 ${naming.term} 등(1·3·4호)이 대상입니다. 2호는 ${EXEMPTION.HERITAGE_ACT_MUSEUM}에 따라 등록한 박물관자료·미술관자료입니다. 상속세 징수가 유예됩니다 (상증법 §74).`}
      checked={type !== undefined}
      onCheckedChange={(v) =>
        onUpdate({ ...item, culturalHeritageType: v ? "designated" : undefined })
      }
    >
      <p className="mb-1 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
        §74① 해당 호 <LawArticleModal legalBasis="상증법 §74" label="§74" />
      </p>
      <RadioCardGroup<HeritageType>
        name={`cultural-heritage-${item.id}`}
        layout="stack"
        tone="emerald"
        value={type ?? ""}
        onChange={(v) => onUpdate({ ...item, culturalHeritageType: v })}
        options={heritageOptions(naming)}
      />
      {isLegacyNonTaxable && (
        <ToneCard tone="amber" className="mt-2">
          <p data-testid={`cultural-heritage-legacy-nontaxable-${item.id}`} className="text-xs">
            2022.12.31. 이전 상속개시분의 국가지정·시도지정문화재(천연기념물 포함)는 징수유예가 아니라{" "}
            {EXEMPTION.INH_LEGACY_CULTURAL_NONTAXABLE} 비과세로 상속세 과세가액에서 뺍니다 (법률 제19195호 부칙 §6 경과조치).
          </p>
        </ToneCard>
      )}
      {isCollateralExemptible && (
        <div className="mt-2 rounded-md border border-sky-200 bg-sky-50/70 p-2 text-xs text-sky-800 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200">
          3·4호 재산은 담보 제공이 면제될 수 있습니다 (상증법 §74⑤). 세무서에 신청 시 확인하세요.
        </div>
      )}
    </ToggleCard>
  );
}
