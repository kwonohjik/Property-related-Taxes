/**
 * 증여이익 → 증여세 마법사 prefill payload 어댑터.
 * `gift-deemed-api.ts`가 800줄 정책을 넘어 분리(트리거 800 · 착지 ≤700).
 * import 경로 보존을 위해 `gift-deemed-api.ts`에서 re-export한다.
 */
import { boIdentityCarry } from "@/lib/calc/gift-deemed-bo-identity";
import { pickRcRecipient } from "@/lib/calc/gift-deemed-rc-form";
import { rcFormCarry, rcIdentityCarry } from "@/lib/calc/gift-deemed-rc-form";
import type { DeemedGiftAnyResult, SpecificCorpLimitCalc } from "@/lib/tax-engine/gift-deemed/types";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import { DEEMED_TYPE_META, type DeemedFormState } from "@/components/calc/deemed-gift/shared";
import type { FormState as GiftFormState } from "@/components/calc/gift-tax-form-shared";
import { getSec68ProvisoGiftFilingDueDates } from "@/lib/calc/inheritance-gift-filing-deadline";
import { getGiftFilingDueDates } from "@/lib/calc/inheritance-gift-filing-deadline";
import { deriveDonorRelation } from "@/lib/calc/prior-gift-donee-derive";
import { excessDividendDonor, isExcessDividendMinorDonee, toExcessDividendPriorGifts } from "@/lib/tax-engine/gift-deemed/excess-dividend-prior";
// ⚠️ `gift-deemed-api.ts`가 이 파일을 재수출하므로 순환이지만, 호출 시점에만 쓰여 ESM에서 안전하다.
import { buildDeemedGiftInput } from "@/lib/calc/gift-deemed-api";

/**
 * §47① 합산배제증여재산 플래그 — **모든 분기가 이 헬퍼를 통과해야 한다.**
 *
 * 🔴 종전에는 파일 맨 끝 일반 분기에서만 이 플래그를 붙였다. 그래서 그 앞에서 조기반환하는
 * 분기(§45의3 일감몰아주기 등)는 플래그를 통째로 잃었고, 엔진이 `aggregationExcluded: true`·
 * `aggExclClass: "deemed_profit"`를 올바로 내보내도 **소비되는 층에 도달하지 못했다**.
 * 증여세 본체가 §55①2호(증여의제이익 그대로) 대신 §55①4호 일반스트림으로 계산해
 * §53 증여재산공제를 붙이고 §47② 10년 합산 격리도 깨졌다.
 *
 * 지금은 §45의3만 이 플래그를 갖지만(§47① 열거는 §31①3호·§40①2·3호·§41의3·§41의5·
 * §42의3·§45·§45의2~§45의4 — **§45의5는 없다**), 나머지 분기도 같은 헬퍼를 통과시켜
 * 새 유형이 합산배제가 될 때 같은 누락이 재발하지 않게 한다(오늘은 전부 no-op).
 */
/**
 * §45의5② 한도를 마법사로 이관한다 — 종전에는 결과뷰에만 남아, 같은 사안에 두 개의 세액이 나왔다.
 * 「그 초과액은 없는 것으로 본다」는 세액 상한이므로 산출세액 단계에서 적용된다.
 * `basis`는 staleness 가드다 — 마법사에서 공제·가액이 달라지면 한도(㉠−㉡)가 낡은 값이 된다.
 */
function scTaxCap(gain: number, limitCalc: SpecificCorpLimitCalc | undefined) {
  if (!limitCalc) return {};
  return {
    deemedGiftTaxCap: {
      limitAmount: limitCalc.limitAmount,
      basis: { deemedGiftValue: gain, giftDeduction: limitCalc.giftDeductionApplied },
      // 앞 증여를 합산한 신고는 ㉠를 마법사가 다시 계산한다
      directGift: { value: limitCalc.directGiftValue, corpTaxShare: limitCalc.corpTaxShare },
    },
  } as const;
}

/**
 * 이관 항목 공통 플래그.
 *
 * 이 파일이 만드는 `giftItems` 항목 **9개 전부**가 이 헬퍼를 통과한다(1:1). 새 분기를
 * 추가할 때도 반드시 통과시킬 것 — 빠지면 그 유형만 부표1 ⑧에 01이 찍힌다.
 */
