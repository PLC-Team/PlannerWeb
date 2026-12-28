-- Remove Brain Break / Play Game data and schema completely

DELETE FROM public.activity_logs
WHERE action = 'COMPLETED_GAME';

DROP TABLE IF EXISTS public.user_badges CASCADE;
DROP TABLE IF EXISTS public.user_daily_games CASCADE;
DROP TABLE IF EXISTS public.user_game_stats CASCADE;
