/**
 * 단기재상속세액공제(§30) 입력 — ④ 변환과 ⑧·⑫ 공용 검증 (단일 소스).
 *
 * 첫 번째 1차 상속은 평면 필드 `shortTermReinherit*`, 두 번째부터는 `shortTermReinheritExtraPriors`
 * (세액공제 리뷰 N-25, 사용자 결정 2026-12-29 — 설계 inheritance-short-term-reinherit-multiple-priors).
 */
import { isUnrealIsoDate } from "./prior-gift-date-rule";
import { parseAmount } from "./number-parse";
import {
  isShortTermReinheritPre2020Regime,
  SHORT_TERM_REINH_PRE2020_START,
  shortTermReinheritOrdinal,
} from "@/lib/tax-engine/credits/short-term-reinheritance";
import type { InheritanceTaxCreditInput } from "@/lib/tax-engine/types/inheritance-gift.types";

/** 화면의 1차 상속 한 건(문자열 입력) */
export interface ShortTermReinheritPriorForm {
  priorDeathDate: string;
  taxPaid: string;
  priorEstateValue: string;
  priorTaxEquivalent: string;
  /** 선택 입력 — 옛 이력의 추가 건에는 없다 */
  priorTaxableValue?: string;
  assets: { name: string; value: string }[];
}

/** 두 번째부터의 1차 상속 → 엔진 입력. 빈 건도 남긴다 — 아래 검증이 입력하거나 지우라고 한다. */
export function shortTermReinheritExtraPriorsInput(
  rows: readonly ShortTermReinheritPriorForm[] | undefined,
  deathDate: string,
): InheritanceTaxCreditInput["shortTermReinheritExtraPriors"] {
  if (!rows || rows.length === 0) return undefined;
  return rows.map((r) => ({
    priorDeathDate: r.priorDeathDate || undefined,
    taxPaid: parseAmount(r.taxPaid) || undefined,
    priorEstateValue: parseAmount(r.priorEstateValue) || undefined,
    // 구 §30③ 구간에서만 보낸다. 0 허용, 빈 값=미입력
    priorTaxEquivalent:
      isShortTermReinheritPre2020Regime(deathDate) && r.priorTaxEquivalent.trim() !== ""
        ? parseAmount(r.priorTaxEquivalent)
        : undefined,
    priorTaxableValue: parseAmount(r.priorTaxableValue ?? "") || undefined,
    assets: shortTermReinheritAssetsInput(r.assets),
  }));
}

/**
 * ④ 재상속분 재산 목록 → 엔진 입력. 이름도 가액도 없는 행만 뺀다 — 이름만 적은 행을 지우면 「전부 재상속」으로 계산돼 버리므로
 * 가액 0으로 남겨 아래 검증이 막게 한다(세액공제 리뷰 N-21, 사용자 결정 2026-12-28).
 */
export function shortTermReinheritAssetsInput(
  rows: readonly { name: string; value: string }[],
): InheritanceTaxCreditInput["shortTermReinheritAssets"] {
  const out = rows
    .map((a) => ({ name: a.name.trim() || undefined, priorValue: parseAmount(a.value) }))
    .filter((a) => a.name !== undefined || a.priorValue > 0);
  return out.length > 0 ? out : undefined;
}

/** ⑫ 경로(`creditInput` 기준)와 ⑧ 메시지를 함께 돌려주는 §30 검증 결과 */
export interface ShortTermReinheritIssue {
  path: (string | number)[];
  message: string;
}

/**
 * 1차 상속 한 건의 검사 — #10 상속세 및 증여세법 §30② 단기재상속세액공제 교차검증 — 자동 안분 fallback 금지.
 *
 * 엔진은 전의 상속재산가액(분모)이 없으면 분수 = 1(전부재상속)로, 전의 산출세액이 없으면 공제 0으로
 * 조용히 계산한다(두 칸을 모두 비운 전부재상속은 허용하고 입력 화면·결과 「주의 사항」에 알린다). 신규 재산별 배열 모델 + legacy 단일 분수 모델 모두 처리. 첫 문제만 돌려준다.
 * ⑧ 체크리스트 「shortTermReinherit」 비활성이면 ④가 필드를 전부 빼므로 이 검증을 통과한다.
 */
