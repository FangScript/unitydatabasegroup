# Architecture Map

# Module Ownership Matrix

| Capability          | Primary Route(s)                         | Owner Layer                                                                |
| ------------------- | ---------------------------------------- | -------------------------------------------------------------------------- |
| Pages & Site Chrome | `/admin/pages`, `/admin/pages/*/builder` | `admin-manager.tsx`, `homepage-visual-builder.tsx`, `visual-builder.tsx`   |
| Global Header/Nav   | `/admin/pages?tab=navigation`            | `site-structure-editors.tsx`, `site-structure.repository.ts`, `__root.tsx` |
| Global Footer       | `/admin/pages?tab=footer`                | `site-structure-editors.tsx`, `site-structure.repository.ts`, `__root.tsx` |
| Services Catalog    | `/admin/services`                        | `services-catalog-manager.tsx`, `services-catalog.repository.ts`           |
| Media Library       | `/admin/media`                           | `media-admin.ts`, `media-picker.tsx`, `media.tsx`                          |
| CRM & Sales         | `/admin/leads`                           | `crm-workspace.tsx`, `crm-admin.ts`, `crm.repository.ts`                   |
| Proposals & Quotes  | `/admin/leads` / Proposals               | `proposals-manager.tsx`, `proposals-admin.ts`, `proposals.repository.ts`   |
| Contracts           | `/admin/contracts`                       | `contracts-manager.tsx`, `contracts-admin.ts`, `contracts.repository.ts`   |
| Email & Recruitment | `/admin/email`, `/admin/careers`         | `email-manager.tsx`, `hiring.tsx`, `src/server/email/*`, `hiring.ts`       |
| Security & RBAC     | Cross-cutting                            | `src/lib/rbac.ts`, `src/db/repositories/auth.repository.ts`                |

## Current source map

Routes under src/routes call shared Unity UI. Server functions enforce sessions and permissions before repositories use Drizzle. Lead conversion feeds clients and proposals. Accepted work feeds projects, invoices and portal projections. My Tasks, Calendar and BI aggregate operational data with role checks. See ../engineering/CROSS_MODULE_WORKFLOWS.md and DEPENDENCY_MATRIX.md.

### analytics.repository.ts

recordPageView, getDashboardMetrics

### auth.repository.ts

hashPassword, verifyPassword, clearRateLimit, authenticateAdmin, verifySession, revokeSession, assertNotLastSuperAdmin, listUserSessions, revokeSessionById, createUserInvitation, acceptUserInvitation, createPasswordResetToken, consumePasswordResetToken

### builder.repository.ts

normalizeSlug, assertAllowedNewSlug, ensureSystemTemplates, validateBuilderDocument, getOrInitPageDocument, savePageDraftDocument, publishPageDocument, unpublishPageDocument, createBuilderPage, getPublishedPageDocumentBySlug, listBuilderRevisions, listAllTemplates, saveCustomTemplate, deleteCustomTemplate, listAllReusableBlocks, saveReusableBlockItem, deleteReusableBlockItem

### chatbot.repository.ts

DEFAULT_CHATBOT_SETTINGS, getChatbotSettings, saveChatbotSettings, getPublishedPromptVersion, listPromptVersions, createPromptVersion, publishPromptVersion, recordConversationTurn, saveChatbotLead, listChatbotSources, listChatbotDocuments, listChatbotJobs, listChatbotConversations, getChatbotConversationDetail, getChatbotAnalytics, listEvaluations

### client-portal.repository.ts

createClientPortalUser, createClientSession, verifyClientSession, revokeClientSession, getClientPortalSessionContext, switchClientPortalOrganization, getClientPortalSummary, getClientPortalInvoiceDetail, reviewClientPortalDeliverable, getClientPortalTicketDetail, createClientPortalTicket, addClientPortalTicketReply, listClientPortalUsers, addClientMembership, removeClientMembership, updateClientPortalUserStatus, resetClientPortalUserPassword, listPortalAdminClients

### cms.repository.ts

readAllCollections, upsertRecord, deleteRecord, findPublicCertificateByCode, scanMediaUsageReferences, saveMediaAssetWithVariants, replaceMediaAssetInDb, safeDeleteMediaAssetInDb

### contracts.repository.ts

