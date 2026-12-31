"use client";

/**
 * §154① 단서 — 1세대1주택 비과세 보유·거주 요건 면제 사유 입력.
 *
 * 1·2·3호 = 보유+거주 면제 / 5호 = 거주만 면제 (소득세법 시행령 §154 ① 단서).
 * 삭제 전 4호(임대사업자 등록) = 거주만 면제 — 대통령령 제30395호 부칙 제38조 경과조치(OH-38).
 * 폼은 FLAT(provisoReason 등), API 변환에서 oneHouseExemptionProviso로 조립.
 * 거주 충족(3호 1년)은 거주기간 입력(residencePeriodMonths) 재사용. 1호 5년은 「임차일부터」 기산이라 취득 전 임차
 * 거주를 포함한다 — 전용 칸(provisoRentalLeaseResidenceMonths)을 두고, 비우면 거주기간 입력으로 판정한다.
 *
 * mode: 일시적 2주택(temporary_two_house)이면 §155① 준용으로 1호·2호가목·3호 + 5호·삭제 전 4호만 노출(나·다목 제외 · F-2 · 2026-11-01 Q-1).
 *       §155 의제 2주택 이상(deemed_one_house — 합가·⑥⑦⑧)도 같은 사유만 노출한다(V-F4 Q-M2).
 *       §155⑳ 거주주택(rental_residence)은 보유 2년만 푸는 1호·2호가목·3호만 노출한다(`rental-residence-holding-proviso.plan.md`).
 *   선택값은 effectiveProvisoReason로 정규화 — 1주택서 나·다목 선택 후 전환 시 stale 무효값 표시 방지.
 */

import { DateInput } from "@/components/ui/date-input";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { RadioCardGroup, type RadioCardOption } from "@/components/calc/inputs/RadioCardGroup";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { effectiveProvisoReason, type ProvisoMode } from "@/lib/calc/transfer-tax-api-helpers";
import { TEMP_TWO_HOUSE_ACCEPTED_PROVISO_REASONS } from "@/lib/tax-engine/legal-codes/transfer";
import { RENTAL_RESIDENCE_PROVISO_REASONS } from "@/lib/tax-engine/legal-codes/transfer";
import type { Rental4hoFormSlice } from "@/lib/calc/rental-4ho-proviso";
import { Rental4hoProvisoFields } from "./Rental4hoProvisoFields";

type ProvisoReason =
  | "rental_5yr_residence"
  | "expropriation"
  | "overseas_migration"
  | "overseas_residence"
  | "unavoidable"
  | "pre_designation_contract"
  | "rental_registration_4ho";

type ReasonOrNone = "none" | ProvisoReason;

interface Props {
  provisoReason: "" | ProvisoReason;
  provisoDepartureDate: string;
  /** 나·다목 「출국일 현재 1주택」("yes"/"no"/"") — 장기임대주택 등 특례 주택도 센다 */
  provisoDepartureOnlyHouse: "" | "yes" | "no";
  provisoExpropriationDate: string;
  provisoBusinessApprovalDate: string;
  /** 1호 — 임차일부터 양도일까지 세대전원 거주 개월(취득 전 임차 포함) */
  provisoRentalLeaseResidenceMonths: string;
  /** 1호 임차일 — 거주 개월의 상한 */
  provisoRentalLeaseStartDate: string;
  provisoPreContractNoHouse: boolean;
  /**
   * 삭제 전 4호 입력(OH-38) — 폼을 그대로 넘긴다. 4호가 보이는 맥락이 여럿이라 필수다(빠뜨리면 칸이 비어 ⑧이 영구 차단한다).
   */
  rental4ho: Partial<Rental4hoFormSlice>;
  /** 노출 맥락 — one_house(1주택, 전체 옵션) / temporary_two_house(1·2가·3호만) */
  mode: ProvisoMode;
  onChange: (
    patch: Partial<
      {
        provisoReason: "" | ProvisoReason;
        provisoDepartureDate: string;
        provisoDepartureOnlyHouse: "" | "yes" | "no";
        provisoExpropriationDate: string;
        provisoBusinessApprovalDate: string;
        provisoRentalLeaseResidenceMonths: string;
        provisoRentalLeaseStartDate: string;
        provisoPreContractNoHouse: boolean;
      } & Omit<Rental4hoFormSlice, "transferDate">
    >,
  ) => void;
}

