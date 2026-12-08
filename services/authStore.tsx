import { AppUser, PagePermission, UserProfile, UserRole } from '../types';
import { store } from './store';
import { supabase } from './supabase';

// ─── Default Permissions ──────────────────────────────────────────────────────

export const DEFAULT_PERMISSIONS: PagePermission[] = [
  { pageId: 'main', label: 'Panel Principal (Nutricionista)', roles: ['admin', 'nutricionista'] },
  { pageId: 'main-receptionist', label: 'Panel Principal (Recepcionista)', roles: ['admin', 'recepcionista'] },
  { pageId: 'dashboard', label: 'Pacientes', roles: ['admin', 'nutricionista'] },
  { pageId: 'menus', label: 'Menús', roles: ['admin', 'nutricionista'] },
  { pageId: 'payments', label: 'Pagos', roles: ['admin', 'nutricionista'] },
  { pageId: 'ayuda', label: 'Ayuda', roles: ['admin', 'nutricionista', 'recepcionista'] },
  { pageId: 'trash', label: 'Papelera', roles: ['admin', 'nutricionista'] },
  {
    pageId: 'calendar',
    label: 'Calendario',
    roles: ['admin', 'nutricionista', 'recepcionista'],
    modules: [
      {
        moduleId: 'calendar-selector',
        label: 'Selector de Calendario (elegir nutricionista)',
        roles: ['admin', 'recepcionista'],
      },
    ],
  },
  {
    pageId: 'profile',
    label: 'Configuración / Perfil',
    roles: ['admin', 'nutricionista', 'recepcionista'],
    modules: [
      {
        moduleId: 'profile-nutri-fields',
        label: 'Campos profesionales (Título, Especialidad, Colegiado, Instagram, Web)',
        roles: ['admin', 'nutricionista'],
      },
      {
        moduleId: 'profile-sistema',
        label: 'Configuración de Sistema (Zona Horaria)',
        roles: ['admin', 'nutricionista', 'recepcionista'],
      },
      {
        moduleId: 'profile-vinculacion-recepcionistas',
        label: 'Vinculación con Recepcionistas',
        roles: ['admin', 'nutricionista'],
      },
      {
        moduleId: 'profile-vinculacion-nutricionistas',
        label: 'Vinculación con Nutricionistas',
        roles: ['admin', 'recepcionista'],
      },
    ],
  },
  { pageId: 'admin', label: 'Panel de Administración', roles: ['admin'] },
];

// ─── Storage Keys ─────────────────────────────────────────────────────────────

const SESSION_KEY = 'nutricrm_session_v1';
const PERMISSIONS_KEY = 'nutricrm_permissions_v1.1';
const SUBSCRIPTION_CACHE_KEY = 'nutricrm_subscription_v1';
const PENDING_LINK_CODE_KEY = 'nutricrm_pending_link_code';

// ─── Utils ───────────────────────────────────────────────────────────────────

const uniq = <T,>(arr: T[]) => Array.from(new Set(arr));

const randomBase36 = (len: number) => {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let out = '';
  for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
};

const rolePrefixForLinkCode = (role: string) => {
  if (role === 'nutricionista') return 'NUTRI';
  if (role === 'recepcionista') return 'RECEP';
  if (role === 'admin') return 'ADMIN';
  return 'USER';
};

const generateLinkCode = (role: string) => `${rolePrefixForLinkCode(role)}-${randomBase36(6)}`;

const ensureLinkCodes = (users: AppUser[]): AppUser[] => {
  const used = new Set<string>();
  for (const u of users as any[]) {
    if (u.linkCode) used.add(u.linkCode);
  }
  const next = (users as any[]).map(u => {
    if (u.linkCode) return u;
    let code = generateLinkCode(u.role);
    while (used.has(code)) code = generateLinkCode(u.role);
    used.add(code);
    return { ...u, linkCode: code };
  });
  return next as AppUser[];
};

