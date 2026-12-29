"use client";

/**
 * CohabitDeductionFields — 4단계 동거주택 상속공제(§23의2) 입력: 상속주택가액 · 담보채무 · 직접 입력 · 배율 초과 토지.
 * (Step4Deductions에서 분리 — 800줄 정책)
 */

import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { INH } from "@/lib/tax-engine/legal-codes";
import { TRANSFER } from "@/lib/tax-engine/legal-codes";
import { cohabitLeaseDepositNotice } from "@/lib/tax-engine/deductions/cohabit-notices";
import { isCohabitHouseItem } from "@/lib/tax-engine/deductions/inheritance-cohabit-helpers";
import { cohabitRateAndCap, deductsCohabitSecuredDebt } from "@/lib/tax-engine/deductions/inheritance-deduction-items";
import { AutoSuggestBadge } from "./AutoSuggestBadge";
import { CohabitAncillaryLandBlock } from "./CohabitAncillaryLandBlock";
import type { FormSet, FormState } from "./shared";
import type { Step4Autos } from "./steps";

interface Props {
  form: FormState;
  set: FormSet;
  auto: Step4Autos["cohabit"];
}

const autoText = (raw: string, auto: number) => (raw === "" && auto > 0 ? auto.toLocaleString("ko-KR") : raw);

