/**
 * 영농상속재산을 일부만 임대했거나 영농에 쓰지 않는 경우의 안내 (상증법 §18의3④).
 * 산입 방법을 정한 문언이 없어 계산은 하지 않고 알리기만 한다.
 */

import { ToneCard } from "@/components/calc/shared/ToneCard";
import { farmingDecreeText } from "@/lib/tax-engine/data/farming-decree-article";
import { RULE6_REWORDED_FROM } from "@/lib/tax-engine/deductions/farming-post-mgmt";

export function FarmingPartialUseNotice({ deathDate }: { deathDate?: string }) {
  return (
    <div data-testid="fp-partial-use-notice">
      <ToneCard tone="amber" title="확인 필요 — 일부만 임대했거나 영농에 쓰지 않는 경우">
        <ul className="list-disc space-y-1 pl-4 text-xs">
          <li>법령에는 일부 임대·미사용의 산입 방법을 정한 문언이 없습니다.</li>
          <li>
            국세청 회신(재삼46014-1766, 1999.9.30.)은 임대 등으로 직접 영농에 쓰지 않는 농지는 면적 비율만큼 상속세를
            부과한다고 했습니다. 이 면적 기준은 당시 기본통칙 18-0…3의 처분 산식과 같고, 처분 산식은 2000.10.12.부터
            평가액 비율입니다. 임대·미사용에도 평가액 비율을 쓰는지 정한 해석은 찾지 못했습니다.
          </li>
          <li>
            임대 전용 입력은 없습니다. 비율 금액을 참고로 보려면 「영농상속재산 처분」에 해당 부분과 전체의 평가액을
            넣습니다(평가액 비율로 계산). 부표 6에는 처분(위반유형 07)으로 적힙니다.
          </li>
          <li>
            상속인이 병역의무 이행, 질병의 요양, 취학상 형편 등으로 직접 영농에 종사할 수 없는 경우는 추징하지 않는
            사유입니다({farmingDecreeText("상증령 §16⑥7호", deathDate)}, 상증칙 §6) — 「영농 종사 중단」에서 「기타 유사 사유」를
            고릅니다. 상속받은 재산의 처분과, 사유가 끝난 뒤 영농에 종사하지 않는 경우에는 해당하지 않습니다.
            {deathDate && deathDate < RULE6_REWORDED_FROM
              ? null
              : " 현행 단서는 「사유가 끝난 뒤의 처분」만 제외한다고 읽을 여지가 있고, 직접 판단한 해석례는 확인하지 못했습니다."}
          </li>
        </ul>
      </ToneCard>
    </div>
  );
}
