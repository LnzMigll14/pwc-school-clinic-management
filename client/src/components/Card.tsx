import type { HTMLAttributes } from 'react';

const TONES = { white: 'bg-card', soft: 'bg-card-soft', dark: 'bg-maroon-deep text-maroon-ink' };

export function Card({ tone = 'white', className = '', ...rest }: HTMLAttributes<HTMLDivElement> & { tone?: keyof typeof TONES }) {
  return <div className={`rounded-[28px] p-5 sm:p-6 ${TONES[tone]} ${className}`} {...rest} />;
}
