-- ==============================================================================
-- UniCodeTrack AI — Add per-deliverable open/due schedule windows to projects
-- File: 20261202000100_add_project_deliverable_schedules.sql
-- ==============================================================================

ALTER TABLE IF EXISTS public.projects
    ADD COLUMN IF NOT EXISTS deliverable_schedules JSONB;
