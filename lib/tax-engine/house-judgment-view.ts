/**
 * 겸용 「함께 양도」 토지 파트 카드의 **판정 뷰** — 비과세 «판정»은 주택을 따르고 «계산»은 카드 취득일을 쓴다.
 *
 * 「소득세법」 §89①3호의 요건은 「주택」이 갖춰야 하고 딸린 토지는 그 주택을 따른다. 카드의 `acquisitionDate`는 토지 취득일이라
 * 판정이 그 날짜를 읽으면(§154① 거주요건·단서 · 상생임대 · 세대 통산 · 거주 상한 · §155 선후 등) 주택과 다른 결론이 난다.
 * 읽는 곳마다 고치지 않고, 판정 진입점에서 취득일을 주택 것으로 바꾼 입력을 넘긴다. 장특 보유연수·세율·취득가액은 원본 입력이 정한다.
 * 토지만의 사유(나중 취득 토지의 보유·거주요건)는 `unitLandExemptExcluded`가 판정 뒤에 거둔다.
 */
export function houseJudgmentView<T extends { acquisitionDate: Date; houseJudgmentAcquisitionDate?: Date }>(input: T): T {
  return input.houseJudgmentAcquisitionDate ? { ...input, acquisitionDate: input.houseJudgmentAcquisitionDate } : input;
}
