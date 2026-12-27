/**
 * 양도 주택이 공동상속주택 소수지분일 때의 입력 — ⑤ 칸 노출 · ④ 전송 · ⑧ 필수가 **같은 사실 범위**를 쓰는 단일 소스
 * (MHS2612-COINH · 계획서 `coinh-minority-selling.plan.md` D-9).
 *
 * 영 §167의3②2호 「공동상속주택 : 상속지분이 가장 큰 상속인의 소유로 하여 주택수를 계산」 — 소수지분 상속인이 그 지분을 양도하면 법 §104⑦
 * 세율을 적용하지 않는다(기획재정부 재산세제과-1188). 엔진은 양도 행의 `isCoInherited`·`isLargestCoInheritedShareholder`를 읽는다
 * (`multi-house-surcharge-co-inherited-self.ts`). 종전에는 ④가 양도 행에 이 사실을 싣지 않아 화면 경로로는 닿지 않았다.
 *
 * 🔑 3지선다(O-1 (a) · 사용자 결정 2026-12-08) — 소수지분 상속인 / 소유자로 보는 상속인 / 모름. 미답이면 ⑧이 막는다.
 *    「모름」은 지위를 싣지 않고 `coInheritedShareStatusUnconfirmed`만 실어 엔진이 그 주택을 산입·중과하고 확인 필요를 낸다
 *    (「모름 = 혜택 불성립 + 확인 필요」). 값이 없으면 엔진의 기존 계약(미제공 = 소수지분)이 아니라 **싣지 않는다** — 토글이 꺼진 것과 같다.
 * 🔑 ④는 사실 범위(`sellingCoInheritedFactScope`)만 본다. 주택 수는 엔진이 걸러 (유효 ≤ 1이면 Step 3에서 끝난다) ⑤·⑧만 주택+권리 수 ≥ 2를 더한다
 *    — 형제 `selling-house-12ho-9ho.ts`의 ④ 규약과 같다.
 */
import { effectiveBuildingCauseMix } from "./transfer-land-part-cause";
import { householdFactsFormView } from "./household-facts-view";
import { housingPlusRightsOfForm } from "./house-count-inputs-scope";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";

type SellingExclusion = NonNullable<TransferFormData["sellingHouseExclusion"]>;
export type CoInheritedShareAnswer = NonNullable<SellingExclusion["coInheritedShareAnswer"]>;

/**
 * §155⑲ — 협의분할 등기 전 법정상속분 의제 + 등기 후 추가 신고·납부. 보유 주택 행 편집기와 양도 주택 칸이 같은 문장을 쓴다.
 */
export const CO_INHERITED_155_19_NOTICE =
  "공동상속 여부와 최대지분 판정은, 양도일까지 협의분할(「민법」 제1013조)하여 등기하지 않았으면 법정상속분(「민법」 제1009조·제1010조)에 따라 상속주택을 소유하는 것으로 봅니다(소득세법 시행령 §155⑲). 미등기 상속주택은 법정상속분 기준으로 입력하세요. 양도 후 국세 부과 제척기간 내에 협의분할 등기를 하여 소득세법 시행령 §155②·③을 적용받지 못하게 되면, 등기일이 속하는 달의 말일부터 2개월 이내에 추가 납부세액을 신고·납부해야 합니다(같은 항 단서).";

/** 지위 판정 기준 시점(상속개시일) + 양도하는 지분이 상속받은 지분이라는 전제(D-10) — 상속개시일 뒤 매입한 지분은 지위 판정에 넣지 않고 그 지분 양도는 중과 대상이다(사전-2020-법규재산-0566 회신 원문 「공동상속주택의 소유자 판정은 상속개시일을 기준으로」). 엔진도 같은 취지의 확인 필요를 싣는다. */
export const CO_INHERITED_PURCHASED_SHARE_NOTICE =
  "소수지분 상속인인지는 상속개시일 현재 상속지분으로 판정합니다 — 상속 뒤 다른 상속인의 지분을 매입해 지금 지분이 가장 커졌어도 지위 판정에 넣지 않습니다. 이 칸은 양도하는 지분이 상속받은 지분이라는 전제입니다. 상속개시일 뒤에 매입한 지분을 함께 양도하면 그 지분은 중과 대상입니다(사전-2020-법규재산-0566).";

