"use client";

/**
 * 판정 메뉴에서 **넘겨받은 사실** — 계산기 ⑤ 읽기 전용 요약 (P5-a)
 *
 * 계획서 §5.3 「계산기 안에서 넘겨받은 **특례 사실**은 읽기 전용이다 — 수정은 「판정 메뉴에서 수정」」.
 *
 * ## 🔑 왜 읽기 전용인가
 *
 * §155의2·§155의3은 계산기에 **입력 위젯을 만들지 않기로 했다**(D-4). 여기서 편집하게 하면
 * 그 결정이 뒤집히고, 같은 특례를 두 화면에서 서로 다르게 입력할 수 있게 된다.
 *
 * ## 🔑 이 카드는 **판정 결과를 말하지 않는다**
 *
 * 「상생임대 요건 충족」 같은 결론을 여기 쓰면 계산기가 판정을 두 번 하는 셈이 된다. 보여 주는
 * 것은 **사용자가 판정 메뉴에 넣은 사실**뿐이고, 결론은 결과 화면이 엔진 값으로 말한다
 * (`feedback_aggregate_display_rederives_engine_value`).
 */
import { unconfirmedTempTwoHouseProviso4ho } from "@/lib/calc/exemption-proviso-payload";
import { OpenSourceJudgmentLink } from "./OpenSourceJudgmentLink";
import type { Rental4hoFormSlice } from "@/lib/calc/rental-4ho-proviso";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import type { OneHouseJudgmentExtraFields } from "@/lib/stores/one-house-extra-fields.types";
import type { TransferFormData } from "@/lib/stores/calc-wizard-form.types";
import type { TemporaryTwoHouseDates } from "@/lib/calc/household-house-count";
import { eraFormWithOriginDates } from "@/lib/calc/temporary-two-house-era-facts";
import { effectiveProvisoReason, type ProvisoMode } from "@/lib/calc/transfer-tax-api-helpers";
import { completionDeadlineYearsLabel, regulatedShortenedClauseRefOf } from "@/lib/calc/one-house-era-labels";

/**
 * 계산기에서 **편집 위젯이 사라진** §89② 권리 예외 13필드 (P6-a).
 *
 * 🔴 이 필드들은 `TransferFormData` **flat**이고 ④가 계속 읽는다. 위젯만 없앴으므로 값은
 *    살아서 세액을 바꾼다 — 화면이 말하지 않으면 **보이지 않는 값이 세액을 바꾸는** 상태가 된다.
 */
export type ImportedRightsSlice = Pick<
  TransferFormData,
  | "rightThreeYearExceptionKind"
  | "rightNewHouseCompletionDate"
  | "rightMovedInWithin3Years"
  | "rightResidedOneYearOrMore"
  | "rightDisposalDelayReason"
  | "rightDisposedByThatMethod"
  | "generalHouseGiftedFromDecedentWithin2yr"
  | "generalHouseGiftDate"
  | "inheritedRightChoiceWhenBothHeld"
  | "mergedHouseholdFirstHouseKind"
  | "mergedHouseholdAcquiredAfterApproval"
  | "mergedHouseholdResidedOneYear"
  | "mergedHouseholdOwnedBeforeRight"
>;

/** `years` — 「완성된 후 N년 이내」(§156의2④1호)의 N. 양도일 연혁이라 호출부가 leaf로 구해 넘긴다. */
const r3yKind = (years: string): Record<string, string> => ({
  new_house: `신축주택 완성 후 ${years} 내 전입`,
  before_completion: "완성 전 양도",
  delay: "처분 지연 사유",
  none: "해당 없음",
});
const MERGED_KIND: Record<string, string> = {
  house_only: "주택만",
  initial_right: "원조합원 입주권",
  succeeded_right: "승계조합원 입주권",
  presale_right: "분양권",
  right_only: "권리만",
  temporary_two_house: "일시적 2주택",
  none: "해당 없음",
};
const INHERITED_CHOICE: Record<string, string> = {
  redevelopment_right: "조합원입주권",
  presale_right: "분양권",
};

