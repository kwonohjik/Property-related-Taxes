"use client";

import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { SectionHeader } from "@/components/calc/shared/SectionHeader";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { CollapsibleHintCard } from "@/components/calc/shared/CollapsibleHintCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { FarmlandSickRentalPeriods } from "./FarmlandSickRentalPeriods";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { BusinessUsePeriodsInput } from "./shared/BusinessUsePeriodsInput";
import { InheritanceWithin3YearsNotice } from "./shared/InheritanceWithin3YearsNotice";
import { NBL } from "@/lib/tax-engine/legal-codes";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";

export interface FarmlandDetailSectionProps {
  asset: AssetForm;
  onAssetChange: (patch: Partial<AssetForm>) => void;
}

export function FarmlandDetailSection({
  asset,
  onAssetChange,
}: FarmlandDetailSectionProps) {
  return (
    <div className="space-y-3">
      <SectionHeader
        title="농지 세부 정보"
        description="소득령 §168의8 농지 판정 — 자경 기간 및 의제자경 사유를 입력하세요."
        action={<LawArticleModal legalBasis="소득세법 시행령 §168의8" label="§168의8 농지" />}
      />

      {/* 자경 여부 — farmingSelf === false 이면 자경기간 전체 0 처리 */}
      <ToggleCard
        tone="sky"
        title="직접 자경 (소유자가 직접 경작)"
        description="미체크 시 자경기간을 0으로 처리합니다."
        checked={asset.nblFarmingSelf}
        onCheckedChange={(v) => onAssetChange({ nblFarmingSelf: v })}
      />

      {/* 자경 기간 입력 — 재촌 기간과 교집합으로 실질 재촌·자경 기간 계산 */}
      <FieldCard label="자경 기간">
        <BusinessUsePeriodsInput
          periods={asset.nblBusinessUsePeriods}
          onChange={(periods) => onAssetChange({ nblBusinessUsePeriods: periods })}
          label="자경 기간"
          fieldPrefix="nblBusinessUsePeriods"
        />
        <p className="text-xs text-muted-foreground mt-1">
          거주 이력(재촌)과의 교집합으로 재촌·자경 기간을 산정합니다. (「소득세법 시행령」
          §168의8②)
        </p>
      </FieldCard>

      {/*
        집행기준 104의3-168의8-5(일시 휴경농지 보상금 기간은 비사업용 아님) — 입력 칸을 만들지 않고 안내만 둔다(2026-12-14 사용자 결정).
        근거가 조문이 아니라 국세청 해석(서면인터넷방문상담5팀-857, 2006.11.17.)이고, 해석례(「§168의8②에 해당하지 아니하는 농지」)와
        집행기준(「재촌·자경하는 농지」) 문언이 맞지 않아 어느 쪽이 대상인지 확인 필요. 법령 인용 키워드로 쓰는 조문 상수는 없다.
      */}
      <ToneCard tone="amber" title="일시 휴경농지 보상금 — 계산에 반영하지 않음">
        <p className="text-caption" data-testid="nbl-fallow-notice">
          정부로부터 일시 휴경농지로 선정되어 보상금을 받은 농지의 휴경기간은 비사업용 토지로 보지 않는다는 집행기준(104의3-168의8-5)이
          있으나, 이 계산기에는 휴경기간을 입력하는 칸이 없어 반영하지 않습니다. 근거가 조문이 아니라 국세청 해석(서면인터넷방문상담5팀-857,
          2006.11.17.)이고, 해석은 「재촌·자경 요건에 해당하지 아니하는 농지」, 집행기준은 「재촌·자경하는 농지」라고 달리 적고 있어 대상 농지의
          범위는 확인 필요입니다. 해당하면 결과를 별도로 검토하세요.
        </p>
      </ToneCard>

      {/*
        E2-09 (2026-09-03) — §168의8② 후단이 자경기간 판정에 「조세특례제한법 시행령」 §66⑭를
        준용한다(본문 실측 mst=286211). 종전에는 「제외하고 입력하세요」라는 **안내만** 있었다.
        사용자가 자경 기간 행을 손으로 쪼개야 했고, 쪼개지 않으면 자경기간이 과대 인정돼
        §168의6 기간기준을 잘못 통과했다(과소과세 방향).

        ⇒ 결격 **과세기간(연도)** 을 직접 받고 엔진이 자경 기간에서 뺀다.
           연수(count)가 아니라 연도인 이유: §168의6은 「직전 5년 중 3년」·「직전 3년 중 2년」이라
           **어느 해가 빠지는지**가 판정을 가른다(`disqualified-tax-periods.ts` 헤더).
      */}
      <FieldCard
        field="nblDisqualifiedTaxPeriods"
        label="결격 과세기간 (조특령 §66⑭)"
        hint="자경기간에서 제외할 과세기간의 연도를 쉼표로 구분해 입력합니다 (예: 2019, 2020). 해당 없으면 비워 두세요."
      >
        {/* 전역 SelectOnFocusProvider가 포커스 시 전체 선택을 처리한다 (app/layout.tsx) */}
        <input
          type="text"
          inputMode="numeric"
          aria-label="결격 과세기간 연도"
          value={asset.nblDisqualifiedTaxPeriods}
          onChange={(e) => onAssetChange({ nblDisqualifiedTaxPeriods: e.target.value })}
          data-testid="nbl-disqualified-tax-periods"
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <p className="text-xs text-amber-700 dark:text-amber-400 mt-1">
          다음 과세기간은 <b>자경한 기간에서 제외</b>됩니다 (「소득세법 시행령」 §168의8② 후단 →
          「조세특례제한법 시행령」 §66⑭).
          <br />
          <b>1호</b> 사업소득금액과 총급여액의 합계가 3,700만원 이상인 과세기간
          <br />
          <b>2호</b> 사업소득 총수입금액이 「소득세법 시행령」 §208⑤2호 각 목의 금액 이상인 과세기간
          <br />
          두 호 모두 농업·임업 소득, 부동산임대업 소득, 농가부업소득은 사업소득에서 제외합니다.
          과세기간은 1월 1일부터 12월 31일까지입니다 (「소득세법」 §5①).
        </p>
        <p className="text-xs text-muted-foreground mt-1">
          조특법 §69 자경농지 감면(4단계)의 「결격 과세기간」 칸과 <b>같은 사실</b>을 묻지만 단위가
          다릅니다 — 그쪽은 <b>연수</b>, 여기는 <b>연도</b>입니다. 둘 다 해당하면 양쪽에 입력하세요.
        </p>
      </FieldCard>

      {/* 의제자경 사유 */}
      <SectionHeader
        title="의제자경 사유 (소득령 §168의8③)"
        description="해당 시 자경 기간 입력 없이도 사업용으로 간주합니다."
      />

      <InheritanceWithin3YearsNotice asset={asset} landLabel="농지" legalBasis={NBL.FARMLAND_INHERIT_3Y} />

      <ToggleCard
        tone="sky"
        title="주말농장 (의제자경, 1,000㎡ 미만)"
        description="주말·체험영농 농지는 세대원 전부가 소유한 총 면적이 1,000㎡ 미만이어야 합니다. 요건과 이 계산기의 처리는 아래 설명을 보세요."
        checked={asset.nblFarmlandIsWeekendFarm}
        onCheckedChange={(v) => onAssetChange({ nblFarmlandIsWeekendFarm: v })}
      />
      {/* 150자 넘는 설명은 접힘 카드로 둔다(hint-length-policy) — 인쇄 시에는 본문이 자동 노출된다. */}
      <CollapsibleHintCard tone="sky" summary="주말·체험영농 의제 — 세대원 합산 면적과 종전규정 예외">
        <ul className="list-disc space-y-1 pl-4">
          <li>
            주말·체험영농 농지(「농지법」 §6②3호)는 세대원 전부가 소유한 총 면적이 1,000㎡ 미만이어야 합니다(§7③). 이
            계산기는 이 농지의 면적만 비교하므로 다른 세대원이 소유한 농지가 있으면 직접 합산해 확인하세요.
          </li>
          <li>양도일이 2022.1.1. 이후이면 이 항목을 켜도 적용하지 않습니다.</li>
          <li>
            다만 2021.5.4. 전에 사업인정고시된 사업의 협의매수·수용이면 종전 규정을 적용하는데(「소득세법 시행령」 부칙
            제31659호 제3조②), 이 예외는 반영하지 않으므로 확인 필요입니다.
          </li>
        </ul>
      </CollapsibleHintCard>

      {/*
        🔴 종전 제목은 「농지전용 허가·신고 (3년 이내)」였고 허가일 DateInput을 달고 있었다
           (E2-05 · U1-04, 2026-09-02 코드리뷰). 둘 다 근거가 없었다:

           · **「3년 이내」는 §168의8③4호에 없는 요건**이다(본문 실측 mst=286211). 같은 항에서
             3년이 붙은 것은 2호(상속개시일부터 3년)·3호(이농일부터 3년)뿐이다. 라벨을 믿고
             「12년 전 허가라 해당 없음」으로 토글을 끄면 법상 인정되는 사용의제를 스스로 포기한다.
           · **허가일은 엔진에 도달하지 않았다.** store→Zod→페이로드까지는 실렸으나
             `buildFarmlandDeeming`이 매핑하지 않아 `FarmlandDeemingInput`에 대응 필드가 없었다
             (dead input). 조문에 기간 요건이 없으므로 배선할 곳도 없다 ⇒ 입력 자체를 제거한다.

           법문이 요구하는 실질 요건은 「**당해 전용목적으로 사용되는 토지**」이므로 그것을 제목에
           드러낸다. 별도 확인 체크박스 신설은 14지점 동기화가 필요해 별건으로 둔다.
      */}
      <ToggleCard
        tone="sky"
        title="농지전용 허가·신고·협의 완료 — 당해 전용목적으로 사용"
        description="「농지법」 §6②7호 전용허가·전용신고 또는 같은 항 8호 전용협의를 마친 농지로서 당해 전용목적으로 사용되는 토지 (「소득세법 시행령」 §168의8③4호 — 기간 제한 없음)"
        checked={asset.nblFarmlandIsConversionApproved}
        onCheckedChange={(v) => onAssetChange({ nblFarmlandIsConversionApproved: v })}
      />

      <ToggleCard
        tone="sky"
        title="농지개발사업지구 (1,500㎡ 미만)"
        description="한국농어촌공사 개발사업지구 내 1,500㎡ 미만 농지 (소득세법 시행령 §168의8③, 농지법 §6②9호)"
        checked={asset.nblFarmlandIsFarmDevZone}
        onCheckedChange={(v) => onAssetChange({ nblFarmlandIsFarmDevZone: v })}
      />

      <ToggleCard
        tone="sky"
        title="한계농지 정비사업"
        checked={asset.nblFarmlandIsMarginalFarm}
        onCheckedChange={(v) => onAssetChange({ nblFarmlandIsMarginalFarm: v })}
      />

      <ToggleCard
        tone="sky"
        title="간척지"
        checked={asset.nblFarmlandIsReclaimedLand}
        onCheckedChange={(v) => onAssetChange({ nblFarmlandIsReclaimedLand: v })}
      />

      <ToggleCard
        tone="sky"
        title="공익사업용"
        checked={asset.nblFarmlandIsPublicProjectUse}
        onCheckedChange={(v) => onAssetChange({ nblFarmlandIsPublicProjectUse: v })}
      />

      <ToggleCard
        tone="sky"
        title="부득이한 사유로 자경할 수 없어 임대 (의제자경)"
        description="질병·고령·징집·취학·공직취임 등 부득이한 사유로 자경할 수 없어 임대한 농지입니다. 요건과 이 계산기의 처리는 아래 설명을 보세요."
        checked={asset.nblFarmlandIsSickElderlyRental}
        onCheckedChange={(v) => onAssetChange({ nblFarmlandIsSickElderlyRental: v })}
      >
        {/* 켰을 때만 마운트 — ⑧·⑫·④와 같은 술어(농지 ∧ 토글). 「해당기간」만 의제하므로 자경하지 못한 기간(시작일=사유 발생일)을 받는다. */}
        <FarmlandSickRentalPeriods asset={asset} onAssetChange={onAssetChange} />
      </ToggleCard>
      {/* 150자 넘는 설명은 접힘 카드로 둔다(hint-length-policy) — 인쇄 시에는 본문이 자동 노출된다. */}
      <CollapsibleHintCard tone="sky" summary="부득이한 사유 임대 의제 — 요건·제출 서류와 이 계산기의 처리">
        <ul className="list-disc space-y-1 pl-4">
          <li>
            사유: 소유자(함께 영농에 종사한 동거 생계가족 포함)가 질병(1년 이상 치료·요양)·고령(65세 이상)·징집·취학·선거에 의한 공직취임 그 밖의 부득이한 사유로 자경할 수 없는 경우입니다(「소득세법 시행령」 §168의8③7호).
          </li>
          <li>
            요건 ① 사유 발생일부터 소급해 5년 이상 계속 재촌하면서 자경하고 사유 발생 이후에도 재촌할 것, ② 「농지법」 §23에 따라 임대하거나 사용대할 것. ①의 5년 재촌·자경은 소유자 본인이 해야 하고, 동거 가족의 재촌은 사유 발생 이후에만 소유자의 재촌으로 봅니다(국세청 부동산거래관리과-218, 대구고법 2016누4998).
          </li>
          <li>
            이 계산기는 두 요건을 확인하지 않고 켠 대로 적용하니 직접 확인하세요. 양도소득세 과세표준 신고기한 내에 신청서와 사유 증빙서류를 제출해야 하며(같은 조 ⑦, 「소득세법 시행규칙」 §83의3④), 제출 여부도 확인하지 않습니다.
          </li>
          <li>
            켜면 위에 입력한 기간만 사업용으로 보고 기간기준을 다시 잽니다(집행기준 「해당기간」). 기간의 시작일은 사유 발생일이고, 입력하지 않은 기간(임대가 끝난 뒤 방치한 기간 등)은 의제하지 않습니다. 사유 발생일 전 5년의 재촌·자경은 확인하지 않습니다.
          </li>
          <li>
            「그 밖의 부득이한 사유」는 시행규칙 §83의3③이 「농지법 시행령」 §24①2호(교도소·구치소 또는 보호감호시설에 수용 중인 경우)에 해당하는 경우로 정합니다.
            같은 항의 부상으로 3월 이상 치료가 필요한 경우·3월 이상 국외여행·농업법인 청산 중·임신 중 등은 이 인용에 들어 있지 않으며, 시행규칙이 2호만 인용한 취지는 확인 필요입니다.
          </li>
        </ul>
      </CollapsibleHintCard>
    </div>
  );
}
