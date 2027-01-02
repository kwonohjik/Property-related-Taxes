"use client";

/**
 * §97 본문(rental_97_main) / 단서(rental_97_proviso) 공용 입력 폼
 *
 * 본문: 1986~2000 신축 국민주택·2000.12.31 이전 임대개시·5년+ → 50%
 * 단서(provisoCase):
 *   a_construction = 건설임대 5년+ → 100%
 *   b_purchase     = 매입임대 5년+ (1995.1.1 이후 취득·미입주) → 100%
 *   c_10years      = 10년 이상 → 100%
 */

import { DateInput } from "@/components/ui/date-input";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { asksCapitalApartment } from "@/components/calc/transfer/CapitalApartmentDeadlineCard";
import { CapitalApartmentDeadlineCard } from "@/components/calc/transfer/CapitalApartmentDeadlineCard";
import { RentalCommonFields, RegistrationFields } from "./RentalCommonFields";
import type { RentalReductionFormVariant, RentalCommonFormFields } from "@/lib/stores/calc-wizard-asset-reduction";

type Rental97MainForm = Extract<RentalReductionFormVariant, { type: "rental_97_main" | "rental_97_proviso" }>;
type BelowPeriod = NonNullable<Rental97MainForm["belowMin5UnitsPeriods"]>[number];

interface Props {
  value: Rental97MainForm;
  onChange: (patch: Partial<Rental97MainForm>) => void;
  /** 양도일 — 수도권 아파트 양도기한 질문 노출 */
  transferDate?: string;
}

