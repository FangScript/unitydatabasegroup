import { useEffect, useRef, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import gsap from "gsap";

export function Reveal({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      initial={reduced ? false : { opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      transition={{ duration: reduced ? 0 : 0.55, delay: reduced ? 0 : delay }}
      {...(reduced ? {} : { whileHover: { y: -4, scale: 1.01 } })}
      className="visual-reveal"
    >
      {children}
    </motion.div>
  );
}

export function HeroMotion({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const media = gsap.matchMedia();
    media.add("(prefers-reduced-motion: no-preference)", () => {
      const context = gsap.context(() => {
        gsap.from(".hero-copy > *", {
          y: 18,
          opacity: 0,
          duration: 0.75,
          stagger: 0.1,
          clearProps: "all",
        });
        gsap.to(".hero-image", {
          y: -12,
          duration: 4,
          repeat: -1,
          yoyo: true,
          ease: "sine.inOut",
        });
        gsap.to(".hero-wave path", {
          x: 18,
          duration: 6,
          repeat: -1,
          yoyo: true,
          ease: "sine.inOut",
          stagger: 0.4,
        });
      }, ref);
      return () => context.revert();
    });
    return () => media.revert();
  }, []);
  return <div ref={ref}>{children}</div>;
}
