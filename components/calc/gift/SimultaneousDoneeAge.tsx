/**
 * SimultaneousDoneeAge — 동시증여 추가 건의 수증자 나이 (⑤ 지점)
 *
 * 수증자는 첫 번째 건과 같은 사람이라 값은 첫 번째 건 폼 하나에만 저장한다.
 *   - 첫 번째 건의 증여자가 부·모·조부모: 1단계에 입력칸이 있다 → 판정 결과만 표시
 *   - 그 밖(형제·배우자 등): 1단계에 입력칸이 없다 → 증여자가 부·모·조부모인 첫 추가 건에 같은 입력칸을 연다
 */
import { DoneeMinorField } from "@/components/calc/gift/DoneeMinorField";
import { isAscendantGiftDonor } from "@/lib/calc/gift-round-marriage-birth";
import { resolveIsMinorDonee } from "@/lib/calc/gift-donee-minor";
import type { GiftDoneeFacts } from "@/lib/calc/gift-simultaneous-sub";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";

export function SimultaneousDoneeAge({
  index,
  donor,
  mainDonor,
  earlierDonors,
  giftDate,
  donee,
  onDoneeChange,
}: {
  index: number;
  donor: GiftDonorRelation | "" | undefined;
  mainDonor: GiftDonorRelation | "";
  earlierDonors: ReadonlyArray<GiftDonorRelation | "" | undefined>;
  giftDate: string;
  donee: GiftDoneeFacts;
  onDoneeChange: (partial: Partial<GiftDoneeFacts>) => void;
}) {
  // 수증자가 미성년인지에 따라 공제 한도·할증이 갈리는 것은 직계존속의 증여뿐이다
  if (!isAscendantGiftDonor(donor)) return null;
  const earlier = earlierDonors.findIndex(isAscendantGiftDonor);
  const mainHasField = isAscendantGiftDonor(mainDonor);
  if (!mainHasField && earlier < 0) {
    return (
      <div className="space-y-1" data-testid={`sim-card-${index}-donee-age-field`}>
        <p className="text-xs text-sky-800 dark:text-sky-200">
          수증자가 미성년자면 부·모·조부모에게서 받은 증여의 공제 한도가 낮아집니다(상증법 §53 2호 단서). 모든 건에 함께 적용합니다.
        </p>
        <DoneeMinorField
          doneeResidentNumber={donee.doneeResidentNumber ?? ""}
          giftDate={giftDate}
          isMinorDonee={donee.isMinorDonee}
          onResidentNumberChange={(doneeResidentNumber) => onDoneeChange({ doneeResidentNumber })}
          onMinorToggle={(isMinorDonee) => onDoneeChange({ isMinorDonee })}
        />
      </div>
    );
  }
  return (
    <p className="text-xs text-sky-800 dark:text-sky-200" data-testid={`sim-card-${index}-donee-age`}>
      수증자{" "}
      <span className="font-semibold">{resolveIsMinorDonee({ ...donee, giftDate }) ? "미성년자" : "성년"}</span> — 모든 건의
      수증자가 같은 사람이라 {mainHasField ? "1단계" : `동시증여 추가 건 ${earlier + 1}`}에서 바꿉니다.
    </p>
  );
}
