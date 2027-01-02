/**
 * 축 B(같은 주택 지분 분할) — 첫 카드가 배우자에게 증여받은 지분이고 그 증여 전부터 본인이 보유한 다른 지분이 있을 때의 거주기간 「확인 필요」 고지.
 *
 * 첫 카드의 「증여 전 동일세대 거주기간」은 개월 수뿐이라, 본인이 지분을 산 뒤의 거주인지 알 수 없는 부분은 그 지분에 더하지 않았다
 * (`primaryPriorResidenceForShare`). 그 부분을 더하면 표2 거주기간별 공제율이 커지는 지분에만 싣는다. 세액은 바꾸지 않는다.
 */
import { lthd2028EraOf } from "@/lib/tax-engine/data/lthd-2028-era";
import { resolveLthdAssetClass } from "@/lib/tax-engine/lthd-asset-class";
import { lthdRateAt } from "@/lib/tax-engine/lthd-rate";
import { calculateHoldingPeriod } from "@/lib/tax-engine/tax-utils";
import { earlierSharePrior } from "@/lib/api/transfer-tax-schema-household-refines";
import { isLthdTable2HoldingOnlyEra, table2ResidencePct } from "@/lib/tax-engine/data/lthd-table2-era";
import { spouseCarryoverRateResidence } from "@/lib/tax-engine/one-house/spouse-carryover-residence";
import type { AggregateTransferResult, TransferTaxItemInput } from "@/lib/tax-engine/types/transfer-aggregate.types";

type ShareFacts = Parameters<typeof earlierSharePrior>[0];

export function earlierShareResidenceNotices(
  companions: readonly (ShareFacts & { assetId: string; assetLabel?: string })[],
  primary: ShareFacts,
  items: readonly TransferTaxItemInput[],
  aggregated: Pick<AggregateTransferResult, "properties" | "warnings">,
): string[] {
  const out: string[] = [];
  for (const c of companions) {
    const { certain, possible } = earlierSharePrior(c, primary);
    const item = items.find((i) => i.propertyId === c.assetId);
    const p = aggregated.properties.find((x) => x.propertyId === c.assetId);
    if (possible <= certain || !item || !p || isLthdTable2HoldingOnlyEra(item.transferDate)) continue;
    // 종전 · 신축주택 거주를 카드마다 나눠 받은 재개발 지분은 첫 카드의 개월을 쓰지 않는다.
    if (item.redevelopment?.priorHouseResidenceMonths !== undefined || item.redevelopment?.newHouseResidenceMonths !== undefined) continue;
    // 거주기간이 공제율에 닿는 지분만 — 전액 비과세 · (2027년까지) 2주택 이상 과세면 닿지 않는다. 2028.1.1.부터는 주택 표1도 거주율을 본다.
    const oneHouse = p.isPartialExempt === true || p.rentalHousingApplied === true || (item.isOneHousehold && item.householdHousingCount === 1);
    const table1Era = !oneHouse && resolveLthdAssetClass(item) === "house" ? lthd2028EraOf(item.transferDate) : undefined;
    if (p.isExempt || (!table1Era && (!oneHouse || p.longTermHoldingDeduction <= 0))) continue;
    const pct = (months: number) =>
      table1Era
        ? lthdRateAt({ era: table1Era, table: "t1", holdingYears: calculateHoldingPeriod(item.acquisitionDate, item.transferDate).years, residenceYears: Math.floor(months / 12) }).totalPct
        : table2ResidencePct(Math.floor(months / 12), item.transferDate);
    // 이 지분도 배우자 이월과세를 적용했으면 공제율에는 이 지분의 증여 전 거주도 들어간다.
    const carriedOver = p.carryoverTaxationDetail?.adoptedScenario === "A" || p.rentalHousingExceptionDetail?.spouseCarryoverApplied === true;
    const own = item.residencePeriodMonths + ((carriedOver && item.carryoverTaxation && spouseCarryoverRateResidence(item, item.carryoverTaxation)?.building) || 0);
    if (pct(own + possible - certain) <= pct(own)) continue;
    out.push(
      `[${c.assetLabel || c.assetId}] 확인 필요: 첫 번째 카드(배우자에게 증여받은 지분)의 「증여 전 동일세대 거주기간」은 개월 수뿐이라 이 지분을 취득한 뒤의 거주인지 알 수 없습니다. ` +
        `${certain > 0 ? `확실한 ${certain}개월만 이 지분의 거주기간에 더했습니다` : "이 지분의 거주기간에는 더하지 않았습니다"}. ` +
        "첫 번째 카드의 증여 등기접수일보다 먼저 취득한 지분을 첫 번째 카드로 두고 거주 구간을 입력하면 지분마다 실제 거주기간으로 계산합니다.",
    );
  }
  return out;
}
