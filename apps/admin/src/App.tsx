import { QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { App as AntdApp, ConfigProvider } from 'antd';
import { createBrowserRouter, Outlet } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { createAdminQueryClient, queryClient } from './api';
import { AuthProvider, RequireAuth, RequirePermission, useAuth, useSessionErrors } from './auth';
import { navigationOwner } from './navigation-memory';
import { I18nProvider, useI18n } from './i18n';
import { menuLeaves, type MenuNode } from './menu';
import { lazyPage, RouteScroll } from './LazyPage';

const DailyContentPage = lazyPage(() =>
  import('./pages/DailyContentPage').then((m) => m.DailyContentPage),
);
const IndustryReportsPage = lazyPage(() =>
  import('./ecosystem/IndustryReportsPage').then((m) => m.IndustryReportsPage),
);
const ElectionsPage = lazyPage(() =>
  import('./ecosystem/ElectionsPage').then((m) => m.ElectionsPage),
);
const KnowledgePage = lazyPage(() =>
  import('./ecosystem/KnowledgePage').then((m) => m.KnowledgePage),
);
const MarketPage = lazyPage(() => import('./ecosystem/MarketPage').then((m) => m.MarketPage));
const AssessmentsPage = lazyPage(() =>
  import('./ecosystem/AssessmentsPage').then((m) => m.AssessmentsPage),
);
const AlumniPage = lazyPage(() => import('./ecosystem/AlumniPage').then((m) => m.AlumniPage));
const EventOperationsPage = lazyPage(() =>
  import('./ecosystem/EventOperationsPage').then((m) => m.EventOperationsPage),
);
const CompanionPage = lazyPage(() =>
  import('./ecosystem/CompanionPage').then((m) => m.CompanionPage),
);
const InquiriesPage = lazyPage(() =>
  import('./ecosystem/InquiriesPage').then((m) => m.InquiriesPage),
);
const ContentPacksPage = lazyPage(() =>
  import('./ecosystem/ContentPacksPage').then((m) => m.ContentPacksPage),
);
const ResumeCertificatesPage = lazyPage(() =>
  import('./ecosystem/ResumeCertificatesPage').then((m) => m.ResumeCertificatesPage),
);
const SettlementsPage = lazyPage(() =>
  import('./ecosystem/SettlementsPage').then((m) => m.SettlementsPage),
);
const ImPage = lazyPage(() => import('./ecosystem/ImPage').then((m) => m.ImPage));
const LivePage = lazyPage(() => import('./ecosystem/LivePage').then((m) => m.LivePage));
const ChecklistsPage = lazyPage(() =>
  import('./ecosystem/ChecklistsPage').then((m) => m.ChecklistsPage),
);
const OpportunitiesPage = lazyPage(() =>
  import('./ecosystem/OpportunitiesPage').then((m) => m.OpportunitiesPage),
);
const MatchingPage = lazyPage(() => import('./ecosystem/MatchingPage').then((m) => m.MatchingPage));
const OrgBillingPage = lazyPage(() =>
  import('./ecosystem/OrgBillingPage').then((m) => m.OrgBillingPage),
);
const GearPage = lazyPage(() => import('./ecosystem/GearPage').then((m) => m.GearPage));
const CommunityPage = lazyPage(() =>
  import('./ecosystem/CommunityPage').then((m) => m.CommunityPage),
);
const ModerationPage = lazyPage(() =>
  import('./ecosystem/ModerationPage').then((m) => m.ModerationPage),
);
const LearningCommercePage = lazyPage(() =>
  import('./ecosystem/LearningCommercePage').then((m) => m.LearningCommercePage),
);
const HomeHeroPage = lazyPage(() => import('./pages/HomeHeroPage').then((m) => m.HomeHeroPage));
const CampsPage = lazyPage(() => import('./ecosystem/CampsPage').then((m) => m.CampsPage));
const HomeworkPage = lazyPage(() => import('./ecosystem/HomeworkPage').then((m) => m.HomeworkPage));
const AttendancePage = lazyPage(() =>
  import('./ecosystem/AttendancePage').then((m) => m.AttendancePage),
);
const CurriculumPage = lazyPage(() =>
  import('./ecosystem/CurriculumPage').then((m) => m.CurriculumPage),
);
const SchoolsPage = lazyPage(() => import('./ecosystem/SchoolsPage').then((m) => m.SchoolsPage));
const SearchPage = lazyPage(() => import('./ecosystem/SearchPage').then((m) => m.SearchPage));
const YearbookPage = lazyPage(() => import('./ecosystem/YearbookPage').then((m) => m.YearbookPage));
const ClaimsPage = lazyPage(() => import('./ecosystem/ClaimsPage').then((m) => m.ClaimsPage));
const GraphPage = lazyPage(() => import('./ecosystem/GraphPage').then((m) => m.GraphPage));
const MetricsPage = lazyPage(() => import('./ecosystem/MetricsPage').then((m) => m.MetricsPage));
const OperationsPage = lazyPage(() =>
  import('./ecosystem/OperationsPage').then((m) => m.OperationsPage),
);
const ScopeRolesPage = lazyPage(() =>
  import('./ecosystem/ScopeRolesPage').then((m) => m.ScopeRolesPage),
);
const FoundationSettingsPage = lazyPage(() =>
  import('./ecosystem/FoundationSettingsPage').then((m) => m.FoundationSettingsPage),
);
const PolicyCenterPage = lazyPage(() =>
  import('./ecosystem/PolicyCenterPage').then((m) => m.PolicyCenterPage),
);
const AdminHomePage = lazyPage(() => import('./AdminHomePage').then((m) => m.AdminHomePage));
const AdminLayout = lazyPage(() => import('./AdminLayout').then((m) => m.AdminLayout));
const SeasonsPage = lazyPage(() => import('./events/SeasonsPage').then((m) => m.SeasonsPage));
const EventsPage = lazyPage(() => import('./events/EventsPage').then((m) => m.EventsPage));
const RegistrationsPage = lazyPage(() =>
  import('./events/RegistrationsPage').then((m) => m.RegistrationsPage),
);
const MessagesPage = lazyPage(() => import('./pages/MessagesPage').then((m) => m.MessagesPage));
const AdminsPage = lazyPage(() => import('./pages/AdminsPage').then((m) => m.AdminsPage));
const ArticleCategoriesPage = lazyPage(() =>
  import('./pages/ArticleCategoriesPage').then((m) => m.ArticleCategoriesPage),
);
const ArticleEditPage = lazyPage(() =>
  import('./pages/ArticleEditPage').then((m) => m.ArticleEditPage),
);
const ArticlesPage = lazyPage(() => import('./pages/ArticlesPage').then((m) => m.ArticlesPage));
const AuditLogsPage = lazyPage(() => import('./pages/AuditLogsPage').then((m) => m.AuditLogsPage));
const ChangePasswordPage = lazyPage(() =>
  import('./pages/ChangePasswordPage').then((m) => m.ChangePasswordPage),
);
const DashboardPage = lazyPage(() => import('./pages/DashboardPage').then((m) => m.DashboardPage));
const LoginPage = lazyPage(() => import('./pages/LoginPage').then((m) => m.LoginPage));
const MembershipLevelsPage = lazyPage(() =>
  import('./pages/MembershipLevelsPage').then((m) => m.MembershipLevelsPage),
);
const MembershipsPage = lazyPage(() =>
  import('./pages/MembershipsPage').then((m) => m.MembershipsPage),
);
const PageEditPage = lazyPage(() => import('./pages/PageEditPage').then((m) => m.PageEditPage));
const PagesPage = lazyPage(() => import('./pages/PagesPage').then((m) => m.PagesPage));
const RolesPage = lazyPage(() => import('./pages/RolesPage').then((m) => m.RolesPage));
const SecurityPage = lazyPage(() => import('./pages/SecurityPage').then((m) => m.SecurityPage));
const NotFoundPage = lazyPage(() => import('./pages/StatusPages').then((m) => m.NotFoundPage));
const DeskPage = lazyPage(() => import('./management/DeskPage').then((m) => m.DeskPage));
const ResultsDesk = lazyPage(() =>
  import('./management/results/ResultsDesk').then((m) => m.ResultsDesk),
);
const MarketingDesk = lazyPage(() => import('./management/Marketing').then((m) => m.MarketingDesk));

/** 单独编排的页面。目录型入口共用 DeskPage。 */
const READY_PAGES: Partial<Record<string, (node: MenuNode) => ReactNode>> = {
  '/content/daily': () => <DailyContentPage />,
  '/review/results': (node) => <ResultsDesk name={node.name} />,
  '/ecosystem/industry-reports': () => <IndustryReportsPage />,
  '/ecosystem/elections': () => <ElectionsPage />,
  '/ecosystem/knowledge': () => <KnowledgePage />,
  '/ecosystem/market': () => <MarketPage />,
  '/ecosystem/companion': () => <CompanionPage />,
  '/ecosystem/alumni': () => <AlumniPage />,
  '/ecosystem/event-operations': () => <EventOperationsPage />,
  '/ecosystem/inquiries': () => <InquiriesPage />,
  '/ecosystem/content-packs': () => <ContentPacksPage />,
  '/ecosystem/resume-certificates': () => <ResumeCertificatesPage />,
  '/ecosystem/settlements': () => <SettlementsPage />,
  '/ecosystem/im': () => <ImPage />,
  '/ecosystem/live': () => <LivePage />,
  '/ecosystem/checklists': () => <ChecklistsPage />,
  '/ecosystem/opportunities': () => <OpportunitiesPage />,
  '/ecosystem/matching': () => <MatchingPage />,
  '/ecosystem/org-membership': () => <OrgBillingPage />,
  '/ecosystem/gear': () => <GearPage />,
  '/ecosystem/community': () => <CommunityPage />,
  '/ecosystem/moderation': () => <ModerationPage />,
  '/settings/home-hero': () => <HomeHeroPage />,
  '/dashboard': () => <DashboardPage />,
  '/ecosystem/identity': () => <ScopeRolesPage />,
  '/ecosystem/settings': () => <FoundationSettingsPage />,
  '/ecosystem/policies': () => <PolicyCenterPage />,
  '/ecosystem/operations': () => <OperationsPage />,
  '/ecosystem/schools': () => <SchoolsPage />,
  '/ecosystem/graph': () => <GraphPage />,
  '/ecosystem/terms': () => <SearchPage />,
  '/ecosystem/claims': () => <ClaimsPage />,
  '/learning/workshop': () => <CurriculumPage />,
  '/learning/assessments': () => <AssessmentsPage />,
  '/learning/homework': () => <HomeworkPage />,
  '/learning/access': () => <LearningCommercePage />,
  '/learning/camps': () => <CampsPage />,
  '/learning/attendance': () => <AttendancePage />,
  '/ecosystem/yearbook': () => <YearbookPage />,
  '/ecosystem/organizations': () => <GraphPage organizations />,
  '/ecosystem/metrics': () => <MetricsPage />,
  '/events/seasons': () => <SeasonsPage />,
  '/events/list': () => <EventsPage />,
  '/events/registrations': () => <RegistrationsPage />,
  '/messages': () => <MessagesPage />,
  '/system/admins': () => <AdminsPage />,
  '/system/roles': () => <RolesPage />,
  '/system/audit-logs': () => <AuditLogsPage />,
  '/articles/list': () => <ArticlesPage />,
  '/articles/categories': () => <ArticleCategoriesPage />,
  '/articles/marketing': () => <MarketingDesk />,
  '/pages': () => <PagesPage />,
  '/members/memberships': () => <MembershipsPage />,
  '/members/levels': () => <MembershipLevelsPage />,
};

function pageFor(node: MenuNode) {
  if (node.path === '/') return <AdminHomePage />;
  const ready = READY_PAGES[node.path];
  return (
    <RequirePermission permission={node.permission}>
      {ready ? ready(node) : <DeskPage key={node.path} node={node} />}
    </RequirePermission>
  );
}

function Root() {
  return (
    <AuthProvider>
      <SessionRoutes />
    </AuthProvider>
  );
}

function SessionRoutes() {
  const { me } = useAuth();
  return <Workspace key={navigationOwner(me)} />;
}

// Modal content needs the router, auth and this account's query cache.
// Switching accounts also discards pending confirmations and editor state.
function Workspace() {
  const [cache] = useState(createAdminQueryClient);
  useSessionErrors(cache);
  return (
    <QueryClientProvider client={cache}>
      <AntdApp>
        <RouteScroll />
        <Outlet />
      </AntdApp>
    </QueryClientProvider>
  );
}

const router = createBrowserRouter([
  {
    element: <Root />,
    children: [
      { path: '/login', element: <LoginPage /> },
      {
        element: <RequireAuth allowPasswordChange />,
        children: [{ path: '/change-password', element: <ChangePasswordPage /> }],
      },
      {
        element: <RequireAuth />,
        children: [
          {
            element: <AdminLayout />,
            children: [
              {
                path: '/messages/:id',
                element: (
                  <RequirePermission permission="message:read">
                    <MessagesPage />
                  </RequirePermission>
                ),
              },
              ...menuLeaves().map((node) =>
                node.path === '/'
                  ? { index: true, element: pageFor(node) }
                  : { path: node.path, element: pageFor(node) },
              ),
              {
                path: '/articles/list/new',
                element: (
                  <RequirePermission permission="article:write">
                    <ArticleEditPage />
                  </RequirePermission>
                ),
              },
              {
                path: '/articles/list/:id',
                element: (
                  <RequirePermission permission="article:read">
                    <ArticleEditPage />
                  </RequirePermission>
                ),
              },
              {
                path: '/pages/:key',
                element: (
                  <RequirePermission permission="page:read">
                    <PageEditPage />
                  </RequirePermission>
                ),
              },
              { path: '/account/security', element: <SecurityPage /> },
              { path: '*', element: <NotFoundPage /> },
            ],
          },
        ],
      },
    ],
  },
]);

/** 品牌色与前台日场色板一致：藏青主色 --color-navy、强调红 --color-accent（apps/web globals.css） */
const theme = {
  token: {
    colorPrimary: '#1a3a5c',
    colorLink: '#1a3a5c',
    colorError: '#d6402e',
    borderRadius: 6,
    fontFamily:
      '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif',
  },
};

function ThemedApp() {
  const { antdLocale } = useI18n();
  return (
    <ConfigProvider locale={antdLocale} theme={theme}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ConfigProvider>
  );
}

export function App() {
  return (
    <I18nProvider>
      <ThemedApp />
    </I18nProvider>
  );
}