function deemedGiftItemFlags(result: DeemedGiftAnyResult) {
  return {
    // 여기 실리는 금액은 전부 「상증령」 법정 산식 산정액이다 — 매매거래가액이 아니다.
    isStatutoryFormulaValue: true as const,
    // 「상증법」§4의2⑥ 단서 면제 표지 — **엔진이 세운 유형만** 옮긴다.
    //   여기서 `true as const`로 일괄 부여하면 §33·§34·§43·§44·§45의2(열거 밖)까지 붙어
    //   화면이 「연대납부의무 없음」이라고 거짓 고지한다.
    ...(("donorJointLiabilityExempt" in result) && result.donorJointLiabilityExempt
      ? { isJointLiabilityExemptGift: true as const }
      : {}),
    ...(("aggregationExcluded" in result) && result.aggregationExcluded
      ? {
          isAggregationExcludedGift: true as const,
          ...(result.aggExclClass ? { aggregationExcludedClass: result.aggExclClass } : {}),
        }
      : {}),
  };
}

/**
 * 증여이익 → 증여세 마법사 prefill payload (sessionStorage "giftTaxResumeInput").
 * 산정된 증여재산가액을 category:"other" 단일 항목(이미 평가된 금액)으로 주입.
 */
/**
 * §68① 단서 기한을 이관 payload에 싣는다 (SC-K·RC-P).
 *
 * §45의3은 증여시기 자체가 「수혜법인의 해당 사업연도 종료일」이므로(§45의3③) `giftDate`가
 * 곧 사업연도 종료일이다 — 추가 입력 없이 파생된다.
 * §45의5의 증여일은 「거래한 날」(§45의5①)이라 사업연도와 무관하다 — 별도 입력을 쓴다.
 *
 * ⚠️ 파생하지 못하면 **`statutoryDeadline`을 넣지 않는다**. 본문 기한으로 되메우면
 *    3개월 이른 값이 조용히 §48②2호 감면 구간을 가른다(자동 fallback 금지).
 *    `filingDeadlineBasis`는 그래도 실어 보낸다 — 마법사 ⑧이 「이 건은 단서다」를 알아야
 *    공란을 막을 수 있다.
 */
function sec68ProvisoFields(
  form: DeemedFormState,
): Pick<GiftFormState, "statutoryDeadline" | "filingDeadlineBasis"> {
  const fye = form.type === "related_corp" || form.type === "business_opportunity" ? form.giftDate : form.scCorpFiscalYearEndDate;
  const due = getSec68ProvisoGiftFilingDueDates(fye, form.corpHonestFilingConfirm);
  return {
    filingDeadlineBasis: "sec68_1_proviso",
    ...(due ? { statutoryDeadline: due.filing } : {}),
  };
}

/**
 * `GIFT.LISTING_GAIN_SETTLEMENT_FILING`(§68① 단서 전단) — §41의3·§41의5 정산 신고기한은 「정산기준일이 속하는 달의 말일부터 3개월이 되는 날」.
 * 정산기준일은 엔진 판정 echo(`listingGainJudgment.settlement.date` — `deriveSettlementDate`)만 쓴다.
 * echo가 없으면(판정 날짜 없이 계산한 결과) 기한을 싣지 않는다 — 증여일 기준 본문 기한으로 되메우지 않는다.
 * 마법사 `giftDate`는 주식을 증여받거나 취득한 날 그대로다(대법원 2015두3096 — 납세의무 성립시기는 증여·취득 시).
 */
function listingGainDeadlineFields(
  result: DeemedGiftAnyResult,
): Pick<GiftFormState, "statutoryDeadline" | "filingDeadlineBasis"> {
  if (result.type !== "listing_gain" || !("listingGainJudgment" in result)) return {};
  const settlementDate = result.listingGainJudgment?.settlement.date;
  const due = settlementDate ? getGiftFilingDueDates(settlementDate) : undefined;
  return due ? { filingDeadlineBasis: "sec68_1_proviso", statutoryDeadline: due.filing } : {};
}

