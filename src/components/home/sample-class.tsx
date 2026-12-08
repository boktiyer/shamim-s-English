import { youtubeId } from "@/lib/site-config";
import { getSiteConfig } from "@/lib/site-settings";
import { Section } from "@/components/layout/section";
import { Reveal } from "@/components/shared/scroll-reveal";

/** Free sample class video. Hidden unless sampleClassYoutubeUrl is set in site-config. */
export async function SampleClass() {
  const siteConfig = await getSiteConfig();
  const id = youtubeId(siteConfig.sampleClassYoutubeUrl);
  if (!id) return null;
  return (
    <Section
      id="sample-class"
      className="bg-muted/40"
      eyebrow="Free sample class"
      title="একটি ক্লাস দেখে নাও"
      description="Watch a real class from Shamim Sir before you enroll."
    >
      <Reveal variant="scale">
        <div className="mx-auto max-w-3xl overflow-hidden rounded-2xl border bg-black shadow-xl">
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${id}?rel=0`}
            title={`Free sample class by ${siteConfig.teacherName}`}
            loading="lazy"
            allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen"
            allowFullScreen
            className="block aspect-video w-full border-0"
          />
        </div>
      </Reveal>
    </Section>
  );
}
