/**
 * 양도세 감면 25개 조문 메타데이터
 *
 * 단일 source of truth — UI 펼침 패널 라벨/카운터, 라우터 분기, 효과 카테고리 분류에 사용.
 * Phase 2 본격 구현 시 각 항목에 대응하는 개별 모듈(`new-99-3.ts` 등)로 분기 로직 이관.
 *
 * 본 파일의 데이터는 다음과 1:1 동기화:
 *   - docs/00-pm/transfer-reduction-expansion.plan.md §3 (인벤토리 표)
 *   - docs/02-design/features/transfer-reduction-mapping-audit.md §4
 *   - lib/tax-engine/legal-codes/transfer.ts TRANSFER_REDUCTION_ARTICLE
 */

import { TRANSFER_REDUCTION_ARTICLE, type ReductionEffectCategory } from "../legal-codes/transfer";
import type { TransferReductionId, ReductionCategory } from "./types";
import { UNSOLD_98_9_PERIOD_LABEL } from "./unsold-98-9";

export interface ReductionMetadata {
  id: TransferReductionId;
  article: string;
  category: ReductionCategory;
  effectCategory: ReductionEffectCategory;
  /** UI 라벨 (펼침 패널 항목명) */
  uiLabel: string;
  /** 효과 요약 (UI sublabel) */
  effectLabel: string;
  /**
   * Phase 2 본격 구현 완료 여부.
   * true → 라디오 선택 가능 + 본격 입력 폼 노출.
   * false → disabled + "Phase 2~ 구현 예정" tooltip.
   */
  isFullyImplemented?: boolean;
}

/**
 * Round 8 (2026-05-06): 카테고리별 UI 표시 메타.
 * - standalone(자경·공익): 단일 체크박스 (펼침 X)
 * - 그룹(장기임대·신축·미분양): 펼침 헤더 + 라디오 그룹
 */
export interface CategoryUiSchema {
  category: ReductionCategory;
  /** 헤더 표시명 */
  title: string;
  /** 헤더 서브타이틀 */
  subtitle: string;
  /** 단일 항목(체크박스) vs 그룹(펼침 라디오) */
  uiPattern: "single" | "group";
  /** 카테고리 tone (CLAUDE.md tone 가이드) */
  tone: "amber" | "rose" | "violet" | "emerald" | "sky";
}

export const CATEGORY_UI_SCHEMA: Record<ReductionCategory, CategoryUiSchema> = {
  rental: {
    category: "rental",
    title: "장기임대주택",
    subtitle: "조특법 §97 시리즈 (6개)",
    uiPattern: "group",
    tone: "violet",
  },
  new_housing: {
    category: "new_housing",
    title: "신축주택",
    // 개수는 ③ 감면 패널에 **그려지는** 항목 수다 — §99의4 두 유형은 명부 행 ⑥에서 받는다
    //   (`transfer-calc-count-exclusion-row-link.plan.md` Q-3).
    subtitle: "조특법 §99·§99의3 (2개)",
    uiPattern: "group",
    tone: "amber",
  },
  unsold_housing: {
    category: "unsold_housing",
    title: "미분양주택",
    // §98의9는 명부 행 ⑥에서 받는다(위와 같은 이유) — 패널에는 9개.
    subtitle: "조특법 §98·§99의2 (9개)",
    uiPattern: "group",
    tone: "sky",
  },
  standalone: {
    category: "standalone",
    title: "자경·공익",
    subtitle: "별도 카테고리",
    uiPattern: "single",
    tone: "emerald",
  },
};

