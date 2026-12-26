/**
 * 겸용주택 **주택부분 조립** — 12억 안분·장기보유특별공제(`buildHousingPart`) + 조특법 §97의3·§97의4 임대 특례 · §98의2 특칙 + 그 고지.
 *
 * `transfer-tax-mixed-use.ts`(799줄)에서 분리했다(800줄 정책). 고지는 호출부 배열에 종전 순서대로 push한다.
 */
import { appurtenantLandLthdNoticeText } from "./appurtenant-land-lthd-rate";
import { mixedUseGiftTable2Notices } from "./one-house/gift-table2-notice";
import { resolveMixedLandHoldingResidence } from "./transfer-land-holding-residence";
import type { LaterLandExclusionCause } from "./later-land-residence";
import { landHoldingResidenceCapNotice } from "./transfer-land-holding-residence-notice";
import type { Rental97Result } from "./transfer-reductions/types";
import type { UnsoldHybridResult } from "./transfer-reductions/unsold-hybrid";
import { highValueExcessRulingNoticeText } from "./transfer-tax-appurtenant-land";
import { buildHousingPart } from "./transfer-tax-mixed-use-helpers";
import { applyMixedRental97, withPartLthd } from "./transfer-tax-mixed-use-rental97";
import { applyMixedUnsold982 } from "./transfer-tax-mixed-use-unsold982";
import type { MixedPartLthdEcho, MixedUseAssetInput, MixedUseHousingPart } from "./types/transfer-mixed-use.types";
import { MIXED_USAGE_CHANGE_HIGH_VALUE_NOTICE, mixedConversionLthdNotice, resolveMixedUsageChange } from "./transfer-tax-mixed-use-usage-change";
import { mixedUsageChangeLthdSpecialNotice } from "./transfer-tax-mixed-use-usage-change";
import { TRANSFER_REDUCTION_ARTICLE } from "./legal-codes/transfer-house";

type BuildArgs = Parameters<typeof buildHousingPart>;

/** 장특 특례 감면 id → 조문(고지용) — SR1225-136(결정 15) */
const LTHD_SPECIAL_ARTICLES = [
  ["rental_97_3", TRANSFER_REDUCTION_ARTICLE.RENTAL_97_3],
  ["rental_97_4", TRANSFER_REDUCTION_ARTICLE.RENTAL_97_4],
  ["unsold_98_2", TRANSFER_REDUCTION_ARTICLE.UNSOLD_98_2],
] as const;

