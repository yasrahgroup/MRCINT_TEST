import React, { useEffect, useRef, useState } from 'react';
import {
  animate,
  motion,
  useInView,
  useReducedMotion,
  useScroll,
  useTransform,
} from 'framer-motion';

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

interface StaggerRevealProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  y?: number;
  duration?: number;
}

/** Crisp vertical settle reveal using an outer unclipped observer ref so elements never stay hidden. */
export const StaggerReveal: React.FC<StaggerRevealProps> = ({
  children,
  className = '',
  delay = 0,
  y = 26,
  duration = 0.62,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 'some' });
  const prefersReducedMotion = useReducedMotion();

  if (prefersReducedMotion) return <div className={className}>{children}</div>;

  return (
    <div ref={ref} className={className}>
      <motion.div
        initial={{ opacity: 0, y }}
        animate={inView ? { opacity: 1, y: 0 } : { opacity: 0, y }}
        transition={{ duration, delay, ease: EASE_OUT_EXPO }}
        className="h-full"
      >
        {children}
      </motion.div>
    </div>
  );
};

interface MaskedLineProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}

/** Editorial masked baseline reveal — attaches useInView to the OUTER unclipped wrapper so headings always trigger! */
export const MaskedLine: React.FC<MaskedLineProps> = ({
  children,
  className = '',
  delay = 0,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 'some' });
  const prefersReducedMotion = useReducedMotion();

  if (prefersReducedMotion) return <div className={className}>{children}</div>;

  return (
    <div ref={ref} className={`overflow-hidden pt-1 pb-2.5 -mb-2 ${className}`}>
      <motion.div
        initial={{ y: '100%', opacity: 0 }}
        animate={inView ? { y: '0%', opacity: 1 } : { y: '100%', opacity: 0 }}
        transition={{ duration: 0.72, delay, ease: EASE_OUT_EXPO }}
      >
        {children}
      </motion.div>
    </div>
  );
};

interface CurtainRevealProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  direction?: 'up' | 'left' | 'right';
}

/** Clip-path architectural wipe observing the unclipped outer frame so images never stall. */
export const CurtainReveal: React.FC<CurtainRevealProps> = ({
  children,
  className = '',
  delay = 0,
  direction = 'up',
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 'some' });
  const prefersReducedMotion = useReducedMotion();

  if (prefersReducedMotion) return <div className={className}>{children}</div>;

  const initialClip =
    direction === 'left'
      ? 'inset(0% 100% 0% 0%)'
      : direction === 'right'
        ? 'inset(0% 0% 0% 100%)'
        : 'inset(10% 0% 0% 0%)';

  return (
    <div ref={ref} className={`overflow-hidden ${className}`}>
      <motion.div
        initial={{ clipPath: initialClip, opacity: 0.25 }}
        animate={
          inView
            ? { clipPath: 'inset(0% 0% 0% 0%)', opacity: 1 }
            : { clipPath: initialClip, opacity: 0.25 }
        }
        transition={{ duration: 0.78, delay, ease: EASE_OUT_EXPO }}
        className="w-full h-full"
      >
        <motion.div
          initial={{ scale: 1.09 }}
          animate={inView ? { scale: 1 } : { scale: 1.09 }}
          transition={{ duration: 0.95, delay, ease: EASE_OUT_EXPO }}
          className="w-full h-full"
        >
          {children}
        </motion.div>
      </motion.div>
    </div>
  );
};

interface ScrollRuleProps {
  className?: string;
  delay?: number;
  origin?: 'left' | 'center' | 'right';
}

/** Architectural hairline rule that draws across smoothly on scroll. */
export const ScrollRule: React.FC<ScrollRuleProps> = ({
  className = 'h-px w-full bg-[#DCE3EC]',
  delay = 0,
  origin = 'left',
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 'some' });
  const prefersReducedMotion = useReducedMotion();

  if (prefersReducedMotion) return <div className={className} aria-hidden="true" />;

  const originStyle =
    origin === 'center' ? '50% 50%' : origin === 'right' ? '100% 50%' : '0% 50%';

  const bgMatch = className.match(/bg-\[[^\]]+\]|bg-[a-z0-9-/]+/i);
  const bgClass = bgMatch ? bgMatch[0] : 'bg-[#DCE3EC]';
  const outerClass = className.replace(bgClass, '').trim();

  return (
    <div ref={ref} aria-hidden="true" className={outerClass}>
      <motion.div
        initial={{ scaleX: 0 }}
        animate={inView ? { scaleX: 1 } : { scaleX: 0 }}
        transition={{ duration: 0.72, delay, ease: EASE_OUT_EXPO }}
        style={{ transformOrigin: originStyle }}
        className={`w-full h-full ${bgClass}`}
      />
    </div>
  );
};

interface EditorialParallaxProps {
  children: React.ReactNode;
  className?: string;
  distance?: number;
}

/** Continuous scroll-linked GPU parallax container. */
export const EditorialParallax: React.FC<EditorialParallaxProps> = ({
  children,
  className = '',
  distance = 36,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const prefersReducedMotion = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start end', 'end start'],
  });

  const y = useTransform(
    scrollYProgress,
    [0, 1],
    prefersReducedMotion ? [0, 0] : [-distance, distance]
  );

  return (
    <div ref={ref} className={`relative overflow-hidden ${className}`}>
      <motion.div style={{ y }} className="w-full h-full will-change-transform">
        {children}
      </motion.div>
    </div>
  );
};

interface CountUpMetricProps {
  value: number;
  suffix?: string;
  duration?: number;
  className?: string;
}

/** Scroll-triggered tabular-nums counter for verified company metrics. */
export const CountUpMetric: React.FC<CountUpMetricProps> = ({
  value,
  suffix = '',
  duration = 1.25,
  className = '',
}) => {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, amount: 'some' });
  const prefersReducedMotion = useReducedMotion();
  const [display, setDisplay] = useState(prefersReducedMotion ? value : 0);

  useEffect(() => {
    if (!inView) return;
    if (prefersReducedMotion) {
      setDisplay(value);
      return;
    }
    const controls = animate(0, value, {
      duration,
      ease: EASE_OUT_EXPO,
      onUpdate: (latest) => setDisplay(Math.round(latest)),
    });
    return () => controls.stop();
  }, [inView, value, duration, prefersReducedMotion]);

  return (
    <span ref={ref} className={`tabular-nums ${className}`}>
      {display}
      {suffix}
    </span>
  );
};