/**
 * 계산기에서 **편집 위젯이 사라진** ③ 특례 필드 (P6-b).
 *
 * 🔴 권리 13필드와 같은 이유로 필요하다 — flat 필드라 ④가 계속 읽는다. 특히 P6-b **이전에**
 *    저장한 이력은 이 값들을 갖고 있고, 다시 열면 화면 어디에도 나타나지 않은 채 세액을
 *    바꾼다(OH-21).
 *
 * 🔑 §155⑧·합가는 **넣지 않는다** — 계산기에 편집 칸이 그대로 있다. 읽기 전용 요약에 또
 *    적으면 같은 값이 두 번 보이고, 어느 쪽이 정본인지 알 수 없게 된다.
 */
export type ImportedSpecialsSlice = Pick<
  TransferFormData,
  | "temporaryTwoHouseSpecial"
  | "newHouseAcquisitionDate"
  | "publicInstitutionRelocation"
  | "disposalDelayReason"
  | "disposalDelayDisposedByThatMethod"
  | "newHouseRegulatedAtAcquisition"
  | "prevHouseRegulatedAtNewAcquisition"
  | "newHouseContractDate"
  | "newHouseMoveInDate"
  | "newHouseExistingTenant"
  | "newHouseTenantLeaseEndDate"
  | "culturalHeritageHouseSpecial"
  | "ruralHouseSpecial"
  | "ruralHouseKind"
  | "replacementHouseSpecial"
  | "replBusinessApprovalDate"
  | "replCompletionDate"
  | "replSoldBeforeCompletion"
  | "replResidenceMonths"
  | "replWillResideNewHouse"
  | "provisoReason"
  | keyof Rental4hoFormSlice
>;

/** ⑤ 위젯(③ 농어촌 라디오)의 value·label 그대로 — 두 벌이면 한쪽만 개정 반영된다. */
const RURAL_KIND: Record<string, string> = {
  inherited: "1호 상속",
  farm_exit: "2호 이농",
  return_to_farm: "3호 귀농",
};
/** ⑤ 위젯(`TemporaryTwoHouseSection` §155⑱ 라디오)의 value·label 그대로. */
const DELAY_REASON: Record<string, string> = {
  kamco: "한국자산관리공사 매각 의뢰 (1호)",
  auction: "법원 경매 신청 (2호)",
  public_sale: "「국세징수법」 공매 진행 중 (3호)",
  cash_settlement_suit: "정비사업 현금청산금 지급 소송 (4호)",
  expropriation_suit: "정비사업 수용재결·매도청구소송 (5호)",
};
/** ⑤ 위젯(`ExemptionProvisoSection` PROVISO_OPTIONS)의 value·label 그대로. */
const PROVISO_REASON: Record<string, string> = {
  expropriation: "공익사업 수용 (2호 가목)",
  overseas_migration: "해외이주 (2호 나목)",
  overseas_residence: "국외거주·취학·근무 (2호 다목)",
  unavoidable: "부득이한 사유 (3호)",
  rental_5yr_residence: "임대주택 거주 5년 (1호)",
  pre_designation_contract: "조정 공고 전 계약 (5호)",
  rental_registration_4ho: "임대사업자 등록 (4호 — 2020.2.11. 삭제 전)",
};

/**
 * 🔑 권리 요약과 같은 규칙 — **선언된 것만** 적는다.
 *
 * 🔴 §155① 블록은 사용자 토글(`temporaryTwoHouseSpecial`)이 아니라 **④가 보내는 조건**으로 연다
 *    (OH-36). §155①이 명부 도출로 바뀐 뒤 그 토글을 true로 쓰는 화면이 없어, 토글로 가르면
 *    ④가 명부 도출만으로 보내 세액을 바꾸는 ⑯·⑱·§154① 단서가 계산기 어디에도 보이지 않았다.
 *    ⇒ `temporaryTwoHouse`는 ④와 같은 leaf(`resolveTemporaryTwoHouse`) 결과를, `provisoMode`는
 *      ④·⑧과 같은 `provisoGate` 맥락을 호출부가 넘긴다.
 */
