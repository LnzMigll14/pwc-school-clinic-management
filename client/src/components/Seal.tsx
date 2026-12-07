import seal from '../assets/pwc-seal.png';

/** The PWC seal. Decorative: the college name always sits beside it in text. */
export function Seal({ size = 46 }: { size?: number }) {
  return <img src={seal} alt="" width={size} height={size} className="shrink-0 select-none" draggable={false} />;
}
