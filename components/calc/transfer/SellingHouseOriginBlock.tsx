"use client";

/**
 * SellingHouseOriginBlock — **양도 주택**이 기존주택의 연장(헐고 다시 지은 주택·원조합원 기존주택의 완공 주택)인가
 * (§155① · §156의2 · §156의3의 종전주택 취득일 · 결정 #43 하위 2 가 · G6-4).
 *
 * 명부 행의 취득 경위 질문(`HouseEntryNewHouseOriginBlock`)의 짝이다. 양도 주택 「취득일」에 사용승인일·잔금일을 넣으면 헐기 전 주택을 가진
 * 기간 중 취득한 주택이 「양도 주택보다 먼저 취득」으로 읽혀 신규 주택 후보에서 빠진다 — 헐기 전 주택 취득일을 따로 받는다.
 *
 * 🔑 세 번째 갈래 「상가를 출자한 원조합원」(`original_member_non_house` — 집행기준 104-0-9 본문은 재건축 상가만 말한다)은 기존주택의 연장이 아니다 — 헐기 전 주택 취득일 칸이 없고(종전주택 취득일·기산일 불변)
 *    선택 입력 「관리처분계획 인가일」만 받아 위기 취득 특례의 취득 경위 배제(집행기준 104-0-9)에 쓴다. 중과 전용이라 1주택 판정 메뉴(`hideSurchargeInputs`)는 열지 않는다.
 * 🔑 선택 입력이다 — 「일반 취득」이면 아무것도 입력하지 않는다(취득일 그대로). 갈래를 고르고 날짜를 비우면 ⑧이 막는다.
 * 🔑 안내 문구는 두 화면이 갈린다(MHS2612-MS-16) — 판정 메뉴(Step2)는 「취득일」에 헐기 전 종전주택 취득일을 넣는 것이 원칙(Step3 규약)이고,
 *    계산기(Step4)는 「취득일」에 완공일을 두고 이 칸에 헐기 전 날짜를 넣는다(1단계 자산 종류 「재개발/재건축 APT」가 장특을 청산금 납부분과 나눠 센다).
 *    어느 입력도 ⑧로 막지 않는다 — 원조합원이면 이 날짜가 엔진·④·화면 게이트의 한시 유예 보유기간 기산에 같이 쓰인다.
 * 🔑 명부 주택 행이 없으면(권리만 있는 세대 · 카드 임대 호만) 일시적 2주택을 말하지 않는다 — §155① 대체(`sellingHousePreviousDateOverride`)가 닫혀 있다.
 *    분양권·입주권 행이 있으면 입주권·분양권 일시적 특례(§156의2·§156의3)의 종전주택 취득일에 이 날짜를 쓴다(사용자 결정 ·
 *    엔진 `sellingPredecessorHouseOf`). 1주택 판정 메뉴(`hideSurchargeInputs`)의 안내는 중과 쪽 쓰임새를 말하지 않는다.
 * 🔴 미러링을 하지 않는다 — 갈래를 「일반 취득」으로 바꾸면 날짜를 onChange에서 함께 비운다(useEffect 아님).
 */
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { IntegerInput } from "@/components/calc/inputs/IntegerInput";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { DateInput } from "@/components/ui/date-input";
import { TRANSFER } from "@/lib/tax-engine/legal-codes";
import { memberAcquisitionHoldsOldDate } from "@/lib/calc/selling-house-origin-scope";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";

