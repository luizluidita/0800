-- Login com Google: o Google manda o nome em "full_name" (ou "name").
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, name, city)
  values (new.id,
          coalesce(nullif(new.raw_user_meta_data ->> 'name', ''),
                   new.raw_user_meta_data ->> 'full_name', ''),
          new.raw_user_meta_data ->> 'city');
  return new;
end;
$$;
