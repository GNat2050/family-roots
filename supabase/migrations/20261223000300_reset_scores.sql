-- =============================================================================
-- רבעיות השושלת — 16: reset everyone's points before the game starts (master only)
-- Clears what earns points so it can be earned again from zero: scores, quartets counter,
-- the points ledger (award keys), scans and "we met" records, matching rounds.
-- Keeps: participants and profiles, photos and album, chats, cards and who holds them.
-- =============================================================================

create or replace function public.admin_reset_scores() returns json
language plpgsql security definer set search_path = public as $$
declare me participants; v_players int; v_scans int; v_meet int; v_ledger int;
begin
  select * into me from _require_master();

  delete from points_ledger;      get diagnostics v_ledger = row_count;
  delete from scans;              get diagnostics v_scans  = row_count;
  delete from meetings;           get diagnostics v_meet   = row_count;
  delete from match_rounds;       -- cascades to match_suggestions
  update participants set score = 0, quartets_won = 0 where score <> 0 or quartets_won <> 0;
  get diagnostics v_players = row_count;

  insert into feed(message) values ('🔄 הניקוד אופס – כולם מתחילים מאפס. בהצלחה!');
  insert into audit_log(actor, action) values (me.first_name || ' ' || me.last_name,
    'איפס/ה ניקוד לכולם (' || v_players || ' שחקנים, ' || v_scans || ' סריקות, ' || v_meet || ' מפגשים)');

  return json_build_object('players', v_players, 'scans', v_scans, 'meetings', v_meet, 'ledger', v_ledger);
end $$;

revoke execute on function public.admin_reset_scores() from public, anon;
grant  execute on function public.admin_reset_scores() to authenticated;
