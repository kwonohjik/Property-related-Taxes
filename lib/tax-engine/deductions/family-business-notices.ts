/**
 * 가업상속공제(§18의2) 결과 고지 — 결과 화면 「주의 사항」·PDF·저장 결과에 함께 실린다(result.warnings).
 * 계산을 바꾸지 않는다. 법령에 직접 답이 없는 자리와, 입력이 없어 정한 기준을 알린다.
 */
import { calcMultipleFamilyBusinessDeduction, hasMediumRevenueWordingGap } from "./family-business";
import { deductsFamilyBusinessSecuredDebt, familyBusinessLeasedValue } from "./family-business-value";
import type { FamilyBusinessDeductionDetail } from "../types/inheritance-family-business.types";
import type { Heir, InheritanceTaxInput } from "../types/inheritance-gift.types";
import { usesPre2016FamilyBusinessNumbering } from "@/lib/tax-engine/deductions/family-business-article-refs";
import { inheritanceDeductionArticles } from "../data/inheritance-deduction-article";
import { INH } from "../legal-codes";

const RELATION: Record<Heir["relation"], string> = {
  spouse: "배우자",
  child: "자녀",
  lineal_ascendant: "직계존속",
  sibling: "형제자매",
  other: "기타",
  legatee: "수유자",
  corporate: "법인",
};

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

