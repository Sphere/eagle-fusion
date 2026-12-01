import { CUSTOM_ELEMENTS_SCHEMA, NgModule } from '@angular/core'
import { RouterModule, Routes } from '@angular/router'
import { IdlePreloadingStrategy } from './services/idle-preloading.strategy'
import { ErrorResolverComponent, PageComponent, PageModule } from '@ws-widget/collection'
import { ExploreDetailResolve, PageResolve } from '@ws-widget/utils'
import { LoginRootComponent } from './component/login-root/login-root.component'
import { ExternalUrlResolverService } from './guards/external-url-resolver.service'
import { GeneralGuard } from './guards/general.guard'
import { LoginGuard } from './guards/login.guard'
import { EmptyRouteGuard } from './guards/empty-route.guard'
import { PublicHomeComponent } from './routes/public/public-home/public-home.component'
import { PublicTocComponent } from './routes/public/public-toc/public-toc.component'
import { PublicTocOverviewComponent } from './routes/public/public-toc-overview/public-toc-overview.component'
import { PublicBlogListComponent } from './routes/public/public-blog/public-blog-list.component'
import { PublicCneComponent } from './routes/public/public-cne/public-cne.component'
import { PublicBlogArticleComponent } from './routes/public/public-blog/public-blog-article.component'
import { TncComponent } from './routes/tnc/tnc.component'
import { RegisterComponent } from './routes/register/register.component'
import { ForgotPasswordComponent } from './routes/forgot-password/forgot-password.component'
import { TncAppResolverService } from './services/tnc-app-resolver.service'
import { TncPublicResolverService } from './services/tnc-public-resolver.service'
import { AppTocResolverService } from '@ws/app/src/lib/routes/app-toc/resolvers/app-toc-resolver.service'
import { OrgComponent } from '../../project/ws/app/src/lib/routes/org/components/org/org.component'
import { MobileLoginComponent as loginComponent } from './routes/mobile-login/mobile-login.component'
import { LoginOtpComponent } from './routes/login-otp/login-otp.component'

import { BnrcLoginOtpComponent } from './routes/bnrc-login-otp/bnrc-login-otp.component'
import { CreateAccountComponent } from './routes/create-account/create-account.component'
import { BnrcRegisterComponent } from './routes/bnrc-component/bnrc-register.component'
import { UpsmfRegisterComponent } from './routes/upsmf-component/upsmf-register.component'

import { YourLocationComponent as AboutYou } from './routes/your-location/your-location.component'
import { NewTncComponent } from './routes/new-tnc/new-tnc.component'
import { GoogleCallbackComponent } from './routes/google-callback/google-callback.component'
import { MobileProfileDashboardComponent } from './routes/profile-view/mobile-profile-dashboard/mobile-profile-dashboard.component'
import { EducationEditComponent } from './routes/profile-view/education-edit/education-edit.component'
import { WorkInfoEditComponent } from './routes/profile-view/work-info-edit/work-info-edit.component'
import { PersonalDetailEditComponent } from './routes/profile-view/personal-detail-edit/personal-detail-edit.component'
import { KeycloakCallbackComponent } from './routes/public/keycloak-callback/keycloak-callback.component'
import { SashaktCallbackComponent } from './sashakt-callback/sashakt-callback.component'
import { MaternityCallbackComponent } from './maternity-callback/maternity-callback.component'
import { TnnmcCallbackComponent } from './tnnmc-callback/tnnmc-callback.component'
import { MNCCallbackComponent } from './mnc-callback/mnc-callback.component'
import { OrgHomeComponent } from './routes/organisations/org-home/org-home.component'
import { SelfAssessmentComponent } from './routes/self-assessment/self-assessment.component'
import { SelfAssessmentGuard } from './guards/self-assessment.guard'
import { AppCallBackComponent } from './component/app-call-back/app-call-back.component'
import { ScromPlayerComponent } from './routes/public/scrom-player/scrom-player.component'
import { MyCoursesComponent } from './component/my-courses/my-courses.component'
import { PublicLoginComponent } from './routes/public-login/public-login.component'
import { TnaiCallbackComponent } from 'src/app/tnai-callback/tnai-callback.component'
import { NotificationsComponent } from './routes/notification/notification.component'
import { FormsModule, ReactiveFormsModule } from '@angular/forms'
import { CommonModule } from '@angular/common'
import { MpRegisterComponent } from './routes/mp-component/mp-register.component'
import {
  DEFAULT_MEGHALAYA_ROLE,
  MeghalayaRegisterComponent,
  meghalayaRoleMatch,
} from './routes/meghalaya-register/meghalaya-register.component'
import { HelpVideosComponent } from './routes/help-videos/help-videos.component'
import { getPortalHost } from './constants/portal'
// 💥💥💥💥💥💥💥💥💥💥💥💥💥💥💥💥💥💥💥💥💥💥💥💥💥💥💥💥💥💥💥💥💥💥💥💥💥💥💥
// Please declare routes in alphabetical order
// 😵😵😵😵😵😵😵😵😵😵😵😵😵😵😵😵😵😵😵😵😵😵😵😵😵😵😵😵😵😵😵😵😵😵😵😵😵😵😵
// Real hostname in deployed environments; on localhost it honours ?portal=…
// so Ekshamata can be previewed without editing this file. See constants/portal.ts
const domain = getPortalHost()