normalizeAndValidateParties, ensureStarterContractTemplates, listContractTemplates, upsertContractTemplate, listClients, upsertClient, listAcceptedProposalsForPrefill, getProposalPrefillData, listContracts, getContractDetail, createContractDraft, updateContractDraftVersion, createContractAmendmentVersion, saveContractParties, transitionContractStatus, recordVerifiedSignatureEvent, processVerifiedEsignWebhookEvent, inspectContractEvidence

### crm.repository.ts

listCrmAssignees, getCrmOverview, listOpportunitiesPage, listPipelineOpportunities, listOpportunitiesForExport, createOpportunityFromLead, transitionOpportunityStage, updateOpportunity, archiveOpportunity, listOrganizationsPage, createOrganization, updateOrganization, listContactsPage, createContact, updateContact, listTasksPage, createCrmTask, toggleTaskComplete, listActivitiesPage, createCrmActivity, listClientsPage, createClient, updateClient, getClientDetail, convertLeadToClient, getCrmReports, getCrmSettings, saveCrmSettings

### finance.repository.ts

INVOICE_STATUSES, computeInvoiceTotals, listInvoices, createInvoice, updateDraftInvoice, createInvoiceFromProjectTime, createInvoiceFromSource, recordPayment, recordExpense, getFinanceSummary, getInvoiceDetail, updateInvoiceStatus, listPayments, listExpenses, reviewExpense, getFinanceReportData, listFinanceLookups

### homepage.repository.ts

getHomepageDraftAndPublished, saveHomepageDraft, publishHomepageConfig, getPublicHomepageSnapshot

### hr.repository.ts

createLeaveRequest, reviewLeaveRequest, recordAttendance, listLeaveRequests, listEmployeeDocuments, PERSONNEL_STATUSES, listEmployees, updateEmployeeProfile, listAttendanceRecords, createEmployeeDocument, getHrMetrics

### knowledge.repository.ts

readPublishedKnowledgeCorpus

### leads.repository.ts

submitPublicLead, listAllLeads, listLeadsPage, listLeadsForExport, createCrmLead, updateCrmLead, bulkUpdateLeads, findDuplicateLeads, mergeDuplicateLeads, getLeadEvents, addLeadNote

### notifications.repository.ts

createNotification, notifyCrmLeadCreated, notifyCrmLeadAssigned, listNotifications, markNotificationRead, markAllNotificationsRead, listAuditLogs

### projects.repository.ts

PROJECT_STATUSES, PROJECT_HEALTH_VALUES, TASK_STATUSES, MILESTONE_STATUSES, DELIVERABLE_STATUSES, listProjects, getProjectOverviewMetrics, createProject, updateProjectStatus, updateProjectDetails, removeProjectMember, createProjectFromSource, addProjectMember, createMilestone, createProjectTask, updateTaskStatus, logTimeEntry, createDeliverable, getProjectDetail, listAllProjectTasks, listAllMilestones, updateProjectTaskDetails, updateMilestoneStatus, listTimeEntries, approveTimeEntry, listAllDeliverables, updateDeliverable, listProjectLookups

### proposals.repository.ts

computeCanonicalSnapshotSha256, listProposals, getProposalDetail, createProposal, updateProposal, transitionProposalStatus, createProposalRevision, duplicateProposal, prepareContractDraftFromProposal, updateProposalPdfStorageMetadata

### revisions.repository.ts

saveContentRevision, listContentRevisions, deleteContentRevision, clearContentRevisions, publishDueScheduledContent

### seo.repository.ts

listRedirects, upsertRedirect, deleteRedirect, findActiveRedirect, listPageBlocks, savePageBlocks, generateSitemapXml

### services-catalog.repository.ts

reconcileDefaultServiceCatalog, listServiceCategories, upsertServiceCategory, listCatalogServices, upsertCatalogService

### settings.repository.ts

getSiteSettings, updateSiteSettings

### site-structure.repository.ts

navigationEditorial, footerEditorial

### support.repository.ts

TICKET_STATUSES, computeSlaDueAt, listTickets, createTicket, addTicketMessage, updateTicketStatus, getTicketDetail, assignTicket, getSupportMetrics, listSupportLookups

## Route, permission and schema discovery

