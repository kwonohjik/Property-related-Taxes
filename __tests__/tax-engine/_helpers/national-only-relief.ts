/**
 * «국세만 완화되고 지방소득세는 원칙 세율»인 전제를 쓰는 테스트용 mock.
 *
 * 지방세법 §103의3⑪(법률 제22177호, 2026.12.31.)이 생기기 전의 전제다. 지금은 두 세목이 함께 완화되지만, 국세와 지방의 세율이 갈리는 경로
 * (2028년 비사업용 토지 · 2026년 소급분의 신고 연도 차이)는 남아 있어 그 안전망을 이 mock으로 지킨다. 실제 지방 완화율은 `local-surcharge-relief-2027.anchor`가 본다.
 */
import { isSurchargeReliefPeriod } from "@/lib/tax-engine/data/multi-house-surcharge-rate-history";

type LocalRates = typeof import("@/lib/tax-engine/data/local-surcharge-rate-history");
type Amendment = typeof import("@/lib/tax-engine/transfer-amendment-2027");

/** 지방 완화율을 끈다. `keep`이 참인 동안은 실제 완화율을 쓴다(같은 파일에서 실제 법령 기대값을 함께 고정할 때). */
export function withoutLocalRelief(m: LocalRates, keep: () => boolean = () => false): LocalRates {
  return {
    ...m,
    resolveLocalSurchargeReliefRate: (d, t) => (keep() ? m.resolveLocalSurchargeReliefRate(d, t) : null),
    resolveLocalSurchargeAddonRate: (d, t, relief) => m.resolveLocalSurchargeAddonRate(d, t, keep() ? relief : undefined),
  };
}

/** 정정 신고의 «당초 지방소득세만 갈렸을 수 있다»를 완화 기간의 주택 전부로 넓힌다 */
export function withWholePeriodAmendmentScope(m: Amendment): Amendment {
  return {
    ...m,
    mayHaveFiledLocalOnlyRelief: (sold) => sold.some((i) => isSurchargeReliefPeriod(i.transferDate) && m.amendment2027AssetClassOf(i.propertyType) === "housing"),
  };
}