function singlePriorIssue(
  credit:
    | Pick<
        InheritanceTaxCreditInput,
        | "shortTermReinheritAssets"
        | "shortTermReinheritPriorDeathDate"
        | "shortTermReinheritPriorEstateValue"
        | "shortTermReinheritAssetValue"
        | "shortTermReinheritTaxPaid"
        | "shortTermReinheritPriorTaxEquivalent"
        | "shortTermReinheritYears"
      >
    | undefined,
  deathDate: string | undefined,
): ShortTermReinheritIssue | null {
  if (!credit) return null;
  const assets = credit.shortTermReinheritAssets;
  const priorDeath = credit.shortTermReinheritPriorDeathDate;
  const priorEstate = credit.shortTermReinheritPriorEstateValue;
  const hasArrayAssets = assets != null && assets.length > 0;
  const hasLegacyAsset =
    credit.shortTermReinheritAssetValue != null && credit.shortTermReinheritAssetValue > 0;
  const hasPrior = priorEstate != null && priorEstate > 0;
  const issue = (path: (string | number)[], message: string) => ({ path, message });

  // 달력에 없는 날짜(2021-00-07) — 경과 구간이 NaN이 돼 공제가 말없이 0원이 됐다(세액공제 리뷰 N-29)
  if (isUnrealIsoDate(priorDeath)) {
    return issue(
      ["shortTermReinheritPriorDeathDate"],
      `단기재상속 §30: 1차(전의) 상속개시일(${priorDeath})이 달력에 없는 날짜입니다 — 월·일을 확인하세요.`,
    );
  }
  // 1차 상속개시일 없이 다른 값만 — 공제율(§30②2호)을 정할 수 없어 공제가 말없이 0원이 됐다(세액공제 리뷰 N-22).
  // 날짜 칸이 없던 때(2026-06-04 전)의 이력은 화면에 없는 「경과 연수」로 공제율을 정했다 — 2년 3개월을 2로 적으면 90%가 되지만
  // 조문(「3년 이내」)은 80%다. 햇수만으로는 구간을 가릴 수 없어 날짜를 받는다(리뷰 N-23).
  const hasOtherValue =
    (credit.shortTermReinheritTaxPaid ?? 0) > 0 ||
    hasPrior ||
    hasLegacyAsset ||
    (assets ?? []).some((a) => a.priorValue > 0);
  if (!priorDeath && hasOtherValue) {
    const legacyYears = credit.shortTermReinheritYears;
    return issue(
      ["shortTermReinheritPriorDeathDate"],
      `단기재상속 §30: 1차(전의) 상속개시일을 입력하세요 — ${
        legacyYears === undefined
          ? ""
          : `예전 입력의 「경과 연수 ${legacyYears}년」으로는 공제율 구간을 확인할 수 없습니다. `
      }경과 기간으로 공제율(상증법 §30②2호)을 정합니다. 이 공제를 받지 않으면 공제 항목에서 「단기재상속공제」 선택을 해제하세요.`,
    );
  }

  // 1차(전의) 상속개시일 ≤ 2차 상속개시일
  if (priorDeath && deathDate && priorDeath > deathDate) {
    return issue(
      ["shortTermReinheritPriorDeathDate"],
      "단기재상속 §30: 1차(전의) 상속개시일은 상속개시일보다 이후일 수 없습니다.",
    );
  }

  // ── 시기 구분 (2차 상속개시일) ──
  const applying =
    credit.shortTermReinheritTaxPaid != null && credit.shortTermReinheritTaxPaid > 0;
  if (applying && deathDate && deathDate < SHORT_TERM_REINH_PRE2020_START) {
    return issue(
      ["shortTermReinheritTaxPaid"],
      "단기재상속 §30: 상속개시일이 2002.12.31. 이전이면 이 계산기로 계산하지 않습니다(범위 밖).",
    );
  }
  if (applying && isShortTermReinheritPre2020Regime(deathDate)) {
    // 구 §30③ — 재상속분 재산가액 = 전의 상속재산가액 − 전의 상속세 상당액 (분모 필수)
    if (!hasPrior) {
      return issue(
        ["shortTermReinheritPriorEstateValue"],
        "단기재상속 §30: 2019.12.31. 이전 상속개시분은 전의 상속재산가액을 입력해야 합니다(구 §30③).",
      );
    }
    if (credit.shortTermReinheritPriorTaxEquivalent == null) {
      return issue(
        ["shortTermReinheritPriorTaxEquivalent"],
        "단기재상속 §30: 2019.12.31. 이전 상속개시분은 전의 상속세 상당액을 입력해야 합니다(구 §30③ — 납부하지 않았어도 뺍니다).",
      );
    }
  }

  if (hasArrayAssets) {
    // ── 재산별 배열 모델 (집행 30-22-1②) ──
    const blank = assets!.findIndex((a) => a.priorValue <= 0);
    if (blank >= 0) {
      const name = assets![blank].name?.trim();
      return issue(
        ["shortTermReinheritAssets", blank, "priorValue"],
        `단기재상속 §30: 재상속분 재산 ${name ? `「${name}」` : `${blank + 1}번째 행`}의 가액(1차 상속 당시 평가액)을 입력하세요. 재상속되지 않은 재산이면 그 행을 삭제하세요.`,
      );
    }
    if (!hasPrior) {
      return issue(
        ["shortTermReinheritPriorEstateValue"],
        "단기재상속 §30: 재상속분 재산을 입력한 경우 전의 상속재산가액(분모)을 입력해야 합니다.",
      );
    }
    if (credit.shortTermReinheritTaxPaid == null || credit.shortTermReinheritTaxPaid <= 0) {
      return issue(
        ["shortTermReinheritTaxPaid"],
        "단기재상속 §30: 재상속분 재산을 입력한 경우 전의 상속세 산출세액을 입력해야 합니다.",
      );
    }
    let sum = 0;
    for (let i = 0; i < assets!.length; i++) {
      const a = assets![i];
      // 각 재산 priorValue ≤ 전의 상속재산가액 (비율≤1, 집행 30-22-1③)
      if (a.priorValue > priorEstate!) {
        return issue(
          ["shortTermReinheritAssets", i, "priorValue"],
          `단기재상속 §30: 재상속분 재산 "${a.name ?? ""}" 가액이 전의 상속재산가액을 초과할 수 없습니다.`,
        );
      }
      sum += a.priorValue;
    }
    // Σ priorValue ≤ 전의 상속재산가액 (재상속분 합 ≤ 전상속재산)
    if (sum > priorEstate!) {
      return issue(
        ["shortTermReinheritAssets"],
        "단기재상속 §30: 재상속분 재산가액 합계가 전의 상속재산가액을 초과할 수 없습니다.",
      );
    }
    return null;
  }

  // ── legacy 단일 분수 모델 (§30②1호) — 분자·분모 동반 입력 강제 ──
  if (hasLegacyAsset && !hasPrior) {
    return issue(
      ["shortTermReinheritPriorEstateValue"],
      "단기재상속 §30②1호 안분: 재상속분 재산가액을 입력한 경우 전의 상속재산가액도 함께 입력해야 합니다.",
    );
  }
  if (!hasLegacyAsset && hasPrior) {
    return issue(
      ["shortTermReinheritAssetValue"],
      "단기재상속 §30②1호 안분: 전의 상속재산가액을 입력한 경우 재상속분 재산가액도 함께 입력해야 합니다.",
    );
  }
  if (hasLegacyAsset && hasPrior && credit.shortTermReinheritAssetValue! > priorEstate!) {
    return issue(
      ["shortTermReinheritAssetValue"],
      "단기재상속 §30②1호: 재상속분 재산가액(분자)이 전의 상속재산가액(분모)을 초과할 수 없습니다.",
    );
  }
  return null;
}

