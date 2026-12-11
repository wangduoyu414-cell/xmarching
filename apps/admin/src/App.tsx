import { IndustryReportsPage } from './ecosystem/IndustryReportsPage';
import { ElectionsPage } from './ecosystem/ElectionsPage';
import { KnowledgePage } from './ecosystem/KnowledgePage';
import { MarketPage } from './ecosystem/MarketPage';
import { AssessmentsPage } from './ecosystem/AssessmentsPage';
import { AlumniPage } from './ecosystem/AlumniPage';
import { EventOperationsPage } from './ecosystem/EventOperationsPage';
import { CompanionPage } from './ecosystem/CompanionPage';
import { InquiriesPage } from './ecosystem/InquiriesPage';
import { ContentPacksPage } from './ecosystem/ContentPacksPage';
import { ResumeCertificatesPage } from './ecosystem/ResumeCertificatesPage';
import { SettlementsPage } from './ecosystem/SettlementsPage';
import { ImPage } from './ecosystem/ImPage';
import { LivePage } from './ecosystem/LivePage';
import { ChecklistsPage } from './ecosystem/ChecklistsPage';
import { OpportunitiesPage } from './ecosystem/OpportunitiesPage';
import { MatchingPage } from './ecosystem/MatchingPage';
import { OrgBillingPage } from './ecosystem/OrgBillingPage';
import { GearPage } from './ecosystem/GearPage';
import { CommunityPage } from './ecosystem/CommunityPage';
import { ModerationPage } from './ecosystem/ModerationPage';
import { LearningCommercePage } from './ecosystem/LearningCommercePage';
import { HomeHeroPage } from './pages/HomeHeroPage';
import { CampsPage } from './ecosystem/CampsPage';
import { HomeworkPage } from './ecosystem/HomeworkPage';
import { AttendancePage } from './ecosystem/AttendancePage';
import { CurriculumPage } from './ecosystem/CurriculumPage';
import { SchoolsPage } from './ecosystem/SchoolsPage';
import { SearchPage } from './ecosystem/SearchPage';
import { YearbookPage } from './ecosystem/YearbookPage';
import { ClaimsPage } from './ecosystem/ClaimsPage';
import { GraphPage } from './ecosystem/GraphPage';
import { MetricsPage } from './ecosystem/MetricsPage';
import { OperationsPage } from './ecosystem/OperationsPage';
import { ScopeRolesPage } from './ecosystem/ScopeRolesPage';
import { FoundationSettingsPage } from './ecosystem/FoundationSettingsPage';
import { PolicyCenterPage } from './ecosystem/PolicyCenterPage';
import { QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { App as AntdApp, ConfigProvider } from 'antd';
import { createBrowserRouter, Outlet } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { AdminHomePage } from './AdminHomePage';
import { AdminLayout } from './AdminLayout';
import { queryClient } from './api';
import { AuthProvider, RequireAuth, RequirePermission } from './auth';
import { I18nProvider, useI18n } from './i18n';
import { menuLeaves, type MenuNode } from './menu';
import { SeasonsPage } from './events/SeasonsPage';
import { EventsPage } from './events/EventsPage';
import { RegistrationsPage } from './events/RegistrationsPage';
import { MessagesPage } from './pages/MessagesPage';
import { AdminsPage } from './pages/AdminsPage';
import { ArticleCategoriesPage } from './pages/ArticleCategoriesPage';
import { ArticleEditPage } from './pages/ArticleEditPage';
import { ArticlesPage } from './pages/ArticlesPage';
import { AuditLogsPage } from './pages/AuditLogsPage';
import { ChangePasswordPage } from './pages/ChangePasswordPage';
import { DashboardPage } from './pages/DashboardPage';
import { LoginPage } from './pages/LoginPage';
import { MembershipLevelsPage } from './pages/MembershipLevelsPage';
import { MembershipsPage } from './pages/MembershipsPage';
import { PageEditPage } from './pages/PageEditPage';
import { PagesPage } from './pages/PagesPage';
import { RolesPage } from './pages/RolesPage';
import { SecurityPage } from './pages/SecurityPage';
import { NotFoundPage } from './pages/StatusPages';
import { DeskPage } from './management/DeskPage';
import { MarketingDesk } from './management/Marketing';

/** 单独编排的页面。目录型入口共用 DeskPage。 */
const READY_PAGES: Partial<Record<string, () => ReactNode>> = {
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
      {ready ? ready() : <DeskPage node={node} />}
    </RequirePermission>
  );
}

function Root() {
  return (
    <AuthProvider>
      <Outlet />
    </AuthProvider>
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
      <AntdApp>
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </AntdApp>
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
