import Image from "next/image";
import { UserRound } from "lucide-react";
import { cn } from "@/lib/utils";

type TeacherPhotoProps = {
  src?: string;
  alt: string;
  className?: string;
  preload?: boolean;
  /** CSS object-position, e.g. "50% 30%" to keep the face in frame. */
  position?: string;
  sizes?: string;
};

/**
 * Shows the teacher's photo, or a styled placeholder until a real photo
 * is added (set `teacher.photo` in src/data/home.ts).
 */
export function TeacherPhoto({ src, alt, className, preload, position, sizes }: TeacherPhotoProps) {
  return (
    <div
      className={cn(
        "relative overflow-hidden bg-brand-gradient",
        className
      )}
    >
      {src ? (
        <Image
          src={src}
          alt={alt}
          fill
          preload={preload}
          sizes={sizes ?? "(min-width: 1024px) 480px, (min-width: 640px) 448px, 90vw"}
          className="object-cover"
          style={position ? { objectPosition: position } : undefined}
        />
      ) : (
        <div
          role="img"
          aria-label={`${alt} (photo coming soon)`}
          className="flex h-full w-full flex-col items-center justify-end"
        >
          {/* Decorative rings */}
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgb(255_255_255/0.18),transparent_55%)]" />
          <UserRound
            className="relative size-3/4 translate-y-[12%] text-white/25"
            strokeWidth={1}
            aria-hidden
          />
        </div>
      )}
    </div>
  );
}
