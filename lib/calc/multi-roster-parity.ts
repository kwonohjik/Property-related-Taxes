/**
 * 다건(연간 합산) — 같은 신고의 다른 양도 건과 **건별 명부가 어긋나는지** 대조한다 (결정 #40·#41).
 *
 * 다건은 건마다 「다른 보유 주택 목록」을 따로 받는다(Q-9 — 세대 단위 공유는 별건). 주택 수는 건마다 **그 양도일 현재**로 센다
 * (소득세법 시행령 §154① 「양도일 현재 국내에 1주택」). 그런데 같은 신고의 다른 건과 대조하지 않아 다음 모순이 경고 없이 나갔다:
 *   · 누락형 — 아직 보유 중이던 뒤 건을 앞 건 명부에서 빠뜨리면 두 건 모두 비과세(과소)
 *   · 잔존형 — 이미 판 앞 건이 뒤 건 명부에 남으면 두 건 모두 과세(과대)
 *   · 같은 날 양도(§154⑨) — 서로를 명부에 넣어 둘 다 과세, 서로 비워 둘 다 비과세(어느 순서로도 나오지 않는 값)
 *
 * **상대 건을 명부에 자동으로 넣거나 저장하지 않는다**(자동 안분 fallback 금지) — 읽어서 알리거나, 명백한 모순만 막는다.
 * 순수 함수이며 store에 쓰지 않는다. 입력에서 매번 다시 계산하므로 결과 화면도 같은 함수를 읽는다(저장 없음).
 *
 * 재개발·재건축 완공 APT는 주택과 같이 막고, 조합원입주권은 분양권과 같이 알리기만 한다(계획서 `multi-open-five-blocked-types.plan.md` Q-2 a · 사용자 결정 2027-01-02).
 * 두 자산이 그날 주택이었는지 입주권이었는지와 명부에 적는 취득일은 `multi-roster-redev.ts`가 정한다.
 *
 * ⚠️ 범위 밖: §104⑤ 크로스 재계산 경로(`cross-104-5-recalc`)는 이번 대조를 타지 않는다.
 */
import { housesOwnedAtTransfer, resolveHouseholdHousingCount } from "@/lib/calc/household-house-count";
import { sameDayOrderMayDecide } from "@/lib/calc/same-day-transfer-order";
import { calcEffectiveIsRegulatedAtTransfer } from "@/lib/calc/effective-regulated-at-acquisition";
import { householdFactsFormView } from "@/lib/calc/household-facts-view";
import { isOneHouseExemptionAsset } from "@/lib/calc/housing-like-asset";
import { primaryAcquisitionDateOf } from "@/lib/calc/transfer-tax-api-carryover";
import { marriageWindowQuestionApplies } from "@/lib/calc/spouse-holding-scope";
import { redevRowDates, redevStateAt } from "@/lib/calc/multi-roster-redev";
import { isReceiveOnlyFiling } from "@/lib/calc/redev-field-scope";
import { TRANSFER } from "@/lib/tax-engine/legal-codes";
import { MULTI_HOUSE } from "@/lib/tax-engine/legal-codes/transfer-house";
import type { PropertyItem } from "@/lib/stores/multi-transfer-tax-store";
import type { HouseEntry, PresaleRightEntry } from "@/lib/stores/calc-wizard-asset-nbl";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";

export type MultiRosterIssueKind =
  | "missing_house"
  | "missing_house_empty_roster"
  | "lingering_house"
  | "missing_presale"
  | "lingering_presale"
  | "missing_right"
  | "lingering_right"
  | "same_day_right"
  | "same_day_all_single"
  | "same_day_symmetric"
  | "same_day_order_mismatch"
  | "marriage_new_acquisition_contradiction"
  | "marriage_new_acquisition_right_notice";

