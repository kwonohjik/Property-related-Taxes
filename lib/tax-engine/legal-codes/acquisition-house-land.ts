/**
 * 주택의 부속토지만 취득 — 건물 소유자 예외(지방세법 §11④).
 */
export const ACQUISITION_HOUSE_LAND = {
  /** 신축·증축한 주택의 건물 소유자(배우자·직계존비속 포함)가 부속토지를 취득하면 §11①8호 미적용 */
  BUILDING_OWNER_EXCLUSION: "지방세법 §11④",
  /** 법률 제13636호 — 2016.1.1. 이후 납세의무 성립분(부칙 제1조·제2조) */
  BUILDING_OWNER_FROM: "2016-01-01",
} as const;