/** 추가 건의 검사 경로 — 한 건 검사의 평면 필드 이름을 배열 원소 키로 */
const EXTRA_PATH_KEY: Record<string, string> = {
  shortTermReinheritPriorDeathDate: "priorDeathDate",
  shortTermReinheritTaxPaid: "taxPaid",
  shortTermReinheritPriorEstateValue: "priorEstateValue",
  shortTermReinheritPriorTaxEquivalent: "priorTaxEquivalent",
  shortTermReinheritAssets: "assets",
  // 옛 단일 분자 — 추가 건에는 그 칸이 없어 재산 목록을 가리킨다
  shortTermReinheritAssetValue: "assets",
};

type ShortTermCredit = Parameters<typeof singlePriorIssue>[0];

/**
 * ⑧·⑫ 검증. 1차 상속이 한 건이면 종전 검사 그대로다. 두 건 이상이면 건마다 같은 검사를 하고, 모든 건에 상속개시일과
 * 전의 산출세액을 요구한다(비면 그 건의 공제가 말없이 0원이 된다).
 */
export function shortTermReinheritIssue(
  credit:
    | (NonNullable<ShortTermCredit> & Pick<InheritanceTaxCreditInput, "shortTermReinheritExtraPriors">)
    | undefined,
  deathDate: string | undefined,
): ShortTermReinheritIssue | null {
  if (!credit) return null;
  const extras = credit.shortTermReinheritExtraPriors ?? [];
  if (extras.length === 0) return singlePriorIssue(credit, deathDate);

  const priors: NonNullable<ShortTermCredit>[] = [
    credit,
    ...extras.map((p) => ({
      shortTermReinheritPriorDeathDate: p.priorDeathDate,
      shortTermReinheritTaxPaid: p.taxPaid,
      shortTermReinheritPriorEstateValue: p.priorEstateValue,
      shortTermReinheritPriorTaxEquivalent: p.priorTaxEquivalent,
      shortTermReinheritAssets: p.assets,
    })),
  ];
  for (let i = 0; i < priors.length; i++) {
    const p = priors[i];
    const at = (field: string, rest: (string | number)[] = []) =>
      i === 0 ? [field, ...rest] : ["shortTermReinheritExtraPriors", i - 1, EXTRA_PATH_KEY[field] ?? field, ...rest];
    const label = `단기재상속 §30 (1차 상속 ${shortTermReinheritOrdinal(i)}): `;
    const empty =
      !p.shortTermReinheritPriorDeathDate &&
      !p.shortTermReinheritTaxPaid &&
      !p.shortTermReinheritPriorEstateValue &&
      p.shortTermReinheritPriorTaxEquivalent === undefined &&
      !(p.shortTermReinheritAssets?.length ?? 0);
    if (i > 0 && empty) {
      return {
        path: at("shortTermReinheritPriorDeathDate"),
        message: `${label}추가한 1차 상속이 비어 있습니다 — 입력하거나 삭제하세요.`,
      };
    }
    if (!p.shortTermReinheritPriorDeathDate) {
      return { path: at("shortTermReinheritPriorDeathDate"), message: `${label}1차(전의) 상속개시일을 입력하세요.` };
    }
    if (!((p.shortTermReinheritTaxPaid ?? 0) > 0)) {
      return {
        path: at("shortTermReinheritTaxPaid"),
        message: `${label}전의 상속세 산출세액을 입력하세요. 그 상속에 상속세가 부과되지 않았으면 이 1차 상속을 삭제하세요(§30① 「전의 상속세가 부과된 상속재산」).`,
      };
    }
    const found = singlePriorIssue(p, deathDate);
    if (found) {
      const [field, ...rest] = found.path as [string, ...(string | number)[]];
      return { path: at(field, rest), message: found.message.replace(/^단기재상속 §30[^:]*: /, label) };
    }
  }
  return null;
}
