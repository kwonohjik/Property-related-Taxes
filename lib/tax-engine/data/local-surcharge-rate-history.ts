/**
 * 개인지방소득세(양도소득분) 중과 가산율 — 「지방세법」 §103의3. **국세 눈금(×10)** 으로 적는다.
 *
 * 지방세법은 과세표준(소득세와 같은 금액 · §103②)에 자체 세율을 곱한다. 가산율은 다주택 §103의3⑩(1천분의 20 · 30),
 * 비사업용 토지 §103의3①(1천분의 10)로 국세의 1/10이다. 2026.12.31. 공포 지방세법(법률 제22177호)이 다주택 완화 §103의3⑪ · ⑫를 신설해
 * 국세와 같은 비율로 완화하지만, 2026.12.22. 공포 소득세법의 비사업용 +20%p는 지방세법에 없다. 그래서 국세 표
 * (`multi-house-surcharge-rate-history.ts` · `tax_rates`)에서 **파생하지 않고** 따로 둔다 — 파생하면 국세 표를 고칠 때 지방소득세가 함께 틀린다.
 *
 * 중과 대상인지(조정대상지역 · 주택 수 · 유예)는 국세 판정을 함께 쓴다 — 「지방세법 시행령」 §100⑬~⑯이
 * 「소득세법 시행령」의 중과 대상 주택을 그대로 가리킨다. 여기 두는 것은 **가산율 값**뿐이다.
 * 위기 취득(2009.3.16.~2012.12.31.) 배제는 따로 본다 — 비사업용 토지는 지방세법 부칙(2014.3.24.) 제6조에 명문이 있지만, 주택(⑩)에는 지방세법에
 * 규정이 없다. 사용자 결정 Q-35로 국세 판정을 따르고, ⑩을 적용한 금액을 고지에 병기한다(SR1225-58 · `transfer-tax-local-crisis-notice.ts`).
 */
import type { SurchargeReliefAnswer } from "./multi-house-surcharge-rate-history";

const LOCAL_MULTI_HOUSE_ADDON_HISTORY = [
  { from: "2021-06-01", multi_house_2: 0.2, multi_house_3plus: 0.3 },
  { from: "2018-04-01", multi_house_2: 0.1, multi_house_3plus: 0.2 },
] as const;

/**
 * 지방세법 §103의3⑪ 완화 가산율(국세 눈금) — `[from, until)` 양도분. 대상 주택을 정하는 시행령이 없어 국세 질문의 답을 함께 쓴다.
 * 2026.5.10.~12.31.은 부칙(법률 제22177호) §10② — 2027.1.1. 이후 예정 · 확정신고하는 경우에만(`resolveSurchargeReliefAnswer`).
 */
const LOCAL_SURCHARGE_RELIEF_TIERS = [
  { from: "2028-01-01", until: "2029-01-01", multi_house_2: 0.1, multi_house_3plus: 0.15 },
  { from: "2027-01-01", until: "2028-01-01", multi_house_2: 0.05, multi_house_3plus: 0.1 },
  { from: "2026-05-10", until: "2027-01-01", multi_house_2: 0.05, multi_house_3plus: 0.1 },
] as const;

/** 완화 대상일 때의 지방 가산율(국세 눈금). 완화 기간이 아닌 양도는 `null`. */
export function resolveLocalSurchargeReliefRate(
  transferDate: Date,
  surchargeType: "multi_house_2" | "multi_house_3plus",
): number | null {
  const t = LOCAL_SURCHARGE_RELIEF_TIERS.find((x) => transferDate >= new Date(x.from) && transferDate < new Date(x.until));
  return t ? t[surchargeType] : null;
}

/** 비사업용 토지(§104①8호 · 9호 기타자산에 대응) 가산율 — 국세 눈금 */
export const LOCAL_NON_BUSINESS_ADDON_RATE = 0.1;

/** 다주택 중과의 지방 가산율(국세 눈금). 완화 대상(`relief === "yes"`)이면 §103의3⑪. 2018.4.1. 전 양도는 `null`(중과 없음). */
export function resolveLocalSurchargeAddonRate(
  transferDate: Date,
  surchargeType: "multi_house_2" | "multi_house_3plus",
  relief: SurchargeReliefAnswer | undefined,
): number | null {
  const reliefRate = relief === "yes" ? resolveLocalSurchargeReliefRate(transferDate, surchargeType) : null;
  if (reliefRate !== null) return reliefRate;
  for (const tier of LOCAL_MULTI_HOUSE_ADDON_HISTORY) {
    if (transferDate >= new Date(tier.from)) return tier[surchargeType];
  }
  return null;
}
