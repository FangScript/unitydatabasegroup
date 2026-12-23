export type HomepageSectionType =
  | "hero"
  | "service-divisions"
  | "featured-services"
  | "ai-automation"
  | "business-challenges"
  | "industry-solutions"
  | "technology-expertise"
  | "case-studies"
  | "how-we-work"
  | "insights"
  | "training-academy"
  | "about-unity"
  | "careers"
  | "consultation"
  | "footer-ref";

export type HomepageSectionConfig = {
  id: string;
  type: HomepageSectionType;
  label: string;
  visible: boolean;
  displayOrder: number;
  eyebrow: string;
  heading: string;
  description: string;
  primaryCtaLabel: string;
  primaryCtaHref: string;
  secondaryCtaLabel: string;
  secondaryCtaHref: string;
  mediaUrl: string;
  mediaAlt: string;
  background: "ivory" | "beige" | "lavender" | "plum";
  dataSource:
    | "static"
    | "service_categories"
    | "services"
    | "ai_services"
    | "case_studies"
    | "blog_posts"
    | "trainings"
    | "careers";
  displayLimit: number;
  showBrandEmblem?: boolean;
  showWatermark?: boolean;
};

export type SupportBannerCarouselConfig = {
  enabled: boolean;
  autoplay: boolean;
  intervalMs: number;
};

export const DEFAULT_SUPPORT_BANNER_CAROUSEL: SupportBannerCarouselConfig = {
  enabled: true,
  autoplay: true,
  intervalMs: 4500,
};

export type HeroCarouselSlide = {
  id: string;
  categoryId: string;
  label: string;
  href: string;
  mediaUrl: string;
  mobileMediaUrl: string;
  altText: string;
  icon: "database" | "cloud" | "ai" | "software" | "growth";
  visible: boolean;
  displayOrder: number;
};

export type HeroCarouselConfig = {
  enabled: boolean;
  autoplay: boolean;
  intervalMs: number;
  initialSlideIndex: number;
  slides: HeroCarouselSlide[];
};

export type HomepageConfig = {
  version: number;
  status: "Draft" | "Review" | "Approved" | "Published";
  sections: HomepageSectionConfig[];
  heroCarousel?: HeroCarouselConfig;
  supportBannerCarousel?: SupportBannerCarouselConfig;
  updatedAt: string;
};

export const DEFAULT_HERO_CAROUSEL: HeroCarouselConfig = {
  enabled: true,
  autoplay: true,
  intervalMs: 4500,
  initialSlideIndex: 2,
  slides: [
    {
      id: "slide-db",
      categoryId: "cat-database-engineering",
      label: "Database Engineering",
      href: "/services/database-performance",
      mediaUrl: "/assets/service-performance-alpha.webp",
      mobileMediaUrl: "/assets/service-performance-alpha-sm.webp",
      altText: "Database Engineering 3D illustration",
      icon: "database",
      visible: true,
      displayOrder: 1,
    },
    {
      id: "slide-cloud",
      categoryId: "cat-cloud-solutions",
      label: "Cloud Solutions",
      href: "/services/cloud-readiness",
      mediaUrl: "/assets/service-cloud-alpha.webp",
      mobileMediaUrl: "/assets/service-cloud-alpha-sm.webp",
      altText: "Cloud Solutions 3D illustration",
      icon: "cloud",
      visible: true,
      displayOrder: 2,
    },
    {
      id: "slide-ai",
      categoryId: "cat-ai-automation",
      label: "AI & Automation",
      href: "/services/ai-business-automation",
      mediaUrl: "/assets/division-ai-automation-alpha.webp",
      mobileMediaUrl: "/assets/division-ai-automation-alpha-sm.webp",
      altText: "AI and Automation 3D illustration",
      icon: "ai",
      visible: true,
      displayOrder: 3,
    },
    {
      id: "slide-sw",
      categoryId: "cat-software-applications",
      label: "Software & Apps",
      href: "/services",
      mediaUrl: "/assets/division-software-apps-alpha.webp",
      mobileMediaUrl: "/assets/division-software-apps-alpha-sm.webp",
      altText: "Software and Applications 3D illustration",
      icon: "software",
      visible: true,
      displayOrder: 4,
    },
    {
      id: "slide-growth",
      categoryId: "cat-growth-creative",
      label: "Growth & Creative",
      href: "/services",
      mediaUrl: "/assets/division-growth-creative-alpha.webp",
      mobileMediaUrl: "/assets/division-growth-creative-alpha-sm.webp",
      altText: "Business Growth and Creative 3D illustration",
      icon: "growth",
      visible: true,
      displayOrder: 5,
    },
  ],
};

