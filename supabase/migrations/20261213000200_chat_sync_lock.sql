-- Only signed-in users may call the sync functions. They already refused anyone else (auth.uid() is null), but new functions
-- are open to everyone until revoked by name: the default set in lock_tables can't undo that for a single schema.
revoke execute on function public.set_chat_sync(boolean), public.sync_chats(bigint, bigint, boolean, jsonb) from public, anon;