export const REDUCTION_METADATA: Record<TransferReductionId, ReductionMetadata> = {
  // ── 장기임대 §97 시리즈 ──
  rental_97_main: {
    id: "rental_97_main",
    article: TRANSFER_REDUCTION_ARTICLE.RENTAL_97_MAIN,
    category: "rental",
    effectCategory: "tax_amount",
    uiLabel: "§97 ① 본문 — 장기임대 50% 감면",
    effectLabel: "산출세액 50% 감면 (5년+ 임대 · 양도기한 2031.12.31, 수도권 아파트 2029.12.31)",
    isFullyImplemented: true,
  },
  rental_97_proviso: {
    id: "rental_97_proviso",
    article: TRANSFER_REDUCTION_ARTICLE.RENTAL_97_PROVISO,
    category: "rental",
    effectCategory: "tax_amount",
    uiLabel: "§97 ① 단서 — 100% 면제",
    effectLabel: "산출세액 100% 면제 (건설/매입 5+ 또는 10년+ 임대 · 양도기한 2031.12.31, 수도권 아파트 2029.12.31)",
    isFullyImplemented: true,
  },
  rental_97_2: {
    id: "rental_97_2",
    article: TRANSFER_REDUCTION_ARTICLE.RENTAL_97_2,
    category: "rental",
    effectCategory: "tax_amount",
    uiLabel: "§97의2 — 신축임대 100% 면제",
    effectLabel: "산출세액 100% 면제 (1999.8.20~2001.12.31 신축/취득 · 양도기한 2031.12.31, 수도권 아파트 2029.12.31)",
    isFullyImplemented: true,
  },
  rental_97_3: {
    id: "rental_97_3",
    article: TRANSFER_REDUCTION_ARTICLE.RENTAL_97_3,
    category: "rental",
    effectCategory: "long_term_holding_special",
    uiLabel: "§97의3 — 장특공제율 70%",
    effectLabel: "장기보유특별공제율 70% 적용 (10년+ 임대, 등록 ~2027.12.31)",
    isFullyImplemented: true,
  },
  rental_97_4: {
    id: "rental_97_4",
    article: TRANSFER_REDUCTION_ARTICLE.RENTAL_97_4,
    category: "rental",
    // 2026-06-11 정정: §97의3(대체)과 달리 §97의4는 보유기간 공제율에 "가산" — 별도 effectCategory
    effectCategory: "long_term_holding_additional",
    uiLabel: "§97의4 — 장특공제 추가율",
    effectLabel: "장특공제 추가율 가산 (6년 2% ~ 10년 10%)",
    // R-3 확정 (2026-06-11): 추가율 표 = 사용자 제공값 = 코드 기재값 일치 → 활성화
    isFullyImplemented: true,
  },
  rental_97_5: {
    id: "rental_97_5",
    article: TRANSFER_REDUCTION_ARTICLE.RENTAL_97_5,
    category: "rental",
    effectCategory: "tax_amount",
    uiLabel: "§97의5 — 장기일반민간임대 100% 감면",
    effectLabel: "산출세액 100% 감면 (10년+ 임대, 취득·등록 ~2018.12.31)",
    isFullyImplemented: true,
  },

  // ── 신축 §99 시리즈 ──
  new_99: {
    id: "new_99",
    article: TRANSFER_REDUCTION_ARTICLE.NEW_99,
    category: "new_housing",
    effectCategory: "capital_gain",
    uiLabel: "§99 — 신축주택의 취득자에 대한 양도소득세의 감면",
    effectLabel: "5년 내 = 취득~양도 발생분 차감 / 5년 후 = 5년간 발생분 차감 (1998.5.22~1999.6.30, 국민주택 ~1999.12.31)",
    // P1 (2026-06-11): 본격 구현 — evaluateNew99 + income-deduction-router
    isFullyImplemented: true,
  },
  new_99_3: {
    id: "new_99_3",
    article: TRANSFER_REDUCTION_ARTICLE.NEW_99_3,
    category: "new_housing",
    effectCategory: "capital_gain",
    uiLabel: "§99의3 — 신축주택의 취득자에 대한 양도소득세의 과세특례",
    effectLabel: "5년 내 = 취득~양도 발생분 차감 / 5년 후 = 5년간 발생분 차감 (2001.5.23~2003.6.30, 2003.1.1. 이후 계약·승인분은 가격 급등 지역 외)",
    isFullyImplemented: true,
  },
  new_99_4_rural: {
    id: "new_99_4_rural",
    article: TRANSFER_REDUCTION_ARTICLE.NEW_99_4_RURAL,
    category: "new_housing",
    effectCategory: "house_count_exclusion",
    uiLabel: "§99의4 (농어촌주택) — 주택수 제외",
    effectLabel: "1세대1주택 비과세 시 주택수 제외 (2003.8.1~2028.12.31, 3년+ 보유)",
    // 2026-06-11: 본격 구현 — evaluator(new-99-4.ts)·비과세/12억 안분/표2 유효 주택수 반영
    isFullyImplemented: true,
  },
  new_99_4_hometown: {
    id: "new_99_4_hometown",
    article: TRANSFER_REDUCTION_ARTICLE.NEW_99_4_HOMETOWN,
    category: "new_housing",
    effectCategory: "house_count_exclusion",
    uiLabel: "§99의4 (고향주택) — 주택수 제외",
    effectLabel: "1세대1주택 비과세 시 주택수 제외 (2009.1.1~2028.12.31, 3년+ 보유)",
    isFullyImplemented: true,
  },

  // ── 미분양 §98 시리즈 + §99의2 ──
  unsold_98: {
    id: "unsold_98",
    article: TRANSFER_REDUCTION_ARTICLE.UNSOLD_98,
    category: "unsold_housing",
    effectCategory: "separated_taxation",
    uiLabel: "§98 — 미분양 국민주택 세율 20% 특례",
    effectLabel: "양도세 세율 20% 단일 (§104① 불구) — 종합소득 합산 방식(①2호)은 범위 외 — 미분양 국민주택 (취득 1995.11.1~1997.12.31 / 1998.3.1~12.31, 5년+ 보유·임대 · 양도기한 2031.12.31, 수도권 아파트 2029.12.31)",
    // P5 (2026-06-12): 본격 구현 — evaluateUnsold98 + forceFlatRate20 (1호 경로. 2호 종합소득은 범위 외 — effectLabel에도 같게 표기)
    isFullyImplemented: true,
  },
  unsold_98_2: {
    id: "unsold_98_2",
    article: TRANSFER_REDUCTION_ARTICLE.UNSOLD_98_2,
    category: "unsold_housing",
    effectCategory: "cgt_with_normal_rate_and_ltsd",
    uiLabel: "§98의2 — 지방 미분양 일반세율",
    // M-1 (2026-06-12): 법 ①1호 원문 "표2에 따른 보유기간별 공제율" — 표 1 오기 정정
    effectLabel: "장특공제(표2 보유기간별 — 양도일 시행 표2: ~2020.12.31. 연 8%·최대 80% / 2021.1.1.~ 연 4%·최대 40%) + 기본 누진세율 — 감면세액 없음 (취득 2008.11.3~2010.12.31, 중과 배제)",
    // P4 (2026-06-12): 본격 구현 — evaluateUnsold982 + STEP 4.05 표2 override
    isFullyImplemented: true,
  },
  unsold_98_3: {
    id: "unsold_98_3",
    article: TRANSFER_REDUCTION_ARTICLE.UNSOLD_98_3,
    category: "unsold_housing",
    effectCategory: "tax_amount",
    uiLabel: "§98의3 — 서울 외 미분양 100%(과밀 60%)",
    // P3 (2026-06-12): 농특세 비과세 (농특세령 §4⑦1호) + 장특(표1, 단서 1세대1주택은 표2)·기본세율 특칙 (법 ④)
    effectLabel: "5년 내 세액 100% 감면 (수도권과밀 60%·660/149㎡ 한정) / 5년 후 5년간 발생분 차감 — 농특세 비과세",
    isFullyImplemented: true,
  },
  unsold_98_4: {
    id: "unsold_98_4",
    article: TRANSFER_REDUCTION_ARTICLE.UNSOLD_98_4,
    category: "unsold_housing",
    effectCategory: "tax_amount",
    uiLabel: "§98의4 — 비거주자 일반주택 10%",
    effectLabel: "산출세액 10% 감면 (2009.3.16~2010.2.11 취득, 비거주자 한정 · 양도기한 2028.12.31)",
    // P4 (2026-06-12): 본격 구현 — evaluateUnsold984 (10% 단일·중과 배제 비대상)
    isFullyImplemented: true,
  },
  unsold_98_5: {
    id: "unsold_98_5",
    article: TRANSFER_REDUCTION_ARTICLE.UNSOLD_98_5,
    category: "unsold_housing",
    effectCategory: "tax_amount",
    uiLabel: "§98의5 — 분양가 인하율 60/80/100%",
    // P3 (2026-06-12): 농특세 비과세 (농특세령 §4⑦1호)
    effectLabel: "5년 내 인하율별 세액감면 / 5년 후 5년간 발생분 인하율 비율 차감 (2010.2.11 현재 수도권 밖 미분양, 2010.5.14~2011.4.30 계약) — 농특세 비과세",
    isFullyImplemented: true,
  },
  unsold_98_6: {
    id: "unsold_98_6",
    article: TRANSFER_REDUCTION_ARTICLE.UNSOLD_98_6,
    category: "unsold_housing",
    effectCategory: "tax_amount",
    uiLabel: "§98의6 — 준공후미분양 50%",
    // M-2 (2026-06-12): 5년 내 감면 ①1호 한정 + 령 §98의5② 한정 (기준시가 합계 6억·전용 149)
    effectLabel: "5년 내 50% (①1호 한정) / 5년 후 5년간 발생분의 50% 차감 (~2011.12.31 임대계약, 기준시가 합계 6억·149㎡ 이내)",
    isFullyImplemented: true,
  },
  unsold_98_7: {
    id: "unsold_98_7",
    article: TRANSFER_REDUCTION_ARTICLE.UNSOLD_98_7,
    category: "unsold_housing",
    effectCategory: "tax_amount",
    uiLabel: "§98의7 — 9억↓ 미분양 100%",
    // M-3 (2026-06-11): 적용 주체 「내국인」(법 §98의7①) — 조특법 §2①1호상 개인은 거주자·법인은 내국법인이다. 개인 양도소득세에서는 거주자(법 §98의7② 「해당 거주자의 소유주택」)
    effectLabel: "5년 내 세액 100% 감면 / 5년 후 5년간 발생분 차감 (내국인, 2012.9.24~2012.12.31 최초 매매계약)",
    // P2 (2026-06-11): 본격 구현 — evaluateUnsold987 + 하이브리드 2-경로
    isFullyImplemented: true,
  },
  unsold_98_8: {
    id: "unsold_98_8",
    article: TRANSFER_REDUCTION_ARTICLE.UNSOLD_98_8,
    category: "unsold_housing",
    effectCategory: "capital_gain",
    uiLabel: "§98의8 — 준공후미분양 6억·135㎡↓ 50%",
    // M-4 (2026-06-11): 6억 이하 AND 135㎡ 이하 (한쪽 초과도 배제 — 령 §98의7②1호)
    effectLabel: "5년간 발생분의 50% 차감 (2015.1.1~2015.12.31 계약, 6억 이하 + 전용 135㎡ 이하, 5년+ 임대)",
    // P1 (2026-06-11): 본격 구현 — evaluateUnsold988 + income-deduction-router
    isFullyImplemented: true,
  },
  unsold_98_9: {
    id: "unsold_98_9",
    article: TRANSFER_REDUCTION_ARTICLE.UNSOLD_98_9,
    category: "unsold_housing",
    effectCategory: "house_count_exclusion",
    uiLabel: "§98의9 — 수도권 밖 준공후미분양 (주택수 제외)",
    effectLabel: `1세대1주택 비과세 적용 시 주택수 제외 + 종부세 1세대1주택자 (${UNSOLD_98_9_PERIOD_LABEL})`,
    // 2026-06-11: 본격 구현 — evaluateUnsold989 + STEP 0.9 합류 (§99의4 우선 F-4)
    isFullyImplemented: true,
  },
  unsold_99_2: {
    id: "unsold_99_2",
    article: TRANSFER_REDUCTION_ARTICLE.UNSOLD_99_2,
    category: "unsold_housing",
    effectCategory: "tax_amount",
    uiLabel: "§99의2 — 신축·미분양·1세대1주택 100%",
    // 가격급등지역(법③)은 령 위임 규정 부재 실측 — 지정 지역 없음 (plan §1)
    effectLabel: "5년 내 세액 100% 감면 / 5년 후 5년간 발생분 차감 (2013.4.1~2013.12.31, 6억↓ OR 85㎡↓, 오피스텔 포함·확인날인 필요)",
    // P2 (2026-06-11): 본격 구현 — evaluateUnsold992 + 하이브리드 2-경로
    isFullyImplemented: true,
  },

  // ── 별도 카테고리 ──
  self_farming: {
    id: "self_farming",
    article: TRANSFER_REDUCTION_ARTICLE.SELF_FARMING,
    category: "standalone",
    effectCategory: "tax_amount",
    uiLabel: "§69 — 자경농지 감면",
    effectLabel: "8년 이상 자경 (한도 1억)",
    isFullyImplemented: true,
  },
  public_expropriation: {
    id: "public_expropriation",
    article: TRANSFER_REDUCTION_ARTICLE.PUBLIC_EXPROPRIATION,
    category: "standalone",
    effectCategory: "tax_amount",
    uiLabel: "§77 — 공익사업 수용 감면",
    effectLabel: "현금 15% / 채권 20~45% (2025+ 개정 · 연간 한도 2억)",
    isFullyImplemented: true,
  },
  gb_designated_land: {
    id: "gb_designated_land",
    article: TRANSFER_REDUCTION_ARTICLE.GB_DESIGNATED_LAND,
    category: "standalone",
    effectCategory: "tax_amount",
    uiLabel: "§77의3 — 개발제한구역 매수 토지 감면",
    effectLabel: "40%(지정일 이전 취득+거주) / 25%(20년 이전 취득+거주) · 연간 한도 2억",
    isFullyImplemented: true,
  },
  replacement_land_comp: {
    id: "replacement_land_comp",
    article: TRANSFER_REDUCTION_ARTICLE.REPLACEMENT_LAND,
    category: "standalone",
    effectCategory: "tax_amount",
    uiLabel: "§77의2 — 대토보상 과세특례",
    effectLabel: "대토보상분 40% 세액감면 · 연간 한도 2억 (과세이연 별도)",
    isFullyImplemented: true,
  },
  public_rental_land: {
    id: "public_rental_land",
    article: TRANSFER_REDUCTION_ARTICLE.PUBLIC_RENTAL_LAND,
    category: "standalone",
    effectCategory: "tax_amount",
    uiLabel: "§97의10 — 공공매입임대주택 건설용 토지 감면",
    effectLabel: "15% (2027.1.1. 전 양도 10%) · 2028.12.31.까지 양도",
    isFullyImplemented: true,
  },
};

/** 모든 ID를 카테고리별로 묶어 반환 — UI 펼침 패널 그룹핑 */
export function getReductionsByCategory(): Record<ReductionCategory, ReductionMetadata[]> {
  const groups: Record<ReductionCategory, ReductionMetadata[]> = {
    rental: [],
    new_housing: [],
    unsold_housing: [],
    standalone: [],
  };
  for (const meta of Object.values(REDUCTION_METADATA)) {
    groups[meta.category].push(meta);
  }
  return groups;
}

/** 24개 ID 전체 — 라우터 순회용 */
export const ALL_REDUCTION_IDS: TransferReductionId[] = Object.keys(REDUCTION_METADATA) as TransferReductionId[];