export function Rental97MainInputForm({ value, onChange, transferDate }: Props) {
  const patchCommon = (patch: Partial<RentalCommonFormFields>) => {
    onChange(patch as Partial<Rental97MainForm>);
  };

  const isProviso = value.type === "rental_97_proviso";

  /**
   * 섹션 번호는 **렌더 순서대로 자동 부여**한다 (2026-09-07 대장 재대조).
   *
   * 🔴 종전에는 네 카드가 「②」를 **하드코딩**하고 마지막만 `isProviso ? "③" : "②"`였다.
   *    조건부 카드라 동시 노출을 잊기 쉬운데, 실제로
   *      · 단서 분기(②) + 단서 나목(②) — `provisoCase === "b_purchase"`
   *      · §97①2호(②) + 임대 호수(②) — 비-단서 + 1985년 이전 신축
   *    두 조합에서 한 화면에 ②가 2~3개 떴다. 번호가 위치를 가리키는 표지 구실을 못 한다.
   */
  const CIRCLED = ["①", "②", "③", "④", "⑤", "⑥"] as const;
  const shows1985 = parseInt(value.constructionYear || "0") > 0 && parseInt(value.constructionYear) <= 1985;
  const showsProvisoB = isProviso && value.provisoCase === "b_purchase";
  const sectionOrder = [
    true, // ① 등록·신분 (항상)
    isProviso, // 단서 분기
    shows1985, // §97①2호 요건
    showsProvisoB, // 단서 나목 요건
    asksCapitalApartment(transferDate), // 양도기한
    true, // 임대 호수 요건 (항상)
  ];
  // 🔴 이 배열의 순서는 아래 JSX가 **그리는 순서**(§97①2호 → 단서 나목)와 같아야 한다. 종전에는 두 항목이 뒤바뀌어 단서(나)+1985년 이전
  //    신축 조합이 「① ② ④ ③ ⑤」로 떴다(S16-10) — 번호 부여가 호출부 인덱스에 묶여 있어 tsc가 못 잡는다. 순서 단언은
  //    `__tests__/calc/rental-form-section-numbers-s16-9-s16-10.anchor.test.tsx`.
  /** i번째(0-base) 섹션의 번호 — 앞에서 실제로 렌더되는 것만 센다. */
  const num = (i: number) => CIRCLED[sectionOrder.slice(0, i).filter(Boolean).length];

  // ── 조특령 §97⑤4호 — 5호 미만으로 임대한 기간 ──
  const belowPeriods = value.belowMin5UnitsPeriods ?? [];
  const patchBelow = (next: BelowPeriod[]) => onChange({ belowMin5UnitsPeriods: next });
  const addBelow = () => patchBelow([...belowPeriods, { startDate: "", endDate: "" }]);
  const removeBelow = (i: number) => patchBelow(belowPeriods.filter((_, x) => x !== i));
  const updateBelow = (i: number, patch: Partial<BelowPeriod>) =>
    patchBelow(belowPeriods.map((p, x) => (x === i ? { ...p, ...patch } : p)));

  return (
    <div className="mt-2 ml-4 space-y-3">
      {/* ① 등록·신분 */}
      <ToneCard tone="violet" sectionNum={num(0)} title="등록·신분">

        <RegistrationFields
          fieldType={value.type}
          registrationDate={value.registrationDate}
          isTaxRegistered={value.isTaxRegistered}
          rentalStartDate={value.rentalStartDate}
          onRegistrationDateChange={(v) => onChange({ registrationDate: v })}
          onIsTaxRegisteredChange={(v) => onChange({ isTaxRegistered: v })}
          onRentalStartDateChange={(v) => onChange({ rentalStartDate: v })}
        />

        <div>
          <label className="mb-1 block text-xs font-medium">신축 연도</label>
          <div className="flex items-center gap-2">
            <DecimalInput
              data-field={`reduction.${value.type}.constructionYear`}
              className="w-24"
              value={value.constructionYear}
              onChange={(v) => onChange({ constructionYear: v })}
              placeholder="신축 연도"
            />
            <span className="text-xs text-muted-foreground">년 (1986~2000 신축)</span>
          </div>
          <p className="mt-1 text-micro text-muted-foreground">
            §97①1호 — 1986~2000년 사이 신축된 주택
          </p>
        </div>

        <ToggleCard
          variant="chip"
          checked={value.isNationalHousing}
          onCheckedChange={(v) => onChange({ isNationalHousing: v })}
          title="국민주택 (§85의2①)"
          description="전용면적 85㎡(수도권 외 읍면 100㎡) 이하"
          tone="sky"
        />
      </ToneCard>

      {/* ② 단서 분기 (rental_97_proviso만) */}
      {isProviso && (
        <ToneCard tone="amber" sectionNum={num(1)} title="단서 분기 — 100% 감면 요건">
          <RadioCardGroup
            data-field={`reduction.${value.type}.provisoCase`}
            name="provisoCase_97"
            tone="amber"
            value={value.provisoCase ?? ""}
            onChange={(v) => onChange({ provisoCase: v as Rental97MainForm["provisoCase"] })}
            options={[
              {
                value: "a_construction",
                label: "(가) 건설임대 5년+",
                description: "§97① 단서 (a) — 건설임대주택으로 5년 이상 임대",
              },
              {
                value: "b_purchase",
                label: "(나) 매입임대 5년+ (1995.1.1 이후 취득)",
                description: "§97① 단서 (b) — 매입임대주택으로 5년 이상 임대 + 1995.1.1 이후 취득 + 임차인 미입주",
              },
              {
                value: "c_10years",
                label: "(다) 10년 이상 임대",
                description: "§97① 단서 (c) — 10년 이상 임대",
              },
            ]}
          />
        </ToneCard>
      )}

      {/* §97①2호 — 1985.12.31 이전 신축 공동주택 (D1-06) */}
      {parseInt(value.constructionYear || "0") > 0 &&
        parseInt(value.constructionYear) <= 1985 && (
          <ToneCard tone="amber" sectionNum={num(2)} title="§97①2호 요건" bodyClassName="space-y-2">
            <p className="text-micro text-amber-800 dark:text-amber-200">
              조특법 §97①2호 — 「<strong>1985년 12월 31일 이전에 신축된 공동주택</strong>으로서
              <strong>1986년 1월 1일 현재 입주된 사실이 없는 주택</strong>」. 두 가지를 모두
              충족해야 합니다.
            </p>
            <div>
              <p className="mb-1.5 text-xs text-muted-foreground">공동주택 여부</p>
              <RadioCardGroup
                data-field={`reduction.${value.type}.isMultiUnitHousing`}
                name="isMultiUnitHousing"
                layout="inline"
                tone="amber"
                value={
                  value.isMultiUnitHousing === null ? "" : value.isMultiUnitHousing ? "yes" : "no"
                }
                onChange={(v) => onChange({ isMultiUnitHousing: v === "yes" })}
                options={[
                  { value: "yes", label: "공동주택" },
                  { value: "no", label: "미해당" },
                ]}
              />
            </div>
            <div>
              <p className="mb-1.5 text-xs text-muted-foreground">1986.1.1 현재 입주 사실</p>
              <RadioCardGroup
                data-field={`reduction.${value.type}.isUnoccupiedAt1986`}
                name="isUnoccupiedAt1986"
                layout="inline"
                tone="amber"
                value={
                  value.isUnoccupiedAt1986 === null ? "" : value.isUnoccupiedAt1986 ? "yes" : "no"
                }
                onChange={(v) => onChange({ isUnoccupiedAt1986: v === "yes" })}
                options={[
                  { value: "yes", label: "입주 사실 없음" },
                  { value: "no", label: "입주 사실 있음" },
                ]}
              />
            </div>
            {(value.isMultiUnitHousing === null || value.isUnoccupiedAt1986 === null) && (
              <p className="text-micro text-rose-700 dark:text-rose-400">※ 반드시 선택하세요 (미선택 시 계산 불가)</p>
            )}
          </ToneCard>
        )}

      {/* §97① 단서 나목 — 취득 당시 미입주 (D1-07) */}
      {isProviso && value.provisoCase === "b_purchase" && (
        <ToneCard tone="rose" sectionNum={num(3)} title="단서 나목 요건" bodyClassName="space-y-2">
          <p className="text-micro text-rose-800 dark:text-rose-200">
            조특법 §97① 단서 — 매입임대주택은 「<strong>취득 당시 입주된 사실이 없는 주택만
            해당한다</strong>」.
          </p>
          <RadioCardGroup
            data-field={`reduction.${value.type}.isUnoccupiedAtAcquisition`}
            name="isUnoccupiedAtAcquisition_97"
            layout="inline"
            tone="rose"
            value={
              value.isUnoccupiedAtAcquisition === null
                ? ""
                : value.isUnoccupiedAtAcquisition
                  ? "yes"
                  : "no"
            }
            onChange={(v) => onChange({ isUnoccupiedAtAcquisition: v === "yes" })}
            options={[
              { value: "yes", label: "취득 당시 입주 사실 없음" },
              { value: "no", label: "입주 사실 있음" },
            ]}
          />
          {value.isUnoccupiedAtAcquisition === null && (
            <p className="text-micro text-rose-700 dark:text-rose-400">※ 반드시 선택하세요 (미선택 시 계산 불가)</p>
          )}
        </ToneCard>
      )}

      {/* 양도기한 — §97① 본문·단서 괄호. 2030~2031년 양도에서만 보인다 */}
      <CapitalApartmentDeadlineCard
        type={value.type}
        article="§97①"
        transferDate={transferDate}
        value={value.isCapitalAreaApartment}
        onChange={(v) => onChange({ isCapitalAreaApartment: v })}
        sectionNum={num(4)}
      />

      {/* 주체 요건 — 조특령 §97① 5호 이상 (D1-01) */}
      <ToneCard
        tone="sky"
        sectionNum={num(5)}
        title="임대 호수 요건"
        bodyClassName="space-y-2"
      >
        <div>
          <p className="mb-1.5 text-xs text-muted-foreground">임대주택 5호 이상 임대</p>
          <p className="mb-1.5 text-micro text-muted-foreground">
            조특령 §97① — §97①의 「대통령령으로 정하는 거주자」란 임대주택을 5호 이상 임대하는
            거주자를 말한다. 공동소유는 호수에 지분비율을 곱해 산정한다.
          </p>
          <RadioCardGroup
            data-field={`reduction.${value.type}.hasMin5RentalUnits`}
            name="hasMin5RentalUnits"
            layout="inline"
            tone="sky"
            value={
              value.hasMin5RentalUnits === null ? "" : value.hasMin5RentalUnits ? "yes" : "no"
            }
            onChange={(v) => onChange({ hasMin5RentalUnits: v === "yes" })}
            options={[
              { value: "yes", label: "5호 이상" },
              { value: "no", label: "미해당 (5호 미만)" },
            ]}
          />
          {value.hasMin5RentalUnits === null && (
            <p className="mt-1 text-micro text-rose-700 dark:text-rose-400">
              ※ 반드시 선택하세요 (미선택 시 계산 불가)
            </p>
          )}
        </div>

        {value.hasMin5RentalUnits === true && (
          <div className="mt-2 space-y-2 border-t border-sky-200 pt-2" data-field={`reduction.${value.type}.belowMin5UnitsPeriods`}>
            <p className="text-xs font-medium text-sky-800 dark:text-sky-200">5호 미만으로 임대한 기간</p>
            <p className="text-micro text-muted-foreground">
              조특령 §97⑤4호 — 5호 미만의 주택을 임대한 기간은 주택임대기간으로 보지 않는다.
              공실과 달리 유예가 없어 시작일과 종료일을 포함한 구간 전체가 차감된다. 없으면 비워 두세요.
            </p>
            {belowPeriods.map((period, idx) => (
              <div key={idx} className="flex flex-wrap items-center gap-2">
                <DateInput
                  value={period.startDate}
                  onChange={(v) => updateBelow(idx, { startDate: v })}
                />
                <span className="text-xs text-muted-foreground">~</span>
                <DateInput
                  value={period.endDate}
                  onChange={(v) => updateBelow(idx, { endDate: v })}
                />
                <button
                  type="button"
                  onClick={() => removeBelow(idx)}
                  className="text-micro text-rose-700 hover:underline dark:text-rose-400"
                >
                  삭제
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={addBelow}
              className="text-xs font-medium text-sky-700 hover:underline dark:text-sky-300"
            >
              + 구간 추가
            </button>
          </div>
        )}
      </ToneCard>

      {/* 공통 필드 */}
      <RentalCommonFields
        fieldType={value.type}
        vacancyGraceMonths={3}
        value={value}
        onChange={patchCommon}
        // 🔴 종전 `isProviso ? 4 : 3`은 `shows1985`·`showsProvisoB`를 세지 않아 위 `num()`과
        //    어긋날 수 있었다. 같은 `sectionOrder`에서 파생해 번호가 이어지게 한다.
        sectionOffset={sectionOrder.filter(Boolean).length + 1}
      />
    </div>
  );
}