export const DEFAULT_HOMEPAGE_SECTIONS: HomepageSectionConfig[] = [
  {
    id: "sec-hero",
    type: "hero",
    label: "Hero",
    visible: true,
    displayOrder: 1,
    eyebrow: "Unified Data. Unlimited Possibilities.",
    heading: "Unified Technology.\nIntelligent Solutions.\nReal Business Growth.",
    description:
      "From database engineering and cloud infrastructure to AI automation, custom software and digital experiences, Unity Database Group helps businesses modernize, operate and grow.",
    primaryCtaLabel: "Request a Consultation",
    primaryCtaHref: "/contact",
    secondaryCtaLabel: "Explore Our Services",
    secondaryCtaHref: "/services",
    mediaUrl: "/assets/hero-premium.webp",
    mediaAlt:
      "Unity Database Group 3D cloud, database, AI automation, and enterprise platform architecture",
    background: "ivory",
    dataSource: "static",
    displayLimit: 1,
  },
  {
    id: "sec-divisions",
    type: "service-divisions",
    label: "Service Divisions",
    visible: true,
    displayOrder: 2,
    eyebrow: "OUR FIVE DIVISIONS",
    heading: "Technology expertise for every stage of your business.",
    description:
      "Explore five connected practice areas backed by senior engineering and clear delivery accountability.",
    primaryCtaLabel: "View All Services",
    primaryCtaHref: "/services",
    secondaryCtaLabel: "",
    secondaryCtaHref: "",
    mediaUrl: "",
    mediaAlt: "",
    background: "beige",
    dataSource: "service_categories",
    displayLimit: 5,
  },
  {
    id: "sec-ai",
    type: "ai-automation",
    label: "AI and Business Automation",
    visible: true,
    displayOrder: 3,
    eyebrow: "AI & BUSINESS AUTOMATION",
    heading: "Put intelligent automation to work.",
    description:
      "Seven specialized AI engineering services grounded in your data, with human oversight and measurable evaluation.",
    primaryCtaLabel: "Explore All AI Services",
    primaryCtaHref: "/services/ai-business-automation",
    secondaryCtaLabel: "",
    secondaryCtaHref: "",
    mediaUrl: "",
    mediaAlt: "",
    background: "lavender",
    dataSource: "ai_services",
    displayLimit: 7,
  },
  {
    id: "sec-featured",
    type: "featured-services",
    label: "Featured Services",
    visible: true,
    displayOrder: 4,
    eyebrow: "FEATURED CAPABILITIES",
    heading: "High-impact engagements built around clear outcomes.",
    description: "Focused assessments, migrations, and engineering sprints managed in our catalog.",
    primaryCtaLabel: "Browse Full Catalog",
    primaryCtaHref: "/services",
    secondaryCtaLabel: "",
    secondaryCtaHref: "",
    mediaUrl: "",
    mediaAlt: "",
    background: "ivory",
    dataSource: "services",
    displayLimit: 6,
  },
  {
    id: "sec-challenges",
    type: "business-challenges",
    label: "Business Challenges",
    visible: true,
    displayOrder: 5,
    eyebrow: "CHALLENGES WE SOLVE",
    heading: "Turn operational bottlenecks into reliable momentum.",
    description:
      "Address slow queries, fragile cloud migrations, repetitive manual workflows, and disconnected internal systems.",
    primaryCtaLabel: "Discuss Your Challenge",
    primaryCtaHref: "/contact",
    secondaryCtaLabel: "",
    secondaryCtaHref: "",
    mediaUrl: "",
    mediaAlt: "",
    background: "beige",
    dataSource: "static",
    displayLimit: 4,
  },
  {
    id: "sec-industries",
    type: "industry-solutions",
    label: "Industry Solutions",
    visible: false,
    displayOrder: 6,
    eyebrow: "INDUSTRY SCENARIOS",
    heading: "Practical architectures across demanding industries.",
    description: "Representative scenarios tailored to your operational and compliance needs.",
    primaryCtaLabel: "",
    primaryCtaHref: "",
    secondaryCtaLabel: "",
    secondaryCtaHref: "",
    mediaUrl: "",
    mediaAlt: "",
    background: "ivory",
    dataSource: "static",
    displayLimit: 4,
  },
  {
    id: "sec-tech",
    type: "technology-expertise",
    label: "Technology Expertise",
    visible: true,
    displayOrder: 7,
    eyebrow: "PLATFORMS & STACK",
    heading: "Built on proven enterprise technologies.",
    description: "Relational databases, cloud platforms, modern web stacks, and grounded AI.",
    primaryCtaLabel: "",
    primaryCtaHref: "",
    secondaryCtaLabel: "",
    secondaryCtaHref: "",
    mediaUrl: "",
    mediaAlt: "",
    background: "ivory",
    dataSource: "static",
    displayLimit: 8,
  },
  {
    id: "sec-cases",
    type: "case-studies",
    label: "Case Studies",
    visible: true,
    displayOrder: 8,
    eyebrow: "CASE STUDIES",
    heading: "Engineering work grounded in real requirements.",
    description: "Approved project stories and architectural approaches.",
    primaryCtaLabel: "View Case Studies",
    primaryCtaHref: "/case-studies",
    secondaryCtaLabel: "",
    secondaryCtaHref: "",
    mediaUrl: "",
    mediaAlt: "",
    background: "beige",
    dataSource: "case_studies",
    displayLimit: 3,
  },
  {
    id: "sec-process",
    type: "how-we-work",
    label: "How We Work",
    visible: true,
    displayOrder: 9,
    eyebrow: "DELIVERY METHODOLOGY",
    heading: "A clear path from discovery to reliable operations.",
    description: "Structured discovery, architecture planning, delivery, and ongoing support.",
    primaryCtaLabel: "See Our Process",
    primaryCtaHref: "/how-we-work",
    secondaryCtaLabel: "",
    secondaryCtaHref: "",
    mediaUrl: "",
    mediaAlt: "",
    background: "ivory",
    dataSource: "static",
    displayLimit: 4,
  },
  {
    id: "sec-insights",
    type: "insights",
    label: "Insights",
    visible: true,
    displayOrder: 10,
    eyebrow: "INSIGHTS & GUIDES",
    heading: "Practical engineering guidance from our team.",
    description: "Articles on database performance, cloud readiness, security, and applied AI.",
    primaryCtaLabel: "Read All Insights",
    primaryCtaHref: "/insights",
    secondaryCtaLabel: "",
    secondaryCtaHref: "",
    mediaUrl: "",
    mediaAlt: "",
    background: "lavender",
    dataSource: "blog_posts",
    displayLimit: 3,
  },
  {
    id: "sec-training",
    type: "training-academy",
    label: "Training and Academy",
    visible: true,
    displayOrder: 11,
    eyebrow: "UNITY ACADEMY",
    heading: "Hands-on database, cloud & AI training.",
    description:
      "Practical training programs led by practicing engineers with completion certificates.",
    primaryCtaLabel: "Explore Training",
    primaryCtaHref: "/training",
    secondaryCtaLabel: "",
    secondaryCtaHref: "",
    mediaUrl: "",
    mediaAlt: "",
    background: "ivory",
    dataSource: "trainings",
    displayLimit: 3,
  },
  {
    id: "sec-about",
    type: "about-unity",
    label: "About Unity",
    visible: true,
    displayOrder: 12,
    eyebrow: "ABOUT UNITY",
    heading: "Senior engineering without agency bloat.",
    description:
      "Unity Database Group, LLC combines deep database consulting with cloud, software, and AI execution.",
    primaryCtaLabel: "About Our Company",
    primaryCtaHref: "/about",
    secondaryCtaLabel: "",
    secondaryCtaHref: "",
    mediaUrl: "",
    mediaAlt: "",
    background: "beige",
    dataSource: "static",
    displayLimit: 1,
  },
  {
    id: "sec-careers",
    type: "careers",
    label: "Careers",
    visible: true,
    displayOrder: 13,
    eyebrow: "CAREERS",
    heading: "Work on meaningful data and software challenges.",
    description: "Explore open roles and project-based engineering opportunities.",
    primaryCtaLabel: "View Open Positions",
    primaryCtaHref: "/careers",
    secondaryCtaLabel: "",
    secondaryCtaHref: "",
    mediaUrl: "",
    mediaAlt: "",
    background: "ivory",
    dataSource: "careers",
    displayLimit: 3,
  },
  {
    id: "sec-consultation",
    type: "consultation",
    label: "Consultation",
    visible: true,
    displayOrder: 14,
    eyebrow: "START A CONVERSATION",
    heading: "Ready to strengthen your data, cloud, or software foundation?",
    description:
      "Share your goals and our team will respond with clear next steps tailored to your priorities.",
    primaryCtaLabel: "Request a Consultation",
    primaryCtaHref: "/contact",
    secondaryCtaLabel: "Explore Our Services",
    secondaryCtaHref: "/services",
    mediaUrl: "",
    mediaAlt: "",
    background: "plum",
    dataSource: "static",
    displayLimit: 1,
  },
  {
    id: "sec-footer-ref",
    type: "footer-ref",
    label: "Footer References",
    visible: true,
    displayOrder: 15,
    eyebrow: "",
    heading: "Global Footer",
    description: "Managed from Site Settings & Navigation.",
    primaryCtaLabel: "",
    primaryCtaHref: "",
    secondaryCtaLabel: "",
    secondaryCtaHref: "",
    mediaUrl: "",
    mediaAlt: "",
    background: "ivory",
    dataSource: "static",
    displayLimit: 1,
  },
];

