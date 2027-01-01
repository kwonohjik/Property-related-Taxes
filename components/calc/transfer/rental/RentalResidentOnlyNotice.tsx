/**
 * §97의3·§97의4·§97의5 적용 주체 안내 — 거주자 전제 (사용자 결정 2026-11-14: 거주 여부 칸을 만들지 않고 안내만).
 *
 * 조문(verify:legal 캐시 원문 2026-10-26):
 * - 조특법 §97의3① 「대통령령으로 정하는 거주자가 …」
 * - 조특법 §97의5① 「거주자가 …」
 * - 조특법 §97의4① 「거주자 또는 비거주자가 …」 → 2029.1.1.부터 「거주자가」(법률 제22152호 부칙 §1 3호 · 비거주자의 2028.12.31. 양도분까지 종전)
 *
 * 계산기는 양도자의 거주 여부를 묻지 않으므로 엔진은 거주자로 보고 계산한다. 세액에는 영향이 없다.
 */
const RENTAL_97_4_RESIDENT_ONLY_FROM = "2029-01-01";

export function RentalResidentOnlyNotice({ article, transferDate }: { article: "§97의3" | "§97의4" | "§97의5"; transferDate?: string }) {
  const residentOnly974 = (transferDate ?? "") >= RENTAL_97_4_RESIDENT_ONLY_FROM;
  // §97의4는 2028.12.31. 양도분까지 비거주자에게도 적용돼 안내할 것이 없다.
  if (article === "§97의4" && !residentOnly974) return null;
  return (
    <p data-testid={`rental-resident-only-notice-${article.replace("§97의", "97")}`} className="mb-2 text-micro text-muted-foreground">
      양도자가 <b>거주자</b>인 경우로 보고 계산합니다 — 조특법 {article}①의 적용 대상은 거주자이고, 이 계산기는 거주 여부를 묻지 않습니다.
      {article !== "§97의4" && !residentOnly974 && " 비거주자는 적용 대상이 아니므로 거주자·비거주자 모두 적용되는 §97의4(장기보유특별공제 추가공제율)를 검토하세요."}
      {article === "§97의4" && " 2029.1.1. 이후 양도분부터 비거주자는 적용 대상이 아닙니다."}
    </p>
  );
}
