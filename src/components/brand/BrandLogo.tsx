import Image from "next/image";

export default function BrandLogo({
  size = 40,
  className = "",
  priority = false,
}: {
  size?: number;
  className?: string;
  priority?: boolean;
}) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white p-1 shadow-sm ${className}`}
      style={{ width: size, height: size }}
    >
      <Image
        src="/logo.png"
        alt="Relybricks Property Management"
        width={size}
        height={size}
        className="h-full w-full object-contain"
        priority={priority}
      />
    </span>
  );
}