const OPTIONS: RadioCardOption<ReasonOrNone>[] = [
  { value: "none", label: "해당 없음", testId: "proviso-reason-none" },
  {
    value: "expropriation",
    label: "공익사업 수용 (2호 가목)",
    description: "사업인정 고시일 전 취득 + 양도일·수용일부터 5년 내(2013.2.15. 전 양도는 2년). 보유·거주 요건 면제",
    testId: "proviso-reason-expropriation",
  },
  {
    value: "overseas_migration",
    label: "해외이주 (2호 나목)",
    description: "세대전원 출국 + 출국일 현재 1주택 + 출국 후 2년 내 양도. 보유·거주 요건 면제",
    testId: "proviso-reason-overseas_migration",
  },
  {
    value: "overseas_residence",
    label: "국외거주·취학·근무 (2호 다목)",
    description: "1년 이상 국외거주로 세대전원 출국 + 출국일 현재 1주택 + 출국 후 2년 내 양도. 보유·거주 요건 면제",
    testId: "proviso-reason-overseas_residence",
  },
  {
    value: "unavoidable",
    label: "부득이한 사유 (3호)",
    description: "1년 이상 거주 + 취학·근무·질병요양 등 부득이한 사유. 보유·거주 요건 면제",
    testId: "proviso-reason-unavoidable",
  },
  {
    value: "rental_5yr_residence",
    label: "임대주택 거주 5년 (1호)",
    description: "건설·공공매입임대주택 + 세대전원 거주 5년 이상. 보유·거주 요건 면제",
    testId: "proviso-reason-rental",
  },
  {
    value: "pre_designation_contract",
    label: "조정 공고 전 계약 (5호)",
    description: "공고일 이전 매매계약+계약금 + 계약금일 무주택. 거주 요건만 면제(보유 2년 필요)",
    testId: "proviso-reason-pre_contract",
  },
  {
    value: "rental_registration_4ho",
    label: "임대사업자 등록 (4호 — 2020.2.11. 삭제 전)",
    description:
      "2019.12.16. 이전 사업자등록·임대사업자 등록 신청(분양권 상태 포함). 거주 요건만 면제(보유 2년 필요)",
    testId: "proviso-reason-rental_4ho",
  },
];

