/**
 * 양도일 현재 **비거주자** — 1세대1주택·1입주권 비과세 배제 (판정 메뉴 입력 `transferorNonResidentAtTransfer`)
 *
 * 소득세법 §121② 단서: 국내원천 부동산등양도소득이 있는 비거주자(시행령 §180의2)에게는 §89①3호·4호와 §95② 표 외의
 * 부분 단서를 적용하지 않는다. 시행령 §180의2① 단서: §89①3호를 적용할 때 §154①2호 나·다목(해외이주·1년 이상
 * 국외거주로 세대전원 출국, 출국일 현재 1주택, 출국일부터 2년 이내 양도) 요건을 충족하는 비거주자는 제외한다.
 *
 * | 양도일 | §89①3호(주택) | §89①4호(입주권) | 근거 |
 * |---|---|---|---|
 * | ~2009-12-31 | 판정 보류(확인 필요) | 판정 보류(확인 필요) | 단서 시행 전 — 법문 명시 없음, 해석이 갈림 |
 * | 2010-01-01~2019-12-31 | 배제(나·다목 예외) | 판정 보류(확인 필요) — 단서에 4호 없음 | 2010-01-01 시행본(MST 98343) 단서 · 시행령 §180의2(2010-02-18본 같은 문언) |
 * | 2020-01-01~ | 배제(나·다목 예외) | 배제 | 법률 제16834호 부칙 제2조② 「시행 이후 양도하는 분부터」 |
 *
 * 본체 판정이 **과세**여도 2010.1.1. 이후 주택 양도(나·다목 예외 불성립)면 기한형 `pending`을 비우고 `non-resident-121-2` 사유를 싣는다
 * (S02-6 — 「보유 2년 뒤 양도하면 비과세」는 비거주자에게 성립하지 않는다). 그 전 양도분·입주권은 비과세일 때만 판정 보류를 붙인다.
 *
 * 범위: 판정 메뉴만(사용자 결정 2026-10-08). 계산기는 이 입력을 보내지 않는다 — §95② 단서(장기보유특별공제 표2)도
 * 계산기 몫이라 다루지 않는다.
 */
import { SELF_REBUILD_DEMOLITION_MISSING_ID } from "./self-rebuild-aggregation";
import { SELF_REBUILD_REFERENCE_DATE_ID } from "./self-rebuild-aggregation";
import { RESIDENCE_INTERVAL_CONSOLIDATION_ID } from "./era-undetermined";
import { TRANSFER } from "../legal-codes/transfer";
import { NON_RESIDENT_HOUSE_EXCLUSION_TRANSFER_START } from "../data/non-resident-exclusion-era";
import { resolveExemptionProviso } from "../transfer-tax-exemption-holding";
import { PROVISO_LABEL } from "../transfer-tax-exemption-requirements";
import { provisoLegalBasis } from "./decisive-proviso";
import { deriveLegalBasis } from "./legal-basis";
import { revokeOneHouseExemption } from "./revoke-exemption";
import type { TransferTaxInput } from "../types/transfer.types";
import type { OneHouseJudgment } from "./types";
import { NEW_HOUSE_ORIGIN_UNCONFIRMED_ID } from "./new-house-origin";
import { RURAL_FARM_FACTS_UNCONFIRMED_ID } from "./rural-return-to-farm-facts";
import { POP_DECLINE_71_2_UNCONFIRMED_ID } from "../transfer-reductions/population-decline-71-2";

/**
 * 「모름」 사실을 유리하게 채운 반사실이 비과세일 때만 내는 확인 필요 고지(「답을 고르면 다시 판정합니다」) — 비거주자 강제 과세(§121② 단서)에서는
 * 어떤 답을 골라도 과세라 결론을 가르지 않는다(2026-11 리뷰 D-38 · #32). 멸실(6.8)은 경위가 결론을 가를 수 있어 여기서만 거른다.
 */
