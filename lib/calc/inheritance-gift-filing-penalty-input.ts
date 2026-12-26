/**
 * 폼 3-state → 엔진 가산세 입력 (④ 지점) — 상속·증여 **공용** (🔴 G-07 B1)
 *
 * ## 왜 공용인가
 *
 * 상속과 증여는 **3-state 의 표현이 다르다** — 증여는 `filingStatus` 단일 필드, 상속은
 * `isFiledOnTime`+`isUnfiled` 두 불린(§21① 단서 일괄공제 축이 이미 그 조합에 걸려 있어
 * 이름을 바꿀 수 없다). 그러나 **거기서 파생하는 규칙은 완전히 같다**:
 *
 * · `on_time` + 과소신고 아님 → 키 없음 (종전 payload 보존)
 * · `on_time` + 과소신고     → §47의3 축 (당초 신고세액 · §47의3④1호 적용제외)
 * · `late`                    → §47의2 + §48②2호 감면 (법정신고기한 필요)
 * · `none`                    → §47의2 (감면 없음 — 기한후신고가 아니다)
 *
 * 호출부는 **3-state 와 법정신고기한만** 넘긴다. 기한 파생은 세목마다 다르므로
 * (상속 §67①·§67④ / 증여 §68①) 이 파일이 하지 않는다.
 *
 * ## ⚠️ 이 파일의 존재 이유는 stale 누출 차단이다
 *
 * 3-state 를 바꿔도 앞서 입력한 「당초 신고세액」·「기한후신고일」이 payload 로 새면
 * 가산세 base·감면율이 **조용히** 움직인다(부동산 G-10이 정확히 이 누출이었다 —
 * 당초 신고세액 1억이 남아 base 가 1억 줄었다). 대상 밖 값은 여기서 **보내지 않는다**.
 * 게이트를 세목마다 복제하면 B2(부정행위)·B3(납부지연)가 양쪽을 건드릴 때 드리프트한다.
 */
import { parseAmount } from "@/lib/calc/number-parse";
import type {
  InheritanceGiftFilingStatus,
  InheritanceGiftPenaltyInput,
  UnderReportExclusion,
} from "@/lib/tax-engine/inheritance-gift-penalty";
import type { PenaltyReason } from "@/lib/tax-engine/transfer-tax-penalty";

/** 3-state 아래에 달리는 하위 입력 4칸 — 상속·증여 폼이 같은 이름으로 갖는다 */
export interface FilingPenaltyFormFields {
  /** 기한후신고일 — §48②2호 감면 구간 판정 (`late`에서만 의미) */
  lateFilingDate: string;
  /** 「결정할 것을 미리 알고」 제출 — §48②2호 괄호 배제 (`late`에서만 의미) */
  priorAssessmentNotified: boolean;
  /** 과소신고 여부 (`on_time`에서만 의미) */
  isUnderReported: boolean;
  /** 당초 신고세액 — §47의3① 「과소신고한 납부세액」 산정 base */
  originalFiledTax: string;
  /** §47의3④1호 적용제외 사유 — 있으면 과소신고가산세 0 */
  underReportExclusion: UnderReportExclusion | "";
  /** 적용제외 사유에 해당하는 과소신고 납부세액(§47의3④) — 빈 칸이면 전부. 상속 폼에만 있다 */
  underReportExclusionAmount?: string;
  /** 수정신고일 — §48②1호 감면 (과소신고에서만). 상속 폼에만 있다 */
  amendedFilingDate?: string;
  /** 「경정할 것을 미리 알고」 수정신고 — §48②1호 괄호 배제. 상속 폼에만 있다 */
  amendmentNotified?: boolean;
  /** 부정행위 유형 — §47의2①1호 40%(역외 60%) · §47의3①1호 가목 (🔴 B2) */
  penaltyReason: PenaltyReason;
  /** 부정행위로 인한 과소신고분 — §47의3①1호 가목 base. 빈 칸이면 전액 부정 (🔴 B2) */
  fraudulentPortion: string;
  /** 라목 단서 — 법인세 경정이 부정행위에 기인했는가 (🔴 B2) */
  corporateAdjustmentByFraud: boolean;
  /** 납부지연가산세를 계산할 것인가 (🔴 B3) — OFF 면 세 칸을 보내지 않는다 */
  applyLatePaymentPenalty: boolean;
  /** 미납·과소납부세액 — §47의4①1호 base (🔴 B3) */
  unpaidTax: string;
  /** 법정납부기한 `YYYY-MM-DD` — 상증법 §70① (🔴 B3) */
  paymentDeadline: string;
  /** 실제 납부일 `YYYY-MM-DD` (🔴 B3) */
  actualPaymentDate: string;
  /** §47의4③6호 — 기한 내 신고·납부 후 평가 경정 (🔴 B3) */
  paidOnTimeThenRevalued: boolean;
}

