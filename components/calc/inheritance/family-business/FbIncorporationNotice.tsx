"use client";

import { CollapsibleHintCard } from "@/components/calc/shared/CollapsibleHintCard";

/**
 * 개인사업을 법인으로 전환한 경우의 기간 합산 안내 (법인 가업에만 보인다).
 * 전환 요건은 사실판단이고 입력 칸이 없어 자동 판정은 하지 않는다 — 판정은 사용자가 넣은 날짜 그대로다.
 * 기산일은 «피상속인»이 개인사업 대표자로 시작한 날이다(사업체의 개업일이 아니다).
 */
const PERIOD_RULE =
  "동일한 업종의 법인으로 전환하고 피상속인이 법인 설립일 이후 계속 그 법인의 최대주주 등이면, 피상속인이 개인사업자로 가업을 영위한 기간도 영위기간에 넣습니다 (기획재정부 재산세제과-725, 2019.10.28.).";
const SHARE_RULE =
  "동일한 업종의 법인으로 전환하고 피상속인이 법인 설립일 이후 계속 가업을 운영하는 최대주주 등이면, 전환하면서 취득한 주식의 10년 보유는 개인가업 운영기간을 포함해 판단합니다 (국세청 서면-2017-법령해석재산-0561, 2017.6.30.).";
const PARTIAL_ASSET_RULE =
  "사업용 자산 일부를 빼고 전환해도 동일 업종을 영위하는 등 가업의 영속성이 유지되면 개인사업 기간을 영위기간에 넣습니다 (사실판단, 재산세제과-725).";
const CLOSED_PARALLEL_CASE =
  "국세청은 같은 업종의 개인사업과 법인을 함께 운영하다가 개인사업을 폐업한 사안에서는 개인사업 기간을 넣지 않는다고 답했습니다 (사전-2016-법령해석재산-0600).";
const SHARE_BASIS_LIMIT =
  "근거는 국세청 서면회신입니다. 사업용 자산 일부를 빼고 전환한 경우에도 지분 보유기간이 합산되는지는 확인하지 못했습니다(확인 필요).";

const before725Caveat = (deathDate: string | undefined) =>
  deathDate && deathDate < "2019-10-28"
    ? " 그 전 국세청 회신은 자산 일부를 제외하면 넣지 않는다고 했습니다. 이 상속에 725가 적용되는지는 확인하지 못했습니다(확인 필요)."
    : "";
const oldDecreeCaveat = (deathDate: string | undefined) =>
  deathDate && deathDate < "2017-02-07"
    ? " 이 회신은 2017.2.7. 시행 시행령을 전제로 합니다. 그 전 상속에 적용되는지는 확인하지 못했습니다(확인 필요)."
    : "";

export function FbIncorporationPeriodNotice({ deathDate }: { deathDate?: string }) {
  return (
    <div data-testid="fb-incorporation-period-notice">
      <CollapsibleHintCard tone="sky" summary="개인사업을 법인으로 전환했다면 — 영위기간·대표이사 재직기간 합산">
        <p>
          {PERIOD_RULE} 해당하면 「개업연월일」에 피상속인이 개인사업 대표자로 사업을 시작한 날을 넣고, 「가업 영위
          연수」도 그날부터 셉니다.
        </p>
        <p className="mt-1">
          이렇게 개인사업 기간을 넣는 경우에는 개인사업 대표자 기간도 대표이사 재직기간에 넣습니다 (국세청
          서면-2015-상속증여-0611). 「피상속인 요건」의 재직 구간에 함께 입력하세요.
        </p>
        <p className="mt-1">
          {PARTIAL_ASSET_RULE}
          {before725Caveat(deathDate)}
        </p>
        <p className="mt-1">{CLOSED_PARALLEL_CASE}</p>
        <p className="mt-1">
          「개업연월일」은 별지 제1호서식에도 인쇄됩니다. 법인전환한 경우 서식에 어느 날짜를 적는지는 확인하지 못했으니
          제출 전에 확인하세요(확인 필요).
        </p>
      </CollapsibleHintCard>
    </div>
  );
}

export function FbIncorporationShareNotice({ deathDate }: { deathDate: string }) {
  return (
    <div data-testid="fb-incorporation-share-notice">
      <CollapsibleHintCard tone="sky" summary="개인사업을 법인으로 전환했다면 — 지분 보유기간 합산">
        <p>{SHARE_RULE}</p>
        <p className="mt-1">
          전환하면서 취득한 주식만으로 기준 지분 이상이 유지됐다면 「지분 취득(보유 시작)일」에 피상속인이 개인사업
          대표자로 사업을 시작한 날을 넣으세요. 나중에 사거나 증자로 받은 주식이 있어야 기준에 이르는 경우에는 그날을 넣지
          말고, 기준 지분(특수관계인 합산) 이상이 된 날부터 셉니다.
        </p>
        <p className="mt-1">
          {SHARE_BASIS_LIMIT}
          {oldDecreeCaveat(deathDate)}
        </p>
      </CollapsibleHintCard>
    </div>
  );
}

/** 추가 가업 — 날짜 칸이 없고 영위 연수·지분 토글·재직 토글을 사용자가 정한다. 영위 연수 칸 앞에 둔다. */
export function FbIncorporationAdditionalNotice({ idx, deathDate }: { idx: number; deathDate?: string }) {
  return (
    <div data-testid={`fb-incorporation-additional-notice-${idx}`}>
      <CollapsibleHintCard tone="sky" summary="개인사업을 법인으로 전환했다면 — 영위 연수·지분·재직 합산">
        <p>
          {PERIOD_RULE} 해당하면 「영위 연수」를 피상속인이 개인사업 대표자로 사업을 시작한 날부터 셉니다. 이렇게 합산한
          개인사업은 추가 가업으로 다시 넣지 않고, 법인 가업의 재산은 그 법인의 주식입니다.
        </p>
        <p className="mt-1">
          이렇게 개인사업 기간을 넣는 경우에는 「피상속인 대표자 재직 요건」도 개인사업 대표자 기간을 포함해 판단합니다 (국세청
          서면-2015-상속증여-0611).
        </p>
        <p className="mt-1">{SHARE_RULE}</p>
        <p className="mt-1">
          전환하면서 취득한 주식만으로 기준 지분 이상이 유지됐다면 「피상속인 지분 요건」의 10년을 개인사업 대표자로 사업을 시작한
          날부터 셉니다. 나중에 사거나 증자로 받은 주식이 있어야 기준에 이르는 경우에는 기준 지분(특수관계인 합산) 이상이
          된 날부터 셉니다.
        </p>
        <p className="mt-1">
          {PARTIAL_ASSET_RULE}
          {before725Caveat(deathDate)}
        </p>
        <p className="mt-1">{CLOSED_PARALLEL_CASE}</p>
        <p className="mt-1">
          {SHARE_BASIS_LIMIT}
          {oldDecreeCaveat(deathDate)}
        </p>
      </CollapsibleHintCard>
    </div>
  );
}