function specialsRows(
  f: ImportedSpecialsSlice,
  replacementHouseApplies: boolean,
  temporaryTwoHouse: TemporaryTwoHouseDates | undefined,
  provisoMode: ProvisoMode,
  regulatedClause: string,
): Row[] {
  const rows: Row[] = [];
  const push = (label: string, value: string | undefined, derived?: boolean) => {
    if (value) rows.push(derived ? { label, value, derived } : { label, value });
  };
  if (temporaryTwoHouse) {
    // 명부 도출 2줄은 판정 메뉴가 넘긴 값이 아니라 이 화면의 「다른 보유 주택 목록」에서 나온다 — 머리말이 그 출처를 말한다(`derived`).
    const fromRoster = temporaryTwoHouse.source === "roster";
    push("일시적 2주택 특례 (§155①)", fromRoster ? "보유주택 명부에서 도출" : "선언함", fromRoster);
    push("신규 주택 취득일", temporaryTwoHouse.newAcquisitionDate, fromRoster);
    if (f.publicInstitutionRelocation) push("공공기관·법인 지방이전 (§155⑯)", "예");
    push("처분기한 예외 사유 (§155⑱)", f.disposalDelayReason ? DELAY_REASON[f.disposalDelayReason] ?? "선언함" : undefined);
    // 2022. 2. 15. 전 양도분의 요건 — 사유를 골랐고 선언했을 때만 적는다(미선언은 엔진이 적용하지 않는다).
    if (f.disposalDelayReason && f.disposalDelayDisposedByThatMethod) push("사유의 매각 등의 방법으로 양도 (§155⑱)", "예");
    /**
     * §155①2호 조정대상지역 사실(OH-01 A2b) — **입력된 것만** 적는다. 신규 필드라 옛 record에는 없다(`?? ""` 대신 falsy 스킵).
     * ④는 `temporaryTwoHouse`를 만들 때만 이 사실을 싣으므로 이 블록 안에 둔다(2026-11-12 리뷰 C-3 — 종전에는 밖에 있어 ④가 보내지 않는
     * 사실도 보였다). 계약일은 ④와 같은 leaf(`eraFormWithOriginDates`)로 정한다 — 권리 유래 신규 주택은 행의 권리 취득일이다(C-4).
     */
    const REG: Record<string, string> = { yes: "조정대상지역", no: "조정대상지역 아님" };
    push(`신규 주택 취득 당시 종전 주택 (§155${regulatedClause})`, REG[f.prevHouseRegulatedAtNewAcquisition ?? ""]);
    push(`신규 주택 취득 당시 신규 주택 (§155${regulatedClause})`, REG[f.newHouseRegulatedAtAcquisition ?? ""]);
    const era = eraFormWithOriginDates(f, temporaryTwoHouse.newHouseOrigin);
    push(
      era === f ? "신규 주택 매매계약·계약금 지급일" : "신규 주택을 취득할 수 있는 권리의 취득일",
      era.newHouseContractDate || undefined,
    );
    push("세대전원 전입일 (§155①2호 가목)", f.newHouseMoveInDate || undefined);
    if (f.newHouseExistingTenant) {
      push("기존 임차인 임대차 종료일 (§155①2호 단서)", f.newHouseTenantLeaseEndDate || "미입력");
    }
  }
  /**
   * 🔑 §154① 단서는 **`temporary_two_house` 맥락일 때만** 적는다. `one_house` 맥락의 같은
   *    카드는 계산기 섹션②에 **그대로 있다** — 조건 없이 적으면 1주택 사용자에게 같은 값이
   *    편집 칸과 읽기 전용 요약 두 곳에 보인다. 값은 ④가 보내는 유효 사유(`effectiveProvisoReason`).
   */
  if (provisoMode === "temporary_two_house") {
    // ④가 싣지 않는 미완 4호는 「적용」으로 적지 않는다.
    const reason = effectiveProvisoReason(provisoMode, f.provisoReason);
    if (!unconfirmedTempTwoHouseProviso4ho(provisoMode, reason, f)) push("§154① 단서 사유", PROVISO_REASON[reason]);
  }
  if (f.culturalHeritageHouseSpecial) push("문화유산 주택 보유 (§155⑥1호)", "예");
  if (f.ruralHouseSpecial) push("농어촌주택 보유 (§155⑦)", RURAL_KIND[f.ruralHouseKind] ?? "예");
  if (f.replacementHouseSpecial) {
    /**
     * 🔑 ④와 같은 게이트(`calcReplacementHouseApplies`, OH-05)가 닫혀 있으면 **계산에 쓰지 않는다** —
     *    화면이 「선언함」만 적으면 전송되지 않는 사실을 적용되는 것처럼 보이게 한다.
     */
    push(
      "대체주택 특례 (§156의2⑤)",
      replacementHouseApplies
        ? "선언함"
        : "선언함 — 현재 세대 구성(2주택 미만·조합원입주권 없음)에서는 성립하지 않아 계산에 쓰지 않습니다",
    );
    push("사업시행계획 인가일", f.replBusinessApprovalDate);
    // 완성 전 양도 갈래는 준공일이 없다 — 그 사실을 적는다(S15-4). 옛 record(필드 없음)는 준공일 행 그대로.
    if (f.replSoldBeforeCompletion === true) push("신축주택 완성 시점", "완성 전 양도");
    else push("신축주택 준공일", f.replCompletionDate);
    push("대체주택 거주기간", f.replResidenceMonths ? `${f.replResidenceMonths}개월` : undefined);
    if (f.replWillResideNewHouse) push("신축주택 1년 이상 거주 예정", "예");
  }
  return rows;
}

