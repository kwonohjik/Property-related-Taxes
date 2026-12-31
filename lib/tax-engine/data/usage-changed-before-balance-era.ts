/**
 * 매매특약에 따른 잔금 전 **주택 → 주택 외 용도 용도변경** — 양도물건 판정 기준일 연혁 (집행기준 89-154-3).
 *
 * | 매매계약일 | 판정 기준일 | 근거 |
 * |---|---|---|
 * | ~ 2022-10-20 | 매매계약일 | 종전 해석 |
 * | 2022-10-21 ~ 2025-02-27 | 양도일(잔금청산일) | 기획재정부 재산세제과-1322(2022.10.21.) — 1세대1주택 비과세·장기보유특별공제 표1·표2·다주택 중과 판정 모두, 회신일 이후 매매계약 체결분부터 |
 * | 2025-02-28 ~ | 매매계약일 | 「소득세법 시행령」 §154① 괄호 · §159의4(대통령령 제35349호) — 부칙 제13조 「이 영 시행 이후 매매계약을 체결하는 경우부터」 |
 *
 * 「회신일 이후」는 회신일 당일 포함으로 읽는다(멸실 특약 결정 #46과 같은 독법).
 *
 * ⚠️ 이 파일은 엔진 모듈을 import하지 않는다 — 판정·⑧이 같은 상수를 읽는다.
 */
export const USAGE_CHANGED_BALANCE_DATE_RULE_START = new Date("2022-10-21");
export const USAGE_CHANGED_CONTRACT_DATE_RULE_START = new Date("2025-02-28");

/** 매매계약일이 양도일(잔금청산일) 현황 판정 구간인가 — 2022-10-21 ≤ 계약일 < 2025-02-28. */
export function isUsageChangedBalanceDateContract(contractDate: Date): boolean {
  const t = contractDate.getTime();
  return t >= USAGE_CHANGED_BALANCE_DATE_RULE_START.getTime() && t < USAGE_CHANGED_CONTRACT_DATE_RULE_START.getTime();
}

/** 판정 결과의 「적용되지 않은 특례」 id — 결과 화면(클라이언트)도 읽는다. */
export const USAGE_CHANGED_BEFORE_BALANCE_UNMET_ID = "154-1-usage-changed-before-balance";

/**
 * 양도일 현재 주택이 아닌 건물의 양도인가(주택 양도 + 양도일 기준 구간 계약).
 * 비과세(`one-house/usage-changed-before-balance.ts`) · 중과 판정 payload · ⑤ 시뮬레이션이 같은 술어를 읽는다.
 */
export function isUsageChangedNonHouseSale(input: {
  propertyType: string;
  usageChangedBeforeBalance?: { contractDate: Date };
}): boolean {
  return (
    input.propertyType === "housing" &&
    !!input.usageChangedBeforeBalance &&
    isUsageChangedBalanceDateContract(input.usageChangedBeforeBalance.contractDate)
  );
}

/**
 * SR1225-08 (결정 Q-6) — 다주택 중과(§104⑦) 판정 전용: 2022-10-21 이후 계약이면 **상한 없이** 양도일 현황으로 판정한다.
 * 2025-02-28 이후 계약의 매매계약일 기준은 1세대1주택(영 §154① 괄호)과 장기보유특별공제 표2(§159의4)의 규정이고 §104⑦에는 그런 규정이 없다.
 * 재산세제과-1322는 다주택 중과 판정도 양도일 현황으로 본다. 2025-02-28 이후 계약을 정면으로 정한 해석례는 없다(`isUsageChangedContractDateRuleContract` — 확인 필요).
 * 1세대1주택 판정은 `isUsageChangedNonHouseSale`을 그대로 쓴다.
 */
export function isUsageChangedNonHouseSaleForSurcharge(input: {
  propertyType: string;
  usageChangedBeforeBalance?: { contractDate: Date };
}): boolean {
  return (
    input.propertyType === "housing" &&
    !!input.usageChangedBeforeBalance &&
    input.usageChangedBeforeBalance.contractDate.getTime() >= USAGE_CHANGED_BALANCE_DATE_RULE_START.getTime()
  );
}

/** 매매계약일이 2025-02-28 이후인가 — 1세대1주택 · 장기보유특별공제 표2는 매매계약일 현황 구간(SR1225-08 확인 필요 고지 · 계산기 안내). */
export function isUsageChangedContractDateRuleContract(contractDate: Date): boolean {
  return contractDate.getTime() >= USAGE_CHANGED_CONTRACT_DATE_RULE_START.getTime();
}
