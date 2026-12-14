import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useProjectsStore } from '@/stores/projects'
import { useToast } from '@/composables/useToast'
import { trackPageview } from '@/analytics'
import { rememberReferral } from '@/composables/referral'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/invite/:token',
      name: 'accept-invite',
      component: () => import('@/Pages/AcceptInvitePage.vue'),
    },
    {
      // Convite para a organização (Business): e-mail ou link da empresa
      path: '/convite/organizacao/:token',
      name: 'accept-org-invite',
      component: () => import('@/Pages/AcceptOrgInvitePage.vue'),
    },
    {
      path: '/login',
      name: 'login',
      component: () => import('@/Pages/auth/LoginPage.vue'),
      meta: { guest: true },
    },
    {
      path: '/register',
      name: 'register',
      component: () => import('@/Pages/auth/RegisterPage.vue'),
      meta: { guest: true },
    },
    {
      path: '/forgot-password',
      name: 'forgot-password',
      component: () => import('@/Pages/auth/ForgotPasswordPage.vue'),
      meta: { guest: true },
    },
    {
      path: '/reset-password',
      name: 'reset-password',
      component: () => import('@/Pages/auth/ResetPasswordPage.vue'),
      meta: { guest: true },
    },
    {
      // Tela de confirmação de e-mail: requer login, mas NÃO e-mail verificado.
      path: '/verify-email',
      name: 'verify-email',
      component: () => import('@/Pages/auth/VerifyEmailPage.vue'),
      meta: { auth: true },
    },
    {
      path: '/auth/callback',
      name: 'auth-callback',
      component: () => import('@/Pages/auth/AuthCallbackPage.vue'),
    },
    // Páginas legais — públicas (acessíveis logado ou não).
    {
      path: '/termos',
      name: 'terms',
      component: () => import('@/Pages/legal/TermsPage.vue'),
    },
    {
      path: '/privacidade',
      name: 'privacy',
      component: () => import('@/Pages/legal/PrivacyPage.vue'),
    },
    {
      // Professor confere o código do relatório de contribuição (público)
      path: '/verificar/:code?',
      name: 'verify-report',
      component: () => import('@/Pages/VerifyReportPage.vue'),
    },
    {
      // Relatório de contribuição em folha A4 (fora do layout, para virar PDF)
      path: '/projects/:id/relatorio',
      name: 'project-report',
      component: () => import('@/Pages/projects/ReportPage.vue'),
      meta: { auth: true },
    },
    {
      // Retrospectiva do semestre em tela cheia (fora do layout do app)
      path: '/retrospectiva',
      name: 'wrapped',
      component: () => import('@/Pages/WrappedPage.vue'),
      meta: { auth: true },
    },
    {
      // Visitante na raiz vê a página inicial; logado vê o app (ver HomePage).
      path: '/',
      component: () => import('@/Pages/HomePage.vue'),
      meta: { auth: true },
      children: [
        {
          path: '',
          name: 'dashboard',
          component: () => import('@/Pages/dashboard/HomeSwitch.vue'),
        },
        {
          path: 'my-tasks',
          name: 'my-tasks',
          // Mesma lista para todos os planos (o visual Business só tira os efeitos)
          component: () => import('@/Pages/MyTasksPage.vue'),
        },
        {
          path: 'avisos',
          name: 'notifications',
          component: () => import('@/Pages/mobile/NotificationsPage.vue'),
        },
        {
          path: 'voce',
          name: 'you',
          component: () => import('@/Pages/mobile/YouPage.vue'),
        },
        {
          path: 'calendar',
          name: 'calendar',
          component: () => import('@/Pages/CalendarPage.vue'),
        },
        {
          path: 'projects',
          name: 'projects',
          component: () => import('@/Pages/projects/ProjectsPage.vue'),
        },
        {
          path: 'organizacao',
          name: 'organization',
          component: () => import('@/Pages/OrganizationPage.vue'),
        },
        {
          path: 'settings',
          redirect: '/settings/profile',
        },
        {
          path: 'settings/:tab',
          name: 'settings',
          component: () => import('@/Pages/settings/SettingsPage.vue'),
        },
        // Compatibilidade: /plans antigo agora vive dentro de Configurações.
        {
          path: 'plans',
          redirect: '/settings/plans',
        },
        {
          path: 'projects/:id',
          name: 'project-detail',
          component: () => import('@/Pages/projects/ProjectDetailPage.vue'),
        },
        {
          path: 'projects/:id/kanban',
          name: 'project-kanban',
          component: () => import('@/Pages/projects/KanbanPage.vue'),
        },
        {
          // Celular: as tarefas do projeto em lista, agrupadas por coluna
          path: 'projects/:id/lista',
          name: 'project-list',
          component: () => import('@/Pages/mobile/ProjectListPage.vue'),
        },
        {
          path: 'projects/:id/members',
          name: 'project-members',
          component: () => import('@/Pages/projects/MembersPage.vue'),
        },
        {
          path: 'projects/:id/files',
          name: 'project-files',
          component: () => import('@/Pages/projects/FilesPage.vue'),
        },
        {
          path: 'projects/:id/meetings',
          name: 'project-meetings',
          component: () => import('@/Pages/projects/MeetingsPage.vue'),
        },
        {
          path: 'projects/:id/notes',
          name: 'project-notes',
          component: () => import('@/Pages/projects/NotesPage.vue'),
        },
        {
          path: 'projects/:id/mural',
          name: 'project-board',
          component: () => import('@/Pages/projects/BoardPage.vue'),
          meta: { planFeature: 'board' },
        },
        {
          path: 'projects/:id/ideias',
          name: 'project-ideas',
          component: () => import('@/Pages/projects/IdeasPage.vue'),
        },
        {
          path: 'projects/:id/conversa',
          name: 'project-chat',
          component: () => import('@/Pages/projects/ChatPage.vue'),
        },
        {
          path: 'projects/:id/ensaio',
          name: 'project-rehearsal',
          component: () => import('@/Pages/projects/RehearsalPage.vue'),
          meta: { planFeature: 'rehearsal' },
        },
        {
          path: 'projects/:id/raio-x',
          name: 'project-xray',
          component: () => import('@/Pages/projects/XrayPage.vue'),
        },
        {
          path: 'projects/:id/settings',
          name: 'project-settings',
          component: () => import('@/Pages/projects/SettingsPage.vue'),
        },
      ],
    },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})

