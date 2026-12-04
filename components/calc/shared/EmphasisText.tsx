/**
 * 공익법인 계산 엔진의 안내·사유 문구에 든 `**…**` 강조를 굵은 글씨로 표시한다.
 * 엔진 문자열은 그대로 두고 화면에서만 바꾼다.
 */
export function EmphasisText({ value }: { value: string | undefined }) {
  if (!value) return null;
  return (
    <>
      {value.split(/\*\*(.+?)\*\*/g).map((part, i) =>
        i % 2 === 1 ? (
          <strong key={i} className="font-semibold">
            {part}
          </strong>
        ) : (
          part
        ),
      )}
    </>
  );
}
