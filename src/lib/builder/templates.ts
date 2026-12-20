import { services, solutions } from "@/lib/demo-data";
import { createNode } from "./tree-ops";
import type { BuilderDocument } from "./types";

const SERVICE_ASSET_MAP: Record<string, string> = {
  "database-performance": "/assets/service-performance.jpg",
  "data-security": "/assets/service-security.jpg",
  "reporting-insights": "/assets/service-insights.jpg",
  "cloud-readiness": "/assets/service-cloud.jpg",
  "ongoing-dba-support": "/assets/service-support.jpg",
};

const SOLUTION_ASSET_MAP: Record<string, string> = {
  "performance-tuning": "/assets/service-performance.jpg",
  "security-compliance": "/assets/service-security.jpg",
  "cloud-modernization": "/assets/service-cloud.jpg",
};

/**
 * Converts the Unity Homepage into an element-level editable BuilderDocument
 * preserving the 2-column Hero, 3D illustration, stats, services, technology+DBA banner,
 * real-world case studies, and consultation CTA.
 */
export function buildHomepageDocument(pageId = "0"): BuilderDocument {
  return {
    version: 1,
    pageId,
    children: [
      createNode("unity-hero", {
        id: "home-hero",
        label: "Homepage Hero",
        animation: { preset: "fade-up", duration: 0.65, scroll: "none", hover: "none" },
      }),
      createNode("stats", {
        id: "home-stats",
        label: "Homepage Stats Strip",
        animation: { preset: "fade-in", scroll: "reveal", duration: 0.5 },
      }),
      createNode("unity-services", {
        id: "home-services",
        label: "Database & Cloud Services",
        animation: { preset: "fade-up", scroll: "reveal", duration: 0.6 },
      }),
      createNode("unity-cloud", {
        id: "home-tech-dba",
        label: "Technology Expertise & DBA Support",
        animation: { preset: "fade-up", scroll: "reveal", duration: 0.6 },
      }),
      createNode("unity-cases", {
        id: "home-cases",
        label: "Real-World Case Studies",
        animation: { preset: "fade-up", scroll: "reveal", duration: 0.6 },
      }),
      createNode("unity-testimonials", {
        id: "home-testimonials",
        label: "Client Testimonials",
        animation: { preset: "fade-up", scroll: "reveal", duration: 0.6 },
      }),
      createNode("unity-cta", {
        id: "home-cta",
        label: "Consultation CTA Banner",
      }),
    ],
  };
}

export type SystemTemplate = {
  id: string;
  name: string;
  category: string;
  description: string;
  build: (pageId: string) => BuilderDocument;
};

