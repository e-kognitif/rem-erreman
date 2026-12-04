import { motion } from 'motion/react';

interface CelebrationLottieProps {
  className?: string;
}

/**
 * Lightweight GPU-composited Nusantara golden star-burst celebration emblem
 * (zero eval, zero external JSON fetch, ultra-fast mobile bundle).
 */
export function CelebrationLottie({
  className = 'h-24 w-24',
}: CelebrationLottieProps) {
  return (
    <div
      className="pointer-events-none fixed inset-x-0 top-20 z-45 flex justify-center"
      aria-hidden="true"
    >
      <div className={`relative inline-flex items-center justify-center ${className}`}>
      <svg viewBox="0 0 200 200" className="h-full w-full overflow-visible">
        <motion.circle
          cx="100"
          cy="100"
          r="62"
          fill="none"
          stroke="#E6A63A"
          strokeWidth="5"
          strokeLinecap="round"
          initial={{ scale: 0.55, opacity: 0 }}
          animate={{
            scale: [0.55, 1.05, 1.15],
            opacity: [0, 0.85, 0.2],
          }}
          transition={{
            duration: 1.5,
            repeat: Infinity,
            ease: 'easeOut',
          }}
          style={{ transformOrigin: '100px 100px' }}
        />

        <motion.path
          d="M100 44 L114.7 79.8 L153.3 82.7 L123.8 107.7 L132.9 145.3 L100 125 L67.1 145.3 L76.2 107.7 L46.7 82.7 L85.3 79.8 Z"
          fill="#F2B84B"
          stroke="#C83E2B"
          strokeWidth="4"
          strokeLinejoin="round"
          initial={{ rotate: -14, scale: 0.86 }}
          animate={{
            rotate: [-14, 8, -14],
            scale: [0.86, 1.06, 0.86],
          }}
          transition={{
            duration: 1.5,
            repeat: Infinity,
            ease: 'easeInOut',
          }}
          style={{ transformOrigin: '100px 100px' }}
        />
      </svg>
      </div>
    </div>
  );
}