export function assembleMixedHousingPart(args: {
  asset: MixedUseAssetInput;
  transferDate: Date;
  transferPrice: number;
  apportionment: BuildArgs[0];
  housingAcqResult: BuildArgs[1];
  housingGainSplit: BuildArgs[2];
  excessResult: BuildArgs[3];
  table2ResidenceYears: number;
  isOneHouseExempt: boolean;
  isUnregistered: boolean;
  surchargeLthdExcluded: boolean;
  laterLandExclusionCause: LaterLandExclusionCause | null;
  extensionLand: BuildArgs[15];
  /** SR1225-136 — 바꾼 부분을 비과세에서 뗀다(`judgeMixedUseOneHouseExemption`의 `usageChangeCarve`) */
  usageChangeCarve: BuildArgs[16];
  /** L-10 — §154③ 본문이면 고가 판정은 건물 전체(§156②). 단서면 undefined → 주택분으로 판정. */
  highValueJudgmentBase: number | undefined;
  /** 영 §155⑳ 거주주택으로 비과세를 판정했는가 */
  isRentalResidence: boolean;
  warnings: string[];
}): { housingPart: MixedUseHousingPart; rental97Detail?: Rental97Result; unsold982Detail?: UnsoldHybridResult; lthdSpecialNotices: string[] } {
  const { asset, transferDate, housingGainSplit, isOneHouseExempt, isUnregistered, surchargeLthdExcluded, laterLandExclusionCause, warnings } = args;
  const laterLandExemptExcluded = laterLandExclusionCause !== null;

  // ─── 🔴 2026-08-10 — 용도변경일 기반 LTHD **시간 비례 분할을 폐지**했다 ───
  //
  // 종전에는 `usageChangeDate`가 있으면 양도차익을 t1:t2로 쪼개고 각 조각에 **부분 보유연수**로
  // LTHD를 매겼다(`applyUsagePeriodSplit`). 근거로 「집행기준 89-154-24 취지」를 달았으나
  // 그 집행기준은 점포→주택 용도변경 시 **주택 사용기간 통산**(보유기간 계산)이지 LTHD 분할 근거가 아니다. 법문·예규는 분할과 반대다:
  //
  //   ① 「소득세법」 §95④ — "제2항에서 규정하는 자산의 **보유기간은 그 자산의 취득일부터
  //      양도일까지**로 한다." 예외는 §97의2①(이월과세)과 가업상속공제 **둘뿐**이다.
  //   ② **사전-2021-법령해석재산-0333**(법령해석과-4781, 2021.12.31.) — 겸용주택의 **주택부분을
  //      상가로 용도변경**하여 양도한 사안에서 "§95②  장기보유특별공제율 적용을 위한
  //      **보유기간 기산일은 해당 겸용주택의 취득일**로 하는 것임".
  //   ③ **사전-2022-법규재산-0427**(법규과-1472, 2022.06.12.) — 고가 겸용주택에서
  //      "**보유기간(해당 겸용주택의 취득일부터 양도일까지 기간)**" 이라 못박고, 표2는
  //      "**주택 부분에 해당하는 건물 및 부수토지에 한정**"해 적용한다 ⇒ 나누는 축은
  //      **기간이 아니라 부분(면적)**이다.
  //   ④ 입법자는 기간을 나눌 때 **명문으로** 나눈다 — 재개발 §166⑤(구성요소별 보유기간),
  //      §95⑤(비주택→주택: 기간별 **공제율 합산**, 양도차익 분할이 아니다).
  //
  // ✅ **「용도변경일 기산」(사전-2022-법규재산-0684·0881)은 겸용에 적용하지 않는다** — 2026-08-11 확정.
  //    ❌ 「미구현이니 언젠가 넣자」로 읽지 말 것. 근거 셋:
  //    ① 두 예규는 **양도 시점 주택 부분이 0**인 사안이다(0881도 「건물 전체가 근린생활시설」).
  //       이 앱에선 겸용이 아니라 **일반건물 경로**로 흐르고, 거기엔 구현돼 있다(PR #1185).
  //    ② 겸용을 다룬 예규는 반대 축을 반복 확인한다 — 사전-2022-법규재산-0427 · 서면-2018-부동산-0115:
  //       「보유기간은 취득일부터 양도일까지」이고 **나누는 축은 부분(면적)**이다.
  //    ③ §95④ 단서의 기산일 예외는 §97의2①·가업상속공제 **둘뿐**이고, 겸용 유지 사안 해석례는
  //       **0건**이다. 근거 없이 공제를 줄이는 방향으로 확장할 수 없다.
  //    ⇒ 주택분이 §104⑦ 각 호에 해당하면 **기산일이 아니라 배제**이고, 그건 위
  //       `surchargeLthdExcluded`가 이미 담당한다. anchor UC-4·UC-5.
  //    ⚠️ 이 단락은 **장특 기산일**만이다. 상가 → 주택의 1세대1주택 비과세 보유기간 · §155① 순서는 영 §154⑤ 단서로 용도변경일부터 본다
  //       (SR1225-136 · 결정 Q-54 — `transfer-tax-mixed-use-usage-change.ts`).
  const general = buildHousingPart(
    args.apportionment,
    args.housingAcqResult,
    housingGainSplit,
    args.excessResult,
    asset.residencePeriodYears,
    args.table2ResidenceYears,
    isOneHouseExempt,
    isUnregistered,
    surchargeLthdExcluded,
    // §155의3 상생임대 — 표2 거주요건 면제 (P5-c). 비과세 판정과 **같은 필드**다.
    asset.winWinRentalHouse,
    args.highValueJudgmentBase,
    // §155의3① 2026 개정(제36737호) 양도기한 판정용 — 단건과 같은 필드.
    transferDate,
    // §155의3①1호 「취득한 후 체결」 — 비과세 판정과 같은 취득일(건물 취득일 = 주택 부분 취득일).
    asset.buildingAcquisitionDate,
    laterLandExemptExcluded,
    // 토지를 건물보다 나중에 취득했으면 주택분 토지 거주분은 토지 보유기간 중 거주(분리취득과 같은 leaf · 검증 위반이면 throw)
    resolveMixedLandHoldingResidence(asset, transferDate),
    args.extensionLand,
    args.usageChangeCarve,
  );
  // SR1225-136(사용자 결정 15) — 조특법 §97의3 · §97의4 · §98의2 특례는 당초 주택분에만 붙인다. 바꾼 부분(취득일부터 표1 — `usageChangePart`)을
  //   뗀 주택분을 특례에 넘기고, 특례가 파트 공제를 다시 썼으면 바꾼 부분 몫을 그대로 더한다. 함께 양도 «바꾼 부분» 카드도 특례를 싣지 않는다.
  const original = withoutUsageChangePart(general);
  const rental97 = applyMixedRental97({
    asset, transferDate, housingPart: original,
    lthdExcluded: isUnregistered || surchargeLthdExcluded,
    isRentalResidence: args.isRentalResidence,
  });
  const unsold982 = applyMixedUnsold982({ asset, transferDate, transferPrice: args.transferPrice, housingPart: rental97.housingPart, isUnregistered });
  const specialArticles = [
    ...(rental97.housingPart !== original ? [rental97.detail?.effectCategory === "long_term_holding_additional" ? TRANSFER_REDUCTION_ARTICLE.RENTAL_97_4 : TRANSFER_REDUCTION_ARTICLE.RENTAL_97_3] : []),
    ...(unsold982.housingPart !== rental97.housingPart ? [TRANSFER_REDUCTION_ARTICLE.UNSOLD_98_2] : []),
  ];
  const assembled = specialArticles.length === 0 ? general : original === general ? unsold982.housingPart : withUsageChangePartBack(unsold982.housingPart, general);
  const housingPart = laterLandExclusionCause ? { ...assembled, laterLandExclusionCause } : assembled;
  // 고지 — 특례가 당초 주택분을 다시 썼을 때, 또는 당초 주택분 과세분이 없어(12억 이하 비과세) 고른 특례가 바꾼 부분에만 닿았을 때.
  //   바꾼 부분이 다주택 중과로 장특 배제여도 고른 특례가 그 부분에 붙지 않았다는 사실은 알린다(D2-R5 — 문구만 «배제»로).
  const noticeArticles =
    original === general
      ? []
      : specialArticles.length > 0
        ? specialArticles
        : original.proratedTaxableGain <= 0
          ? LTHD_SPECIAL_ARTICLES.filter(([type]) => asset.reductions?.some((r) => r.type === type)).map(([, article]) => article)
          : [];
  const lthdSpecialNotices = [
    ...(rental97.notice ? [rental97.notice] : []),
    ...unsold982.notices,
    ...(noticeArticles.length > 0 ? [mixedUsageChangeLthdSpecialNotice(noticeArticles, general.usageChangePart?.surchargeLthdExcluded === true)] : []),
  ];
  warnings.push(...lthdSpecialNotices);

  const landCapNotice = landHoldingResidenceCapNotice(housingPart.landHoldingResidenceCap, "years"); // 겸용은 정수 연수 입력 — 연 단위로 적는다
  if (landCapNotice && !housingPart.isExempt) warnings.push(landCapNotice);
  warnings.push(...mixedUseGiftTable2Notices(asset, transferDate, isOneHouseExempt, housingPart)); // 증여 전 거주 표2 통산 확인 필요(일반 경로와 같은 고지)
  // 고가주택(일부 비과세) + 배율 초과 — 어떤 산식으로 안분했는지 결과에 남긴다(단일 주택 `highValueExcessFormulaNotice`와 같은 문구).
  //   G-3(나중 취득 토지)이 겹치면 회신 방식을 쓰지 않았다고 밝힌다. 12억 이하·비과세 아님은 이 산식이 닿지 않아 고지가 없다.
  if (housingPart.nonBusinessTransferredGain !== 0 && isOneHouseExempt && !housingPart.isExempt) {
    warnings.push(highValueExcessRulingNoticeText(transferDate, laterLandExclusionCause ?? false));
  }
  // SR1225-136 — 12억원 판정 가액 · 안분 범위(추가 결정 5) · §95⑤ 혼합 공제율 미적용(Q-54 (4)) 확인 필요
  //   함께 양도 카드도 같은 배열(`lthdSpecialNotices`)로 받는다.
  const usageChangeNotices = [
    ...(args.usageChangeCarve && isOneHouseExempt && !housingPart.isExempt ? [MIXED_USAGE_CHANGE_HIGH_VALUE_NOTICE] : []),
    ...(args.usageChangeCarve
      ? []
      : [mixedConversionLthdNotice(resolveMixedUsageChange(asset), transferDate, isOneHouseExempt && !housingPart.isExempt && housingPart.longTermDeductionTable === 2)]),
  ].filter((n): n is string => n !== undefined);
  warnings.push(...usageChangeNotices);
  lthdSpecialNotices.push(...usageChangeNotices);
  // 기본통칙 95-0…1 — 토지분 공제율이 토지 자신의 보유연수 값과 달라졌을 때만 고지한다(일반 분리취득 경로와 같은 문구·조건). 비과세면 장특이 없다.
  const landAppurtenant = housingPart.appurtenantLthd;
  if (landAppurtenant?.changedFromOwnYears && !housingPart.isExempt) {
    warnings.push(appurtenantLandLthdNoticeText({ landHoldingYears: housingGainSplit.landHoldingYears, ...landAppurtenant }));
  }
  return { housingPart, rental97Detail: rental97.detail, unsold982Detail: unsold982.detail, lthdSpecialNotices };
}