- src/routes/$.tsx
- src/routes/__root.tsx
- src/routes/about.tsx
- src/routes/admin.$section.tsx
- src/routes/admin.bi.tsx
- src/routes/admin.calendar.tsx
- src/routes/admin.chatbot.$tab.tsx
- src/routes/admin.chatbot.tsx
- src/routes/admin.contracts.tsx
- src/routes/admin.email.tsx
- src/routes/admin.finance.tsx
- src/routes/admin.hr.tsx
- src/routes/admin.index.tsx
- src/routes/admin.my-tasks.tsx
- src/routes/admin.pages.$pageId.builder.tsx
- src/routes/admin.pages.new.tsx
- src/routes/admin.portal.tsx
- src/routes/admin.projects.tsx
- src/routes/admin.services.tsx
- src/routes/admin.support.tsx
- src/routes/admin.tsx
- src/routes/admin.website.footer.tsx
- src/routes/admin.website.homepage.tsx
- src/routes/admin.website.navigation.tsx
- src/routes/careers.tsx
- src/routes/case-studies.$slug.tsx
- src/routes/case-studies.index.tsx
- src/routes/case-studies.tsx
- src/routes/contact.tsx
- src/routes/how-we-work.tsx
- src/routes/index.tsx
- src/routes/insights.$slug.tsx
- src/routes/insights.index.tsx
- src/routes/insights.tsx
- src/routes/portal.tsx
- src/routes/privacy.tsx
- src/routes/services.$slug.tsx
- src/routes/services.ai-business-automation.$aiSlug.tsx
- src/routes/services.ai-business-automation.index.tsx
- src/routes/services.ai-business-automation.tsx
- src/routes/services.index.tsx
- src/routes/services.tsx
- src/routes/solutions.$slug.tsx
- src/routes/solutions.index.tsx
- src/routes/solutions.tsx
- src/routes/terms.tsx
- src/routes/training.tsx
- src/routes/verify.$code.tsx
- src/test/acceptance-50-scenarios.test.ts
- src/test/ai-services.test.ts
- src/test/app-routing.test.tsx
- src/test/business-email.test.ts
- src/test/cms-events-pg-pubsub.test.ts
- src/test/cms-events-pg.test.ts
- src/test/cms-server.test.ts
- src/test/cms-sync.test.ts
- src/test/contracts.test.ts
- src/test/crm.test.ts
- src/test/db-postgres.test.ts
- src/test/demo-rules.test.ts
- src/test/deploy-script.test.ts
- src/test/email-hiring-integration.test.ts
- src/test/enterprise-challenger.test.ts
- src/test/enterprise-operations.test.ts
- src/test/enterprise-vertical.test.ts
- src/test/hiring.test.ts
- src/test/internal-ai.test.ts
- src/test/p0-guards.test.ts
- src/test/proposals.test.ts
- src/test/rag-enterprise.test.ts
- src/test/rbac.test.ts
- src/test/security-guards.test.ts
- src/test/services-catalog.test.ts
- src/test/services-runtime.test.tsx
- src/test/setup.ts
- src/test/slice2-homepage.test.ts
- src/test/slice3-sync.test.ts
- src/test/visual-builder.test.ts

Tables declared in src/db/schema.ts

pages, service_categories, services, case_studies, blog_posts, knowledge_items, testimonials, partners, media_assets, admin_users, leads, lead_events, admin_sessions, audit_logs, site_settings, page_views, content_revisions, page_blocks, notifications, redirects, user_invitations, password_reset_tokens, chat_logs, chatbot_settings, chatbot_knowledge_sources, chatbot_documents, chatbot_chunks, chatbot_embedding_jobs, chatbot_conversations, chatbot_messages, chatbot_message_sources, chatbot_feedback, chatbot_leads, chatbot_prompt_versions, chatbot_evaluations, page_documents, page_builder_revisions, page_templates, reusable_blocks, page_publications, email_accounts, email_threads, email_messages, email_attachments, email_sync_state, email_audit_logs, training_courses, certificates, job_postings, job_applications, clients, contract_templates, contracts, contract_versions, contract_parties, contract_approvals, signing_requests, signature_events, contract_audit_logs, candidate_profiles, hiring_cases, hiring_events, hiring_mail, personnel_profiles, crm_organizations, crm_contacts, crm_opportunities, crm_opportunity_stage_history, crm_tasks, crm_activities, proposals, proposal_line_items, proposal_revisions, proposal_audit_logs, projects, project_members, project_milestones, project_tasks, project_deliverables, time_entries, invoices, invoice_items, payments, expenses, support_tickets, ticket_messages, client_users, client_memberships, client_sessions, leave_requests, attendance_records, employee_documents