/**
 * 🔑 **선언된 것만 보여 준다.** 13필드를 전부 나열하면 「아니오」가 10줄 쌓여 실제 선언이 묻힌다.
 *    빈 문자열·false는 「선언하지 않음」이고, 그것은 말할 가치가 없다.
 */
function rightsRows(r: ImportedRightsSlice, completionYears: string): Row[] {
  const rows: Row[] = [];
  const push = (label: string, value: string | undefined) => {
    if (value) rows.push({ label, value });
  };
  push("3년 초과 예외", r3yKind(completionYears)[r.rightThreeYearExceptionKind]);
  push("신축주택 완성일", r.rightNewHouseCompletionDate);
  if (r.rightMovedInWithin3Years) push(`완성 후 ${completionYears} 내 전입`, "예");
  if (r.rightResidedOneYearOrMore) push("1년 이상 거주", "예");
  push("처분 지연 사유", r.rightDisposalDelayReason ? "선언함" : undefined);
  if (r.rightDisposedByThatMethod) push("그 방법으로 양도됨", "예");
  if (r.generalHouseGiftedFromDecedentWithin2yr) {
    push("상속개시 2년 내 피상속인 증여분", "예");
    // OH-12c — 2018.2.13. 이후 증여분만 특례 배제(부칙 제28637호 제16조) — 날짜가 결론을 가른다.
    push("피상속인으로부터 증여받은 날", r.generalHouseGiftDate || "미입력");
  }
  push("상속받은 권리 선택", INHERITED_CHOICE[r.inheritedRightChoiceWhenBothHeld]);
  push("합가 세대 먼저 양도 자산", MERGED_KIND[r.mergedHouseholdFirstHouseKind]);
  if (r.mergedHouseholdAcquiredAfterApproval) push("사업시행계획 인가일 이후 취득", "예");
  if (r.mergedHouseholdResidedOneYear) push("취득 후 1년 이상 거주", "예");
  if (r.mergedHouseholdOwnedBeforeRight) push("권리 취득 전부터 보유", "예");
  return rows;
}

/** `derived` — 판정 메뉴가 넘긴 값이 아니라 이 화면의 보유주택 명부에서 도출한 줄 */
type Row = { label: string; value: string; derived?: boolean };

function mortgageRows(f: OneHouseJudgmentExtraFields): Row[] {
  return [
    { label: "계약체결일", value: f.longTermMortgageContractDate || "—" },
    { label: "계약체결일 현재 가입자 나이", value: f.longTermMortgageBorrowerAge ? `${f.longTermMortgageBorrowerAge}세` : "—" },
    { label: "계약기간", value: f.longTermMortgageContractYears ? `${f.longTermMortgageContractYears}년` : "—" },
    { label: "만기 일시상환 계약조건", value: f.longTermMortgageMaturityLumpSum ? "예" : "아니오" },
    { label: "계약기간 만료 전 양도", value: f.longTermMortgageTransferredBeforeMaturity ? "예" : "아니오" },
    { label: "양도 대상이 담보주택", value: f.longTermMortgageIsTransferredHouseMortgaged ? "예" : "아니오" },
    { label: "동거봉양 합가로 2주택", value: f.longTermMortgageParentalCareMerge ? "예" : "아니오" },
  ];
}

