-- =============================================================================
-- OPTIONAL, run by hand in Supabase SQL Editor — demo players from the prototype, for testing with several browsers /
-- incognito windows before the real roster exists. Prints their codes.
-- Remove later with:  delete from public.participants where generation like 'DEMO%';
-- =============================================================================

with ins as (
  insert into public.participants
    (first_name, last_name, age, branch_id, generation, bio, profession, army, hobbies, facts, sticker)
  values
    ('נועה', 'לוי', 13, 1, 'DEMO • דור 4', 'מנגנת בגיטרה ואוהבת טיולים', 'תלמידה', 'צופים',
      array['נגינה','טיולים','אופניים'], array['זכתה מקום 1 בחידון הצופים','מנגנת 4 שירים של כוורת'], 'junior'),
    ('דוד', 'ברקוביץ׳', 68, 2, 'DEMO • דור 2', 'אדריכל בגמלאות, בונה דגמי ספינות', 'אדריכל', 'חיל ההנדסה',
      array['שיט','נגרות','טיולים'], array['בנה סירת מפרש בגיל 25','מכיר את כל בני הדודים בעל פה'], 'founder'),
    ('איתי', 'שפירא', 11, 3, 'DEMO • דור 4', 'כדורסל, קינוחים ולגו', 'תלמיד', 'לפני גיוס',
      array['בישול','כדורסל','רובוטיקה'], array['אפה עוגת 4 קומות','בנה רובוט שממיין קלפים'], 'sheep'),
    ('מיכל', 'אדלר', 36, 4, 'DEMO • דור 3', 'רופאת ילדים ורצת מרתונים', 'רופאת ילדים', 'חיל הרפואה',
      array['בישול','ריצה','נגינה'], array['סיימה מרתון בפריז','דוברת 4 שפות'], 'bridge'),
    ('רוני', 'גולן', 52, 3, 'DEMO • דור 3', 'מדריך טיולים וצלם טבע', 'מדריך טיולים', 'חיל המודיעין',
      array['טיולים','צילום','גינון'], array['צילם נמר במדבר יהודה','מגדל 40 זני עגבניות'], 'root')
  returning id, first_name, last_name
), inv as (
  insert into public.invites (code, participant_id, label)
  select public.gen_invite_code(), id, first_name || ' ' || last_name from ins
  returning code
)
select count(*) from inv;

-- Deal the deck over the demo players + master so the game screen has content
with pl as (
  select id, row_number() over (order by created_at) - 1 as rn, count(*) over () as cnt
  from public.participants
), cd as (
  select id, row_number() over (order by sort) - 1 as rn from public.cards
)
update public.cards set owner_id = pl.id
from cd join pl on pl.rn = cd.rn % pl.cnt
where cards.id = cd.id;

-- Codes (SQL Editor shows only the last result)
select i.label, i.code
from public.invites i join public.participants p on p.id = i.participant_id
where p.generation like 'DEMO%' order by i.label;
