"use client";

/**
 * 부득이한 사유(영 §168의14①·칙 §83의5①) 사유별 「해당하는 경우·해당하지 않는 경우」 안내 — 집행기준 104의3-168의14-1~22.
 *
 * 계산을 바꾸지 않는 서술 안내만 둔다. 엔진이 가산하지 않는 행(취득 전부터 제한 -3 · 착공 전 양도 -15)은 ⑧·⑫가 막는다(`graceRowIssue`).
 */
import { CollapsibleHintCard } from "@/components/calc/shared/CollapsibleHintCard";
import type { GraceReasonCode } from "@/lib/tax-engine/non-business-land/types";

const AFTER_ACQUISITION = "토지를 취득한 뒤에 생긴 사유만 해당합니다. 취득 전부터 제한된 토지는 해당하지 않습니다 (집행기준 168의14-3).";

const GUIDES: Partial<Record<GraceReasonCode, string[]>> = {
  use_prohibited: [
    AFTER_ACQUISITION,
    "취득 뒤에 법령에 따라 사용제한 기간이 연장되거나 사업계획 변경인가로 사업시행기간이 연장되면 연장된 기간도 포함됩니다. 개시일은 연장된 기간의 시작일을 입력합니다 (집행기준 168의14-4).",
    "법령에는 법률·시행령·시행규칙과, 법령에 근거한 행정청의 처분이 모두 포함됩니다 (집행기준 168의14-2).",
    "사용이 제한돼도 경작 등 토지 본래의 용도로 쓰는 것이 막히지 않았으면 해당하지 않습니다. 예: 경제자유구역 지정, 도시개발구역 지정 뒤에도 경작할 수 있는 농지 (집행기준 168의14-5·-6·-8).",
    "해당하는 예: 취득 뒤 군사시설보호구역으로 지정돼 사실상 쓸 수 없는 대지, 취득 뒤 도시계획시설(도로) 예정지로 지정된 나대지 (집행기준 168의14-7·-9).",
  ],
  protected_zone: [AFTER_ACQUISITION],
  inherited_restricted: [
    "피상속인이 토지를 취득한 뒤에 사용이 제한된 경우만 해당합니다. 피상속인이 취득하기 전부터 제한된 토지는 해당하지 않습니다 (집행기준 168의14-1·-3).",
    "기간은 상속개시일부터 계산합니다 (영 §168의14①3호).",
    "상속인이 상속받은 토지만 해당합니다. 상속인이 아닌 사람이 유증·사인증여로 받은 토지와 매매·증여로 취득한 토지는 해당하지 않습니다 — 취득 뒤에 제한됐다면 ①1호·①2호를 선택합니다.",
  ],
  building_permit_restricted: [
    AFTER_ACQUISITION,
    "구청장이 「건축법」과 행정지도에 따라 건축허가를 제한한 기간도 포함됩니다 (집행기준 168의14-10).",
    "건축허가를 받았으나 관련 법령에 따라 착공하지 못했다면 허가일부터 제한된 기간이 해당합니다 (집행기준 168의14-12).",
    "해당하지 않는 경우: 허가받은 내용과 다르게 시공해 공사중지 지시를 받은 기간, 경기 침체로 착공하지 못한 기간, 토지가 압류돼 건축허가를 받지 못한 경우 (집행기준 168의14-11·-12·-13).",
  ],
  construction_start_restricted: [AFTER_ACQUISITION],
  access_road: [
    "「사도법」에 따른 사도이거나 불특정 다수가 이용하는 도로로 쓰인 기간입니다. 임시 작업장의 진입도로는 제외됩니다 (집행기준 168의14-14).",
  ],
  construction_in_progress: [
    "착공일이 불분명하면 착공신고서 제출일을 착공일로 입력합니다. 누가 착공했는지는 관계없습니다 (집행기준 168의14-15).",
    "해당하지 않는 경우: 건축허가만 받고 착공하기 전에 양도, 가설건축물을 짓던 중 양도, 착공신고 없이 형질변경·터파기 같은 토목공사만 한 뒤 양도 (집행기준 168의14-15·-16·-17).",
  ],
  mortgage_or_liquidation: [
    "판결로 정해진 위자료를 돈 대신 토지로 받은(대물변제) 경우는 해당합니다 (집행기준 168의14-18).",
    "채권자가 강제경매를 신청하고 그 경매에서 직접 매각허가를 받아 취득한 토지는 해당하지 않습니다 (집행기준 168의14-19).",
  ],
  ownership_litigation: [
    AFTER_ACQUISITION,
    "개시일은 소장부본이 피고에게 송달된 날, 종료일은 법원 판결일입니다 (집행기준 168의14-22).",
    "소유권에 관한 소송이 아니면 해당하지 않습니다. 예: 무단점유자를 상대로 한 건물 철거·토지 인도 소송, 공동소유 임야를 지분별로 나누는 방법에 관한 소송 (집행기준 168의14-20·-21).",
  ],
  other_justifiable: [AFTER_ACQUISITION],
};

export function GraceReasonGuide({ reasonCode, index }: { reasonCode: GraceReasonCode; index: number }) {
  const items = GUIDES[reasonCode];
  if (!items) return null;
  return (
    <div data-testid={`nbl-grace-guide-${index}`}>
      <CollapsibleHintCard tone="violet" summary="이 사유에 해당하는 경우와 해당하지 않는 경우">
        <ul className="list-disc pl-4 space-y-1 leading-snug">
          {items.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </CollapsibleHintCard>
    </div>
  );
}
