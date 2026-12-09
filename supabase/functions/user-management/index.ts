import { createClient } from 'npm:@supabase/supabase-js@2.117.1';

const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const appOrigins = [
  Deno.env.get('PUBLIC_APP_ORIGIN') ?? '',
  'http://localhost:4200',
  'http://127.0.0.1:4200',
  'http://localhost:4300',
  'http://127.0.0.1:4300',
  Deno.env.get('PUBLIC_APP_ADDITIONAL_ORIGINS') ?? '',
]
  .join(',')
  .split(',')
  .map((value) => value.trim().replace(/\/$/, ''))
  .filter(Boolean);
const admin = createClient(supabaseUrl, serviceKey);
const roles = new Set(['admin', 'gestor', 'operador', 'analista', 'auditor', 'visualizador']);
const modules = new Set([
  'dashboard',
  'custom_dashboards',
  'strategy',
  'indicators',
  'processes',
  'slas',
  'risks',
  'documents',
  'incidents',
  'helpdesk',
  'action_plans',
  'audits',
  'surveys',
  'form_builder',
  'education',
  'users',
]);
const baseModules = new Set(
  [...modules].filter(
    (module) =>
      !['helpdesk', 'surveys', 'form_builder', 'education', 'custom_dashboards'].includes(module),
  ),
);
const inactiveBan = '876000h';
const pageModules: Record<string, string> = {
  dashboard: 'dashboard',
  metricas: 'custom_dashboards',
  valor: 'strategy',
  dimensoes: 'strategy',
  'organograma/painel': 'strategy',
  'indicadores/painel': 'indicators',
  'indicadores/alimentacao': 'indicators',
  'indicadores/cadastro': 'indicators',
  'processos/gerenciamento': 'processes',
  'processos/sipoc': 'processes',
  'processos/slas/painel': 'slas',
  'processos/slas/gerenciamento': 'slas',
  'riscos/painel': 'risks',
  'riscos/gerenciamento': 'risks',
  'documentos/painel': 'documents',
  'documentos/hierarquia': 'documents',
  'documentos/gerenciamento': 'documents',
  'documentos/copias': 'documents',
  'incidentes/realizacao': 'incidents',
  'incidentes/painel': 'incidents',
  'incidentes/parametrizacao': 'incidents',
  helpdesk: 'helpdesk',
  'planos-acao': 'action_plans',
  'auditorias/painel': 'audits',
  'auditorias/gerenciamento': 'audits',
  'pesquisas/painel': 'surveys',
  'pesquisas/parametrizacao': 'surveys',
  'formularios/painel': 'form_builder',
  'formularios/construcao': 'form_builder',
  'educacao/painel': 'education',
  'educacao/treinamentos': 'education',
  'educacao/gerenciamento': 'education',
  usuarios: 'users',
};
const pages = new Set(Object.keys(pageModules));

function cors(origin: string | null) {
  const allowedOrigin = origin && appOrigins.includes(origin.replace(/\/$/, '')) ? origin : '';
  return {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

function json(body: unknown, status: number, origin: string | null) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors(origin), 'Content-Type': 'application/json' },
  });
}

function requiredText(value: unknown, label: string, maxLength: number): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > maxLength) {
    throw new Error(`Informe ${label} (até ${maxLength} caracteres).`);
  }
  return value.trim();
}

function optionalDate(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error('Informe uma data de nascimento válida.');
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new Error('Informe uma data de nascimento válida.');
  }
  return value;
}

function stringArray(value: unknown, allowed?: Set<string>): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    throw new Error('Seleção inválida.');
  }
  const result = [...new Set(value.map((item) => item.trim()).filter(Boolean))];
  if (allowed && result.some((item) => !allowed.has(item))) throw new Error('Seleção inválida.');
  return result;
}

function accessSelection(body: Record<string, unknown>) {
  const module_access = stringArray(body.module_access, modules);
  if (!module_access.includes('dashboard')) module_access.push('dashboard');
  if (!module_access.includes('education')) module_access.push('education');
  const edit_access = stringArray(body.edit_access, pages);
  if (edit_access.some((page) => !module_access.includes(pageModules[page]))) {
    throw new Error('Habilite o módulo antes de permitir edição em uma página.');
  }
  return { module_access, edit_access };
}

