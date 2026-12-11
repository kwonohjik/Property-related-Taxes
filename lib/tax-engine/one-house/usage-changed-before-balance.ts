/**
 * 매매특약에 따라 **잔금청산 전에 주택을 주택 외 용도(상가 등)로 용도변경**한 양도 — 판정 메뉴 입력 `usageChangedBeforeBalance`
 * (집행기준 89-154-3 · 형제 축 `demolished-before-balance.ts`와 같은 구조).
 *
 * 매매계약이 2022-10-21 ~ 2025-02-27이면 양도물건은 양도일(잔금청산일) 현황으로 판정한다(기획재정부 재산세제과-1322,
 * 2022.10.21.) — 잔금청산일 현재 주택이 아니므로 1세대1주택 비과세(§89①3호)를 적용하지 않는다. 그 전 계약과
 * 2025-02-28 이후 계약(「소득세법 시행령」 §154① 괄호 — 매매계약일)은 매매계약일 현재 주택으로 판정해 변화가 없다.
 * 연혁: `data/usage-changed-before-balance-era.ts`.
 *
 * | 구분 | 처리 |
 * |---|---|
 * | 입력 없음 / 입주권 양도 / 매매계약일 기준 구간 | 변화 없음 |
 * | 양도일 기준 구간 + 주택으로 보면 과세 | 결론 불변 — 기한형 안내(`pending`)가 있으면 비우고 사유만 밝힌다(#46 리뷰 J-5와 같은 규칙) |
 * | 양도일 기준 구간 + 주택으로 보면 비과세·부분과세 | 과세로 거두고 적용 안 된 특례 사유를 단다 |
 *
 * 범위: 판정 메뉴만. 계산기는 이 입력을 받지 않고, 판정 결과를 넘길 때 ⑧ 경고가 「상업용건물·오피스텔로 입력」을 안내한다.
 * 일부만 용도변경해 겸용주택의 주택·주택 외 면적 비교가 바뀌는 경우는 다루지 않는다(칸 안내 — 확인 필요).
 */
import { TRANSFER } from "../legal-codes/transfer";
import { isUsageChangedNonHouseSale, USAGE_CHANGED_BEFORE_BALANCE_UNMET_ID } from "../data/usage-changed-before-balance-era";
import { revokeOneHouseExemption } from "./revoke-exemption";
import { deriveLegalBasis } from "./legal-basis";
import type { TransferTaxInput } from "../types/transfer.types";
import type { OneHouseJudgment } from "./types";

/** 주택 양도(§89①3호) 판정에 잔금 전 용도변경 특약을 반영한다 — route 마지막 단계(멸실 특약 다음). */
export function applyUsageChangedBeforeBalanceVerdict(
  judgment: OneHouseJudgment,
  input: TransferTaxInput,
  isRightSale: boolean,
): OneHouseJudgment {
  if (isRightSale || !isUsageChangedNonHouseSale(input)) return judgment;
  if (!judgment.isExempt && !judgment.isPartialExempt) {
    if (judgment.pending.length === 0) return judgment;
    return {
      ...judgment,
      pending: [],
      legalBasis: deriveLegalBasis(judgment.appliedExceptions, []),
      unmetExceptions: [...judgment.unmetExceptions, usageChangedUnmet()],
    };
  }
  const base = revokeOneHouseExemption(judgment);
  return { ...base, unmetExceptions: [...base.unmetExceptions, usageChangedUnmet()] };
}

function usageChangedUnmet(): OneHouseJudgment["unmetExceptions"][number] {
  return {
    id: USAGE_CHANGED_BEFORE_BALANCE_UNMET_ID,
    label: "잔금청산 전 매매특약 용도변경 — 주택 양도로 보지 않음",
    legalBasis: `${TRANSFER.ONE_HOUSE_REQUIREMENT}①`,
    reasons: [
      `매매계약을 2022.10.21.부터 2025.2.27.까지 사이에 체결하고 그 매매특약에 따라 잔금청산 전에 주택을 주택 외의 용도로 용도변경했으므로, 양도물건은 양도일(잔금청산일) 현황으로 판정합니다 — 잔금청산일 현재 주택이 아닌 건물을 양도한 것이라 1세대1주택 비과세(§89①3호)를 적용하지 않습니다(기획재정부 재산세제과-1322, 2022.10.21. — 회신일 이후 매매계약을 체결하는 경우부터 적용 · ${TRANSFER.ACQUISITION_TRANSFER_TIMING}). 2025.2.28. 이후 체결한 계약은 매매계약일 현재로 판정합니다(${TRANSFER.ONE_HOUSE_REQUIREMENT}① 괄호).`,
    ],
  };
}