export function familyBusinessNotices(
  detail: FamilyBusinessDeductionDetail | undefined,
  input: Pick<InheritanceTaxInput, "heirs" | "deductionInput" | "decedentType" | "preGiftsWithin10Years" | "deathDate" | "estateItems">,
): string[] {
  if (!detail || input.decedentType === "non_resident") return [];
  const out: string[] = [];
  const nameOf = (id: string | undefined) => {
    const h = input.heirs.find((x) => x.id === id);
    return h ? h.name?.trim() || RELATION[h.relation] : "가업상속인";
  };
  const share = detail.heirShare;
  const fb = input.deductionInput.familyBusiness;

  if (detail.eligible && share?.usedLegalShare && detail.manualValue === undefined) {
    out.push(
      `협의분할을 입력하지 않은 가업재산은 가업상속인의 법정상속분만 가업상속 재산가액에 넣었습니다(전체 ${won(share.grossValue)} 중 ${won(share.receivedValue)}). 상증령 §15⑤ 「가업상속인이 받거나 받을 상속재산의 가액」에서 나누지 않은 재산을 어떻게 보는지 직접 답한 해석례는 찾지 못했습니다(확인 필요). 가업상속인이 더 받으면 협의분할을 입력하세요.`,
    );
  }
  if (detail.eligible && share && detail.manualValue !== undefined && detail.manualValueAfterExclusion === undefined && share.grossValue > 0 && detail.manualValue > share.receivedValue) {
    out.push(
      `직접 입력한 가업상속재산가액 ${won(detail.manualValue)}이 가업으로 분류한 자산 중 가업상속인이 받은 몫 ${won(share.receivedValue)}보다 큽니다. 입력한 금액으로 계산했습니다 — 다른 상속인이 받은 가업재산은 공제 대상이 아닙니다(상증령 §15⑤).`,
    );
  }

  if (detail.eligible && !detail.usedDirectInput && detail.manualValue === undefined) {
    const excludedIds = new Set(detail.excludedEstateItemIds ?? []);
    const leasedItems = (input.estateItems ?? []).filter((i) => !excludedIds.has(i.id) && familyBusinessLeasedValue(i) > 0);
    const leased = leasedItems.reduce((sum, i) => sum + familyBusinessLeasedValue(i), 0);
    if (leased > 0) {
      const twice = deductsFamilyBusinessSecuredDebt(input.deathDate) && leasedItems.some((i) => (i.leaseDeposit ?? 0) > 0);
      out.push(
        `가업 자산의 임대 부분 ${won(leased)}은 가업상속 재산가액에서 뺐습니다(상증령 §15⑤1호 「가업에 직접 사용」). 한 건물을 임대 부분과 사용 부분으로 나누는 방법은 확인 필요입니다.${twice ? " 임대보증금은 담보채무로도 빼므로, 임대 부분에 딸린 보증금이 두 번 빠지는지도 확인 필요입니다." : ""}`,
      );
    }
  }

  const anyMedium = detail.enterpriseSize === "medium" || !!fb?.additionalFamilyBusinesses?.some((b) => b.enterpriseSize === "medium");
  if (!detail.usedDirectInput && anyMedium && hasMediumRevenueWordingGap(input.deathDate)) {
    out.push(
      `2017.1.1.~2.6. 상속 — 중견기업 매출 요건은 직전 3개 사업연도 평균 매출액(${INH.FAMILY_BUSINESS_DEDUCTION_PRE2023})으로 판정했습니다. 당시 시행 중이던 상증령은 직전 사업연도 매출액을 적고 있어 두 문언이 다릅니다(확인 필요).`,
    );
  }

  const guards = detail.mediumGuards ?? (detail.mediumGuard ? [detail.mediumGuard] : []);
  if (detail.mixedSizeGuard) {
    // 넘은 사람의 중견 몫이 없으면 뺀 것이 없다 — 「적용했다」가 아니라 판정 방식만 적는다
    const applied = guards.some((g) => g.exceeded && (g.mediumValue ?? g.familyBusinessValue) !== 0);
    out.push(
      applied
        ? "확인 필요 — 중소기업·중견기업 가업이 함께 있어 200% 배제를 중견기업 가업재산에만 적용했고, 가업상속재산 외의 상속재산에서는 두 가업의 재산을 모두 뺐습니다. 직접 다룬 해석례는 찾지 못했습니다."
        : "확인 필요 — 중소기업·중견기업 가업이 함께 있어 200% 판정의 가업상속재산 외의 상속재산에서 두 가업의 재산을 모두 뺐습니다(초과하면 중견기업 가업재산만 배제하는 방식입니다). 직접 다룬 해석례는 찾지 못했습니다.",
    );
  }
  for (const g of guards) {
    if (g.exceeded && detail.eligible && (g.mediumValue ?? g.familyBusinessValue) !== 0) {
      out.push(`${nameOf(g.heirId)} — 가업상속재산 외의 상속재산이 부담 상속세의 200%를 넘어 이 상속인이 받은 ${detail.mixedSizeGuard ? "중견기업 " : ""}가업재산은 공제하지 않았습니다(${inheritanceDeductionArticles(input.deathDate).mediumGuard}).`);
    }
    if (g.differsAfterGiftCredit) {
      out.push(
        `${nameOf(g.heirId)} — 중견기업 200% 판정에서 부담 상속세를 증여세액공제를 빼기 전 금액으로 보았습니다(별지 제1호서식 부표 1 「산출세액 중 가업상속인의 부담분」). 뺀 뒤 금액(상증령 §15⑦ 「납부할 의무가 있는 상속세액」)으로 보면 200%를 넘어 공제가 배제됩니다(확인 필요).`,
      );
    }
    if (g.differsWithoutNonBusiness) {
      out.push(
        `${nameOf(g.heirId)} — 중견기업 200% 판정에서 주식가액 중 사업무관자산 몫을 가업상속재산 외의 상속재산에 넣었습니다(상증령 §15⑥2호가 빼는 금액은 사업무관자산을 제외한 가액). 넣지 않으면 200%를 넘지 않습니다. 직접 다룬 해석례는 찾지 못했습니다(확인 필요).`,
      );
    }
  }

  // 가업외 상속재산·비교 세액의 구성 — 대표 가업상속인(guards[0])만 직접 입력 칸이 있다
  for (const [index, g] of guards.entries()) {
    const override = index === 0 ? " 다르게 판정하려면 「가업상속재산 외의 상속재산 (직접 입력)」에 금액을 넣으면 그 금액을 씁니다." : "";
    if (g.differsWithPresumed !== undefined) {
      out.push(
        `${nameOf(g.heirId)} — 중견기업 200% 판정의 가업상속재산 외의 상속재산에 추정상속재산 ${won(g.differsWithPresumed)}을 넣지 않았습니다. 넣으면 200%를 넘어 이 상속인의 중견기업 가업재산이 공제에서 빠집니다. 상증령 §15⑥의 상속재산에 추정상속재산이 드는지 직접 다룬 해석례는 찾지 못했습니다(확인 필요).${override}`,
      );
    }
    if (g.differsWithoutExempt !== undefined) {
      out.push(
        `${nameOf(g.heirId)} — 중견기업 200% 판정의 가업상속재산 외의 상속재산에서 비과세·과세가액 불산입 재산 ${won(g.differsWithoutExempt)}을 빼지 않았습니다. 빼면 200%를 넘지 않습니다. 상증령 §15⑥이 빼는 금액으로 적은 것은 채무와 가업상속 재산가액이며, 비과세·불산입 재산이 여기의 상속재산에 드는지 직접 다룬 해석례는 찾지 못했습니다(확인 필요).${override}`,
      );
    }
    if (g.surchargeExcluded) {
      out.push(
        `${nameOf(g.heirId)} — 중견기업 200% 판정의 비교 세액에 세대생략 할증(§27)을 넣지 않았습니다. 상증령 §15⑦은 「납부할 의무가 있는 상속세액」이라고 정하고 할증을 빼는 문언이 없으며, 직접 다룬 해석례는 찾지 못했습니다(확인 필요).`,
      );
    }
  }

  // 가액이 0원인 가업의 영위기간이 통합 한도를 정해 공제액이 달라졌는가 (상증칙 §5)
  const multi = detail.multipleBusinessDetail;
  if (detail.eligible && multi?.lineItems.some((l) => l.value === 0)) {
    const without = calcMultipleFamilyBusinessDeduction(multi.lineItems.filter((l) => l.value > 0), input.deathDate);
    if (without.totalDeduction !== multi.totalDeduction) {
      out.push(
        `둘 이상 가업의 통합 한도 ${won(multi.totalCap)}은 가업상속 재산가액이 0원인 가업의 영위기간으로 정해졌습니다. 상증칙 §5는 「해당 기업 중 계속하여 경영한 기간이 긴 기업」으로 정하며, 가액이 0원인 기업도 포함하는지 직접 답한 해석례는 찾지 못했습니다(확인 필요). 포함하지 않으면 공제액은 ${won(without.totalDeduction)}입니다.`,
      );
    }
  }

  if (detail.resolvedRequirements?.ceoFiveYearsDependsOnMethod) {
    out.push(
      "피상속인이 상속개시일 전 10년 중 5년 이상 재직했는지는 나누어 재직한 기간을 합쳐 판정했습니다. 합계가 5년과 며칠 차이라 개월로 세는지 날수로 세는지에 따라 결과가 달라질 수 있습니다. 합치는 방법을 정한 규정은 찾지 못했습니다(확인 필요).",
    );
  }
  if (detail.resolvedRequirements?.ceoFiveYearsDependsOnFirstDay) {
    out.push(
      "대표이사 재직 5년(확인 필요) — 상속개시일 전 10년 중 5년 이상 재직했는지는 재직한 기간의 첫날을 빼고 세어(민법 §157 초일 불산입) 미충족으로 판정했습니다. 첫날(10년 안에 취임했으면 취임일, 그 전에 취임했으면 10년 기간의 시작일)을 넣어 세면 5년이 되어 이 요건의 판정이 달라집니다. 대표이사 재직기간에 그 첫날을 넣는지 직접 다룬 해석례는 찾지 못했습니다. 넣어 판정하려면 피상속인 대표이사 재직 요건의 수동 보정에서 「충족」을 고를 수 있습니다.",
    );
  }
  if (detail.resolvedRequirements?.ceoHalfDependsOnUnit) {
    out.push(
      `피상속인의 대표이사 재직기간이 영위기간의 50% 이상인지를 달력(연·월)으로 세었습니다. 날수로 세면 결과가 반대로 나옵니다. ${usesPre2016FamilyBusinessNumbering(input.deathDate) ? "구 상증령 §15④1호가목" : "상증령 §15③1호나목1)"}의 단위를 직접 밝힌 해석례는 찾지 못했습니다(확인 필요).`,
    );
  }

  const special = (input.preGiftsWithin10Years ?? []).some((g) => g.specialTreatmentType === "family_business");
  if (special && fb && !detail.usedDirectInput && detail.manualValue === undefined) {
    out.push(
      "가업승계 증여세 과세특례를 받은 주식은 가업상속 재산가액에 넣지 않았습니다. 상속개시일 현재 조특령 §27의6⑨ 요건(가업상속 해당 · 처분이나 지분 감소 없이 가업 종사 또는 대표이사 재직)을 갖추면, 「증여한 주식가액 × 상속개시일 현재 사업관련자산 비율」을 상속받은 몫에 더해 가업상속재산가액 칸에 직접 넣으세요(사전-2023-법규재산-0769, 기획재정부 조세정책과-171).",
    );
  }
  return out;
}
