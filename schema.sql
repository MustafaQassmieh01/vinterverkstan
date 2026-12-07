-- Run once in a new Supabase project. All customer information is admin-only.
begin;
create table public.vv_admins(uid uuid primary key references auth.users(id) on delete cascade);
create table public.vv_settings(id int primary key check(id=1), daily_hours numeric not null default 16 check(daily_hours>0 and daily_hours<=24), buffer_pct numeric not null default 15 check(buffer_pct between 0 and 100), extra_days int not null default 1 check(extra_days between 0 and 30), accepting boolean not null default false);
insert into public.vv_settings(id) values(1);
create table public.vv_variants(id text primary key, name text not null, size_label text not null, colors text[] not null, price int not null check(price>=0), minutes int check(minutes>0), grams numeric check(grams>0), enabled boolean not null default true);
insert into public.vv_variants(id,name,size_label,colors,price,minutes,grams) values
('spiral:0','Spiralgran','Standard',array['white','green','red','gold'],99,null,null),
('angel:0','Ängelstaty','13 cm',array['pure','beige','gold'],89,168,null),
('gnome:0','Julgnom','Liten',array['brown','beige','black'],39,null,null),
('gnome:1','Julgnom','Mellan',array['brown','beige','black'],69,null,null),
('design:0','Designgran','21 cm',array['oak','green','maroon'],199,426,null),
('nativity:0','Heliga familjen','Standard',array['pure','beige','gold'],119,168,96),
('deer:0','Ren med LED-ljus','13,2 cm',array['pure','beige','brown'],79,84,null),
('deer:1','Ren med LED-ljus','17,5 cm',array['pure','beige','brown'],119,168,null);
create table public.vv_orders(id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(), customer text not null check(char_length(customer) between 1 and 100), contact text not null check(char_length(contact) between 1 and 180), note text not null default '' check(char_length(note)<=1000), lines jsonb not null, total integer not null check(total>=0), print_minutes integer check(print_minutes>=0), remaining_minutes integer check(remaining_minutes>=0), status text not null default 'pending' check(status in ('pending','queued','printing','ready','delivered','cancelled')), paid boolean not null default false, ready_on date, check(status not in ('queued','printing') or remaining_minutes is not null));
alter table public.vv_admins enable row level security;
alter table public.vv_settings enable row level security;
alter table public.vv_variants enable row level security;
alter table public.vv_orders enable row level security;
revoke all on public.vv_admins,public.vv_settings,public.vv_variants,public.vv_orders from public,anon,authenticated;
grant select on public.vv_admins to authenticated;
create policy vv_admin_self on public.vv_admins for select to authenticated using(uid=(select auth.uid()));
create function public.vv_is_admin() returns boolean language sql stable security invoker set search_path='' as $$select exists(select 1 from public.vv_admins where uid=(select auth.uid()))$$;
revoke all on function public.vv_is_admin() from public,anon;
grant execute on function public.vv_is_admin() to authenticated;
grant select on public.vv_variants,public.vv_settings to anon,authenticated;
create policy vv_public_variants on public.vv_variants for select using(true);
create policy vv_public_settings on public.vv_settings for select using(true);
grant update on public.vv_variants,public.vv_settings to authenticated;
grant select,update,delete on public.vv_orders to authenticated;
create policy vv_admin_variants on public.vv_variants for update to authenticated using(public.vv_is_admin()) with check(public.vv_is_admin());
create policy vv_admin_settings on public.vv_settings for update to authenticated using(public.vv_is_admin()) with check(public.vv_is_admin());
create policy vv_admin_orders on public.vv_orders for all to authenticated using(public.vv_is_admin()) with check(public.vv_is_admin());
-- Public workload is only an aggregate, never a customer record.
create function public.vv_queue() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('remaining_minutes',coalesce(sum(remaining_minutes),0)) from public.vv_orders where status in ('queued','printing')
$$;
revoke all on function public.vv_queue() from public;
grant execute on function public.vv_queue() to anon,authenticated;
-- Server validates SKU, color, quantity and availability and derives canonical prices and times.
create function public.vv_submit(p_customer text,p_contact text,p_note text,p_lines jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare v public.vv_variants%rowtype; item jsonb; q int; tally int:=0; mins int:=0; n int:=0; missing boolean:=false; canonical jsonb:='[]'::jsonb; oid uuid; admin_ok boolean;
begin
 select exists(select 1 from public.vv_admins where uid=auth.uid()) into admin_ok;
 if not admin_ok and (now() at time zone 'Europe/Stockholm')::date > date '2026-12-16' then raise exception 'Beställningstiden har gått ut'; end if;
 if not admin_ok and not (select accepting from public.vv_settings where id=1) then raise exception 'Beställningar är pausade'; end if;
 if p_customer is null or p_contact is null or char_length(trim(p_customer)) not between 1 and 100 or char_length(trim(p_contact)) not between 1 and 180 or char_length(coalesce(p_note,''))>1000 then raise exception 'Ogiltiga kontaktuppgifter'; end if;
 if p_lines is null or jsonb_typeof(p_lines)<>'array' then raise exception 'Ogiltig lista'; end if;
 if jsonb_array_length(p_lines) not between 1 and 30 then raise exception 'Ogiltig lista'; end if;
 for item in select value from jsonb_array_elements(p_lines) loop
   if jsonb_typeof(item)<>'object' or coalesce(item->>'qty','') !~ '^[0-9]{1,2}$' then raise exception 'Ogiltigt antal'; end if;
   q:=(item->>'qty')::int; n:=n+q;
   if q<1 or q>99 or n>100 then raise exception 'Max 100 produkter per förfrågan'; end if;
   select * into v from public.vv_variants where id=item->>'sku';
   if not found or (not v.enabled and not admin_ok) or not coalesce((item->>'color')=any(v.colors),false) then raise exception 'Modell eller färg är inte tillgänglig'; end if;
   tally:=tally+q*v.price;
   if v.minutes is null then missing:=true; else mins:=mins+q*v.minutes; end if;
   canonical:=canonical||jsonb_build_array(jsonb_build_object('sku',v.id,'name',v.name,'size',v.size_label,'color',item->>'color','qty',q,'unit_price',v.price,'minutes',v.minutes));
 end loop;
 insert into public.vv_orders(customer,contact,note,lines,total,print_minutes,remaining_minutes) values(trim(p_customer),trim(p_contact),coalesce(p_note,''),canonical,tally,case when missing then null else mins end,case when missing then null else mins end) returning id into oid;
 return oid;
end $$;
revoke all on function public.vv_submit(text,text,text,jsonb) from public;
grant execute on function public.vv_submit(text,text,text,jsonb) to anon,authenticated;
commit;
-- Create your admin user in Authentication > Users, then run:
-- insert into public.vv_admins(uid) values ('YOUR-AUTH-USER-UUID');
-- Disable public signups. Confirm licences and test all RLS permissions before enabling orders.
