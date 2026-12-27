"use client";

/**
 * HouseEntryRentalTypeSection — 장기임대 9유형(가~자목) 매트릭스 입력
 *
 * isRegisteredRental ON 하위에서 rentalType 선택 → 해당 유형이 요구하는 필드만 조건부 노출.
 * 필드 ↔ 유형 매핑은 엔진 checkRentalType_A~I(multi-house-surcharge-helpers.ts:108-264) 실측 기준.
 * (설계: docs/02-design/features/transfer-rental-type-matrix.engine.design.md)
 *
 * 정책: RadioCardGroup/ToggleCard/DateInput/DecimalInput/CurrencyInput 전용 · useEffect 미러링 금지.
 */

import { DateInput } from "@/components/ui/date-input";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { getRentalTypeLabel } from "@/lib/tax-engine/multi-house-surcharge";
import type { RentalHousingType } from "@/lib/tax-engine/multi-house-surcharge";
import type { RentalDeclaration } from "@/lib/stores/calc-wizard-store";
import { rentIncreaseContractDateInScope } from "@/lib/calc/rent-cap-contract-date-scope";
import { rentalDeclarationAptDeadlineInScope } from "@/lib/calc/apt-deadline-extension-scope";
import { rentalDeclarationUrbanLifeQuestionInScope } from "@/lib/calc/apt-deadline-extension-scope";
import { isGiftRentalCardRowId } from "@/lib/calc/rental-card-row-id";
import { rentalCardPreAddendaAutoCancelRow } from "@/lib/calc/rental-type-required-scope";
import { rentalTerminatedTypeInScope } from "@/lib/calc/rental-terminated-type-scope";
import { rosterRentalTerminatedTypeInScope } from "@/lib/calc/rental-terminated-type-scope";
import { AptDeadlineExtensionFields } from "@/components/calc/transfer/AptDeadlineExtensionFields";

interface Props {
  /**
   * 장기임대 선언 묶음. **명부 행(`HouseEntry`)과 양도 주택이 함께 쓴다** — `HouseEntry`는
   * 이 타입의 상위집합이라 구조적으로 대입된다(2026-09-22 · 양도 주택 2호 배선).
   */
  house: RentalDeclaration;
  /** 라디오 그룹 `name` 유일성 — 명부 행은 행 id, 양도 주택은 `"selling"`. */
  idPrefix: string;
  onUpdate: (patch: RentalDeclaration) => void;
  /**
   * §167의3⑪ 기한 연장 사실 칸을 연다 — 다주택 중과 엔진을 부르는 화면(계산기·다주택 중과 판정 메뉴)이 연다.
   * 1세대1주택 판정 메뉴는 이 사실로 판정을 바꾸지 않아(중과 축 미호출) 넘기지 않는다(`judgment-menu-flags.ts`, MHS2612-MS-61). 범위는 ④·⑧과 같은 술어(`rentalDeclarationAptDeadlineInScope`).
   */
  aptDeadlineExtensionEnabled?: boolean;
  /**
   * 「도시형 생활주택인 아파트」 질문을 연다. 명부 행은 3호 칸과 같은 필드(`HouseEntry.isUrbanLifeHousingApartment`)를 쓴다.
   * 양도 주택은 3호 칸이 묻는 범위면 끄고(그 답을 쓴다 — `effectiveSellingUrbanLife`) 아래 `urbanLifeSharedHint`를 보인다(V-12).
   */
  urbanLifeHousingQuestionEnabled?: boolean;
  /** 질문 대신 보일 안내 — 같은 사실을 다른 칸이 묻고 있을 때(양도 주택 3호). 질문과 같은 범위에서만 보인다. */
  urbanLifeSharedHint?: string;
  /**
   * 명부 행이면 그 화면에서 3호 칸이 본문에 실리는지 — 말소 전 등록 유형 질문 범위를 ④ · ⑧과 같은 도시형 사실로 본다
   * (V-C1-03 `rosterRentalTerminatedTypeInScope`). 양도 주택(3호 칸과 합친 보기)은 넘기지 않는다.
   */
  rosterTaxIncentiveSent?: boolean;
  /**
   * SR1225-12 — 중과를 계산하는 화면(계산기 · 다주택 중과 판정 메뉴)이면 유형이 필수다(⑧ `houseRentalTypeIssue` · ⑫ route 가드).
   * 1세대1주택 판정 메뉴는 유형을 결론에 쓰지 않아 넘기지 않는다.
   */
  rentalTypeRequired?: boolean;
  /** 양도일 — 유형 필수의 카드 이동 행 예외가 양도일 2020.8.18. 이후에만 선다(C2-V1 · ⑧ · ⑫와 같은 술어). */
  transferDate?: string;
}