async function main(request: Request) {
  const origin = request.headers.get('Origin');
  if (request.method === 'OPTIONS') return new Response('ok', { headers: cors(origin) });
  if (request.method !== 'POST') return json({ error: 'Método não permitido.' }, 405, origin);

  const authorization = request.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer '))
    return json({ error: 'Sessão inválida.' }, 401, origin);
  const token = authorization.slice('Bearer '.length);
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
  });
  const { data: userData, error: authError } = await userClient.auth.getUser(token);
  if (authError || !userData.user) return json({ error: 'Sessão expirada.' }, 401, origin);

  const { data: actor } = await admin
    .from('profiles')
    .select('role,is_active,custom_role_id,edit_access,module_access,establishment_id')
    .eq('id', userData.user.id)
    .maybeSingle();
  if (!actor?.is_active) return json({ error: 'Usuário inativo.' }, 403, origin);
  if (actor.role === 'implantacao') {
    const body = await request.json();
    if (body.action !== 'get_self' && body.action !== 'update_theme')
      return json({ error: 'Acesso restrito ao módulo Implantação.' }, 403, origin);
    if (body.action === 'update_theme') {
      if (body.theme_preference !== 'light' && body.theme_preference !== 'dark')
        return json({ error: 'Tema inválido.' }, 400, origin);
      const { error } = await admin
        .from('profiles')
        .update({ theme_preference: body.theme_preference })
        .eq('id', userData.user.id);
      return error ? json({ error: error.message }, 400, origin) : json({ ok: true }, 200, origin);
    }
    const { data: profile, error } = await admin
      .from('profiles')
      .select('*')
      .eq('id', userData.user.id)
      .single();
    return error ? json({ error: error.message }, 400, origin) : json(profile, 200, origin);
  }
  if (!actor.establishment_id) return json({ error: 'Estabelecimento ausente.' }, 403, origin);
  const { data: establishment } = await admin
    .from('establishments')
    .select('status')
    .eq('id', actor.establishment_id)
    .single();
  if (establishment?.status !== 'active')
    return json({ error: 'Estabelecimento indisponível.' }, 403, origin);

  try {
    const body = await request.json();
    if (body.action === 'update_theme') {
      if (body.theme_preference !== 'light' && body.theme_preference !== 'dark')
        throw new Error('Tema inválido.');
      const { error } = await admin
        .from('profiles')
        .update({ theme_preference: body.theme_preference })
        .eq('id', userData.user.id);
      if (error) throw error;
      return json({ ok: true }, 200, origin);
    }
    if (body.action === 'update_self') {
      const name = requiredText(body.name, 'o nome completo', 200);
      const short_name = requiredText(body.short_name, 'o nome abreviado', 80);
      const birth_date = optionalDate(body.birth_date);
      const avatar_path = body.avatar_path;
      if (avatar_path !== undefined && avatar_path !== null) {
        if (
          typeof avatar_path !== 'string' ||
          !new RegExp(`^${userData.user.id}/[a-zA-Z0-9_-]+\\.(jpg|png|webp)$`).test(avatar_path)
        ) {
          throw new Error('Foto de perfil inválida.');
        }
        const { data: avatar, error: avatarError } = await admin.storage
          .from('profile-avatars')
          .info(avatar_path);
        if (avatarError || !avatar) throw new Error('Envie a foto antes de salvar o perfil.');
      }
      const { error } = await admin
        .from('profiles')
        .update({
          name,
          short_name,
          birth_date,
          receive_email_alerts: body.receive_email_alerts === true,
          ...(avatar_path !== undefined ? { avatar_path } : {}),
        })
        .eq('id', userData.user.id);
      if (error) throw error;
      return json({ ok: true }, 200, origin);
    }

    if (body.action === 'get_self') {
      const { data: profile, error } = await admin
        .from('profiles')
        .select('*')
        .eq('id', userData.user.id)
        .single();
      if (error) throw error;
      const { data: assignments, error: assignmentError } = await admin
        .from('profile_processes')
        .select('process_id')
        .eq('profile_id', userData.user.id);
      if (assignmentError) throw assignmentError;
      let custom_role_name: string | null = null;
      if (profile.custom_role_id) {
        const { data: customRole } = await admin
          .from('custom_roles')
          .select('name')
          .eq('id', profile.custom_role_id)
          .maybeSingle();
        custom_role_name = customRole?.name ?? null;
      }
      return json(
        {
          ...profile,
          custom_role_name,
          process_ids: (assignments ?? []).map((item) => item.process_id),
        },
        200,
        origin,
      );
    }

    if (actor.role !== 'admin' || !actor.module_access?.includes('users'))
      return json({ error: 'Sem acesso ao módulo de usuários.' }, 403, origin);
    if (body.action === 'list_roles') {
      const { data, error } = await admin
        .from('custom_roles')
        .select('*')
        .eq('establishment_id', actor.establishment_id)
        .order('name');
      if (error) throw error;
      return json({ roles: data ?? [] }, 200, origin);
    }
    if (body.action === 'create_role' || body.action === 'update_role') {
      if (!actor.edit_access?.includes('usuarios'))
        return json({ error: 'Edição de usuários não autorizada.' }, 403, origin);
      const name = requiredText(body.name, 'o nome do cargo', 80);
      const description =
        typeof body.description === 'string' ? body.description.trim().slice(0, 500) : '';
      const access = accessSelection(body);
      if (body.action === 'create_role') {
        const { data, error } = await admin
          .from('custom_roles')
          .insert({ name, description, ...access, establishment_id: actor.establishment_id })
          .select('id')
          .single();
        if (error) throw error;
        return json({ ok: true, id: data.id }, 200, origin);
      }
      if (typeof body.id !== 'string') throw new Error('Cargo inválido.');
      const { error } = await admin
        .from('custom_roles')
        .update({ name, description, ...access })
        .eq('id', body.id)
        .eq('establishment_id', actor.establishment_id);
      if (error) throw error;
      return json({ ok: true, id: body.id }, 200, origin);
    }
    if (body.action === 'list') {
      const [
        { data: profiles, error: profileError },
        { data: assignments, error: assignmentError },
      ] = await Promise.all([
        admin
          .from('profiles')
          .select('*')
          .eq('establishment_id', actor.establishment_id)
          .order('name'),
        admin
          .from('profile_processes')
          .select('profile_id,process_id')
          .eq('establishment_id', actor.establishment_id),
      ]);
      if (profileError) throw profileError;
      if (assignmentError) throw assignmentError;
      const assigned = new Map<string, string[]>();
      for (const item of assignments ?? []) {
        const ids = assigned.get(item.profile_id) ?? [];
        ids.push(item.process_id);
        assigned.set(item.profile_id, ids);
      }
      const { data: customRoles, error: roleError } = await admin
        .from('custom_roles')
        .select('id,name')
        .eq('establishment_id', actor.establishment_id);
      if (roleError) throw roleError;
      const roleNames = new Map((customRoles ?? []).map((role) => [role.id, role.name]));
      return json(
        {
          users: (profiles ?? []).map((profile) => ({
            ...profile,
            custom_role_name: profile.custom_role_id ? roleNames.get(profile.custom_role_id) : null,
            process_ids: assigned.get(profile.id) ?? [],
          })),
        },
        200,
        origin,
      );
    }
    if (body.action !== 'create' && body.action !== 'update') {
      return json({ error: 'Ação inválida.' }, 400, origin);
    }
    if (!actor.edit_access?.includes('usuarios'))
      return json({ error: 'Edição de usuários não autorizada.' }, 403, origin);

    const name = requiredText(body.name, 'o nome completo', 200);
    const short_name = requiredText(body.short_name, 'o nome abreviado', 80);
    const registration_code = requiredText(body.registration_code, 'a matrícula ou documento', 80);
    const email = requiredText(body.email, 'um e-mail válido', 254).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Informe um e-mail válido.');
    const custom_role_id = body.custom_role_id || null;
    let role = requiredText(body.role, 'um perfil de acesso', 30).toLowerCase();
    if (custom_role_id) {
      if (typeof custom_role_id !== 'string') throw new Error('Cargo inválido.');
      const { data: customRole, error } = await admin
        .from('custom_roles')
        .select('id')
        .eq('id', custom_role_id)
        .eq('establishment_id', actor.establishment_id)
        .maybeSingle();
      if (error || !customRole) throw new Error('Cargo não encontrado.');
      role = 'admin';
    }
    if (!roles.has(role)) throw new Error('Perfil de acesso inválido.');
    let category_id: string | null = null;
    if (role === 'gestor') {
      category_id = requiredText(body.category_id, 'a área do gestor', 60);
      const { data: category, error } = await admin
        .from('value_chain_categories')
        .select('id')
        .eq('id', category_id)
        .eq('establishment_id', actor.establishment_id)
        .maybeSingle();
      if (error) throw error;
      if (!category) throw new Error('A área selecionada não existe.');
    }
    const is_active = body.is_active !== false;
    const receive_email_alerts = body.receive_email_alerts !== false;
    const is_department_head = body.is_department_head === true;
    const birth_date = optionalDate(body.birth_date);
    const process_ids = stringArray(body.process_ids);
    const { module_access, edit_access } = accessSelection(body);
    if (module_access.some((module) => !baseModules.has(module))) {
      const { data: enabled } = await admin
        .from('establishment_modules')
        .select('module_id')
        .eq('establishment_id', actor.establishment_id)
        .eq('enabled', true);
      const allowed = new Set((enabled ?? []).map((item) => item.module_id));
      if (
        module_access.some(
          (module) => !baseModules.has(module) && module !== 'education' && !allowed.has(module),
        )
      )
        throw new Error('Módulo adicional não habilitado para este estabelecimento.');
    }

    if (process_ids.length) {
      const { data: processes, error } = await admin
        .from('processes')
        .select('id')
        .in('id', process_ids)
        .eq('establishment_id', actor.establishment_id);
      if (error) throw error;
      if ((processes ?? []).length !== process_ids.length)
        throw new Error('Um ou mais processos selecionados não existem.');
    }

    const { data: codeMatch, error: codeError } = await admin
      .from('profiles')
      .select('id')
      .ilike('registration_code', registration_code)
      .neq('id', body.id ?? '00000000-0000-0000-0000-000000000000')
      .eq('establishment_id', actor.establishment_id)
      .maybeSingle();
    if (codeError) throw codeError;
    if (codeMatch) throw new Error('Esta matrícula ou documento já está em uso.');

    const profileValues = {
      email,
      name,
      short_name,
      registration_code,
      birth_date,
      role,
      custom_role_id,
      category_id,
      is_active,
      receive_email_alerts,
      is_department_head,
      module_access,
      edit_access,
      establishment_id: actor.establishment_id,
    };

    if (body.action === 'create') {
      const requestOrigin = origin?.replace(/\/$/, '') ?? '';
      const inviteOrigin = appOrigins.includes(requestOrigin)
        ? requestOrigin
        : Deno.env.get('PUBLIC_APP_ORIGIN')?.replace(/\/$/, '') &&
            appOrigins.includes(Deno.env.get('PUBLIC_APP_ORIGIN')!.replace(/\/$/, ''))
          ? Deno.env.get('PUBLIC_APP_ORIGIN')!.replace(/\/$/, '')
          : appOrigins[0];
      const redirectTo = inviteOrigin ? `${inviteOrigin}/definir-senha` : undefined;
      const { data: invited, error } = await admin.auth.admin.inviteUserByEmail(email, {
        data: { name, short_name },
        ...(redirectTo ? { redirectTo } : {}),
      });
      if (error || !invited.user) throw error ?? new Error('Não foi possível criar a conta.');

      try {
        const { error: profileError } = await admin.from('profiles').insert({
          id: invited.user.id,
          ...profileValues,
          category_id: null,
        });
        if (profileError) throw profileError;
        if (process_ids.length) {
          const { error: processError } = await admin.from('profile_processes').insert(
            process_ids.map((process_id) => ({
              profile_id: invited.user.id,
              process_id,
              establishment_id: actor.establishment_id,
            })),
          );
          if (processError) throw processError;
        }
        if (!is_active) {
          const { error: banError } = await admin.auth.admin.updateUserById(invited.user.id, {
            ban_duration: inactiveBan,
          });
          if (banError) throw banError;
        }
      } catch (error) {
        await admin.auth.admin.deleteUser(invited.user.id);
        throw error;
      }
      return json({ ok: true, id: invited.user.id }, 200, origin);
    }

    if (typeof body.id !== 'string') throw new Error('Usuário inválido.');
    const { data: current, error: currentError } = await admin
      .from('profiles')
      .select('email,role')
      .eq('id', body.id)
      .eq('establishment_id', actor.establishment_id)
      .single();
    if (currentError) throw currentError;
    if (current.role === 'implantacao') throw new Error('Papel global protegido.');

    const emailChanged = (current.email ?? '').toLowerCase() !== email;
    if (emailChanged) {
      const { error } = await admin.auth.admin.updateUserById(body.id, {
        email,
        email_confirm: false,
        ban_duration: is_active ? 'none' : inactiveBan,
      });
      if (error) throw error;
    } else {
      const { error } = await admin.auth.admin.updateUserById(body.id, {
        ban_duration: is_active ? 'none' : inactiveBan,
      });
      if (error) throw error;
    }

    const { error: profileError } = await admin
      .from('profiles')
      .update(profileValues)
      .eq('id', body.id)
      .eq('establishment_id', actor.establishment_id);
    if (profileError) throw profileError;
    const { error: clearError } = await admin
      .from('profile_processes')
      .delete()
      .eq('profile_id', body.id)
      .eq('establishment_id', actor.establishment_id);
    if (clearError) throw clearError;
    if (process_ids.length) {
      const { error } = await admin.from('profile_processes').insert(
        process_ids.map((process_id) => ({
          profile_id: body.id,
          process_id,
          establishment_id: actor.establishment_id,
        })),
      );
      if (error) throw error;
    }
    return json({ ok: true, id: body.id }, 200, origin);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Não foi possível salvar o usuário.';
    return json({ error: message }, 400, origin);
  }
}

Deno.serve(main);
