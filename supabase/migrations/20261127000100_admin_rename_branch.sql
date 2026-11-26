-- =============================================================================
-- רבעיות השושלת — 05: rename branches from the admin screen (master only)
-- =============================================================================

create or replace function public.admin_rename_branch(p_branch smallint, p_name text, p_short text)
returns void
language plpgsql security definer set search_path = public as $$
declare me participants; v_name text := btrim(coalesce(p_name, '')); v_short text := btrim(coalesce(p_short, ''));
begin
  select * into me from _require_master();
  -- short is shown on badges/TV/table chips, so keep it tight
  if char_length(v_name) not between 1 and 60 or char_length(v_short) not between 1 and 12 then
    raise exception 'BRANCH_NAME';
  end if;
  update branches set name = v_name, short = v_short where id = p_branch;
  if not found then raise exception 'BRANCH_NOT_FOUND'; end if;
  insert into audit_log(actor, action)
  values (me.first_name || ' ' || me.last_name, 'שינה/תה שם של פלג ' || p_branch || ' ל-' || v_short || ' (' || v_name || ')');
end $$;

-- New functions are executable by PUBLIC by default; match the deny-by-default model of 03_security
revoke execute on function public.admin_rename_branch(smallint, text, text) from public, anon;
grant  execute on function public.admin_rename_branch(smallint, text, text) to authenticated;

-- Push renames live to phones and the hall screen (RLS read_members still applies to events)
alter publication supabase_realtime add table public.branches;