function winWinRows(f: OneHouseJudgmentExtraFields): Row[] {
  return [
    { label: "상생임대차계약 체결일", value: f.winWinRentalContractDate || "—" },
    { label: "직전임대차 대비 증가율", value: f.winWinRentalIncreaseRatePct ? `${f.winWinRentalIncreaseRatePct}%` : "—" },
    { label: "직전임대차 임대기간", value: f.winWinRentalPriorLeaseMonths ? `${f.winWinRentalPriorLeaseMonths}개월` : "—" },
    { label: "상생임대차 임대기간", value: f.winWinRentalLeaseMonths ? `${f.winWinRentalLeaseMonths}개월` : "—" },
    { label: "상생임대차 임대기간 종료일", value: f.winWinRentalLeaseEndDate || "—" },
  ];
}

function RowList({ rows }: { rows: Row[] }) {
  return (
    <dl className="space-y-1 text-sm">
      {rows.map((r) => (
        <div key={r.label} className="flex items-baseline justify-between gap-4">
          <dt className="text-muted-foreground">{r.label}</dt>
          <dd className="font-medium">{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * @param facts `undefined`면 **아무것도 렌더하지 않는다** — 판정 메뉴를 거치지 않은 사용자에게
 *              「넘겨받은 사실 없음」 카드를 띄우면, 쓰지 않는 조문으로 화면만 길어진다.
 */
export function ImportedOneHouseFactsCard({
  facts,
  rights,
  specials,
  replacementHouseApplies = true,
  temporaryTwoHouse,
  provisoMode = null,
  transferDate,
}: {
  facts: OneHouseJudgmentExtraFields | undefined;
  /** 계산기에서 편집 위젯이 사라진 §89② 권리 예외 값 (P6-a). */
  rights?: ImportedRightsSlice;
  /** 계산기에서 편집 위젯이 사라진 ③ 특례 값 (P6-b). */
  specials?: ImportedSpecialsSlice;
  /** §156의2⑤ 게이트 — ④(`calcReplacementHouseApplies`)와 같은 값을 호출부가 넘긴다(OH-05). */
  replacementHouseApplies?: boolean;
  /** §155① 두 날짜 — ④와 같은 leaf `resolveTemporaryTwoHouse` 결과. `undefined`면 ④가 보내지 않는다(OH-36). */
  temporaryTwoHouse?: TemporaryTwoHouseDates;
  /** §154① 단서 맥락 — ④·⑧과 같은 `provisoGate(...).mode` (OH-36). */
  provisoMode?: ProvisoMode;
  /** 양도일 — 「완성 후 N년」(§156의2④1호) 연혁 문구용 */
  transferDate?: string;
}) {
  const rRows = rights ? rightsRows(rights, completionDeadlineYearsLabel(transferDate)) : [];
  const sRows = specials
    ? specialsRows(specials, replacementHouseApplies, temporaryTwoHouse, provisoMode, regulatedShortenedClauseRefOf(transferDate))
    : [];
  /**
   * 🔑 **둘 중 하나만 있어도 렌더한다.** P6 이전에 저장한 이력은 `importedOneHouseFacts`가
   *    없는데 권리 값은 갖고 있다 — `facts`만 보고 숨기면 그 값이 세액을 바꾸는 채로
   *    화면에서 사라진다(OH-21).
   */
  if (!facts && rRows.length === 0 && sRows.length === 0) return null;
  /**
   * 머리말은 줄의 **출처**를 말한다. 판정 메뉴를 거치지 않았는데 명부에서 일시적 2주택이 도출되면 이 카드만 뜨는데,
   * 「판정 메뉴에서 입력한 값 — 이 화면에서는 수정할 수 없습니다」는 사실이 아니다(같은 화면 아래 목록에서 고친다).
   */
  const derivedRows = sRows.some((r) => r.derived);
  const rosterOnly = !facts && rRows.length === 0 && sRows.length > 0 && sRows.every((r) => r.derived);
  const hasMortgage = !!facts?.longTermMortgageSpecial;
  const hasWinWin = !!facts?.winWinRentalSpecial;

  return (
    /*
     * 🔑 `data-testid`는 **래퍼에 건다** — `ToneCard`는 임의 props를 전달하지 않는다
     *    (`feedback_shared_card_testid_not_forwarded`). 카드에 직접 걸면 DOM에 나타나지 않고
     *    E2E가 「렌더되지 않았다」로 읽는다.
     */
    <div data-testid="imported-one-house-facts">
    <ToneCard tone="violet" title={rosterOnly ? "보유주택 명부에서 도출한 사실" : "판정 메뉴에서 넘겨받은 사실"} className="space-y-3">
      {rosterOnly ? (
        <p className="text-sm text-muted-foreground" data-testid="imported-one-house-facts-roster-only">
          아래는 이 화면의 <b>다른 보유 주택 목록</b>에서 도출한 값으로, 계산에 반영됩니다 — 고치려면 아래 목록을
          수정하세요.
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">
          아래는 <b>1세대1주택 비과세 판정</b> 메뉴에서 입력한 값입니다. 이 화면에서는 수정할 수
          없습니다 — 고치려면 판정 메뉴로 돌아가 다시 판정하세요. <OpenSourceJudgmentLink />
          {derivedRows && (
            <span data-testid="imported-one-house-facts-roster-note">
              {" "}다만 「보유주택 명부에서 도출」 줄은 이 화면의 다른 보유 주택 목록에서 고칩니다.
            </span>
          )}
        </p>
      )}

      {hasMortgage && (
        <div className="space-y-1" data-testid="imported-long-term-mortgage">
          <p className="text-xs font-semibold text-violet-700 dark:text-violet-300">
            장기저당담보주택 특례 <LawArticleModal legalBasis="소득세법 시행령 §155의2" />
          </p>
          <RowList rows={mortgageRows(facts)} />
        </div>
      )}

      {hasWinWin && (
        <div className="space-y-1" data-testid="imported-win-win-rental">
          <p className="text-xs font-semibold text-violet-700 dark:text-violet-300">
            상생임대주택 특례 <LawArticleModal legalBasis="소득세법 시행령 §155의3" />
          </p>
          <RowList rows={winWinRows(facts)} />
        </div>
      )}

      {sRows.length > 0 && (
        <div className="space-y-1" data-testid="imported-temp-two-house-specials">
          <p className="text-xs font-semibold text-violet-700 dark:text-violet-300">
            2주택 이상 비과세 특례{" "}
            <LawArticleModal legalBasis="소득세법 시행령 §155" label="영 §155·§156의2" />
          </p>
          <RowList rows={sRows} />
        </div>
      )}

      {rRows.length > 0 && (
        <div className="space-y-1" data-testid="imported-right-exceptions">
          <p className="text-xs font-semibold text-violet-700 dark:text-violet-300">
            권리 관련 판정 사실 <LawArticleModal legalBasis="소득세법 §89 ②" label="법 §89②" />
          </p>
          <RowList rows={rRows} />
        </div>
      )}

      {/*
        🔑 **「전달됐으나 두 토글이 OFF」도 말해 준다.** 아무 말도 하지 않으면 사용자는
           「내가 판정 메뉴에서 켠 특례가 사라졌나」를 의심한다 — 사실은 켠 적이 없는 것이다.
      */}
      {facts && !hasMortgage && !hasWinWin && rRows.length === 0 && sRows.length === 0 && (
        <p className="text-sm" data-testid="imported-one-house-facts-none">
          판정 메뉴에서 <b>장기저당담보(§155의2)·상생임대(§155의3)</b> 특례를 선언하지 않았습니다.
          나머지 판정 사실(보유주택 명부 등)은 아래 입력란에 그대로 채워져 있습니다.
        </p>
      )}
    </ToneCard>
    </div>
  );
}