export function createDefaultHomepageConfig(): HomepageConfig {
  return {
    version: 1,
    status: "Published",
    sections: DEFAULT_HOMEPAGE_SECTIONS.map((s) => ({ ...s })),
    heroCarousel: {
      ...DEFAULT_HERO_CAROUSEL,
      slides: DEFAULT_HERO_CAROUSEL.slides.map((s) => ({ ...s })),
    },
    supportBannerCarousel: { ...DEFAULT_SUPPORT_BANNER_CAROUSEL },
    updatedAt: new Date().toISOString(),
  };
}

export function sortHomepageSections(sections: HomepageSectionConfig[]): HomepageSectionConfig[] {
  return [...sections].sort((a, b) => a.displayOrder - b.displayOrder);
}

export function moveHomepageSection(
  sections: HomepageSectionConfig[],
  id: string,
  direction: "up" | "down",
): HomepageSectionConfig[] {
  const ordered = sortHomepageSections(sections);
  const idx = ordered.findIndex((s) => s.id === id);
  if (idx < 0) return ordered;
  const swapIdx = direction === "up" ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= ordered.length) return ordered;
  const copy = [...ordered];
  const temp = copy[idx]!;
  copy[idx] = copy[swapIdx]!;
  copy[swapIdx] = temp;
  return copy.map((sec, i) => ({ ...sec, displayOrder: i + 1 }));
}

export function getSafeInternalOrHttpsHref(raw: string | undefined, fallback = "/contact"): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return fallback;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return fallback;
}