/**
 * ④ 납부지연 축(🔴 B3) — 「국세기본법」 §47의4.
 *
 * 🔑 **신고 상태와 독립이다.** §47의4①1호는 「법정납부기한까지 납부하지 아니한」 사실만
 *    요건으로 하므로 정기·정확 신고를 했어도 납부가 늦으면 붙는다 ⇒ 3-state 세 분기 모두에서
 *    같은 블록을 붙인다(부동산 Step6 도 납부지연을 신고 유형 게이트 **밖 형제**로 둔다).
 *
 * ⚠️ 금액·기한을 **파생하지 않는다** — 상증법 §70①은 연부연납·납부유예·물납 신청분을
 *    자진납부 대상에서 빼고 §70② 분납은 기한이 2개월 뒤다. 결정세액에서 유도하면 과대가 된다.
 */
function latePaymentPart(
  status: InheritanceGiftFilingStatus,
  fields: FilingPenaltyFormFields,
): Partial<InheritanceGiftPenaltyInput> {
  if (!fields.applyLatePaymentPenalty) return {};
  return {
    ...(fields.unpaidTax.trim() ? { unpaidTax: parseAmount(fields.unpaidTax) } : {}),
    ...(fields.paymentDeadline ? { paymentDeadline: fields.paymentDeadline } : {}),
    ...(fields.actualPaymentDate ? { actualPaymentDate: fields.actualPaymentDate } : {}),
    // §47의4③6호는 「신고한 자가 … 법정신고기한까지 납부한 경우」가 요건이라 정기신고에서만 성립한다.
    ...(status === "on_time" && fields.paidOnTimeThenRevalued ? { paidOnTimeThenRevalued: true } : {}),
  };
}

/**
 * ⑧ 납부지연 축 검증 — 상속·증여 **공용** (별건 정리 2026-09-11).
 *
 * ## 왜 「토글 ON」이 축인가
 *
 * `latePaymentPart`는 빈 칸이면 **키를 넣지 않고**(위 함수), 엔진은
 * `unpaidTax <= 0 || !paymentDeadline`이면 `LATE_PAYMENT_ZERO`를 돌려준다
 * (`inheritance-gift-penalty.ts`). 즉 토글을 켜고 칸을 비워 두면 **차단도 경고도 없이
 * 가산세가 0원**이 된다 — 「켰는데 안 잡힌다」.
 *
 * 종전 게이트는 **금액**이 축이었다(`unpaidTax > 0 && !paymentDeadline`). 그래서 미납액
 * 자체가 비면 아무 조건도 성립하지 않아 그대로 통과했다. 토글은 「계산하겠다」는 의사
 * 표시이므로, ON이면 두 칸을 **모두** 요구하는 것이 라벨과 동작의 1:1이다.
 *
 * ## 왜 공용 leaf 인가
 *
 * 상속의 ⑧(`validateInheritanceTaxInput`)은 **엔진 input**을 보는데 토글은 폼에만 있어
 * 그 층에서는 축이 보이지 않는다. 증여의 ⑧(`validateStep`)은 폼을 본다. 층이 서로 달라
 * 각자 적으면 문구·조건이 드리프트한다 — 이 파일의 ④ 게이팅을 공용으로 둔 것과 같은 이유다.
 *
 * ⚠️ 주식(`stock-transfer-tax-validate.ts`)에는 **이 축이 없다** — 토글 없이 칸이 항상
 *    떠 있고 hint 가 「0이면 납부지연가산세를 계산하지 않습니다」라고 명시한다(의도된 설계).
 *    양도는 결정세액에서 미납액을 파생하고 route 가 0을 전액으로 채운다. ⇒ 모집단은 2다.
 */
export function validateLatePaymentFields(
  fields: Pick<
    FilingPenaltyFormFields,
    "applyLatePaymentPenalty" | "unpaidTax" | "paymentDeadline"
  >,
): string | null {
  if (!fields.applyLatePaymentPenalty) return null;
  if (parseAmount(fields.unpaidTax) <= 0) {
    return "미납·과소납부세액을 입력하세요. (국세기본법 §47의4①1호 「납부하지 아니한 세액」 — 비워 두면 가산세가 0원이 됩니다)";
  }
  if (!fields.paymentDeadline) {
    return "법정납부기한을 입력하세요. (국세기본법 §47의4①1호 산정기간의 기산점)";
  }
  return null;
}

/**
 * @param status 폼 3-state (상속은 `isFiledOnTime`+`isUnfiled` 조합에서 호출부가 파생)
 * @param fields 하위 입력 4칸
 * @param statutoryDeadline 법정신고기한 `YYYY-MM-DD` — 상속 §67①·§67④ / 증여 §68①.
 *        `late`(§48②2호)와 수정신고일을 적은 `on_time`(§48②1호)에서 쓰인다. 없으면 감면율 0이 된다.
 */