const COUNTERFACTUAL_UNCONFIRMED_IDS: ReadonlySet<string> = new Set([
  NEW_HOUSE_ORIGIN_UNCONFIRMED_ID,
  RURAL_FARM_FACTS_UNCONFIRMED_ID,
  POP_DECLINE_71_2_UNCONFIRMED_ID,
  // I-25 — 날수 이어 붙임 반사실이 비과세라는 고지는 비거주자로 거둔 판정에서 사실이 아니다
  RESIDENCE_INTERVAL_CONSOLIDATION_ID,
  // N-15 — §154① 요건·단서 사실을 넣으면 비과세가 될 수 있다는 고지. §180의2① 단서(§154①2호 나·다목) 밖의 비거주자에게는 그 길이 닫혀 있다
  "154-1-residence-deadline-unavailable",
  "154-1-capital-newtown-location-unverified",
  "154-1-4ho-rental-registration-unverified",
  "154-1-expropriation-notice-date-unverified",
  // §154⑧1호 — 통산 사실·기준일을 어떻게 읽어도 비거주자 과세다(거둔 판정의 회수는 `revoke-exemption.ts`)
  SELF_REBUILD_DEMOLITION_MISSING_ID,
  SELF_REBUILD_REFERENCE_DATE_ID,
]);

const OVERSEAS_REASONS = new Set(["overseas_migration", "overseas_residence"]);

/**
 * 시행령 §180의2① 단서 — §154①2호 나·다목(해외이주·1년 이상 국외거주) 요건을 충족한 비거주자는 §89①3호 배제의 제외 대상이다.
 * MHS2612-MS-42 — 다주택 중과 확인 필요(`surcharge-non-resident.ts` N4)가 같은 술어를 쓴다(사본 금지).
 */
export function meetsNonResidentProviso(input: TransferTaxInput): boolean {
  const reason = input.oneHouseExemptionProviso?.reason;
  return !!reason && OVERSEAS_REASONS.has(reason) && resolveExemptionProviso(input) === "both";
}

/**
 * MHS2612-MS-42 — 양도일 현재 비거주자이고 §89①3호 배제가 적용되는가(2010.1.1. 이후 양도 · 나·다목 단서 불성립).
 * 3호 닫기(조특법 §97 계열 거주자 요건)는 §180의2① 단서와 무관해 이 술어를 쓰지 않는다 — `transferorNonResidentAtTransfer === true`만 본다.
 */
export function nonResidentExcludesOneHouse(input: TransferTaxInput): boolean {
  return (
    input.transferorNonResidentAtTransfer === true &&
    input.transferDate >= NON_RESIDENT_HOUSE_EXCLUSION_TRANSFER_START &&
    !meetsNonResidentProviso(input)
  );
}

/**
 * 주택 양도(§89①3호)의 판정에 비거주자 배제를 반영한다 — route 마지막 단계(§155⑳ · §89①4호 다음).
 * 입주권 양도는 2020.1.1. 이후분을 `resolveOneRightExemptionClause`가 이미 걸렀고, 여기서는 그 전 양도분의 판정 보류만 붙인다.
 */
