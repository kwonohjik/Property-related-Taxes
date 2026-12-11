/**
 * §45의3 일감몰아주기 — **행위시법(증여시기별 적용 법령) 축**.
 *
 * §45의3③은 「증여의제이익의 계산은 수혜법인의 **사업연도 단위**로 하고, 수혜법인의 해당
 * **사업연도 종료일을 증여시기**로 본다」고 증여시기를 명문으로 고정한다. 그 날에 시행 중이던
 * 법령이 적용되므로, 사업연도 종료일에 따라 계산식 자체가 갈린다.
 *
 * ── 확정된 시점 지도 (KoreanLaw MCP 원문 실측) ──────────────────────
 *
 * **~2017-12-31 (법률 제14839호, 시행 2017-07-26)** — §45의3① verbatim:
 *   「수혜법인의 세후 영업이익 × 정상거래비율의 1/2[수혜법인이 중소기업 … 또는 대통령령으로
 *     정하는 중견기업에 해당하는 경우에는 정상거래비율]을 초과하는 특수관계법인거래비율 ×
 *     한계보유비율을 초과하는 주식보유비율」
 *   ⇒ **단일 계산식**이고 과세요건도 「정상거래비율 초과」 하나뿐이다.
 *
 * **2018-01-01~ (법률 제15224호, 2017-12-19 공포)** — §45의3①이 1호(과세요건)·2호(이익)로
 *   갈리고, 2호가 **가목(중소)·나목(중견)·다목(일반)** 3분기가 된다. 이 엔진의
 *   `TRADE_RATIO_DEDUCTION`·`OWNERSHIP_RATIO_DEDUCTION`은 그 3분기를 그대로 구현한 것이다
 *   (2018-01-01 시행본 verbatim: 가목 「정상거래비율을 초과」 / 나목 「정상거래비율의 100분의
 *   50을 초과 … 한계보유비율의 100분의 50을 초과」 / 다목 「100분의 5를 초과 … 주식보유비율」).
 *
 * ⇒ 구법 구간은 **계산하지 않고 차단**한다. 「현행 산식으로 조용히 계산」은 선택지가 아니다:
 *   - 구법 중견기업의 정상거래비율은 ~2016 사업연도 100분의 50, 2017 사업연도부터 100분의 40이었다
 *     (집행기준 45의3-0-2 · 시행 2017.07.26 구 영 §34의2⑤ — 2017.2.7. 개정. 어느 사업연도부터인지의
 *     부칙 적용례 원문은 **미확인**). 중견 건을 현행 100분의 40으로 계산하면 정상거래비율이 50이던
 *     사업연도는 **과세요건조차 미충족인 건에 세금이 생긴다**(실측 37,500,000원). 40이던 2017 사업연도도
 *     계산식이 달라(구법 거래비율−40%·보유비율−10%, 현행 −20%·−5%) 현행식으로는 틀린다.
 *   - 일반기업도 차감비율이 달라 실측 27,500,000원 과대였다. 둘 다 납세자 **불리** 방향이다.
 *   - 구법을 제대로 구현하려면 그 시점의 영 §34의2 전부(정상거래비율·한계보유비율·세후영업이익의
 *     과세매출비율·과세제외매출)가 함께 필요한데, 그 축들의 시점은 **미확인**이다. 하나만
 *     구현하면 나머지가 현행으로 섞여 여전히 틀린다.
 *
 * ⚠️ **미확인으로 남은 것 — 법률 제15224호 부칙의 적용례 원문**.
 *   KoreanLaw MCP가 그 개정본 자신의 부칙을 노출하지 않는다(applicable_law는 기준일 **이후**
 *   부칙만 발췌하고, get_law_text는 `jo="부칙"`을 NOT_FOUND로 돌려준다).
 *   상증법의 통상형 일반적 적용례(「이 법 시행 이후 … 증여를 받는 경우부터 적용」)라면
 *   §45의3③상 증여시기 = 사업연도 종료일이므로 종료일 기준이 맞다. 그러나 「시행 후 **개시하는
 *   사업연도**부터」형이면 2018-01-01 전에 개시한 사업연도도 구법이다.
 *   ⇒ **확실한 구간만 차단**하고(종료일 < 2018-01-01), 걸칠 수 있는 구간에는 **고지**를 단다.
 *     추정으로 차단 범위를 넓히지 않는다.
 */

import { GIFT_RULING } from "../legal-codes/inheritance-gift";
import { addMonths } from "../utc-date";
import { endOfMonth } from "../utc-date";
import { isBefore } from "../utc-date";
import { parseISO } from "../utc-date";