/**
 * 「상증법」§53은 「거주자가 **다음 각 호의 어느 하나에 해당하는 사람으로부터** 증여를 받은
 * 경우에는 …」이라는 **한정 열거 요건규정**이다. §39·§39의2·§39의3의 증여자는 신주인수권을
 * 포기한 주주·감자 주주·현물출자자 등이라 **수증자의 직계존속인 경우가 오히려 예외**다.
 *
 * 그런데 종전에는 어느 분기도 `donor`를 싣지 않아 마법사가 `INITIAL_FORM.donor = "father"`를
 * 그대로 들고 §53 제2호 5천만원 공제를 적용했다(실측 −3,880,000). ⑧에 차단 게이트는
 * **이미 있었지만**(`gift-tax-form-validate.ts` 「증여자를 선택하세요.」) 기본값이 「선택 완료
 * 상태」라 도달하지 못했다.
 *
 * ⇒ 관계를 **아는 분기는 그 값을**, 모르는 분기는 `""`(미선택)을 싣는다.
 *   🚫 기본값 되메움 금지 — 틀린 공제가 조용히 붙는 것보다 차단이 낫다.
 *   ⚠️ `undefined`는 쓸 수 없다. 이관 경로가 `JSON.stringify` → sessionStorage → `JSON.parse`라
 *      값이 `undefined`인 키는 **삭제**되고 병합 후 `"father"`가 그대로 남는다(실측).
 *   ⚠️ `donor`와 `donorRelation`을 함께 실을 때는 반드시 **같은 값에서 파생**시킨다 —
 *      어긋나면 `prior-gift-lookup.ts`가 이력에서 둘을 각각 읽어 불일치가 이월된다.
 */
/** 구 §41의2② — 2020.12.31. 이전 배당의 과세분은 소득세 상당액을 마법사 산출세액에서 공제해야 한다 */
function excessDividendCarry(result: DeemedGiftAnyResult) {
  if (result.type !== "excess_dividend" || !result.applied) return {};
  const d = result.excessDividendDetail;
  if (!d?.legacyCredit) return {};
  return {
    excessDividendIncomeTaxCredit: {
      amount: d.incomeTaxEquivalent,
      basis: { deemedGiftValue: result.deemedGiftValue },
    },
  };
}

/**
 * 10년 합산한 사전증여는 마법사로도 넘긴다 — 안 넘기면 마법사가 합산 없이 다시 계산한다(구법은 ③ 판정까지).
 * 증여자·공제 기사용액은 합산과 같은 화면 입력에서 파생시킨다.
 *
 * 관계를 골랐으면(④가 giftTaxContext를 만드는 조건) 사전증여 행이 없어도 증여자·기사용 공제를 넘긴다 —
 * 기사용 공제 칸은 관계만 고르면 보인다. 종전에는 사전증여 행이 있을 때만 넘겨 마법사가 §53 한도를
 * 다시 공제했다(2026-12-06 초과배당 형제 축 리뷰 ED-1).
 */
function excessDividendPriorFields(form: DeemedFormState, result: DeemedGiftAnyResult) {
  if (result.type !== "excess_dividend") return {};
  const input = buildDeemedGiftInput(form);
  const context = input.type === "excess_dividend" ? input.giftTaxContext : undefined;
  if (!context) return {};
  const donor = excessDividendDonor(context);
  const isMinorDonee = isExcessDividendMinorDonee(context);
  return {
    donor,
    donorRelation: deriveDonorRelation(donor, isMinorDonee),
    isMinorDonee,
    ...(context.priorGifts?.length ? { priorGifts: toExcessDividendPriorGifts(context) } : {}),
    priorUsedDeduction: form.edPriorDeductionApplied,
  };
}

/** §41의2 계산 대상 수증자 표시명 — 수증자가 여럿일 때만(1명이면 항목명이 종전 그대로) */
function edTargetName(result: DeemedGiftAnyResult): string | undefined {
  if (result.type !== "excess_dividend") return undefined;
  const d = result.excessDividendDetail;
  if (!d?.donees || d.donees.length < 2) return undefined;
  return d.donees.find((x) => x.id === d.targetDoneeId)?.name;
}

/**
 * 증여이익 → 증여세 마법사 prefill. 이관 항목 **전부**에 출처(`deemedSource`)를 붙인다(#100).
 *
 * 분기가 9개라 분기마다 붙이면 하나를 빠뜨린다 — 출구 한 곳에서 붙인다(`deemedGiftItemFlags`와 같은 취지).
 * `sourceCalculationId`는 자동저장된 증여이익 record id(R12)다 — 저장 전이면 넘기지 않는다.
 */
