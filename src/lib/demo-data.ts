export const services = [
  {
    slug: "database-performance",
    title: "Database Performance",
    short: "Faster queries. Stronger foundations.",
    description:
      "Identify and resolve bottlenecks, optimize queries and ensure highly reliable databases.",
    icon: "database",
    category: "Database",
    benefits: [
      "Reduce query latency and eliminate bottlenecks",
      "Improve reliability at every level",
      "Make the most of your existing infrastructure",
    ],
  },
  {
    slug: "data-security",
    title: "Data Security",
    short: "Confidence in every layer of your data.",
    description:
      "Strengthen data protection, access control and compliance with industry best practices.",
    icon: "shield",
    category: "Security",
    benefits: [
      "Protect business-critical information",
      "Strengthen access controls and encryption",
      "Build a practical compliance roadmap",
    ],
  },
  {
    slug: "reporting-insights",
    title: "Reporting & Insights",
    short: "Clearer data. Smarter decisions.",
    description:
      "Turn data into clear, actionable insights with reliable reporting and analytics solutions.",
    icon: "chart",
    category: "Analytics",
    benefits: [
      "Connect fragmented data sources",
      "Create reporting your teams can trust",
      "Turn insights into informed business decisions",
    ],
  },
  {
    slug: "cloud-readiness",
    title: "Cloud Readiness",
    short: "Your next chapter starts in the cloud.",
    description:
      "Assess, plan and execute cloud migration for greater scalability, availability and cost efficiency.",
    icon: "cloud",
    category: "Cloud",
    benefits: [
      "Understand your cloud migration readiness",
      "Plan a secure, predictable transition",
      "Scale your infrastructure with confidence",
    ],
  },
  {
    slug: "ongoing-dba-support",
    title: "Ongoing DBA Support",
    short: "Always looking ahead. Always supporting you.",
    description:
      "Reliable, proactive database management to keep your systems running at their best.",
    icon: "support",
    category: "Support",
    benefits: [
      "Proactive monitoring and maintenance",
      "Expert guidance when you need it",
      "A long-term partner for database health",
    ],
  },
];
export const solutions = [
  {
    slug: "database-management",
    title: "Database Management",
    description: "Keep your critical systems healthy, available and ready for growth.",
    icon: "database",
  },
  {
    slug: "cloud-migration",
    title: "Cloud Migration",
    description: "Move to the cloud with a clear strategy and a carefully managed transition.",
    icon: "cloud",
  },
  {
    slug: "data-security",
    title: "Data Security",
    description: "Protect your most valuable asset with security built into every layer.",
    icon: "shield",
  },
  {
    slug: "database-modernization",
    title: "Database Modernization",
    description: "Transform legacy systems into a flexible, future-ready data platform.",
    icon: "layers",
  },
  {
    slug: "performance-optimization",
    title: "Performance Optimization",
    description: "Remove operational friction and unlock the potential of your infrastructure.",
    icon: "chart",
  },
  {
    slug: "business-intelligence",
    title: "Business Intelligence",
    description: "Give your teams the clarity to make better, faster business decisions.",
    icon: "chart",
  },
];
export type Collection =
  | "pages"
  | "services"
  | "testimonials"
  | "partners"
  | "case-studies"
  | "blog-posts"
  | "media"
  | "knowledge"
  | "leads"
  | "users";
