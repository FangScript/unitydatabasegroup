export const images = {
  servers: "/assets/enterprise-servers.jpg",
  office: "/assets/enterprise-architecture.jpg",
};

export const serviceAssets: Record<string, { src: string; alt: string }> = {
  "database-performance": {
    src: "/assets/service-performance.jpg",
    alt: "3D lavender database cylinders with performance speedometer and optimization rings",
  },
  "data-security": {
    src: "/assets/service-security.jpg",
    alt: "3D database cylinders protected by a translucent purple glass shield and padlock",
  },
  "reporting-insights": {
    src: "/assets/service-insights.jpg",
    alt: "3D floating analytics dashboard with lavender bar charts and line graphs",
  },
  "cloud-readiness": {
    src: "/assets/service-cloud.jpg",
    alt: "3D lavender cloud connected to database cylinders with data transfer arrows",
  },
  "ongoing-dba-support": {
    src: "/assets/service-support.jpg",
    alt: "3D server rack with monitoring laptop, support headset, and maintenance gear",
  },
};

export const processAssets: Record<string, { src: string; alt: string }> = {
  Discover: {
    src: "/assets/process-discover.jpg",
    alt: "3D lavender magnifying glass illustration on a circular pedestal",
  },
  Plan: {
    src: "/assets/process-plan.jpg",
    alt: "3D lavender clipboard and roadmap illustration on a circular pedestal",
  },
  Deliver: {
    src: "/assets/process-deliver.jpg",
    alt: "3D lavender precision gears and infrastructure layers on a circular pedestal",
  },
  Support: {
    src: "/assets/process-support.jpg",
    alt: "3D lavender support headset illustration on a circular pedestal",
  },
};

export function DemoImage({
  name,
  alt,
  className = "",
  priority = false,
}: {
  name: string;
  alt: string;
  className?: string;
  priority?: boolean;
}) {
  return (
    <img
      src={name === "servers" ? images.servers : name === "office" ? images.office : name}
      alt={alt}
      width={name === "servers" ? 1536 : 1408}
      height={name === "servers" ? 1024 : 768}
      className={className}
      {...(priority ? { fetchPriority: "high" as const } : { loading: "lazy" as const })}
    />
  );
}
