import { PlatformFinanceAdminController } from './api/admin/platform-finance.controller';
import { PlatformFinance } from './infra/platform-finance';
import { WechatNotify } from './infra/wechat-notify';
import { WechatNotifications } from './domain/notifications/wechat-notifications';
import { WechatNotifyController } from './api/wechat-notify.controller';
import {
  WechatSubscriptionController,
  AdminWechatNoticesController,
} from './api/wechat-subscriptions.controller';
import { AliyunSafety } from './infra/aliyun-safety';
import { CloudBand } from './domain/courses/cloud-band';
import { CloudBandPublicController } from './api/public/cloud-band.controller';
import { CloudBandAdminController } from './api/admin/cloud-band.controller';
import { TeachingReports } from './domain/courses/teaching-reports';
import { TeachingReportsPublicController } from './api/public/teaching-reports.controller';
import { TeachingReportsAdminController } from './api/admin/teaching-reports.controller';
import { Sponsors } from './domain/ecosystem/sponsors';
import { SponsorViewInterceptor } from './common/sponsored';
import { SponsorsAdminController } from './api/admin/sponsors.controller';
import { CommercialRetention } from './domain/ecosystem/commercial-retention';
import { CommercialAdminController } from './api/admin/commercial.controller';
import { CommercialFeed } from './domain/ecosystem/commercial-feed';
import { HomeContent } from './domain/site/home-content';
import { LearningSearch } from './domain/search/learning-search';
import { MyEvents } from './domain/ecosystem/my-events';
import { MyEventsController } from './api/public/my-events.controller';
import { IndustryReports } from './domain/ecosystem/industry-reports';
import { PlanIndustryReportsAdminController } from './api/admin/plan-industry-reports.controller';
import { PlanIndustryReportsPublicController } from './api/public/plan-industry-reports.controller';
import { Elections } from './domain/ecosystem/elections';
import { PlanElectionsAdminController } from './api/admin/plan-elections.controller';
import { PlanElectionsPublicController } from './api/public/plan-elections.controller';
import { Knowledge } from './domain/ecosystem/knowledge';
import { MarketAccess } from './domain/ecosystem/market-access';
import { Market } from './domain/ecosystem/market';
import { MarketOrders } from './domain/ecosystem/market-orders';
import { MarketRoyalties } from './domain/ecosystem/market-royalties';
import { MarketDownload } from './domain/ecosystem/market-download';
import { AssessmentsPublicController } from './api/public/assessments.controller';
import { AssessmentsAdminController } from './api/admin/assessments.controller';
import { Assessments } from './domain/courses/assessments';
import { AssessmentAccess } from './domain/courses/assessment-access';
import { AlumniAdminController } from './api/admin/alumni.controller';
import { AlumniPublicController } from './api/public/alumni.controller';
import { Alumni } from './domain/ecosystem/alumni';
import { EventOperations } from './domain/ecosystem/event-operations';
import { ScopedMetrics } from './domain/ecosystem/scoped-metrics';
import { Settlements } from './domain/ecosystem/settlements';
import { SettlementWorker } from './domain/ecosystem/settlement-worker';
import { SettlementProviders } from './infra/settlement-provider';
import { Companion } from './domain/ecosystem/companion';
import { Inquiries } from './domain/ecosystem/inquiries';
import { ContentPacks } from './domain/ecosystem/content-packs';
import { Resumes } from './domain/ecosystem/resume';
import { ResumePublicController } from './api/public/resume.controller';
import { ResumeAdminController } from './api/admin/resume.controller';
import { ContentPackProviders } from './infra/content-pack-provider';
import { CompanionSources } from './domain/ecosystem/companion-sources';
import { CompanionProviders } from './infra/companion-provider';
import { PlanCompanionPublicController } from './api/public/plan-companion.controller';
import { PlanCompanionAdminController } from './api/admin/plan-companion.controller';
import { Im } from './domain/ecosystem/im';
import { ImAccess } from './domain/ecosystem/im-access';
import { ImProviders } from './infra/im-provider';
import { ImPreview } from './infra/im-preview';
import { WecomKf } from './infra/wecom-kf';
import { CustomerServiceEvents } from './domain/content/customer-service-events';
import { WecomCallbackController } from './api/wecom-callback.controller';
import { AdminCustomerServiceEventsController } from './api/admin/customer-service-events.controller';
import { PlanImPublicController } from './api/public/plan-im.controller';
import { PlanImAdminController } from './api/admin/plan-im.controller';
import { Live } from './domain/ecosystem/live';
import { LiveRecordings } from './domain/ecosystem/live-recordings';
import { LiveProviders } from './infra/live-provider';
import { Checklists } from './domain/ecosystem/checklists';
import { Opportunities } from './domain/ecosystem/opportunities';
import { MatchingAccess } from './domain/ecosystem/matching-access';
import { Matching } from './domain/ecosystem/matching';
import { MatchingDeals } from './domain/ecosystem/matching-deals';
import { CommunityContentFeed } from './domain/ecosystem/community-feed';
import { CommunityOverview } from './domain/ecosystem/community-overview';
import { DriveSettings } from './domain/drive/settings';
import { DriveOrders } from './domain/drive/orders';
import { DriveFiles } from './domain/drive/files';
import { DriveController } from './api/public/drive.controller';
import { AdminDriveController } from './api/admin/drive.controller';
import { LearningOrders } from './domain/courses/learning-orders';
import { LearningCommerce } from './domain/courses/learning-commerce';
import { OrgBilling } from './domain/ecosystem/org-billing';
import { OrgCenter } from './domain/ecosystem/org-center';
import { Camps } from './domain/courses/camps';
import { HomeworkService } from './domain/courses/homework';
import { HomeworkRecordingAccess } from './domain/courses/homework-recording-access';
import { CheckIns } from './domain/courses/checkins';
import { Curriculum } from './domain/courses/curriculum';
import { EcosystemClaims } from './domain/ecosystem/claims';
import { AnnualReviews } from './domain/ecosystem/annual-reviews';
import { CommunityTerms } from './domain/ecosystem/community-terms';
import { Disclosures } from './domain/ecosystem/disclosures';
import { Backfill } from './domain/ecosystem/backfill';
import { GraphMaintenance } from './domain/ecosystem/graph-maintenance';
import { GraphSharing } from './domain/ecosystem/graph-sharing';
import { GraphAccess } from './domain/ecosystem/graph-access';
import { GraphCatalog } from './domain/ecosystem/graph-catalog';
import { GraphPublic } from './domain/ecosystem/graph-public';
import { GraphRelations } from './domain/ecosystem/graph-relations';
import { GraphOrganizations } from './domain/ecosystem/graph-organizations';
import { SchoolAccess } from './domain/ecosystem/school-access';
import { TeamRehearsals } from './domain/ecosystem/rehearsals';
import { EcosystemSchools } from './domain/ecosystem/schools';
import { TeamInvites } from './domain/ecosystem/team-invites';
import { Guardians } from './domain/ecosystem/guardians';
import { EcosystemPolicies } from './domain/ecosystem/policies';
import { EcosystemFeatures } from './domain/ecosystem/features';
import { EcosystemIdentity } from './domain/ecosystem/identity';
import { IdentityAdministration } from './domain/ecosystem/identity-administration';
import { PlanCourseConfigAdminController } from './api/admin/plan-course-config.controller';
import { PlanSeasonAdminController } from './api/admin/plan-season.controller';
import { PlanSeasonPublicController } from './api/public/plan-season.controller';
import { PlanSchoolsAdminController } from './api/admin/plan-schools.controller';
import { PlanSchoolsPublicController } from './api/public/plan-schools.controller';
import { PlanOrganizationsAdminController } from './api/admin/plan-organizations.controller';
import { PlanOrganizationsPublicController } from './api/public/plan-organizations.controller';
import { PlanOperationsAdminController } from './api/admin/plan-operations.controller';
import { PlanOperationsPublicController } from './api/public/plan-operations.controller';
import { PlanModerationAdminController } from './api/admin/plan-moderation.controller';
import { PlanModerationPublicController } from './api/public/plan-moderation.controller';
import { PlanMatchingAdminController } from './api/admin/plan-matching.controller';
import { PlanMatchingPublicController } from './api/public/plan-matching.controller';
import { PlanMarketAdminController } from './api/admin/plan-market.controller';
import { PlanMarketPublicController } from './api/public/plan-market.controller';
import { PlanLiveAdminController } from './api/admin/plan-live.controller';
import { PlanLivePublicController } from './api/public/plan-live.controller';
import { PlanLearningAdminController } from './api/admin/plan-learning.controller';
import { PlanLearningPublicController } from './api/public/plan-learning.controller';
import { PlanKnowledgeAdminController } from './api/admin/plan-knowledge.controller';
import { PlanKnowledgePublicController } from './api/public/plan-knowledge.controller';
import { PlanGraphAdminController } from './api/admin/plan-graph.controller';
import { PlanGraphPublicController } from './api/public/plan-graph.controller';
import { PlanGearAdminController } from './api/admin/plan-gear.controller';
import { PlanGearPublicController } from './api/public/plan-gear.controller';
import { PlanFoundationAdminController } from './api/admin/plan-foundation.controller';
import { PlanFoundationPublicController } from './api/public/plan-foundation.controller';
import { PlanCommunityAdminController } from './api/admin/plan-community.controller';
import { PlanCommunityPublicController } from './api/public/plan-community.controller';
import { PlanClaimsAdminController } from './api/admin/plan-claims.controller';
import { PlanClaimsPublicController } from './api/public/plan-claims.controller';
import { Editorial } from './domain/marketing/editorial';
import { Sources } from './domain/marketing/sources';
import { SourceReports } from './domain/marketing/report';
import { MarketingAdminController, MarketingPublicController } from './api/marketing.controller';
import { VoteModeration } from './domain/voting/vote-moderation';
import { OAuth } from './domain/auth/oauth';
import { OAuthPlatforms } from './infra/oauth-platforms';
import { AppleOAuthController } from './api/apple-oauth.controller';
import { Payments } from './domain/payments/payments';
import { PaymentChannels } from './domain/payments/channels';
import { WechatPayGateway } from './domain/payments/wechat-pay';
import { AlipayGateway } from './domain/payments/alipay';
import { MockPayments } from './domain/payments/mock-payments';
import { PaymentsController } from './api/public/payments.controller';
import { AdminPaymentsController } from './api/admin/payments.controller';
import { MockPaymentsController } from './api/mock-payments.controller';
import { OAuthController } from './api/public/oauth.controller';
import { MockOAuthController } from './api/mock-oauth.controller';
import { Results } from './domain/results/results';
import { Rankings } from './domain/results/rankings';
import { AdminResultsController } from './api/admin/results.controller';
import { ResultsController } from './api/public/results.controller';
import { Votes } from './domain/voting/votes';
import { VoteAdmin } from './domain/voting/vote-admin';
import { VotingController } from './api/public/voting.controller';
import { AdminVotingController, VoteModerationController } from './api/admin/voting.controller';
import { Interactions } from './domain/review/interactions';
import { InteractionsController } from './api/public/interactions.controller';
import { MockVideoController } from './api/mock-video.controller';
import { AdminTeamController, AdminWorkController } from './api/admin/review.controller';
import { ReviewController } from './api/public/review.controller';
import { VodCallbackController } from './api/vod.controller';
import { TrtcCallbackController } from './api/trtc.controller';
import { TencentImCallbackController } from './api/tencent-im.controller';
import { PublicReview } from './domain/review/public-review';
import { Videos } from './domain/review/videos';
import { TransactionRetention } from './jobs/transaction-retention';
import { MessagesController } from './api/public/messages.controller';
import {
  AdminMessagesController,
  AdminNewsletterController,
} from './api/admin/messages.controller';
import { Messages } from './domain/messages/messages';
import { Newsletter } from './domain/messages/newsletter';
import { RevenueController } from './api/admin/revenue.controller';
import { Revenue } from './domain/orders/revenue';
import { OrdersController } from './api/public/orders.controller';
import { AdminOrdersController } from './api/admin/orders.controller';
import { Orders } from './domain/orders/orders';
import { OrderQuotes } from './domain/orders/quotes';
import { OrderTransitions } from './domain/orders/transitions';
import { OrderReports } from './domain/orders/reports';
import { OfflinePayments } from './domain/payments/offline';
import { RegistrationsController } from './api/public/registrations.controller';
import { AdminRegistrationsController } from './api/admin/registrations.controller';
import { Registrations } from './domain/registrations/registrations';
import { RegistrationQuotes } from './domain/registrations/quotes';
import { RegistrationDocuments } from './domain/registrations/registration-documents';
import { RegistrationChecklistTasks } from './domain/registrations/checklist-tasks';
import { RegistrationTransitions } from './domain/registrations/transitions';
import { RegistrationReports } from './domain/registrations/reports';
import { Maintenance } from './jobs/maintenance';
import { AccountResourcesController } from './api/public/account-resources.controller';
import { Addresses } from './domain/orders/addresses';
import { Inbox } from './domain/notifications/inbox';
import { Dashboard } from './domain/site/dashboard';
import { DashboardController } from './api/admin/dashboard.controller';
import { SiteAggregates } from './domain/site/aggregates';
import { SiteAggregatesController } from './api/public/aggregates.controller';
import { AdminNotificationTemplatesController } from './api/admin/notification-templates.controller';
import { NotificationTemplates } from './domain/notifications/templates';
import { AdminUsersController, UserStatsController } from './api/admin/users.controller';
import { AdminUsers } from './domain/auth/admin-users';
import {
  AdminLocalesController,
  AdminCurrenciesController,
  AdminCountriesController,
} from './api/admin/dictionaries.controller';
import { Dictionaries } from './domain/site/dictionaries';
import { AdminSettingsController } from './api/admin/settings.controller';
import { AdminWebsiteController } from './api/admin/website.controller';
import { WebsiteController } from './api/public/website.controller';
import { WebsiteContent } from './domain/site/website';
import { SettingsManagement } from './domain/site/settings-management';
import { ExchangeRates } from './domain/site/fx';
import { ExchangeRatesController, AdminExchangeRatesController } from './api/fx.controller';
import { Search } from './domain/search/search';
import { SearchController, AdminSearchController } from './api/search.controller';
import {
  AdminProductCategoriesController,
  AdminProductsController,
  AdminProductSkusController,
} from './api/admin/products.controller';
import { ProductsController } from './api/public/products.controller';
import { Products } from './domain/products/products';
import { ProductSkus } from './domain/products/skus';
import { PublicProducts } from './domain/products/products-public';
import {
  AdminSeasonsController,
  AdminEventsController,
  AdminEventChildrenController,
  AdminSeasonDocumentsController,
} from './api/admin/events.controller';
import { EventsController } from './api/public/events.controller';
import { Seasons } from './domain/events/seasons';
import { Events } from './domain/events/events';
import { EventChildren } from './domain/events/event-children';
import { EventScheduleChanges } from './domain/events/schedule-changes';
import { SeasonDocuments } from './domain/events/season-documents';
import { EventFollows } from './domain/events/event-follows';
import { Courses } from './domain/courses/courses';
import { Enrollments } from './domain/enrollments/enrollments';
import { EnrollmentsController } from './api/public/enrollments.controller';
import { AdminEnrollmentsController } from './api/admin/enrollments.controller';
import { CoursesController } from './api/public/courses.controller';
import { AdminCoursesController, AdminLessonsController } from './api/admin/courses.controller';
import { EventFollowsController } from './api/public/event-follows.controller';
import { PublicEvents } from './domain/events/events-public';
import {
  AdminBannerController,
  AdminPartnerController,
  AdminAboutStatController,
  AdminBaseController,
  AdminLeaderController,
  AdminExpertController,
  AdminCustomerServiceController,
} from './api/admin/catalog.controller';
import { AdminExpertSpecialtiesController } from './api/admin/specialties.controller';
import { CatalogController } from './api/public/catalog.controller';
import { ContentCatalog } from './domain/content/catalog';
import { PublicCatalog } from './domain/content/catalog-public';
import { ExpertSpecialties } from './domain/content/specialties';
import { Translations } from './domain/content/translations';
import { TranslationStore } from './domain/content/translation-store';
import { Glossary } from './domain/content/glossary';
import { AdminTranslationsController } from './api/admin/translations.controller';
import { AdminGlossaryController } from './api/admin/glossary.controller';
import { ContentPresentation } from './domain/content/presentation';
import { Prices } from './domain/site/prices';
import { CustomerServices } from './domain/content/customer-services';
import { CampExamples } from './domain/content/camp-examples';
import { AssistanceController } from './api/admin/assistance.controller';
import { Assistance } from './domain/assistance/service';
import { DraftCreation } from './domain/assistance/creation';
import { SummaryDrafts } from './domain/assistance/copy';
import { NewsGrants } from './domain/content/news-grants';
import { NewsGrantsController } from './api/admin/news-grants.controller';
import { NewsRevisions } from './domain/content/news-revisions';
import { Articles } from './domain/content/articles';
import { ArticleCategories } from './domain/content/categories';
import { Pages } from './domain/content/pages';
import { Previews } from './domain/content/preview';
import {
  AdminArticlesController,
  AdminArticleCategoriesController,
} from './api/admin/articles.controller';
import { AdminPagesController } from './api/admin/pages.controller';
import { ContentController } from './api/public/content.controller';
import { PreviewsController } from './api/public/preview.controller';
import { AdminPreviewsController } from './api/admin/preview.controller';
import { Module } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { Env } from './config/env';
import { Db } from './infra/prisma';
import { RedisStore } from './infra/redis';
import { Providers } from './infra/providers';
import { RateLimit, Idempotency, TaggedCache } from './common/redis-tools';
import { Audit, AuditInterceptor } from './common/audit';
import { SecurityGuard } from './common/security';
import { Sessions } from './domain/auth/sessions';
import { AdminAuth } from './domain/auth/admin-auth';
import { AdminManagement } from './domain/auth/admin-management';
import { AdminAuthController } from './api/admin/auth.controller';
import {
  AdminController,
  RolesController,
  AuditController,
} from './api/admin/management.controller';
import { SiteController, SiteService } from './api/public/site.controller';
import { UserSessionController } from './api/public/auth.controller';
import { Settings } from './domain/site/settings';
import { Notifications } from './domain/notifications/notifications';
import { Verification } from './domain/auth/verification';
import { Consents } from './domain/auth/consents';
import { UserAuth } from './domain/auth/user-auth';
import { AccountDeletion } from './domain/auth/account-deletion';
import { MeController } from './api/public/me.controller';
import { Files } from './domain/files/files';
import { UserFilesController } from './api/public/files.controller';
import { AdminFilesController } from './api/admin/files.controller';
import { Jobs } from './jobs/jobs';
import { RichText } from './domain/content/rich-text';
import { MembershipLevels } from './domain/memberships/levels';
import { AdminMembershipLevelsController } from './api/admin/membership-levels.controller';
import { Memberships } from './domain/memberships/memberships';
import { MembershipsController } from './api/public/memberships.controller';
import { AdminMembershipsController } from './api/admin/memberships.controller';
import { EcosystemOperations } from './domain/ecosystem/operations';
import { OpsDigests, OpsDigestAdapter } from './domain/ecosystem/ops-digests';

