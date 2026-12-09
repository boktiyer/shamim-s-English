import { achievements } from "@/data/achievements";
import { Section } from "@/components/layout/section";
import { AchievementGallery } from "./achievement-gallery";

/**
 * Photo gallery of student results and awards with a fullscreen lightbox.
 * Layout: first photo large (2x2), the rest in a square grid.
 */
export function StudentAchievements() {
  if (!achievements.length) return null;

  return (
    <Section
      id="achievements"
      eyebrow="Student Achievements"
      title="Our students, our pride"
      description="Real results from Shamim's English students: top ranks, outstanding scores and award-winning effort."
    >
      <AchievementGallery items={achievements} />
    </Section>
  );
}
