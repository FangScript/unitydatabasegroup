export type ViewportMode = "desktop" | "tablet" | "mobile";

export type BuilderCategory = "layout" | "basic" | "advanced" | "unity" | "dynamic";

export type BuilderElementType =
  // Layout
  | "section"
  | "container"
  | "group"
  | "flex"
  | "grid"
  | "columns"
  | "spacer"
  | "divider"
  // Basic
  | "heading"
  | "paragraph"
  | "rich-text"
  | "image"
  | "button"
  | "icon"
  | "video"
  | "link"
  | "badge"
  | "list"
  // Advanced
  | "card"
  | "service-card"
  | "tabs"
  | "accordion"
  | "carousel"
  | "counter"
  | "progress"
  | "pricing"
  | "stats"
  | "timeline"
  // Unity Components
  | "unity-page-intro"
  | "unity-hero"
  | "unity-services"
  | "unity-solutions"
  | "unity-process"
  | "unity-cloud"
  | "unity-security"
  | "unity-tech"
  | "unity-cases"
  | "unity-testimonials"
  | "unity-faq"
  | "unity-cta"
  | "unity-contact"
  | "unity-blog"
  | "unity-listing"
  | "unity-legal"
  // Reusable linked block
  | "reusable-ref";

export type StyleBlock = {
  display?: string;
  flexDirection?: string;
  gridColumns?: string;
  alignItems?: string;
  justifyContent?: string;
  gap?: string;
  rowGap?: string;
  columnGap?: string;
  width?: string;
  maxWidth?: string;
  height?: string;
  minHeight?: string;
  overflow?: string;
  marginTop?: string;
  marginRight?: string;
  marginBottom?: string;
  marginLeft?: string;
  paddingTop?: string;
  paddingRight?: string;
  paddingBottom?: string;
  paddingLeft?: string;
  fontFamily?: string;
  fontSize?: string;
  fontWeight?: string;
  lineHeight?: string;
  letterSpacing?: string;
  textAlign?: string;
  color?: string;
  textDecoration?: string;
  backgroundColor?: string;
  backgroundGradient?: string;
  backgroundImage?: string;
  backgroundPosition?: string;
  backgroundSize?: string;
  borderWidth?: string;
  borderColor?: string;
  borderRadius?: string;
  boxShadow?: string;
  opacity?: string;
  transform?: string;
  zIndex?: string;
  positionMode?: "flow" | "free";
  left?: string;
  top?: string;
  rotation?: string;
  hidden?: boolean;
};

export type AnimationConfig = {
  preset?: "none" | "fade-in" | "fade-up" | "slide-left" | "slide-right" | "scale-in" | "stagger";
  scroll?: "none" | "reveal" | "parallax";
  hover?: "none" | "lift" | "scale" | "glow";
  duration?: number;
  delay?: number;
  easing?: string;
};

export type BuilderNode = {
  id: string;
  type: BuilderElementType;
  label?: string;
  locked?: boolean;
  props: Record<string, string | number | boolean | null>;
  styles?: {
    desktop?: StyleBlock;
    tablet?: StyleBlock;
    mobile?: StyleBlock;
  };
  animation?: AnimationConfig;
  children?: BuilderNode[];
};

export type BuilderDocument = {
  version: number;
  pageId: string;
  children: BuilderNode[];
};
