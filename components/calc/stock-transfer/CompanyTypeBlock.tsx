"use client";

/**
 * CompanyTypeBlock — 회사 분류 (중소기업·중견기업·일반)
 *
 * Step 1 — 세율 분기 결정 (§104①11)
 * K-OTC 비과세 + 벤처기업 비과세도 여기서 관리.
 */

import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { STOCK } from "@/lib/tax-engine/legal-codes/stock";

interface CompanyTypeBlockProps {
  form: Pick<
    StockTransferFormData,
    | "isSmallMediumEnterprise"
    | "isMidsizeEnterprise"
    | "isListedSmallShareholder"
    | "isVentureCompany"
    | "isKOTCTrading"
    // K-OTC는 비상장 전용 시장이라 상장 여부로 안내가 갈린다 (자본시장법 §286①5호)
    | "marketType"
  >;
  onChange: (patch: Partial<StockTransferFormData>) => void;
}

type CompanyType = "sme" | "midsize" | "general";

function getCompanyType(
  isSmallMediumEnterprise: boolean,
  isMidsizeEnterprise: boolean
): CompanyType {
  if (isSmallMediumEnterprise) return "sme";
  if (isMidsizeEnterprise) return "midsize";
  return "general";
}

export function CompanyTypeBlock({ form, onChange }: CompanyTypeBlockProps) {
  const companyType = getCompanyType(form.isSmallMediumEnterprise, form.isMidsizeEnterprise);
  const isListedMarket =
    form.marketType === "kospi" || form.marketType === "kosdaq" || form.marketType === "konex";

  const handleTypeChange = (t: CompanyType) => {
    onChange({
      isSmallMediumEnterprise: t === "sme",
      isMidsizeEnterprise: t === "midsize",
    });
  };

  return (
    <FieldCard label="회사 규모" hint="법인세법·조세특례제한법 기준 (중소기업·중견기업·일반 대기업)">
      <RadioCardGroup
        name="companyType"
        value={companyType}
        onChange={(v) => handleTypeChange(v as CompanyType)}
        tone="sky"
        layout="inline"
        options={[
          { value: "sme", label: "중소기업", description: "중소기업기본법 기준" },
          { value: "midsize", label: "중견기업", description: "중견기업법 기준" },
          { value: "general", label: "일반기업", description: "대기업 포함" },
        ]}
      />

      {/*
        ATS·K-OTC 거래 토글 — **시장에 따라 갈래가 다르다**.

        조특법 §14①7호가 가리키는 「방법」은 증권거래세법 시행령 §1조의2① 이 정한
        「자본시장법 시행령 **§78 또는 §178①** 에 따른 기준」인데, 그 둘은 대상 시장이 갈린다:
          · **§78 ATS**(다자간매매체결회사) — 자본시장법 §8조의2⑤ 「**증권시장에 상장된 주권**」 ⇒ 상장 전용
          · **§178① K-OTC**(협회) — 자본시장법 §286①5호 「**상장되지 아니한 주권**의 장외매매거래」 ⇒ 비상장 전용

        ⇒ 시장 축과 1:1 이라 입력은 하나면 된다(「그 방법으로 거래했다」는 자기선언).
        라벨은 시장에 맞는 갈래를 적는다. 상장 ATS 거래는 조특법 §104의4가 증권시장 거래로 보므로
        벤처기업 여부와 관계없이 장내와 같다 — 켜면 아래 장내/장외 칸이 숨고 그 값은 쓰이지 않는다.
      */}
      <div className="mt-4">
        <div className="flex flex-wrap gap-1.5 mb-1">
          <LawArticleModal
            legalBasis={isListedMarket ? STOCK.TAX_SPECIAL_104_4_ATS : "소득세법 §94 ① 3호 나목"}
            label={isListedMarket ? "조특법§104의4" : "§94①3 나목 단서"}
          />
        </div>
        <ToggleCard
          checked={form.isKOTCTrading}
          onCheckedChange={(v) => onChange({ isKOTCTrading: v })}
          title={isListedMarket ? "ATS(다자간매매체결회사) 거래" : "K-OTC 거래"}
          description={
            isListedMarket
              ? "조특법 §104의4 — 다자간매매체결회사에서 거래한 상장주식은 증권시장에서 거래한 것으로 봅니다"
              : "§94①3 나목 단서 — 비상장 중소·중견 소액주주는 비과세 (자본시장법 시행령 §178①)"
          }
          tone="emerald"
        />
      </div>

      {/* 소액주주 여부 (K-OTC ON + 비상장 — 나목 단서 요건) */}
      {form.isKOTCTrading && !isListedMarket && (
        <div className="mt-3">
          <ToggleCard
            checked={form.isListedSmallShareholder}
            onCheckedChange={(v) => onChange({ isListedSmallShareholder: v })}
            title="소액주주 (대주주 아님)"
            description="K-OTC 중소·중견 소액주주 비과세 요건"
            tone="emerald"
          />
        </div>
      )}

      {/* 벤처기업 토글 (조특법 §14①7호 — K-OTC 벤처 비대주주 비과세) */}
      <div className="mt-3">
        <div className="flex flex-wrap gap-1.5 mb-1">
          <LawArticleModal legalBasis="조세특례제한법 §14 ① 7호" label="조특법§14①7호" />
        </div>
        <ToggleCard
          checked={form.isVentureCompany}
          onCheckedChange={(v) => onChange({ isVentureCompany: v })}
          title="벤처기업"
          description="조특법 §14①7호 — K-OTC 거래 벤처기업 소액주주 비과세"
          tone="emerald"
        />
      </div>
    </FieldCard>
  );
}
