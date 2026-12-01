-- ==============================================================================
-- UniCodeTrack AI — Migration: Hackathons & Live Student Notifications
-- File: 20261201_add_hackathons_and_notifications.sql
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.hackathons (
    id VARCHAR(100) PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    tagline VARCHAR(500),
    description TEXT,
    theme VARCHAR(255),
    organizer VARCHAR(255),
    organizer_email VARCHAR(255),
    department_id VARCHAR(100),
    target_department VARCHAR(255) DEFAULT 'All Departments',
    target_batch VARCHAR(50) DEFAULT 'All Batches',
    status VARCHAR(30) DEFAULT 'active' CHECK (status IN ('upcoming', 'active', 'judging', 'ended')),
    start_date VARCHAR(50),
    end_date VARCHAR(50),
    registration_deadline VARCHAR(50),
    duration VARCHAR(100),
    prize_pool VARCHAR(255),
    min_team_size INTEGER DEFAULT 1,
    max_team_size INTEGER DEFAULT 4,
    categories JSONB DEFAULT '[]'::jsonb,
    rules JSONB DEFAULT '[]'::jsonb,
    banner_gradient VARCHAR(255),
    teams JSONB DEFAULT '[]'::jsonb,
    admin_email VARCHAR(255),
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.student_notifications (
    id VARCHAR(100) PRIMARY KEY,
    category VARCHAR(30) NOT NULL CHECK (category IN ('quiz', 'project', 'hackathon')),
    item_id VARCHAR(100) NOT NULL,
    title VARCHAR(255) NOT NULL,
    message TEXT NOT NULL,
    course_code VARCHAR(50),
    department_id VARCHAR(100),
    department_name VARCHAR(255),
    batch VARCHAR(50),
    target_url VARCHAR(255) NOT NULL,
    created_by VARCHAR(255),
    admin_email VARCHAR(255),
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    UNIQUE(category, item_id)
);

CREATE INDEX IF NOT EXISTS idx_hackathons_dept_batch ON public.hackathons(department_id, target_batch);
CREATE INDEX IF NOT EXISTS idx_student_notifications_dept_batch ON public.student_notifications(department_id, batch);
CREATE INDEX IF NOT EXISTS idx_student_notifications_created ON public.student_notifications(created_at DESC);

ALTER TABLE public.hackathons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read access to hackathons" ON public.hackathons;
CREATE POLICY "Allow read access to hackathons" ON public.hackathons FOR SELECT USING (true);
DROP POLICY IF EXISTS "Allow manage hackathons" ON public.hackathons;
CREATE POLICY "Allow manage hackathons" ON public.hackathons FOR ALL USING (true);

DROP POLICY IF EXISTS "Allow read access to student_notifications" ON public.student_notifications;
CREATE POLICY "Allow read access to student_notifications" ON public.student_notifications FOR SELECT USING (true);
DROP POLICY IF EXISTS "Allow manage student_notifications" ON public.student_notifications;
CREATE POLICY "Allow manage student_notifications" ON public.student_notifications FOR ALL USING (true);
