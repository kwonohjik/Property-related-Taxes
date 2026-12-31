"use client";

/** 영농 사후관리 — 「법인주식 처분」이 상증령 §16⑥6호 가·나목 중 어느 경우인지 (최대주주 유지 토글은 페이지) */
import { farmingDecreeText } from "@/lib/tax-engine/data/farming-decree-article";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import {
  FARMING_STOCK_GROUND_REQUIRED,
  farmingStockGroundNeedsProviso,
} from "@/lib/tax-engine/deductions/farming-post-mgmt";
import type { FarmingCorporateStockDisposalGround } from "@/lib/tax-engine/types/inheritance-farming.types";

/** description은 §15⑧3호 각 목의 단서·요건 */
const GROUND_OPTIONS: Array<{
  value: FarmingCorporateStockDisposalGround;
  label: string;
  description?: string;
}> = [
  { value: "payment_in_kind", label: "가목. 상속받은 주식의 물납", description: "법 §73에 따라 물납한 경우" },
  {
    value: "reorg_share_transfer",
    label: "나목. 합병·분할 등 조직변경에 따른 처분",
    description: "처분 후에도 상속인이 합병법인 또는 분할신설법인 등 조직변경에 따른 법인의 최대주주등에 해당하는 경우에 한한다",
  },
  {
    value: "third_party_dilution",
    label: "나목. 유상증자 제3자 배정으로 지분율 하락",
    description: "상속인이 최대주주등에 해당하는 경우에 한한다 (특수관계인 외의 자에게 배정한 유상증자)",
  },
  {
    value: "heir_death_succession",
    label: "나목. 상속인 사망 (지위 승계)",
    description: "사망한 자의 상속인이 원래 상속인의 지위를 승계하여 가업에 종사하는 경우에 한한다",
  },
  { value: "state_donation_share", label: "나목. 국가·지방자치단체에 주식 증여" },
  {
    value: "listing_dilution",
    label: "나목. 상장요건을 갖추기 위한 지분 감소",
    description: "상속인이 최대주주등에 해당하는 경우에 한정한다",
  },
  {
    value: "uniform_capital_decrease",
    label: "나목. 무상 균등 감자",
    description: "주주 또는 출자자의 주식 및 출자지분의 비율에 따라서 무상으로 균등하게 감자하는 경우",
  },
  {
    value: "court_decision",
    label: "나목. 법원 결정에 따른 감자·출자전환",
    description: "「채무자 회생 및 파산에 관한 법률」에 따른 법원의 결정에 따라 무상으로 감자하거나 채무를 출자전환하는 경우",
  },
  { value: "not_applicable", label: "가·나목에 해당하지 않음 (일반 매각 등)" },
];

export function CorporateStockGroundFields({
  ground,
  onGroundChange,
  provisoMet,
  onProvisoMetChange,
  deathDate,
}: {
  /** 상속개시일 — 시행령 번호를 가른다 */
  deathDate?: string;
  ground: FarmingCorporateStockDisposalGround | "";
  onGroundChange: (next: FarmingCorporateStockDisposalGround) => void;
  provisoMet: boolean;
  onProvisoMetChange: (next: boolean) => void;
}) {
  return (
    <>
      <h3 className="text-xs font-semibold">어느 경우입니까 ({farmingDecreeText("§16⑥6호", deathDate)})</h3>
      <RadioCardGroup<FarmingCorporateStockDisposalGround | "">
        name="corporateStockDisposalGround"
        layout="stack"
        tone="emerald"
        value={ground}
        options={GROUND_OPTIONS}
        onChange={(v) => {
          if (v) onGroundChange(v);
        }}
      />
      {!ground && (
        <p className="text-xs text-rose-700 dark:text-rose-300" data-testid="fp-stock-ground-required">
          {FARMING_STOCK_GROUND_REQUIRED}
        </p>
      )}
      {farmingStockGroundNeedsProviso(ground) && (
        <ToggleCard
          tone="emerald"
          size="sm"
          title="다음 요건을 갖췄습니다"
          description={
            ground === "heir_death_succession"
              ? "사망한 자의 상속인이 원래 상속인의 지위를 승계하여 가업에 종사. 영농에서 「가업에 종사」를 읽는 방법은 확인 필요"
              : "주주 또는 출자자의 주식 및 출자지분의 비율에 따라서 무상으로 균등하게 감자"
          }
          checked={provisoMet}
          onCheckedChange={onProvisoMetChange}
          data-testid="fp-stock-ground-proviso"
        />
      )}
    </>
  );
}
