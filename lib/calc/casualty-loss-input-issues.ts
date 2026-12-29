/**
 * 상속 재해손실공제(§23) 입력 검사 — ⑧(validateInheritanceTaxInput)과 ⑫(route Zod)가 같은 술어·문구를 쓴다.
 */
import { inheritanceAssetNames } from "@/lib/calc/inheritance-result-warnings";
import { casualtyLossDateMissing } from "@/lib/calc/inheritance-required-inputs";
import { extendedFilingDeadlineIsoFrom, inheritanceFilingMonths } from "@/lib/tax-engine/inheritance-gift-filing-era";
import { resolveEngineValuatedAmount } from "@/lib/tax-engine/property-valuation";
import type { CasualtyLossInput, EstateItem, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

/** 입력 중인 재산은 평가 함수가 예외를 던진다 — 평가 오류는 그 재산의 검사가 따로 알리므로 상한만 건너뛴다 */
function valuatedAmount(item: EstateItem, deathDate: string): number | undefined {
  try {
    return resolveEngineValuatedAmount(item, deathDate || undefined);
  } catch {
    return undefined;
  }
}

export interface CasualtyLossIssue {
  /** deductionInput.casualtyLoss 아래 경로 */
  path: (string | number)[];
  message: string;
  /** 재난 발생일이 신고기한 밖 — ⑧만 막는다. API 직접 호출은 엔진이 공제 0으로 계산한다 */
  outOfPeriod?: true;
}

export function casualtyLossIssues(
  loss: CasualtyLossInput | undefined,
  ctx: Pick<InheritanceTaxInput, "estateItems" | "deathDate" | "decedentType" | "foreignAddressHeir">,
): CasualtyLossIssue[] {
  // 비거주자는 공제하지 않는다(법 §23①) — 0원 공제에 입력을 요구하지 않고 결과가 알린다
  if (!loss || ctx.decedentType === "non_resident") return [];
  const out: CasualtyLossIssue[] = [];
  if (loss.items.length === 0)
    out.push({ path: ["items"], message: "재난으로 손실된 상속재산을 고르고 재해손실재산가액을 입력하세요. (§23 재해손실공제)" });

  const names = inheritanceAssetNames(ctx.estateItems);
  loss.items.forEach((row, i) => {
    const item = ctx.estateItems.find((e) => e.id === row.estateItemId);
    const name = names.get(row.estateItemId);
    if (!item) {
      out.push({ path: ["items", i, "estateItemId"], message: "재해손실공제에서 고른 재산이 상속재산에 없습니다. (§23 재해손실공제)" });
      return;
    }
    if (loss.items.findIndex((r) => r.estateItemId === row.estateItemId) !== i) {
      out.push({ path: ["items", i, "estateItemId"], message: `재해손실공제에 같은 재산(${name})을 두 번 넣었습니다.` });
      return;
    }
    if (!(row.lossValue > 0)) {
      out.push({ path: ["items", i, "lossValue"], message: `${name} — 재해손실재산가액을 입력하세요. (§23 재해손실공제)` });
      return;
    }
    if ((row.compensatedValue ?? 0) > row.lossValue)
      out.push({
        path: ["items", i, "compensatedValue"],
        message: `${name} — 보전가능금액이 재해손실재산가액을 초과합니다. 보전가능금액은 손실액 이하여야 합니다.`,
      });
    const value = valuatedAmount(item, ctx.deathDate);
    if (value !== undefined && row.lossValue > value)
      out.push({
        path: ["items", i, "lossValue"],
        message: `${name} — 재해손실재산가액 ${won(row.lossValue)}이 그 재산의 평가액 ${won(value)}보다 큽니다. 재난으로 손실된 상속재산의 가액을 입력하세요(복구비·재건축비가 아닙니다, 상증령 §20②).`,
      });
  });

  if (casualtyLossDateMissing(loss)) {
    out.push({ path: ["disasterDate"], message: "재난 발생일을 입력하세요. (§23 재해손실공제 — 신고기한 이내 재난)" });
  } else if (ctx.deathDate && loss.disasterDate) {
    const deadline = extendedFilingDeadlineIsoFrom(ctx.deathDate, inheritanceFilingMonths({ decedentType: ctx.decedentType, foreignAddressHeir: ctx.foreignAddressHeir }));
    if (loss.disasterDate < ctx.deathDate)
      out.push({ path: ["disasterDate"], message: "재난은 상속개시일 이후 발생해야 합니다. (§23 — 상속개시 후 신고기한 이내)", outOfPeriod: true });
    else if (loss.disasterDate > deadline)
      out.push({ path: ["disasterDate"], message: `§23 요건: 신고기한(${deadline}) 이내 발생한 재난이어야 합니다.`, outOfPeriod: true });
  }
  return out;
}