export function buildGiftWizardPrefill(
  form: DeemedFormState,
  result: DeemedGiftAnyResult,
  sourceCalculationId?: string,
): Partial<GiftFormState> {
  const prefill = buildPrefillCore(form, result);
  if (!prefill.giftItems?.length) return prefill;
  const deemedSource = {
    type: result.type,
    input: buildDeemedGiftInput(form) as unknown as Record<string, unknown>,
    ...(sourceCalculationId ? { sourceCalculationId } : {}),
  };
  return { ...prefill, giftItems: prefill.giftItems.map((item) => ({ ...item, deemedSource })) };
}

function buildPrefillCore(
  form: DeemedFormState,
  result: DeemedGiftAnyResult,
): Partial<GiftFormState> {
  // 증자 cap-table — 수증자는 **각자 독립 납세의무자**다.
  //   「상증법」§4의2① 「… 증여재산에 대하여 **수증자가** … 증여세를 납부할 의무가 있다」 ·
  //   §68① 「증여받은 날이 속하는 달의 말일부터 3개월 이내에 … 신고하여야 한다」
  //   ⇒ 마법사 세션 1개 = 신고 1건이므로 **선택된 1명만** 이관한다.
  //   종전에는 `perBeneficiary` 전원을 한 세션의 `giftItems`로 합산해 누진구간이 올라가고
  //   §53 공제가 1회만 적용됐다(실측 +24,250,000). 형제 4개 분기(§39의2 감자·§39의3 고가·
  //   §45의3·§45의5)는 이미 같은 처리를 받고 있었고 이 분기만 비대칭이었다.
  if ("perBeneficiary" in result) {
    const nameById = new Map(result.byShareholder.map((b) => [b.id, b.name]));
    const taxable = result.perBeneficiary.filter((b) => b.total > 0);
    const selected = taxable[form.ciAllocSelectedDoneeIndex] ?? taxable[0];
    if (!selected) return { giftDate: form.giftDate, donor: "", giftItems: [] };
    return {
      giftDate: form.giftDate,
      donor: "",
      giftItems: [
        {
          id: `deemed-ci-alloc-${selected.beneficiaryId}`,
          category: "other" as const,
          name: `${(nameById.get(selected.beneficiaryId) ?? "").trim() || "수증자"} 증자이익(§39)`,
          marketValue: selected.total,
          ...deemedGiftItemFlags(result),
        },
      ],
    };
  }

  const label = form.type ? DEEMED_TYPE_META[form.type].label : "증여이익";

  // §39의3 현물출자: contributionBreakdown 있으면 저가/고가별 prefill
  if (result.type === "contribution" && result.contributionBreakdown && result.contributionBreakdown.length > 0) {
    // M2 — 저가/고가 판정은 form.conCaseType 명시값으로. gross 대소비교 금지:
    //   고가 roster有도 gross(base) >= Σper-donee 성립 → gross 비교 시 오판.
    const isLow = form.conCaseType !== "high";

    if (isLow) {
      // 저가: N 증여자 → 동시증여 다건 prefill (§47, 조심2010서3741)
      const mainBreakdown = result.contributionBreakdown[0];
      const restBreakdowns = result.contributionBreakdown.slice(1);

      // 🚫 되메움 금지 — 종전 `?? "other_relative"`는 관계 미지정을 「기타친족」으로 조용히 확정했다.
      //    roster 경로는 ⑧(`gift-deemed-validate.ts` case "contribution" 「관계를 선택하세요」)이
      //    빈 값을 막는다. ⚠️ 그 규칙은 **3단계(2026-09-26)에서 신설**됐다 — 종전 주석은 §45의4
      //    주주 roster(같은 파일 `:562`)의 규칙을 §39의3 roster의 것으로 잘못 인용하고 있었고,
      //    실제로는 아래 필터가 관계 없는 행을 **조용히 버렸다**(실측 −1,940,000 과소과세).
      const known = (r?: GiftDonorRelation) => (r ? r : undefined);
      const mainDonor = known(mainBreakdown.relation);

      const simultaneousGifts =
        restBreakdowns.length > 0
          ? restBreakdowns
              .filter((bd) => known(bd.relation) !== undefined)
              .map((bd) => ({
                donorRelation: deriveDonorRelation(bd.relation as GiftDonorRelation, false),
                taxableValue: String(bd.value),
              }))
          : undefined;

      return {
        giftDate: form.giftDate,
        // 관계를 모르면 미선택으로 넘겨 ⑧이 차단하게 둔다.
        donor: mainDonor ?? "",
        ...(mainDonor ? { donorRelation: deriveDonorRelation(mainDonor, false) } : {}),
        giftItems: [
          {
            id: `deemed-contribution-${mainBreakdown.party}`,
            category: "other" as const,
            name: `현물출자에 따른 이익 — ${mainBreakdown.party} 증여분`,
            marketValue: mainBreakdown.value,
            ...deemedGiftItemFlags(result),
          },
        ],
        simultaneousGifts,
      };
    }

    // 고가: 수증자는 **각자 독립 납세의무자**(동시증여 아님 — 동시증여는 동일 수증자 전제).
    //   마법사 세션 1개 = 신고 1건이므로 선택된 1명만 이관한다.
    //   선례와 동일: 감자 §39의2 `cdSelectedDoneeIndex` · 특정법인 §45의5 `scSelectedDoneeIndex`.
    // 기준금액(§29의3② 30%·3억) 미달 행은 value 0으로 남아 있다 — 신고 대상이 아니므로 제외.
    const taxableDonees = result.contributionBreakdown.filter((bd) => bd.value > 0);
    const selectedDonee = taxableDonees[form.conSelectedDoneeIndex] ?? taxableDonees[0];
    if (!selectedDonee) return { giftDate: form.giftDate, giftItems: [] };
    // 🚫 되메움 금지 — 종전 `?? "other"`는 관계 미지정을 「기타」로 확정해 §53 제4호를 붙였다.
    const doneeDonor = selectedDonee.relation || "";
    return {
      giftDate: form.giftDate,
      donor: doneeDonor,
      ...(doneeDonor ? { donorRelation: deriveDonorRelation(doneeDonor, false) } : {}),
      giftItems: [
        {
          id: `deemed-contribution-high-${selectedDonee.party}`,
          category: "other" as const,
          name: `현물출자에 따른 이익 — ${selectedDonee.party} 수증자분`,
          marketValue: selectedDonee.value,
          ...deemedGiftItemFlags(result),
        },
      ],
    };
  }

  // §45의3 일감몰아주기: 지배주주등은 **각자 독립 납세의무자**다 — §45의3①은 지배주주와
  // 그 친족이 이익을 「각각 증여받은 것으로 본다」고 한다. 마법사 세션 1개 = 신고 1건이므로
  // 선택된 1명만 이관한다(현물출자 고가 :75·감자 §39의2와 같은 취급).
  //
  // 🔴 종전에는 2번째 이후 수증자를 `simultaneousGifts`에 밀어 넣었다. 그 필드는
  //    §46①2호 「같은 공제그룹 **동시증여** 시 증여재산공제 한도 안분」 전용이고
  //    «동일 수증자 · 복수 증여자»를 전제한다(`deductions/gift-deductions.ts`).
  //    서로 다른 수증자를 넣으면 첫 수증자의 §53 공제가 잘못 안분되고, 나머지 수증자의
  //    증여세는 어차피 산출되지도 않는다. 같은 파일 :75~77이 이 함정을 주석으로 적고
  //    회피했는데 §45의3 분기만 그대로였다.
  if (result.type === "related_corp" && result.recipientBreakdown && result.recipientBreakdown.length > 0) {
    // 서식 카드(별지 제10호의3)와 같은 선택 함수 — «서식의 수증자 = 이관되는 수증자»
    const selected = pickRcRecipient(result.recipientBreakdown, form.rcSelectedDoneeIndex);
    if (!selected) return { giftDate: form.giftDate, donor: "" };
    return {
      giftDate: form.giftDate,
      ...sec68ProvisoFields(form),
      // §45의3의 증여자는 특수관계「법인」이라 §53 어느 호에도 해당하지 않는다.
      // §55①2호 스트림이라 증여재산공제가 적용되지 않으므로 이 값은 세액에 영향이 없다 —
      // 폼이 값을 요구하므로 종전 기본값을 유지한다. `donor`를 함께 실어 두 필드를
      // **같은 값에서 파생**시킨다(어긋나면 이력 조회가 둘을 각각 읽어 불일치가 이월된다).
      donor: "other_relative" as const,
      donorRelation: "other_relative" as const,
      giftItems: [
        {
          id: `deemed-rc-${selected.recipientName.trim() || "recipient"}`,
          category: "other" as const,
          name: `일감몰아주기 이익 — ${selected.recipientName.trim() || "지배주주등"}`,
          marketValue: selected.subtotal,
          ...deemedGiftItemFlags(result),
          // 표시 전용 — 별지 제10호의3서식(본표·부표5) echo. 계산에 쓰지 않고 요청 본문에서도 뗀다(`withoutRcForm`)
          ...rcFormCarry(result, selected),
          // 표시 전용 — 별지 제10호의3 인적사항·번호·유형 등(`withoutRcIdentity`가 요청 본문에서 뗀다)
          ...rcIdentityCarry(form),
        },
      ],
    };
  }

  // §45의5 특정법인과의 거래 — roster 모드. 지배주주등은 각자 독립 납세의무자다
  // (상증령 §34의5⑨ 「해당 지배주주등이 **각각** 직접 증여받은 것으로 볼 때의 증여세」).
  //
  // 🔴 종전에는 이 분기 자체가 없어 맨 끝 일반 분기로 떨어졌고, 그 값은
  //    `specific-corp.ts`의 `taxable.reduce((a, d) => a + d.gain, 0)` — **과세 수증자
  //    전원의 합계**였다. 증여세는 누진세율이라 합산 이관은 언제나 과다 산출된다.
  //    결과뷰는 `scSelectedDoneeIndex` 드롭다운으로 수증자를 고르게 해 놓고 prefill이
  //    그 선택을 무시하고 있었다.
  //
  // ※ §45의5는 §47① 합산배제 열거(§45의2~§45의4)에 **없다** → §55①4호 일반스트림이 맞다.
  // ※ `donorRelation`은 넣지 않는다 — roster의 `relation`이 «누구 기준» 관계인지 화면에
  //    명시돼 있지 않아(라벨이 그냥 「관계」다) §53 공제 관계를 여기서 단정할 수 없다.
  //    마법사에서 사용자가 고르게 둔다(자동 파생 금지 — 틀린 공제가 조용히 붙는 것보다 낫다).
  if (result.type === "specific_corp" && result.specificCorpMulti) {
    const taxable = result.specificCorpMulti.donees.filter((d) => d.isTaxable);
    const selected = taxable[form.scSelectedDoneeIndex] ?? taxable[0];
    if (!selected) return { giftDate: form.giftDate, donor: "", giftItems: [] };
    return {
      giftDate: form.giftDate,
      donor: "",
      ...sec68ProvisoFields(form),
      giftItems: [
        {
          id: `deemed-sc-${selected.name.trim() || "donee"}`,
          category: "other" as const,
          name: `특정법인과의 거래 이익 — ${selected.name.trim() || "지배주주등"}`,
          marketValue: selected.gain,
          ...scTaxCap(selected.gain, selected.limitCalc),
          ...deemedGiftItemFlags(result),
        },
      ],
    };
  }

  // §45의5 single(지분율 직접) 모드 — roster와 같은 한도를 싣는다(모드 parity).
  if (result.type === "specific_corp" && result.specificCorpLimit) {
    return {
      giftDate: form.giftDate,
      donor: "",
      ...sec68ProvisoFields(form),
      giftItems: [
        {
          id: "deemed-specific_corp",
          category: "other" as const,
          name: "특정법인과의 거래 이익 증여이익",
          marketValue: result.deemedGiftValue,
          ...scTaxCap(result.deemedGiftValue, result.specificCorpLimit),
          ...deemedGiftItemFlags(result),
        },
      ],
    };
  }

  // 합병 매트릭스(§38): 과대평가법인 대주주등이 **각자** 수증자다 → 선택된 1명의 순이익만 이관.
  //   종전에는 아래 기본 분기로 떨어져 과세 수증자 전원 합계(deemedGiftValue)를 한 항목에 실었다
  //   (교재 사례2 실측 1,000,000,000 = 갑 400,000,000 + 병 600,000,000). 단일 모드(mergerMatrix 없음)는
  //   수증자가 한 묶음이라 종전 그대로 기본 분기다.
  if (result.type === "merger" && result.mergerMatrix) {
    const taxable = result.mergerMatrix.recipients.filter((r) => r.applied);
    const selected = taxable[form.mrgSelectedDoneeIndex] ?? taxable[0];
    if (!selected) return { giftDate: form.giftDate, donor: "", giftItems: [] };
    return {
      giftDate: form.giftDate,
      donor: "",
      giftItems: [
        {
          id: `deemed-merger-${selected.id}`,
          category: "other",
          name: `합병에 따른 이익 증여이익 (${selected.name.trim() || "수증자"})`,
          marketValue: selected.netGain,
          ...deemedGiftItemFlags(result),
        },
      ],
    };
  }

  // 감자 멀티(§39의2): 과세 수증자 여러 명 → 선택된 수증자의 total만 이관(수증자별 별도 신고).
  if (result.type === "capital_decrease" && result.capitalDecreaseMulti) {
    const taxable = result.capitalDecreaseMulti.donees.filter((d) => d.isTaxable);
    const selected = taxable[form.cdSelectedDoneeIndex] ?? taxable[0];
    if (!selected) return { giftDate: form.giftDate, donor: "", giftItems: [] };
    return {
      giftDate: form.giftDate,
      donor: "",
      giftItems: [
        {
          id: `deemed-capital_decrease-${selected.name}`,
          category: "other",
          name: `감자에 따른 이익 증여이익 (${selected.name})`,
          marketValue: selected.total,
          ...deemedGiftItemFlags(result),
        },
      ],
    };
  }

  // 신탁이익(§33): 원본권·수익권 별개 증여시기 → subGifts를 항목 분리 이관.
  // 마법사 giftDate는 단일이므로 수익권 증여시기 우선(원본권 증여시기가 다르면 별도 신고 — 결과뷰 안내).
  if (result.type === "trust_benefit" && result.subGifts && result.subGifts.length > 0) {
    const RIGHT_LABEL = { principal: "원본권", income: "수익권" } as const;
    return {
      giftDate: form.tbIncomeGiftDate || form.tbPrincipalGiftDate || form.giftDate,
      donor: "",
      giftItems: result.subGifts.map((sg) => ({
        id: `deemed-trust-${sg.right}`,
        category: "other" as const,
        name: `신탁이익(${RIGHT_LABEL[sg.right]}) 증여이익`,
        marketValue: sg.value,
        ...deemedGiftItemFlags(result),
      })),
    };
  }

  return {
    giftDate: form.giftDate,
    donor: "",
    // §45의3·§45의5가 위 분기를 타지 못한 경우(결과 형태가 달라 조기 반환이 안 된 경우)에도
    // 단서 표지는 반드시 실어 보낸다 — 표지가 빠지면 마법사가 본문 기한으로 조용히 넘어간다.
    ...(result.type === "related_corp" || result.type === "specific_corp" || result.type === "business_opportunity"
      ? sec68ProvisoFields(form)
      : {}),
    ...listingGainDeadlineFields(result),
    ...excessDividendPriorFields(form, result),
    giftItems: [
      {
        id: `deemed-${result.type}`,
        category: "other",
        // §41의2는 특수관계인 1인 단위 — 결과가 **누구의** 증여이익인지 항목명에 싣는다
        name: `${label} 증여이익${edTargetName(result) ? ` (${edTargetName(result)})` : ""}`,
        marketValue: result.deemedGiftValue,
        ...excessDividendCarry(result),
        // 별지 제10호의4서식 표시용 echo — 증여세 결과 화면이 당초 신고 세액 칸을 채운다(표시 전용, API로 가면 strip)
        ...(result.type === "business_opportunity" && result.businessOpportunityDetail
          ? { businessOpportunityDetail: result.businessOpportunityDetail, ...boIdentityCarry(form) }
          : {}),
        // §47① 합산배제증여재산(§41의3·§41의5 등) → 본세 §55① 호별 스트림. 비합산배제 deemed는 undefined.
        //   aggExclClass: 명의신탁(1호)·일감몰아주기(2호)는 3천만 공제 없음, 그 외(3호)는 3천만 공제. (H-40·G-4)
        ...deemedGiftItemFlags(result),
      },
    ],
  };
}