export const SYSTEM_TEMPLATES: SystemTemplate[] = [
  {
    id: "tpl-blank",
    name: "Blank Page",
    category: "Starter",
    description: "Empty canvas ready for custom sections and elements.",
    build: (pageId) => ({ version: 1, pageId, children: [] }),
  },
  {
    id: "tpl-homepage",
    name: "Unity Homepage",
    category: "Marketing",
    description:
      "Full two-column hero, stats, services grid, technology expertise, case studies, and CTA.",
    build: (pageId) => buildHomepageDocument(pageId),
  },
  {
    id: "tpl-migration",
    name: "Database Migration Consulting",
    category: "Consulting",
    description:
      "Custom hero, two CTA buttons, migration benefits grid, FAQ accordion, and CTA banner.",
    build: (pageId) => ({
      version: 1,
      pageId,
      children: [
        createNode("section", {
          id: "mig-hero-sec",
          label: "Migration Hero Section",
          children: [
            createNode("container", {
              children: [
                createNode("columns", {
                  children: [
                    createNode("flex", {
                      styles: {
                        desktop: {
                          display: "flex",
                          flexDirection: "column",
                          gap: "16px",
                          alignItems: "flex-start",
                        },
                      },
                      children: [
                        createNode("badge", {
                          props: { text: "ZERO-DOWNTIME CLOUD & ENGINE MIGRATION" },
                        }),
                        createNode("heading", {
                          props: { text: "Database Migration Consulting.", level: 1 },
                        }),
                        createNode("paragraph", {
                          props: {
                            text: "Plan, test, and execute seamless migrations from legacy on-premises databases to PostgreSQL, AWS, Azure, or Google Cloud without operational disruption.",
                          },
                        }),
                        createNode("flex", {
                          styles: {
                            desktop: {
                              display: "flex",
                              flexDirection: "row",
                              gap: "12px",
                              flexWrap: "wrap",
                            } as never,
                          },
                          children: [
                            createNode("button", {
                              props: {
                                label: "Request Migration Plan",
                                href: "/contact",
                                variant: "primary",
                              },
                            }),
                            createNode("button", {
                              props: {
                                label: "Explore Services",
                                href: "/services",
                                variant: "outline",
                              },
                            }),
                          ],
                        }),
                      ],
                    }),
                    createNode("image", {
                      props: {
                        src: "/assets/service-cloud.jpg",
                        alt: "3D cloud migration architecture",
                      },
                      animation: { preset: "fade-up", hover: "lift", duration: 0.6 },
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
        createNode("section", {
          label: "Migration Benefits",
          children: [
            createNode("container", {
              children: [
                createNode("grid", {
                  styles: {
                    desktop: {
                      display: "grid",
                      gridColumns: "repeat(3, minmax(0, 1fr))",
                      gap: "20px",
                    },
                    mobile: { gridColumns: "1fr" },
                  },
                  children: [
                    createNode("card", {
                      props: {
                        title: "Schema & Query Compatibility",
                        description:
                          "Automated schema conversion and SQL validation before cutover.",
                        icon: "database",
                      },
                    }),
                    createNode("card", {
                      props: {
                        title: "Continuous CDC Replication",
                        description:
                          "Near-zero-downtime synchronization during production cutover.",
                        icon: "cloud",
                      },
                    }),
                    createNode("card", {
                      props: {
                        title: "Verified Rollback Safety",
                        description: "Rehearsed fallback paths and checksum verification.",
                        icon: "shield",
                      },
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
        createNode("unity-faq"),
        createNode("unity-cta"),
      ],
    }),
  },
  {
    id: "tpl-service-detail",
    name: "Service Detail",
    category: "Services",
    description: "Hero intro, benefits, 4-step process timeline, and consultation banner.",
    build: (pageId) => ({
      version: 1,
      pageId,
      children: [
        createNode("unity-hero", {
          props: {
            badge: "DATABASE CONSULTING",
            title: "Performance & Reliability.",
            highlight: "Engineered for Scale.",
            description:
              "Targeted diagnostics, query optimization, and architecture modernization.",
            imageSrc: "/assets/service-performance.jpg",
          },
        }),
        createNode("timeline"),
        createNode("unity-services"),
        createNode("unity-cta"),
      ],
    }),
  },
  {
    id: "tpl-about",
    name: "About Company",
    category: "Company",
    description: "Company story, core values, technology grid, and CTA.",
    build: (pageId) => ({
      version: 1,
      pageId,
      children: [
        createNode("section", {
          children: [
            createNode("container", {
              children: [
                createNode("columns", {
                  children: [
                    createNode("flex", {
                      styles: {
                        desktop: {
                          display: "flex",
                          flexDirection: "column",
                          gap: "14px",
                          alignItems: "flex-start",
                        },
                      },
                      children: [
                        createNode("badge", { props: { text: "ABOUT UNITY DATABASE GROUP" } }),
                        createNode("heading", {
                          props: { text: "Your data deserves a dedicated partner.", level: 1 },
                        }),
                        createNode("paragraph", {
                          props: {
                            text: "Unity Database Group, LLC brings deep database, cloud, and security expertise together to help enterprises run faster and safer.",
                          },
                        }),
                        createNode("list"),
                      ],
                    }),
                    createNode("image", {
                      props: {
                        src: "/assets/enterprise-architecture.jpg",
                        alt: "Enterprise architecture",
                      },
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
        createNode("unity-tech"),
        createNode("unity-cta"),
      ],
    }),
  },
  {
    id: "tpl-landing",
    name: "Landing Page",
    category: "Marketing",
    description: "High-converting hero, metrics counter, service cards, and contact CTA.",
    build: (pageId) => ({
      version: 1,
      pageId,
      children: [createNode("unity-hero"), createNode("stats"), createNode("unity-cta")],
    }),
  },
  {
    id: "tpl-contact",
    name: "Contact & Consultation",
    category: "Conversion",
    description: "Direct consultation form with office address and FAQ.",
    build: (pageId) => ({
      version: 1,
      pageId,
      children: [createNode("unity-contact"), createNode("unity-faq")],
    }),
  },
  {
    id: "tpl-case-study",
    name: "Case Study Showcase",
    category: "Proof",
    description: "Case studies showcase, progress metrics, and CTA.",
    build: (pageId) => ({
      version: 1,
      pageId,
      children: [createNode("unity-cases"), createNode("unity-cta")],
    }),
  },
  {
    id: "tpl-blog-landing",
    name: "Blog & Insights Landing",
    category: "Editorial",
    description: "Published Insights grid with consultation banner.",
    build: (pageId) => ({
      version: 1,
      pageId,
      children: [createNode("unity-blog"), createNode("unity-cta")],
    }),
  },
];

export function buildServicesPageDocument(pageId = "1"): BuilderDocument {
  return {
    version: 1,
    pageId,
    children: [
      createNode("unity-page-intro", {
        id: "services-intro",
        label: "Services Page Header",
        props: {
          eyebrow: "EXPERTISE THAT MOVES YOU FORWARD",
          title: "Your data. Our expertise.",
          description:
            "Comprehensive database and cloud services, built around the outcomes that matter to your business.",
          ctaLabel: "",
          ctaHref: "/contact",
        },
      }),
      createNode("section", {
        id: "services-main-sec",
        label: "Our Services Section",
        styles: { desktop: { paddingTop: "56px", paddingBottom: "56px" } },
        children: [
          createNode("container", {
            id: "services-main-container",
            children: [
              createNode("badge", {
                id: "services-eyebrow",
                label: "Services Eyebrow",
                props: { text: "OUR SERVICES" },
              }),
              createNode("heading", {
                id: "services-heading",
                label: "Services Heading",
                props: { text: "A stronger foundation. A clearer path forward.", level: 2 },
              }),
              createNode("paragraph", {
                id: "services-sub",
                label: "Services Intro Copy",
                props: {
                  text: "From a targeted assessment to ongoing support, we meet you where you are.",
                },
              }),
              createNode("grid", {
                id: "services-cards-grid",
                label: "Services Grid",
                styles: {
                  desktop: {
                    display: "grid",
                    gridColumns: "repeat(3, minmax(0, 1fr))",
                    gap: "24px",
                    marginTop: "24px",
                  },
                  tablet: { gridColumns: "repeat(2, minmax(0, 1fr))" },
                  mobile: { gridColumns: "1fr" },
                },
                children: services.map((s) =>
                  createNode("group", {
                    id: `svc-card-${s.slug}`,
                    label: s.title,
                    props: { variant: "service-card" },
                    styles: { desktop: { height: "100%" } },
                    children: [
                      createNode("image", {
                        id: `svc-img-${s.slug}`,
                        label: `${s.title} Illustration`,
                        props: {
                          src: SERVICE_ASSET_MAP[s.slug] ?? "/assets/service-performance.jpg",
                          alt: `${s.title} 3D database illustration`,
                          objectFit: "cover",
                          objectPosition: "center",
                        },
                        styles: { desktop: { width: "100%", height: "200px" } },
                      }),
                      createNode("heading", {
                        id: `svc-title-${s.slug}`,
                        label: `${s.title} Heading`,
                        props: { text: s.title, level: 3 },
                      }),
                      createNode("paragraph", {
                        id: `svc-desc-${s.slug}`,
                        label: `${s.title} Description`,
                        props: { text: s.description },
                      }),
                      createNode("button", {
                        id: `svc-btn-${s.slug}`,
                        label: `${s.title} CTA`,
                        props: {
                          label: "Learn More",
                          href: `/services/${s.slug}`,
                          variant: "outline",
                          size: "sm",
                        },
                      }),
                    ],
                  }),
                ),
              }),
            ],
          }),
        ],
      }),
      createNode("section", {
        id: "services-solutions-sec",
        label: "Solutions Section",
        styles: { desktop: { paddingTop: "32px", paddingBottom: "56px" } },
        children: [
          createNode("container", {
            id: "services-solutions-container",
            children: [
              createNode("badge", {
                id: "services-solutions-eyebrow",
                label: "Solutions Eyebrow",
                props: { text: "SOLUTIONS FOR REAL BUSINESS CHALLENGES" },
              }),
              createNode("heading", {
                id: "services-solutions-heading",
                label: "Solutions Heading",
                props: { text: "Built for what’s next.", level: 2 },
              }),
              createNode("paragraph", {
                id: "services-solutions-sub",
                label: "Solutions Intro Copy",
                props: {
                  text: "Turn complex data challenges into practical solutions that help your business perform, protect, and grow.",
                },
              }),
              createNode("grid", {
                id: "services-solutions-grid",
                label: "Solutions Grid",
                styles: {
                  desktop: {
                    display: "grid",
                    gridColumns: "repeat(3, minmax(0, 1fr))",
                    gap: "24px",
                    marginTop: "24px",
                  },
                  tablet: { gridColumns: "repeat(2, minmax(0, 1fr))" },
                  mobile: { gridColumns: "1fr" },
                },
                children: solutions.map((s) =>
                  createNode("group", {
                    id: `svc-sol-card-${s.slug}`,
                    label: s.title,
                    props: { variant: "service-card" },
                    styles: { desktop: { height: "100%" } },
                    children: [
                      createNode("image", {
                        id: `svc-sol-img-${s.slug}`,
                        label: `${s.title} Illustration`,
                        props: {
                          src: SOLUTION_ASSET_MAP[s.slug] ?? "/assets/enterprise-servers.jpg",
                          alt: `${s.title} illustration`,
                          objectFit: "cover",
                          objectPosition: "center",
                        },
                        styles: { desktop: { width: "100%", height: "200px" } },
                      }),
                      createNode("heading", {
                        id: `svc-sol-title-${s.slug}`,
                        label: `${s.title} Heading`,
                        props: { text: s.title, level: 3 },
                      }),
                      createNode("paragraph", {
                        id: `svc-sol-desc-${s.slug}`,
                        label: `${s.title} Description`,
                        props: { text: s.description },
                      }),
                      createNode("button", {
                        id: `svc-sol-btn-${s.slug}`,
                        label: `${s.title} CTA`,
                        props: {
                          label: "Explore Details",
                          href: `/solutions/${s.slug}`,
                          variant: "outline",
                          size: "sm",
                        },
                      }),
                    ],
                  }),
                ),
              }),
            ],
          }),
        ],
      }),
      createNode("unity-process", {
        id: "services-process",
        label: "Our Approach (Process)",
      }),
      createNode("unity-cta", {
        id: "services-cta",
        label: "Consultation CTA Banner",
      }),
    ],
  };
}

export function buildSolutionsPageDocument(pageId = "2"): BuilderDocument {
  return {
    version: 1,
    pageId,
    children: [
      createNode("unity-page-intro", {
        id: "solutions-intro",
        label: "Solutions Page Header",
        props: {
          eyebrow: "SOLUTIONS FOR REAL BUSINESS CHALLENGES",
          title: "Built for what’s next.",
          description:
            "Turn complex data challenges into practical solutions that help your business perform, protect and grow.",
          ctaLabel: "",
          ctaHref: "/contact",
        },
      }),
      createNode("section", {
        id: "solutions-main-sec",
        label: "Solutions Grid Section",
        styles: { desktop: { paddingTop: "56px", paddingBottom: "56px" } },
        children: [
          createNode("container", {
            id: "solutions-main-container",
            children: [
              createNode("grid", {
                id: "solutions-cards-grid",
                label: "Solutions Grid",
                styles: {
                  desktop: {
                    display: "grid",
                    gridColumns: "repeat(3, minmax(0, 1fr))",
                    gap: "24px",
                  },
                  tablet: { gridColumns: "repeat(2, minmax(0, 1fr))" },
                  mobile: { gridColumns: "1fr" },
                },
                children: solutions.map((s) =>
                  createNode("group", {
                    id: `sol-card-${s.slug}`,
                    label: s.title,
                    props: { variant: "service-card" },
                    styles: { desktop: { height: "100%" } },
                    children: [
                      createNode("image", {
                        id: `sol-img-${s.slug}`,
                        label: `${s.title} Illustration`,
                        props: {
                          src: SOLUTION_ASSET_MAP[s.slug] ?? "/assets/service-cloud.jpg",
                          alt: `${s.title} 3D solution illustration`,
                          objectFit: "contain",
                          objectPosition: "center",
                        },
                        styles: { desktop: { width: "100%", height: "200px" } },
                      }),
                      createNode("heading", {
                        id: `sol-title-${s.slug}`,
                        label: `${s.title} Heading`,
                        props: { text: s.title, level: 3 },
                      }),
                      createNode("paragraph", {
                        id: `sol-desc-${s.slug}`,
                        label: `${s.title} Description`,
                        props: { text: s.description },
                      }),
                      createNode("button", {
                        id: `sol-btn-${s.slug}`,
                        label: `${s.title} CTA`,
                        props: {
                          label: "Explore Solution",
                          href: `/solutions/${s.slug}`,
                          variant: "outline",
                          size: "sm",
                        },
                      }),
                    ],
                  }),
                ),
              }),
            ],
          }),
        ],
      }),
      createNode("unity-cta", {
        id: "solutions-cta",
        label: "Consultation CTA Banner",
      }),
    ],
  };
}

export function buildHowWeWorkPageDocument(pageId = "3"): BuilderDocument {
  return {
    version: 1,
    pageId,
    children: [
      createNode("unity-page-intro", {
        id: "hww-intro",
        label: "How We Work Header",
        props: {
          eyebrow: "HOW WE WORK",
          title: "Structured execution from assessment to ongoing care.",
          description:
            "A clear, collaborative consulting process designed around measurable business outcomes.",
          ctaLabel: "Schedule Discovery",
          ctaHref: "/contact",
        },
      }),
      createNode("unity-process", { id: "hww-process", label: "4-Step Process" }),
      createNode("unity-faq", { id: "hww-faq", label: "Frequently Asked Questions" }),
      createNode("unity-cta", { id: "hww-cta", label: "Consultation CTA Banner" }),
    ],
  };
}

export function buildAboutPageDocument(pageId = "4"): BuilderDocument {
  return {
    version: 1,
    pageId,
    children: [
      createNode("unity-page-intro", {
        id: "about-intro",
        label: "About Page Header",
        props: {
          eyebrow: "ABOUT UNITY DATABASE GROUP",
          title: "Your data deserves a dedicated partner.",
          description:
            "We bring people, technology and purpose together to help businesses unlock the full potential of their data.",
          ctaLabel: "",
          ctaHref: "/contact",
        },
      }),
      createNode("section", {
        id: "about-overview-sec",
        label: "Company Overview",
        children: [
          createNode("container", {
            children: [
              createNode("columns", {
                children: [
                  createNode("flex", {
                    styles: {
                      desktop: { flexDirection: "column", alignItems: "flex-start", gap: "14px" },
                    },
                    children: [
                      createNode("badge", {
                        props: { text: "BUILT ON EXPERTISE. DRIVEN BY TRUST." },
                      }),
                      createNode("heading", {
                        props: {
                          text: "More than a consultant. An extension of your team.",
                          level: 2,
                        },
                      }),
                      createNode("paragraph", {
                        props: {
                          text: "Unity Database Group, LLC specializes in database consulting, database management, cloud solutions, data security, performance optimization, reporting and ongoing DBA support.",
                        },
                      }),
                      createNode("list", {
                        props: {
                          items:
                            "Business-first thinking\nPlatform-spanning expertise\nLong-term collaboration",
                        },
                      }),
                    ],
                  }),
                  createNode("image", {
                    props: {
                      src: "/assets/office-3d.jpg",
                      alt: "Unity Database Group modern enterprise headquarters",
                      objectFit: "cover",
                      objectPosition: "center",
                    },
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
      createNode("section", {
        id: "about-mission-sec",
        label: "Mission & Vision",
        children: [
          createNode("container", {
            children: [
              createNode("grid", {
                children: [
                  createNode("card", {
                    props: {
                      title: "Our Mission",
                      description:
                        "To help businesses build reliable, secure, and future-ready data infrastructure through senior technical guidance, transparent communication, and measurable execution.",
                      icon: "layers",
                    },
                  }),
                  createNode("card", {
                    props: {
                      title: "Our Vision",
                      description:
                        "A future where every organization—regardless of size or legacy footprint—can trust its data platform to scale effortlessly, stay resilient, and power confident decisions.",
                      icon: "cloud",
                    },
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
      createNode("unity-tech", { id: "about-tech", label: "Technology Expertise" }),
      createNode("unity-cta", { id: "about-cta", label: "Consultation CTA Banner" }),
    ],
  };
}

export function buildPublicPageDocument(
  slug: string,
  pageId: string,
  title = "Page",
  content = "",
): BuilderDocument | null {
  switch (slug) {
    case "/":
      return buildHomepageDocument(pageId);
    case "/services":
      return buildServicesPageDocument(pageId);
    case "/solutions":
      return buildSolutionsPageDocument(pageId);
    case "/how-we-work":
      return buildHowWeWorkPageDocument(pageId);
    case "/about":
      return buildAboutPageDocument(pageId);
    case "/careers":
      return {
        version: 1,
        pageId,
        children: [
          createNode("unity-page-intro", {
            id: "careers-intro",
            label: "Careers Page Header",
            props: {
              eyebrow: "JOIN OUR TEAM",
              title: "Build the systems businesses rely on.",
              description:
                "Join senior database architects, cloud engineers, and reliability specialists solving high-impact data challenges.",
              ctaLabel: "Apply Now",
              ctaHref: "/careers#apply",
            },
          }),
          createNode("section", {
            id: "careers-openings-sec",
            label: "Open Positions Section",
            styles: { desktop: { paddingTop: "48px", paddingBottom: "48px" } },
            children: [
              createNode("container", {
                id: "careers-openings-container",
                label: "Container",
                styles: { desktop: { maxWidth: "1200px" } },
                children: [
                  createNode("badge", {
                    id: "careers-badge",
                    props: { text: "OPEN POSITIONS" },
                  }),
                  createNode("heading", {
                    id: "careers-heading",
                    props: { text: "Current opportunities at Unity", level: 2 },
                  }),
                  createNode("grid", {
                    id: "careers-grid",
                    label: "Open Roles Grid",
                    styles: {
                      desktop: {
                        display: "grid",
                        gridColumns: "repeat(2, minmax(0, 1fr))",
                        gap: "24px",
                      },
                      mobile: { gridColumns: "1fr" },
                    },
                    children: [
                      createNode("card", {
                        id: "career-role-dba",
                        label: "Senior SQL Server & PostgreSQL DBA",
                        props: {
                          title: "Senior SQL Server & PostgreSQL DBA",
                          description:
                            "Remote (US) · Full-Time — Lead high-availability architecture, query tuning, and 24/7 reliability engineering.",
                        },
                      }),
                      createNode("card", {
                        id: "career-role-cloud",
                        label: "Cloud Database Migration Architect",
                        props: {
                          title: "Cloud Database Migration Architect",
                          description:
                            "Remote / Hybrid · Full-Time — Design zero-downtime migration blueprints to AWS, Azure, and Google Cloud.",
                        },
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
          createNode("unity-cta", {
            id: "careers-cta",
            label: "Consultation CTA Banner",
          }),
        ],
      };
    case "/case-studies":
      return {
        version: 1,
        pageId,
        children: [
          createNode("unity-listing", {
            id: "cases-listing",
            label: "Case Studies Archive",
            props: { kind: "cases" },
          }),
          createNode("unity-cta", { id: "cases-cta", label: "Consultation CTA Banner" }),
        ],
      };
    case "/insights":
      return {
        version: 1,
        pageId,
        children: [
          createNode("unity-listing", {
            id: "insights-listing",
            label: "Insights Archive",
            props: { kind: "blog" },
          }),
          createNode("unity-cta", { id: "insights-cta", label: "Consultation CTA Banner" }),
        ],
      };
    case "/contact":
      return {
        version: 1,
        pageId,
        children: [createNode("unity-contact", { id: "contact-main", label: "Contact Section" })],
      };
    case "/privacy":
      return {
        version: 1,
        pageId,
        children: [
          createNode("unity-legal", {
            id: "privacy-legal",
            label: "Privacy Policy Content",
            props: { terms: false },
          }),
        ],
      };
    case "/terms":
      return {
        version: 1,
        pageId,
        children: [
          createNode("unity-legal", {
            id: "terms-legal",
            label: "Terms of Use Content",
            props: { terms: true },
          }),
        ],
      };
    default:
      if (!title && !content) return null;
      return null;
  }
}
