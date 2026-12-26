"use client";

import { isFormFamilySale } from "@/lib/calc/acquisition-family-sale-fields";
import { useState } from "react";
import { DateInput } from "@/components/ui/date-input";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { TaxHelp } from "@/components/calc/inputs/TaxHelp";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { isPre2026TempTwoHouseContractDate } from "@/lib/calc/acquisition-sale-contract-transition";
import { burdenedGiftDebtProofApplies } from "@/lib/tax-engine/acquisition-burdened-family";
import { resolveFormHouseCount } from "@/lib/calc/acquisition-tax-api";
import { isHousingSaleContractAcquisition } from "@/lib/calc/acquisition-sale-contract-transition";
import { effectiveSaleContractDate } from "@/lib/calc/acquisition-sale-contract-transition";
import {
  infoBannerCls,
  warnBannerCls,
  isMetroRegionAsked,
  type FormState,
} from "./shared";

interface Step3Props {
  form: FormState;
  set: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
  isHousing: boolean;
  isIndividual: boolean;
  isCorporation: boolean;
  isGiftLike: boolean;
}

/**
 * Step 3: 지역·중과 분기
 * - 조정대상지역·수도권 여부
 * - 시가표준액 1억/2억 이하 중과 배제
 * - 일시적 2주택
 * - §13의2④ 지정 전 계약 보호
 * - 무상취득 단서
 * tone: rose (조정지역·중과 관련)
 */
