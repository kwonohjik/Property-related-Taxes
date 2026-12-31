/**
 * 상속세 비과세·과세가액 불산입 입력 검증 (inheritance-validate.ts에서 800줄 정책 분리, 2026-06-09).
 *  - validateExemptionAreaInput: 금양임야·묘토 면적 입력 (상증령 §8③)
 *  - validateExemptionItemAllocations: 협의분할 합계 (작업4)
 *  - exemptionOverEstateIssue: 비과세·불산입 인정액 합 > 상속재산가액 (부표 1 Q4)
 *  - exemptRecipientUnassignedIssue: 상속인이 아닌 곳이 재산을 받았는데 비과세·불산입 항목의 받은 사람 미선택 (N-07)
 *  - exemptOverReceivedIssue: 협의분할로 배분한 비과세·불산입이 그 사람이 받은 재산보다 큼
 */

import type { ExemptionCheckedItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import { valuateEstateForCheck } from "./inheritance-estate-ceiling";
import type { EstateCheckInput } from "./inheritance-estate-ceiling";
import { aggregatePerHeirAmounts } from "@/lib/tax-engine/inheritance-per-heir-amounts";
import { findExemptionRuleById } from "@/lib/tax-engine/exemption-rules";
import { isForProfitCorporate, isInheritanceTaxPayer } from "@/lib/tax-engine/inheritance-gift-common";
import { statutoryHeirIds } from "@/lib/tax-engine/inheritance-legal-share";
import { relatedStockEra } from "@/lib/tax-engine/public-interest-stock-limit";
import { relatedStockTypeOptions } from "@/lib/tax-engine/public-interest-stock-limit";
import type { RelatedStockOpening } from "@/lib/tax-engine/public-interest-stock-limit";

/**
 * 금양임야·묘토 비과세 면적 입력 검증 (상증령 §8③1·2호).
 * 면적 한도 항목 선택 시 면적(claimedAreaM2) 미입력 차단 — 자동 0 fallback 금지.
 * UI(ExemptionChecklist)가 면적 입력 위젯을 제공하므로 validate 차단과 정합 (CLAUDE.md ⑧).
 */
export function validateExemptionAreaInput(
  exemptions: ExemptionCheckedItem[] | undefined,
): string | null {
  for (const it of exemptions ?? []) {
    if (
      (it.ruleId === "inh_forest_burial" || it.ruleId === "inh_grave_land") &&
      (it.claimedAreaM2 == null || it.claimedAreaM2 <= 0)
    ) {
      const name = it.ruleId === "inh_forest_burial" ? "금양임야" : "묘토";
      return `${name} 비과세를 선택한 경우 면적(㎡)을 입력해야 합니다. (면적 한도 판정에 필요)`;
    }
  }
  return null;
}

/**
 * §16② 비율이 상속개시일·신고기한으로 확정되지 않는 구간 — 주식을 출연받은 사업연도의 답이 있고
 * 고른 유형이 그 답의 시기여야 한다(법률 제17654호 부칙 §3·§5). 다른 시기는 남은 답을 읽지 않는다.
 * ⑧·⑫·단계 진행·화면 미리보기·사이드바가 같은 술어를 쓴다.
 */
export function relatedStockBusinessYearIssue(
  item: ExemptionCheckedItem,
  opening: RelatedStockOpening,
): string | null {
  if (item.ruleId !== "inh_public_interest" || item.publicInterestType == null) return null;
  if (relatedStockEra(opening) !== "transition") return null;
  if (item.relatedStockBusinessYear == null)
    return "공익법인 주식 한도(§16②): 주식을 출연받은 공익법인의 사업연도가 2021.1.1. 전에 시작했는지 선택하세요.";
  if (!relatedStockTypeOptions(opening, item.relatedStockBusinessYear).includes(item.publicInterestType))
    return "공익법인 주식 한도(§16②): 선택한 사업연도에 맞는 공익법인 유형을 고르세요.";
  return null;
}

/**
 * 갭5a — 공익법인 특수관계법인 주식 한도 자동계산 입력 검증 (§16②).
 * publicInterestType(유형 토글) 선택 시 발행총수·출연주식수·주당평가액 미입력 차단.
 * 부분 입력을 허용하면 전액 불산입으로 fallback되어 과소과세 → 차단(자동 fallback 금지, ⑧).
 * UI(RelatedStockLimitInput)가 토글 ON 시 입력 위젯을 제공하므로 validate 차단과 정합.
 */
export function validateRelatedStockInput(
  exemptions: ExemptionCheckedItem[] | undefined,
  opening: RelatedStockOpening,
): string | null {
  for (const it of exemptions ?? []) {
    if (it.ruleId !== "inh_public_interest" || it.publicInterestType == null) continue;
    const yearIssue = relatedStockBusinessYearIssue(it, opening);
    if (yearIssue) return yearIssue;
    if ((it.relatedStockTotalShares ?? 0) <= 0)
      return "공익법인 특수관계법인 주식 한도(§16②)를 적용하려면 발행주식총수등을 입력해야 합니다.";
    if ((it.relatedStockDonatedShares ?? 0) <= 0)
      return "공익법인 특수관계법인 주식 한도(§16②)를 적용하려면 출연 주식수를 입력해야 합니다.";
    if ((it.relatedStockValuePerShare ?? 0) <= 0)
      return "공익법인 특수관계법인 주식 한도(§16②)를 적용하려면 1주당 평가액을 입력해야 합니다.";
  }
  return null;
}

/**
 * 비과세 협의분할 합계 검증 (작업4). 입력 시 Σamount === claimedAmount 강제 (미입력=통과).
 * validateEstateItemAllocations 패턴 복제. UI(HeirAllocationInput)가 분배 위젯 제공 → validate 정합 (⑧).
 */
export function validateExemptionItemAllocations(
  item: ExemptionCheckedItem,
): string | null {
  if (!item.heirAllocations || item.heirAllocations.length === 0) {
    return null; // 분배 미입력은 허용 (법정상속분 자동 안분)
  }
  const name = findExemptionRuleById(item.ruleId)?.name ?? "비과세 항목";
  const sum = item.heirAllocations.reduce((s, a) => s + a.amount, 0);
  if (sum !== item.claimedAmount) {
    return `"${name}" 협의분할 합계 ${sum.toLocaleString("ko-KR")}원 ≠ 청구액 ${item.claimedAmount.toLocaleString("ko-KR")}원`;
  }
  return null;
}

/**
 * 비과세·과세가액 불산입 인정액 합(구 §12 2호 문화재 포함)이 상속재산가액(별지9호 부표1 ⑩)보다 큰 입력 — 계산 전에 차단.
 * 엔진은 합계를 상속재산가액으로 자르고(구 문화재는 그 뒤에 더한다) 과세가액 0으로 계산해, 부표1 ⑬~⑳에 상속재산보다 큰 금액이 남는다.
 * 금액은 엔진 STEP 1~2(`runEstateValuationSteps`)가 낸 값이다. ⑧·⑫·단계 진행이 같은 헬퍼를 쓴다(사용자 결정 2026-12-26).
 * 평가할 수 없는 재산이 있으면 null — 그 입력의 검증이 따로 알린다.
 */
export function exemptionOverEstateIssue(input: EstateCheckInput): string | null {
  if (!input.exemptions?.length) return null;
  const estate = valuateEstateForCheck(input);
  if (!estate) return null;
  const total = (estate.exemptionDetail?.itemResults ?? []).reduce((s, r) => s + r.exemptAmount, 0);
  if (total <= estate.grossEstateValue) return null;
  const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
  const legacy = estate.legacyCulturalNonTaxable.total;
  return (
    `비과세·과세가액 불산입 인정액 합계 ${won(total)}이 상속재산가액 ${won(estate.grossEstateValue)}보다 큽니다. ` +
    (legacy > 0 ? `합계에는 2022.12.31. 이전 개시분의 국가·시도지정문화재 비과세 ${won(legacy)}이 들어 있습니다. ` : "") +
    "비과세·불산입으로 넣은 재산이 상속재산에도 입력됐는지와 금액을 확인하세요."
  );
}

/**
 * 비과세 항목의 「협의분할」로 한 사람에게 배분한 금액이 그 사람이 받은 재산(본래·추정)보다 큰 입력.
 * 그대로 계산하면 과세가액 상당액이 0에서 잘려 상속인별 합계가 과세가액과 어긋난다. 채무·장례비가 받은 재산보다 큰
 * 것은 정상이라 빼고 본다. 협의분할을 켜지 않은 항목(법정상속분)은 보지 않는다 — 받은 재산이 없는 상속인이 있어도
 * 정상 입력이고, 음수 몫은 결과 고지(negative-net-share-note)가 알린다.
 * 받은 재산이 법정상속분이면 끝수가 몇 원 어긋날 수 있어 (재산 수 + 사람 수)원까지는 넘어가지 않은 것으로 본다.
 * 합계가 상속재산가액을 넘는 입력은 `exemptionOverEstateIssue`가 맡는다. ⑧·⑫·단계 진행이 같은 헬퍼를 쓴다.
 */
export function exemptOverReceivedIssue(
  input: EstateCheckInput & Pick<InheritanceTaxInput, "heirs">,
): string | null {
  // 구 문화재 비과세는 그 재산의 배분을 그대로 써서 넘을 수 없다
  const typed = (input.exemptions ?? []).filter((x) => x.heirAllocations?.some((a) => a.amount > 0));
  if (!typed.length) return null;
  const estate = valuateEstateForCheck(input);
  if (!estate) return null;
  const exemptTotal = (estate.exemptionDetail?.itemResults ?? []).reduce((s, r) => s + r.exemptAmount, 0);
  if (exemptTotal <= 0 || exemptTotal > estate.grossEstateValue) return null;
  const heirs = input.heirs;
  const { received, presumed, exempt } = aggregatePerHeirAmounts({ ...input, exemptions: typed }, estate);
  const tolerance = input.estateItems.length + heirs.length;
  for (const h of heirs) {
    // 납부의무자가 아닌 사람의 배분은 `nonPayerAllocationIssues`가 맡는다
    if (!isForProfitCorporate(h) && !isInheritanceTaxPayer(h, heirs)) continue;
    const got = (received.get(h.id) ?? 0) + (presumed.get(h.id) ?? 0);
    const taken = (exempt.nonTaxableByHeir.get(h.id) ?? 0) + (exempt.notIncludedByHeir.get(h.id) ?? 0);
    if (taken - got <= tolerance) continue;
    const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
    return (
      `「${h.name?.trim() || "이름 없는 상속인"}」 몫의 비과세·불산입 ${won(taken)}이 받은 재산 ${won(got)}보다 큽니다. ` +
      "비과세 항목의 「협의분할」에서 받은 사람과 금액을 맞추세요."
    );
  }
  return null;
}

/** 받는 곳이 법률상 단체·기금인 항목 (§12 1·4·5호 · §16 · §17) — 화면에서 단체는 「법인」 카드다 */
const ORGANIZATION_RECIPIENT_RULE_IDS: ReadonlySet<string> = new Set([
  "inh_state_bequest",
  "inh_political_party",
  "inh_welfare_fund_bequest",
  "inh_public_interest",
  "inh_public_trust",
]);

/** §12 6호 — 「불우한 자를 돕기 위하여 유증한 재산」(상증령 §8⑤)은 받는 사람이 개인(수유자)일 수 있다 */
const DISASTER_RELIEF_RULE_ID = "inh_disaster_relief";

/**
 * 상속인이 아닌 곳이 재산을 받았는데 위 항목의 「협의분할」에서 받은 사람을 고르지 않은 입력 (N-07).
 * 그대로 계산하면 그 금액을 법정상속분으로 상속인에게 나눠, 받은 재산이 §24 1호에서 다시 빠진다
 * (제도46014-10995 「불산입하는 출연재산가액은 차감하지 아니하는 것」). 누가 받았는지는 추정하지 않고 고르게 한다.
 * 「영리법인 여부」는 기본이 켜짐이라 끄지 않은 공익재단도 걸리도록 영리법인 카드도 본다.
 * ⑧·⑫·단계 진행이 같은 술어를 쓴다.
 */
export function exemptRecipientUnassignedIssue(
  exemptions: readonly ExemptionCheckedItem[] | undefined,
  estateItems: readonly EstateItem[],
  heirs: readonly Heir[],
): string | null {
  const received = new Set(
    estateItems.flatMap((it) => (it.heirAllocations ?? []).filter((a) => a.amount > 0).map((a) => a.heirId)),
  );
  const statutory = statutoryHeirIds([...heirs]);
  for (const item of exemptions ?? []) {
    if (item.claimedAmount <= 0 || item.heirAllocations?.some((a) => a.amount > 0)) continue;
    const isRecipient = ORGANIZATION_RECIPIENT_RULE_IDS.has(item.ruleId)
      ? (h: Heir) => h.relation === "corporate"
      : item.ruleId === DISASTER_RELIEF_RULE_ID
        ? (h: Heir) => !statutory.has(h.id)
        : null;
    const recipient = isRecipient && heirs.find((h) => received.has(h.id) && isRecipient(h));
    if (!recipient) continue;
    const who = `「${recipient.name?.trim() || (recipient.relation === "corporate" ? "법인" : "수유자")}」`;
    const name = findExemptionRuleById(item.ruleId)?.name ?? "비과세 항목";
    return (
      `"${name}" 항목의 「협의분할」을 켜고 받은 사람을 고르세요. ${who}에 배분한 재산이 이 항목의 재산이면 받은 사람은 ${who}, ` +
      "아니면 그 재산을 받은 상속인입니다. 고르지 않으면 법정상속분으로 나눠, 이 항목의 재산이 상속공제 종합한도(§24 1호)에서 다시 빠질 수 있습니다." +
      (isForProfitCorporate(recipient)
        ? ` 공익법인 등 비영리법인인데 고를 수 없으면 1단계 ${who} 카드의 「영리법인 여부」를 끄세요.`
        : "")
    );
  }
  return null;
}

/**
 * 비과세·불산입 입력 전체 집계 검증 (면적 + 특수관계법인 주식 + 협의분할). 첫 오류 반환·없으면 null.
 * 메인 inheritance-validate.ts의 인라인 3블록을 단일 호출로 통합 (800줄 정책).
 */
export function validateAllExemptionInputs(
  exemptions: ExemptionCheckedItem[] | undefined,
  opening: RelatedStockOpening,
): string | null {
  const areaErr = validateExemptionAreaInput(exemptions);
  if (areaErr) return areaErr;
  const stockErr = validateRelatedStockInput(exemptions, opening);
  if (stockErr) return stockErr;
  for (const ex of exemptions ?? []) {
    const allocErr = validateExemptionItemAllocations(ex);
    if (allocErr) return allocErr;
  }
  return null;
}