/** 법 §45의3① 계산식이 가·나·다목 3분기로 개편된 날 — 법률 제15224호. */
export const RC_TIERED_FORMULA_FROM = "2018-01-01";

/**
 * 이 앱이 계산할 수 없는 시점인지 판정한다. 반환값이 있으면 그것이 차단 사유다.
 * 사업연도 종료일 미전달이면 현행으로 본다(종전 동작 유지 — 무회귀 안전판).
 */
export function resolveRcEraExclusion(fiscalYearEndDate?: string): string | undefined {
  if (!fiscalYearEndDate) return undefined;
  const d = fiscalYearEndDate.slice(0, 10);
  if (d < RC_TIERED_FORMULA_FROM) {
    return (
      `사업연도 종료일 ${d}은 구 상증법 §45의3(법률 제14839호) 적용 대상입니다 — ` +
      "당시 계산식은 「세후영업이익 × 정상거래비율의 1/2(중소·중견은 정상거래비율)을 초과하는 " +
      "특수관계법인거래비율 × 한계보유비율을 초과하는 주식보유비율」 **하나**였고, 중견기업의 " +
      "정상거래비율은 2017 사업연도부터 100분의 40, 그 전에는 중소기업과 같은 100분의 50이었습니다" +
      "(집행기준 45의3-0-2). 이 화면은 " +
      `${RC_TIERED_FORMULA_FROM} 시행(법률 제15224호) 이후의 가·나·다목 3분기 체계만 계산합니다.`
    );
  }
  return undefined;
}

/**
 * 계산은 하되 **확인이 필요한** 구간의 고지. 없으면 undefined.
 *
 * 고지는 «여지가 있을 때만» 뜬다 — 상시 고지는 노이즈가 되어 곧 무시된다.
 * 2018년에 종료하는 사업연도만 부칙 적용례에 따라 구법이 될 여지가 있다
 * (2019-01-01 이후 종료 사업연도는 어떤 적용례 형태로도 2018-01-01 이후 개시분이다).
 */
export function resolveRcEraNotice(fiscalYearEndDate?: string): string | undefined {
  if (!fiscalYearEndDate) return undefined;
  const d = fiscalYearEndDate.slice(0, 10);
  if (d >= RC_TIERED_FORMULA_FROM && d < "2019-01-01") {
    return (
      `사업연도 종료일이 ${d}입니다 — 이 사업연도가 ${RC_TIERED_FORMULA_FROM} **전에 개시**했다면 ` +
      "법률 제15224호 부칙의 적용례에 따라 구법(단일 계산식)이 적용될 수 있습니다. " +
      "이 화면은 개정법 기준으로 계산했습니다. 신고 전 부칙 적용례를 확인하세요."
    );
  }
  return undefined;
}

// ── ⑭4호 신설 시점(영 제30391호, 2020.2.11.) ─────────────────────────────────────

/**
 * 상증령 §34의3⑭**4호**(구 §34의3⑫4호)는 영 제30391호(2020.2.11. 공포·시행)에서 신설됐다.
 * 부칙 제6조 verbatim: 「제34조의3제8항 및 제12항의 개정규정은 이 영 시행 이후 **신고하는 분**부터 적용한다.」
 * ⑭**2호**는 2014.2.21.(영 제25195호) 신설 후 문언이 현행과 같아 시기 게이트가 필요 없다(엔진은 2018-01-01 이후만 계산).
 */
export const RC_SEC14_4_FILING_FROM = "2020-02-11";

/**
 * 증여세 신고기한(법 §68① 단서 — 수혜법인의 법인세 신고기한이 속하는 달의 말일부터 3개월이 되는 날)을
 * **기한 내 신고를 가정해** 계산한다. 법인세 신고기한은 법인세법 §60① 「사업연도 종료일이 속하는 달의 말일부터
 * 3개월」(성실신고확인서 제출 시 4개월·감사 미종결 시 1개월 연장은 입력이 없어 반영하지 않는다 — 계획서 V-4).
 */
function giftFilingDeadline(fiscalYearEnd: string): Date {
  const corpReturn = addMonths(endOfMonth(parseISO(fiscalYearEnd)), 3);
  return addMonths(endOfMonth(corpReturn), 3);
}

export interface RcSec14n4Era {
  /** false면 ⑭4호를 적용하지 않는다(신고기한이 2020-02-11 전) */
  applicable: boolean;
  /** 적용하되 «신고일이 2020.2.11. 전이면 미적용» 고지가 필요한 밴드 */
  notice?: string;
}