const mergePermissions = (stored: PagePermission[] | null, defaults: PagePermission[]): PagePermission[] => {
  if (!stored || !Array.isArray(stored) || stored.length === 0) return defaults;
  const storedById = new Map(stored.map(p => [p.pageId, p]));
  const merged: PagePermission[] = defaults.map(defPage => {
    const stPage = storedById.get(defPage.pageId);
    if (!stPage) return defPage;
    const mergedRoles = uniq([...(stPage.roles ?? []), ...(defPage.roles ?? [])]);
    const defModules = defPage.modules ?? [];
    const stModules = stPage.modules ?? [];
    const stModulesById = new Map(stModules.map(m => [m.moduleId, m]));
    const mergedModules = defModules.map(defMod => {
      const stMod = stModulesById.get(defMod.moduleId);
      if (!stMod) return defMod;
      return { ...defMod, label: defMod.label, roles: uniq([...(stMod.roles ?? []), ...(defMod.roles ?? [])]) };
    });
    const defModuleIds = new Set(defModules.map(m => m.moduleId));
    const extraStoredModules = stModules.filter(m => !defModuleIds.has(m.moduleId));
    return { ...defPage, label: defPage.label, roles: mergedRoles, modules: [...mergedModules, ...extraStoredModules] };
  });
  const defPageIds = new Set(defaults.map(p => p.pageId));
  const extraStoredPages = stored.filter(p => !defPageIds.has(p.pageId));
  return [...merged, ...extraStoredPages];
};

// ─── Mapper helper ────────────────────────────────────────────────────────────

const mapProfileToAppUser = (p: any): AppUser => ({
  id: p.id,
  email: p.email || '',
  role: p.role as UserRole,
  linkCode: p.link_code || '',
  linkedReceptionistIds: p.linked_receptionist_ids || [],
  linkedNutritionistIds: p.linked_nutritionist_ids || [],
  profile: {
    name:              p.name               || '',
    email:             p.email              || '',
    timezone:          p.timezone           || 'UTC-06:00',
    specialty:         p.specialty          || '',
    avatar:            p.avatar             || '',
    professionalTitle: p.professional_title || '',
    licenseNumber:     p.license_number     || '',
    phone:             p.phone              || '',
    personalPhone:     p.personal_phone     || '',
    contactEmail:      p.contact_email      || '',
    instagramHandle:   p.instagram_handle   || '',
    website:           p.website            || '',
    address:           p.address            || '',
    country:           p.country            || '',
    dateOfBirth:       p.date_of_birth      || '',
    currency:          p.currency           || '$',
    navbarConfig:      (p.navbarconfig as 'sidebar' | 'topnav') || 'sidebar',
  } as any,
});

// Detecta si esta carga de página llegó desde un link de recuperación de
// contraseña de Supabase. Esto se calcula UNA sola vez, de forma síncrona, en
// el momento en que este módulo se importa — nunca dentro de un callback ni
// después de un `await`.
//
// Motivo: @supabase/auth-js procesa el hash/query del link de recuperación
// como parte de su propia inicialización asíncrona (GoTrueClient#_initialize)
// y limpia esos parámetros de la URL en el proceso (ver
// GoTrueClient#_getSessionFromURL, que hace `window.location.hash = ''`).
// Si leyéramos window.location más tarde (p.ej. dentro de onAuthStateChange
// o de un .then()), el hash ya podría estar vacío y perderíamos la señal.
// Esto era la causa raíz de que un link de recuperación válido a veces
// terminara iniciando sesión normal (saltándose la pantalla de nueva
// contraseña) en vez de quedarse en el flujo de recovery: el auto-login
// ganaba la carrera contra nuestra propia detección.
const capturedAuthParams = (() => {
  const stripLeading = (s: string, ch: string) => (s.startsWith(ch) ? s.slice(1) : s);
  return {
    hash:   new URLSearchParams(stripLeading(window.location.hash, '#')),
    search: new URLSearchParams(stripLeading(window.location.search, '?')),
  };
})();

const isRecoveryAttemptInUrl = (): boolean => {
  const { hash, search } = capturedAuthParams;
  if (hash.get('type') === 'recovery' || search.get('type') === 'recovery') return true;
  // Un link vencido o ya usado no trae type=recovery — Supabase redirige con
  // un error en su lugar (#error=...&error_code=otp_expired&...). Solo lo
  // tratamos como intento de recuperación si además estamos en
  // /reset-password, que es la única ruta a la que apuntan nuestros links.
  const hasAuthError = !!(hash.get('error') || hash.get('error_code') || search.get('error') || search.get('error_code'));
  return hasAuthError && window.location.pathname === '/reset-password';
};

// Calculado UNA sola vez al cargar el módulo — ver comentario arriba.
const RECOVERY_ATTEMPT_ON_LOAD = isRecoveryAttemptInUrl();

// ─── Auth Store ──────────────────────────────────────────────────────────────

// Listeners para que App.tsx pueda reaccionar cuando la sesión termina de cargar
type AuthListener = () => void;

interface SubscriptionState {
  plan:                       string;
  status:                     string;
  current_period_start:       string | null;
  current_period_end:         string | null;
  cancelled_at:               string | null;
  recurrente_subscription_id: string | null;
}

