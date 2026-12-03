-- Teste da 2FA imposta na base de dados e do registo de acessos à ficha. Esperado:
-- sem2fa=1 aal1=0/f aal2=1/t acessos=1. Tudo é revertido.
do $do$
declare u uuid := gen_random_uuid(); e uuid; m uuid; ut uuid; n1 int; n2 int; n3 int; a1 boolean; a2 boolean; n4 int;
begin
  insert into auth.users (id, email, aud, role) values (u, 'teste-2fa@vivara.invalid', 'authenticated', 'authenticated');
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  set local role authenticated;
  e := public.criar_espaco('clinica', 'teste-2fa', 'Dona', 'medico');
  reset role;
  select id into m from public.membros where espaco_id = e;
  insert into public.utentes (espaco_id, nome, criado_por) values (e, 'Utente 2FA', m) returning id into ut;
  set local role authenticated; select count(*) into n1 from public.utentes where espaco_id = e; reset role;
  insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret)
    values (gen_random_uuid(), u, 'app', 'totp', 'verified', now(), now(), 'x');
  set local role authenticated;
  select count(*) into n2 from public.utentes where espaco_id = e;
  a1 := public.e_membro(e);
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  set local role authenticated;
  select count(*) into n3 from public.utentes where espaco_id = e;
  a2 := public.e_membro(e);
  perform public.registar_acesso_ficha(ut);
  perform public.registar_acesso_ficha(ut);
  select count(*) into n4 from public.acessos_ficha(ut);
  reset role;
  raise exception E'RESULTADOS (tudo revertido)\n%', concat_ws(E'\n',
    (case when n1 = 1 then 'OK   ' else 'FALHA' end) || ' | sem fator 2FA: vê os utentes | ' || n1,
    (case when n2 = 0 and not a1 then 'OK   ' else 'FALHA' end) || ' | com fator e sessão aal1: bloqueado | ' || n2 || '/' || a1,
    (case when n3 = 1 and a2 then 'OK   ' else 'FALHA' end) || ' | com fator e sessão aal2: vê | ' || n3 || '/' || a2,
    (case when n4 = 1 then 'OK   ' else 'FALHA' end) || ' | acessos registados (repetidos juntam-se) | ' || n4);
end $do$;