/** 사업연도 종료일 미전달이면 현행으로 본다(다른 era 게이트와 같은 규칙) */
export function resolveRcSec14n4Era(fiscalYearEndDate?: string): RcSec14n4Era {
  if (!fiscalYearEndDate) return { applicable: true };
  const end = fiscalYearEndDate.slice(0, 10);
  const from = parseISO(RC_SEC14_4_FILING_FROM);
  if (isBefore(giftFilingDeadline(end), from)) return { applicable: false };
  if (isBefore(parseISO(end), from)) {
    return {
      applicable: true,
      notice:
        `사업연도 종료일 ${end}의 증여세 신고기한은 ${RC_SEC14_4_FILING_FROM} 이후이나, 상증령 §34의3⑭4호는 ` +
        `영 제30391호 부칙 제6조에 따라 ${RC_SEC14_4_FILING_FROM} 이후 신고하는 분부터 적용됩니다 — ` +
        "실제 신고일이 그 전이면 4호를 적용하지 않습니다.",
    };
  }
  return { applicable: true };
}

// ── 외국법인의 «외국인 간주 제외» 30% 판정 — 간접 소유 포함 시점 ───────────────────

/**
 * 영 §34의3① 본문 괄호(수혜법인 제외 — 외국인투자기업·외국법인)의 「거주자 및 내국법인이 … 100분의 30 이상을 소유
 * (조특령 §116의2⑫에 따라 계산한 간접으로 소유하는 부분을 포함한다)하는 외국법인은 외국인으로 보지 않는다」에서
 * **간접 소유 포함**은 2019.2.12. 개정(영 제29533호) 신설이고, 부칙 제5조가 「이 영 시행 이후 **개시하는 사업연도분**부터」
 * 적용하게 했다(KoreanLaw MCP 2026-12-11 본문·부칙 실측). 종전에는 직접 소유만(기획재정부 재산세제과-24, 2019.1.4.).
 *
 * 토글은 사용자 **사실 선언**이라 계산 게이트가 아니고 안내만 갈린다. 사업연도 개시일은 입력이 없으므로
 * 종료일로 **확실한 구간만** 단정한다(이 파일 헤더의 규약 — 걸치는 구간은 고지):
 *   종료일 < 2019-02-12   → 개시일 ≤ 종료일이므로 개시 전  → 직접 소유만
 *   종료일 ≥ 2020-02-11   → 사업연도는 12개월 이하라 개시일 ≥ 종료일−1년+1일 ≥ 2019-02-12 → 간접 소유 포함
 *   그 사이               → 개시일에 따라 달라짐 → 확인 필요
 */
export const RC_FOREIGN_INDIRECT_FROM_START = "2019-02-12";
export const RC_FOREIGN_INDIRECT_CERTAIN_END = "2020-02-11";

export type RcForeignTestBand = "direct_only" | "indirect_included" | "check_needed";

/** 종료일 미전달이면 undefined(현행으로 보되 시기 안내 없음) */
export function resolveRcForeignTestBand(fiscalYearEndDate?: string): RcForeignTestBand | undefined {
  if (!fiscalYearEndDate) return undefined;
  const d = fiscalYearEndDate.slice(0, 10);
  if (d < RC_FOREIGN_INDIRECT_FROM_START) return "direct_only";
  if (d >= RC_FOREIGN_INDIRECT_CERTAIN_END) return "indirect_included";
  return "check_needed";
}

/** 토글 안내 문장 — UI hint와 결과 사유가 같은 문구를 쓴다 */
export function rcForeignTestBandText(band: RcForeignTestBand | undefined): string | undefined {
  switch (band) {
    case "direct_only":
      return `이 사업연도에는 «거주자·내국법인이 외국법인 지분의 100분의 30 이상 소유» 판단에 간접 소유를 넣지 않고 직접 소유만 봅니다(2019.2.12. 이후 개시 사업연도부터 간접 소유 포함 — ${GIFT_RULING.RC_FOREIGN_DIRECT}).`;
    case "indirect_included":
      return "이 사업연도에는 «거주자·내국법인이 외국법인 지분의 100분의 30 이상 소유» 판단에 조특령 §116의2⑫에 따른 간접 소유를 포함합니다(2019.2.12. 이후 개시 사업연도부터).";
    case "check_needed":
      return "간접 소유를 «100분의 30 이상 소유» 판단에 포함하는지는 사업연도 개시일(2019.2.12. 이후 개시분부터 포함)에 따라 달라집니다 — 확인 필요.";
    default:
      return undefined;
  }
}
