import { getDisplayCourses, coursesJsonLd } from "@/lib/courses";
import { displayStudentCount } from "@/lib/site-config";
import { JsonLd } from "@/components/shared/json-ld";
import { CourseCategories } from "./course-categories";
import { PopularCourses } from "./popular-courses";

/** Homepage course sections + Course JSON-LD, all from getDisplayCourses(). */
export async function CourseCatalog() {
  const { courses, liveStudentTotal } = await getDisplayCourses();
  return (
    <>
      <CourseCategories courses={courses} />
      <PopularCourses courses={courses} totalStudents={displayStudentCount(liveStudentTotal)} />
      {courses.length > 0 && <JsonLd data={coursesJsonLd(courses)} />}
    </>
  );
}
