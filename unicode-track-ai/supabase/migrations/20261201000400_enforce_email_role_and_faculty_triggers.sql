-- ==============================================================================
-- UniCodeTrack AI — Part 2: Triggers for One-Email-One-Role & Faculty Rules
-- File: 20261201000400_enforce_email_role_and_faculty_triggers.sql
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.enforce_global_unique_email_and_role()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_email TEXT;
    v_existing_role TEXT;
BEGIN
    v_email := LOWER(TRIM(COALESCE(NEW.email, '')));
    IF v_email = '' THEN
        RAISE EXCEPTION 'Email address is required.';
    END IF;
    NEW.email := v_email;

    IF TG_TABLE_NAME = 'faculty_admins' THEN
        NEW.normalized_email := v_email;
        IF EXISTS (SELECT 1 FROM public.lecturers WHERE LOWER(TRIM(email)) = v_email) THEN
            RAISE EXCEPTION 'Email % is already registered as a lecturer. One email = One account = One role.', v_email;
        END IF;
        IF EXISTS (SELECT 1 FROM public.students WHERE LOWER(TRIM(email)) = v_email) THEN
            RAISE EXCEPTION 'Email % is already registered as a student. One email = One account = One role.', v_email;
        END IF;
        SELECT role INTO v_existing_role FROM public.user_profiles WHERE normalized_email = v_email AND id <> NEW.id;
        IF v_existing_role IS NOT NULL THEN
            RAISE EXCEPTION 'Email % is already registered with role %. One email = One account = One role.', v_email, v_existing_role;
        END IF;
    ELSIF TG_TABLE_NAME = 'lecturers' THEN
        IF EXISTS (SELECT 1 FROM public.faculty_admins WHERE normalized_email = v_email) THEN
            RAISE EXCEPTION 'Email % is already registered as a faculty administrator. One email = One account = One role.', v_email;
        END IF;
        IF EXISTS (SELECT 1 FROM public.students WHERE LOWER(TRIM(email)) = v_email) THEN
            RAISE EXCEPTION 'Email % is already registered as a student. One email = One account = One role.', v_email;
        END IF;
        SELECT role INTO v_existing_role
        FROM public.user_profiles
        WHERE normalized_email = v_email AND (NEW.auth_user_id IS NULL OR id <> NEW.auth_user_id);
        IF v_existing_role IS NOT NULL AND v_existing_role <> 'lecturer' THEN
            RAISE EXCEPTION 'Email % is already registered with role %. One email = One account = One role.', v_email, v_existing_role;
        END IF;
    ELSIF TG_TABLE_NAME = 'students' THEN
        IF EXISTS (SELECT 1 FROM public.faculty_admins WHERE normalized_email = v_email) THEN
            RAISE EXCEPTION 'Email % is already registered as a faculty administrator. One email = One account = One role.', v_email;
        END IF;
        IF EXISTS (SELECT 1 FROM public.lecturers WHERE LOWER(TRIM(email)) = v_email) THEN
            RAISE EXCEPTION 'Email % is already registered as a lecturer. One email = One account = One role.', v_email;
        END IF;
        SELECT role INTO v_existing_role
        FROM public.user_profiles
        WHERE normalized_email = v_email AND (NEW.auth_user_id IS NULL OR id <> NEW.auth_user_id);
        IF v_existing_role IS NOT NULL AND v_existing_role <> 'student' THEN
            RAISE EXCEPTION 'Email % is already registered with role %. One email = One account = One role.', v_email, v_existing_role;
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_faculty_admins_unique_email ON public.faculty_admins;
CREATE TRIGGER trg_faculty_admins_unique_email
    BEFORE INSERT OR UPDATE ON public.faculty_admins
    FOR EACH ROW EXECUTE FUNCTION public.enforce_global_unique_email_and_role();

DROP TRIGGER IF EXISTS trg_lecturers_unique_email ON public.lecturers;
CREATE TRIGGER trg_lecturers_unique_email
    BEFORE INSERT OR UPDATE ON public.lecturers
    FOR EACH ROW EXECUTE FUNCTION public.enforce_global_unique_email_and_role();

DROP TRIGGER IF EXISTS trg_students_unique_email ON public.students;
CREATE TRIGGER trg_students_unique_email
    BEFORE INSERT OR UPDATE ON public.students
    FOR EACH ROW EXECUTE FUNCTION public.enforce_global_unique_email_and_role();

CREATE OR REPLACE FUNCTION public.sync_academic_faculty_consistency()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_dept_faculty TEXT;
    v_admin_email TEXT;
