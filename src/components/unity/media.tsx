import database from "@/assets/database-cloud.asset.json";
import office from "@/assets/office-building.asset.json";
export const images = { servers: database.url, office: office.url };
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
      width={name === "servers" ? 1472 : 1792}
      height={name === "servers" ? 1104 : 1008}
      className={className}
      {...(priority ? { fetchPriority: "high" as const } : { loading: "lazy" as const })}
    />
  );
}