/**
 * 말소된 임대주택(사목 · 가·다~마목 자동말소)의 5% 질문은 **말소일까지**를 묻는다 — 말소 뒤 임대·5%·사업자등록을
 * 지키지 않아도 중과세율을 적용하지 않는다(서면-2022-법규재산-0208 · 사전-2022-법규재산-0039 · 서면-2021-법규재산-5655).
 * 의무기간 후 말소 신청(민특법 §6①3호)도 말소 뒤 임대하지 않아도 배제한다(서면-2023-부동산-1329).
 * 엔진은 선언을 그대로 읽는다(`rentIncreaseUnder5Pct`).
 */
function isCancelledForRentCap(h: RentalDeclaration): boolean {
  return (
    h.rentalType === "G" ||
    (!!h.rentalCancelledDate && (h.rentalCancellationReason === "auto" || h.rentalCancellationReason === "after_duty"))
  );
}

// 유형별 노출 필드 (엔진 checkRentalType_X 요구 필드 — 공통 등록정보 외)
const TYPE_FIELDS: Record<RentalHousingType, Array<keyof RentalDeclaration>> = {
  A: ["rentalStartOfficialPrice", "rentIncreaseUnder5Pct"],
  B: ["acquisitionOfficialPrice", "isNationalSizeHousing", "hasMinimum2Units"],
  C: ["rentalStartOfficialPrice", "hasMinimum2Units", "rentalLandArea", "rentalTotalFloorArea", "rentIncreaseUnder5Pct", "isConvertedToSale"],
  D: ["acquisitionOfficialPrice", "firstSaleContractDate", "rentalLandArea", "rentalTotalFloorArea", "hasMinimum5UnitsInCity", "isExcludedAfter20200711Apt", "isExcludedShortToLongChange"], // SR1225-64 라목 7)
  E: ["rentalStartOfficialPrice", "rentIncreaseUnder5Pct", "isExcluded918Rule", "hasContractDepositProof", "isExcludedAfter20200711Apt", "isExcludedShortToLongChange"],
  F: ["rentalStartOfficialPrice", "hasMinimum2Units", "rentalLandArea", "rentalTotalFloorArea", "rentIncreaseUnder5Pct", "isConvertedToSale", "isExcludedShortToLongChange"],
  // 사목(G): 말소 게이트 + base 목 selector. base 목의 "해당 목의 다른 요건" 필드는 saMokBaseArticle 선택 시 동적 추가.
  G: ["saMokBaseArticle", "rentalCancellationDate", "hasHalfDutyPeriodMet"], // SR1225-02 — 1년 이내 양도는 말소일 · 양도일로 판정
  H: ["rentalStartOfficialPrice", "rentIncreaseUnder5Pct", "isExcluded918Rule", "hasContractDepositProof"],
  I: ["rentalStartOfficialPrice", "hasMinimum2Units", "rentalLandArea", "rentalTotalFloorArea", "rentIncreaseUnder5Pct"],
};

/** 사목 base 목(가·다·라·마) → base 목 요건 필드를 빌려오는 유형(A·C·D·E) */
const SAMOK_BASE_TO_TYPE: Record<string, RentalHousingType> = { "가": "A", "다": "C", "라": "D", "마": "E" };

