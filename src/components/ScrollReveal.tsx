import React from 'react';
import { StaggerReveal } from './MotionPrimitives.tsx';

interface ScrollRevealProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  y?: number;
  duration?: number;
}

export const ScrollReveal: React.FC<ScrollRevealProps> = ({
  children,
  className = '',
  delay = 0,
  y = 32,
  duration = 0.72,
}) => (
  <StaggerReveal className={className} delay={delay} y={y} duration={duration}>
    {children}
  </StaggerReveal>
);
