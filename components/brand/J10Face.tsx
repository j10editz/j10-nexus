import Image from "next/image";

/** The mascot's face at icon size. Use it wherever the interface means "the AI". */
export default function J10Face({
  size = 24,
  mood = "friendly",
  label = "",
  className = "",
}: {
  size?: number;
  mood?: "friendly" | "focused" | "excited";
  label?: string;
  className?: string;
}) {
  return (
    <Image
      src={`/brand/j10-expression-${mood}.png`}
      alt={label}
      aria-hidden={label ? undefined : true}
      width={size}
      height={size}
      className={`shrink-0 object-contain ${className}`}
      style={{ width: size, height: size }}
    />
  );
}