BEGIN
    IF TG_TABLE_NAME = 'departments' THEN
        IF NEW.faculty_id IS NULL AND NEW.admin_email IS NOT NULL THEN
            SELECT faculty_id INTO NEW.faculty_id
            FROM public.faculty_admins
            WHERE normalized_email = LOWER(TRIM(NEW.admin_email))
            LIMIT 1;
        END IF;
        IF NEW.faculty_id IS NOT NULL AND (NEW.admin_email IS NULL OR TRIM(NEW.admin_email) = '') THEN
            SELECT email INTO NEW.admin_email
            FROM public.faculty_admins
            WHERE faculty_id = NEW.faculty_id
            LIMIT 1;
        END IF;
        RETURN NEW;
    END IF;

    IF TG_TABLE_NAME IN ('courses', 'lecturers', 'students') THEN
        IF TG_TABLE_NAME IN ('lecturers', 'students') AND NEW.department_id IS NULL THEN
            RAISE EXCEPTION 'Every % must belong to a department in their faculty.', TG_TABLE_NAME;
        END IF;

        IF NEW.department_id IS NOT NULL THEN
            SELECT d.faculty_id, COALESCE(d.admin_email, fa.email)
            INTO v_dept_faculty, v_admin_email
            FROM public.departments d
            LEFT JOIN public.faculty_admins fa ON fa.faculty_id = d.faculty_id
            WHERE d.id = NEW.department_id
            LIMIT 1;

            IF NOT FOUND THEN
                RAISE EXCEPTION 'Department % does not exist.', NEW.department_id;
            END IF;

            IF NEW.faculty_id IS NOT NULL AND v_dept_faculty IS NOT NULL AND NEW.faculty_id <> v_dept_faculty THEN
                RAISE EXCEPTION 'Department % does not belong to faculty %.', NEW.department_id, NEW.faculty_id;
            END IF;

            IF NEW.faculty_id IS NULL THEN
                NEW.faculty_id := v_dept_faculty;
            END IF;
            IF (NEW.admin_email IS NULL OR TRIM(NEW.admin_email) = '') AND v_admin_email IS NOT NULL THEN
                NEW.admin_email := v_admin_email;
            END IF;
        ELSIF NEW.faculty_id IS NULL AND NEW.admin_email IS NOT NULL THEN
            SELECT faculty_id INTO NEW.faculty_id
            FROM public.faculty_admins
            WHERE normalized_email = LOWER(TRIM(NEW.admin_email))
            LIMIT 1;
        END IF;
        RETURN NEW;
    END IF;

    IF NEW.faculty_id IS NULL AND NEW.admin_email IS NOT NULL THEN
        SELECT faculty_id INTO NEW.faculty_id
        FROM public.faculty_admins
        WHERE normalized_email = LOWER(TRIM(NEW.admin_email))
        LIMIT 1;
    END IF;
    IF NEW.faculty_id IS NULL AND NEW.department_id IS NOT NULL THEN
        SELECT faculty_id INTO NEW.faculty_id
        FROM public.departments
        WHERE id = NEW.department_id
        LIMIT 1;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_departments_faculty_sync ON public.departments;
CREATE TRIGGER trg_departments_faculty_sync
    BEFORE INSERT OR UPDATE ON public.departments
    FOR EACH ROW EXECUTE FUNCTION public.sync_academic_faculty_consistency();

DROP TRIGGER IF EXISTS trg_courses_faculty_sync ON public.courses;
CREATE TRIGGER trg_courses_faculty_sync
    BEFORE INSERT OR UPDATE ON public.courses
    FOR EACH ROW EXECUTE FUNCTION public.sync_academic_faculty_consistency();

DROP TRIGGER IF EXISTS trg_lecturers_faculty_sync ON public.lecturers;
CREATE TRIGGER trg_lecturers_faculty_sync
    BEFORE INSERT OR UPDATE ON public.lecturers
    FOR EACH ROW EXECUTE FUNCTION public.sync_academic_faculty_consistency();

DROP TRIGGER IF EXISTS trg_students_faculty_sync ON public.students;
CREATE TRIGGER trg_students_faculty_sync
    BEFORE INSERT OR UPDATE ON public.students
    FOR EACH ROW EXECUTE FUNCTION public.sync_academic_faculty_consistency();

DROP TRIGGER IF EXISTS trg_projects_faculty_sync ON public.projects;
CREATE TRIGGER trg_projects_faculty_sync
    BEFORE INSERT OR UPDATE ON public.projects
    FOR EACH ROW EXECUTE FUNCTION public.sync_academic_faculty_consistency();

DROP TRIGGER IF EXISTS trg_quizzes_faculty_sync ON public.quizzes;
CREATE TRIGGER trg_quizzes_faculty_sync
    BEFORE INSERT OR UPDATE ON public.quizzes
    FOR EACH ROW EXECUTE FUNCTION public.sync_academic_faculty_consistency();

DROP TRIGGER IF EXISTS trg_hackathons_faculty_sync ON public.hackathons;
CREATE TRIGGER trg_hackathons_faculty_sync
    BEFORE INSERT OR UPDATE ON public.hackathons
    FOR EACH ROW EXECUTE FUNCTION public.sync_academic_faculty_consistency();

DROP TRIGGER IF EXISTS trg_student_notifications_faculty_sync ON public.student_notifications;
CREATE TRIGGER trg_student_notifications_faculty_sync
    BEFORE INSERT OR UPDATE ON public.student_notifications
    FOR EACH ROW EXECUTE FUNCTION public.sync_academic_faculty_consistency();
