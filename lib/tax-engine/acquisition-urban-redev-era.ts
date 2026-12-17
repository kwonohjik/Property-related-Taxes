/**
 * 주거환경개선·재개발사업 취득세 감면(지특법 §74④⑤ · 종전 §74①·③) — 시점 축 단일 소스
 * (계획: docs/00-pm/acquisition-redevelopment-74.plan.md §2.2·§2.6·D-2·D-13·D-20)
 *
 * 시점 축이 셋이다 — ① 사업시행계획 인가일(2020.1.1. 전이면 종전 §74①·③ · 부칙 제16865호 §5②·§17)
 * ② 재개발 소유자의 관리처분계획 인가일(2023.1.1. 전이면 종전 §74①② + 종전 ⑤3호 · 부칙 제19232호 §11)
 * ③ 취득일(납세의무 성립일 — 일몰·상속인 포함 시점·§180 종전 단서).
 * 화면(범위 밖 배너)도 이 파일을 직접 import한다 — 구간 재정의 금지. 날짜는 `YYYY-MM-DD` 문자열 비교(경계 당일은 새 체계).
 *
 * | 경로 | 조건 | 적용 규정 |
 * |---|---|---|
 * | legacy_a | 사업시행계획 인가 2020.1.1. 전 | 종전 §74①(소유자·시행자 체비지 면제) · 종전 §74③(75% 경감·4·5호 면제) |
 * | legacy_bc | 재개발 소유자 · (취득 2022.12.31. 이전 또는 관리처분 인가 2023.1.1. 전) | 2020.1.15. 시행본 §74①② + 종전 ⑤3호 |
 * | current | 그 밖 | 현행 ④⑤ |
 * 주거환경개선 체비지·보류지(④2호)는 부칙 제16865호 §17②가 「제4항제1호 및 제3호」만 열거하므로 인가일과 무관하게 현행 ④2호다.
 */
import { ACQUISITION_URBAN_REDEV_CONST as C } from "./legal-codes";
import type { UrbanRedevClause, UrbanRedevProject, UrbanRedevRoute } from "./types/acquisition-urban-redev.types";

export type UrbanRedevOutOfRange = "before_2020" | "sunset";

export interface UrbanRedevRegime {
  /** 판정 범위(취득일 2020.1.1.~2028.12.31.) 밖이면 사유 */
  outOfRange?: UrbanRedevOutOfRange;
  /** 사업시행계획 인가일이 판정에 필요한가(④2호 체비지·보류지는 게이트 없음) */
  needsPlanDate: boolean;
  /** 관리처분계획 인가일이 판정에 필요한가(재개발 소유자 · 취득 2023.1.1. 이후) */
  needsMgmtDate: boolean;
  /** 경로 — 필요한 날짜가 없으면 undefined */
  route?: UrbanRedevRoute;
  /** 상속인을 소유자에 포함하는 취득 — 종전 경로 · 2022.12.31. 이전(종전 ① 정의) · 2026.1.1. 이후(본문). 2023.1.1.~2025.12.31. 현행 경로만 false */
  heirAllowed: boolean;
  /** §180 종전 단서 — 다른 감면과 함께 적용(순차) · 그 밖은 큰 1건 */
  stackWithOthers: boolean;
  /** 부칙 제16865호 §17과 제19232호 §11이 겹치는 경우(계획서 V-10) */
  overlapV10: boolean;
}

export function resolveUrbanRedevRegime(a: {
  acquisitionDate: string;
  project?: UrbanRedevProject;
  clause?: UrbanRedevClause;
  planApprovalDate?: string;
  mgmtPlanDate?: string;
}): UrbanRedevRegime {
  const d = a.acquisitionDate.slice(0, 10);
  const outOfRange: UrbanRedevOutOfRange | undefined = d < C.FROM ? "before_2020" : d > C.SUNSET ? "sunset" : undefined;
  const reservedHI = a.project === "housing_improvement" && a.clause === "developer_reserved";
  const redevOwner = a.project === "redevelopment" && a.clause === "owner";
  const needsPlanDate = !reservedHI;
  const needsMgmtDate = redevOwner && d >= C.MGMT_PLAN_FROM;
  const plan = a.planApprovalDate;
  const mgmt = a.mgmtPlanDate;
  const mgmtBefore2023 = redevOwner && mgmt !== undefined && mgmt < C.MGMT_PLAN_FROM;
  const stackWithOthers = d <= C.LEGACY_180_UNTIL || mgmtBefore2023;

  let route: UrbanRedevRoute | undefined;
  if (reservedHI) route = "current";
  else if (plan !== undefined) {
    if (plan < C.PLAN_APPROVAL_FROM) route = "legacy_a";
    else if (redevOwner && (d <= C.LEGACY_180_UNTIL || mgmtBefore2023)) route = "legacy_bc";
    else route = "current";
  }
  if (needsMgmtDate && mgmt === undefined) route = undefined;
  // 상속인 — 종전 §74①(2023.3.14. 삭제) 「(상속인을 포함한다. 이하 이 조에서 같다)」가 있던 취득(~2022.12.31.)과 종전 규정 경로, 그리고 2026.1.1. 이후 본문 문언
  const heirAllowed = route === "legacy_a" || route === "legacy_bc" || d <= C.LEGACY_180_UNTIL || d >= C.HEIR_FROM;
  const overlapV10 = route === "legacy_a" && redevOwner && mgmtBefore2023 && d >= C.MGMT_PLAN_FROM;
  return { outOfRange, needsPlanDate, needsMgmtDate, route, heirAllowed, stackWithOthers, overlapV10 };
}