export function Step3({
  form,
  set,
  isHousing,
  isIndividual,
  isGiftLike,
}: Step3Props) {
  // U4 — 보유 주택 목록을 입력했으면 엔진 자동 산정 값으로 카드를 연다(선택값만 보면 일시적 2주택·지정 전 계약 카드가 숨는다)
  const houseCount = resolveFormHouseCount(form);
  const isMultiHouse = houseCount >= 2;
  // 순수 무상취득(증여·기부) — §13의2① 다주택 중과·§28의2 1억 배제 대상이 아니다(부담부증여 유상분은 대상)
  const isPureGift = isGiftLike && form.acquisitionCause !== "burdened_gift";
  // 배우자·직계존비속 매매(§7⑪) — 증여로 보는 부분은 무상취득 중과(§13의2②)를 판정한다
  const isFamilySale = isFormFamilySale(form);
  // 전체 주택 시가표준액 카드 펼침 — 화면 전용 상태(값이 있으면 자동으로 펼친다)
  const [wholeStdOpen, setWholeStdOpen] = useState(false);

  // [Phase 6] 조정대상지역 자동 조회
  const [autoCheckLoading, setAutoCheckLoading] = useState(false);
  const [autoCheckMsg, setAutoCheckMsg] = useState<string | null>(null);
  const acquisitionDate = form.balancePaymentDate || form.contractDate || "";
  const canAutoCheck = !!form.jibun && !!acquisitionDate;

  const handleAutoCheck = async () => {
    if (!canAutoCheck) return;
    setAutoCheckLoading(true);
    setAutoCheckMsg(null);
    try {
      const res = await fetch("/api/address/regulated-area", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          address: form.jibun,
          transferDate: acquisitionDate,
          acquisitionDate,
        }),
      });
      if (!res.ok) throw new Error("조회 실패");
      const data = await res.json() as {
        isRegulatedAtTransfer: boolean;
        transferBasis: string;
        confidence: "high" | "medium" | "low";
      };
      set("isRegulatedArea", data.isRegulatedAtTransfer);
      const confidence = data.confidence === "high" ? "높음" : data.confidence === "medium" ? "중간" : "낮음";
      setAutoCheckMsg(
        `자동 조회 완료 — ${data.isRegulatedAtTransfer ? "조정대상지역" : "비조정대상지역"} (신뢰도 ${confidence}). 직접 수정 가능합니다.`
      );
    } catch {
      setAutoCheckMsg("자동 조회에 실패했습니다. 직접 선택해 주세요.");
    } finally {
      setAutoCheckLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      {isHousing && (
        <>
          {/* 조정대상지역 */}
          {/* [Phase 6] 자동 조회 버튼 — 소재지 지번 + 취득일 있을 때 활성 */}
          {canAutoCheck && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="text-xs rounded border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 px-2 py-1 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50 disabled:opacity-50"
                onClick={handleAutoCheck}
                disabled={autoCheckLoading}
              >
                {autoCheckLoading ? "조회 중..." : "조정대상지역 자동 조회"}
              </button>
              {autoCheckMsg && (
                <span className="text-xs text-muted-foreground">{autoCheckMsg}</span>
              )}
            </div>
          )}
          <ToggleCard
            tone="rose"
            title="조정대상지역 내 주택"
            description="국토교통부 고시 조정대상지역 소재 — 다주택 중과 여부 결정에 중요"
            checked={form.isRegulatedArea}
            onCheckedChange={(v) => { set("isRegulatedArea", v); setAutoCheckMsg(null); }}
            trailing={
              <TaxHelp
                title="조정대상지역 — 지정 현황 및 변동 이력"
                summary="국토교통부가 고시한 조정대상지역 소재 주택 취득 시 2주택 8%, 3주택+ 12% 중과."
                details={`## 지정 현황 확인
조정대상지역은 국토교통부 고시로 수시 지정·해제됩니다. 화면에 고정 목록을 두지 않습니다 —
위 「조정대상지역 자동 조회」 버튼이나 국토교통부 고시로 **취득일 현재** 지정 여부를 확인하세요.

비조정지역으로 해제된 지역은 중과 미적용.
취득 시점의 지정 여부로 판단 — 계약 후 해제되어도 잔금일 기준.

## 시점별 중과 변동 이력
- ~2022.5.9: 조정지역 다주택 중과 적용
- 2022.5.10~: 일시적 2주택 처분기한 조정+조정 1년 → 2년
- 2023.1.5~: 일부 지역 해제 (인천 연수·남동·서·미추홀·부평, 성남 일부 등)
- 2023.2.28~: 조정+조정 처분기한 3년 (완화)
- 2026.10.1.~: 조정+조정 처분기한 2년 (2026.8.26. 이전 계약+계약금 증빙은 3년)

## §13의2④ 지정 전 계약 보호
조정지역 지정고시일 **이전에** 매매계약 + 계약금 납부 증빙 보유 시 비조정지역 취득으로 간주.
이 경우 다주택 중과 미적용.`}
                legalBasis={["지방세법 제13조의2", "지방세법시행령 제28조의5"]}
              />
            }
          />
        </>
      )}

      {/* 수도권 여부 */}
      {isMetroRegionAsked(form) && (
        <ToggleCard
          tone="rose"
          title="수도권 소재"
          description={
            isHousing
              ? "수도권(서울·경기·인천) 소재 — 시가표준액 중과 배제 한도 1억 / 비수도권 2억 · 민간임대사업자 분양 감면(§31의3②)의 취득가액 한도 6억 / 3억 판정에도 사용"
              : "수도권(서울·경기·인천) 소재 — 민간임대사업자 분양 감면(§31의3②)의 취득가액 한도 6억 / 3억 판정에 사용"
          }
          checked={form.isMetropolitanRegion}
          onCheckedChange={(v) => set("isMetropolitanRegion", v)}
        />
      )}

      {/* 다주택 중과 안내 */}
      {isHousing && isMultiHouse && isIndividual && (
        <div className={form.isRegulatedArea ? warnBannerCls : infoBannerCls}>
          {form.isRegulatedArea ? (
            houseCount === 2
              ? "조정대상지역 내 2주택 취득 — 8% 중과세율 적용 예정 (지방세법 §13의2①2호)"
              : "조정대상지역 내 3주택 이상 취득 — 12% 중과세율 적용 예정 (§13의2①3호)"
          ) : (
            houseCount >= 4
              ? "비조정지역 4주택 이상 — 12% 중과세율 적용 예정 (§13의2①3호)"
              : houseCount >= 3
              ? "비조정지역 3주택 — 8% 중과세율 적용 예정 (§13의2①2호)"
              : "비조정지역 2주택 — 기본세율 적용 (중과 미해당)"
          )}
        </div>
      )}

      {/* 시가표준액 1억/2억 이하 배제 · 증여 3억 중과 판정 — 전체 주택 시가표준액 (U2: 증여에도 노출, 토글로 열 수 있게) */}
      {isHousing && (isMultiHouse || isGiftLike || isFamilySale) && (
        <ToggleCard
          tone="rose"
          title={isMultiHouse && !isPureGift ? "시가표준액 1억/2억 이하 중과 배제" : "지분·부속토지 증여 — 전체 주택 시가표준액"}
          description={isMultiHouse && !isPureGift
            ? "전체 주택 시가표준액이 수도권 1억 / 비수도권 2억 이하이면 다주택 중과 배제 (시행령 §28의2①1호 — 2025.1.2. 전 취득은 전국 1억)"
            : "지분·부속토지만 증여받으면 조정대상지역 3억 이상 증여 중과(§13의2②)를 전체 주택의 시가표준액으로 판정합니다 (시행령 §28의6①)"}
          checked={wholeStdOpen || (!!form.wholeHouseStandardValue && parseFloat(form.wholeHouseStandardValue.replace(/,/g, "")) > 0)}
          onCheckedChange={(v) => {
            setWholeStdOpen(v);
            if (!v) set("wholeHouseStandardValue", "");
          }}
          trailing={
            <TaxHelp
              title="시가표준액 중과 배제 기준 (시행령 §28의2①1호)"
              summary="수도권 1억 이하 / 비수도권 2억 이하인 주택은 다주택 중과 배제. 전체 주택 기준."
              details={`## 이중 기준 (2025.1.2. 이후 취득 주택부터)
- **수도권** (서울·경기·인천): 시가표준액 **1억 원 이하**
- **비수도권** (그 외 지역): 시가표준액 **2억 원 이하**
- 2025.1.2. **전**에 취득한 주택은 지역 구분 없이 **1억 원 이하** (시행령 부칙 대통령령 제35477호 제2조)

## 전체 주택 기준
지분 취득·부속토지만 소유 시 — **전체 주택의 시가표준액**으로 판단.
내 지분 기준이 아님에 주의.

## 정비구역 제외
재개발·재건축·소규모정비구역 내 주택은 시가표준액 한도 미적용.
해당 구역 내에서는 1억/2억 이하여도 중과 적용.

## 적용 효과
중과 배제 → 다주택이어도 기본세율(1~4%) 적용.
단, 사치성 재산 중과(§13⑤)는 별도 적용.`}
              legalBasis="지방세법시행령 제28조의2 제1항 제1호"
            />
          }
        >
          <CurrencyInput
            label="전체 주택 시가표준액"
            value={form.wholeHouseStandardValue}
            onChange={(v) => set("wholeHouseStandardValue", v)}
            placeholder="지분·부속토지 취득 시 전체 주택 기준"
          />
          {isMultiHouse && !isPureGift && (
            <ToggleCard
              tone="rose"
              size="sm"
              title="정비구역 소재"
              description="재개발·재건축·소규모정비 구역은 1억/2억 배제 불가"
              checked={form.isUrbanRegenerationArea}
              onCheckedChange={(v) => set("isUrbanRegenerationArea", v)}
            />
          )}
        </ToggleCard>
      )}

      {/* 일시적 2주택 */}
      {isHousing && houseCount === 2 && isIndividual && (
        <ToggleCard
          tone="rose"
          title="일시적 2주택 (중과 배제)"
          description="종전 주택 처분 예정 — 처분기한 내 처분 시 중과 미적용 (시행령 §28의5)"
          checked={form.isTemporaryTwoHouse}
          onCheckedChange={(v) => set("isTemporaryTwoHouse", v)}
          trailing={
            <TaxHelp
              title="일시적 2주택 처분기한 변천표 (시행령 §28의5①)"
              summary="신규 주택 취득일 시점에 따라 처분기한이 다릅니다. 2026.10.1. 이후 취득은 조정+조정 2년, 그 외 3년."
              details={`## 신규 주택 취득일 시점별 처분기한

## 2026.10.1. 이후 취득 (현행)
- 종전+신규 **모두 조정지역**: 2년
- 그 외 조합: 3년
- 2026.8.26. 이전에 매매계약(분양계약 포함)을 하고 계약금을 지급한 사실이 증빙되면 3년 (대통령령 제36736호 부칙 제2조②)

## 2023.2.28 ~ 2026.9.30. 취득
- **모든 경우 3년** (지역 조합 관계없이)

## 2022.5.10 ~ 2023.2.27 잔금
- 종전+신규 **모두 조정지역**: 2년
- 그 외 조합: 3년

## ~ 2022.5.9 잔금
- 종전+신규 **모두 조정지역**: 1년
- 그 외 조합: 3년

## 처분기한 내 처분 못 하면
중과세 추징됩니다 (취득세 8% - 기본세율 차액).

## 일시적 2주택 중과 배제 요건
- 신규 주택 취득일 이전에 종전 주택을 1년 이상 보유
- 처분기한 내 종전 주택 처분 예정`}
              legalBasis="지방세법시행령 제28조의5 제1항"
            />
          }
        >
          <div className="space-y-3">
            <div>
              <p className="text-xs font-medium mb-1">종전 주택 취득일</p>
              <DateInput
                value={form.previousHouseAcquisitionDate}
                onChange={(v) => set("previousHouseAcquisitionDate", v)}
              />
            </div>
            <div>
              <p className="text-xs font-medium mb-1">종전 주택 소재 지역</p>
              <RadioCardGroup
                tone="rose"
                layout="inline"
                name="previousHouseRegion"
                value={form.previousHouseRegion}
                onChange={(v) => set("previousHouseRegion", v)}
                options={[
                  { value: "regulated", label: "조정대상지역" },
                  { value: "non_regulated", label: "비조정지역" },
                ]}
              />
            </div>
            <div>
              <p className="text-xs font-medium mb-1">신규 주택 소재 지역</p>
              <RadioCardGroup
                tone="rose"
                layout="inline"
                name="newHouseRegion"
                value={form.newHouseRegion}
                onChange={(v) => set("newHouseRegion", v)}
                options={[
                  { value: "regulated", label: "조정대상지역" },
                  { value: "non_regulated", label: "비조정지역" },
                ]}
              />
            </div>
            <div className="rounded-md bg-rose-50/70 border border-rose-200 p-2 text-xs text-rose-700 dark:text-rose-300 dark:bg-rose-950/40">
              처분기한: 2026.10.1. 이후 취득은 조정+조정 2년, 그 외 3년<br />
              (2023.2.28.~2026.9.30. 취득은 모두 3년 · 그 전: 조정+조정 1~2년)
            </div>
            {form.previousHouseRegion === "regulated" && form.newHouseRegion === "regulated" && (
              isPre2026TempTwoHouseContractDate(form) ? (
                <ToggleCard
                  tone="rose"
                  size="sm"
                  title="2026.8.26. 이전 계약 — 계약금 지급 증빙 보유"
                  description="계좌이체 내역 등으로 계약금 지급 사실이 확인되면 처분기한 3년(종전 규정)을 적용합니다 (대통령령 제36736호 부칙 제2조②)"
                  checked={form.hasContractDepositProof}
                  onCheckedChange={(v) => set("hasContractDepositProof", v)}
                />
              ) : isHousingSaleContractAcquisition(form) && effectiveSaleContractDate(form) === "" ? (
                <p className="text-xs text-muted-foreground">
                  2026.8.26. 이전에 매매계약(분양계약 포함)을 했다면 앞 단계의 매매계약일을 입력하세요 — 계약금 증빙이 있으면 처분기한이 3년입니다.
                </p>
              ) : null
            )}
          </div>
        </ToggleCard>
      )}

      {/* §13의2④ 지정 전 계약 보호 */}
      {/* U5 — 매매계약(분양계약 포함)만 대상. 증여·부담부증여·교환·경매에는 보이지 않는다 */}
      {isHousing && isMultiHouse && form.isRegulatedArea && form.acquisitionCause === "purchase" && (
        <ToggleCard
          tone="rose"
          title="조정지역 지정 전 매매계약 체결"
          description="계약일이 조정대상지역 지정고시일 이전 + 계약금 지급 증빙 → 비조정지역 취득 간주 (§13의2④)"
          checked={form.contractDateBeforeRegulation}
          onCheckedChange={(v) => set("contractDateBeforeRegulation", v)}
          trailing={
            <TaxHelp
              title="§13의2④ — 지정 전 계약 보호"
              summary="조정지역 지정고시일 이전 계약 + 계약금 납부 증빙 → 비조정지역 취득으로 간주하여 중과 미적용."
              details={`## 요건 (지방세법 §13의2④)
- 매매계약일이 **조정대상지역 지정고시일 이전**
- **계약금 지급 사실을 입증**할 수 있을 것 (계좌이체 내역, 영수증 등)

## 효과
비조정지역 취득으로 간주 → 다주택 중과세율 미적용.

## 실무 증빙
- 금융기관 계좌이체 내역 (일자·금액)
- 계약금 영수증
- 공증된 계약서

## 주의사항
지정 전 계약이어도 **계약금 증빙이 없으면 적용 불가**.
등기 일자가 지정 후여도 계약일 기준 판단.`}
              legalBasis="지방세법 제13조의2 제4항"
            />
          }
        >
          <div className="space-y-3">
            <div>
              <p className="text-xs font-medium mb-1">조정대상지역 지정고시일</p>
              <DateInput
                value={form.regulationDesignationDate}
                onChange={(v) => set("regulationDesignationDate", v)}
              />
              <p className="text-xs text-muted-foreground mt-1">
                앞 단계의 매매계약일과 함께 입력하면 계약일이 고시일 이전(당일 포함)인지 확인합니다 — 늦으면 적용하지 않습니다.
              </p>
            </div>
            <ToggleCard
              tone="rose"
              size="sm"
              title="계약금 지급 증빙 보유"
              description="계약금 지급 사실을 입증할 수 있는 경우"
              checked={form.hasContractDepositProof}
              onCheckedChange={(v) => set("hasContractDepositProof", v)}
            />
          </div>
        </ToggleCard>
      )}

      {isHousing && isFamilySale && (
        <ToggleCard
          tone="rose"
          title="매도인이 1세대 1주택자"
          description="증여로 보는 부분의 무상취득 중과 배제 — 배우자·직계존비속인 매도인이 1세대 1주택자이면 제외 (시행령 §28의6②). 유상취득으로 인정되는 부분에는 영향이 없습니다"
          checked={form.giftorIs1HHHolder}
          onCheckedChange={(v) => set("giftorIs1HHHolder", v)}
        />
      )}

      {/* 무상취득 단서 (증여). 주택이 아니면 부담부증여의 증여자 관계(§7⑪)만 묻는다 */}
      {isGiftLike && (isHousing || form.acquisitionCause === "burdened_gift") && (
        <ToneCard
          tone="rose"
          sectionNum="★"
          title={isHousing ? "무상취득 중과 배제 단서" : "증여자 관계"}
          bodyClassName="space-y-3"
          titleExtra={isHousing &&
            <TaxHelp
              title="무상취득 중과 배제 단서 (시행령 §28의6②)"
              summary="조정지역 3억 이상 증여도 1세대 1주택자가 가족에게 증여 시 중과 배제 — 계부모·의붓자녀도 포함."
              details={`## 무상취득 중과 배제 단서 (시행령 §28의6②)

## 중과 기본 요건
- 조정대상지역 소재
- 전체 주택 시가표준액 3억 원 이상

## 단서 배제 1 — 1세대 1주택자의 가족 무상취득 (§28의6② 1호)
증여자가 **1세대 1주택자**일 때 동일 세대 내 아래 가족이 무상취득 시 중과 배제:
- **가목**: 배우자 (사실혼 제외)
- **나목1**: 직계존속 (부모·조부모)
- **나목2**: 직계존속의 배우자 → **계부·계모 포함**
- **다목1**: 직계비속 (자녀·손자녀)
- **다목2**: 의붓자녀 (혼인 중 배우자의 직계비속) → **의붓자녀 포함**

단서 배제 효과: 일반 증여 표준세율(3.5%) 적용 (12% 중과 미적용)

## 단서 배제 2 — 이혼 재산분할 (§15①6호)
§15 세율특례 중 이혼 재산분할은 중과 배제`}
              legalBasis={["지방세법시행령 제28조의6 제2항", "지방세법 제15조 제1항 제6호"]}
            />
          }
        >
          {isHousing && (
            <p className="text-xs text-muted-foreground">
              조정지역 시가표준액 3억 이상 증여도 아래 조건 충족 시 중과 배제 (시행령 §28의6②)
            </p>
          )}

          {/* 증여자 관계 */}
          <div>
            <p className="text-xs font-medium mb-1">수증자 관점 — 증여자의 신분</p>
            {form.acquisitionCause === "burdened_gift" && (
              <p className="text-xs text-muted-foreground mb-1">
                부담부증여: 증여자가 배우자·직계존속·직계비속이면 인수한 채무 부분도 증여로 보아 전체를 무상취득으로 계산합니다 (지방세법 §7⑫ 단서·§7⑪). 취득자의 채무 상환능력이 증명되면 채무 부분은 유상취득입니다 (§7⑪4호). 계부모·의붓자녀는 이 규정에 해당하지 않습니다.
              </p>
            )}
            <RadioCardGroup
              tone="rose"
              layout="stack"
              name="giftorRelation"
              value={form.giftorRelation}
              onChange={(v) => set("giftorRelation", v)}
              options={[
                { value: "spouse", label: "배우자 (가목)" },
                { value: "lineal_ascendant", label: "직계존속 — 부모·조부모 (나목1)" },
                { value: "lineal_ascendant_spouse", label: "직계존속의 배우자 — 계부·계모 (나목2)" },
                { value: "lineal_descendant", label: "직계비속 — 자녀·손자녀 (다목1)" },
                { value: "lineal_descendant_step", label: "의붓자녀 — 혼인 중 배우자의 직계비속 (다목2)" },
                { value: "other", label: "기타 (중과 배제 불가)" },
              // 괄호의 호·목은 주택 중과 단서(영 §28의6②)의 것 — 주택이 아니면 붙이지 않는다
              ].map((o) => (isHousing ? o : { ...o, label: o.label.replace(/ \([^)]*\)$/, "") }))}
            />
          </div>

          {/* 배우자·직계존비속 부담부증여 — 채무 상환능력 증명 (§7⑪4호) */}
          {burdenedGiftDebtProofApplies(form) && (
            <div className="space-y-1" data-testid="burdened-debt-proof">
              <ToggleCard
                tone="rose"
                size="sm"
                title="취득자의 채무 상환능력이 증명됨"
                description="취득자 본인의 소득이나 재산으로 인수한 채무 전부를 갚을 수 있음을 증명하는 경우 — 채무 부분을 유상취득으로 계산"
                checked={form.giftDebtRepaymentProven}
                onCheckedChange={(v) => set("giftDebtRepaymentProven", v)}
              />
              <ul className="text-xs text-muted-foreground list-disc pl-4 space-y-0.5">
                <li>인정되는 자력(지방세법 §7⑪4호): 취득자의 소득, 소유재산을 처분·담보한 금액, 이미 상속세·증여세를 신고했거나 과세받은 상속·수증 재산, 그에 준하는 취득자의 재산</li>
                <li>취득 시점을 기준으로 판단하며, 증여받는 부동산 자체와 그 부동산으로 앞으로 받을 임대보증금은 셈하지 않습니다 (대법원 2024두67238).</li>
                <li>인정 여부는 지방자치단체가 판단합니다. 증명할 수 있는지 모르면 켜지 마세요 — 전체를 증여로 계산합니다.</li>
              </ul>
            </div>
          )}

          {/* 증여자 1세대 1주택 여부 */}
          {isHousing && (
            <ToggleCard
              tone="rose"
              size="sm"
              title="증여자가 1세대 1주택자"
              description="무상취득 직전 시점에 증여자가 1세대 1주택자인 경우 단서 적용"
              checked={form.giftorIs1HHHolder}
              onCheckedChange={(v) => set("giftorIs1HHHolder", v)}
            />
          )}
        </ToneCard>
      )}

    </div>
  );
}
