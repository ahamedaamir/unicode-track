-- ==============================================================================
-- UniCodeTrack AI — Part 1: Universities, Faculties, User Profiles & FKs
-- File: 20261201000300_relational_hierarchy_and_auth.sql
-- ==============================================================================

-- 1. Universities (One university can have multiple faculties)
CREATE TABLE IF NOT EXISTS public.universities (
    id VARCHAR(100) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    normalized_name VARCHAR(255) NOT NULL UNIQUE,
    location VARCHAR(255),
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

-- 2. Faculties (Each faculty belongs to one university; same university + faculty cannot register twice)
CREATE TABLE IF NOT EXISTS public.faculties (
    id VARCHAR(100) PRIMARY KEY,
    university_id VARCHAR(100) NOT NULL REFERENCES public.universities(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    normalized_name VARCHAR(255) NOT NULL,
    location VARCHAR(255),
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    UNIQUE(university_id, normalized_name)
);
CREATE INDEX IF NOT EXISTS idx_faculties_university ON public.faculties(university_id);

-- 3. User Profiles (Links auth.users -> global unique email, role, faculty, and optional department)
CREATE TABLE IF NOT EXISTS public.user_profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email VARCHAR(255) NOT NULL,
    normalized_email VARCHAR(255) NOT NULL UNIQUE,
    role VARCHAR(20) NOT NULL CHECK (role IN ('admin', 'lecturer', 'student')),
    faculty_id VARCHAR(100) NOT NULL REFERENCES public.faculties(id) ON DELETE CASCADE,
    department_id VARCHAR(50),
    full_name VARCHAR(255),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_user_profiles_faculty ON public.user_profiles(faculty_id);
CREATE INDEX IF NOT EXISTS idx_user_profiles_role ON public.user_profiles(role);

-- 4. Faculty Admins (One-to-one with faculties: One faculty has only one administrator)
CREATE TABLE IF NOT EXISTS public.faculty_admins (
    id UUID PRIMARY KEY REFERENCES public.user_profiles(id) ON DELETE CASCADE,
    faculty_id VARCHAR(100) NOT NULL UNIQUE REFERENCES public.faculties(id) ON DELETE CASCADE,
    university_id VARCHAR(100) NOT NULL REFERENCES public.universities(id) ON DELETE CASCADE,
    email VARCHAR(255) NOT NULL UNIQUE,
    normalized_email VARCHAR(255) NOT NULL UNIQUE,
    full_name VARCHAR(255),
    status VARCHAR(30) DEFAULT 'Verified',
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_faculty_admins_university ON public.faculty_admins(university_id);

-- 5. Add relational foreign keys to academic tables
ALTER TABLE IF EXISTS public.departments
    ADD COLUMN IF NOT EXISTS faculty_id VARCHAR(100) REFERENCES public.faculties(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_departments_faculty ON public.departments(faculty_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_departments_faculty_unique_name
    ON public.departments(faculty_id, LOWER(TRIM(name)))
    WHERE faculty_id IS NOT NULL;

ALTER TABLE IF EXISTS public.courses
    ADD COLUMN IF NOT EXISTS faculty_id VARCHAR(100) REFERENCES public.faculties(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_courses_faculty ON public.courses(faculty_id);

ALTER TABLE IF EXISTS public.lecturers
    ADD COLUMN IF NOT EXISTS auth_user_id UUID UNIQUE REFERENCES public.user_profiles(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS faculty_id VARCHAR(100) REFERENCES public.faculties(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_lecturers_faculty ON public.lecturers(faculty_id);
CREATE INDEX IF NOT EXISTS idx_lecturers_department ON public.lecturers(department_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_lecturers_unique_email
    ON public.lecturers(LOWER(TRIM(email)));

ALTER TABLE IF EXISTS public.students
    ADD COLUMN IF NOT EXISTS auth_user_id UUID UNIQUE REFERENCES public.user_profiles(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS faculty_id VARCHAR(100) REFERENCES public.faculties(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_students_faculty ON public.students(faculty_id);
CREATE INDEX IF NOT EXISTS idx_students_department ON public.students(department_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_students_unique_email
    ON public.students(LOWER(TRIM(email)));

ALTER TABLE IF EXISTS public.projects
    ADD COLUMN IF NOT EXISTS faculty_id VARCHAR(100) REFERENCES public.faculties(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_projects_faculty ON public.projects(faculty_id);

ALTER TABLE IF EXISTS public.quizzes
    ADD COLUMN IF NOT EXISTS faculty_id VARCHAR(100) REFERENCES public.faculties(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS department_id VARCHAR(50);
CREATE INDEX IF NOT EXISTS idx_quizzes_faculty ON public.quizzes(faculty_id);

ALTER TABLE IF EXISTS public.hackathons
    ADD COLUMN IF NOT EXISTS faculty_id VARCHAR(100) REFERENCES public.faculties(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_hackathons_faculty ON public.hackathons(faculty_id);

ALTER TABLE IF EXISTS public.student_notifications
    ADD COLUMN IF NOT EXISTS faculty_id VARCHAR(100) REFERENCES public.faculties(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_student_notifications_faculty ON public.student_notifications(faculty_id);

-- Add department foreign key constraints cleanly (idempotent)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_user_profiles_department'
    ) THEN
        ALTER TABLE public.user_profiles
            ADD CONSTRAINT fk_user_profiles_department
            FOREIGN KEY (department_id) REFERENCES public.departments(id) ON DELETE SET NULL;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_courses_department'
    ) THEN
        ALTER TABLE public.courses
            ADD CONSTRAINT fk_courses_department
            FOREIGN KEY (department_id) REFERENCES public.departments(id) ON DELETE CASCADE;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_lecturers_department'
    ) THEN
        ALTER TABLE public.lecturers
            ADD CONSTRAINT fk_lecturers_department
            FOREIGN KEY (department_id) REFERENCES public.departments(id) ON DELETE RESTRICT;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_students_department'
    ) THEN
        ALTER TABLE public.students
            ADD CONSTRAINT fk_students_department
            FOREIGN KEY (department_id) REFERENCES public.departments(id) ON DELETE RESTRICT;
    END IF;
END $$;

-- 6. Backfill existing auth.users (University / Faculty Admins) and any existing academic rows
DO $$
DECLARE
    u RECORD;
    v_uni_name TEXT;
    v_uni_norm TEXT;
    v_uni_id TEXT;
    v_fac_name TEXT;
    v_fac_norm TEXT;
    v_fac_id TEXT;
    v_email_norm TEXT;
    v_full_name TEXT;
BEGIN
    FOR u IN
        SELECT id, email, raw_user_meta_data, created_at
        FROM auth.users
        WHERE email IS NOT NULL
          AND (
            COALESCE(raw_user_meta_data->>'role', 'admin') = 'admin'
            OR raw_user_meta_data->>'university_name' IS NOT NULL
          )
    LOOP
        v_email_norm := LOWER(TRIM(u.email));
        v_uni_name := COALESCE(NULLIF(TRIM(u.raw_user_meta_data->>'university_name'), ''), 'University');
        v_uni_norm := LOWER(REGEXP_REPLACE(v_uni_name, '\s+', ' ', 'g'));
        v_fac_name := COALESCE(NULLIF(TRIM(u.raw_user_meta_data->>'faculty'), ''), 'Faculty of Technology');
        v_fac_norm := LOWER(REGEXP_REPLACE(v_fac_name, '\s+', ' ', 'g'));
        v_full_name := COALESCE(NULLIF(TRIM(u.raw_user_meta_data->>'full_name'), ''), v_uni_name || ' Administrator');

        SELECT id INTO v_uni_id FROM public.universities WHERE normalized_name = v_uni_norm LIMIT 1;
        IF v_uni_id IS NULL THEN
            v_uni_id := 'uni-' || SUBSTRING(MD5(v_uni_norm) FROM 1 FOR 12);
            INSERT INTO public.universities (id, name, normalized_name, location)
            VALUES (v_uni_id, v_uni_name, v_uni_norm, NULLIF(TRIM(u.raw_user_meta_data->>'location'), ''))
            ON CONFLICT (normalized_name) DO NOTHING;
            SELECT id INTO v_uni_id FROM public.universities WHERE normalized_name = v_uni_norm LIMIT 1;
        END IF;

        SELECT id INTO v_fac_id
        FROM public.faculties
        WHERE university_id = v_uni_id AND normalized_name = v_fac_norm
        LIMIT 1;
        IF v_fac_id IS NULL THEN
            v_fac_id := 'fac-' || SUBSTRING(MD5(v_uni_id || '::' || v_fac_norm) FROM 1 FOR 12);
            INSERT INTO public.faculties (id, university_id, name, normalized_name, location)
            VALUES (v_fac_id, v_uni_id, v_fac_name, v_fac_norm, NULLIF(TRIM(u.raw_user_meta_data->>'location'), ''))
            ON CONFLICT (university_id, normalized_name) DO NOTHING;
            SELECT id INTO v_fac_id
            FROM public.faculties
            WHERE university_id = v_uni_id AND normalized_name = v_fac_norm
            LIMIT 1;
        END IF;

        INSERT INTO public.user_profiles (id, email, normalized_email, role, faculty_id, full_name)
        VALUES (u.id, v_email_norm, v_email_norm, 'admin', v_fac_id, v_full_name)
        ON CONFLICT (id) DO NOTHING;

        INSERT INTO public.faculty_admins (id, faculty_id, university_id, email, normalized_email, full_name)
        VALUES (u.id, v_fac_id, v_uni_id, v_email_norm, v_email_norm, v_full_name)
        ON CONFLICT (faculty_id) DO NOTHING;
    END LOOP;

    UPDATE public.departments d
    SET faculty_id = fa.faculty_id
    FROM public.faculty_admins fa
    WHERE d.faculty_id IS NULL AND LOWER(TRIM(COALESCE(d.admin_email, ''))) = fa.normalized_email;

    UPDATE public.courses c
    SET faculty_id = COALESCE(d.faculty_id, fa.faculty_id)
    FROM public.departments d
    LEFT JOIN public.faculty_admins fa ON TRUE
    WHERE c.faculty_id IS NULL
      AND (c.department_id = d.id OR LOWER(TRIM(COALESCE(c.admin_email, ''))) = fa.normalized_email);

    UPDATE public.lecturers l
    SET faculty_id = COALESCE(d.faculty_id, fa.faculty_id)
    FROM public.departments d
    LEFT JOIN public.faculty_admins fa ON TRUE
    WHERE l.faculty_id IS NULL
      AND (l.department_id = d.id OR LOWER(TRIM(COALESCE(l.admin_email, ''))) = fa.normalized_email);

    UPDATE public.students s
    SET faculty_id = COALESCE(d.faculty_id, fa.faculty_id)
    FROM public.departments d
    LEFT JOIN public.faculty_admins fa ON TRUE
    WHERE s.faculty_id IS NULL
      AND (s.department_id = d.id OR LOWER(TRIM(COALESCE(s.admin_email, ''))) = fa.normalized_email);

    UPDATE public.projects p
    SET faculty_id = fa.faculty_id
    FROM public.faculty_admins fa
    WHERE p.faculty_id IS NULL AND LOWER(TRIM(COALESCE(p.admin_email, ''))) = fa.normalized_email;

    UPDATE public.quizzes q
    SET faculty_id = fa.faculty_id
    FROM public.faculty_admins fa
    WHERE q.faculty_id IS NULL AND LOWER(TRIM(COALESCE(q.admin_email, ''))) = fa.normalized_email;

    UPDATE public.hackathons h
    SET faculty_id = fa.faculty_id
    FROM public.faculty_admins fa
    WHERE h.faculty_id IS NULL AND LOWER(TRIM(COALESCE(h.admin_email, ''))) = fa.normalized_email;

    UPDATE public.student_notifications n
    SET faculty_id = fa.faculty_id
    FROM public.faculty_admins fa
    WHERE n.faculty_id IS NULL AND LOWER(TRIM(COALESCE(n.admin_email, ''))) = fa.normalized_email;
END $$;