export type DemoRecord = {
  id: string;
  title: string;
  subtitle: string;
  category: string;
  status: string;
  content: string;
  date: string;
  image: string;
  email: string;
  role: string;
  source: string;
};
export const record = (id: string, title: string, extra: Partial<DemoRecord> = {}): DemoRecord => ({
  id,
  title,
  subtitle: "",
  category: "",
  status: "Published",
  content: "",
  date: "Dec 6, 2026",
  image: "",
  email: "",
  role: "",
  source: "",
  ...extra,
});
export const caseStudies = [
  record("healthcare-modernization", "Database Modernization for a Healthcare Provider", {
    category: "Healthcare",
    subtitle: "A healthier foundation for critical care.",
    content:
      "A sample healthcare organization needed to modernize a fragmented data environment. Our demonstration engagement brings together a resilient database architecture, optimized queries and a carefully planned migration.",
    image: "office",
  }),
  record("financial-data-security", "A More Secure Data Platform for Financial Services", {
    category: "Financial Services",
    subtitle: "Confidence built into every transaction.",
    content:
      "This fictional engagement illustrates a comprehensive database security assessment, improved access governance and a practical roadmap for protecting sensitive financial data.",
    image: "servers",
  }),
  record("retail-cloud-migration", "Cloud-Ready Growth for an Expanding Retail Business", {
    category: "Retail",
    subtitle: "Built to scale with every new opportunity.",
    content:
      "In this sample project, a growing retailer transitions from aging on-premises infrastructure to a flexible cloud environment with improved reporting and reliable performance.",
    image: "office",
  }),
];
export const blogPosts = [
  record("database-performance-issues", "5 Database Performance Issues and How to Fix Them", {
    category: "Database Performance",
    subtitle: "Small changes. Meaningful improvements.",
    content:
      "A healthy database is the foundation of a reliable application. Yet as workloads grow, performance problems can appear in unexpected places. In this demonstration article, we explore a practical approach to identifying and resolving common bottlenecks.",
    image: "servers",
    role: "Unity Editorial Team",
  }),
  record("database-security-guide", "A Practical Guide to Database Security in 2026", {
    category: "Data Security",
    subtitle: "Security starts with the foundations.",
    content:
      "Protecting your data takes more than a single tool. It starts with understanding your environment, limiting unnecessary access and developing a proactive approach to monitoring and recovery.",
    image: "office",
    role: "Unity Editorial Team",
  }),
  record("cloud-readiness-checklist", "Is Your Business Ready for the Cloud?", {
    category: "Cloud",
    subtitle: "A clearer path to your next chapter.",
    content:
      "Cloud adoption is a business decision as much as a technology decision. Before you migrate, review your workloads, governance requirements and the outcomes that matter most to your organization.",
    image: "servers",
    status: "Published",
    role: "Unity Editorial Team",
  }),
];
export const testimonials = [
  record("michael", "Michael Reynolds", {
    subtitle: "CTO, Delta Logistics",
    category: "Delta Logistics",
    content:
      "Unity helped us reduce database query times by 78% and improve our overall system stability. Their team is responsive, knowledgeable, and truly focused on business outcomes.",
    image: "michael",
  }),
  record("emily", "Emily Carter", {
    subtitle: "IT Director, Nova Health",
    category: "Nova Health",
    content:
      "A knowledgeable and responsive team. The cloud migration was smooth and seamless, and we finally have a foundation that can grow with us.",
    image: "emily",
  }),
  record("robert", "Robert Ellis", {
    subtitle: "VP of Technology, FinCore",
    category: "FinCore",
    content:
      "The assessment gave our team a clear, actionable roadmap. We know where to focus and how to strengthen our critical data systems.",
    image: "robert",
  }),
];
export const knowledge = [
  record("services", "What services does Unity offer?", {
    content:
      "Unity offers database performance optimization, data security, reporting and insights, cloud readiness, and ongoing DBA support. Explore our Services page to learn more.",
  }),
  record("platforms", "Which database platforms do you support?", {
    content:
      "We work with Microsoft SQL Server, Oracle, PostgreSQL, MySQL, AWS, Microsoft Azure and Google Cloud.",
  }),
  record("support", "Do you provide ongoing DBA support?", {
    content:
      "Yes! Our ongoing DBA support includes proactive monitoring, maintenance, troubleshooting and expert guidance for your database environment.",
  }),
  record("consultation", "How can I request a consultation?", {
    content:
      "Visit our Contact page and tell us about your data challenges. This frontend demo does not send messages to a real team.",
  }),
];
export function initialCollections(): Record<Collection, DemoRecord[]> {
  return {
    pages: [
      {
        title: "Home",
        slug: "/",
        image: "/assets/hero-premium.png",
        content:
          "Expert database and cloud consulting services that improve performance, strengthen security, and prepare your business for what’s next.",
      },
      {
        title: "Services",
        slug: "/services",
        image: "/assets/service-performance.jpg",
        content:
          "Comprehensive database and cloud services, built around the outcomes that matter to your business.",
      },
      {
        title: "Solutions",
        slug: "/solutions",
        image: "/assets/service-cloud.jpg",
        content:
          "Turn complex data challenges into practical solutions that help your business perform, protect and grow.",
      },
      {
        title: "About Us",
        slug: "/about",
        image: "office",
        content:
          "We bring people, technology and purpose together to help businesses unlock the full potential of their data.",
      },
      {
        title: "Case Studies",
        slug: "/case-studies",
        image: "servers",
        content: "Explore how a thoughtful approach to data can transform business outcomes.",
      },
      {
        title: "Insights",
        slug: "/insights",
        image: "/assets/service-insights.jpg",
        content:
          "Explore our perspectives on database performance, security, cloud strategy and the possibilities ahead.",
      },
      {
        title: "Contact",
        slug: "/contact",
        image: "office",
        content: "Tell us about your data challenges. We’ll help you find a clearer path forward.",
      },
      {
        title: "Privacy Policy",
        slug: "/privacy",
        image: "servers",
        content: "Privacy policy and data handling practices for Unity Database Group, LLC.",
      },
      {
        title: "Terms of Use",
        slug: "/terms",
        image: "servers",
        content: "Terms of use for the Unity Database Group, LLC website and services.",
      },
    ].map((p, i) =>
      record(String(i), p.title, {
        subtitle: p.slug,
        content: p.content,
        image: p.image,
      }),
    ),
    services: services.map((s) =>
      record(s.slug, s.title, {
        subtitle: s.short,
        content: s.description,
        category: s.category,
        image: "servers",
      }),
    ),
    testimonials,
    partners: [
      "Microsoft Azure",
      "AWS",
      "Google Cloud",
      "Oracle",
      "Microsoft SQL Server",
      "PostgreSQL",
      "MySQL",
    ].map((s, i) =>
      record(String(i), s, {
        category: "Technology platform",
        content: "Platform expertise demonstration; no partnership affiliation is claimed.",
      }),
    ),
    "case-studies": caseStudies,
    "blog-posts": blogPosts,
    media: [
      record("office", "Enterprise headquarters", {
        image: "office",
        category: "Image",
        subtitle: "office-building.png",
      }),
      record("servers", "Database & cloud infrastructure", {
        image: "servers",
        category: "Image",
        subtitle: "database-cloud.png",
      }),
    ],
    knowledge,
    leads: [
      record("james", "James Carter", {
        subtitle: "Delta Logistics",
        category: "Database Performance",
        email: "james@example.com",
        source: "Website Form",
        status: "New",
        content:
          "We are exploring ways to improve database performance across our logistics platform.",
      }),
      record("sarah", "Sarah Mitchell", {
        subtitle: "Nova Health",
        category: "Cloud Readiness",
        email: "sarah@example.com",
        source: "AI Chatbot",
        status: "Contacted",
        content: "We would like to discuss migrating our reporting environment to the cloud.",
      }),
      record("robert", "Robert Ellis", {
        subtitle: "FinCore Solutions",
        category: "Data Security",
        email: "robert@example.com",
        source: "Consultation",
        status: "Qualified",
        content: "Looking for an assessment of database security and access policies.",
      }),
    ],
    users: [
      record("admin", "Alex Morgan", {
        email: "admin@example.com",
        role: "Super Admin",
        status: "Active",
        subtitle: "Unity Database Group",
      }),
      record("editor", "Emma Wilson", {
        email: "editor@example.com",
        role: "Editor",
        status: "Active",
        subtitle: "Content team",
      }),
    ],
  };
}
export function filterRecords(
  rows: DemoRecord[],
  query = "",
  status = "All",
  category = "All",
): DemoRecord[] {
  return rows.filter(
    (r) =>
      `${r.title} ${r.subtitle} ${r.category} ${r.email} ${r.source}`
        .toLowerCase()
        .includes(query.toLowerCase()) &&
      (status === "All" || r.status === status) &&
      (category === "All" || r.category === category),
  );
}
export function demoAnswer(question: string, entries: DemoRecord[]): string {
  const q = question.toLowerCase();
  const match = entries
    .filter((e) => e.status === "Published")
    .find(
      (e) =>
        e.title.toLowerCase() === q ||
        (q.includes("platform") && e.id === "platforms") ||
        ((q.includes("support") || q.includes("dba")) && e.id === "support") ||
        ((q.includes("consult") || q.includes("contact")) && e.id === "consultation") ||
        ((q.includes("service") || q.includes("offer")) && e.id === "services"),
    );
  return (
    match?.content ??
    "I can help with our services, supported platforms, DBA support and requesting a consultation. Try a suggested question below. This is a demonstration assistant."
  );
}
export type SiteSettingsData = {
  companyName: string;
  tagline: string;
  contactEmail: string;
  phone: string;
  address: string;
  seoTitle: string;
  seoDescription: string;
  chatbotGreeting: string;
};

export const DEFAULT_SITE_SETTINGS: SiteSettingsData = {
  companyName: "Unity Database Group, LLC",
  tagline: "Unified Data. Unlimited Possibilities.",
  contactEmail: "hello@unity.example",
  phone: "Contact details to be confirmed",
  address: "2004 State Room Dr., Stafford, VA 22554",
  seoTitle: "Database & Cloud Consulting | Unity Database Group, LLC",
  seoDescription: "Expert database and cloud consulting for a stronger, future-ready business.",
  chatbotGreeting:
    "Hello! Welcome to Unity. How can I help you with your database and cloud challenges today?",
};

export function stripHtml(input: string): string {
  return input
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isHtmlContent(input: string): boolean {
  return /<[a-z][\s\S]*>/i.test(input);
}

export function validateInquiry(name: string, email: string, message: string): string {
  if (!name.trim()) return "Please enter your name.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "Please enter a valid email address.";
  if (!message.trim()) return "Please tell us a little about your project.";
  return "";
}
