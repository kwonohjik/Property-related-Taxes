/** 같은 표시명이 둘 이상이면 순번을 붙인다(「상업용 건물 1」·「상업용 건물 2」) — 화면의 칸과 오류·고지 문구가 같은 이름을 쓴다 */
export function distinctNames(names: readonly string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((name) => {
    if (names.filter((n) => n === name).length < 2) return name;
    const order = (seen.get(name) ?? 0) + 1;
    seen.set(name, order);
    return `${name} ${order}`;
  });
}
