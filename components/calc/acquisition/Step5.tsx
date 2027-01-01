"use client";

import { useMemo } from "react";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { TaxHelp } from "@/components/calc/inputs/TaxHelp";
import { formAcquisitionDate } from "@/lib/calc/acquisition-form-date";
import { formNeedsGiftWholeValue } from "@/lib/calc/acquisition-gift-std-fields";
import { resolveFirstHomeRegime } from "@/lib/tax-engine/acquisition-first-home-era";
import { isFirstHomeSmallTierInForce } from "@/lib/tax-engine/acquisition-first-home-era";
import { isFirstHomeDepopTierInForce } from "@/lib/tax-engine/acquisition-first-home-era";
import { firstHomeDepopBasis } from "@/lib/tax-engine/acquisition-first-home-era";
import { ACQUISITION_FIRST_HOME } from "@/lib/tax-engine/legal-codes/acquisition-first-home";
import { acquisitionTimingToday } from "@/lib/tax-engine/acquisition-timing";
import { ACQUISITION } from "@/lib/tax-engine/legal-codes";
import { agriFieldFlags } from "@/lib/calc/acquisition-agri-fields";
import { seominFieldFlags } from "@/lib/calc/acquisition-seomin-fields";
import { calamityFlags } from "@/lib/calc/acquisition-veteran-calamity-fields";
import { veteranLoanFlags } from "@/lib/calc/acquisition-veteran-calamity-fields";
import { popDeclineFlags } from "@/lib/calc/acquisition-local-reduction-fields";
import { ruralHousingFlags } from "@/lib/calc/acquisition-local-reduction-fields";
import { unsoldAptFlags } from "@/lib/calc/acquisition-local-reduction-fields";
import { vacantHouseFlags } from "@/lib/calc/acquisition-local-reduction-fields";
import { knowledgeCenterFlags } from "@/lib/calc/acquisition-business-reduction-fields";
import { startupFlags } from "@/lib/calc/acquisition-business-reduction-fields";
import { factoryRelocFlags } from "@/lib/calc/acquisition-business-reduction-fields";
import { Step5BirthJeonse } from "./Step5BirthJeonse";
import { Step5FirstHomeOfficetel } from "./Step5FirstHomeOfficetel";
import { Step5Farm } from "./Step5Farm";
import { Step5Seomin } from "./Step5Seomin";
import { Step5Calamity } from "./Step5Calamity";
import { Step5VeteranLoan } from "./Step5VeteranLoan";
import { Step5PopDecline } from "./Step5PopDecline";
import { Step5UnsoldApt } from "./Step5UnsoldApt";
import { Step5RuralHousing } from "./Step5RuralHousing";
import { Step5VacantHouse } from "./Step5VacantHouse";
import { Step5KnowledgeCenter } from "./Step5KnowledgeCenter";
import { Step5Startup } from "./Step5Startup";
import { Step5FactoryRelocation } from "./Step5FactoryRelocation";
import { Step5RentalBusiness } from "./Step5RentalBusiness";
import { Step5Replacement } from "./Step5Replacement";
import { Step5UrbanRedevelopment } from "./Step5UrbanRedevelopment";
import { Step5NatHousing } from "./Step5NatHousing";
import {
  infoBannerCls,
  warnBannerCls,
  isRentalReductionVisible,
  isReplacementReductionVisible,
  isUrbanRedevReductionVisible,
  type FormState,
} from "./shared";

const SMALL_TIER_REASON =
  "소형주택 300만원 한도는 2025.1.1. 이후 취득분부터입니다 (법률 제20632호) — 이 취득일은 해당하지 않습니다.";
const DEPOP_TIER_REASON = `인구감소지역 주택(${ACQUISITION.FIRST_HOME_DEPOP_HOUSE})은 2026.1.1. 이후 취득분부터입니다 — 이 취득일은 해당하지 않습니다.`;
const UNDER40_TIER_REASON = `40세 미만 300만원 한도(${ACQUISITION_FIRST_HOME.UNDER40})는 2027.1.1. 이후 취득분부터입니다 — 이 취득일은 해당하지 않습니다.`;