type FieldKind = "price" | "area" | "date" | "bool" | "select";
const FIELD_META: Record<string, { kind: FieldKind; label: string; hint?: string }> = {
  rentalStartOfficialPrice: { kind: "price", label: "임대개시 당시 공시가격", hint: "수도권 6억·비수도권 3억 등 유형별 한도 판정" },
  acquisitionOfficialPrice: { kind: "price", label: "취득 당시 공시가격" },
  rentalLandArea: { kind: "area", label: "대지면적", hint: "298㎡ 이하 요건(건설임대)" },
  rentalTotalFloorArea: { kind: "area", label: "연면적", hint: "149㎡ 이하 요건(건설임대)" },
  firstSaleContractDate: { kind: "date", label: "최초 분양계약일" },
  rentalCancellationDate: { kind: "date", label: "자진말소일" }, // SR1225-19
  rentIncreaseUnder5Pct: { kind: "bool", label: "임대료 증액 5% 이하 충족" },
  isNationalSizeHousing: { kind: "bool", label: "국민주택규모(전용 85㎡ 이하)" },
  hasMinimum2Units: { kind: "bool", label: "2호 이상 임대(지역 무관)" }, // SR1225-15
  hasMinimum5UnitsInCity: {
    kind: "bool",
    label: "같은 시·군 5호 이상 보유",
    hint: "가목 5호 이상 또는 같은 시·군의 나목 2호 이상이 있으면 합산합니다(라목 5)).", // SR1225-15
  },
  isConvertedToSale: { kind: "bool", label: "분양전환 해당" },
  hasHalfDutyPeriodMet: { kind: "bool", label: "임대의무기간 1/2 이상 충족" },
  saMokBaseArticle: { kind: "select", label: "말소 전 근거 목", hint: "사목은 근거 목의 기준시가·면적 등 다른 요건도 충족해야 합니다(임대기간요건만 면제)" },
  // 결격(제외) 사유 — 체크 시 중과배제가 적용되지 않음
  isExcluded918Rule: { kind: "bool", label: "1주택 이상 보유 중 2018.9.14 이후 조정지역에서 새로 취득 (결격)" },
  // SR1225-21 — 대통령령 제31083호 부칙 제2조: 2020.10.7. 이후 양도분부터
  isExcludedAfter20200711Apt: { kind: "bool", label: "2020.7.11 이후 등록 아파트 (결격) — 2020.10.7. 이후 양도분" },
  isExcludedShortToLongChange: { kind: "bool", label: "단기→장기 변경신고분(2020.7.11 이후) (결격) — 2020.10.7. 이후 양도분" },
  hasContractDepositProof: { kind: "bool", label: "조정지역 공고일 전 취득 또는 계약금 지급 증빙 보유" },
};

