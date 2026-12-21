/** 취득세 감면 종류의 화면 표기 — 결과 카드·계산 과정이 같이 쓴다 (키 누락은 컴파일 오류) */
import type { AcquisitionReductionType } from "./types/acquisition.types";

export const ACQUISITION_REDUCTION_NAMES: Record<AcquisitionReductionType, string> = {
  first_home: "생애최초",
  self_cultivation: "자경농지",
  birth_childcare: "출산·양육",
  jeonse_fraud: "전세사기피해자",
  private_rental: "민간임대사업자",
  replacement: "토지수용 대체취득",
  urban_redev: "주거환경개선·재개발",
  agri_facility: "농업용 시설",
  return_farmer: "귀농인",
  seomin_house: "서민주택",
  veteran_loan: "국가유공자 대부금",
  calamity: "천재지변 피해",
  population_decline: "인구감소지역 주택",
  unsold_apt: "지방 미분양 아파트",
  rural_housing: "농어촌 주택개량",
  vacant_house: "빈집 정비",
  knowledge_center: "지식산업센터",
  startup: "창업중소기업",
  factory_relocation: "공장 지방 이전",
};