interface Props {
  asset: Pick<AssetForm, "sellingHouseRebuildKind" | "sellingHouseExistingAcquisitionDate" | "sellingHouseApprovalDate" | "selfRebuildDemolitionDate" | "selfRebuildPriorResidenceMonths"> &
    Partial<Pick<AssetForm, "acquisitionDate" | "acquisitionCause" | "carryover">>; // 원조합원 「취득일」 = 헐기 전 날짜 판정
  onUpdate: (patch: Partial<Pick<AssetForm, "sellingHouseRebuildKind" | "sellingHouseExistingAcquisitionDate" | "sellingHouseApprovalDate" | "selfRebuildDemolitionDate" | "selfRebuildPriorResidenceMonths">>) => void;
  /** 판정 메뉴(Step2)에 렌더되는가 — 안내 문구만 가른다. 기본 false(계산기). */
  judgmentMenu?: boolean;
  /**
   * 중과 전용 입력을 닫는다 — 1주택 판정 메뉴(`judgmentMenuFlags("one_house").hideSurchargeInputs`). 그 route는 중과 엔진을 부르지 않아
   * 상가·토지 출자 갈래(위기 취득 특례 배제 · 집행기준 104-0-9)가 판정에 닿지 않는다 — 갈래 자체를 열지 않는다. 계산기·다주택 중과 판정 메뉴는 연다.
   */
  hideSurchargeInputs?: boolean;
  /** 명부 주택 행이 0개인가 — 이 날짜가 일시적 2주택 선후에 쓰이지 않는다. 안내 문구만 가른다. */
  noHouseRows?: boolean;
  /** 분양권·입주권 행이 있는가 — 이 날짜가 §156의2·§156의3 일시적 특례의 종전주택 취득일이 된다. 안내 문구만 가른다. */
  hasRights?: boolean;
  /** 다른 주택·권리가 없다 — §154⑧1호(자가 재건축·원조합원 통산)만 묻는다 */
  rebuildOnly?: boolean;
}

interface HintScope {
  noHouseRows: boolean;
  hasRights: boolean;
  hideSurchargeInputs: boolean;
}

const RIGHT_SPECIALS = `조합원입주권·분양권 일시적 특례(${TRANSFER.RIGHT_ONE_HOUSE_SPECIAL} · ${TRANSFER.PRESALE_ONE_HOUSE_SPECIAL})`;
/** 분양권·입주권 행이 있을 때 붙이는 문장 */
const rightsNote = (hasRights: boolean) =>
  hasRights
    ? ` ${RIGHT_SPECIALS}의 종전주택 취득일에도 이 날짜를 씁니다 — 「취득일」로 보면 결론이 달라지는 경우에는 결과에 확인 필요와 직접 해석의 범위가 표시됩니다.`
    : "";
const selfRebuildHint = ({ noHouseRows, hasRights, hideSurchargeInputs }: HintScope) =>
  // SR1225-144 (결정 Q-52) — 위기 취득 특례 판정일을 더한다
  `비과세 보유·거주기간은 아래 멸실일을 입력하면 헐기 전 주택분을 합산합니다. 장기보유특별공제는 위 「취득일」대로${noHouseRows ? "입니다" : "이고, 이 날짜는 일시적 2주택 선후에 쓰입니다"}.` +
  (hideSurchargeInputs
    ? ""
    : " 위기 취득 특례(2009.3.16.~2012.12.31. 취득)는 이 날짜(종전주택 취득일)로 판정합니다. 다주택 중과 한시 유예 보유기간은 완공일부터 셉니다(확인 필요).") +
  rightsNote(hasRights);