export interface MultiRosterIssue {
  kind: MultiRosterIssueKind;
  /** 명부가 어긋난 건(= 이 건의 명부를 고쳐야 한다) */
  propertyId: string;
  /** 계산을 막는가 — 명백한 모순만 true. */
  blocking: boolean;
  message: string;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

interface View {
  item: PropertyItem;
  asset: AssetForm;
  kind: string | undefined;
  transferDate: string;
  acquisitionDate: string;
  /** 다른 건의 명부에 이 자산을 적을 때 쓰는 취득일 후보 — 일반 주택·분양권은 취득일 하나, 재개발 APT·입주권은 경위에 따라 여럿이다. */
  rowDates: string[];
  /** 청산금 수령분만 신고하는 건 — 집을 판 것이 아니라 같은 날 순서·「이미 판 주택」 대조에서 뺀다. */
  receiveOnly: boolean;
  /** 정규화한 소재지(도로명 또는 지번). 없으면 "". */
  address: string;
}

function norm(s: string | undefined): string {
  return (s ?? "").replace(/\s+/g, "").toLowerCase();
}

function viewOf(item: PropertyItem): View | null {
  const a = item.form.assets?.[0];
  const td = item.form.transferDate;
  // SR1225-31 — ④와 같은 취득일(이월과세 = 증여 등기접수일). 이월과세 카드에는 취득일 칸이 없어 원시 값으로 읽으면 그 건이 대조에서 빠졌다.
  const acq = primaryAcquisitionDateOf(a);
  if (!a || !td || !DATE_RE.test(td) || !acq || !DATE_RE.test(acq)) return null;
  return {
    item,
    asset: a,
    kind: a.assetKind,
    transferDate: td,
    acquisitionDate: acq,
    rowDates: [acq, ...redevRowDates(a)],
    receiveOnly: isReceiveOnlyFiling(a),
    address: norm(a.addressRoad) || norm(a.addressJibun),
  };
}

/** 명부 행이 그 양도 건의 주택에 대응하는가 — 취득일이 같고(재개발은 후보 중 하나), 둘 다 소재지가 있으면 소재지도 같아야 한다. */
function rowMatches(row: HouseEntry, q: View): boolean {
  if (!row.acquisitionDate || !q.rowDates.includes(row.acquisitionDate)) return false;
  const rowAddress = norm(row.addressRoad) || norm(row.addressJibun);
  if (rowAddress && q.address && rowAddress !== q.address) return false;
  return true;
}

/** 「분양권·입주권」 목록의 조합원입주권 행이 그 재개발 APT·입주권 건에 대응하는가 — 행에는 소재지 지번이 없어 취득일로만 본다. */
function rightRowMatches(row: PresaleRightEntry, q: View): boolean {
  return row.type === "redevelopment_right" && !!row.acquisitionDate && q.rowDates.includes(row.acquisitionDate);
}

/** 두 건이 같은 주택인지(지분을 나눠 다른 날 판 경우): 확실히 같다 / 확실히 다르다 / 알 수 없다. */
function sameHouseStatus(a: View, b: View): "same" | "different" | "unknown" {
  if (!a.address || !b.address) return "unknown";
  return a.address === b.address ? "same" : "different";
}

const label = (v: View) => `"${v.item.propertyLabel}"`;

/** 건 P가 같은 날 양도하는 건 Q를 양도일 현재 보유 주택으로 세는가(「먼저 양도」로 고른 행은 빠진다 — ④와 같은 술어). */
function countsAsHeld(p: View, q: View): boolean {
  return housesOwnedAtTransfer(p.item.form.houses ?? [], p.transferDate, p.kind).some((r) => rowMatches(r, q));
}
/** 건 P의 명부에 Q의 같은 날 양도 순서를 답했는가. */
function orderAnswered(p: View, q: View): boolean {
  return (p.item.form.houses ?? []).some((r) => rowMatches(r, q) && r.soldSameDay === true && r.sameDayTransferOrder !== undefined);
}
/** 같은 날 양도 순서가 이 건의 결론을 가를 수 있는가 — 조정대상지역은 ④와 같은 실효값(Step4를 건너뛴 주소 문자열 입력 포함). 저장 토글만 보면 차단이 빠진다. */
const mayDecide = (v: View) =>
  sameDayOrderMayDecide({ isOneHousehold: v.item.form.isOneHousehold, isRegulatedArea: calcEffectiveIsRegulatedAtTransfer(v.item.form) });
/** 같은 날 묶음 안의 어느 두 건이든 서로 순서를 답했는가 — 그렇다면 「고르세요」 고지(same_day_symmetric) 대신 ②-2가 알린다(SR1225-80). */
function groupOrderAnswered(group: readonly View[]): boolean {
  return group.some((v) => group.some((w) => w !== v && orderAnswered(v, w) && orderAnswered(w, v)));
}

/** 건마다 「양도일 현재」 보유를 세는 근거 — 주택 양도와 입주권 양도가 다르다. */
const heldBasis = (p: View) => (p.kind === "right_to_move_in" ? "소득세법 §89①4호" : "소득세법 시행령 §154①");

const REDEV_ROW_HINT =
  " 재개발·재건축은 목록의 취득일이 종전 주택 취득일·입주권 취득일·관리처분계획 인가일·준공일 가운데 하나와 같으면 같은 자산으로 봅니다.";

/** 상대 건이 재개발 완공 APT·조합원입주권일 때의 대조 — 그날 주택이었으면 주택 목록, 입주권이었으면 분양권·입주권 목록에 있어야 한다. */
function redevIssues(p: View, q: View, counted: HouseEntry[], differentAddress: boolean): MultiRosterIssue[] {
  const f = p.item.form;
  const rows = f.houses ?? [];
  const rightRows = f.presaleRights ?? [];
  const inRights = rightRows.some((r) => rightRowMatches(r, q));
  const facts = `(취득일 ${q.acquisitionDate}, 양도일 ${q.transferDate})`;
  const common = { propertyId: p.item.propertyId };
  const name = q.kind === "right_to_move_in" ? "조합원입주권" : "재개발·재건축 주택";

  if (q.transferDate === p.transferDate) {
    // 같은 날 — 주택끼리는 아래 §154⑨ 절이 다룬다. 주택과 입주권은 「보유」에 드는지 정면 해석례를 확인하지 못했다(함께 양도와 같은 고지 — `bundled-right-4ho-notices.ts`).
    const pairHasRight = p.kind === "right_to_move_in" || q.kind === "right_to_move_in";
    if (!pairHasRight || f.isOneHousehold !== true || inRights || rows.some((r) => rowMatches(r, q))) return [];
    return [{
      ...common, kind: "same_day_right", blocking: false,
      message:
        `${label(p)}과(와) 같은 날(${p.transferDate}) 양도하는 ${label(q)}(${name})이(가) ${label(p)}의 목록에 없어 보유하지 않은 것으로 계산했습니다. ` +
        `같은 날 양도하는 주택과 조합원입주권을 양도일 현재 보유한 것으로 보는지는 정면 해석례를 확인하지 못했습니다(확인 필요).`,
    }];
  }

  if (q.transferDate > p.transferDate) {
    if (!(q.acquisitionDate < p.transferDate) || inRights || rows.some((r) => rowMatches(r, q))) return [];
    const state = redevStateAt(q.asset, p.transferDate);
    if (state === "none") return [];
    const housesEmpty = rows.length === 0 && f.householdNoOtherHousesConfirmed === true && !f.legacyHouseCountPrecedence;
    const rightsEmpty = rightRows.length === 0 && f.householdNoPresaleRightsConfirmed === true;
    if (state === "right") {
      return [{
        ...common, kind: "missing_right", blocking: false,
        message:
          `${label(q)}${facts}은 ${label(p)}의 양도일(${p.transferDate}) 현재 조합원입주권으로 보유 중인데 ${label(p)}의 「분양권·입주권」 목록에 없습니다. ` +
          (p.kind === "right_to_move_in"
            ? `목록에서 빠지면 조합원입주권 1개 보유 요건(소득세법 §89①4호) 판정이 달라질 수 있습니다.`
            : `목록에서 빠지면 주택 양도 비과세를 배제하는 소득세법 §89② 판정과 다주택 중과의 주택 수(${MULTI_HOUSE.SURCHARGE_RATE})가 달라질 수 있습니다.`) +
          REDEV_ROW_HINT,
      }];
    }
    // 그날 주택이었다(또는 준공일이 없어 주택인지 입주권인지 모른다). 모를 때는 두 목록을 모두 「없음」으로 확인한 경우만 모순이 분명하다.
    const contradicts = housesEmpty && (state === "house" || rightsEmpty);
    return [{
      ...common,
      kind: contradicts ? "missing_house_empty_roster" : "missing_house",
      blocking: contradicts && differentAddress && p.kind !== "right_to_move_in" && q.kind !== "right_to_move_in",
      message:
        `${label(p)}의 양도일(${p.transferDate}) 현재 ${label(q)}${facts}은 아직 보유 중인 ${name}인데 ${label(p)}의 「다른 보유 주택 목록」에 없습니다. ` +
        `주택 수는 건마다 그 양도일 현재로 세므로(${heldBasis(p)}) 목록에서 빠지면 ${label(p)}의 비과세·중과 판정이 달라질 수 있습니다.` +
        (contradicts ? ` 「다른 보유 주택이 없습니다」 확인과도 맞지 않습니다.` : "") +
        (state === "unknown" ? ` 그날 아직 준공 전이었다면 「분양권·입주권」 목록에 조합원입주권으로 넣으세요.` : "") +
        REDEV_ROW_HINT,
    }];
  }

  // 먼저 양도한 건이 뒤 건의 목록에 남았다. 청산금 수령분 신고는 집을 판 것이 아니다.
  if (q.receiveOnly) return [];
  const inHouses = counted.some((r) => rowMatches(r, q));
  if (!inHouses && !inRights) return [];
  return [{
    ...common, kind: inHouses ? "lingering_house" : "lingering_right", blocking: false,
    message:
      `${label(q)}(양도일 ${q.transferDate})은 ${label(p)}의 양도일(${p.transferDate}) 전에 이미 양도한 ${name}인데 ` +
      `${label(p)}의 ${inHouses ? "「다른 보유 주택 목록」" : "「분양권·입주권」 목록"}에 취득일이 같은 행이 남아 있습니다. ` +
      `같은 자산이면 목록에서 빼야 ${label(p)}의 판정이 맞습니다(${heldBasis(p)} 「양도일 현재」).`,
  }];
}

export function collectMultiRosterIssues(properties: readonly PropertyItem[]): MultiRosterIssue[] {
  const views = properties.map(viewOf).filter((v): v is View => v !== null);
  /** 주택 비과세(§154①)를 판정받는 건 — 재개발 완공 APT 포함 */
  const houses = views.filter((v) => isOneHouseExemptionAsset(v.kind));
  /** 조합원입주권 비과세(§89①4호)를 판정받는 건 — 1세대일 때만 보유 주택·권리 목록이 결론에 닿는다 */
  const rights = views.filter((v) => v.kind === "right_to_move_in" && v.item.form.isOneHousehold === true);
  const issues: MultiRosterIssue[] = [];

  // ── ① 앞뒤 건 대조 (#41) — 건 P의 명부가 P 양도일 현재 기준으로 같은 신고의 다른 건과 맞는가 ──
  for (const p of [...houses, ...rights]) {
    const f = p.item.form;
    const rows = f.houses ?? [];
    const rightRows = f.presaleRights ?? [];
    const counted = housesOwnedAtTransfer(rows, p.transferDate, p.kind);
    const sellsRight = p.kind === "right_to_move_in";
    for (const q of views) {
      if (q === p) continue;
      const status = sameHouseStatus(p, q);
      if (status === "same") continue; // 같은 주택의 지분 분할 양도 — 대조에서 뺀다
      if (q.kind === "redevelopment_apt" || q.kind === "right_to_move_in") {
        issues.push(...redevIssues(p, q, counted, status === "different"));
        continue;
      }
      if (q.kind === "housing") {
        const heldAtP = q.acquisitionDate < p.transferDate && q.transferDate > p.transferDate;
        const soldBeforeP = q.transferDate < p.transferDate;
        if (heldAtP && !rows.some((r) => rowMatches(r, q))) {
          // 명부가 비어 있고 「없음」까지 확인했는데 같은 신고에 그날 아직 보유 중인 다른 주택 건이 있다 — 짝을 추정할 필요가 없는 모순이다.
          // 소재지로 다른 주택임을 확인할 수 있을 때만 막는다(알 수 없으면 비차단 고지로 맞춘다).
          const emptyConfirmed =
            rows.length === 0 && f.householdNoOtherHousesConfirmed === true && !f.legacyHouseCountPrecedence;
          const blocking = emptyConfirmed && status === "different" && !sellsRight; // 입주권 양도 건은 알리기만 한다(Q-2 a)
          issues.push({
            kind: emptyConfirmed ? "missing_house_empty_roster" : "missing_house",
            propertyId: p.item.propertyId,
            blocking,
            message:
              `${label(p)}의 양도일(${p.transferDate}) 현재 ${label(q)}(취득일 ${q.acquisitionDate}, 양도일 ${q.transferDate})은 아직 보유 중인 주택인데 ` +
              `${label(p)}의 「다른 보유 주택 목록」에 없습니다. 주택 수는 건마다 그 양도일 현재로 세므로(${heldBasis(p)}) ` +
              `목록에서 빠지면 ${label(p)}의 비과세·중과 판정이 달라질 수 있습니다.` +
              (emptyConfirmed ? ` 「다른 보유 주택이 없습니다」 확인과도 맞지 않습니다.` : "") +
              // SR1225-31 — 목록에 증여자의 취득일로 적은 행은 맞지 않아 이 고지가 난다(행은 취득일로 맞춘다).
              (q.item.form.assets?.[0]?.acquisitionCause === "carryover_gift" ? ` 이월과세 주택은 증여 등기접수일로 대조합니다.` : "") +
              ` 같은 주택을 지분 등으로 나눠 입력했다면 한 건으로 합치세요.`,
          });
        } else if (soldBeforeP && counted.some((r) => rowMatches(r, q))) {
          issues.push({
            kind: "lingering_house",
            propertyId: p.item.propertyId,
            blocking: false,
            message:
              `${label(q)}(양도일 ${q.transferDate})은 ${label(p)}의 양도일(${p.transferDate}) 전에 이미 양도한 주택인데 ` +
              `${label(p)}의 「다른 보유 주택 목록」에 남아 있어 양도일 현재 보유 주택으로 세었습니다. ` +
              `이미 판 주택은 목록에서 빼야 ${label(p)}의 판정이 맞습니다(${heldBasis(p)} 「양도일 현재」).`,
          });
        }
      } else if (q.kind === "presale_right") {
        // 분양권(§89②) — 앞 주택 건 양도일 현재 보유 중이던 분양권을 그 건의 분양권·입주권 목록에서 빠뜨렸는가.
        const heldAtP = q.acquisitionDate < p.transferDate && q.transferDate > p.transferDate;
        const listed = rightRows.some((r) => r.acquisitionDate === q.acquisitionDate);
        if (heldAtP && !listed) {
          issues.push({
            kind: "missing_presale",
            propertyId: p.item.propertyId,
            blocking: false,
            message:
              `${label(q)}(분양권, 취득일 ${q.acquisitionDate}, 양도일 ${q.transferDate})은 ${label(p)}의 양도일(${p.transferDate}) 현재 보유 중인 권리인데 ` +
              `${label(p)}의 「분양권·입주권」 목록에 없습니다. ` +
              (sellsRight
                ? `목록에서 빠지면 조합원입주권 비과세의 분양권 보유 요건(소득세법 §89①4호)이 판정에서 빠집니다.`
                : `목록에서 빠지면 주택 양도 비과세를 배제하는 소득세법 §89② 판정이 빠집니다.` +
              // SR1225-82 — 2021.1.1. 이후 취득 분양권은 다주택 중과의 주택 수에도 든다(가액 기준 지역 3억 이하 등은 빠진다 — 「수 있습니다」).
              ` 2021.1.1. 이후 취득한 분양권이고 양도 주택이 조정대상지역이면 ${MULTI_HOUSE.SURCHARGE_RATE}2호·4호의 주택 수에도 들어갈 수 있습니다.`),
          });
        }
        // SR1225-82 — 이미 판 분양권 건이 뒤 주택 건의 목록에 남았다. 행은 취득일로만 맞추므로 「취득일이 같은 분양권」이라고 적는다.
        const soldBeforeP = q.transferDate < p.transferDate;
        if (soldBeforeP && rightRows.some((r) => r.type === "presale_right" && r.acquisitionDate === q.acquisitionDate)) {
          issues.push({
            kind: "lingering_presale",
            propertyId: p.item.propertyId,
            blocking: false,
            message:
              `${label(q)}(분양권, 취득일 ${q.acquisitionDate}, 양도일 ${q.transferDate})은 ${label(p)}의 양도일(${p.transferDate}) 전에 이미 양도한 권리인데 ` +
              `${label(p)}의 「분양권·입주권」 목록에 취득일이 같은 분양권이 남아 있습니다. 같은 분양권이면 목록에서 빼야 ${label(p)}의 판정이 맞습니다(양도일 현재 보유한 권리만 셉니다).`,
          });
        }
      }
    }
  }

  // ── ①-2 MHS2612-MS-15 — 건 j가 「혼인 뒤 새로 취득한 것이 없다」고 답했는데, 같은 신고의 다른 건 i가 혼인 뒤 취득해 j 양도일 전에 양도한 것이다 ──
  //   같은 날 양도 건도 대조한다(계획 3.5 — 그 건이 명부에 없으면 먼저 양도로 고른 것이다. 명부에 적혀 있으면 아래 rowMatches로 빠지고 ④ 단서 날짜가 다룬다).
  //   명백한 모순만 막는다. 창이 열려 질문이 보이는 건만(`marriageWindowQuestionApplies` — 엔진과 같은 게이트 leaf), 그 건 명부에 적힌 것은 빼고(목록은 취득일로 따로 판단).
  //   분양권·입주권 건은 ⑨ 단서가 「새로운 주택」만 적어 경로에 따라 갈리므로 고지만 한다.
  for (const p of houses) {
    const f = p.item.form;
    if (f.marriageNewAcquisition !== "no" || !f.marriageDate) continue;
    if (!marriageWindowQuestionApplies(householdFactsFormView(f))) continue;
    const rows = f.houses ?? [];
    for (const q of views) {
      if (q === p) continue;
      const isHouse = isOneHouseExemptionAsset(q.kind);
      const isRight = q.kind === "presale_right" || q.kind === "right_to_move_in";
      if (!isHouse && !isRight) continue;
      if (sameHouseStatus(p, q) === "same") continue;
      if (!(q.acquisitionDate > f.marriageDate && q.acquisitionDate < p.transferDate && q.transferDate <= p.transferDate)) continue;
      if (rows.some((r) => rowMatches(r, q))) continue;
      const soldWhen = q.transferDate === p.transferDate ? "같은 날 양도한" : `${label(p)}의 양도일(${p.transferDate}) 전에 양도한`;
      issues.push({
        kind: isHouse ? "marriage_new_acquisition_contradiction" : "marriage_new_acquisition_right_notice",
        propertyId: p.item.propertyId,
        blocking: isHouse,
        message:
          `${label(p)}에서 「혼인한 날부터 양도일까지 새로 취득한 주택·분양권·입주권이 없다」고 답했는데, ${label(q)}(취득일 ${q.acquisitionDate}, 양도일 ${q.transferDate})은 ` +
          `혼인한 날(${f.marriageDate}) 뒤에 취득해 ${soldWhen} ${isHouse ? "주택" : "권리"}입니다. ` +
          (isHouse
            ? `이미 처분했어도 「예」로 답해야 합니다(${MULTI_HOUSE.MARRIAGE_SUBTRACT_3HOUSE_BASIS}·${MULTI_HOUSE.MARRIAGE_SUBTRACT_RIGHT_BASIS} 단서).`
            : `분양권·입주권의 새 취득이 단서에 해당하는지는 경로(${MULTI_HOUSE.MARRIAGE_SUBTRACT_3HOUSE_BASIS}은 「새로운 주택」, ${MULTI_HOUSE.MARRIAGE_SUBTRACT_RIGHT_BASIS}은 주택·조합원입주권·분양권)에 따라 갈립니다(확인 필요).`),
      });
    }
  }

  // ── ② 같은 날 양도하는 주택 건 (#40) — §154⑨ 양도 순서 ──
  const byDate = new Map<string, View[]>();
  for (const v of houses.filter((h) => !h.receiveOnly)) byDate.set(v.transferDate, [...(byDate.get(v.transferDate) ?? []), v]);
  for (const [date, group] of byDate) {
    if (group.length < 2) continue;
    const counts = group.map((v) =>
      resolveHouseholdHousingCount({
        primaryKind: v.kind,
        declared: parseInt(v.item.form.householdHousingCount) || 0,
        houses: v.item.form.houses,
        transferDate: v.transferDate,
        legacyPrecedence: v.item.form.legacyHouseCountPrecedence ?? false,
      }),
    );
    const ones = group.filter((_, i) => counts[i] === 1);
    if (ones.length >= 2) {
      // 같은 날 양도하는 주택이 둘 이상인데 각 건이 모두 「세대 주택 1채」로 계산된다 — 어느 순서로도 둘 다 1주택일 수는 없다.
      // 조정대상지역은 ④와 같은 실효값(Step4를 건너뛴 주소 문자열 입력 포함) — 저장 토글만 보면 차단이 빠진다.
      if (ones.some(mayDecide)) {
        const names = ones.map(label).join("·");
        for (const v of ones) {
          issues.push({
            kind: "same_day_all_single",
            propertyId: v.item.propertyId,
            blocking: true,
            message:
              `${names}은(는) 같은 날(${date}) 양도하는 주택인데 건마다 세대 주택이 1채로만 계산됩니다. ` +
              `2개 이상의 주택을 같은 날 양도하면 거주자가 선택하는 순서대로 양도한 것으로 보므로(${TRANSFER.SAME_DAY_TRANSFER_ORDER}) 둘 다 1주택일 수 없습니다. ` +
              `나중에 양도한 것으로 선택하는 주택의 「다른 보유 주택 목록」에 먼저 양도하는 주택을 넣고 「같은 날 양도 · 먼저 양도」를 고르세요. ` +
              `같은 주택을 지분 등으로 나눠 입력했다면 한 건으로 합치세요.`,
          });
        }
      }
    } else if (counts.every((c) => c === counts[0]) && counts[0] !== 1 && !groupOrderAnswered(group)) {
      // 건마다 주택 수가 같고 1채가 아니다(과대 방향) — 서로를 명부에 넣었을 가능성이 크다. 막지 않고 알린다.
      const names = group.map(label).join("·");
      for (const v of group) {
        issues.push({
          kind: "same_day_symmetric",
          propertyId: v.item.propertyId,
          blocking: false,
          message:
            `${names}은(는) 같은 날(${date}) 양도하는 주택이고 건마다 세대 주택 수가 ${counts[0]}채로 같습니다. ` +
            `같은 날 양도하는 주택은 거주자가 선택한 순서대로 양도한 것으로 보므로(${TRANSFER.SAME_DAY_TRANSFER_ORDER}) 먼저 양도하는 주택은 나중 주택의 명부에서 빠집니다. ` +
            `나중에 양도하는 주택의 「다른 보유 주택 목록」에서 먼저 양도하는 주택에 「같은 날 양도 · 먼저 양도」를 고르면 판정이 달라질 수 있습니다(확인 필요).`,
        });
      }
    }
  }

  // ── ②-2 SR1225-80 같은 날 양도 두 건씩 대조 — 순서는 하나라 두 주택 중 정확히 한쪽만 상대를 보유 주택으로 센다 ──
  //   서로 센다(서로 「나중」) · 서로 세지 않는다(서로 「먼저」)는 어떤 순서로도 나오지 않는다. 위 ②는 전 건 주택 수가 같거나 1채가 둘 이상일 때만 다룬다.
  //   막는 조건은 바꾸지 않는다(비차단 고지). 위 ②가 이미 같은 건을 다뤘으면 거른다. 지분 분할(같은 주택)은 뺀다.
//   ②와 같은 범위만 본다 — 두 건 다 순서가 결론에 닿지 않으면(1세대 아님 + 비조정) 거른다. 레거시 선언 주택 수가 정본인 건은 명부 행으로 순서를 읽을 수 없어 거른다.
  for (const [date, group] of byDate) {
    if (group.length < 2) continue;
    const covered = new Set(issues.filter((i) => i.kind === "same_day_all_single" || i.kind === "same_day_symmetric").map((i) => i.propertyId));
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        const v = group[i], w = group[j];
        if (sameHouseStatus(v, w) === "same") continue;
        if (v.item.form.legacyHouseCountPrecedence || w.item.form.legacyHouseCountPrecedence) continue;
        if (!mayDecide(v) && !mayDecide(w)) continue;
        const vCounts = countsAsHeld(v, w), wCounts = countsAsHeld(w, v);
        if (vCounts !== wCounts) continue;
        if (covered.has(v.item.propertyId) && covered.has(w.item.propertyId)) continue;
        const answered = orderAnswered(v, w) && orderAnswered(w, v);
        const names = `${label(v)}·${label(w)}`;
        const message =
          `${names}은(는) 같은 날(${date}) 양도하는 주택인데 ` +
          (vCounts ? `두 건 모두 상대를 양도일 현재 보유 주택으로 세었습니다` : `두 건 모두 상대를 보유 주택으로 세지 않았습니다`) +
          (answered ? ` — 두 건의 답이 서로 맞지 않습니다. ` : `. `) +
          `같은 날 양도하는 주택은 거주자가 선택한 순서대로 양도한 것으로 보므로(${TRANSFER.SAME_DAY_TRANSFER_ORDER}) 두 주택 중 한쪽만 상대를 보유 주택으로 셉니다. ` +
          `먼저 양도한 것으로 선택하는 주택의 「다른 보유 주택 목록」에는 상대를 「같은 날 양도 · 나중 양도」로, 나중 주택의 목록에는 상대를 「같은 날 양도 · 먼저 양도」로 적으세요.`;
        for (const x of [v, w]) issues.push({ kind: "same_day_order_mismatch", propertyId: x.item.propertyId, blocking: false, message });
      }
    }
  }

  // 같은 문구가 건 수만큼 반복되지 않게 — 같은 (종류, 건, 문구)는 한 번만.
  const seen = new Set<string>();
  return issues.filter((i) => {
    const key = `${i.kind}|${i.propertyId}|${i.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** 계산을 막는 모순 — 첫 번째 사유(없으면 null). `validateMultiSettings`가 쓴다. */
export function multiRosterBlockMessage(properties: readonly PropertyItem[]): string | null {
  return collectMultiRosterIssues(properties).find((i) => i.blocking)?.message ?? null;
}

/**
 * 비차단 고지 — 설정 단계와 결과 화면이 같은 입력에서 다시 계산해 보여 준다(저장하지 않는다).
 * 화면 목록에는 같은 (종류, 문구)를 한 번만 낸다 — 같은 날 양도 고지는 묶인 건마다 같은 문구를 싣는다(두 건을 함께 적는 문장이라 건별로 다르지 않다).
 */
export function multiRosterNotices(properties: readonly PropertyItem[]): MultiRosterIssue[] {
  const seen = new Set<string>();
  return collectMultiRosterIssues(properties).filter((i) => {
    if (i.blocking) return false;
    const key = `${i.kind}|${i.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