export function HouseEntryRentalTypeSection({
  house,
  idPrefix,
  onUpdate,
  aptDeadlineExtensionEnabled = false,
  urbanLifeHousingQuestionEnabled = false,
  urbanLifeSharedHint,
  rosterTaxIncentiveSent,
  rentalTypeRequired = false,
  transferDate,
}: Props) {
  const rentalType = house.rentalType;
  let fields: Array<keyof RentalDeclaration> = rentalType ? [...TYPE_FIELDS[rentalType]] : [];
  // 사목(G) — base 목 선택 시 그 목의 "해당 목의 다른 요건" 필드 동적 추가(중복 제거)
  if (rentalType === "G" && house.saMokBaseArticle && SAMOK_BASE_TO_TYPE[house.saMokBaseArticle]) {
    const baseFields = TYPE_FIELDS[SAMOK_BASE_TO_TYPE[house.saMokBaseArticle]];
    fields = [...fields, ...baseFields.filter((f) => !fields.includes(f))];
  }

  const cancelled = isCancelledForRentCap(house);

  function setStr(key: keyof RentalDeclaration, v: string) {
    onUpdate({ [key]: v || undefined } as RentalDeclaration);
  }
  function setBool(key: keyof RentalDeclaration, v: boolean) {
    onUpdate({ [key]: v } as RentalDeclaration);
  }

  return (
    <div className="space-y-3 pt-1">
      {/* 유형 선택 (가~자목) */}
      <div className="space-y-1">
        <label className="block text-caption text-muted-foreground font-medium">
          장기임대주택 유형 <span className="text-muted-foreground font-normal">{isGiftRentalCardRowId(idPrefix)
            ? "(옮긴 증여 승계 임대 호 — 유형을 골라야 계산할 수 있습니다)"
            : rentalTypeRequired && !rentalCardPreAddendaAutoCancelRow({ ...house, id: idPrefix }, transferDate)
              ? "(유형을 골라야 계산할 수 있습니다)" /* SR1225-12 */
              : null}</span>
        </label>
        <RadioCardGroup
          name={`rental-type-${idPrefix}`}
          layout="stack"
          tone="violet"
          value={rentalType ?? ""}
          onChange={(v) => onUpdate({ rentalType: (v || undefined) as RentalHousingType | undefined })}
          options={(["A", "B", "C", "D", "E", "F", "G", "H", "I"] as RentalHousingType[]).map((t) => ({
            value: t,
            label: getRentalTypeLabel(t),
          }))}
        />
      </div>

      {/* 선택 유형이 요구하는 필드만 조건부 노출 */}
      {fields.length > 0 && (
        <div className="space-y-2.5 rounded-md border border-violet-200/70 bg-violet-50/30 p-2.5 dark:bg-violet-950/40">
          <p className="text-caption text-violet-700 dark:text-violet-300/80">
            선택한 유형의 중과배제 요건 입력 — 요건 충족 여부와 무관하게 주택 수에는 산입되며, 요건을 충족하면 중과 대상에서만 제외됩니다(소득세법 시행령 §167의3①·§167의10①).
          </p>
          {fields.map((key) => {
            const meta = FIELD_META[key as string];
            if (!meta) return null;
            if (meta.kind === "price") {
              return (
                <CurrencyInput
                  key={key as string}
                  label={meta.label}
                  value={(house[key] as string) ?? ""}
                  onChange={(v) => setStr(key, v)}
                  hint={meta.hint}
                />
              );
            }
            if (meta.kind === "area") {
              return (
                <div key={key as string} className="space-y-1">
                  <label className="block text-caption text-muted-foreground font-medium">
                    {meta.label} (㎡)
                  </label>
                  <DecimalInput
                    value={(house[key] as string) ?? ""}
                    onChange={(v) => setStr(key, v)}
                    placeholder={meta.label}
                  />
                  {meta.hint && <p className="text-caption text-muted-foreground">{meta.hint}</p>}
                </div>
              );
            }
            if (meta.kind === "date") {
              return (
                <div key={key as string} className="space-y-1">
                  <label className="block text-caption text-muted-foreground font-medium">{meta.label}</label>
                  <DateInput value={(house[key] as string) ?? ""} onChange={(v) => setStr(key, v)} />
                </div>
              );
            }
            if (meta.kind === "select") {
              return (
                <div key={key as string} className="space-y-1">
                  <label className="block text-caption text-muted-foreground font-medium">{meta.label}</label>
                  <RadioCardGroup
                    name={`samok-base-${idPrefix}`}
                    layout="inline"
                    tone="violet"
                    value={(house[key] as string) ?? ""}
                    onChange={(v) => setStr(key, v)}
                    options={[
                      { value: "가", label: "가목(매입5년)" },
                      { value: "다", label: "다목(건설5년)" },
                      { value: "라", label: "라목(미분양)" },
                      { value: "마", label: "마목(장기일반)" },
                    ]}
                  />
                  {meta.hint && <p className="text-caption text-muted-foreground">{meta.hint}</p>}
                </div>
              );
            }
            // bool
            const chip = (
              <ToggleCard
                key={key as string}
                variant="chip"
                tone="violet"
                checked={(house[key] as boolean) ?? false}
                onCheckedChange={(v) => setBool(key, v)}
                title={
                  key === "rentIncreaseUnder5Pct" && cancelled
                    ? "말소일까지 임대료 증액 5% 이하 충족"
                    : key === "isExcludedAfter20200711Apt" && house.rentalType === "D"
                      ? "2020.7.11 이후 등록한 아파트 또는 단기민간임대주택 (결격) — 2020.10.7. 이후 양도분" // SR1225-64 라목 6)
                      : meta.label
                }
                description={meta.hint}
              />
            );
            if (key === "hasHalfDutyPeriodMet") {
              return (
                <div key={key as string} className="space-y-1">
                  {chip}
                  <p className="text-caption text-muted-foreground" data-testid={`half-duty-assumption-note-${idPrefix}`}>
                    임대사업자 지위를 포괄 양수한 주택은 전 소유자의 임대기간을 합산하고, 전 임대사업자 등록일부터 셉니다(그 뒤
                    임대를 시작했으면 실제 임대개시일부터 · 기준-2021-법무재산-0225 · 서면-2020-법규재산-5310).
                  </p>
                </div>
              );
            }
            if (key !== "rentIncreaseUnder5Pct") return chip;
            const cancelNote = cancelled && (
              <p className="text-caption text-muted-foreground" data-testid={`rent-cap-cancel-note-${idPrefix}`}>
                말소 뒤 체결·갱신한 계약은 보지 않습니다 — 말소 뒤에는 임대료 증액 5% 상한을 지키지 않아도 중과세율을
                적용하지 않습니다(서면-2022-법규재산-0208 · 서면-2021-법규재산-5655 · 서면-2023-부동산-1329).
              </p>
            );
            // 5% 미충족 선언 + 등록 2019-02-12 전 → 초과 증액 계약일(부칙<제29523호> 제6조). ④와 같은 술어.
            if (!rentIncreaseContractDateInScope(house)) {
              return cancelNote ? (
                <div key={key as string} className="space-y-1">
                  {chip}
                  {cancelNote}
                </div>
              ) : (
                chip
              );
            }
            return (
              <div key={key as string} className="space-y-2">
                {chip}
                {cancelNote}
                <div className="space-y-1" data-testid={`rent-increase-contract-date-${idPrefix}`}>
                  <label className="block text-caption text-muted-foreground font-medium">
                    5% 넘게 올린 계약의 체결·갱신일 <span className="text-muted-foreground font-normal">(선택)</span>
                  </label>
                  <DateInput
                    value={house.rentIncreaseContractDate ?? ""}
                    onChange={(v) => setStr("rentIncreaseContractDate", v)}
                  />
                  <p className="text-caption text-muted-foreground">
                    여러 번이면 {cancelled ? "말소일 전 계약 중 " : ""}가장 늦은 날. 2019년 2월 12일 전에 체결·갱신한 계약뿐이면 5% 요건을 보지 않습니다
                    (대통령령 제29523호 부칙 제6조). 2019년 2월 12일 이후 처음 체결·갱신한 표준임대차계약은 비교
                    기준이므로, 그 계약에서만 올렸다면 위 「5% 이하 충족」을 켜세요(서면-2021-법규재산-3399). 비워 두면
                    5% 요건 미충족으로 봅니다.
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* SR1225-18 — 단서 · 사목은 법률 제17482호 부칙 제5조① 적용 주택(종전 단기 · 장기일반 중 아파트 매입)만 — 목 · 아파트 여부로 정할 수 없는 행만 묻는다(④ · ⑧ · ⑫ 같은 술어) */}
      {(rosterTaxIncentiveSent === undefined
        ? rentalTerminatedTypeInScope(house)
        : rosterRentalTerminatedTypeInScope(house, rosterTaxIncentiveSent)) && (
        <div className="space-y-1" data-testid={`rental-terminated-type-${idPrefix}`}>
          <label className="block text-caption text-muted-foreground font-medium">말소 전 민간임대주택 등록 유형</label>
          <RadioCardGroup
            name={`rental-terminated-type-${idPrefix}`}
            layout="inline"
            tone="violet"
            value={house.terminatedRegistrationType ?? ""}
            onChange={(v) => onUpdate({ terminatedRegistrationType: (v || undefined) as RentalDeclaration["terminatedRegistrationType"] })}
            options={[
              { value: "short_term", label: "단기민간임대", testId: `rental-terminated-type-short-${idPrefix}` },
              { value: "long_term_general", label: "장기일반민간임대", testId: `rental-terminated-type-long-${idPrefix}` },
            ]}
          />
          <p className="text-caption text-muted-foreground">
            {house.rentalType === "G" ? "자진말소(사목)" : "자동말소"} 특례는 종전 단기민간임대주택이거나 장기일반민간임대주택 중 아파트를
            매입해 임대한 주택만 받습니다(법률 제17482호 민간임대주택에 관한 특별법 부칙 제5조①). 아파트가 아닌 장기일반민간임대주택은 받지
            않습니다 — 예전 계산을 다시 할 때도 이 칸을 고르세요.
          </p>
        </div>
      )}

      {/* 가목2) 괄호 — 도시형 생활주택인 아파트는 아래 양도기한 비적용 · SR1225-01 마목(2021.3.16. 이후 신청)·라목·아·자목 아파트 결격 비적용. ④와 같은 술어 */}
      {aptDeadlineExtensionEnabled && urbanLifeHousingQuestionEnabled && rentalDeclarationUrbanLifeQuestionInScope(house) && (
        <ToggleCard
          variant="card"
          size="sm"
          tone="violet"
          title="「주택법」에 따른 도시형 생활주택인 아파트입니다."
          description="도시형 생활주택인 아파트는 아파트 양도기한(2027.12.31. — 소령 §167의3⑪)을 적용하지 않습니다. 단기(아·자목)이거나 2021.3.16. 이후 장기일반으로 신청했으면 아파트 결격도 보지 않습니다(민간임대주택에 관한 특별법 §2 괄호 · 확인 필요)."
          checked={house.isUrbanLifeHousingApartment === true}
          onCheckedChange={(v) => onUpdate({ isUrbanLifeHousingApartment: v ? true : undefined })}
        />
      )}
      {aptDeadlineExtensionEnabled && !urbanLifeHousingQuestionEnabled && urbanLifeSharedHint && rentalDeclarationUrbanLifeQuestionInScope(house) && (
        <p className="text-caption text-muted-foreground" data-testid={`rental-urban-life-shared-${idPrefix}`}>
          {urbanLifeSharedHint}
        </p>
      )}

      {/* 가목2)·나목2)·라목8)·마목4) — 아파트는 ⑪ 기한까지 양도해야 이 목에 해당한다(도시형 생활주택인 아파트 제외) */}
      {aptDeadlineExtensionEnabled && rentalDeclarationAptDeadlineInScope(house) && (
        <AptDeadlineExtensionFields
          value={house.rentalAptDeadlineExtension}
          onChange={(next) => onUpdate({ rentalAptDeadlineExtension: next })}
          idPrefix={`rental-${idPrefix}`}
        />
      )}
    </div>
  );
}
