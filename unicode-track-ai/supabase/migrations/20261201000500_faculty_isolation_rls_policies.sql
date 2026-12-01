-- ==============================================================================
-- UniCodeTrack AI — Part 3: Faculty Isolation RLS Policies (Rule 6)
-- File: 20261201000500_faculty_isolation_rls_policies.sql
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.current_user_faculty_id()
RETURNS VARCHAR(100)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT faculty_id
    FROM public.user_profiles
    WHERE id = auth.uid() AND is_active = TRUE
    LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT role::text
    FROM public.user_profiles
    WHERE id = auth.uid() AND is_active = TRUE
    LIMIT 1;
$$;

ALTER TABLE public.universities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.faculties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.faculty_admins ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read own university" ON public.universities;
CREATE POLICY "Allow read own university" ON public.universities
    FOR SELECT USING (
        auth.role() = 'service_role'
        OR id IN (SELECT university_id FROM public.faculties WHERE id = public.current_user_faculty_id())
    );

DROP POLICY IF EXISTS "Allow read own faculty" ON public.faculties;
CREATE POLICY "Allow read own faculty" ON public.faculties
    FOR SELECT USING (
        auth.role() = 'service_role'
        OR id = public.current_user_faculty_id()
    );

DROP POLICY IF EXISTS "Allow read own profile" ON public.user_profiles;
CREATE POLICY "Allow read own profile" ON public.user_profiles
    FOR SELECT USING (
        auth.role() = 'service_role'
        OR id = auth.uid()
        OR (faculty_id = public.current_user_faculty_id() AND public.current_user_role() = 'admin')
    );

DROP POLICY IF EXISTS "Allow read own faculty admin" ON public.faculty_admins;
CREATE POLICY "Allow read own faculty admin" ON public.faculty_admins
    FOR SELECT USING (
        auth.role() = 'service_role'
        OR faculty_id = public.current_user_faculty_id()
    );

DROP POLICY IF EXISTS "Allow public read access to departments" ON public.departments;
DROP POLICY IF EXISTS "Allow authenticated manage departments" ON public.departments;
CREATE POLICY "Faculty isolation departments select" ON public.departments
    FOR SELECT USING (auth.role() = 'service_role' OR faculty_id = public.current_user_faculty_id());
CREATE POLICY "Faculty isolation departments manage" ON public.departments
    FOR ALL USING (
        auth.role() = 'service_role'
        OR (faculty_id = public.current_user_faculty_id() AND public.current_user_role() = 'admin')
    );

DROP POLICY IF EXISTS "Allow public read access to courses" ON public.courses;
DROP POLICY IF EXISTS "Allow authenticated manage courses" ON public.courses;
CREATE POLICY "Faculty isolation courses select" ON public.courses
    FOR SELECT USING (auth.role() = 'service_role' OR faculty_id = public.current_user_faculty_id());
CREATE POLICY "Faculty isolation courses manage" ON public.courses
    FOR ALL USING (
        auth.role() = 'service_role'
        OR (faculty_id = public.current_user_faculty_id() AND public.current_user_role() = 'admin')
    );

DROP POLICY IF EXISTS "Allow public read access to lecturers" ON public.lecturers;
DROP POLICY IF EXISTS "Allow authenticated manage lecturers" ON public.lecturers;
CREATE POLICY "Faculty isolation lecturers select" ON public.lecturers
    FOR SELECT USING (auth.role() = 'service_role' OR faculty_id = public.current_user_faculty_id());
CREATE POLICY "Faculty isolation lecturers manage" ON public.lecturers
    FOR ALL USING (
        auth.role() = 'service_role'
        OR (faculty_id = public.current_user_faculty_id() AND public.current_user_role() = 'admin')
    );

DROP POLICY IF EXISTS "Allow authenticated read students" ON public.students;
DROP POLICY IF EXISTS "Allow authenticated manage students" ON public.students;
CREATE POLICY "Faculty isolation students select" ON public.students
    FOR SELECT USING (auth.role() = 'service_role' OR faculty_id = public.current_user_faculty_id());
CREATE POLICY "Faculty isolation students manage" ON public.students
    FOR ALL USING (
        auth.role() = 'service_role'
        OR (faculty_id = public.current_user_faculty_id() AND public.current_user_role() = 'admin')
    );

DROP POLICY IF EXISTS "Allow read access to projects" ON public.projects;
DROP POLICY IF EXISTS "Allow manage projects" ON public.projects;
CREATE POLICY "Faculty isolation projects select" ON public.projects
    FOR SELECT USING (auth.role() = 'service_role' OR faculty_id = public.current_user_faculty_id());
CREATE POLICY "Faculty isolation projects manage" ON public.projects
    FOR ALL USING (
        auth.role() = 'service_role'
        OR (faculty_id = public.current_user_faculty_id() AND public.current_user_role() IN ('admin', 'lecturer'))
    );

DROP POLICY IF EXISTS "Allow read access to quizzes" ON public.quizzes;
DROP POLICY IF EXISTS "Allow manage quizzes" ON public.quizzes;
CREATE POLICY "Faculty isolation quizzes select" ON public.quizzes
    FOR SELECT USING (auth.role() = 'service_role' OR faculty_id = public.current_user_faculty_id());
CREATE POLICY "Faculty isolation quizzes manage" ON public.quizzes
    FOR ALL USING (
        auth.role() = 'service_role'
        OR (faculty_id = public.current_user_faculty_id() AND public.current_user_role() IN ('admin', 'lecturer'))
    );

DROP POLICY IF EXISTS "Allow read access to hackathons" ON public.hackathons;
DROP POLICY IF EXISTS "Allow manage hackathons" ON public.hackathons;
CREATE POLICY "Faculty isolation hackathons select" ON public.hackathons
    FOR SELECT USING (auth.role() = 'service_role' OR faculty_id = public.current_user_faculty_id());
CREATE POLICY "Faculty isolation hackathons manage" ON public.hackathons
    FOR ALL USING (
        auth.role() = 'service_role'
        OR (faculty_id = public.current_user_faculty_id() AND public.current_user_role() IN ('admin', 'lecturer'))
    );

DROP POLICY IF EXISTS "Allow read access to student_notifications" ON public.student_notifications;
DROP POLICY IF EXISTS "Allow manage student_notifications" ON public.student_notifications;
CREATE POLICY "Faculty isolation notifications select" ON public.student_notifications
    FOR SELECT USING (auth.role() = 'service_role' OR faculty_id = public.current_user_faculty_id());
CREATE POLICY "Faculty isolation notifications manage" ON public.student_notifications
    FOR ALL USING (
        auth.role() = 'service_role'
        OR (faculty_id = public.current_user_faculty_id() AND public.current_user_role() IN ('admin', 'lecturer'))
    );
