-- ==============================================================================
-- UniCodeTrack AI — Migration: Quiz Lobby Fields (Batch, Department, PIN, Joined)
-- File: 20261201_add_quiz_lobby_columns.sql
-- ==============================================================================

ALTER TABLE IF EXISTS public.quizzes ADD COLUMN IF NOT EXISTS batch VARCHAR(20) DEFAULT '1.1';
ALTER TABLE IF EXISTS public.quizzes ADD COLUMN IF NOT EXISTS department_id VARCHAR(100);
ALTER TABLE IF EXISTS public.quizzes ADD COLUMN IF NOT EXISTS join_code VARCHAR(10);
ALTER TABLE IF EXISTS public.quizzes ADD COLUMN IF NOT EXISTS joined_students JSONB DEFAULT '[]'::jsonb;

-- Allow 'waiting' status alongside 'upcoming', 'live', 'finished'
ALTER TABLE IF EXISTS public.quizzes DROP CONSTRAINT IF EXISTS quizzes_status_check;
ALTER TABLE IF EXISTS public.quizzes
  ADD CONSTRAINT quizzes_status_check CHECK (status IN ('upcoming', 'waiting', 'live', 'finished'));

CREATE INDEX IF NOT EXISTS idx_quizzes_batch_dept ON public.quizzes(batch, department_id);
