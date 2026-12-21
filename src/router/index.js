import { watch } from 'vue'
import { createRouter, createWebHistory } from 'vue-router'
import { currentLocale, t } from '@/shared/i18n'
import { PERMISSIONS } from '@/shared/constants/roles'
import { NAV_KEYS, ROUTE_NAMES } from '@/shared/constants/routes'
import { useReviewsStore } from '@/shared/stores/reviews'
import { SITE } from '@/shared/constants/site'
import { useSessionStore } from '@/shared/stores/session'
import { TOKEN_KEY } from '@/shared/api/http'
import { safeRedirect } from '@/shared/utils/redirect'

const routes = [
  {
    path: '/welcome',
    name: ROUTE_NAMES.LANDING,
    component: () => import('@/pages/landing/LandingPage.vue'),
    meta: { title: null, layout: 'blank', public: true },
  },
  {
    path: '/login',
    name: ROUTE_NAMES.LOGIN,
    component: () => import('@/pages/login/LoginPage.vue'),
    meta: { title: 'ui.titles.login', layout: 'blank', public: true },
  },
  {
    path: '/signup',
    name: ROUTE_NAMES.SIGNUP,
    component: () => import('@/pages/signup/SignupPage.vue'),
    meta: { title: 'ui.titles.signup', layout: 'blank', public: true },
  },
  {
    path: '/',
    name: ROUTE_NAMES.DASHBOARD,
    component: () => import('@/pages/dashboard/DashboardPage.vue'),
    meta: { title: null, navKey: NAV_KEYS.DASHBOARD, compactTop: true },
  },
  {
    path: '/products/:id',
    name: ROUTE_NAMES.PRODUCT_DETAIL,
    component: () => import('@/pages/product-detail/ProductDetailPage.vue'),
    meta: { title: 'ui.titles.product', navKey: NAV_KEYS.DASHBOARD },
  },
  {
    path: '/reviews/new',
    name: ROUTE_NAMES.REVIEW_NEW,
    component: () => import('@/pages/review-new/ReviewNewPage.vue'),
    meta: { title: 'ui.titles.reviewNew', navKey: NAV_KEYS.REVIEW_NEW, permission: PERMISSIONS.REVIEW_CREATE, needsReviews: true },
  },
  {
    path: '/reviews/:id',
    name: ROUTE_NAMES.REVIEW_DETAIL,
    component: () => import('@/pages/review-detail/ReviewDetailPage.vue'),
    meta: { title: 'ui.titles.reviewDetail', navKey: NAV_KEYS.HISTORY, needsReviews: true },
  },
  {
    path: '/reviews/:id/report',
    name: ROUTE_NAMES.REVIEW_REPORT,
    component: () => import('@/pages/review-report/ReviewReportPage.vue'),
    meta: { title: 'ui.titles.report', layout: 'blank', needsReviews: true },
  },
  {
    path: '/batch',
    name: ROUTE_NAMES.BATCH,
    component: () => import('@/pages/batch/BatchPage.vue'),
    meta: { title: 'ui.titles.batch', navKey: NAV_KEYS.BATCH, permission: PERMISSIONS.REVIEW_CREATE },
  },
  {
    path: '/history',
    name: ROUTE_NAMES.HISTORY,
    component: () => import('@/pages/history/HistoryPage.vue'),
    meta: { title: 'ui.titles.history', navKey: NAV_KEYS.HISTORY },
  },
  {
    path: '/credits',
    name: ROUTE_NAMES.CREDITS,
    component: () => import('@/pages/credits/CreditsPage.vue'),
    meta: { title: 'ui.titles.credits' },
  },
  {
    path: '/standards',
    name: ROUTE_NAMES.STANDARDS,
    component: () => import('@/pages/standards/StandardsPage.vue'),
    meta: { title: 'ui.titles.standards', navKey: NAV_KEYS.STANDARDS },
  },
  {
    path: '/privacy-policy',
    name: ROUTE_NAMES.PRIVACY_POLICY,
    component: () => import('@/pages/privacy-policy/PrivacyPolicyPage.vue'),
    meta: { title: 'ui.titles.privacyPolicy', layout: 'blank', public: true },
  },
  {
    path: '/terms',
    name: ROUTE_NAMES.TERMS,
    component: () => import('@/pages/terms/TermsPage.vue'),
    meta: { title: 'ui.titles.terms', layout: 'blank', public: true },
  },
  { path: '/:pathMatch(.*)*', redirect: { name: ROUTE_NAMES.DASHBOARD } },
]

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior: () => ({ top: 0 }),
})