router.beforeEach(async (to) => {
  const auth = useAuthStore()
  // Link de convite ("Indique e ganhe"): guarda o código para o cadastro.
  if (to.query.ref) rememberReferral(to.query.ref)

  // Hidrata a sessão (via cookie) na primeira navegação.
  if (!auth.ready) {
    await auth.fetchMe()
  }

  // Rotas protegidas exigem sessão (a raiz é pública: mostra a página inicial).
  if (to.meta.auth && !auth.isAuthenticated && to.name !== 'dashboard') {
    const query = to.fullPath !== '/' ? { redirect: to.fullPath } : {}
    return { path: '/login', query }
  }

  // Rotas de convidado: se já logado, manda para o destino adequado.
  if (to.meta.guest && auth.isAuthenticated) {
    return auth.isVerified ? '/' : '/verify-email'
  }

  // Gate de verificação: logado mas sem e-mail verificado só acessa /verify-email.
  if (auth.isAuthenticated && !auth.isVerified && to.meta.auth && to.name !== 'verify-email') {
    // Guarda o destino (ex.: link de convite) para seguir depois de verificar.
    return to.fullPath !== '/'
      ? { path: '/verify-email', query: { redirect: to.fullPath } }
      : '/verify-email'
  }

  // Já verificado não precisa da tela de verificação.
  if (to.name === 'verify-email' && auth.isVerified) {
    return '/'
  }

  // Telas de um projeto: se ele não existe mais ou a pessoa não faz parte dele
  // (link antigo, projeto apagado, saiu do grupo), volta para a lista com um
  // aviso, em vez de abrir um Kanban/mural vazio que parece ser dela.
  const projectId = Number(to.params.id)
  if (to.path.startsWith('/projects/') && projectId && auth.isAuthenticated && auth.isVerified) {
    const projects = useProjectsStore()
    if (projects.currentProject?.id !== projectId) {
      try {
        await projects.fetchProject(projectId)
      } catch (e: any) {
        const status = e?.response?.status
        if (status === 404 || status === 403) {
          useToast().error('Esse projeto não existe mais ou você não faz parte dele.')
          return '/projects'
        }
        // Sem conexão ou erro passageiro: deixa abrir; a própria tela avisa
      }
    }
  }
})

// Estatística de uso (GoatCounter): conta a tela final, depois de redirects e guards.
router.afterEach((to, _from, failure) => {
  if (!failure) trackPageview(to)
})

/*
 * Versão nova no ar: as telas são baixadas sob demanda, e os arquivos da versão
 * anterior somem a cada deploy. Quem estava com a aba aberta pede um arquivo
 * que não existe mais e a tela ficava em branco. Nesse caso, recarrega direto
 * no destino (uma vez só por minuto, para nunca entrar em laço).
 */
const RELOAD_KEY = 'acadflow:chunk-reload'
function reloadForNewVersion(path?: string): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0)
    if (Date.now() - last < 60_000) return false
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()))
  } catch { /* sem sessionStorage: recarrega mesmo assim */ }
  if (path) location.assign(path)
  else location.reload()
  return true
}
const isChunkError = (e: unknown) =>
  /dynamically imported module|Importing a module script failed|error loading dynamically|Failed to fetch/i.test(String((e as Error)?.message ?? e))

router.onError((err, to) => {
  if (isChunkError(err)) reloadForNewVersion(to.fullPath)
})
// Vite também avisa quando um pré-carregamento falha. O roteador (acima) sabe o
// destino e cuida das telas; isto cobre o resto (ex.: a esfera 3D), um instante depois.
window.addEventListener('vite:preloadError', () => {
  setTimeout(() => reloadForNewVersion(), 400)
})

export default router
