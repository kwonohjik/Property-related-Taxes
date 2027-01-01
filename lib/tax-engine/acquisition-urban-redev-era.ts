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
import { ACQUISITION } from "./legal-codes";
import { ACQUISITION_URBAN_REDEV as U } from "./legal-codes";
import { ACQUISITION_URBAN_REDEV_CONST as C } from "./legal-codes";
import { ruralDecreeListBasis } from "./acquisition-rural-decree-era";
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
  /**
   * §74⑥(재개발 시행자 협의·수용·매도청구 취득)을 고른 경우의 판정 — `apply`만 ⑥을 적용한다. 그 밖은 대지 조성 취득(⑤1호)으로 계산하고 사유를 고지한다.
   * `overlap` = 사업시행계획 인가 2020.1.1. 전(부칙 제16865호 §17)과 겹침 — 해석례가 없어 계산을 바꾸지 않는다(V-3). 날짜 미입력이면 undefined
   */
  compulsory?: "apply" | "overlap" | "before_2027" | "mgmt_before";
}

export function resolveUrbanRedevRegime(a: {
  acquisitionDate: string;
  project?: UrbanRedevProject;
  clause?: UrbanRedevClause;
  planApprovalDate?: string;
  mgmtPlanDate?: string;
}): UrbanRedevRegime {
  const d = a.acquisitionDate.slice(0, 10);
  const isCompulsory = a.project === "redevelopment" && a.clause === "developer_compulsory";
  const compulsory: UrbanRedevRegime["compulsory"] = !isCompulsory ? undefined
    : d < C.SECTION_74_6_FROM ? "before_2027"
      : a.mgmtPlanDate === undefined ? undefined
        : a.mgmtPlanDate < C.SECTION_74_6_MGMT_FROM ? "mgmt_before"
          : a.planApprovalDate === undefined ? undefined
            : a.planApprovalDate < C.PLAN_APPROVAL_FROM ? "overlap" : "apply";
  // ⑥은 2029.12.31.까지 — ⑥ 대상이 아닌 것으로 정해지면 ④⑤ 기한(2028.12.31.)을 따른다
  const until = isCompulsory && compulsory !== "mgmt_before" && compulsory !== "overlap" ? C.SECTION_74_6_UNTIL : C.SUNSET;
  const outOfRange: UrbanRedevOutOfRange | undefined = d < C.FROM ? "before_2020" : d > until ? "sunset" : undefined;
  const reservedHI = a.project === "housing_improvement" && a.clause === "developer_reserved";
  const redevOwner = a.project === "redevelopment" && a.clause === "owner";
  const needsPlanDate = !reservedHI;
  const needsMgmtDate = (redevOwner && d >= C.MGMT_PLAN_FROM) || (isCompulsory && d >= C.SECTION_74_6_FROM);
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
  return { outOfRange, needsPlanDate, needsMgmtDate, route, heirAllowed, stackWithOthers, overlapV10, compulsory };
}

/**
 * 감면분 농어촌특별세 비과세 근거 — 적용한 감면 조문 × 취득일(KoreanLaw 농어촌특별세법 시행령 §4 연혁 실독 2026-12-22)
 * - 종전 §74① 면제분(`legacy74_1`) = 「법 제4조제12호」 목록: 2022.12.31.까지 ⑥5호 · 2023.1.1.부터 ⑦5호.
 *   2024.2.29.부터 ⑦5호에 「제74조제1항」이 없다 — 법률 제19232호 부칙 §11①(재개발 소유자 · 관리처분 인가 2023.1.1. 전 = `addendum11`)만
 *   영 제34275호 부칙 제2조②로 종전 규정(⑦5호 · 2023.1.1. 이후 취득만 — 경로 ⓒ 2020~2022 취득은 해당 없음). 그 밖은 국민주택 규모 이하 주택이면 농어촌특별세법 §4 9호, 아니면 비과세 근거가 없어
 *   감면분 농특세 과세(§5①1호 감면세액 × 100분의 20) — 근거를 비워(`basis` 빈 배열) 돌려주면 `computeReductionSurtax`가 과세한다
 *   (시행령 부칙 어디에도 법률 제16865호 부칙 §17을 가리키는 경과조치가 없다 · KoreanLaw 실독 2026-12-22).
 *   부칙 제2조① 「이 영 시행 이후 지방세를 감면받는 경우부터」는 취득일 기준인지 신고·결정 시점 기준인지 정한 직접 해석례가 없다(확인 필요).
 *   엔진은 납세의무 성립(취득일) 기준으로 판정한다(`RURAL_74_1_DELISTED_FROM` · 국세기본법 §21②9호·농어촌특별세법 §2②1호·지방세기본법 §34①1호,
 *   이미 성립한 납세의무에 소급과세 금지 국세기본법 §18②와 정합) — 2024.2.28. 이전 취득으로 같은 사실관계면 그 해석 한계를 고지한다.
 *   (창업 §58의3 AF-15는 부칙이 신고·결정·경정을 명시하고 계산하지 않고 막는 구조라 이 경로와 방식이 다르다.)
 * - 현행 ④⑤ · 종전 ⑤3호 과세분 경감 · 종전 §74③(`list8`) = 「법 제4조제8호」 목록: 2022.12.31.까지 ③ · 2023.1.1.부터 ④.
 * 순서는 12호 → 8호.
 */