const originalMemberMenuHint = ({ noHouseRows, hasRights, hideSurchargeInputs }: HintScope) => {
  const uses = [...(noHouseRows ? [] : ["일시적 2주택 선후"]), ...(hideSurchargeInputs ? [] : ["다주택 중과 한시 유예 보유기간 기산"])];
  return (
    "원조합원 주택은 위 「취득일」에 헐기 전 종전주택 취득일을 넣는 것이 원칙입니다(같은 날짜를 여기에도). 헐린 주택에서 거주한 기간은 「거주기간」에 합쳐 넣습니다." +
    (uses.length > 0 ? ` 이 날짜는 ${uses.join("와 ")}에 쓰입니다.` : "") +
    rightsNote(hasRights)
  );
};
const originalMemberCalcHint = ({ noHouseRows, hasRights }: HintScope) =>
  // SR1225-94 — 단기세율도 위 「취득일」로 센다 · 브라우저 확인(F2) — 위기 취득 특례도 이 날짜(종전주택 취득일)로 판정한다(K-2 · 결정 Q-52 대조)
  `재개발·재건축 원조합원 신축주택은 1단계 자산 종류를 「재개발/재건축 APT」로 입력해야 장기보유특별공제를 청산금 납부분과 나눠 셉니다. 비과세 보유·거주기간은 이 날짜부터 공사기간을 포함해 합산하고, 단기세율과 장기보유특별공제는 위 「취득일」로 셉니다. 이 날짜는 ${noHouseRows ? "" : "일시적 2주택 선후, "}다주택 중과 한시 유예 보유기간 기산과 위기 취득 특례(2009.3.16.~2012.12.31. 취득) 판정에 쓰입니다.${rightsNote(hasRights)}`;

const nonHouseHint = (noHouseRows: boolean) =>
  `상가를 출자해 재건축된 주택은 새로 취득한 주택이라 ${noHouseRows ? "" : "일시적 2주택 선후와 "}다주택 중과 한시 유예 보유기간 기산은 위 「취득일」(완공일)대로입니다(건물 취득일부터 셀 수 있어 결론이 달라질 수 있으면 결과에 확인 필요가 표시됩니다). ` +
  "이 날짜는 2009.3.16.~2012.12.31. 취득 주택의 위기 취득 특례(기본세율) 적용에서 상가를 2009.3.15. 이전에 소유했는지 가리는 데만 쓰입니다(집행기준 104-0-9). 모르면 비워 두세요 — 이전에 소유한 것으로 보고 확인 필요를 표시합니다. " +
  "집행기준 본문은 주택재건축사업의 상가만 말하므로, 재개발사업이거나 상가가 아닌 토지(나대지 등)를 출자했다면 「일반 취득」을 고르세요. " +
  // SR1225-35 — 「일반 취득」으로 고르면 상속받은 토지를 출자한 사실이 엔진에 닿지 않는다(상속주택 특례 판정)
  "다만 상속받은 토지를 출자했다면 자산 종류를 「재개발/재건축 APT」로 입력하세요 — 토지 · 상가를 상속받아 출자한 주택은 상속받은 주택(상속주택 특례)으로 보지 않습니다.";

/** 도입 문구 — 이 날짜가 이 세대에서 어디에 쓰이는가 */
function introText({ noHouseRows, hasRights, hideSurchargeInputs }: HintScope) {
  if (noHouseRows) {
    const uses = [
      ...(hasRights ? ["조합원입주권·분양권 일시적 특례의 종전주택 취득일"] : []),
      ...(hideSurchargeInputs ? [] : ["위기 취득 특례", "다주택 중과 한시 유예"]),
    ];
    return (
      <>헐고 다시 지은 주택이나 원조합원 주택이면 해당하는 것을 고르세요 — {uses.join(" · ")} 판정에 쓰입니다. 해당하지 않으면 「일반 취득」을 두세요.</>
    );
  }
  return (
    <>
      헐고 다시 지은 주택은 기존주택의 연장이라 일시적 2주택의 선후{hasRights ? `와 ${RIGHT_SPECIALS}의 종전주택 취득일` : ""}를 사용승인일이 아니라{" "}
      <b>헐기 전 주택 취득일</b>로 봅니다. 해당하지 않으면 「일반 취득」을 두세요.
    </>
  );
}

