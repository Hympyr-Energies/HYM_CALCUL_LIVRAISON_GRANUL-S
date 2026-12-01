-- =====================================================================================================
-- Cockpit granulés : seuls les administrateurs de l'outil modifient la grille tarifaire (01/12/2026)
-- Portail : script 21. À exécuter dans le SQL Editor AVANT de redéployer la fonction Edge granules-state.
--
--  - Rôles de l'outil cockpit_granules : « membre » (simulateur, données concurrentielles, exports) et « admin » (en plus,
--    modification de la grille tarifaire). Ils se donnent dans le portail, Administration > Collaborateurs.
--  - granules_role(user) : rôle actif d'un compte, lu par la fonction Edge (clé serveur uniquement).
--  - granules_enregistrer_controle : enregistrement qui REFUSE (HTTP 403) toute modification de la grille venant d'un
--    compte non administrateur. La grille comparée est celle de la base (comparaison jsonb : l'ordre des clés ne compte pas).
--  - La table de membres historique (granules_membres) ne rétrograde plus un administrateur en « membre ».
--  - Accès admin de quentin.d@hympyr.fr.
-- Rejouable. Ne touche ni aux données du cockpit ni à granules_enregistrer / granules_save_state (outil Streamlit).
-- =====================================================================================================
begin;

-- ---------- 1. rôle « admin » possible sur l'outil ----------
update public.portail_outils
   set roles_possibles = array(select distinct unnest(roles_possibles || '{membre,admin}'::text[]) order by 1)
 where slug = 'cockpit_granules';

-- ---------- 2. rôle actif d'un compte (même règle que portail_role : collaborateur actif, accès non expiré) ----------
create or replace function public.granules_role(p_user uuid)
returns text language sql stable security definer set search_path = public as $$
  select a.role from portail_acces a
  join portail_collaborateurs c on c.user_id = a.user_id and c.actif
  where a.user_id = p_user and a.outil_slug = 'cockpit_granules' and (a.expire_le is null or a.expire_le > now());
$$;
revoke all on function public.granules_role(uuid) from public, anon, authenticated;
grant execute on function public.granules_role(uuid) to service_role;

-- ---------- 3. enregistrement contrôlé ----------
create or replace function public.granules_enregistrer_controle(p_payload jsonb, p_expected_revision bigint, p_auteur text, p_admin boolean)
returns bigint language plpgsql set search_path = '' as $$
declare v_grille jsonb; v_revision bigint;
begin
  if p_payload is null or jsonb_typeof(p_payload -> 'grille') <> 'object' then
    raise exception 'Payload required' using errcode = '22023';
  end if;
  select payload -> 'grille' into v_grille from public.granules_state where id = 'cockpit' for update;
  if not coalesce(p_admin, false) and v_grille is distinct from p_payload -> 'grille' then
    raise sqlstate 'PT403' using message = 'Seuls les administrateurs du cockpit peuvent modifier la grille tarifaire.';
  end if;
  update public.granules_state
     set payload = p_payload, revision = revision + 1, updated_at = clock_timestamp(), updated_by_email = left(coalesce(p_auteur, ''), 254)
   where id = 'cockpit' and revision = p_expected_revision
   returning revision into v_revision;
  if not found then
    raise sqlstate 'PT409' using message = 'Concurrent update: reload before saving';
  end if;
  return v_revision;
end $$;
revoke all on function public.granules_enregistrer_controle(jsonb, bigint, text, boolean) from public, anon, authenticated;
grant execute on function public.granules_enregistrer_controle(jsonb, bigint, text, boolean) to service_role;

-- ---------- 4. granules_membres -> portail : garder le rôle existant (un admin reste admin) ----------
create or replace function public.portail_depuis_granules()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(coalesce(case when tg_op = 'DELETE' then old.email else new.email end, ''));
  v_uid uuid;
begin
  if pg_trigger_depth() > 1 then return null; end if;  -- modification venue du portail
  select id into v_uid from auth.users where lower(email) = v_email;
  if v_uid is null then return null; end if;
  if tg_op = 'DELETE' or not new.actif then
    delete from portail_acces where user_id = v_uid and outil_slug = 'cockpit_granules'; return null;
  end if;
  insert into portail_collaborateurs (user_id, email, prenom) values (v_uid, v_email, new.nom) on conflict (user_id) do nothing;
  insert into portail_acces (user_id, outil_slug, role, accorde_par) values (v_uid, 'cockpit_granules', 'membre', auth.uid())
  on conflict (user_id, outil_slug) do nothing;
  return null;
end $$;
revoke all on function public.portail_depuis_granules() from public, anon, authenticated;
drop trigger if exists granules_vers_portail on public.granules_membres;
create trigger granules_vers_portail after insert or update or delete on public.granules_membres
  for each row execute function public.portail_depuis_granules();

-- ---------- 5. accès admin de quentin.d@hympyr.fr ----------
insert into public.portail_acces (user_id, outil_slug, role, accorde_par)
select c.user_id, 'cockpit_granules', 'admin', c.user_id
  from public.portail_collaborateurs c
 where c.email = 'quentin.d@hympyr.fr'
on conflict (user_id, outil_slug) do update set role = 'admin', expire_le = null;

commit;

-- Vérification (lecture seule) : rôles possibles {admin,membre}, et la liste des accès au cockpit avec leur rôle.
select o.roles_possibles, c.email, a.role, a.expire_le
  from public.portail_outils o
  left join public.portail_acces a on a.outil_slug = o.slug
  left join public.portail_collaborateurs c on c.user_id = a.user_id
 where o.slug = 'cockpit_granules'
 order by a.role, c.email;
