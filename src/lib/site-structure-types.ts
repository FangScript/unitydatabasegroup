export type NavItemConfig = {
  id: string;
  label: string;
  href: string;
  visible: boolean;
  displayOrder: number;
  group: "header" | "mega-db" | "mega-cloud" | "mega-ai" | "mega-software" | "mega-growth";
};

export type FooterConfig = {
  companyDescription: string;
  contactEmail: string;
  phone: string;
  address: string;
  copyright: string;
  columns: Array<{
    id: string;
    heading: string;
    links: Array<{ label: string; href: string }>;
  }>;
};

export const DEFAULT_NAV_CONFIG: NavItemConfig[] = [
  { id: "nav-home", label: "Home", href: "/", visible: true, displayOrder: 1, group: "header" },
  {
    id: "nav-services",
    label: "Services",
    href: "/services",
    visible: true,
    displayOrder: 2,
    group: "header",
  },
  {
    id: "nav-cases",
    label: "Case Studies",
    href: "/case-studies",
    visible: true,
    displayOrder: 3,
    group: "header",
  },
  {
    id: "nav-insights",
    label: "Insights",
    href: "/insights",
    visible: true,
    displayOrder: 4,
    group: "header",
  },
  {
    id: "nav-about",
    label: "About",
    href: "/about",
    visible: true,
    displayOrder: 5,
    group: "header",
  },
  {
    id: "nav-training",
    label: "Training",
    href: "/training",
    visible: true,
    displayOrder: 6,
    group: "header",
  },
  {
    id: "nav-careers",
    label: "Careers",
    href: "/careers",
    visible: true,
    displayOrder: 7,
    group: "header",
  },
  {
    id: "nav-contact",
    label: "Contact",
    href: "/contact",
    visible: true,
    displayOrder: 8,
    group: "header",
  },
];

export const DEFAULT_FOOTER_CONFIG: FooterConfig = {
  companyDescription:
    "Database, cloud, AI automation, software engineering, and digital growth services built for reliable business operations.",
  contactEmail: "info@unitydatabasegroup.com",
  phone: "",
  address: "2004 State Room Dr., Stafford, VA 22554",
  copyright: "© 2026 Unity Database Group, LLC. All rights reserved.",
  columns: [
    {
      id: "col-quick",
      heading: "Quick Links",
      links: [
        { label: "Home", href: "/" },
        { label: "Services", href: "/services" },
        { label: "How We Work", href: "/how-we-work" },
        { label: "Case Studies", href: "/case-studies" },
      ],
    },
    {
      id: "col-company",
      heading: "Company",
      links: [
        { label: "About Us", href: "/about" },
        { label: "Training", href: "/training" },
        { label: "Careers", href: "/careers" },
        { label: "Insights", href: "/insights" },
        { label: "Contact", href: "/contact" },
      ],
    },
  ],
};