/** §154⑧1호 — 헐린 주택의 멸실일(자가 재건축)·거주 개월(자가 재건축·원조합원) */
function SelfRebuildFields({ asset, onUpdate }: Pick<Props, "asset" | "onUpdate">) {
  // 원조합원 「취득일」 = 헐기 전 날짜 — 「거주기간」이 전 기간을 받는다. 남은 값이 있으면 지울 수 있게 보인다(⑧이 막는다).
  const merged = memberAcquisitionHoldsOldDate(asset);
  const showMonths = !merged || !!asset.selfRebuildPriorResidenceMonths;
  return (
    <>
      {asset.sellingHouseRebuildKind === "self_rebuild" && (
          <div className="space-y-1.5" data-field="selfRebuildDemolitionDate">
            <label className="text-sm font-medium">헐린 주택의 멸실일</label>
            <DateInput
              data-testid="self-rebuild-demolition-date"
              value={asset.selfRebuildDemolitionDate ?? ""}
              onChange={(v) => onUpdate({ selfRebuildDemolitionDate: v })}
            />
            <p className="text-xs text-muted-foreground">
              소실·무너짐·노후 등으로 헐고 다시 지은 경우에 입력하세요. 공사기간은 합산하지 않고, 위 「취득일」에는 새 주택의 사용승인일을 넣습니다.
            </p>
          </div>
      )}
          {showMonths && (
          <div className="space-y-1.5" data-field="selfRebuildPriorResidenceMonths" data-testid="self-rebuild-prior-residence-months">
            <label className="text-sm font-medium">헐린 주택에서 거주한 개월 (선택)</label>
            <IntegerInput
              ariaLabel="헐린 주택에서 거주한 개월"
              placeholder="개월 수"
              allowEmpty
              value={asset.selfRebuildPriorResidenceMonths ? Number(asset.selfRebuildPriorResidenceMonths) : undefined}
              onChange={(v) => onUpdate({ selfRebuildPriorResidenceMonths: v === undefined ? "" : String(v) })}
            />
          </div>
          )}
          {merged && (
            <p className="text-xs text-muted-foreground" data-testid="self-rebuild-residence-merged-hint">
              「취득일」에 헐기 전 주택 취득일을 넣었으므로 헐린 주택에서 거주한 기간은 「거주기간」에 합쳐 넣습니다.
            </p>
          )}
        </>
  );
}

