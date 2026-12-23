/**
 * 피상속인 취득일이 **세액에 쓰이지 않는** 상속 자산 — ⑧(`inheritedDecedentDateError`)·⑫(주 자산·컴패니언 refine)·⑤ 안내의 단일 술어.
 *
 * 승계조합원 완공 아파트만 연다. 단기세율 보유기간을 준공일부터 세므로(소득세법 시행령 §162①4호 · 엔진 `redevRateBasisAcquisitionDate`)
 * §104②1호가 이 날짜를 읽지 않는다. 남는 쓰임이 하나라도 입력돼 있으면 종전대로 필수다:
 *  · 가업상속공제 의제취득가액 — 장기보유특별공제 기산(소득세법 §95④ 단서)
 *  · 수용(양도 원인) — 배율 초과 부수토지의 비사업용 토지 제외 판정(소득령 §168의14③3호나목)
 *  · 수용 감면·개발제한구역 매수 감면(조특법 §77⑨·§77의3③)
 * 그 밖의 상속 자산은 계획서 `docs/02-design/features/inherit-decedent-date-early-return.plan.md` Q-1 c(필수 유지) 그대로다.
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { isRedevSuccessorApt } from "./redev-acquisition-price-source";
import { sendsFamilyBusinessInheritance } from "./transfer-fb-gate";

const REDUCTIONS_READING_DECEDENT_DATE: readonly string[] = ["public_expropriation", "gb_designated_land"];

/** ⑫ 요청 본문 축(주 자산은 `propertyType`, 컴패니언은 `assetKind`를 `propertyType`으로 넘긴다) */
export function decedentDateUnused(d: {
  propertyType?: string;
  redevelopment?: { isSuccessorMember?: boolean } | null;
  familyBusinessInheritance?: unknown;
  transferCause?: string;
  reductions?: ReadonlyArray<{ type: string }>;
}): boolean {
  return (
    d.propertyType === "redevelopment_apt" &&
    d.redevelopment?.isSuccessorMember === true &&
    d.familyBusinessInheritance == null &&
    d.transferCause !== "public_expropriation" &&
    !(d.reductions ?? []).some((r) => REDUCTIONS_READING_DECEDENT_DATE.includes(r.type))
  );
}

/** ⑤⑧ 폼 축 — ④가 싣는 값으로 바꿔 위 술어에 묻는다. */
export function decedentDateUnusedForAsset(asset: AssetForm): boolean {
  return decedentDateUnused({
    propertyType: asset.assetKind,
    redevelopment: { isSuccessorMember: isRedevSuccessorApt(asset) },
    familyBusinessInheritance: sendsFamilyBusinessInheritance(asset) ? asset.familyBusinessInheritance : undefined,
    transferCause: asset.transferCause,
    reductions: asset.reductions,
  });
}
