-- ---------------------------------------------------------------------------
-- Dedupe ng push reminder (0006)
--
-- Kung tumagal ang cron sa 60s limit, nagre-retry ang Vercel — at dahil
-- sunod-sunod ang send sa loop, kayang tumakbo ang dalawang instance nang
-- sabay. Walang paraan para malaman ng pangalawa na nagsend na ang una,
-- kaya doble ang notification sa bawat subscriber.
--
-- At-most-once ang pinili: mas mabuti ang makaligtaan ang isang paalala kaysa
-- makapag-spam. Minarkahan bago ipadala, hindi pagkatapos.
-- ---------------------------------------------------------------------------
alter table public.push_subscriptions
  add column if not exists last_sent_date date,
  add column if not exists last_sent_period text
    check (last_sent_period in ('morning', 'evening'));

comment on column public.push_subscriptions.last_sent_date is
  'Ang araw kung kailan huling naipadala ang paalala — ginagamit para hindi maulit.';