/** SR1225-136(결정 15) — 바꾼 부분의 표1 공제 echo가 있으면 주택분 · 파트 echo에서 그 몫(양도차익 · 보유분 공제)을 뺀 당초 주택분. 없으면 그대로. */
function withoutUsageChangePart(h: MixedUseHousingPart): MixedUseHousingPart {
  const u = h.usageChangePart;
  const p = h.partLthd;
  if (!u || !p || u.landDeduction === undefined || u.buildingDeduction === undefined) return h;
  const minus = (e: MixedPartLthdEcho, gain: number, ded: number): MixedPartLthdEcho => ({
    ...e, taxableGain: e.taxableGain - gain, longTermDeduction: e.longTermDeduction - ded, holdingDeductionAmount: e.holdingDeductionAmount - ded,
  });
  const land = minus(p.land, u.landGain, u.landDeduction);
  const building = minus(p.building, u.buildingGain, u.buildingDeduction);
  return withPartLthd({ ...h, proratedTaxableGain: h.proratedTaxableGain - u.landGain - u.buildingGain }, land, building);
}

/** 특례가 다시 쓴 당초 주택분에 바꾼 부분(표1 · 보유분)을 그대로 더한다 — 과세 양도차익 · 소득금액은 주택분 전체(`general`)로 돌린다. */
function withUsageChangePartBack(special: MixedUseHousingPart, general: MixedUseHousingPart): MixedUseHousingPart {
  const u = general.usageChangePart!;
  const p = special.partLthd!;
  const plus = (e: MixedPartLthdEcho, gain: number, ded: number): MixedPartLthdEcho => ({
    ...e, taxableGain: e.taxableGain + gain, longTermDeduction: e.longTermDeduction + ded, holdingDeductionAmount: e.holdingDeductionAmount + ded,
  });
  const land = plus(p.land, u.landGain, u.landDeduction!);
  const building = plus(p.building, u.buildingGain, u.buildingDeduction!);
  return withPartLthd({ ...special, proratedTaxableGain: general.proratedTaxableGain, usageChangePart: u }, land, building);
}
