/**
 * 부담부증여 × 재개발 완공 아파트 × §166③ 환산 — 「소득세법」 §97②2호 단서를 쓴 경우의 명세 줄(단건 카드 · 묶음 카드별 행 공용).
 * 환산취득가액·개산공제 대신 자본적지출·양도비 등을 필요경비로 하므로 환산 산식 줄을 그리면 산식과 금액(0원)이 맞지 않는다.
 * 값은 엔진 비교 echo(`redevSec166DisplayOf().provisoApplied` — 채무비율을 곱한 값)다. 카드가 다시 계산하지 않는다.
 */
import type { RedevSec166Display } from "@/lib/calc/redev-pre-approval-acq-mode";

const fmt = (n: number) => n.toLocaleString("ko-KR");

export function BgRedevSec166ProvisoRows({ proviso }: { proviso: NonNullable<RedevSec166Display["provisoApplied"]> }) {
  return (
    <>
      <tr data-testid="bg-redev-sec166-proviso-acquisition">
        <td className="py-1 pr-2 pl-3">
          종전 부동산 취득가액 — 환산취득가액(시행령 §166③) 대신 아래 자본적지출·양도비를 공제 (소득세법 §97②2호 단서)
        </td>
        <td className="text-right font-mono tabular-nums whitespace-nowrap">0</td>
      </tr>
      <tr data-testid="bg-redev-sec166-proviso-expense">
        <td className="py-1 pr-2 pl-3">
          자본적지출·양도비 등 × 채무비율 — 환산취득가액과 개산공제의 합 {fmt(proviso.estimatedSide)}보다 커서 이 금액을 씀 (재개발·재건축 상세 참조)
        </td>
        <td className="text-right font-mono tabular-nums whitespace-nowrap">{fmt(proviso.directSide)}</td>
      </tr>
    </>
  );
}
