import { useEffect, useRef, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import gsap from "gsap";

export function Reveal({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  const reduced = useReducedMotion();
  return <motion.div initial={false} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: .15 }} transition={{ duration: reduced ? 0 : .55, delay: reduced ? 0 : delay }} whileHover={reduced ? undefined : { y: -4 }} className="visual-reveal">{children}</motion.div>;
}

export function HeroMotion({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const media = gsap.matchMedia();
    media.add("(prefers-reduced-motion: no-preference)", () => {
      const context = gsap.context(() => {
        gsap.from(".hero-copy > *", { y: 18, opacity: 0, duration: .75, stagger: .1, clearProps: "all" });
        gsap.to(".hero-image", { y: -12, duration: 4, repeat: -1, yoyo: true, ease: "sine.inOut" });
      }, ref);
      return () => context.revert();
    });
    return () => media.revert();
  }, []);
  return <div ref={ref}>{children}</div>;
}