export function ExemptionProvisoSection({
  provisoReason,
  provisoDepartureDate,
  provisoDepartureOnlyHouse,
  provisoExpropriationDate,
  provisoBusinessApprovalDate,
  provisoRentalLeaseResidenceMonths,
  provisoRentalLeaseStartDate,
  provisoPreContractNoHouse,
  rental4ho,
  mode,
  onChange,
}: Props) {
  // temp-two-house 모드에서 받는 사유(1·2가·3호 + 5호·삭제 전 4호) 밖 stale reason은 "" 로 정규화 — 표시·조건 분기 모두 이 값 기준
  const effReason = effectiveProvisoReason(mode, provisoReason);
  const reason: ReasonOrNone = effReason === "" ? "none" : (effReason as ProvisoReason);
  const isOverseas = effReason === "overseas_migration" || effReason === "overseas_residence";
  // temp-two-house·§155 의제(합가·⑥⑦⑧)면 해당없음 + 1·2가·3호 + 5호·삭제 전 4호만 노출(입력오류 예방 — 나·다목은 받지 않는다 · F-2 Q-F1 · V-F4 Q-M2)
  const visibleOptions = OPTIONS.filter((o) => {
    if (o.value === "none") return true;
    if (mode === "rental_residence") return RENTAL_RESIDENCE_PROVISO_REASONS.has(o.value);
    return (mode !== "temporary_two_house" && mode !== "deemed_one_house") || TEMP_TWO_HOUSE_ACCEPTED_PROVISO_REASONS.has(o.value);
  });

  return (
    <div data-field="provisoReason" className="rounded-lg border border-violet-200 bg-violet-50/40 p-3 space-y-2 dark:bg-violet-950/40">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-violet-200 text-micro font-bold text-violet-800 select-none">
          §
        </span>
        <p className="text-xs font-semibold text-violet-700 dark:text-violet-300">
          §154① 단서 — 보유·거주 요건 면제 사유 (선택)
        </p>
        <LawArticleModal legalBasis="소득세법 시행령 §154①" label="§154① 단서" />
      </div>
      <p className="text-caption text-violet-700 dark:text-violet-300">
        보유 2년(조정취득 시 거주 2년) 미달이라도 아래 사유에 해당하면 1세대1주택 비과세가 적용됩니다.
      </p>
      {mode === "temporary_two_house" && (
        <p className="text-caption text-violet-700 dark:text-violet-300">
          일시적 2주택 종전주택은 1호·2호가목·3호(1년 요건도 면제)와 5호·삭제 전 4호(거주요건만 면제) 사유를 적용합니다.
        </p>
      )}
      {mode === "deemed_one_house" && (
        <p className="text-caption text-violet-700 dark:text-violet-300">
          합가·문화유산·농어촌·수도권 밖 부득이 주택 특례로 1세대1주택으로 보는 주택은 1호·2호가목·3호와 5호·삭제 전 4호(거주요건만 면제) 사유를 적용합니다.
        </p>
      )}
      {mode === "rental_residence" && (
        <p className="text-caption text-violet-700 dark:text-violet-300">
          장기임대주택 보유자의 거주주택은 1호·2호가목·3호 사유로 보유기간 2년만 면제됩니다. 거주기간 2년(§155⑳1호)은 면제되지 않습니다.
        </p>
      )}
      <RadioCardGroup<ReasonOrNone>
        name="provisoReason"
        tone="violet"
        value={reason}
        onChange={(v) => onChange({ provisoReason: v === "none" ? "" : v })}
        options={visibleOptions}
      />

      {effReason === "expropriation" && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <FieldCard label="사업인정 고시일" hint="고시일 전 취득한 주택만 해당 — 비우면 이 단서를 적용하지 않고 확인 필요로 안내합니다 (2006.2.9. 전 양도분 등은 고시일 요건 없음)">
            <DateInput
              value={provisoBusinessApprovalDate}
              onChange={(v) => onChange({ provisoBusinessApprovalDate: v })}
            />
          </FieldCard>
          {/*
            🔴 「미입력 시 양도일 기준」 안내를 지웠다(OH-33). 엔진은 2026-07-29(#591 R7)부터 수용일이
               없으면 단서를 **적용하지 않는다** — 5년 기한(2호 후단)은 잔존주택 축이라 수용일 없이는
               수용된 주택 자체의 양도인지 가를 수 없다. ⑧이 이 칸을 필수로 막는다
               (`exemption-proviso-validate.ts`).
          */}
          <FieldCard
            field="provisoExpropriationDate"
            label="수용일"
            required
            hint={
              mode === "temporary_two_house"
                ? "필수 — 수용된 주택 자체를 양도하면 양도일과 같은 날. 종전 주택 일부가 수용되고 남은 주택을 파는 경우 일시적 2주택 처분기한은 수용일로도 판정합니다(수용일부터 5년 안 양도 — 2017.2.3. 전 양도는 3년, 2012.6.29. 전은 2년 · §155① 후단)"
                : "필수 — 수용된 주택 자체를 양도하면 양도일과 같은 날, 잔존주택이면 수용일부터 5년(2013.2.15. 전 양도는 2년) 내 양도해야 합니다"
            }
          >
            <DateInput
              value={provisoExpropriationDate}
              onChange={(v) => onChange({ provisoExpropriationDate: v })}
            />
          </FieldCard>
        </div>
      )}

      {isOverseas && (
        <FieldCard field="provisoDepartureDate" label="출국일" required hint="출국일부터 2년 내 양도 시 적용 (필수) — 2006.2.9. 전 양도분과 2006.2.9. 전 출국·2007.12.31.까지 양도분은 기한이 없습니다">
          <DateInput
            value={provisoDepartureDate}
            onChange={(v) => onChange({ provisoDepartureDate: v })}
          />
        </FieldCard>
      )}

      {/*
        나·다목 단서 「출국일 현재 1주택을 보유하고 있는 경우로서」(2008.2.22. 이후 양도분 — 대통령령 제20618호).
        장기임대주택(§155⑳)도 센다 — 사전-2019-법령해석재산-0188(거주주택 + 장기임대주택 세대는 다목 부적용).
        「아니오」면 엔진이 단서를 적용하지 않는다. 미입력은 ⑧이 막는다(2008.2.22. 이후 양도).
      */}
      {isOverseas && (
        <FieldCard
          field="provisoDepartureOnlyHouse"
          label="출국일 현재 이 주택 1채만 보유했나요?"
          required
          hint="출국일 현재 세대가 보유한 주택을 셉니다. 장기임대주택 등 특례 주택도 포함합니다. 아니면 이 단서를 적용하지 않습니다."
        >
          <RadioCardGroup
            name="proviso-departure-only-house"
            layout="inline"
            tone="sky"
            value={provisoDepartureOnlyHouse}
            onChange={(v) => onChange({ provisoDepartureOnlyHouse: v as "yes" | "no" })}
            options={[
              { value: "yes", label: "예 (1채만)", testId: "proviso-departure-only-house-yes" },
              { value: "no", label: "아니오 (2채 이상)", testId: "proviso-departure-only-house-no" },
            ]}
          />
        </FieldCard>
      )}

      {effReason === "pre_designation_contract" && (
        <div data-field="provisoPreContractNoHouse">
          <ToggleCard
            variant="card"
            tone="violet"
            title="계약금 지급일 현재 1세대 무주택"
            description="조정대상지역 공고일 이전 매매계약 + 계약금 지급일 현재 1세대 무주택임을 확인합니다. (증빙서류 보관 필요)"
            checked={provisoPreContractNoHouse}
            onCheckedChange={(v) => onChange({ provisoPreContractNoHouse: v })}
          />
        </div>
      )}

      {effReason === "rental_registration_4ho" && (
        <Rental4hoProvisoFields value={rental4ho} mode={mode} onChange={onChange} />
      )}

      {/*
        1호는 「임차일부터 양도일까지의 기간 중 세대전원이 거주한 기간」이다 — 분양전환 전 임차 거주를 포함하므로
        본문 거주기간(취득일 이후 거주만 — 구간 입력은 취득 전 입주를 막는다)과 따로 받는다. 비우면 엔진은
        본문 거주기간으로 판정한다(취득일 기산이라 이 기간보다 길 수 없다).
      */}
      {effReason === "rental_5yr_residence" && (
        <FieldCard
          field="provisoRentalLeaseStartDate"
          label="임차일"
          hint="해당 임대주택을 임차한 날. 거주 개월을 입력하면 필수이고, 개월 수는 임차일부터 양도일까지 안이어야 합니다"
        >
          <DateInput
            value={provisoRentalLeaseStartDate}
            onChange={(v) => onChange({ provisoRentalLeaseStartDate: v })}
          />
        </FieldCard>
      )}

      {effReason === "rental_5yr_residence" && (
        <FieldCard
          field="provisoRentalLeaseResidenceMonths"
          label="임차일부터 세대전원 거주 개월"
          hint="임대주택에 임차해 입주한 날부터 양도일까지 세대전원이 거주한 개월 수(분양전환·취득 전 임차 기간 포함). 60개월 이상이어야 적용됩니다. 비우면 위 거주기간 입력으로 판정합니다."
        >
          <div className="w-32">
            <DecimalInput
              value={provisoRentalLeaseResidenceMonths}
              onChange={(v) => onChange({ provisoRentalLeaseResidenceMonths: v })}
            />
          </div>
        </FieldCard>
      )}

      {effReason === "unavoidable" && (
        <p className="text-caption text-violet-700 dark:text-violet-300">위 거주기간 입력이 1년 이상이어야 적용됩니다.</p>
      )}
    </div>
  );
}
