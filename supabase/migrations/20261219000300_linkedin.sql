-- =============================================================================
-- רבעיות השושלת — 12: LinkedIn link on the player card
-- Stored as the profile slug only (the part after linkedin.com/in/), so the app always
-- builds a real https://www.linkedin.com/in/<slug> link and nothing else can be injected.
-- Same minor rule as Instagram/Facebook: cleared below social_min_age.
-- =============================================================================

alter table public.participants add column if not exists linkedin text not null default '';

-- Separate BEFORE trigger (fires after participants_before_write: triggers run in name order),
-- so the existing trigger function is left untouched.
create or replace function public._participants_linkedin_clean() returns trigger
language plpgsql security definer set search_path = public as $$
declare v text := btrim(coalesce(new.linkedin, '')); m text[];
begin
  -- Accept a pasted profile URL or just the slug
  m := regexp_match(v, 'linkedin\.com/in/([^/?#[:space:]]+)', 'i');
  if m is not null then v := m[1]; end if;
  v := left(regexp_replace(v, '[^[:alnum:]_%-]', '', 'g'), 100);  -- letters (any script), digits, - _ and %-escapes

  if new.age < coalesce((select social_min_age from event_settings where id = 1), 16) then
    v := '';
  end if;
  new.linkedin := v;
  return new;
end $$;

drop trigger if exists participants_before_write_linkedin on public.participants;
create trigger participants_before_write_linkedin
before insert or update on public.participants
for each row execute function public._participants_linkedin_clean();

-- Players edit it on their own row, like the other social links
grant update (linkedin) on public.participants to authenticated;