// Render 백엔드가 잠에서 깨는 동안 refresh가 수십 초 걸릴 수 있다. 이 탭에 토큰이 없는 방문자는
// 이 시간만 기다리고 비로그인으로 보아 랜딩을 보여 준다.
const RESTORE_WAIT_MS = 3000
const AUTH_FORMS = new Set([ROUTE_NAMES.LOGIN, ROUTE_NAMES.SIGNUP])
// 공개 화면은 세션 확인을 기다리지 않으므로, 확인이 끝나 로그인 상태로 밝혀지면 이 화면에서 떠나보낸다.
let restoring = null
let restoreDone = false
let sentAwayBeforeRestore = false

function restoreSession(session) {
  if (!restoring) {
    restoring = session.restore().finally(() => { restoreDone = true })
    // 기다리다 랜딩으로 보냈거나 로그인, 가입 화면에 있는데 로그인 상태로 밝혀지면 가려던 화면으로 보낸다.
    restoring
      .then(() => router.isReady())
      .then(() => {
        const current = router.currentRoute.value
        const leave = AUTH_FORMS.has(current.name) || (sentAwayBeforeRestore && current.name === ROUTE_NAMES.LANDING)
        if (session.isAuthenticated && leave) {
          return router.replace(safeRedirect(current.query.redirect))
        }
      })
      .catch(() => { /* 복원 실패는 가드에서 비로그인으로 처리한다 */ })
  }
  return restoring
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// NFR-9: 로그인 필수 + 역할 권한 가드
router.beforeEach(async (to) => {
  const session = useSessionStore()
  const pending = restoreSession(session)
  // 공개 화면(랜딩, 로그인, 가입, 약관)은 세션 확인을 기다리지 않고 바로 보여 준다.
  // 백엔드가 응답하지 않아도 로그인 화면은 열려야 한다. 이미 로그인했으면 기다릴 것이 없다.
  if (!to.meta.public && !session.isAuthenticated) {
    // 이 탭에 토큰이 남아 있으면 로그인했던 사용자이므로 끝까지 기다린다.
    await (sessionStorage.getItem(TOKEN_KEY) ? pending : Promise.race([pending, delay(RESTORE_WAIT_MS)]))
  }
  // 목록은 화면을 먼저 보여 주고 뒤에서 받는다. 처음 여는 화면이 목록 속 검토를 바로 써야 할 때만
  // (새 버전 신청, 상세, 리포트) 첫 목록을 기다린다.
  if (session.isAuthenticated) {
    const reviews = useReviewsStore()
    const loading = reviews.load()
    if (to.meta.needsReviews && !reviews.loaded) await loading
  }
  if (!to.meta.public && !session.isAuthenticated) {
    if (!restoreDone) sentAwayBeforeRestore = true
    // 로그인하지 않은 방문자는 어느 화면으로 들어오든 서비스 소개부터 본다. 로그인 뒤 돌아갈 곳만 남긴다.
    return { name: ROUTE_NAMES.LANDING, query: to.name === ROUTE_NAMES.DASHBOARD ? {} : { redirect: to.fullPath } }
  }
  if ((to.name === ROUTE_NAMES.LOGIN || to.name === ROUTE_NAMES.SIGNUP) && session.isAuthenticated) {
    return { name: ROUTE_NAMES.DASHBOARD }
  }
  if (to.meta.permission && !session.can(to.meta.permission)) return { name: ROUTE_NAMES.DASHBOARD }
  return true
})

router.afterEach((to) => {
  // 언어를 바꾸면 현재 화면 제목도 다시 쓴다
  setDocumentTitle(to)
})

function setDocumentTitle(route) {
  // 탭 제목: '화면 이름 | VeRo', 화면 이름이 없으면 'VeRo, 화장품 광고 사전검토'
  document.title = route.meta.title ? `${t(route.meta.title)} | ${SITE.orgName}` : `${SITE.orgName}, ${SITE.serviceName}`
}
watch(() => currentLocale(), () => setDocumentTitle(router.currentRoute.value))

export default router
