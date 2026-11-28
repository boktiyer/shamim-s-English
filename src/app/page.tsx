import { Hero } from "@/components/home/hero";
import { CourseCatalog } from "@/components/home/course-catalog";
import { SampleClass } from "@/components/home/sample-class";
import { SampleExam } from "@/components/home/sample-exam";
import { BooksSection } from "@/components/home/books-section";
import { AboutTeacher } from "@/components/home/about-teacher";
import { WhyChoose } from "@/components/home/why-choose";
import { SuccessStories } from "@/components/home/success-stories";
import { StudentAchievements } from "@/components/home/student-achievements";
import { HowToEnroll } from "@/components/home/how-to-enroll";
import { Faq } from "@/components/home/faq";
import { Location } from "@/components/home/location";
import { CtaBanner } from "@/components/home/cta-banner";

export default function HomePage() {
  return (
    <>
      <Hero />
      <CourseCatalog />
      <SampleExam />
      <SampleClass />
      <BooksSection />
      <AboutTeacher />
      <WhyChoose />
      <StudentAchievements />
      <SuccessStories />
      <HowToEnroll />
      <Faq />
      <Location />
      <CtaBanner />
    </>
  );
}
