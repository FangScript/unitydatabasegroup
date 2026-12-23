import { useEffect, useRef, useState, type ReactNode } from "react";
import gsap from "gsap";

export function Reveal({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.12 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={`visual-reveal${visible ? " is-visible" : ""}`}
      style={delay > 0 ? { transitionDelay: `${Math.round(delay * 1000)}ms` } : undefined}
    >
      {children}
    </div>
  );
}

export function HeroMotion({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const media = gsap.matchMedia();
    media.add("(prefers-reduced-motion: no-preference)", () => {
      const context = gsap.context(() => {
        const root = ref.current;
        if (!root) return;

        // Hero V3 targets (preserve fast LCP by never starting H1 at opacity: 0)
        const copyItems = root.querySelectorAll(".unity-hero-v3-copy > *");
        if (copyItems.length > 0) {
          gsap.from(copyItems, {
            y: 12,
            duration: 0.6,
            stagger: 0.08,
            ease: "power2.out",
            clearProps: "transform",
          });
        }

        const tabs = root.querySelectorAll(".unity-hero-v3-tab");
        if (tabs.length > 0) {
          gsap.from(tabs, {
            y: 8,
            duration: 0.45,
            stagger: 0.05,
            delay: 0.12,
            ease: "power2.out",
            clearProps: "transform",
          });
        }

        const wavePaths = root.querySelectorAll(".unity-hero-v3-waves path");
        if (wavePaths.length > 0) {
          gsap.to(wavePaths, {
            x: 16,
            duration: 6.5,
            repeat: -1,
            yoyo: true,
            ease: "sine.inOut",
            stagger: 0.45,
          });
        }

        // Legacy Hero V1 fallback targets (guarded so GSAP never logs missing-target warnings)
        if (root.querySelector(".hero-copy > *")) {
          gsap.from(".hero-copy > *", {
            y: 10,
            duration: 0.55,
            stagger: 0.07,
            clearProps: "transform",
          });
        }
        if (root.querySelector(".hero-image")) {
          gsap.to(".hero-image", {
            y: -12,
            duration: 4,
            repeat: -1,
            yoyo: true,
            ease: "sine.inOut",
          });
        }
        if (root.querySelector(".hero-wave path")) {
          gsap.to(".hero-wave path", {
            x: 18,
            duration: 6,
            repeat: -1,
            yoyo: true,
            ease: "sine.inOut",
            stagger: 0.4,
          });
        }
      }, ref);
      return () => context.revert();
    });
    return () => media.revert();
  }, []);
  return <div ref={ref}>{children}</div>;
}

/**
 * Lightweight IntersectionObserver + GSAP stagger wrapper for below-the-fold sections.
 * Avoids pulling in ScrollTrigger bloat while respecting prefers-reduced-motion.
 */
export function SectionStagger({
  selector,
  children,
  className = "",
}: {
  selector: string;
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let animated = false;
    let ctx: gsap.Context | null = null;
    const observer = new IntersectionObserver(
      (entries) => {
        if (animated || !entries.some((e) => e.isIntersecting)) return;
        animated = true;
        observer.disconnect();
        ctx = gsap.context(() => {
          const targets = el.querySelectorAll(selector);
          if (targets.length === 0) return;
          gsap.from(targets, {
            y: 18,
            opacity: 0,
            duration: 0.55,
            stagger: 0.06,
            ease: "power2.out",
            clearProps: "transform,opacity",
          });
        }, el);
      },
      { threshold: 0.1 },
    );

    observer.observe(el);
    return () => {
      observer.disconnect();
      ctx?.revert();
    };
  }, [selector]);

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}