export function applyNonResidentVerdict(
  judgment: OneHouseJudgment,
  input: TransferTaxInput,
  isRightSale: boolean,
): OneHouseJudgment {
  if (input.transferorNonResidentAtTransfer !== true) return judgment;
  const exempt = judgment.isExempt || judgment.isPartialExempt;
  // 입주권 — 2020.1.1. 이후는 `resolveOneRightExemptionClause`가 이미 걸렀다. 그 전 양도분은 §121② 단서에 4호가
  // 없어 결론을 바꾸지 않고 판정 보류로 알린다(조심-2019-전-2185는 2018 양도분을 해외이주 단서 부적용으로 과세).
  if (isRightSale) {
    if (!exempt) return judgment;
    return withUndetermined(
      judgment,
      "121-2-pre2020-non-resident-right-unverified",
      `양도일 현재 비거주자입니다. 비거주자에게 조합원입주권 비과세를 적용하지 않는 규정(${TRANSFER.NON_RESIDENT_EXEMPTION_EXCLUSION} 단서의 §89①4호)은 2020.1.1. 이후 양도분부터라 그 전 양도분은 적용 여부를 확인해야 합니다 — 거주자 기준으로 판정했습니다.`,
    );
  }
  if (input.transferDate < NON_RESIDENT_HOUSE_EXCLUSION_TRANSFER_START) {
    if (!exempt) return judgment;
    return withUndetermined(
      judgment,
      "121-2-pre2010-non-resident-unverified",
      `양도일 현재 비거주자입니다. 비거주자에게 1세대1주택 비과세를 적용하지 않는 규정(${TRANSFER.NON_RESIDENT_EXEMPTION_EXCLUSION} 단서)은 2010.1.1. 이후 양도분부터라 그 전 양도분은 적용 여부를 확인해야 합니다 — 거주자 기준으로 판정했습니다.`,
    );
  }
  // §154①2호 나·다목 요건을 충족한 비거주자는 §121② 단서의 제외 대상이다 — 본체 판정을 그대로 둔다.
  if (meetsNonResidentProviso(input)) {
    const reason = input.oneHouseExemptionProviso!.reason;
    // 2026-11 리뷰 D-20 — E-4는 §154① 결론을 바꾼 단서만 근거로 적는다. 여기서는 그 단서가 비거주자 배제의 예외(§121② 단서)로 결론을 갈랐으므로
    //   비과세면 단서 행을 근거로 싣는다(이미 있으면 그대로).
    const id = `154-1-proviso:${reason}`;
    if (!exempt || judgment.appliedExceptions.some((e) => e.id === id)) return judgment;
    const appliedExceptions = [
      ...judgment.appliedExceptions,
      { id, label: `§154① 단서 ${PROVISO_LABEL[reason]}`, legalBasis: provisoLegalBasis(reason, input.transferDate) },
    ];
    return { ...judgment, appliedExceptions, legalBasis: deriveLegalBasis(appliedExceptions, judgment.pending) };
  }
  /*
   * 2010.1.1. 이후 주택 양도 + 나·다목 예외 불성립 — §89①3호(와 §155 특례)가 **적용되지 않는다**(S02-6).
   * 본체가 과세여도 같다: 본체의 `pending`(「보유 2년 후 양도하면 비과세」 등 기한형 안내)은 거주자 기준 약속이라
   * 비거주자에게는 성립하지 않으므로 비우고, 과세 사유를 §121②로 밝힌다(입주권 형제 경로 `one-right-verdict.ts`와 같은 규칙).
   * 본체가 비과세였다면 비과세를 거둔다.
   */
  const revoked = exempt
    ? revokeOneHouseExemption(judgment)
    : { ...judgment, pending: [], legalBasis: deriveLegalBasis(judgment.appliedExceptions, []) };
  const base = { ...revoked, undetermined: revoked.undetermined.filter((u) => !COUNTERFACTUAL_UNCONFIRMED_IDS.has(u.id)) };
  return {
    ...base,
    unmetExceptions: [
      ...judgment.unmetExceptions,
      {
        id: "non-resident-121-2",
        label: "비거주자 — 1세대1주택 비과세 배제",
        legalBasis: TRANSFER.NON_RESIDENT_EXEMPTION_EXCLUSION,
        reasons: [
          `양도일 현재 비거주자에게는 1세대1주택 비과세(§89①3호)와 그 특례를 적용하지 않습니다(${TRANSFER.NON_RESIDENT_EXEMPTION_EXCLUSION} 단서 · ${TRANSFER.NON_RESIDENT_EXEMPTION_EXCLUSION_DECREE}).`,
          "예외: 해외이주 또는 1년 이상 국외거주(취학·근무)로 세대전원이 출국하고, 출국일 현재 1주택을 출국일부터 2년 이내에 양도하는 경우(시행령 §154①2호 나·다목) — 해당하면 ③ 보유 주택·권리 단계의 「§154① 단서 — 보유·거주 요건 면제 사유」에서 고르세요.",
        ],
      },
    ],
  };
}

function withUndetermined(judgment: OneHouseJudgment, id: string, reason: string): OneHouseJudgment {
  return { ...judgment, undetermined: [...judgment.undetermined, { id, reason }] };
}
