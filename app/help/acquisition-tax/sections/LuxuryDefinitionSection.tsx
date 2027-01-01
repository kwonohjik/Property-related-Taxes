/** §3 사치성 재산 5종 정의·판정 기준 — 지방세법 §13⑤ */
export function LuxuryDefinitionSection() {
  return (
    <section id="luxury-definition" className="space-y-4">
      <h2 className="text-lg font-bold text-foreground">3. 사치성 재산 5종 (§13⑤)</h2>
      <p className="text-sm text-muted-foreground">
        5종 사치성 재산 취득 시 <strong>표준세율 + 중과기준세율(2%) × 400%(=8%p)</strong> 적용.
      </p>

      <table className="w-full text-sm border-collapse">
        <thead>
          <tr className="bg-amber-50 text-amber-800">
            <th className="border border-amber-200 px-3 py-2 text-left">종류</th>
            <th className="border border-amber-200 px-3 py-2 text-left">판정 기준</th>
            <th className="border border-amber-200 px-3 py-2 text-left">비고</th>
          </tr>
        </thead>
        <tbody className="text-muted-foreground">
          <tr>
            <td className="border border-border px-3 py-2 font-medium text-foreground">골프장</td>
            <td className="border border-border px-3 py-2">회원제 골프장 (체육시설업)</td>
            <td className="border border-border px-3 py-2 text-xs">대중 골프장 제외</td>
          </tr>
          <tr className="bg-muted/20">
            <td className="border border-border px-3 py-2 font-medium text-muted-foreground line-through">별장</td>
            <td className="border border-border px-3 py-2 text-muted-foreground">상시 주거 외 휴양·피서용</td>
            <td className="border border-border px-3 py-2 text-xs text-destructive font-medium">
              2023.3.14 이후 취득분 폐지 (§13⑤ 1호 삭제)
            </td>
          </tr>
          <tr>
            <td className="border border-border px-3 py-2 font-medium text-foreground">고급주택</td>
            <td className="border border-border px-3 py-2">
              <div className="space-y-0.5 text-xs">
                <p>2027.1.1. 이후: 취득 당시 시가표준액 12억 원 초과 + 아래 면적 중 하나 초과(수도권 / 수도권 외)</p>
                <p>① 건축물 연면적(주차장 제외) 331㎡ / 497㎡</p>
                <p>② 대지면적 662㎡ / 993㎡</p>
                <p>③ 공동주택 연면적(공용면적 제외) 245㎡(복층 274㎡) / 368㎡(복층 411㎡)</p>
                <p>부칙 §8: 시행 전 건축 중·계약분인 수도권 공동주택은 ③ 대신 종전 규정을 적용합니다: 공용면적 전부 제외(필수공용면적 한도 없음), 245㎡ 초과(복층 274㎡ — 한 층이 245㎡를 넘으면 274㎡ 기준은 적용하지 않음). 12억 원 기준 적용 여부는 확인 필요.</p>
                <p>2027.1.1. 전: 시가표준액 9억 원 초과 + 연면적 331㎡·대지 662㎡·공동주택 245㎡(복층 274㎡ — 한 층이 245㎡를 넘으면 274㎡ 기준은 적용하지 않음)·엘리베이터 등 (에스컬레이터·67㎡ 이상 수영장은 가액 무관)</p>
              </div>
            </td>
            <td className="border border-border px-3 py-2 text-xs">기본세율 + 8%p</td>
          </tr>
          <tr className="bg-muted/20">
            <td className="border border-border px-3 py-2 font-medium text-foreground">고급오락장</td>
            <td className="border border-border px-3 py-2">카지노·나이트클럽·요정·무도유흥주점 등 풍속영업</td>
            <td className="border border-border px-3 py-2 text-xs"></td>
          </tr>
          <tr>
            <td className="border border-border px-3 py-2 font-medium text-foreground">고급선박</td>
            <td className="border border-border px-3 py-2">비업무용 20톤 이상 (레저용)</td>
            <td className="border border-border px-3 py-2 text-xs"></td>
          </tr>
        </tbody>
      </table>

      <div className="rounded-md bg-amber-50/60 border border-amber-200 p-3 text-xs text-amber-800 space-y-1 dark:text-amber-200 dark:bg-amber-950/40">
        <p><strong>별장 폐지 주의 (v4 D1)</strong>: 2023.3.14 이후 별장 중과 폐지는 §13⑤ 한정.</p>
        <p>§13의2 다주택 중과와 별개 — 별장은 주택 아니므로 다주택 카운트에 포함 안 됨.</p>
        <p><strong>사치성 + 다주택 중복</strong>: 다주택 중과세율에 8%p 추가 (최대 20%) — §13의2③</p>
      </div>
    </section>
  );
}
