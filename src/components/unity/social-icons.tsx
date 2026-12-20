import { Facebook, Github, Globe2, Instagram, Linkedin, Send, Youtube } from "lucide-react";

export const SOCIAL_ICON_OPTIONS = [
  { value: "linkedin", label: "LinkedIn" },
  { value: "twitter", label: "X (Twitter)" },
  { value: "instagram", label: "Instagram" },
  { value: "facebook", label: "Facebook" },
  { value: "youtube", label: "YouTube" },
  { value: "tiktok", label: "TikTok" },
  { value: "github", label: "GitHub" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "telegram", label: "Telegram" },
  { value: "globe", label: "Website / Other" },
] as const;

export type SocialIconKey = (typeof SOCIAL_ICON_OPTIONS)[number]["value"];

export function inferSocialIcon(label: string, explicitIcon?: string): SocialIconKey {
  if (explicitIcon && SOCIAL_ICON_OPTIONS.some((o) => o.value === explicitIcon)) {
    return explicitIcon as SocialIconKey;
  }
  const lbl = label.toLowerCase();
  if (lbl.includes("linkedin")) return "linkedin";
  if (lbl.includes("twitter") || lbl === "x" || lbl.includes("x (")) return "twitter";
  if (lbl.includes("instagram") || lbl.includes("insta")) return "instagram";
  if (lbl.includes("facebook") || lbl === "fb") return "facebook";
  if (lbl.includes("youtube") || lbl === "yt") return "youtube";
  if (lbl.includes("tiktok")) return "tiktok";
  if (lbl.includes("github")) return "github";
  if (lbl.includes("whatsapp")) return "whatsapp";
  if (lbl.includes("telegram")) return "telegram";
  return "globe";
}

export function SocialIcon({
  label,
  icon,
  size = 17,
}: {
  label: string;
  icon?: string | undefined;
  size?: number;
}) {
  const key = inferSocialIcon(label, icon);
  switch (key) {
    case "linkedin":
      return <Linkedin size={size} />;
    case "twitter":
      return (
        <svg
          viewBox="0 0 24 24"
          width={size - 2}
          height={size - 2}
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      );
    case "instagram":
      return <Instagram size={size} />;
    case "facebook":
      return <Facebook size={size} />;
    case "youtube":
      return <Youtube size={size} />;
    case "github":
      return <Github size={size} />;
    case "telegram":
      return <Send size={size - 1} />;
    case "tiktok":
      return (
        <svg
          viewBox="0 0 24 24"
          width={size - 1}
          height={size - 1}
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1v-3.5a6.37 6.37 0 0 0-.79-.05A6.34 6.34 0 0 0 3.15 15a6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.34-6.34V8.8a8.18 8.18 0 0 0 4.76 1.52v-3.4a4.85 4.85 0 0 1-1-.23z" />
        </svg>
      );
    case "whatsapp":
      return (
        <svg
          viewBox="0 0 24 24"
          width={size - 1}
          height={size - 1}
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M12.04 2a9.93 9.93 0 0 0-8.5 15.05L2 22l5.1-1.34A9.93 9.93 0 1 0 12.04 2zm5.8 14.08c-.24.68-1.4 1.3-1.94 1.38-.5.08-1.14.11-1.84-.11-.43-.14-.98-.32-1.69-.62-2.97-1.28-4.91-4.27-5.06-4.47-.15-.2-1.2-1.6-1.2-3.05 0-1.45.76-2.16 1.03-2.46.27-.3.59-.37.79-.37h.57c.18 0 .43-.07.67.51.24.59.84 2.04.91 2.19.08.15.13.32.02.52-.1.2-.15.32-.3.5-.15.17-.31.39-.45.52-.15.15-.3.31-.13.61.18.3.78 1.29 1.67 2.08 1.15 1.03 2.12 1.35 2.42 1.5.3.15.48.13.66-.08.18-.2.75-.88.95-1.18.2-.3.4-.25.67-.15.27.1 1.74.82 2.04.97.3.15.5.22.57.34.08.13.08.73-.16 1.41z" />
        </svg>
      );
    default:
      return <Globe2 size={size} />;
  }
}