export function urbanRedevRuralBasis(
  acquisitionDate: string,
  p: { legacy74_1: boolean; list8: boolean; addendum11: boolean; seominScale: boolean; overlapV10?: boolean; seominPartial?: boolean },
): { basis: string[]; notice?: string } {
  // 반환 basis가 빈 배열 = 감면분 농특세 비과세 근거 없음(과세) — 종전 ① 면제분만 있는 경로라 `list8`이 함께 서지 않는다(부칙 §11① 밖 = 경로 ⓐ · 과세분 경감 없음)
  const d = acquisitionDate.slice(0, 10);
  const basis: string[] = [];
  let notice: string | undefined;
  if (p.legacy74_1) {
    if (d < C.RURAL_74_1_DELISTED_FROM) {
      const listed = ruralDecreeListBasis(d, U.RURAL_EXEMPT_URBAN_REDEV_LEGACY_74_1, U.RURAL_EXEMPT_URBAN_REDEV_LEGACY_74_1_4_6_5);
      basis.push(listed);
      // 부칙 제2조① 해석 한계 — 부칙 §11① 밖 · 국민주택 규모 초과·비주택이면 신고·결정 시점 기준으로 읽을 때 개정규정(과세) 대상(확인 필요)
      // 일부만 서민주택(partial)이면 서민주택이 아닌 부분이 그 대상이다 — 고지를 유지한다
      if (!p.addendum11 && (!p.seominScale || p.seominPartial)) {
        // 2024.2.29. 개정 대상은 ⑦5호 — 2022.12.31. 이전 취득(⑥5호)이면 2023.1.1.부터 같은 목록이 ⑦5호라는 점을 함께 적는다
        const moved = listed === U.RURAL_EXEMPT_URBAN_REDEV_LEGACY_74_1 ? "" : `같은 목록은 2023.1.1.부터 ${U.RURAL_EXEMPT_URBAN_REDEV_LEGACY_74_1}이고 `;
        notice = `감면분 농어촌특별세는 취득일(납세의무 성립일) 기준으로 ${listed} 비과세로 계산했습니다 — ${moved}2024.2.29. 개정(영 제34275호)으로 ${U.RURAL_EXEMPT_URBAN_REDEV_LEGACY_74_1}에서 「제74조제1항」이 빠졌고, 개정규정은 「이 영 시행 이후 지방세를 감면받는 경우부터」 적용합니다(부칙 제2조①). 이를 취득일 기준으로 보는지 신고·결정 시점 기준으로 보는지 정한 해석례가 없습니다 — 신고·결정 시점 기준이면 국민주택 규모를 넘는 주택·배율을 넘는 부수토지나 주택이 아닌 것은 감면세액의 20%가 더해질 수 있습니다(확인 필요).`;
      }
    } else if (p.addendum11) {
      basis.push(U.RURAL_EXEMPT_URBAN_REDEV_LEGACY_74_1);
      notice = `감면분 농어촌특별세 비과세 근거 ${U.RURAL_EXEMPT_URBAN_REDEV_LEGACY_74_1}는 2024.2.29. 개정으로 「제74조제1항」이 빠졌으나, 같은 개정 시행령 부칙 제2조②가 법률 제19232호 부칙 제11조제1항에 따라 종전 §74①로 면제받는 경우는 종전 규정에 따르도록 정해 비과세로 계산했습니다.`;
      // V-10 — 감면 계산은 법률 제16865호 부칙 §17(2019.12.31.까지 시행본 종전 ①)로 했는데 부칙 제2조②의 「종전」은 제19232호로 개정되기 전 ①(2020.1.15. 시행본)이다.
      // 같은 취득이 제19232호 부칙 §11① 요건도 갖춰 그 부칙에 해당한다고 보고 ⑦5호 비과세를 유지한다 — 겹침 자체가 계획서 V-10 확인 필요
      if (p.overlapV10) {
        notice += ` 감면 계산은 법률 제16865호 부칙 제17조에 따른 2020.1.1. 전 사업시행계획 인가 경과조치(종전 §74①)로 했고, 같은 취득이 법률 제19232호 부칙 제11조제1항 요건도 갖춰 위 부칙 제2조②를 적용했습니다 — 두 경과조치가 겹치는 경우의 적용은 확인 필요.`;
      }
    } else if (p.seominScale) basis.push(ACQUISITION.RURAL_EXEMPT_SEOMIN_REDUCTION);
    else {
      // 비과세 근거 없음 → 감면분 농특세 과세(농특세법 §5①1호 감면세액 × 100분의 20) — basis를 비워 돌려준다
      notice = `2024.2.29. 이후 감면분은 ${U.RURAL_EXEMPT_URBAN_REDEV_LEGACY_74_1}에 「제74조제1항」이 없고 같은 개정 시행령 부칙 제2조②는 법률 제19232호 부칙 제11조제1항의 경우만 종전 규정에 따르도록 해, 2020.1.1. 전 사업시행계획 인가 경과조치로 받는 종전 §74① 면제는 서민주택(국민주택 규모 이하 주택과 배율 이내 부수토지 · ${ACQUISITION.RURAL_EXEMPT_SEOMIN_REDUCTION})이 아니면 감면분 농어촌특별세 과세 대상입니다 — 감면세액의 100분의 20(${ACQUISITION.RURAL_ON_REDUCTION})을 납부세액에 더했습니다.`;
    }
  }
  if (p.list8) basis.push(ruralDecreeListBasis(d, U.RURAL_EXEMPT_URBAN_REDEV, U.RURAL_EXEMPT_URBAN_REDEV_4_3));
  return { basis, notice };
}
