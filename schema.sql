create table if not exists profiles(id uuid primary key references auth.users on delete cascade, email text, role text not null default 'none' check(role in('none','staff','admin')));
create table if not exists records(id bigint generated always as identity primary key, data jsonb not null, version int not null default 1);
create table if not exists audit(id bigint generated always as identity primary key, at timestamptz not null default now(), email text, action text, detail text);
-- No direct table access: everything goes through the functions below.
alter table profiles enable row level security; alter table records enable row level security; alter table audit enable row level security;
revoke all on profiles, records, audit from anon, authenticated;

create or replace function new_profile() returns trigger language plpgsql security definer set search_path=public as
$$ begin insert into profiles(id,email) values(new.id,new.email); return new; end $$;
drop trigger if exists on_user on auth.users;
create trigger on_user after insert on auth.users for each row execute function new_profile();
insert into profiles(id,email) select id,email from auth.users on conflict do nothing;

create or replace function need(admin_only boolean) returns void language plpgsql security definer set search_path=public as
$$ begin if not exists(select 1 from profiles where id=auth.uid() and (role='admin' or (role='staff' and not admin_only)))
 then raise exception 'You do not have access'; end if; end $$;
create or replace function log_it(a text, d text) returns void language sql security definer set search_path=public as
$$ insert into audit(email,action,detail) select email,a,d from profiles where id=auth.uid() $$;
create or replace function my_role() returns text language sql security definer set search_path=public as
$$ select role from profiles where id=auth.uid() $$;

create or replace function search_records(q text, st text, pg int) returns jsonb language plpgsql security definer set search_path=public as
$$ declare out jsonb; begin perform need(false);
 with m as (select * from records where (st='' or data->>'PASSPORT STATUS'=st) and (q='' or
   strpos(lower(concat_ws(' ',data->>'SERIAL NO.',data->>'WORKER NAME',data->>'PASSPORT NO.',data->>'AGENT NAME')),lower(q))>0)),
 p as (select * from m order by id limit 50 offset greatest(pg,0)*50)
 select jsonb_build_object('total',(select count(*) from m),'rows',coalesce((select jsonb_agg(jsonb_build_object(
   'id',id,'serial',data->>'SERIAL NO.','name',data->>'WORKER NAME','passport','•••• '||right(data->>'PASSPORT NO.',3),
   'status',data->>'PASSPORT STATUS') order by id) from p),'[]')) into out;
 perform log_it('search', format('text "%s", status "%s", page %s',q,st,pg+1)); return out; end $$;

create or replace function get_record(rid bigint) returns jsonb language plpgsql security definer set search_path=public as
$$ declare r records; begin perform need(false); select * into r from records where id=rid;
 if not found then raise exception 'Record not found'; end if;
 perform log_it('view', format('record %s, passport %s',rid,r.data->>'PASSPORT NO.'));
 return jsonb_build_object('data',r.data,'version',r.version); end $$;

create or replace function save_record(rid bigint, d jsonb, v int) returns void language plpgsql security definer set search_path=public as
$$ declare old jsonb; begin perform need(false);
 if rid is null then insert into records(data) values(d) returning id into rid; perform log_it('add',format('record %s: %s',rid,d)); return; end if;
 select data into old from records where id=rid and version=v for update;
 if not found then raise exception 'Someone else changed this record. Close it and open it again.'; end if;
 update records set data=d, version=version+1 where id=rid;
 perform log_it('edit', format('record %s, before: %s, after: %s',rid,old,d)); end $$;

create or replace function delete_record(rid bigint) returns void language plpgsql security definer set search_path=public as
$$ declare old jsonb; begin perform need(true); delete from records where id=rid returning data into old;
 perform log_it('delete', format('record %s: %s',rid,old)); end $$;
create or replace function import_records(items jsonb) returns void language plpgsql security definer set search_path=public as
$$ begin perform need(true); insert into records(data) select value from jsonb_array_elements(items);
 perform log_it('import', jsonb_array_length(items)||' records'); end $$;
create or replace function record_count() returns bigint language plpgsql security definer set search_path=public as
$$ begin perform need(false); return (select count(*) from records); end $$;
create or replace function list_users() returns table(id uuid,email text,role text) language plpgsql security definer set search_path=public as
$$ begin perform need(true); return query select p.id,p.email,p.role from profiles p order by p.email; end $$;
create or replace function set_role(uid uuid, r text) returns void language plpgsql security definer set search_path=public as
$$ begin perform need(true); if uid=auth.uid() then raise exception 'You cannot change your own role'; end if;
 update profiles set role=r where id=uid; perform log_it('role', format('%s set to %s',uid,r)); end $$;
create or replace function list_audit(pg int) returns setof audit language plpgsql security definer set search_path=public as
$$ begin perform need(true); return query select * from audit order by id desc limit 100 offset greatest(pg,0)*100; end $$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function my_role(), search_records(text,text,int), get_record(bigint), save_record(bigint,jsonb,int),
 delete_record(bigint), import_records(jsonb), record_count(), list_users(), set_role(uuid,text), list_audit(int) to authenticated;
