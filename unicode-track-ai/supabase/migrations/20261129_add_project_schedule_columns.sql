-- Lecturer-controlled project availability window.
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS start_at TIMESTAMPTZ;
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS finish_at TIMESTAMPTZ;

-- Preserve existing project end dates when this migration is applied.
UPDATE public.projects
SET finish_at = deadline
WHERE finish_at IS NULL AND deadline IS NOT NULL;