/**
 * 사실 범위 — 세대 기준 자산이 주택이고 상속 취득(수유자 아님 · 건물만 상속 + 토지 매매(D2) 아님).
 * 엔진 `isHeirInheritedHouse`가 읽는 전제(`isInherited` · `!nonHeirBequest`)와 ④ 양도 행 `isInherited`·`nonHeirBequest`가 같은 조건이다.
 * SR1225-35 — 엔진 술어는 `inheritedAsNonHouse`(토지 · 상가를 상속받아 출자한 완공 주택)도 빼지만, 이 범위는 그 사실을 보지 않는다 — ④가 같은 양도 행에 따로 싣는다.
 * 재개발 완공 APT(`redevelopment_apt`)는 이번 범위 밖이다(O-5).
 */
export function sellingCoInheritedFactScope(primary: AssetForm | undefined): boolean {
  return (
    !!primary &&
    primary.assetKind === "housing" &&
    primary.acquisitionCause === "inheritance" &&
    !effectiveBuildingCauseMix(primary) &&
    primary.nonHeirBequest !== true
  );
}

/**
 * ⑤ 칸 노출 · ⑧ 필수 범위 — 사실 범위 ∧ 주택+권리 수 ≥ 2. 1주택 판정 메뉴는 호출부(`judgment-menu-flags`)가 닫는다.
 * 노출 ≡ ⑧ 게이트라 숨은 칸이 막다른 길을 만들지 않는다(⑧이 같은 술어로 가둔다).
 */
export function sellingCoInheritedVisible(form: TransferFormData): boolean {
  const v = householdFactsFormView(form);
  // SR1225-10 — 원래 폼을 넘긴다(기준 자산은 안에서 다시 고르고, §155⑳ 카드는 원래 폼의 첫 자산 것만 실린다)
  return sellingCoInheritedFactScope(v.assets?.[0]) && housingPlusRightsOfForm(form) >= 2;
}

/**
 * ④ 양도 행 — 3지선다를 엔진 사실로 바꾼다. 토글 OFF·미답·사실 범위 밖이면 키를 싣지 않는다.
 * 「모름」은 지위 키를 싣지 않는다(엔진이 지위 값이 비어 있을 때만 모름 표지를 읽는다).
 */
export function sellingCoInheritedPayload(
  primary: AssetForm | undefined,
  se: SellingExclusion | undefined,
): { isCoInherited?: true; isLargestCoInheritedShareholder?: boolean; coInheritedShareStatusUnconfirmed?: true } {
  if (!se?.isCoInherited || !se.coInheritedShareAnswer || !sellingCoInheritedFactScope(primary)) return {};
  switch (se.coInheritedShareAnswer) {
    case "minor":
      return { isCoInherited: true, isLargestCoInheritedShareholder: false };
    case "owner":
      return { isCoInherited: true, isLargestCoInheritedShareholder: true };
    case "unknown":
      return { isCoInherited: true, coInheritedShareStatusUnconfirmed: true };
  }
}

/** ⑧ — 토글이 켜졌는데 지위를 고르지 않았다. 호출부가 계산기는 원본 폼, 판정 메뉴는 파생 주택 수 폼(`withDerivedHouseCount`)을 넘긴다. field 키는 앵커 게이트가 리터럴로 모은다. */
export function collectSellingCoInheritedIssues(form: TransferFormData): { field: "sellingHouseExclusion.coInheritedShareAnswer"; message: string }[] {
  const se = form.sellingHouseExclusion;
  if (!se?.isCoInherited || se.coInheritedShareAnswer || !sellingCoInheritedVisible(form)) return [];
  return [
    {
      field: "sellingHouseExclusion.coInheritedShareAnswer",
      message: "양도 주택이 공동상속주택이면 상속지분 지위를 고르세요 — 모르면 「모름」을 고르세요 (소득세법 시행령 §167의3②2호).",
    },
  ];
}