export function SellingHouseOriginBlock({ asset, onUpdate, judgmentMenu = false, hideSurchargeInputs = false, noHouseRows = false, hasRights = false, rebuildOnly = false }: Props) {
  const scope = { noHouseRows, hasRights, hideSurchargeInputs };
  const kind = asset.sellingHouseRebuildKind;
  const nonHouse = kind === "original_member_non_house";
  if (rebuildOnly) {
    // 갈래 둘은 서로 배타다(`sellingHouseRebuildKind` 하나). 켜거나 끄면 날짜·개월을 함께 비운다.
    const toggle = (value: "self_rebuild" | "original_member_house", testId: string, title: string, description: string) => (
      <ToggleCard
        tone="violet"
        data-testid={testId}
        title={title}
        description={description}
        checked={kind === value}
        onCheckedChange={(v) =>
          onUpdate({
            sellingHouseRebuildKind: v ? value : undefined,
            sellingHouseExistingAcquisitionDate: undefined,
            sellingHouseApprovalDate: undefined,
            selfRebuildDemolitionDate: undefined,
            selfRebuildPriorResidenceMonths: undefined,
          })
        }
      >
        <div className="space-y-1.5" data-field="sellingHouseExistingAcquisitionDate">
          <label className="text-sm font-medium">헐기 전(기존) 주택 취득일</label>
          <DateInput
            data-testid="selling-house-existing-acquisition-date"
            value={asset.sellingHouseExistingAcquisitionDate ?? ""}
            onChange={(v) => onUpdate({ sellingHouseExistingAcquisitionDate: v })}
          />
        </div>
        <SelfRebuildFields asset={asset} onUpdate={onUpdate} />
      </ToggleCard>
    );
    return (
      <div className="space-y-2.5">
        {toggle("self_rebuild", "self-rebuild-toggle", "보유하던 주택을 헐고 다시 지은 주택",
          "헐기 전 주택의 보유·거주기간을 합산합니다(「소득세법 시행령」 제154조제8항제1호).")}
        {toggle("original_member_house", "original-member-rebuild-toggle", "원조합원으로 재개발·재건축한 주택",
          "헐기 전 주택의 취득일부터 공사기간을 포함해 보유·거주기간을 합산합니다(「소득세법 시행령」 제154조제8항제1호). 「취득일」에는 새 주택의 사용승인일을 넣습니다 — 헐기 전 취득일을 넣었다면 아래에도 같은 날짜를 넣고 거주기간은 「거주기간」에 합쳐 넣으세요.")}
      </div>
    );
  }
  return (
    <ToneCard tone="violet" bodyClassName="space-y-2.5" title={`양도하는 주택은 어떻게 취득했습니까${noHouseRows ? "" : " (일시적 2주택)"}`}>
      <p className="text-micro text-muted-foreground" data-testid="selling-house-origin-intro">
        {introText(scope)}
      </p>
      <RadioCardGroup
        name="sellingHouseRebuildKind"
        data-testid="selling-house-origin"
        tone="violet"
        layout="stack"
        options={[
          { value: "general", label: "일반 취득 — 매매·상속·증여 등", testId: "selling-house-origin-general" },
          { value: "self_rebuild", label: "보유 주택을 헐고 다시 지은 주택(자가 재건축·신축)", testId: "selling-house-origin-self_rebuild" },
          { value: "original_member_house", label: "원조합원 — 기존주택을 재개발·재건축한 주택", testId: "selling-house-origin-original_member_house" },
          ...(hideSurchargeInputs && !nonHouse
            ? []
            : [{ value: "original_member_non_house", label: "원조합원 — 상가를 출자해 재건축된 주택", testId: "selling-house-origin-original_member_non_house" }]),
        ]}
        value={kind ?? "general"}
        onChange={(v) =>
          onUpdate({
            sellingHouseRebuildKind: v === "general" ? undefined : (v as NonNullable<typeof kind>),
            sellingHouseExistingAcquisitionDate: undefined,
            sellingHouseApprovalDate: undefined,
            selfRebuildDemolitionDate: undefined,
            selfRebuildPriorResidenceMonths: undefined,
          })
        }
      />
      {kind && !nonHouse && (
        <div className="space-y-1.5" data-field="sellingHouseExistingAcquisitionDate">
          <label className="text-sm font-medium">헐기 전(기존) 주택 취득일</label>
          <DateInput
            data-testid="selling-house-existing-acquisition-date"
            value={asset.sellingHouseExistingAcquisitionDate ?? ""}
            onChange={(v) => onUpdate({ sellingHouseRebuildKind: kind, sellingHouseExistingAcquisitionDate: v, sellingHouseApprovalDate: undefined })}
          />
          <p className="text-xs text-muted-foreground" data-testid="selling-house-origin-hint">
            {kind === "original_member_house" ? (judgmentMenu ? originalMemberMenuHint : originalMemberCalcHint)(scope) : selfRebuildHint(scope)}
          </p>
        </div>
      )}
      {kind && !nonHouse && <SelfRebuildFields asset={asset} onUpdate={onUpdate} />}
      {nonHouse && (
        <div className="space-y-1.5" data-field="sellingHouseApprovalDate">
          <label className="text-sm font-medium">관리처분계획 인가일 (선택)</label>
          <DateInput
            data-testid="selling-house-approval-date"
            value={asset.sellingHouseApprovalDate ?? ""}
            onChange={(v) => onUpdate({ sellingHouseRebuildKind: kind, sellingHouseExistingAcquisitionDate: undefined, sellingHouseApprovalDate: v })}
          />
          <p className="text-xs text-muted-foreground" data-testid="selling-house-origin-hint">
            {nonHouseHint(noHouseRows)}
          </p>
        </div>
      )}
    </ToneCard>
  );
}
