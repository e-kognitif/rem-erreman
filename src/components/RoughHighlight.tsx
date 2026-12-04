import { useEffect, useRef, type ReactNode } from 'react';
import { annotate } from 'rough-notation';

interface RoughHighlightProps {
  children: ReactNode;
  type?: 'underline' | 'highlight' | 'circle' | 'box';
  color?: string;
  strokeWidth?: number;
  animate?: boolean;
  delay?: number;
}

export function RoughHighlight({
  children,
  type = 'underline',
  color = '#E6A63A',
  strokeWidth = 2.5,
  animate = true,
  delay = 180,
}: RoughHighlightProps) {
  const spanRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const el = spanRef.current;
    if (!el) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const annotation = annotate(el, {
      type,
      color,
      strokeWidth,
      animate: animate && !prefersReduced,
      animationDuration: 420,
      padding: type === 'circle' ? 6 : 2,
      multiline: true,
    });

    const timer = window.setTimeout(() => {
      annotation.show();
    }, prefersReduced ? 0 : delay);

    return () => {
      window.clearTimeout(timer);
      annotation.remove();
    };
  }, [type, color, strokeWidth, animate, delay, children]);

  return (
    <span ref={spanRef} className="inline-block font-semibold text-[#0B162C]">
      {children}
    </span>
  );
}