import { EcosystemActivity } from './domain/ecosystem/activity';
import { EcosystemMetrics } from './domain/ecosystem/metrics';
import { Community } from './domain/ecosystem/community';
import { Clinics } from './domain/ecosystem/clinics';
import { Gear } from './domain/ecosystem/gear';
import { CommunityAccess } from './domain/ecosystem/community-access';
import { CommunityInteractions } from './domain/ecosystem/community-interactions';
import { CommunityProgress } from './domain/ecosystem/community-progress';
import { CommunityModeration } from './domain/ecosystem/moderation';
import { CommunityProviders } from './infra/community-providers';

@Module({
  controllers: [
    SponsorsAdminController,
    CommercialAdminController,
    MyEventsController,
    AssessmentsPublicController,
    AssessmentsAdminController,
    AlumniAdminController,
    AlumniPublicController,
    PlanCompanionPublicController,
    PlanCompanionAdminController,
    PlanCourseConfigAdminController,
    PlanClaimsPublicController,
    PlanClaimsAdminController,
    PlanCommunityPublicController,
    PlanCommunityAdminController,
    PlanFoundationPublicController,
    PlanFoundationAdminController,
    PlanGearPublicController,
    PlanGearAdminController,
    PlanGraphPublicController,
    PlanGraphAdminController,
    CloudBandPublicController,
    CloudBandAdminController,
    TeachingReportsPublicController,
    TeachingReportsAdminController,
    PlanIndustryReportsPublicController,
    PlanIndustryReportsAdminController,
    PlanElectionsPublicController,
    PlanElectionsAdminController,
    PlanKnowledgePublicController,
    PlanKnowledgeAdminController,
    PlanLearningPublicController,
    PlanLearningAdminController,
    PlanLivePublicController,
    PlanImPublicController,
    PlanImAdminController,
    PlanLiveAdminController,
    PlanMarketPublicController,
    PlanMarketAdminController,
    PlanMatchingPublicController,
    PlanMatchingAdminController,
    PlanModerationPublicController,
    PlanModerationAdminController,
    PlanOperationsPublicController,
    PlanOperationsAdminController,
    PlanOrganizationsPublicController,
    PlanOrganizationsAdminController,
    PlanSchoolsPublicController,
    PlanSchoolsAdminController,
    PlanSeasonPublicController,
    ResumePublicController,
    ResumeAdminController,
    PlanSeasonAdminController,

    MarketingAdminController,
    MarketingPublicController,
    VoteModerationController,
    AdminResultsController,
    ResultsController,
    VotingController,
    AdminVotingController,
    InteractionsController,
    MockVideoController,
    AdminTeamController,
    AdminWorkController,
    ReviewController,
    VodCallbackController,
    TrtcCallbackController,
    TencentImCallbackController,
    AccountResourcesController,
    DashboardController,
    SiteAggregatesController,
    AdminNotificationTemplatesController,
    AdminUsersController,
    UserStatsController,
    AdminLocalesController,
    AdminCurrenciesController,
    AdminCountriesController,
    AdminSettingsController,
    AdminWebsiteController,
    WebsiteController,
    ExchangeRatesController,
    AdminExchangeRatesController,
    SearchController,
    AdminSearchController,
    AdminProductCategoriesController,
    AdminProductsController,
    AdminProductSkusController,
    ProductsController,
    AdminSeasonsController,
    AdminEventsController,
    AdminEventChildrenController,
    AdminSeasonDocumentsController,
    EventFollowsController,
    CoursesController,
    EnrollmentsController,
    AdminEnrollmentsController,
    AdminCoursesController,
    AdminLessonsController,
    EventsController,
    AdminBannerController,
    AdminPartnerController,
    AdminAboutStatController,
    AdminBaseController,
    AdminLeaderController,
    AdminExpertController,
    AdminCustomerServiceController,
    AdminExpertSpecialtiesController,
    CatalogController,
    AdminTranslationsController,
    AdminGlossaryController,
    AdminArticlesController,
    NewsGrantsController,
    AdminArticleCategoriesController,
    AdminPagesController,
    ContentController,
    PreviewsController,
    AdminPreviewsController,
    SiteController,
    AdminAuthController,
    AdminController,
    RolesController,
    AuditController,
    UserSessionController,
    OAuthController,
    AppleOAuthController,
    PaymentsController,
    AdminPaymentsController,
    MockPaymentsController,
    MockOAuthController,
    MeController,
    MembershipsController,
    AdminMembershipLevelsController,
    AdminMembershipsController,
    PlatformFinanceAdminController,
    WechatNotifyController,
    WechatSubscriptionController,
    AdminWechatNoticesController,
    WecomCallbackController,
    AdminCustomerServiceEventsController,
    UserFilesController,
    AdminFilesController,
    RegistrationsController,
    AdminRegistrationsController,
    OrdersController,
    AdminOrdersController,
    RevenueController,
    MessagesController,
    AdminMessagesController,
    AdminNewsletterController,
    DriveController,
    AdminDriveController,
    AssistanceController,
  ],
  providers: [
    Sponsors,
    SponsorViewInterceptor,
    CommercialRetention,
    CommercialFeed,
    HomeContent,
    LearningSearch,
    MyEvents,
    CloudBand,
    TeachingReports,
    IndustryReports,
    Elections,
    Knowledge,
    CommunityProviders,
    AliyunSafety,
    Community,
    Clinics,
    Gear,
    CommunityAccess,
    CommunityInteractions,
    CommunityModeration,
    CommunityProgress,
    CommunityOverview,
    CommunityContentFeed,
    EcosystemActivity,
    SchoolAccess,
    EcosystemSchools,
    TeamRehearsals,
    TeamInvites,
    GraphAccess,
    Disclosures,
    CommunityTerms,
    EcosystemClaims,
    AnnualReviews,
    Backfill,
    GraphMaintenance,
    GraphSharing,
    GraphCatalog,
    GraphPublic,
    GraphRelations,
    GraphOrganizations,

    Guardians,
    EcosystemMetrics,
    ScopedMetrics,
    EcosystemOperations,
    OpsDigestAdapter,
    OpsDigests,
    EcosystemFeatures,
    EcosystemIdentity,
    EcosystemPolicies,
    IdentityAdministration,
    Editorial,
    Sources,
    SourceReports,
    VoteModeration,
    Results,
    Rankings,
    Votes,
    VoteAdmin,
    Interactions,
    PublicReview,
    Videos,
    Addresses,
    Inbox,
    Maintenance,
    TransactionRetention,
    Dashboard,
    SiteAggregates,
    NotificationTemplates,
    AdminUsers,
    Dictionaries,
    SettingsManagement,
    WebsiteContent,
    ExchangeRates,
    Search,
    Products,
    ProductSkus,
    PublicProducts,
    Seasons,
    Events,
    EventChildren,
    EventScheduleChanges,
    SeasonDocuments,
    EventFollows,
    Courses,
    Curriculum,
    CheckIns,
    HomeworkRecordingAccess,
    HomeworkService,
    Camps,
    DriveFiles,
    DriveOrders,
    DriveSettings,
    LearningOrders,
    LearningCommerce,
    OrgBilling,
    MatchingAccess,
    Matching,
    MatchingDeals,
    Opportunities,
    Checklists,
    Live,
    LiveRecordings,
    LiveProviders,
    Companion,
    Inquiries,
    ContentPacks,
    EventOperations,
    Settlements,
    SettlementWorker,
    SettlementProviders,
    Resumes,
    Assessments,
    AssessmentAccess,
    MarketAccess,
    Market,
    MarketOrders,
    MarketRoyalties,
    MarketDownload,
    Alumni,
    ContentPackProviders,
    CompanionSources,
    CompanionProviders,
    Im,
    ImAccess,
    ImProviders,
    ImPreview,
    PlatformFinance,
    WechatNotify,
    WechatNotifications,
    WecomKf,
    CustomerServiceEvents,
    OrgCenter,
    Enrollments,
    PublicEvents,
    ContentCatalog,
    PublicCatalog,
    ExpertSpecialties,
    Translations,
    TranslationStore,
    Glossary,
    ContentPresentation,
    Prices,
    CustomerServices,
    Articles,
    NewsRevisions,
    Assistance,
    SummaryDrafts,
    DraftCreation,
    NewsGrants,
    CampExamples,
    ArticleCategories,
    Pages,
    Previews,
    Env,
    Db,
    RedisStore,
    Providers,
    RateLimit,
    Idempotency,
    TaggedCache,
    Audit,
    Sessions,
    AdminAuth,
    AdminManagement,
    SiteService,
    Jobs,
    Settings,
    Notifications,
    Verification,
    Consents,
    UserAuth,
    OAuth,
    OAuthPlatforms,
    Payments,
    MockPayments,
    PaymentChannels,
    WechatPayGateway,
    AlipayGateway,
    AccountDeletion,
    Files,
    Memberships,
    MembershipLevels,
    RichText,
    Registrations,
    RegistrationQuotes,
    RegistrationTransitions,
    RegistrationChecklistTasks,
    RegistrationDocuments,
    RegistrationReports,
    OfflinePayments,
    Orders,
    OrderQuotes,
    OrderTransitions,
    OrderReports,
    Revenue,
    Messages,
    Newsletter,
    { provide: APP_GUARD, useClass: SecurityGuard },
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
  ],
})
export class AppModule {}