export function buildFilingPenaltyInput(
  status: InheritanceGiftFilingStatus,
  fields: FilingPenaltyFormFields,
  statutoryDeadline?: string,
): { filingPenalty?: InheritanceGiftPenaltyInput } {
  if (status === "on_time") {
    // 과소신고가 아니면 §47의3 축은 없다. 다만 **납부지연(§47의4)은 독립**이라
    // 정기·정확 신고여도 납부가 늦으면 붙는다 — 그 축만 있으면 그것만 보낸다.
    if (!fields.isUnderReported) {
      const late = latePaymentPart(status, fields);
      return Object.keys(late).length > 0
        ? { filingPenalty: { filingStatus: "on_time", ...late } }
        : {};
    }
    return {
      filingPenalty: {
        filingStatus: "on_time",
        isUnderReported: true,
        // 🔑 「미입력」과 「0원 신고」는 **다른 사실**이다 — 빈 칸을 0으로 접으면 ⑧이
        //    미입력을 잡을 수 없고(0은 유효값), §47의3① base 가 결정세액 전액이 되어
        //    조용히 과대 산출된다. 빈 칸은 키를 넣지 않는다.
        ...(fields.originalFiledTax.trim()
          ? { originalFiledTax: parseAmount(fields.originalFiledTax) }
          : {}),
        ...(fields.underReportExclusion
          ? { underReportExclusion: fields.underReportExclusion }
          : {}),
        // 금액은 사유를 골랐을 때만 — 빈 칸(= 전부 해당)은 키를 넣지 않는다
        ...(fields.underReportExclusion && fields.underReportExclusionAmount?.trim()
          ? { underReportExclusionAmount: parseAmount(fields.underReportExclusionAmount) }
          : {}),
        ...(fields.amendedFilingDate
          ? {
              amendedFilingDate: fields.amendedFilingDate,
              ...(statutoryDeadline ? { statutoryDeadline } : {}),
              ...(fields.amendmentNotified ? { priorAssessmentNotified: true } : {}),
            }
          : {}),
        // 🔴 B2 — 부정행위 축. `normal` 은 엔진 기본값이라 키를 넣지 않는다.
        ...(fields.penaltyReason !== "normal"
          ? { penaltyReason: fields.penaltyReason }
          : {}),
        // 🔑 「미입력」과 「0원」은 다른 사실이다 — 빈 칸이면 키를 넣지 않아야
        //    엔진의 「미입력 = 전액 부정」 하위 호환이 살고, 0 은 「부정행위분 없음」이
        //    되어 나목 10%가 전액에 붙는다. 일반(`normal`)이면 분해 자체가 없다.
        ...(fields.penaltyReason !== "normal" && fields.fraudulentPortion.trim()
          ? { fraudulentPortion: parseAmount(fields.fraudulentPortion) }
          : {}),
        // 라목 단서는 **라목을 골랐을 때만** 의미가 있다 — 다른 목에서 새면
        // 화면에 없는 값이 판정을 움직인다(G-10 형태의 stale 누출).
        ...(fields.underReportExclusion === "corporate_adjustment" &&
        fields.corporateAdjustmentByFraud
          ? { corporateAdjustmentByFraud: true }
          : {}),
        ...latePaymentPart(status, fields),
      },
    };
  }

  if (status === "late") {
    return {
      filingPenalty: {
        filingStatus: "late",
        ...(statutoryDeadline ? { statutoryDeadline } : {}),
        ...(fields.lateFilingDate ? { actualFilingDate: fields.lateFilingDate } : {}),
        ...(fields.priorAssessmentNotified ? { priorAssessmentNotified: true } : {}),
        // 🔴 B2 — 기한후신고여도 「법정신고기한까지 신고하지 아니한」 사실은 그대로라
        // §47의2①**1호**(부정 40%·역외 60%)가 적용된다. §48②2호 감면도 §47의2 가산세
        // 전체가 대상이므로 40%·60%에 그대로 걸린다.
        ...(fields.penaltyReason !== "normal"
          ? { penaltyReason: fields.penaltyReason }
          : {}),
        ...latePaymentPart(status, fields),
      },
    };
  }

  // 무신고 — §48②2호는 「기한후신고서를 제출한 경우」가 요건이라 감면 대상이 아니다.
  return {
    filingPenalty: {
      filingStatus: "none",
      // 🔴 B2 — §47의2①1호 부정 40%·역외 60%. 무신고에는 가목·나목 분해가 없다.
      ...(fields.penaltyReason !== "normal" ? { penaltyReason: fields.penaltyReason } : {}),
      ...latePaymentPart(status, fields),
    },
  };
}
