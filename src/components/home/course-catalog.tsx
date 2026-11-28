import { getDisplayCourses, coursesJsonLd } from "@/lib/courses";
import { JsonLd } from "@/components/shared/json-ld";
import { CourseCategories } from "./course-categories";
import { PopularCourses } from "./popular-courses";

/** Homepage course sections + Course JSON-LD, all from getDisplayCourses(). */
export async function CourseCatalog() {
  const { courses, totalStudents } = await getDisplayCourses();
  return (
    <>
      <CourseCategories courses={courses} />
      <PopularCourses courses={courses} totalStudents={totalStudents} />
      {courses.length > 0 && <JsonLd data={coursesJsonLd(courses)} />}
    </>
  );
}