const routes: Routes = [
  {
    path: '',
    redirectTo: 'public/home',
    pathMatch: 'full',
    data: { title: 'Aastrika Sphere - Home' },
  },
  {
    path: 'public/home',
    component: PublicHomeComponent,
    data: {
      title: domain.includes('ekshamata')
        ? 'Ekshamata - Free CNE Courses for Healthcare Professionals'
        : 'Aastrika Sphere - Free CNE Courses | INC Certified | Healthcare Training',
      seoDescription: 'Earn CNE points and INC certification with free online healthcare courses on Aastrika Sphere. Courses on maternal health, newborn care, midwifery, and more — designed for nurses, midwives, and healthcare workers across India.',
      seoKeywords: 'CNE points, CNE credits, INC certification, free healthcare courses, nursing courses online, maternal health training, newborn care, midwifery courses, healthcare e-learning India, Aastrika Sphere',
      pageType: 'public',
      pageKey: 'id',
      isPublic: true,
    },
    resolve: {
      pageData: PageResolve,
    },
  },
  {
    path: 'app',
    loadChildren: () =>
      import('./routes/route-disussion.module').then(u => u.RouteDiscussModule),
    canActivate: [GeneralGuard, EmptyRouteGuard],
    data: {
      pageType: 'feature',
      pageKey: 'discuss',
      pageId: 'app',
      module: 'Discuss',
    },
    resolve: {
      pageData: PageResolve,
    },
  },
  {
    path: 'bnrc/register',
    data: {
      title: 'Aastrika Sphere - Bnrc Registration',
    },
    component: BnrcRegisterComponent,
  },
  {
    path: 'uttarpradesh/register',
    data: {
      title: 'Aastrika Sphere - Uttar Pradesh Registration',
    },
    component: UpsmfRegisterComponent,
  },
  {
    path: 'madhyapradesh/register',
    data: {
      title: 'Aastrika Sphere - Madhya Pradesh Registration',
    },
    component: MpRegisterComponent,
  },
  {
    // Keeps the first shared link working; each role has its own URL below.
    path: 'meghalaya/register',
    pathMatch: 'full',
    redirectTo: `meghalaya/register/${DEFAULT_MEGHALAYA_ROLE}`,
  },
  {
    path: 'meghalaya/register/:role',
    canMatch: [meghalayaRoleMatch],
    data: {
      title: 'Aastrika Sphere - Meghalaya Registration',
    },
    component: MeghalayaRegisterComponent,
  },
  {
    path: 'uttarpradesh/demo',
    data: {
      title: 'Aastrika Sphere - Uttar Pradesh Demo Videos',
      seoDescription: 'Watch step-by-step videos on how to register on eKshamata and how to use the E-Kshamata app.',
      isPublic: true,
    },
    component: HelpVideosComponent,
  },
  {
    path: 'app/about-you',
    component: AboutYou,
  },
  {
    path: 'app/create-account',
    data: {
      title: 'Aastrika Sphere - Create Account',
    },
    component: CreateAccountComponent,
  },
  {
    path: ':lang/app/create-account',
    data: {
      title: 'Aastrika Sphere - Create Account',
    },
    component: CreateAccountComponent,
  },
  {
    path: 'app/create-account/:stateCode/:orgName/:role',
    component: CreateAccountComponent,
    data: {
      title: 'Create Account',
    },
  },
  {
    // EducationListComponent only works inside the profile page, which passes its config in. Opened on its own
    // it rendered blank (or crashed on every change detection), so send the URL to the profile page.
    path: 'app/education-list',
    redirectTo: 'app/profile-view',
  },
  {
    path: 'app/education-edit',
    component: EducationEditComponent,
  },
  {
    path: 'app/email-otp',
    component: LoginOtpComponent,
  },
  {
    path: 'app/bnrc-email-otp',
    component: BnrcLoginOtpComponent,
  },
  {
    path: 'app/login',
    component: loginComponent,
  },
  {
    path: 'public/login',
    data: {
      title: 'Login - Aastrika Sphere',
      seoDescription: 'Log in to Aastrika Sphere to access your healthcare training courses, track progress, and earn certifications.',
    },
    component: PublicLoginComponent,
  },
  {
    path: 'app/mobile-otp',
    component: LoginOtpComponent,
  },
  {
    path: 'app/new-tnc',
    component: NewTncComponent,
    resolve: {
      tnc: TncPublicResolverService,
    },
  },
  {
    path: 'app/org-details',
    component: OrgComponent,
    // Resolver removed: OrgServiceService.resolve() was fetching a non-existent
    // assets/configurations/orgmeta.config.json (404) on every navigation, and
    // OrgComponent never read the resolver result — it loads its own data via
    // /assets/orgMeta.json directly in loadOrgData().
  },
  {
    path: 'app/personal-detail-edit',
    component: PersonalDetailEditComponent,
  },
  {
    path: 'app/profile',
    loadChildren: () =>
      import('./routes/route-profile-app.module').then(u => u.RouteProfileAppModule),
    canActivate: [GeneralGuard, EmptyRouteGuard],
  },
  {
    path: 'app/profile-view',
    component: MobileProfileDashboardComponent,
    canActivate: [GeneralGuard, EmptyRouteGuard],
  },
  {
    path: 'app/search',
    loadChildren: () =>
      import('./routes/route-search-app.module').then(u => u.RouteSearchAppModule),
    data: {
      pageType: 'feature',
      pageKey: 'search',
    },
    resolve: {
      searchPageData: PageResolve,
    },
    canActivate: [EmptyRouteGuard],
  },
  {
    path: 'app/tnc',
    component: TncComponent,
    resolve: {
      tnc: TncAppResolverService,
    },
  },
  {
    path: 'app/toc',
    loadChildren: () => import('./routes/route-app-toc.module').then(u => u.RouteAppTocModule),
    canActivate: [GeneralGuard, EmptyRouteGuard],
  },
  {
    path: 'app/user-profile',
    loadChildren: () =>
      import('./routes/route-user-profile-app.module').then(u => u.RouteUserProfileAppModule),
  },
  {
    path: 'app/user/self-assessment',
    component: SelfAssessmentComponent,
    canActivate: [SelfAssessmentGuard, EmptyRouteGuard],
  },
  {
    path: 'app/user/competency',
    loadChildren: () =>
      import('./routes/competency/competency.module').then(u => u.CompetencyModule),
    canActivate: [GeneralGuard, EmptyRouteGuard],
  },
  {
    path: 'app/user/my_courses',
    component: MyCoursesComponent,
    canActivate: [GeneralGuard, EmptyRouteGuard],
  },
  {
    path: 'notification',
    component: NotificationsComponent,
    canActivate: [GeneralGuard, EmptyRouteGuard],
    data: { animation: 'notification' },
  },
  {
    path: 'app/workinfo-edit',
    component: WorkInfoEditComponent,
  },
  {
    // WorkInfoListComponent only works inside the profile page, which passes its config in. Opened on its own
    // it rendered blank (or crashed on every change detection), so send the URL to the profile page.
    path: 'app/workinfo-list',
    redirectTo: 'app/profile-view',
  },
  {
    path: 'author/viewer',
    // Same viewer module as /viewer, used only by authors; preloading it again would just create a
    // second copy of the module for every learner.
    data: { preload: false },
    loadChildren: () => import('./routes/route-viewer.module').then(u => u.RouteViewerModule),
    canActivate: [GeneralGuard, EmptyRouteGuard],
  },
  {
    path: 'certs',
    loadChildren: () => import('./routes/route-cert.module').then(u => u.RouteCertificateModule),
  },
  {
    path: 'embed',
    data: {
      topBar: 'NONE',
      // Embedded-player entry point (same module as /viewer); not worth preloading for learners.
      preload: false,
    },
    loadChildren: () => import('./routes/route-viewer.module').then(u => u.RouteViewerModule),
    canActivate: [GeneralGuard, EmptyRouteGuard],
  },
  {
    path: 'error-access-forbidden',
    component: ErrorResolverComponent,
    data: {
      errorType: 'accessForbidden',
    },
  },
  {
    path: 'error-content-unavailable',
    component: ErrorResolverComponent,
    data: {
      errorType: 'contentUnavailable',
    },
  },
  {
    path: 'error-feature-disabled',
    component: ErrorResolverComponent,
    data: {
      errorType: 'featureDisabled',
    },
  },
  {
    path: 'error-feature-unavailable',
    component: ErrorResolverComponent,
    data: {
      errorType: 'featureUnavailable',
    },
  },
  {
    path: 'error-internal-server',
    component: ErrorResolverComponent,
    data: {
      errorType: 'internalServer',
    },
  },
  {
    path: 'error-service-unavailable',
    component: ErrorResolverComponent,
    data: {
      errorType: 'serviceUnavailable',
    },
  },
  {
    path: 'error-somethings-wrong',
    component: ErrorResolverComponent,
    data: {
      errorType: 'somethingsWrong',
    },
  },
  {
    path: 'externalRedirect',
    canActivate: [ExternalUrlResolverService],
    component: ErrorResolverComponent,
  },
  {
    path: 'google/callback',
    component: GoogleCallbackComponent,
  },
  { path: 'home', redirectTo: 'page/home', pathMatch: 'full' },
  {
    path: 'login',
    canActivate: [LoginGuard, EmptyRouteGuard],
    component: LoginRootComponent,
    data: {
      pageType: 'feature',
      pageKey: 'login',
    },
    resolve: {
      pageData: PageResolve,
    },
  },
  {
    path: 'openid/keycloak',
    component: KeycloakCallbackComponent,
  },
  {
    path: 'openid/sashakt',
    component: SashaktCallbackComponent,
  },
  {
    path: 'openid/maternity',
    component: MaternityCallbackComponent,
  },
  {
    path: 'openid/tnnmc',
    component: TnnmcCallbackComponent,
  },
  {
    path: 'openid/mnc',
    component: MNCCallbackComponent,
  },
  {
    path: 'openid/sphereapp',
    component: AppCallBackComponent,

  },
  {
    path: 'openid/tnai',
    component: TnaiCallbackComponent,
  },
  {
    path: 'organisations',
    loadChildren: () => import('./routes/organisations/organisations.module').then(u => u.OrganisationsModule),
    canActivate: [GeneralGuard, EmptyRouteGuard],
  },
  {
    path: 'public/organisations/home',
    component: OrgHomeComponent,
  },
  {
    path: 'page/toc',
    redirectTo: '/',
    pathMatch: 'full',
  },
  {
    path: 'page/toc/:id',
    data: {
      pageType: 'page',
      pageKey: 'toc',
    },
    resolve: {
      pageData: PageResolve,
      content: AppTocResolverService,
    },
    runGuardsAndResolvers: 'paramsChange',
    component: PageComponent,
    canActivate: [GeneralGuard, EmptyRouteGuard],
  },
  {
    path: 'page/:id',
    component: PageComponent,
    data: {
      pageType: 'page',
      pageKey: 'id',
    },
    resolve: {
      pageData: PageResolve,
    },
    canActivate: [GeneralGuard, EmptyRouteGuard],
  },
  // Keycloak's forgot-password action token redirects here (redirect URI is set server-side)
  { path: 'password-reset-success', redirectTo: 'public/home', pathMatch: 'full' },
  {
    path: 'public/about',
    loadChildren: () => import('./routes/public/public-about/public-about.module').then(u => u.PublicAboutModule),
    data: {
      title: 'About Us - Aastrika Sphere',
      seoDescription: 'Learn about Aastrika Sphere — a digital platform enabling health system strengthening and capacity building for healthcare professionals across India.',
      pageType: 'feature',
      pageKey: 'about',
      isPublic: true,
    },
    resolve: {
      pageData: PageResolve,
    },
  },
  {
    path: 'public/blog',
    component: PublicBlogListComponent,
    data: {
      title: 'Healthcare Training Blog | Aastrika Sphere',
      isPublic: true,
    },
  },
  {
    path: 'public/blog/:slug',
    component: PublicBlogArticleComponent,
    data: { isPublic: true },
  },
  {
    path: 'public/cne-courses',
    component: PublicCneComponent,
    data: {
      title: 'Online CNE Courses — Free, INC-Certified, With Certificate | Aastrika Sphere',
      isPublic: true,
    },
  },
  {
    path: 'public/tnc',
    component: TncComponent,
    data: {
      title: 'Terms of Use - Aastrika Sphere',
      seoDescription: 'Read the Terms of Use for Aastrika Sphere, the digital healthcare training platform.',
      isPublic: true,
    },
    resolve: {
      tnc: TncPublicResolverService,
    },
  },
  {
    path: 'public/register',
    component: RegisterComponent,
  },
  {
    path: 'public/forgot-password',
    component: ForgotPasswordComponent,
  },
  {
    path: 'public/toc',
    component: PublicTocComponent,
    data: {
      title: 'Aastrika Sphere - Free Certified Healthcare Courses | CNE Points',
      seoDescription: 'Explore free certified healthcare training courses on Aastrika Sphere. Earn CNE points and INC certification in maternal health, newborn care, and more.',
      seoKeywords: 'CNE points, CNE credits, INC certification, free healthcare courses, nursing courses online, maternal health, newborn care, Aastrika Sphere',
    },
    children: [
      {
        path: 'overview/:courseId/:slug',
        component: PublicTocOverviewComponent,
      },
      {
        path: 'overview/:slug',
        component: PublicTocOverviewComponent, // fallback when courseId is query param
      },
      {
        path: 'overview',
        component: PublicTocOverviewComponent, // fallback for query param only
      },
    ],
  },
  {
    path: 'public/faq/:tab',
    // component: PublicFaqComponent,
    loadChildren: () => import('./routes/public/public-faq/public-faq.module').then(u => u.PublicFaqModule),
  },
  {
    path: 'public/scrom-player',
    component: ScromPlayerComponent,
  },
  { path: 'resources', redirectTo: 'page/home', pathMatch: 'full' },
  {
    path: 'viewer',
    data: {
      topBar: 'NONE',
    },
    loadChildren: () => import('./routes/route-viewer.module').then(u => u.RouteViewerModule),
    canActivate: [GeneralGuard, EmptyRouteGuard],
  },

  {
    path: '**',
    component: ErrorResolverComponent,
    data: {
      errorType: 'notFound',
    },
  },
]
@NgModule({
  imports: [
    PageModule,
    ReactiveFormsModule,
    FormsModule,
    CommonModule,
    RouterModule.forRoot(routes, {
      onSameUrlNavigation: 'reload',
      anchorScrolling: 'enabled',
      scrollPositionRestoration: 'top',
      // Keep 'eager': the TOC resolver reads window.location.href during navigation and
      // relies on the address bar already showing the new URL.
      urlUpdateStrategy: 'eager',
      // Download the lazy feature chunks (TOC, viewer, search, profile ...) in the
      // background once the page has settled and the browser is idle, one at a time, so the
      // first visit to each is instant without delaying the current page's own requests.
      preloadingStrategy: IdlePreloadingStrategy,
    }),
  ],
  exports: [RouterModule],
  providers: [ExploreDetailResolve],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class AppRoutingModule {
  paramsJSON!: string
  userAgent!: string

  constructor() {

  }

}