interface Step5Props {
  form: FormState;
  set: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
  isHousing: boolean;
  isIndividual: boolean;
  isGiftLike: boolean;
}

/**
 * Step 5: 감면 확인
 * - 생애최초 주택 구매 감면 (violet)
 * - 소형주택 한도 300만원
 * - 농업 감면 묶음 — 자경농지 §6① · 농업용 시설 §6② · 귀농인 §6④ (Step5Farm)
 * - 서민주택 §33② 면제 (Step5Seomin)
 * - 천재지변 피해 §92 (Step5Calamity) · 국가유공자 대부금 §29① (Step5VeteranLoan)
 * - 인구감소지역 주택 §75의5 · 지방 미분양 아파트 §33의3 · 농어촌 주택개량 §16 · 빈집 정비 §75의6 (Step5PopDecline·UnsoldApt·RuralHousing·VacantHouse)
 * - 지식산업센터 §58의2 · 창업중소기업 §58의3 · 공장 지방 이전 §80 (Step5KnowledgeCenter·Startup·FactoryRelocation)
 * - 농특세 읍·면 지역 분기 (violet)
 * - 농특세 서민주택 판정 (Step5NatHousing)
 * - 공유지분 취득 정보
 * tone: violet (감면·자격 정보)
 */
export function Step5({
  form,
  set,
  isHousing,
  isIndividual,
}: Step5Props) {
  // 지특법 §36의3 연혁 구간 — 엔진 단일 소스(`acquisition-first-home-era.ts`)에 화면 취득일을 넣는다.
  // 날짜 칸이 비면 엔진은 오늘을 쓴다.
  const firstHomeRegime = useMemo(
    () => resolveFirstHomeRegime(formAcquisitionDate(form) ?? acquisitionTimingToday()),
    [form],
  );
  const smallTierInForce = isFirstHomeSmallTierInForce(firstHomeRegime);
  const depopTierInForce = isFirstHomeDepopTierInForce(firstHomeRegime);
  const under40TierInForce = firstHomeRegime === "small_300_under40";
  const firstHomeUnavailable = firstHomeRegime === "before_36_3" || firstHomeRegime === "sunset";
  const agri = useMemo(() => agriFieldFlags(form), [form]);
  const seomin = useMemo(() => seominFieldFlags(form), [form]);
  const calamity = useMemo(() => calamityFlags(form), [form]);
  const veteran = useMemo(() => veteranLoanFlags(form), [form]);
  const popDecline = useMemo(() => popDeclineFlags(form), [form]);
  const unsoldApt = useMemo(() => unsoldAptFlags(form), [form]);
  const ruralHousing = useMemo(() => ruralHousingFlags(form), [form]);
  const vacantHouse = useMemo(() => vacantHouseFlags(form), [form]);
  const knowledgeCenter = useMemo(() => knowledgeCenterFlags(form), [form]);
  const startup = useMemo(() => startupFlags(form), [form]);
  const factoryReloc = useMemo(() => factoryRelocFlags(form), [form]);
  return (
    <div className="space-y-4">
      {/* 생애최초 주택 감면 */}
      {isHousing && isIndividual ? (
        <ToggleCard
          tone="violet"
          title="생애최초 주택 구매 감면 신청"
          description={
            firstHomeRegime === "pre_19232"
              ? "지방세특례제한법 §36의3 — 2022.6.20. 이전 취득: 1억5천만원 이하 면제 · 초과 50% 경감"
              : firstHomeRegime === "small_300_under40"
                ? "지방세특례제한법 §36의3 — 최대 200만원 (소형·인구감소지역 주택·40세 미만 300만원) · 본인(대한민국 국민)이 거주할 목적으로 취득"
              : firstHomeRegime === "small_300_depop"
                ? "지방세특례제한법 §36의3 — 최대 200만원 (소형·인구감소지역 주택 300만원) · 본인(대한민국 국민)이 거주할 목적으로 취득"
                : "지방세특례제한법 §36의3 — 최대 200만원 (소형주택 300만원)"
          }
          checked={form.isFirstHome}
          onCheckedChange={(v) => set("isFirstHome", v)}
          trailing={
            <TaxHelp
              title="생애최초 주택 감면 (지특법 §36의3)"
              summary="취득일에 따라 요건과 감면액이 다릅니다. 추징 주의."
              details={`## 취득일별 요건 (지특법 §36의3)
- **2020.7.9. 이전**: §36의3 적용 전 (2020.7.10. 이후 최초 취득분부터 — 법률 제17474호 부칙 제4조)
- **2020.7.10.~2022.6.20.**: 무주택(2021.12.31.까지는 세대원 전원, 2022.1.1.부터 본인·배우자) + **부부 합산소득 7천만원 이하** + 취득 당시의 가액 **3억 원(수도권 4억 원) 이하** → 1억 5천만 원 이하 **면제**, 초과 **50% 경감**
- **2022.6.21.~**: 본인·배우자 무주택 + **12억 원 이하** → 최대 **200만 원** 감면 (법률 제19232호 부칙 제5조)
- **2025.1.1.~**: 소형주택(전용 60㎡ 이하·3억 원(수도권 6억 원) 이하 아파트 외 공동주택·도시형 생활주택·다가구 호수) 최대 **300만 원**
- **2026.1.1.~**: 인구감소지역 주택도 300만 원 · 본인(대한민국 국민)이 거주할 목적 · 2028.12.31.까지
- **2027.1.1.~**: **40세 미만**인 사람이 취득하는 주택도 300만 원(면적·지역 요건 없음) — 취득일 현재 나이로 판정
- 미성년자(2021년까지 20세 미만) 취득은 제외

## 주택이 있어도 「소유한 사실이 없는 경우」로 보는 경우 (§36의3③)
- 상속으로 받은 주택 공유지분(부속토지 지분 포함)을 모두 처분한 경우 (2027.1.1. 이후 취득분은 취득 전 또는 취득일부터 6개월 이내 처분)
- 도시지역 밖 또는 면 지역(수도권 제외)의 20년 이상 된 단독주택·85㎡ 이하 단독주택·상속 주택을 가진 사람이 그 지역에 살다가 다른 지역으로 이주한 경우 — 감면 주택 취득 전 또는 취득일부터 3개월(2027.1.1. 이후 취득분은 6개월) 이내에 처분한 경우만
- 전용면적 20㎡ 이하 주택을 소유하고 있거나 처분한 경우 (둘 이상이면 제외)
- 시가표준액 100만원 이하 주택을 소유하고 있거나 처분한 경우
- 전세사기피해주택(§36의4①)을 소유하고 있거나 처분한 경우
- 임차인으로 1년 이상 상시 거주한 소형주택(①1호, 2억 원·수도권 3억 원 이하)을 2024.1.1.~2025.12.31.에 취득해 이 감면을 받은 경우 (추징된 경우 제외)
- (2027.1.1. 이후 취득분) 2027.1.1. 전에 취득한 주거용 오피스텔(준주택)을 소유하고 있거나 처분한 경우
- (2027.1.1. 이후 취득분) 전용 40㎡ 이하·시가표준액 2억 원(수도권 4억 원) 이하인 아파트 외 주택·오피스텔(오피스텔은 2027.1.1. 이후 취득분만)을 감면 주택 취득 전 또는 취득일부터 6개월 이내에 처분한 경우 (둘 이상 처분하면 제외)

## 추징 사유 (§36의3④)
- **2026.1.1. 이후 취득**: 취득일부터 **3년 이내** 매각·증여(배우자 지분 제외)·다른 용도(임대 포함) 사용 — 임대인 지위를 승계했고 그 임차인이 계속 거주하며 남은 임대차기간이 1년 이내이면 그 만료일부터 3년
- **그 전 취득**: 3개월 내 상시 거주 미개시·3개월 내 추가 주택 취득(2021년까지는 1가구 1주택 미충족)·상시 거주 3년 미만 상태의 매각·증여·다른 용도 사용`}
              legalBasis={ACQUISITION.FIRST_HOME_REDUCTION}
            />
          }
        >
          {firstHomeUnavailable && (
            <div className={warnBannerCls}>
              {firstHomeRegime === "before_36_3"
                ? "이 취득일(2020.7.9. 이전)에는 §36의3 감면이 적용되지 않습니다. 구 §36의2(2013년 생애최초 주택 면제·생애최초 주택 구입 신혼부부 경감)는 이 계산기가 계산하지 않습니다."
                : "현행 §36의3①은 2028.12.31.까지 취득분을 감면합니다. 그 뒤 취득은 감면 기한 연장 여부를 확인하세요."}
            </div>
          )}

          {firstHomeRegime === "pre_19232" && (
            <ToggleCard
              tone="violet"
              size="sm"
              title="부부 합산소득 7천만원 이하"
              description="2022.6.20. 이전 취득 — 취득자와 배우자의 급여·상여 등 일체의 소득 합계 (종전 §36의3①·②). 선택하지 않으면 감면하지 않습니다. 수도권 4억/수도권 외 3억 한도는 3단계 「수도권 소재」로 판정합니다."
              checked={form.firstHomeIncomeWithin70M}
              onCheckedChange={(v) => set("firstHomeIncomeWithin70M", v)}
            />
          )}

          <ToggleCard
            tone="violet"
            size="sm"
            title="소형주택 (감면 한도 300만원)"
            description="전용 60㎡ 이하·3억 원(수도권 6억 원) 이하 아파트 외 공동주택·도시형 생활주택·다가구 호수 (§36의3①1호 가~다목) — 「물건 상세」 전용면적·취득가액·「중과 분기」 수도권 소재와 대조합니다"
            checked={form.isSmallHouseFirstHome}
            onCheckedChange={(v) => set("isSmallHouseFirstHome", v)}
            // 300만원 구간 밖이면 켤 수 없다 — 다른 취득일에서 켜 둔 값은 끌 수 있게 열어 둔다(엔진은 200만원으로 계산·고지)
            disabled={!smallTierInForce && !form.isSmallHouseFirstHome}
            disabledReason={SMALL_TIER_REASON}
          />
          {!smallTierInForce && form.isSmallHouseFirstHome && (
            <div className={warnBannerCls}>{SMALL_TIER_REASON} 끄면 이 안내가 사라집니다.</div>
          )}

          <ToggleCard
            tone="violet"
            size="sm"
            title="인구감소지역 주택 (감면 한도 300만원)"
            description={`인구감소지역에 있는 주택 — 면적·가액 요건 없음 · 2026.1.1. 이후 취득 (${firstHomeDepopBasis(firstHomeRegime)})`}
            checked={form.isDepopulationAreaFirstHome}
            onCheckedChange={(v) => set("isDepopulationAreaFirstHome", v)}
            // 소형주택 토글과 같은 패턴 — 구간 밖에서 켜 둔 값은 끌 수 있게 열어 둔다(엔진은 200만원으로 계산·고지)
            disabled={!depopTierInForce && !form.isDepopulationAreaFirstHome}
            disabledReason={DEPOP_TIER_REASON}
          />
          {!depopTierInForce && form.isDepopulationAreaFirstHome && (
            <div className={warnBannerCls}>{DEPOP_TIER_REASON} 끄면 이 안내가 사라집니다.</div>
          )}

          {/* 구간 밖이면 숨긴다 — 다른 취득일에서 켜 둔 값은 끌 수 있게 남긴다(엔진은 200만원으로 계산·고지) */}
          {(under40TierInForce || form.isUnder40FirstHome) && (
            <ToggleCard
              tone="violet"
              size="sm"
              title="40세 미만 (감면 한도 300만원)"
              description={`취득일 현재 40세 미만 — 면적·지역 요건 없음 · 2027.1.1. 이후 취득 (${ACQUISITION_FIRST_HOME.UNDER40})`}
              checked={form.isUnder40FirstHome}
              onCheckedChange={(v) => set("isUnder40FirstHome", v)}
            />
          )}
          {!under40TierInForce && form.isUnder40FirstHome && (
            <div className={warnBannerCls}>{UNDER40_TIER_REASON} 끄면 이 안내가 사라집니다.</div>
          )}

          <div className={warnBannerCls}>
            <strong>추징 주의사항</strong><br />
            {depopTierInForce
              ? "취득일부터 3년 이내 매각·증여하거나 다른 용도(임대 포함)로 사용하면 감면세액이 추징됩니다 (§36의3④)."
              : "취득일부터 3개월 내 상시 거주 시작 + 상시 거주 3년 미만 상태의 매각·증여·다른 용도 사용 금지. 위반 시 감면세액이 추징됩니다 (§36의3④)."}
          </div>
        </ToggleCard>
      ) : isHousing && !isIndividual ? (
        <div className={infoBannerCls}>
          법인·국가·비영리법인 취득은 생애최초·출산·양육·전세사기피해자 주택 감면 대상이 아닙니다.
        </div>
      ) : null}

      {/* 생애최초 오피스텔(§36의3 · 2027.1.1.~) — 건물·개인 */}
      {form.propertyType === "building" && isIndividual && <Step5FirstHomeOfficetel form={form} set={set} />}

      {/* 출산·양육(§36의5) · 전세사기피해자(§36의4) — 정액 공제형 */}
      {isHousing && isIndividual && <Step5BirthJeonse form={form} set={set} />}

      {/* 민간임대사업자(§31·§31의3) — 공동주택·오피스텔·임대형기숙사 신축/분양, 건축할 토지 */}
      {isRentalReductionVisible(form) && <Step5RentalBusiness form={form} set={set} />}

      {/* 토지수용 등 대체취득(§73) — 주택·토지·농지·건물 + 매매·신축·공매경매·교환 */}
      {isReplacementReductionVisible(form) && <Step5Replacement form={form} set={set} />}

      {/* 주거환경개선·재개발(§74④⑤) — 주택·토지·농지·건물 + 신축·매매 */}
      {isUrbanRedevReductionVisible(form) && <Step5UrbanRedevelopment form={form} set={set} />}

      {/* 천재지변 등 피해(§92①⑤) — 건축·매매 계열 주택·건물 / 상속 주택·건물·토지·농지 */}
      {calamity.visible && <Step5Calamity form={form} set={set} />}

      {/* 농업 감면 묶음 — 자경농지(§6①) · 농업용 시설(§6②) · 귀농인(§6④) + 공통 자격·소재지·면적 블록 */}
      {(agri.selfCultCard || agri.facilityCard || agri.returnCard) && <Step5Farm form={form} set={set} />}

      {/* 서민주택(§33②) 면제 — 개인·주택. 부담부증여는 고지만 */}
      {(seomin.visible || seomin.burdenedGiftNotice) && <Step5Seomin form={form} set={set} />}

      {/* 국가유공자 등 대부금(§29①) — 개인·구입·신축 계열 */}
      {veteran.visible && <Step5VeteranLoan form={form} set={set} />}

      {/* 인구감소지역 주택(§75의5④) — 개인·주택·유상 또는 신축 */}
      {popDecline.visible && <Step5PopDecline form={form} set={set} />}

      {/* 지방 준공 후 미분양 아파트(§33의3④) — 개인·주택·매매 */}
      {unsoldApt.visible && <Step5UnsoldApt form={form} set={set} />}

      {/* 농어촌 주택개량(§16) — 개인·주택·신축·증축·개축 */}
      {ruralHousing.visible && <Step5RuralHousing form={form} set={set} />}

      {/* 빈집 정비(§75의6) — 개인·법인, 주택·건물, 신축 */}
      {vacantHouse.visible && <Step5VacantHouse form={form} set={set} />}

      {/* 지식산업센터(§58의2) — 개인·법인, 건축물 신축·증축·매매 / 토지 매매 */}
      {knowledgeCenter.visible && <Step5KnowledgeCenter form={form} set={set} />}

      {/* 창업중소기업(§58의3) — 개인·법인, 건축물·토지, 유상·원시 취득 */}
      {startup.visible && <Step5Startup form={form} set={set} />}

      {/* 공장 지방 이전(§80) — 개인·법인, 건축물·토지, 유상·원시 취득 */}
      {factoryReloc.visible && <Step5FactoryRelocation form={form} set={set} />}

      {/* 농특세 읍·면 지역 분기 */}
      {isHousing && (
        <ToggleCard
          tone="violet"
          title="수도권 외 도시지역 외 읍·면 지역 소재"
          description="농특세 비과세 한도 100㎡ 적용 (기본 85㎡에서 확대) — 농어촌특별세법 시행령 §4⑤ · 「주택법」 §2 6호 국민주택 규모 · 부수토지는 주택바닥면적 × 용도지역 배율 이내만 — 아래 서민주택 판정 카드"
          checked={form.isRuralRegion}
          onCheckedChange={(v) => set("isRuralRegion", v)}
        />
      )}

      {/* 농특세 서민주택 판정 — 유형·부수토지 배율·다가구 가구당 면적·서민주택이 아닌 부분 (읍·면 한도가 정해진 뒤) */}
      {isHousing && <Step5NatHousing form={form} set={set} />}

      {/* 공유지분 취득 정보 */}
      {isHousing && (
        <ToggleCard
          tone="violet"
          title="지분 취득 (공유지분)"
          description="지분만 취득할 때 — 주택 매매·부담부증여 채무분 세율과 생애최초·출산·양육·민간임대 감면의 가액 요건은 전체 주택 가액(지분 가액을 지분율로 나눈 값)으로 판정 (§11①8호 후단 · 조심 2025지2487) · 1세대 판정에 영향 (§28의4④)"
          checked={parseFloat(form.acquisitionOwnershipShare) < 1}
          onCheckedChange={(v) => set("acquisitionOwnershipShare", v ? "0.5" : "1")}
        >
          <div>
            <label className="text-xs font-medium block mb-1">취득 지분율 (0~1)</label>
            <DecimalInput
              value={form.acquisitionOwnershipShare}
              onChange={(v) => set("acquisitionOwnershipShare", v)}
              placeholder="취득 지분율 (단독이면 1)"
              unit=""
            />
          </div>
          {formNeedsGiftWholeValue(form) && (
            <CurrencyInput
              label="전체 주택 시가표준액"
              hint="조정대상지역 지분 증여의 중과 판정에 필요합니다 — 지분분이 아닌 주택 전체 금액"
              value={form.wholeHouseStandardValue}
              onChange={(v) => set("wholeHouseStandardValue", v)}
              data-testid="gift-share-whole-standard"
            />
          )}
          <ToggleCard
            tone="violet"
            size="sm"
            title="공동소유자 모두 동일 1세대"
            description="1세대 내 공유 → 1주택으로 산정 (§28의4④)"
            checked={form.coOwnersAllInHousehold}
            onCheckedChange={(v) => set("coOwnersAllInHousehold", v)}
          />
        </ToggleCard>
      )}

      <p className="text-xs text-muted-foreground pt-2">
        모든 입력이 완료되면 아래 <strong>취득세 계산</strong> 버튼을 눌러주세요.
      </p>
    </div>
  );
}
