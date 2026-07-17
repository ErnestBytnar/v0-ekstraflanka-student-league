-- EkstraFlanka: check_ins table migration
-- Run this in your Supabase SQL editor if the migration tool times out.
--
-- Adds 60-minute live check-ins for the interactive spot map.
-- Users check in at a spot, their nickname shows as a live marker for 1 hour.

CREATE TABLE IF NOT EXISTS public.check_ins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  spot_id UUID NOT NULL REFERENCES public.spots(id) ON DELETE CASCADE,
  nickname TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  expires_at TIMESTAMP WITH TIME ZONE DEFAULT (now() + INTERVAL '60 minutes'),
  CONSTRAINT unique_active_checkin UNIQUE (user_id, spot_id)
);

CREATE INDEX IF NOT EXISTS idx_check_ins_spot_active ON public.check_ins(spot_id, expires_at);
CREATE INDEX IF NOT EXISTS idx_check_ins_user ON public.check_ins(user_id);

ALTER TABLE public.check_ins ENABLE ROW LEVEL SECURITY;

-- Anyone can see who is currently checked in (public read of active rows)
CREATE POLICY "check_ins_select_all" ON public.check_ins
  FOR SELECT USING (expires_at > now());

-- Authenticated users can check in as themselves
CREATE POLICY "check_ins_insert_own" ON public.check_ins
  FOR INSERT WITH CHECK (auth.uid() = user_id);

-- Users can check out (delete their own check-in)
CREATE POLICY "check_ins_delete_own" ON public.check_ins
  FOR DELETE USING (auth.uid() = user_id);

-- Users can refresh their own check-in TTL
CREATE POLICY "check_ins_update_own" ON public.check_ins
  FOR UPDATE USING (auth.uid() = user_id);

-- Also ensure spots table has created_by column (needed for user spot submissions)
ALTER TABLE public.spots ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES auth.users(id);
