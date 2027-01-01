/**
 * 기타토지 «허가·사용승인 미이행 건축물» — 「지방세법 시행령」 §101① 단서 (계획서 `docs/00-pm/nbl-unapproved-building-and-pasture-area.plan.md` §2).
 *
 * 단서는 허가 등을 받지 않은 건축물, 사용승인 없이 사용 중인 건축물(무허가 용도변경 포함 — 법제처 25-0823)의 부속토지를 **별도합산에서** 뺀다.
 * ⇒ 법 §104의3①4호 나목의 별도합산만 막는다. 분리과세·비과세(가목 · 나목 후단)와 다목(영 §168의11 호별 · 수입금액비율 · 복합용도)은 그대로다
 * (서면2팀-562: 무허가 창고의 부속토지도 하치장용 토지가 될 수 있다 — 법인세법 사안).
 * 배율 이내분(§101①2호 본문)도, 2% 미달 시 바닥면적분(같은 호 나목)도 별도합산이 전제라 함께 빠진다.
 *
 * 공장용 건축물은 자기 토글(`factory.isUnregistered`)이 같은 단서를 판정한다. 허가·사용승인 전후로 상태가 바뀐 기간은 「재산세 과세 구분 변경」 사건이 나른다
 * (서면5팀-1489: 허가일·사용승인일부터 나목 적용) — 이 값은 **양도일 현재** 상태다.
 *
 * 순수 함수. 화면(⑤ 노출)·전송(④)·검증(⑧)·매퍼(⑭)·엔진이 같은 술어를 쓴다.
 */
import type { JudgmentStep, NonBusinessLandInput, PropertyTaxType } from "./types";

/** 단서가 판정에 걸리는 입력인가 — 양도일 현재 건축물 있음 ∧ 별도합산·종합합산 선언 ∧ 공장 경로 아님. 선언이 비어 있으면(화면 미선택) 거짓이다. */
export function unapprovedBuildingApplies(i: { declared: PropertyTaxType | "" | undefined; hasBuilding: boolean; isFactory: boolean }): boolean {
  return i.hasBuilding && !i.isFactory && (i.declared === "separate" || i.declared === "comprehensive");
}

/**
 * 판정 입구 정규화 — 단서에 해당하면 재산세 구분을 종합합산으로 보고, 별도합산 범위를 정하는 값(바닥면적 · 2% 비교값)을 읽지 않게 한다.
 * 걸리지 않는 입력의 남은 표지는 지운다(core는 표지가 참이면 «단서 적용»으로 읽는다). 표지가 없으면 입력을 그대로 돌려준다.
 */
export function normalizeUnapprovedBuilding(input: NonBusinessLandInput): NonBusinessLandInput {
  const o = input.otherLand;
  if (!o?.unapprovedBuilding) return input;
  if (!unapprovedBuildingApplies({ declared: o.propertyTaxType, hasBuilding: o.hasBuilding, isFactory: o.factory !== undefined }))
    return { ...input, otherLand: { ...o, unapprovedBuilding: undefined } };
  return {
    ...input,
    otherLand: { ...o, propertyTaxType: "comprehensive", propertyTaxBasis: undefined, buildingFloorArea: undefined, buildingStandardValue: undefined, landStandardValue: undefined },
  };
}

/** Step 0 — 단서 적용 시 «나대지 간주 검증»을 대신하는 판정 단계. */
export function unapprovedBuildingStep(legalBasis: string): JudgmentStep {
  return {
    id: "other_unapproved_building",
    label: "Step 0 허가·사용승인 미이행 건축물 (별도합산 제외)",
    status: "FAIL",
    detail: "허가 등을 받지 않았거나 사용승인 없이 사용 중인 건축물의 부속토지 → 선택한 재산세 분류·바닥면적과 관계없이 별도합산에서 제외(종합합산 취급)",
    legalBasis,
  };
}