class AuthStore {
  private currentUser: AppUser | null = null;
  private permissions: PagePermission[] = [];
  private _linkedNutritionistsCache: AppUser[] | null = null;
  private selectedNutritionistId: string | null = null;
  private subscription: SubscriptionState | null = null;
  public isLoading: boolean = true;
  private listeners: AuthListener[] = [];
  // true si esta carga de página es un intento de recuperación de contraseña —
  // calculado una sola vez y de forma síncrona, ver RECOVERY_ATTEMPT_ON_LOAD.
  private recoveryMode: boolean = RECOVERY_ATTEMPT_ON_LOAD;

  // Permite a componentes suscribirse a cambios de auth
  onAuthReady(fn: AuthListener): () => void {
    this.listeners.push(fn);
    return () => { this.listeners = this.listeners.filter(l => l !== fn); };
  }

  private notifyListeners() {
    this.listeners.forEach(fn => fn());
  }

  constructor() {
    // Restaurar sesión inmediatamente desde localStorage para evitar flash
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (raw) this.currentUser = JSON.parse(raw) as AppUser;
    } catch {
      this.currentUser = null;
    }

    // Restaurar suscripción cacheada para evitar flash de banner gratuito
    try {
      const subRaw = localStorage.getItem(SUBSCRIPTION_CACHE_KEY);
      if (subRaw) this.subscription = JSON.parse(subRaw) as SubscriptionState;
    } catch {
      this.subscription = null;
    }

    // Si esta carga es un intento de recuperación de contraseña, empezar en
    // blanco aunque haya una sesión cacheada de un login anterior en este
    // navegador — un link de recuperación nunca debe heredar ni exponer una
    // sesión normal previa mientras se muestra /reset-password.
    if (this.recoveryMode) {
      this.currentUser = null;
      this.subscription = null;
    }

    // Verificar/actualizar con Supabase
    supabase.auth.getSession().then(({ data: { session } }) => {
      // Un link de recuperación de contraseña también deja una sesión válida en
      // Supabase (necesaria para que ResetPassword.tsx pueda llamar updateUser),
      // pero NUNCA debe tratarse como un login normal — si no, el usuario entra
      // directo al panel saltándose la pantalla de nueva contraseña.
      // `recoveryMode` se calculó de forma SÍNCRONA al cargar el módulo, antes
      // de que Supabase pudiera limpiar el hash de la URL, así que sigue siendo
      // confiable aunque este callback corra después de que el hash ya no esté
      // (ver RECOVERY_ATTEMPT_ON_LOAD). ResetPassword.tsx es quien decide, con
      // su propia verificación de sesión, si el link es válido o ya expiró.
      if (this.recoveryMode) {
        this.isLoading = false;
        this.notifyListeners();
        return;
      }
      if (session) {
        this.handleSupabaseSession(session);
      } else {
        this.currentUser = null;
        this.subscription = null;
        localStorage.removeItem(SESSION_KEY);
        localStorage.removeItem(SUBSCRIPTION_CACHE_KEY);
        this.isLoading = false;
        this.notifyListeners();
      }
    });

    supabase.auth.onAuthStateChange((event, session) => {
      // Un evento PASSWORD_RECOVERY se transmite (BroadcastChannel) a TODAS
      // las pestañas abiertas del mismo origen, no solo a la que recibió el
      // link — nunca debe adoptarse como sesión normal en ninguna pestaña,
      // sea o no la que originó el link.
      if (event === 'PASSWORD_RECOVERY') return;

      // Mientras esta carga de página esté en modo recovery (ver
      // RECOVERY_ATTEMPT_ON_LOAD), ignoramos cualquier otra sesión que llegue
      // por este listener (INITIAL_SESSION, SIGNED_IN, TOKEN_REFRESHED...):
      // nunca debe traducirse en un login normal de la app hasta que el
      // usuario complete el cambio de contraseña (o abandone el flujo).
      if (this.recoveryMode) return;

      if (session) {
        this.handleSupabaseSession(session);
      } else {
        this.currentUser = null;
        this.subscription = null;
        localStorage.removeItem(SESSION_KEY);
        localStorage.removeItem(SUBSCRIPTION_CACHE_KEY);
        this.isLoading = false;
        this.notifyListeners();
      }
    });