export function CohabitDeductionFields({ form, set, auto }: Props) {
  const { rate, cap } = cohabitRateAndCap(form.deathDate || undefined);
  const max = cap > 0 ? `공제 최대 ${cap / 100_000_000}억` : "2009.1.1. 전 상속은 공제 없음";
  const showDebt =
    deductsCohabitSecuredDebt(form.deathDate || undefined) && (auto.isApplicable || form.cohabitSecuredDebt !== "");
  const showLease =
    deductsCohabitSecuredDebt(form.deathDate || undefined) && (auto.isApplicable || form.cohabitLeaseDeposit !== "");
  const house = form.estateItems.find(isCohabitHouseItem);
  const unclaimedDeposit =
    showLease && form.decedentType !== "non_resident" && form.cohabitLeaseDeposit === "" && parseAmount(form.cohabitDirectAmount) === 0
      ? (house?.leaseDeposit ?? 0)
      : 0;
  // 부수토지만 상속한 경우(조세정책과-1627) — 토지 카드는 동거주택으로 지정할 수 없어 직접 입력을 안내한다.
  // 2020.1.1. 하한은 공동보유 무주택 요건 완화의 적용 시기(법률 제16846호 부칙 제2조)다
  const showLandOnlyNotice =
    (form.deathDate ?? "") >= "2020-01-01" &&
    form.decedentType !== "non_resident" &&
    form.estateItems.some((i) => i.category === "real_estate_land") &&
    !house;
  return (
    <>
      <div className="space-y-2">
        <CurrencyInput
          label={`상속주택가액 (§23의2 · ${max})`}
          value={auto.isApplicable ? autoText(form.cohabitHouseStdPrice, auto.value) : form.cohabitHouseStdPrice}
          onChange={(v) => set({ cohabitHouseStdPrice: v })}
          hint={`자산 카드에서 주택을 '동거주택'으로 체크하면 그 주택의 상속재산 평가액(시가 → 기준시가 순)이 자동 도출됩니다. 공제율 ${Math.round(rate * 100)}%(상속개시일 기준).`}
          placeholder="자산 카드 동거주택 체크 또는 직접 입력"
        />
        <LawArticleModal legalBasis="상속세및증여세법 §23의2" label="§23의2 동거주택 상속공제" />
        <AutoSuggestBadge
          suggestion={auto}
          currentValue={form.cohabitHouseStdPrice}
          onApply={(v) => set({ cohabitHouseStdPrice: v })}
          label="상속주택가액"
        />
      </div>
      {showDebt && (
        <div data-testid="cohabit-secured-debt-field">
          <CurrencyInput
            label="담보된 피상속인의 채무액 (§23의2①)"
            value={autoText(form.cohabitSecuredDebt, auto.securedDebt)}
            onChange={(v) => set({ cohabitSecuredDebt: v })}
            hint="비우면 동거주택 카드의 「저당권 등에 의해 담보된 채권액」을 뺍니다(임대보증금은 들지 않습니다). 다른 사람의 빚을 위한 담보이면 0을, 다른 재산과 공동담보이면 이 주택 몫만 넣으세요."
          />
        </div>
      )}
      {showLease && (
        <div data-testid="cohabit-lease-deposit-field">
          <CurrencyInput
            label="차감할 임대보증금·전세금 (§23의2①)"
            value={form.cohabitLeaseDeposit}
            onChange={(v) => set({ cohabitLeaseDeposit: v })}
            hint="비우면 빼지 않습니다(자산 카드의 보증금을 자동으로 넣지 않습니다). 이 주택·부수토지에 담보된 피상속인의 채무로 본 금액만 넣으세요. 담보채무액 칸에 넣은 금액은 제외하고, 공동담보이면 이 주택 몫만 넣습니다. 직접 입력한 공제액에는 적용하지 않습니다."
          />
        </div>
      )}
      {unclaimedDeposit > 0 && (
        <ToneCard tone="amber">
          <p className="text-xs" data-testid="cohabit-lease-deposit-notice">
            {cohabitLeaseDepositNotice(house?.name, unclaimedDeposit)}
          </p>
        </ToneCard>
      )}
      {showLandOnlyNotice && (
        <ToneCard tone="amber" title="주택 부수토지만 상속받은 경우">
          <div className="space-y-1 text-xs" data-testid="cohabit-land-only-notice">
            <p>
              동거주택은 「주택」 카드에서만 지정할 수 있어 「토지」 카드의 부수토지는 자동으로 계산하지 않습니다. 다음을
              모두 갖추면 그 부수토지도 동거주택 상속공제 대상 주택에 포함된다는 해석이 있습니다(기획재정부
              조세정책과-1627, 2025.9.15.). ① 피상속인(거주자)이 주택 부수토지의 공유지분을 보유 ② 피상속인과{" "}
              {TRANSFER.ONE_HOUSEHOLD_STATUTE_88_6}의 1세대를 구성하는 직계비속이 그 주택과 나머지 부수토지 공유지분을
              보유 ③ 그 직계비속이 피상속인의 부수토지 공유지분을 상속 ④ 10년 이상 동거 등 {INH.COHABIT_DEDUCTION}의
              다른 요건 충족. 이 해석은 2025.9.15. 이후 결정·경정하는 분부터 적용됩니다.
            </p>
            <p>
              해당하면 아래 「동거주택공제 직접 입력」에, 그 직계비속이 상속받은 부수토지 지분의 평가액에서 그 주택·주택부수토지에
              담보된 피상속인의 채무액을 뺀 금액을 넣으세요. 주택 부수토지 면적 배율({TRANSFER.APPURTENANT_LAND_LIMIT})을 넘는
              토지 몫도 빼고 넣으세요. 이 칸은 채무와 배율 초과분을 따로 빼지 않고 입력값에 6억원 한도를 적용합니다.
            </p>
          </div>
        </ToneCard>
      )}
      <CurrencyInput
        label={`동거주택공제 직접 입력 (${max})`}
        value={form.cohabitDirectAmount}
        onChange={(v) => set({ cohabitDirectAmount: v })}
        hint="요건 판정 생략 모드 — 입력값 그대로 적용. 상속주택가액 입력보다 우선."
      />
      {/* G4 §23의2① 주택부수토지 면적한도 차감 */}
      <CohabitAncillaryLandBlock
        deathDate={form.deathDate || undefined}
        ancillaryLandArea={form.ancillaryLandArea}
        buildingFootprintArea={form.buildingFootprintArea}
        ancillaryLandRegion={form.ancillaryLandRegion}
        ancillaryLandStdPrice={form.ancillaryLandStdPrice}
        ancillaryBuildingStdPrice={form.ancillaryBuildingStdPrice}
        onChange={(patch) => set(patch)}
      />
    </>
  );
}
