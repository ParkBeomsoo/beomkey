/** 가린 비밀번호와 보이는 비밀번호 */
export const Cover = () => (
  <div className="cover" id="password-hidden" role="img" aria-label="가려진 비밀번호">
    <span>
      {Array.from({ length: 8 }, (_, index) => (
        <i key={index} />
      ))}
    </span>
    <small>가려져 있습니다</small>
  </div>
);

/** 헷갈리는 글자를 알아볼 수 있게 한 글자에 한 칸씩 보인다. */
export const Plain = ({ text, id }: { text: string; id?: string }) => {
  const letters = [...text];
  return (
    <div className="pw" id={id} role="img" aria-label={`비밀번호 ${letters.join(' ')}`}>
      {letters.map((letter, index) => (
        <i key={index} className={/\d/.test(letter) ? 'n' : undefined}>
          {letter}
        </i>
      ))}
    </div>
  );
};