    try {
      const raw = localStorage.getItem(PERMISSIONS_KEY);
      const stored = raw ? (JSON.parse(raw) as PagePermission[]) : null;
      this.permissions = mergePermissions(stored, DEFAULT_PERMISSIONS);
      localStorage.setItem(PERMISSIONS_KEY, JSON.stringify(this.permissions));
    } catch {
      this.permissions = DEFAULT_PERMISSIONS;
    }
  }

  async handleSupabaseSession(session: any) {
    this.isLoading = true;
    // Solo notificar temprano si ya hay cache de suscripción — evita flash de banner gratuito
    if (this.subscription !== null) {
      this.notifyListeners();
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', session.user.id)
      .single();

    const user: AppUser = {
      id:                    session.user.id,
      email:                 session.user.email || '',
      role:                  (profile?.role as UserRole) || 'nutricionista',
      linkCode:              profile?.link_code || '',
      linkedReceptionistIds: profile?.linked_receptionist_ids || [],
      linkedNutritionistIds: profile?.linked_nutritionist_ids || [],
      profile: {
        name:              profile?.name               || session.user.user_metadata?.name || 'Usuario',
        email:             session.user.email          || '',
        timezone:          profile?.timezone            || 'UTC-06:00',
        specialty:         profile?.specialty           || '',
        avatar:            profile?.avatar              || '',
        professionalTitle: profile?.professional_title  || 'Lic.',
        licenseNumber:     profile?.license_number      || '',
        phone:             profile?.phone               || '',
        personalPhone:     profile?.personal_phone      || '',
        contactEmail:      profile?.contact_email       || '',
        instagramHandle:   profile?.instagram_handle    || '',
        website:           profile?.website             || '',
        address:           profile?.address             || '',
        country:           profile?.country             || '',
        dateOfBirth:       profile?.date_of_birth       || '',
        currency:          profile?.currency            || '$',
        shareDigitalMenuMessage: profile?.share_digital_menu_message || undefined,
        navbarConfig:      (profile?.navbarconfig as 'sidebar' | 'topnav') || 'sidebar',
        portalConfig:      profile?.patient_portal_config || undefined,
        menuReferenceCardConfig: profile?.menu_reference_card_config || undefined,
      } as any,
    };

    this.currentUser = user;
    localStorage.setItem(SESSION_KEY, JSON.stringify(user));

    // Load subscription (only relevant for nutricionista; admin is always pro)
    if (user.role === 'nutricionista') {
      const { data: sub } = await supabase
        .from('subscriptions')
        .select('plan, status, current_period_start, current_period_end, cancelled_at, recurrente_subscription_id')
        .eq('owner_id', user.id)
        .single();
      this.subscription = sub ?? { plan: 'free', status: 'free', current_period_start: null, current_period_end: null, cancelled_at: null, recurrente_subscription_id: null };

      // Auto-expire cancelled_pending when current_period_end has passed.
      // Downgrade + "ahora estás en Plan Básico" email happen server-side in
      // expire-subscription (idempotent — safe to call on every session load).
      if (this.subscription.status === 'cancelled_pending' && this.subscription.current_period_end) {
        const expired = new Date(this.subscription.current_period_end) < new Date();
        if (expired) {
          this.subscription = { ...this.subscription, plan: 'free', status: 'free' };
          supabase.functions.invoke('expire-subscription');
        }
      }

      // Salvaguarda: si status sigue 'active'/'past_due' pero el período pagado venció hace
      // más de 5 días (margen para retries/webhooks lentos de Recurrente), no confiar ciegamente
      // en el status — el webhook de renovación pudo haber fallado en silencio.
      if (
        (this.subscription.status === 'active' || this.subscription.status === 'past_due') &&
        this.subscription.current_period_end
      ) {
        const GRACE_DAYS = 5;
        const graceDeadline = new Date(this.subscription.current_period_end);
        graceDeadline.setDate(graceDeadline.getDate() + GRACE_DAYS);
        if (graceDeadline < new Date()) {
          this.subscription = { ...this.subscription, plan: 'free', status: 'free' };
          supabase.from('subscriptions').update({ plan: 'free', status: 'cancelled', updated_at: new Date().toISOString() }).eq('owner_id', user.id);
          supabase.from('profiles').update({ plan: 'free' }).eq('id', user.id);
        }
      }
    } else {
      this.subscription = null;
    }

    // Persistir suscripción en cache para el próximo reload
    if (this.subscription !== null) {
      localStorage.setItem(SUBSCRIPTION_CACHE_KEY, JSON.stringify(this.subscription));
    } else {
      localStorage.removeItem(SUBSCRIPTION_CACHE_KEY);
    }

    // Si la cuenta se creó desde un link de invitación de recepcionista
    // (con el código de vinculación de la nutricionista embebido), completar
    // la vinculación automáticamente ahora que ya hay sesión activa.
    if (user.role === 'recepcionista') {
      const pendingLinkCode = localStorage.getItem(PENDING_LINK_CODE_KEY);
      if (pendingLinkCode) {
        localStorage.removeItem(PENDING_LINK_CODE_KEY);
        this.linkNutritionistToReceptionistByCode(pendingLinkCode).catch(err =>
          console.error('Error al vincular automáticamente con la nutricionista:', err)
        );
      }
    }

    await store.initForUser(user.id);
    this.isLoading = false;
    this.notifyListeners();
  }

  savePendingLinkCode(code: string): void {
    localStorage.setItem(PENDING_LINK_CODE_KEY, code);
  }

  // ── Auth ──────────────────────────────────────────────────────────────────

  async login(email: string, password: string, captchaToken?: string): Promise<AppUser | null> {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password, options: { captchaToken } });
  if (error || !data.user) return null;

  // Esperar a que handleSupabaseSession termine
  await this.handleSupabaseSession(data.session);
  return this.currentUser;
  }

  async signUp(email: string, password: string, name: string, role: UserRole, timezone: string, avatar?: string, country?: string, dateOfBirth?: string, currency?: string, captchaToken?: string): Promise<{ ok: boolean; message?: string }> {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { name, role }, captchaToken },
    });
    if (error) return { ok: false, message: error.message };
    if (!data.user) return { ok: false, message: 'Error al crear el usuario.' };

    const { error: profileError } = await supabase
      .from('profiles')
      .upsert({ id: data.user.id, name, role, timezone, avatar: avatar || '', email, country: country || '', date_of_birth: dateOfBirth || null, currency: currency || '$' }, { onConflict: 'id' });

    if (profileError) {
      console.error('Error creating profile:', profileError);
      return { ok: false, message: 'Error al crear el perfil de usuario.' };
    }

    // Sincronizar currentUser inmediatamente (igual que en login()).
    // Sin esto, Register.tsx navega antes de que el listener async de
    // onAuthStateChange termine de poblar el usuario, dejando App.tsx
    // en pantalla blanca hasta recargar.
    if (data.session) {
      await this.handleSupabaseSession(data.session);
    }

    return { ok: true };
  }

  async logout(): Promise<void> {
    await supabase.auth.signOut();
    this.currentUser = null;
    this.selectedNutritionistId = null;
    this.subscription = null;
    localStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(SUBSCRIPTION_CACHE_KEY);
    await store.initForUser('guest');
  }

  getCurrentUser(): AppUser | null {
    return this.currentUser;
  }

  isAuthenticated(): boolean {
    return this.currentUser !== null;
  }

  /**
   * True si esta carga de página es un intento de recuperación de contraseña
   * (el usuario llegó desde el link del correo de "olvidé mi contraseña").
   * Se calcula una sola vez, de forma síncrona, al cargar la página — ver
   * RECOVERY_ATTEMPT_ON_LOAD. ResetPassword.tsx lo usa para decidir si debe
   * verificar una sesión de recovery o mostrar directamente "enlace inválido".
   */
  isPasswordRecovery(): boolean {
    return this.recoveryMode;
  }

  /** Sale del modo recovery. Se llama tras completar o abandonar el cambio de contraseña. */
  exitRecoveryMode(): void {
    this.recoveryMode = false;
  }

  // ── Permissions ───────────────────────────────────────────────────────────

  getPermissions(): PagePermission[] {
    return this.permissions;
  }

  updatePermissions(permissions: PagePermission[]): void {
    this.permissions = mergePermissions(permissions, DEFAULT_PERMISSIONS);
    localStorage.setItem(PERMISSIONS_KEY, JSON.stringify(this.permissions));
  }

  canAccessPage(pageId: string): boolean {
    if (!this.currentUser) return false;
    const page = this.permissions.find(p => p.pageId === pageId);
    if (!page) return false;
    return page.roles.includes(this.currentUser.role);
  }

  canAccessModule(pageId: string, moduleId: string): boolean {
    if (!this.currentUser) return false;
    const page = this.permissions.find(p => p.pageId === pageId);
    if (!page?.modules) return false;
    const mod = page.modules.find(m => m.moduleId === moduleId);
    if (!mod) return false;
    return mod.roles.includes(this.currentUser.role);
  }

  // ── Linked Users ──────────────────────────────────────────────────────────

  async getLinkedReceptionists() {
    const current = this.currentUser;
    if (!current) return [];
    const { data: links } = await supabase
      .from('profile_links')
      .select('receptionist_id')
      .eq('nutritionist_id', current.id);
    if (!links) return [];
    const ids = links.map((l: any) => l.receptionist_id);
    if (!ids.length) return [];
    const { data } = await supabase
      .from('profiles')
      .select('*')
      .in('id', ids)
      .eq('role', 'recepcionista');
    return data || [];
  }

  async getLinkedNutritionists(): Promise<AppUser[]> {
    if (this._linkedNutritionistsCache !== null) return this._linkedNutritionistsCache;
    const current = this.currentUser;
    if (!current) return [];
    // 1. Buscar los nutritionist_id donde el receptionist_id es el usuario actual
    const { data: links, error } = await supabase
      .from('profile_links')
      .select('nutritionist_id')
      .eq('receptionist_id', current.id);
    if (error || !links) return [];
    const ids = links.map((l: any) => l.nutritionist_id);
    if (ids.length === 0) { this._linkedNutritionistsCache = []; return []; }
    // 2. Traer los perfiles de esos IDs sólo si son nutricionistas
    const { data, error: profErr } = await supabase
      .from('profiles')
      .select('*')
      .in('id', ids)
      .eq('role', 'nutricionista');
    if (profErr || !data) return [];
    const result = data.map(mapProfileToAppUser);
    this._linkedNutritionistsCache = result;
    return result;
  }

  clearLinkedNutritionistsCache() {
    this._linkedNutritionistsCache = null;
  }

  // ── Vinculación ───────────────────────────────────────────────────────────

  async linkReceptionistToNutritionistByCode(code: string) {
    const current = this.currentUser;
    if (!current || current.role !== 'nutricionista') return { ok: false, message: 'No autorizado.' };
    // Buscar recepcionista por código
    const { data: recep, error } = await supabase
      .from('profiles')
      .select('id, name')
      .eq('link_code', code.trim().toUpperCase())
      .eq('role', 'recepcionista')
      .single();
    if (error || !recep) return { ok: false, message: 'Código inválido.' };
    // CREAR vínculo N:M
    const { error: linkError } = await supabase
      .from('profile_links')
      .insert([{ nutritionist_id: current.id, receptionist_id: recep.id }]);
    if (linkError && linkError.code === '23505') return { ok: false, message: 'Ya está vinculada.' };
    if (linkError) return { ok: false, message: 'Error inesperado.' };
    return { ok: true, message: `Recepcionista ${recep.name} vinculada correctamente.` };
  }

  async linkNutritionistToReceptionistByCode(code: string) {
    const current = this.currentUser;
    if (!current || current.role !== 'recepcionista') return { ok: false, message: 'No autorizado.' };
    const { data: nutri, error } = await supabase
      .from('profiles')
      .select('id, name')
      .eq('link_code', code.trim().toUpperCase())
      .eq('role', 'nutricionista')
      .single();
    if (error || !nutri) return { ok: false, message: 'Código inválido.' };
    const { error: linkError } = await supabase
      .from('profile_links')
      .insert([{ nutritionist_id: nutri.id, receptionist_id: current.id }]);
    if (linkError && linkError.code === '23505') return { ok: false, message: 'Ya está vinculada.' };
    if (linkError) return { ok: false, message: 'Error inesperado.' };
    this.clearLinkedNutritionistsCache();
    return { ok: true, message: `Nutricionista ${nutri.name} vinculada correctamente.` };
  }

  async unlinkReceptionistFromNutritionist(receptionistId: string): Promise<{ ok: boolean; message: string }> {
    const current = this.currentUser;
    if (!current || current.role !== 'nutricionista') return { ok: false, message: 'No autorizado.' };
    const { error } = await supabase
      .from('profile_links')
      .delete()
      .eq('nutritionist_id', current.id)
      .eq('receptionist_id', receptionistId);
    if (error) return { ok: false, message: 'Error al desvincular.' };
    return { ok: true, message: 'Recepcionista desvinculada correctamente.' };
  }

  async unlinkNutritionistFromReceptionist(nutritionistId: string): Promise<{ ok: boolean; message: string }> {
    const current = this.currentUser;
    if (!current || current.role !== 'recepcionista') return { ok: false, message: 'No autorizado.' };
    const { error } = await supabase
      .from('profile_links')
      .delete()
      .eq('nutritionist_id', nutritionistId)
      .eq('receptionist_id', current.id);
    if (error) return { ok: false, message: 'Error al desvincular.' };
    this.clearLinkedNutritionistsCache();
    return { ok: true, message: 'Nutricionista desvinculada correctamente.' };
  }

  async generateAndSaveLinkCode(): Promise<string> {
  if (!this.currentUser) throw new Error('No usuario autenticado');
  // 1. Generar el código bonito (NUTRI-, RECEP-)
  const prefix = this.currentUser.role === 'recepcionista' ? 'RECEP' : 'NUTRI';
  const random = Math.random().toString(36).substring(2, 8).toUpperCase();
  const code = `${prefix}-${random}`;
  // 2. Guardar el código en el perfil en DB
  await supabase
    .from('profiles')
    .update({ link_code: code })
    .eq('id', this.currentUser.id);
  // 3. Refrescar el usuario actual (opcional pero recomendable)
  this.currentUser.linkCode = code;
  localStorage.setItem('nutricrm_session_v1', JSON.stringify(this.currentUser));
  return code;
}

  // ── Calendar Selector ─────────────────────────────────────────────────────

  getSelectedNutritionistId(): string | null {
    return this.selectedNutritionistId;
  }

  setSelectedNutritionistId(id: string): void {
    this.selectedNutritionistId = id;
  }

  // ── Profile update ────────────────────────────────────────────────────────

  async updateCurrentUserProfile(profile: UserProfile): Promise<void> {
    if (!this.currentUser) return;
    const { error } = await supabase
      .from('profiles')
      .update({
        name:               profile.name,
        professional_title: profile.professionalTitle,
        specialty:          profile.specialty,
        license_number:     profile.licenseNumber,
        timezone:           profile.timezone,
        avatar:             profile.avatar,
        phone:              profile.phone,
        personal_phone:     profile.personalPhone,
        contact_email:      profile.contactEmail,
        instagram_handle:   profile.instagramHandle,
        website:            profile.website,
        address:            profile.address,
        country:            profile.country,
        date_of_birth:      profile.dateOfBirth || null,
        currency:           profile.currency || '$',
        navbarconfig:       profile.navbarConfig || 'sidebar',
        share_digital_menu_message: profile.shareDigitalMenuMessage,
      })
      .eq('id', this.currentUser.id);
    if (error) {
      console.error('Error updating profile:', error);
      throw error;
    }
    this.currentUser = { ...this.currentUser, profile };
    localStorage.setItem(SESSION_KEY, JSON.stringify(this.currentUser));
    window.dispatchEvent(new CustomEvent('nutriflow-profile-updated'));
  }

  patchCurrentUserPortalConfig(portalConfig: Record<string, any>): void {
    if (!this.currentUser) return;
    this.currentUser = {
      ...this.currentUser,
      profile: { ...this.currentUser.profile, portalConfig },
    };
    localStorage.setItem(SESSION_KEY, JSON.stringify(this.currentUser));
  }

  patchCurrentUserMenuReferenceCardConfig(menuReferenceCardConfig: Record<string, any>): void {
    if (!this.currentUser) return;
    this.currentUser = {
      ...this.currentUser,
      profile: { ...this.currentUser.profile, menuReferenceCardConfig },
    };
    localStorage.setItem(SESSION_KEY, JSON.stringify(this.currentUser));
  }

  getUserProfile(): UserProfile {
    return this.currentUser?.profile ?? ({} as UserProfile);
  }

  // ── Subscription helpers ──────────────────────────────────────────────────

  /** True si el usuario tiene acceso Pro activo. Admin siempre es pro. */
  isPro(): boolean {
    if (!this.currentUser) return false;
    if (this.currentUser.role === 'admin') return true;
    if (!this.subscription) return false;
    const { plan, status } = this.subscription;
    // cancelled_pending: voluntarily cancelled but still within paid period
    // past_due: payment failed but Recurrente is still retrying — keep access during retry window
    return plan === 'pro' && (status === 'active' || status === 'cancelled_pending' || status === 'past_due');
  }

  /** Redirige al checkout de Recurrente para suscribirse a Pro. */
  async startCheckout(): Promise<{ ok: boolean; message?: string }> {
    const user = this.currentUser;
    if (!user) return { ok: false, message: 'No hay sesión activa.' };
    if (user.role !== 'nutricionista') {
      return { ok: false, message: 'Solo la nutricionista puede suscribirse a Plan Pro.' };
    }

    const existingSub = this.subscription;
    if (existingSub && (existingSub.status === 'active' || existingSub.status === 'cancelled_pending')) {
      return { ok: false, message: 'Ya tienes una suscripción Pro activa.' };
    }

    // Verificar también en Supabase por si el estado local está desactualizado
    const { data: dbSub } = await supabase
      .from('subscriptions')
      .select('status, recurrente_subscription_id')
      .eq('owner_id', user.id)
      .single();
    if (dbSub && dbSub.status === 'active') {
      return { ok: false, message: 'Ya tienes una suscripción Pro activa. Recarga la página para ver tu plan actualizado.' };
    }

    try {
      const { data, error } = await supabase.functions.invoke('create-checkout');
      if (error) return { ok: false, message: 'Error al crear el checkout.' };
      if (!data?.ok) return { ok: false, message: data?.message || 'Error al crear el checkout.' };
      if (data.checkout_url) { window.location.href = `${data.checkout_url}?lang=es`; return { ok: true }; }
      return { ok: false, message: 'No se recibió URL de pago.' };
    } catch {
      return { ok: false, message: 'Error de conexión.' };
    }
  }

  /**
   * True si el dueño (owner_id) de un recurso tiene acceso Pro activo.
   * A diferencia de isPro(), que solo evalúa la suscripción del usuario logueado,
   * esta función resuelve el plan del owner real — necesaria cuando una recepcionista
   * (sin suscripción propia) crea recursos dentro del calendario de su nutri vinculada.
   */
  async isOwnerPro(ownerId: string): Promise<boolean> {
    if (this.currentUser?.id === ownerId) return this.isPro();

    const { data: sub } = await supabase
      .from('subscriptions')
      .select('plan, status')
      .eq('owner_id', ownerId)
      .single();
    if (!sub) return false;
    return sub.plan === 'pro' && (sub.status === 'active' || sub.status === 'cancelled_pending' || sub.status === 'past_due');
  }

  /** True si alcanzó el límite de 10 pacientes activos en plan Free. */
  patientLimitReached(activePatientCount: number): boolean {
    if (this.isPro()) return false;
    return activePatientCount >= 10;
  }

  /**
   * True si alcanzó el límite de 20 citas en plan Free.
   * `isProOverride` permite evaluar el plan del owner del calendario en vez del usuario
   * logueado (caso recepcionista) — ver isOwnerPro().
   */
  appointmentLimitReached(appointmentCount: number, isProOverride?: boolean): boolean {
    if (isProOverride ?? this.isPro()) return false;
    return appointmentCount >= 20;
  }

  /** True si alcanzó el límite de 20 registros de pagos en plan Free. */
  invoiceLimitReached(invoiceCount: number): boolean {
    if (this.isPro()) return false;
    return invoiceCount >= 20;
  }

  /** Cancela la suscripción activa via Edge Function (server-side). */
  async cancelSubscription(): Promise<{ ok: boolean; message?: string; access_until?: string | null }> {
    const user = this.currentUser;
    if (!user || user.role !== 'nutricionista') return { ok: false, message: 'No aplica.' };

    try {
      const { data, error } = await supabase.functions.invoke('cancel-subscription');
      if (error) return { ok: false, message: 'Error de conexión al cancelar.' };
      const body = data as { ok: boolean; message?: string; access_until?: string | null };
      if (!body.ok) return { ok: false, message: body.message ?? 'Error al cancelar.' };

      // Keep plan = 'pro' locally so isPro() stays true until current_period_end
      this.subscription = {
        ...this.subscription!,
        status:       'cancelled_pending',
        cancelled_at: new Date().toISOString(),
      };
      localStorage.setItem(SUBSCRIPTION_CACHE_KEY, JSON.stringify(this.subscription));
      this.notifyListeners();
      return { ok: true, access_until: body.access_until };
    } catch {
      return { ok: false, message: 'Error de conexión al cancelar.' };
    }
  }

  getSubscription(): SubscriptionState | null {
    return this.subscription;
  }

  /** Inicia el flujo de cambio de tarjeta (checkout mode=setup) sin cancelar la suscripción actual. */
  async updatePaymentMethod(): Promise<{ ok: boolean; message?: string }> {
    const user = this.currentUser;
    if (!user || user.role !== 'nutricionista') return { ok: false, message: 'No aplica.' };

    try {
      const { data, error } = await supabase.functions.invoke('update-payment-method');
      if (error) return { ok: false, message: 'Error de conexión al iniciar la actualización.' };
      const body = data as { ok: boolean; message?: string; checkout_url?: string };
      if (!body.ok || !body.checkout_url) return { ok: false, message: body.message ?? 'Error al actualizar tarjeta.' };
      window.location.href = body.checkout_url;
      return { ok: true };
    } catch {
      return { ok: false, message: 'Error de conexión al iniciar la actualización.' };
    }
  }

  /** Recarga el estado de suscripción desde Supabase (útil al volver del checkout). */
  async refreshSubscription(): Promise<void> {
    const user = this.currentUser;
    if (!user || user.role !== 'nutricionista') return;
    const { data: sub } = await supabase
      .from('subscriptions')
      .select('plan, status, current_period_start, current_period_end, cancelled_at, recurrente_subscription_id')
      .eq('owner_id', user.id)
      .single();
    if (sub) {
      this.subscription = sub;
      localStorage.setItem(SUBSCRIPTION_CACHE_KEY, JSON.stringify(this.subscription));
    }
    this.notifyListeners();
  }
}

export const authStore = new AuthStore();