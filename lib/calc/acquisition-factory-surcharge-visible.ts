/**
 * 「과밀억제권역 소재」·「공장 신설·증설」 칸을 보여 주고 요청에 싣는 조건 — ⑤(Step4)와 ④가 함께 쓴다.
 * 법인은 물건을 가리지 않고(본점·대도시 법인 중과 칸과 한 카드), 그 밖의 취득자는 주택이 아닌 공장 중과 대상 물건일 때만이다.
 */
import { isFactorySurchargeObject } from "@/lib/tax-engine/acquisition-non-realty-rate";

export function isFactorySurchargeSelectable(form: { acquiredBy: string; propertyType: string }): boolean {
  return form.acquiredBy === "corporation" || (form.propertyType !== "housing" && isFactorySurchargeObject(form.propertyType));
}
