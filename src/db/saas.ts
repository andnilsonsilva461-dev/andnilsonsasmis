import { and, asc, count, desc, eq, inArray } from 'drizzle-orm';
import { db } from './index.ts';
import {
  accessRequests,
  agentNotices,
  aiAgentErrorLogs,
  aiAgents,
  aiLeadSessions,
  automationLogs,
  automations,
  campaignQueueItems,
  campaigns,
  leadAiConfigs,
  leadDecisionLogs,
  leads,
  messageLogs,
  messageTemplates,
  users,
  whatsappInstances,
} from './schema.ts';
import { getPlanConfig, type SaaSPlanId } from '../lib/plans.ts';
import { SEED_MESSAGE_TEMPLATES } from '../lib/seedTemplates.ts';
import { extractTemplateVariables } from '../lib/spintax.ts';

export const ADMIN_EMAIL = (
  process.env.ADMIN_EMAIL || 'andnilsoncorporativopg@gmail.com'
)
  .trim()
  .toLowerCase();

export class QuotaExceededError extends Error {
  public readonly statusCode = 403;
  constructor(message: string) {
    super(message);
    this.name = 'QuotaExceededError';
  }
}

export class ForbiddenError extends Error {
  public readonly statusCode = 403;
  constructor(message: string) {
    super(message);
    this.name = 'ForbiddenError';
  }
}

export class BadRequestError extends Error {
  public readonly statusCode = 400;
  constructor(message: string) {
    super(message);
    this.name = 'BadRequestError';
  }
}

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase().slice(0, 200);
}

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string
) {
  try {
    const safeEmail = normalizeEmail(email || 'user@outvance.app');
    const isAdmin = safeEmail === ADMIN_EMAIL;
    const safeName = (displayName || safeEmail.split('@')[0] || 'Operador').slice(0, 120);

    const existingReqRows = await db
      .select()
      .from(accessRequests)
      .where(eq(accessRequests.email, safeEmail))
      .orderBy(desc(accessRequests.updatedAt));
    const latestReq = existingReqRows[0] || null;

    if (latestReq && !latestReq.uid) {
      await db
        .update(accessRequests)
        .set({ uid, updatedAt: new Date() })
        .where(eq(accessRequests.id, latestReq.id));
    }

    const planId: SaaSPlanId = latestReq?.requestedPlan === 'escala' ? 'escala' : 'pro';
    const initialPlan = getPlanConfig(planId);
    const derivedRole = isAdmin ? 'admin' : 'user';
    const derivedAccessStatus = isAdmin
      ? 'approved'
      : latestReq
        ? latestReq.status
        : 'unregistered';

    const existingUsers = await db.select().from(users).where(eq(users.uid, uid));
    const existing = existingUsers[0] || null;

    if (!existing) {
      const inserted = await db
        .insert(users)
        .values({
          uid,
          email: safeEmail,
          displayName: (latestReq?.fullName || safeName).slice(0, 120),
          companyName: (latestReq?.companyName || 'Minha Operação B2B').slice(0, 120),
          whatsapp: (latestReq?.whatsapp || '').slice(0, 32),
          role: derivedRole,
          accessStatus: derivedAccessStatus,
          adminAlertPhone: isAdmin ? '__self__' : '',
          adminAlertInstanceId: isAdmin ? 'auto' : '',
          plan: initialPlan.id,
          subscriptionStatus: 'active',
          dailyMessageLimit: initialPlan.dailyMessageLimit,
          maxInstances: initialPlan.maxInstances,
          maxLeads: initialPlan.maxLeads,
          maxAutomations: initialPlan.maxAutomations,
        })
        .returning();
      return inserted[0];
    }

    const nextAccessStatus = isAdmin
      ? 'approved'
      : latestReq
        ? latestReq.status
        : existing.accessStatus || 'unregistered';
    const nextPlanId: SaaSPlanId =
      latestReq?.status === 'approved' && latestReq.requestedPlan === 'escala'
        ? 'escala'
        : existing.plan === 'escala'
          ? 'escala'
          : 'pro';
    const planCfg = getPlanConfig(nextPlanId);

    const [updated] = await db
      .update(users)
      .set({
        email: safeEmail,
        role: derivedRole,
        accessStatus: nextAccessStatus,
        whatsapp: existing.whatsapp || latestReq?.whatsapp || '',
        companyName:
          existing.companyName === 'Minha Operação B2B' && latestReq?.companyName
            ? latestReq.companyName
            : existing.companyName,
        displayName:
          !existing.displayName && latestReq?.fullName
            ? latestReq.fullName
            : existing.displayName,
        plan: planCfg.id,
        dailyMessageLimit: planCfg.dailyMessageLimit,
        maxInstances: planCfg.maxInstances,
        maxLeads: planCfg.maxLeads,
        maxAutomations: planCfg.maxAutomations,
        updatedAt: new Date(),
      })
      .where(eq(users.uid, uid))
      .returning();

    return updated;
  } catch (error) {
    console.error('Database query failed in getOrCreateUser:', error);
    throw new Error('Não foi possível sincronizar seu perfil SaaS.', { cause: error });
  }
}

export async function getUserAccessState(uid: string, email: string) {
  try {
    const safeEmail = normalizeEmail(email || '');
    if (safeEmail === ADMIN_EMAIL) {
      return { role: 'admin' as const, accessStatus: 'approved' as const };
    }

    const [userRow] = await db.select().from(users).where(eq(users.uid, uid));
    if (userRow?.role === 'admin' || userRow?.accessStatus === 'approved') {
      return {
        role: (userRow.role || 'user') as 'admin' | 'user',
        accessStatus: 'approved' as const,
      };
    }

    if (safeEmail) {
      const reqRows = await db
        .select()
        .from(accessRequests)
        .where(eq(accessRequests.email, safeEmail))
        .orderBy(desc(accessRequests.updatedAt));
      if (reqRows[0]?.status === 'approved') {
        if (userRow) {
          await db
            .update(users)
            .set({ accessStatus: 'approved', updatedAt: new Date() })
            .where(eq(users.uid, uid));
        }
        return { role: 'user' as const, accessStatus: 'approved' as const };
      }
      if (reqRows[0]) {
        return {
          role: 'user' as const,
          accessStatus: reqRows[0].status as 'pending' | 'rejected',
        };
      }
    }

    return {
      role: 'user' as const,
      accessStatus: (userRow?.accessStatus || 'unregistered') as
        | 'unregistered'
        | 'pending'
        | 'rejected',
    };
  } catch (error) {
    console.error('Database query failed in getUserAccessState:', error);
    throw new Error('Erro ao verificar autorização de acesso.', { cause: error });
  }
}

export async function updateUserWorkspace(
  uid: string,
  patch: { displayName?: string; companyName?: string }
) {
  try {
    const updateValues: Partial<typeof users.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (typeof patch.displayName === 'string' && patch.displayName.trim()) {
      updateValues.displayName = patch.displayName.trim().slice(0, 120);
    }
    if (typeof patch.companyName === 'string' && patch.companyName.trim()) {
      updateValues.companyName = patch.companyName.trim().slice(0, 120);
    }

    const updated = await db
      .update(users)
      .set(updateValues)
      .where(eq(users.uid, uid))
      .returning();

    return updated[0];
  } catch (error) {
    console.error('Database query failed in updateUserWorkspace:', error);
    throw new Error('Erro ao atualizar dados do workspace.', { cause: error });
  }
}

export async function updateUserPlan(uid: string, planId: SaaSPlanId) {
  try {
    const cfg = getPlanConfig(planId);
    const updated = await db
      .update(users)
      .set({
        plan: cfg.id,
        subscriptionStatus: 'active',
        dailyMessageLimit: cfg.dailyMessageLimit,
        maxInstances: cfg.maxInstances,
        maxLeads: cfg.maxLeads,
        maxAutomations: cfg.maxAutomations,
        updatedAt: new Date(),
      })
      .where(eq(users.uid, uid))
      .returning();

    return updated[0];
  } catch (error) {
    console.error('Database query failed in updateUserPlan:', error);
    throw new Error('Erro ao atualizar o plano da assinatura.', { cause: error });
  }
}

export async function getSaaSBootstrapData(
  uid: string,
  email: string,
  displayName?: string
) {
  try {
    const profile = await getOrCreateUser(uid, email, displayName);
    const safeEmail = normalizeEmail(profile.email || email || '');

    const ownReqRows = await db
      .select()
      .from(accessRequests)
      .where(eq(accessRequests.email, safeEmail))
      .orderBy(desc(accessRequests.updatedAt));
    const accessRequest = ownReqRows[0] || null;

    const isApproved = profile.role === 'admin' || profile.accessStatus === 'approved';
    if (!isApproved) {
      return {
        profile,
        accessRequest,
        ownerEmail: ADMIN_EMAIL,
        pendingRegistrationsCount: 0,
        usage: {
          instancesCount: 0,
          leadsCount: 0,
          automationsCount: 0,
          sentTodayTotal: 0,
        },
        instances: [],
        leads: [],
        campaigns: [],
        messages: [],
        automations: [],
        automationLogs: [],
        messageTemplates: [],
        aiAgents: [],
        aiLeadSessions: [],
        aiAgentErrors: [],
        agentNotices: [],
        leadAiConfigs: [],
        leadDecisionLogs: [],
      };
    }

    await Promise.all([
      ensureDefaultAgentsForUser(uid),
      ensureDefaultTemplatesForUser(uid),
    ]);

    const [
      instanceRows,
      leadRows,
      campaignRows,
      messageRows,
      automationRows,
      automationLogRows,
      aiAgentRows,
      aiSessionRows,
      aiErrorRows,
      agentNoticeRows,
      leadAiConfigRows,
      leadDecisionLogRows,
      templateRows,
      pendingCountRows,
    ] = await Promise.all([
      db
        .select()
        .from(whatsappInstances)
        .where(eq(whatsappInstances.ownerUid, uid))
        .orderBy(desc(whatsappInstances.createdAt)),
      db
        .select()
        .from(leads)
        .where(eq(leads.ownerUid, uid))
        .orderBy(desc(leads.createdAt)),
      db
        .select()
        .from(campaigns)
        .where(eq(campaigns.ownerUid, uid))
        .orderBy(desc(campaigns.createdAt)),
      db
        .select()
        .from(messageLogs)
        .where(eq(messageLogs.ownerUid, uid))
        .orderBy(desc(messageLogs.createdAt)),
      db
        .select()
        .from(automations)
        .where(eq(automations.ownerUid, uid))
        .orderBy(desc(automations.createdAt)),
      db
        .select()
        .from(automationLogs)
        .where(eq(automationLogs.ownerUid, uid))
        .orderBy(desc(automationLogs.createdAt)),
      db
        .select()
        .from(aiAgents)
        .where(eq(aiAgents.ownerUid, uid))
        .orderBy(desc(aiAgents.createdAt)),
      db
        .select()
        .from(aiLeadSessions)
        .where(eq(aiLeadSessions.ownerUid, uid))
        .orderBy(desc(aiLeadSessions.lastMessageAt)),
      db
        .select()
        .from(aiAgentErrorLogs)
        .where(eq(aiAgentErrorLogs.ownerUid, uid))
        .orderBy(desc(aiAgentErrorLogs.createdAt)),
      db
        .select()
        .from(agentNotices)
        .where(eq(agentNotices.ownerUid, uid))
        .orderBy(desc(agentNotices.createdAt)),
      db
        .select()
        .from(leadAiConfigs)
        .where(eq(leadAiConfigs.ownerUid, uid))
        .orderBy(desc(leadAiConfigs.updatedAt)),
      db
        .select()
        .from(leadDecisionLogs)
        .where(eq(leadDecisionLogs.ownerUid, uid))
        .orderBy(desc(leadDecisionLogs.createdAt)),
      db
        .select()
        .from(messageTemplates)
        .where(eq(messageTemplates.ownerUid, uid))
        .orderBy(desc(messageTemplates.isFavorite), desc(messageTemplates.updatedAt)),
      profile.role === 'admin'
        ? db
            .select({ total: count() })
            .from(accessRequests)
            .where(eq(accessRequests.status, 'pending'))
        : Promise.resolve([{ total: 0 }]),
    ]);

    const analytics = computeTemplateAnalyticsFromData({
      templates: templateRows,
      messages: messageRows,
      sessions: aiSessionRows,
      leadsList: leadRows,
      campaignsList: campaignRows,
    });
    const perfMap = new Map(analytics.byTemplate.map((row) => [row.templateId, row]));
    const enrichedTemplates = templateRows.map((tpl) => {
      const perf = perfMap.get(tpl.id);
      return {
        ...tpl,
        replyRate: perf?.replyRate ?? 0,
        interestRate: perf?.interestRate ?? 0,
        conversionRate: perf?.conversionRate ?? 0,
        sentCount: perf?.sent ?? 0,
        deliveredCount: perf?.delivered ?? 0,
        failedCount: perf?.failed ?? 0,
        repliesCount: perf?.replies ?? 0,
        interestedCount: perf?.interested ?? 0,
        proposalsCount: perf?.proposals ?? 0,
        salesCount: perf?.sales ?? 0,
        errorRate: perf?.errorRate ?? 0,
      };
    });

    const sentTodayTotal = instanceRows.reduce((acc, item) => acc + (item.sentToday || 0), 0);

    return {
      profile,
      accessRequest,
      ownerEmail: ADMIN_EMAIL,
      pendingRegistrationsCount: Number(pendingCountRows[0]?.total || 0),
      usage: {
        instancesCount: instanceRows.length,
        leadsCount: leadRows.length,
        automationsCount: automationRows.length,
        sentTodayTotal,
      },
      instances: instanceRows,
      leads: leadRows,
      campaigns: campaignRows,
      messages: messageRows,
      automations: automationRows,
      automationLogs: automationLogRows,
      messageTemplates: enrichedTemplates,
      aiAgents: aiAgentRows,
      aiLeadSessions: aiSessionRows,
      aiAgentErrors: aiErrorRows.slice(0, 100),
      agentNotices: agentNoticeRows,
      leadAiConfigs: leadAiConfigRows,
      leadDecisionLogs: leadDecisionLogRows.slice(0, 200),
    };
  } catch (error) {
    console.error('Database query failed in getSaaSBootstrapData:', error);
    throw new Error('Falha ao carregar os dados da sua conta.', { cause: error });
  }
}

export async function submitAccessRequest(params: {
  uid?: string;
  fullName: string;
  email: string;
  whatsapp: string;
  companyName: string;
  requestedPlan?: string;
  notes?: string;
}) {
  try {
    const fullName = (params.fullName || '').trim().slice(0, 120);
    const email = normalizeEmail(params.email || '');
    const whatsappRaw = (params.whatsapp || '').trim().slice(0, 32);
    const whatsappDigits = whatsappRaw.replace(/\D/g, '');
    const companyName = (params.companyName || '').trim().slice(0, 120);
    const requestedPlan: SaaSPlanId =
      params.requestedPlan === 'escala' ? 'escala' : 'pro';
    const notes = (params.notes || '').trim().slice(0, 800);

    if (fullName.length < 2) {
      throw new BadRequestError('Informe seu nome completo.');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new BadRequestError('Informe um endereço de e-mail válido.');
    }
    if (whatsappDigits.length < 10) {
      throw new BadRequestError('Informe um WhatsApp válido com DDD.');
    }
    if (companyName.length < 2) {
      throw new BadRequestError('Informe o nome da sua empresa ou agência.');
    }

    const existingRows = await db
      .select()
      .from(accessRequests)
      .where(eq(accessRequests.email, email))
      .orderBy(desc(accessRequests.updatedAt));
    const existing = existingRows[0] || null;

    let savedRequest: typeof accessRequests.$inferSelect;
    let alreadyApproved = false;

    if (existing && existing.status === 'approved') {
      alreadyApproved = true;
      savedRequest = existing;
    } else if (existing) {
      const [updated] = await db
        .update(accessRequests)
        .set({
          uid: params.uid || existing.uid,
          fullName,
          whatsapp: whatsappRaw,
          companyName,
          requestedPlan,
          notes,
          status: 'pending',
          reviewedBy: '',
          reviewedAt: null,
          updatedAt: new Date(),
        })
        .where(eq(accessRequests.id, existing.id))
        .returning();
      savedRequest = updated;
    } else {
      const [inserted] = await db
        .insert(accessRequests)
        .values({
          id: makeId('reg'),
          uid: params.uid || '',
          fullName,
          email,
          whatsapp: whatsappRaw,
          companyName,
          requestedPlan,
          notes,
          status: 'pending',
          notifiedChannels: ['painel_admin'],
        })
        .returning();
      savedRequest = inserted;
    }

    if (!alreadyApproved && email !== ADMIN_EMAIL) {
      if (params.uid) {
        await db
          .update(users)
          .set({
            displayName: fullName,
            companyName,
            whatsapp: whatsappRaw,
            accessStatus: 'pending',
            updatedAt: new Date(),
          })
          .where(eq(users.uid, params.uid));
      } else {
        await db
          .update(users)
          .set({
            displayName: fullName,
            companyName,
            whatsapp: whatsappRaw,
            accessStatus: 'pending',
            updatedAt: new Date(),
          })
          .where(eq(users.email, email));
      }
    }

    const adminRows = await db
      .select()
      .from(users)
      .where(eq(users.email, ADMIN_EMAIL));
    const adminRow = adminRows[0] || null;

    return {
      request: savedRequest,
      alreadyApproved,
      ownerEmail: ADMIN_EMAIL,
      adminAlertConfig: adminRow
        ? {
            adminUid: adminRow.uid,
            alertPhone: adminRow.adminAlertPhone || '',
            alertInstanceId: adminRow.adminAlertInstanceId || '',
          }
        : null,
    };
  } catch (error) {
    if (error instanceof BadRequestError) throw error;
    console.error('Database query failed in submitAccessRequest:', error);
    throw new Error('Não foi possível registrar sua solicitação de cadastro.', {
      cause: error,
    });
  }
}

export async function markRegistrationNotified(id: string, channels: string[]) {
  try {
    const unique = Array.from(new Set(channels)).slice(0, 10);
    const [updated] = await db
      .update(accessRequests)
      .set({
        notifiedChannels: unique,
        updatedAt: new Date(),
      })
      .where(eq(accessRequests.id, id))
      .returning();
    return updated || null;
  } catch (error) {
    console.error('Database query failed in markRegistrationNotified:', error);
    return null;
  }
}

export async function listAccessRequestsForAdmin() {
  try {
    const [requests, allUsers] = await Promise.all([
      db.select().from(accessRequests).orderBy(desc(accessRequests.createdAt)),
      db.select().from(users).orderBy(desc(users.createdAt)),
    ]);

    const requestEmails = new Set(requests.map((r) => normalizeEmail(r.email)));
    const googleAccounts = allUsers.filter(
      (u) =>
        normalizeEmail(u.email) !== ADMIN_EMAIL &&
        !requestEmails.has(normalizeEmail(u.email))
    );

    return { requests, googleAccounts };
  } catch (error) {
    console.error('Database query failed in listAccessRequestsForAdmin:', error);
    throw new Error('Erro ao listar cadastros solicitados.', { cause: error });
  }
}

export async function approveOrRevokeEmailByAdmin(params: {
  email: string;
  fullName?: string;
  companyName?: string;
  whatsapp?: string;
  decision: 'approved' | 'rejected';
  plan?: SaaSPlanId;
  adminEmail: string;
}) {
  try {
    const email = normalizeEmail(params.email || '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new BadRequestError('Informe um endereço de e-mail válido.');
    }
    if (email === ADMIN_EMAIL) {
      throw new BadRequestError('O e-mail do administrador já possui acesso total.');
    }

    const resolvedPlan: SaaSPlanId = params.plan === 'escala' ? 'escala' : 'pro';
    const planCfg = getPlanConfig(resolvedPlan);

    const existingReqRows = await db
      .select()
      .from(accessRequests)
      .where(eq(accessRequests.email, email))
      .orderBy(desc(accessRequests.updatedAt));
    const existingReq = existingReqRows[0] || null;

    const existingUserRows = await db
      .select()
      .from(users)
      .where(eq(users.email, email));
    const existingUser = existingUserRows[0] || null;

    const fullName = (
      params.fullName ||
      existingReq?.fullName ||
      existingUser?.displayName ||
      email.split('@')[0]
    )
      .trim()
      .slice(0, 120);
    const companyName = (
      params.companyName ||
      existingReq?.companyName ||
      existingUser?.companyName ||
      'Acesso Liberado pelo Admin'
    )
      .trim()
      .slice(0, 120);
    const whatsapp = (
      params.whatsapp ||
      existingReq?.whatsapp ||
      existingUser?.whatsapp ||
      'Não informado'
    )
      .trim()
      .slice(0, 32);

    let savedReq: typeof accessRequests.$inferSelect;
    if (existingReq) {
      const [updated] = await db
        .update(accessRequests)
        .set({
          uid: existingUser?.uid || existingReq.uid,
          fullName,
          companyName,
          whatsapp,
          requestedPlan: resolvedPlan,
          status: params.decision,
          reviewedBy: normalizeEmail(params.adminEmail),
          reviewedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(accessRequests.id, existingReq.id))
        .returning();
      savedReq = updated;
    } else {
      const [inserted] = await db
        .insert(accessRequests)
        .values({
          id: makeId('reg'),
          uid: existingUser?.uid || '',
          fullName,
          email,
          whatsapp,
          companyName,
          requestedPlan: resolvedPlan,
          notes: 'Adicionado/confirmado diretamente no Painel Admin.',
          status: params.decision,
          notifiedChannels: ['painel_admin'],
          reviewedBy: normalizeEmail(params.adminEmail),
          reviewedAt: new Date(),
        })
        .returning();
      savedReq = inserted;
    }

    if (existingUser) {
      const userPatch: Partial<typeof users.$inferInsert> = {
        accessStatus: params.decision,
        displayName: fullName,
        companyName,
        whatsapp,
        updatedAt: new Date(),
      };
      if (params.decision === 'approved') {
        userPatch.plan = planCfg.id;
        userPatch.subscriptionStatus = 'active';
        userPatch.dailyMessageLimit = planCfg.dailyMessageLimit;
        userPatch.maxInstances = planCfg.maxInstances;
        userPatch.maxLeads = planCfg.maxLeads;
        userPatch.maxAutomations = planCfg.maxAutomations;
      }
      await db
        .update(users)
        .set(userPatch)
        .where(eq(users.email, email));
    }

    return savedReq;
  } catch (error) {
    if (error instanceof BadRequestError) throw error;
    console.error('Database query failed in approveOrRevokeEmailByAdmin:', error);
    throw new Error('Erro ao liberar acesso manual no Painel Admin.', { cause: error });
  }
}

export async function reviewAccessRequestByAdmin(params: {
  id: string;
  decision: 'approved' | 'rejected';
  plan?: SaaSPlanId;
  adminEmail: string;
}) {
  try {
    const [existing] = await db
      .select()
      .from(accessRequests)
      .where(eq(accessRequests.id, params.id));

    if (!existing) {
      return null;
    }

    const resolvedPlan: SaaSPlanId =
      params.plan === 'escala' || (!params.plan && existing.requestedPlan === 'escala')
        ? 'escala'
        : 'pro';
    const planCfg = getPlanConfig(resolvedPlan);

    const [updatedReq] = await db
      .update(accessRequests)
      .set({
        status: params.decision,
        requestedPlan: resolvedPlan,
        reviewedBy: normalizeEmail(params.adminEmail),
        reviewedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(accessRequests.id, params.id))
      .returning();

    const userPatch: Partial<typeof users.$inferInsert> = {
      accessStatus: params.decision,
      whatsapp: existing.whatsapp,
      companyName: existing.companyName,
      displayName: existing.fullName,
      updatedAt: new Date(),
    };

    if (params.decision === 'approved') {
      userPatch.plan = planCfg.id;
      userPatch.subscriptionStatus = 'active';
      userPatch.dailyMessageLimit = planCfg.dailyMessageLimit;
      userPatch.maxInstances = planCfg.maxInstances;
      userPatch.maxLeads = planCfg.maxLeads;
      userPatch.maxAutomations = planCfg.maxAutomations;
    }

    await db
      .update(users)
      .set(userPatch)
      .where(eq(users.email, normalizeEmail(existing.email)));

    if (existing.uid) {
      await db.update(users).set(userPatch).where(eq(users.uid, existing.uid));
    }

    return updatedReq;
  } catch (error) {
    console.error('Database query failed in reviewAccessRequestByAdmin:', error);
    throw new Error('Erro ao atualizar aprovação do cadastro.', { cause: error });
  }
}

export async function updateAdminAlertSettings(
  adminUid: string,
  patch: { adminAlertPhone: string; adminAlertInstanceId: string }
) {
  try {
    const [updated] = await db
      .update(users)
      .set({
        adminAlertPhone: (patch.adminAlertPhone || '').trim().slice(0, 32),
        adminAlertInstanceId: (patch.adminAlertInstanceId || '').trim().slice(0, 128),
        updatedAt: new Date(),
      })
      .where(eq(users.uid, adminUid))
      .returning();
    return updated || null;
  } catch (error) {
    console.error('Database query failed in updateAdminAlertSettings:', error);
    throw new Error('Erro ao salvar configurações de alerta do administrador.', {
      cause: error,
    });
  }
}

export async function getInstanceForUser(uid: string, instanceId: string) {
  try {
    const rows = await db
      .select()
      .from(whatsappInstances)
      .where(and(eq(whatsappInstances.id, instanceId), eq(whatsappInstances.ownerUid, uid)));
    return rows[0] || null;
  } catch (error) {
    console.error('Database query failed in getInstanceForUser:', error);
    throw new Error('Erro ao buscar instância de WhatsApp.', { cause: error });
  }
}

export async function listInstancesForUser(uid: string) {
  try {
    return await db
      .select()
      .from(whatsappInstances)
      .where(eq(whatsappInstances.ownerUid, uid))
      .orderBy(desc(whatsappInstances.updatedAt));
  } catch (error) {
    console.error('Database query failed in listInstancesForUser:', error);
    return [];
  }
}

export async function listPersistedBaileysInstanceIds(): Promise<string[]> {
  try {
    const rows = await db
      .select({ id: whatsappInstances.id })
      .from(whatsappInstances)
      .where(eq(whatsappInstances.engine, 'baileys_native'));
    return rows.map((r) => r.id);
  } catch (error) {
    console.error('Database query failed in listPersistedBaileysInstanceIds:', error);
    return [];
  }
}

export async function updateInstanceConnectionStatusById(
  instanceId: string,
  patch: Partial<{
    status: string;
    phoneNumber: string;
    pushName: string;
    lastError: string;
  }>
) {
  try {
    const updateValues: Partial<typeof whatsappInstances.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (patch.status !== undefined) updateValues.status = patch.status;
    if (patch.phoneNumber !== undefined) updateValues.phoneNumber = patch.phoneNumber.slice(0, 40);
    if (patch.pushName !== undefined) updateValues.pushName = patch.pushName.slice(0, 120);
    if (patch.lastError !== undefined) updateValues.lastError = patch.lastError.slice(0, 400);

    await db
      .update(whatsappInstances)
      .set(updateValues)
      .where(eq(whatsappInstances.id, instanceId));
  } catch (error) {
    console.error('Database query failed in updateInstanceConnectionStatusById:', error);
  }
}

export async function createInstanceForUser(
  uid: string,
  data: {
    name: string;
    engine: string;
    gatewayUrl: string;
    gatewayApiKey: string;
    gatewayInstanceName: string;
    dailyLimit: number;
  }
) {
  try {
    const [userRow] = await db.select().from(users).where(eq(users.uid, uid));
    const [{ total }] = await db
      .select({ total: count() })
      .from(whatsappInstances)
      .where(eq(whatsappInstances.ownerUid, uid));

    const maxInstances = userRow?.maxInstances ?? 3;
    if (Number(total) >= maxInstances) {
      throw new QuotaExceededError(
        `Limite do plano atingido: seu plano atual permite até ${maxInstances} conexão(ões) WhatsApp. Faça upgrade na aba Plano & SaaS.`
      );
    }

    const id = makeId('inst');
    const [inserted] = await db
      .insert(whatsappInstances)
      .values({
        id,
        ownerUid: uid,
        name: data.name.trim().slice(0, 80),
        engine: data.engine,
        status: 'disconnected',
        phoneNumber: '',
        pushName: '',
        gatewayUrl: (data.gatewayUrl || '').slice(0, 300),
        gatewayApiKey: (data.gatewayApiKey || '').slice(0, 300),
        gatewayInstanceName: (data.gatewayInstanceName || '').slice(0, 100),
        dailyLimit: Math.min(5000, Math.max(1, Number(data.dailyLimit) || 120)),
        sentToday: 0,
        lastError: '',
      })
      .returning();

    return inserted;
  } catch (error) {
    if (error instanceof QuotaExceededError) throw error;
    console.error('Database query failed in createInstanceForUser:', error);
    throw new Error('Erro ao criar instância de WhatsApp.', { cause: error });
  }
}

export async function updateInstanceForUser(
  uid: string,
  instanceId: string,
  patch: Partial<{
    status: string;
    phoneNumber: string;
    pushName: string;
    lastError: string;
    sentToday: number;
  }>
) {
  try {
    const updateValues: Partial<typeof whatsappInstances.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (patch.status !== undefined) updateValues.status = patch.status;
    if (patch.phoneNumber !== undefined) updateValues.phoneNumber = patch.phoneNumber.slice(0, 40);
    if (patch.pushName !== undefined) updateValues.pushName = patch.pushName.slice(0, 120);
    if (patch.lastError !== undefined) updateValues.lastError = patch.lastError.slice(0, 400);
    if (patch.sentToday !== undefined) updateValues.sentToday = Math.min(50000, Math.max(0, patch.sentToday));

    const [updated] = await db
      .update(whatsappInstances)
      .set(updateValues)
      .where(and(eq(whatsappInstances.id, instanceId), eq(whatsappInstances.ownerUid, uid)))
      .returning();

    return updated || null;
  } catch (error) {
    console.error('Database query failed in updateInstanceForUser:', error);
    throw new Error('Erro ao atualizar instância.', { cause: error });
  }
}

export async function incrementInstanceSentToday(uid: string, instanceId: string) {
  try {
    const inst = await getInstanceForUser(uid, instanceId);
    if (!inst) return null;
    const [updated] = await db
      .update(whatsappInstances)
      .set({
        sentToday: Math.min(50000, (inst.sentToday || 0) + 1),
        updatedAt: new Date(),
      })
      .where(and(eq(whatsappInstances.id, instanceId), eq(whatsappInstances.ownerUid, uid)))
      .returning();
    return updated || null;
  } catch (error) {
    console.error('Database query failed in incrementInstanceSentToday:', error);
    throw new Error('Erro ao contabilizar envio da instância.', { cause: error });
  }
}

export async function deleteInstanceForUser(uid: string, instanceId: string) {
  try {
    await db
      .delete(whatsappInstances)
      .where(and(eq(whatsappInstances.id, instanceId), eq(whatsappInstances.ownerUid, uid)));
  } catch (error) {
    console.error('Database query failed in deleteInstanceForUser:', error);
    throw new Error('Erro ao excluir instância.', { cause: error });
  }
}

export async function checkDailyQuotaForUser(uid: string) {
  try {
    const [userRow] = await db.select().from(users).where(eq(users.uid, uid));
    const instanceRows = await db
      .select()
      .from(whatsappInstances)
      .where(eq(whatsappInstances.ownerUid, uid));

    const limit = userRow?.dailyMessageLimit ?? 1000;
    const used = instanceRows.reduce((acc, item) => acc + (item.sentToday || 0), 0);
    return { allowed: used < limit, used, limit };
  } catch (error) {
    console.error('Database query failed in checkDailyQuotaForUser:', error);
    throw new Error('Erro ao validar cota diária de disparos.', { cause: error });
  }
}

export async function createLeadForUser(
  uid: string,
  data: {
    name: string;
    phone: string;
    company?: string;
    role?: string;
    notes?: string;
    city?: string;
    niche?: string;
    mapsUrl?: string;
  }
) {
  try {
    const [userRow] = await db.select().from(users).where(eq(users.uid, uid));
    const [{ total }] = await db
      .select({ total: count() })
      .from(leads)
      .where(eq(leads.ownerUid, uid));

    const maxLeads = userRow?.maxLeads ?? 5000;
    if (Number(total) >= maxLeads) {
      throw new QuotaExceededError(
        `Limite do plano atingido: seu plano atual suporta até ${maxLeads} leads na base. Faça upgrade na aba Plano & SaaS.`
      );
    }

    const cleanNiche = (data.niche || '').trim().slice(0, 100) || 'Geral';
    const id = makeId('lead');
    const [inserted] = await db
      .insert(leads)
      .values({
        id,
        ownerUid: uid,
        name: data.name.slice(0, 120),
        phone: data.phone.slice(0, 32),
        company: (data.company || '').slice(0, 120),
        role: (data.role || '').slice(0, 100),
        stage: 'novo',
        notes: (data.notes || '').slice(0, 1000),
        city: (data.city || '').slice(0, 120),
        niche: cleanNiche,
        mapsUrl: (data.mapsUrl || '').slice(0, 1000),
        lastContactIso: '',
      })
      .returning();

    return inserted;
  } catch (error) {
    if (error instanceof QuotaExceededError) throw error;
    console.error('Database query failed in createLeadForUser:', error);
    throw new Error('Erro ao salvar lead.', { cause: error });
  }
}

export async function bulkCreateLeadsForUser(
  uid: string,
  items: Array<{
    name: string;
    phone: string;
    company?: string;
    role?: string;
    notes?: string;
    city?: string;
    niche?: string;
    mapsUrl?: string;
  }>,
  defaultNiche?: string
) {
  try {
    const [userRow] = await db.select().from(users).where(eq(users.uid, uid));
    const [{ total }] = await db
      .select({ total: count() })
      .from(leads)
      .where(eq(leads.ownerUid, uid));

    const maxLeads = userRow?.maxLeads ?? 5000;
    const currentTotal = Number(total);
    const remaining = Math.max(0, maxLeads - currentTotal);
    if (remaining === 0) {
      throw new QuotaExceededError(
        `Limite do plano atingido (${currentTotal}/${maxLeads} leads). Faça upgrade para importar novos contatos.`
      );
    }

    const fallbackNiche = (defaultNiche || '').trim().slice(0, 100) || 'Geral';

    const validItems = items
      .map((item) => {
        const cleanPhone = String(item?.phone || '').trim().slice(0, 32);
        const cleanName = String(item?.name || item?.company || cleanPhone || 'Contato')
          .trim()
          .slice(0, 120);
        const itemNiche = String(item?.niche || '').trim().slice(0, 100) || fallbackNiche;
        return {
          name: cleanName,
          phone: cleanPhone,
          company: String(item?.company || '').trim().slice(0, 120),
          role: String(item?.role || '').trim().slice(0, 100),
          notes: String(item?.notes || '').trim().slice(0, 1000),
          city: String(item?.city || '').trim().slice(0, 120),
          niche: itemNiche,
          mapsUrl: String(item?.mapsUrl || '').trim().slice(0, 1000),
        };
      })
      .filter((item) => item.phone.length >= 8 && item.name.length >= 1);

    const toInsert = validItems.slice(0, Math.min(5000, remaining));
    const insertedRows: Array<typeof leads.$inferSelect> = [];

    for (let start = 0; start < toInsert.length; start += 200) {
      const chunk = toInsert.slice(start, start + 200).map((item, idx) => ({
        id: makeId(`lead_${start + idx}`),
        ownerUid: uid,
        name: item.name,
        phone: item.phone,
        company: item.company,
        role: item.role,
        stage: 'novo',
        notes: item.notes,
        city: item.city,
        niche: item.niche,
        mapsUrl: item.mapsUrl,
        lastContactIso: '',
      }));
      const res = await db.insert(leads).values(chunk).returning();
      insertedRows.push(...res);
    }

    return {
      insertedCount: insertedRows.length,
      truncatedByQuota: validItems.length > remaining,
      leads: insertedRows,
    };
  } catch (error) {
    if (error instanceof QuotaExceededError) throw error;
    console.error('Database query failed in bulkCreateLeadsForUser:', error);
    throw new Error('Erro ao importar leads em lote.', { cause: error });
  }
}

export async function updateLeadStageForUser(
  uid: string,
  leadId: string,
  stage: string,
  lastContactIso?: string
) {
  try {
    const [updated] = await db
      .update(leads)
      .set({
        stage,
        lastContactIso: (lastContactIso || new Date().toISOString()).slice(0, 40),
        updatedAt: new Date(),
      })
      .where(and(eq(leads.id, leadId), eq(leads.ownerUid, uid)))
      .returning();
    return updated || null;
  } catch (error) {
    console.error('Database query failed in updateLeadStageForUser:', error);
    throw new Error('Erro ao atualizar estágio do lead.', { cause: error });
  }
}

export async function deleteLeadForUser(uid: string, leadId: string) {
  try {
    await db.delete(leads).where(and(eq(leads.id, leadId), eq(leads.ownerUid, uid)));
  } catch (error) {
    console.error('Database query failed in deleteLeadForUser:', error);
    throw new Error('Erro ao remover lead.', { cause: error });
  }
}

export async function bulkDeleteLeadsForUser(
  uid: string,
  options: { ids?: string[]; niche?: string; all?: boolean }
) {
  try {
    if (options.all) {
      const deleted = await db
        .delete(leads)
        .where(eq(leads.ownerUid, uid))
        .returning({ id: leads.id });
      return { deletedCount: deleted.length };
    }

    if (Array.isArray(options.ids) && options.ids.length > 0) {
      const cleanIds = options.ids.map((id) => String(id).trim()).filter(Boolean);
      let totalDeleted = 0;
      for (let i = 0; i < cleanIds.length; i += 200) {
        const chunk = cleanIds.slice(i, i + 200);
        const deleted = await db
          .delete(leads)
          .where(and(eq(leads.ownerUid, uid), inArray(leads.id, chunk)))
          .returning({ id: leads.id });
        totalDeleted += deleted.length;
      }
      return { deletedCount: totalDeleted };
    }

    if (typeof options.niche === 'string' && options.niche.trim().length > 0) {
      const targetNiche = options.niche.trim();
      const deleted = await db
        .delete(leads)
        .where(and(eq(leads.ownerUid, uid), eq(leads.niche, targetNiche)))
        .returning({ id: leads.id });
      return { deletedCount: deleted.length };
    }

    return { deletedCount: 0 };
  } catch (error) {
    console.error('Database query failed in bulkDeleteLeadsForUser:', error);
    throw new Error('Erro ao remover leads da base.', { cause: error });
  }
}

export async function createCampaignForUser(
  uid: string,
  data: {
    name: string;
    instanceId: string;
    targetStage: string;
    targetNiche?: string;
    messageTemplate: string;
    drawStrategy?: string;
    messagePool?: string[];
    shuffleLeads?: boolean;
    batchSize?: number;
    batchPauseSec?: number;
    simulateTyping?: boolean;
    intervalMode?: string;
    intervalPreset?: string;
    minDelaySec: number;
    maxDelaySec: number;
    mode: string;
    totalLeads: number;
    aiAgentEnabled?: boolean;
    aiAgentId?: string;
    templateSelectionMode?: string;
    selectedTemplateIds?: string[];
    selectedTemplateCategory?: string;
  }
) {
  try {
    const cleanPool = (data.messagePool || [])
      .map((m) => m.trim().slice(0, 2000))
      .filter((m) => m.length >= 3)
      .slice(0, 30);
    const primaryTemplate = (cleanPool[0] || data.messageTemplate).slice(0, 2000);
    const safeMin = Math.min(3600, Math.max(5, Math.round(Number(data.minDelaySec) || 30)));
    const safeMode = data.intervalMode === 'fixed' ? 'fixed' : 'variable';
    const safeMax =
      safeMode === 'fixed'
        ? safeMin
        : Math.min(7200, Math.max(safeMin, Math.round(Number(data.maxDelaySec) || safeMin)));
    const validSelMode = ['custom', 'single', 'multiple', 'category'].includes(
      data.templateSelectionMode || ''
    )
      ? data.templateSelectionMode!
      : 'custom';
    const cleanSelectedIds = Array.isArray(data.selectedTemplateIds)
      ? data.selectedTemplateIds.map((id) => String(id).trim()).filter(Boolean).slice(0, 60)
      : [];

    const id = makeId('camp');
    const [inserted] = await db
      .insert(campaigns)
      .values({
        id,
        ownerUid: uid,
        name: data.name.slice(0, 120),
        instanceId: data.instanceId,
        targetStage: data.targetStage,
        targetNiche: (data.targetNiche || '').trim().slice(0, 100),
        messageTemplate: primaryTemplate,
        drawStrategy: data.drawStrategy || 'shuffle_no_repeat',
        messagePool: cleanPool.length > 0 ? cleanPool : [primaryTemplate],
        shuffleLeads: data.shuffleLeads !== false,
        batchSize: Math.min(500, Math.max(0, data.batchSize ?? 15)),
        batchPauseSec: Math.min(1800, Math.max(0, data.batchPauseSec ?? 90)),
        simulateTyping: data.simulateTyping !== false,
        intervalMode: safeMode,
        intervalPreset: (data.intervalPreset || 'custom').slice(0, 24),
        minDelaySec: safeMin,
        maxDelaySec: safeMax,
        mode: data.mode,
        status: 'rascunho',
        totalLeads: data.totalLeads,
        sentCount: 0,
        deliveredCount: 0,
        pendingCount: 0,
        skippedCount: 0,
        failedCount: 0,
        avgIntervalSec: 0,
        pauseReason: '',
        accountHealthStatus: 'healthy',
        consecutiveFailures: 0,
        aiAgentEnabled: Boolean(data.aiAgentEnabled),
        aiAgentId: data.aiAgentEnabled ? (data.aiAgentId || '').slice(0, 128) : '',
        templateSelectionMode: validSelMode,
        selectedTemplateIds: cleanSelectedIds,
        selectedTemplateCategory: (data.selectedTemplateCategory || '').slice(0, 100),
      })
      .returning();

    return inserted;
  } catch (error) {
    console.error('Database query failed in createCampaignForUser:', error);
    throw new Error('Erro ao criar campanha.', { cause: error });
  }
}

export async function updateCampaignProgressForUser(
  uid: string,
  campaignId: string,
  patch: {
    status: string;
    sentCount: number;
    failedCount: number;
    totalLeads: number;
  }
) {
  try {
    const [updated] = await db
      .update(campaigns)
      .set({
        status: patch.status,
        sentCount: patch.sentCount,
        failedCount: patch.failedCount,
        totalLeads: patch.totalLeads,
        updatedAt: new Date(),
      })
      .where(and(eq(campaigns.id, campaignId), eq(campaigns.ownerUid, uid)))
      .returning();
    return updated || null;
  } catch (error) {
    console.error('Database query failed in updateCampaignProgressForUser:', error);
    throw new Error('Erro ao atualizar progresso da campanha.', { cause: error });
  }
}

export async function updateCampaignAIAgentForUser(
  uid: string,
  campaignId: string,
  patch: { aiAgentEnabled: boolean; aiAgentId: string }
) {
  try {
    const [updated] = await db
      .update(campaigns)
      .set({
        aiAgentEnabled: Boolean(patch.aiAgentEnabled),
        aiAgentId: patch.aiAgentEnabled ? (patch.aiAgentId || '').slice(0, 128) : '',
        updatedAt: new Date(),
      })
      .where(and(eq(campaigns.id, campaignId), eq(campaigns.ownerUid, uid)))
      .returning();
    return updated || null;
  } catch (error) {
    console.error('Database query failed in updateCampaignAIAgentForUser:', error);
    throw new Error('Erro ao atualizar agente de IA da campanha.', { cause: error });
  }
}

export async function getCampaignByIdForUser(uid: string, campaignId: string) {
  try {
    const rows = await db
      .select()
      .from(campaigns)
      .where(and(eq(campaigns.id, campaignId), eq(campaigns.ownerUid, uid)));
    return rows[0] || null;
  } catch {
    return null;
  }
}

export async function deleteCampaignForUser(uid: string, campaignId: string) {
  try {
    await db
      .delete(campaigns)
      .where(and(eq(campaigns.id, campaignId), eq(campaigns.ownerUid, uid)));
  } catch (error) {
    console.error('Database query failed in deleteCampaignForUser:', error);
    throw new Error('Erro ao excluir campanha.', { cause: error });
  }
}

export async function createMessageLogForUser(
  uid: string,
  data: {
    instanceId: string;
    leadId: string;
    campaignId: string;
    templateId?: string;
    templateName?: string;
    templateCategory?: string;
    leadName: string;
    phone: string;
    direction: string;
    body: string;
    status: string;
    errorMessage?: string;
    externalId?: string;
    aiAgentId?: string;
    createdAt?: Date;
  }
) {
  try {
    const cleanExt = (data.externalId || '').trim().slice(0, 160);
    if (cleanExt) {
      const existing = await db
        .select()
        .from(messageLogs)
        .where(and(eq(messageLogs.ownerUid, uid), eq(messageLogs.externalId, cleanExt)));
      if (existing[0]) {
        return existing[0];
      }
    }

    const customCreatedAt =
      data.createdAt instanceof Date && !Number.isNaN(data.createdAt.getTime())
        ? data.createdAt
        : undefined;

    const id = makeId(data.direction === 'inbound' ? 'in' : 'msg');
    const [inserted] = await db
      .insert(messageLogs)
      .values({
        id,
        ownerUid: uid,
        instanceId: data.instanceId,
        leadId: data.leadId || 'direct',
        campaignId: data.campaignId || '',
        templateId: (data.templateId || '').slice(0, 128),
        templateName: (data.templateName || '').slice(0, 160),
        templateCategory: (data.templateCategory || '').slice(0, 100),
        leadName: (data.leadName || data.phone).slice(0, 120),
        phone: data.phone.slice(0, 32),
        direction: data.direction,
        body: data.body.slice(0, 2500),
        status: data.status,
        errorMessage: (data.errorMessage || '').slice(0, 300),
        externalId: cleanExt,
        aiAgentId: (data.aiAgentId || '').slice(0, 128),
        ...(customCreatedAt ? { createdAt: customCreatedAt } : {}),
      })
      .returning();

    return inserted;
  } catch (error) {
    console.error('Database query failed in createMessageLogForUser:', error);
    throw new Error('Erro ao registrar histórico da mensagem.', { cause: error });
  }
}

export async function createAutomationForUser(
  uid: string,
  data: {
    name: string;
    enabled: boolean;
    triggerType: string;
    instanceId: string;
    targetStage: string;
    matchMode: string;
    keywords: string;
    waitMinutes: number;
    delayBeforeSendSec: number;
    maxExecutionsPerLead: number;
    cooldownMinutes: number;
    onlyBusinessHours: boolean;
    startHour: number;
    endHour: number;
    messageTemplate: string;
    drawStrategy?: string;
    messagePool?: string[];
    nextStage: string;
    mode: string;
  }
) {
  try {
    const [userRow] = await db.select().from(users).where(eq(users.uid, uid));
    const [{ total }] = await db
      .select({ total: count() })
      .from(automations)
      .where(eq(automations.ownerUid, uid));

    const maxAutomations = userRow?.maxAutomations ?? 15;
    if (Number(total) >= maxAutomations) {
      throw new QuotaExceededError(
        `Limite do plano atingido: seu plano atual permite até ${maxAutomations} regra(s) de automatização. Faça upgrade na aba Plano & SaaS.`
      );
    }

    const cleanPool = (data.messagePool || [])
      .map((m) => m.trim().slice(0, 2000))
      .filter((m) => m.length >= 3)
      .slice(0, 10);
    const primary = (cleanPool[0] || data.messageTemplate).slice(0, 2000);

    const id = makeId('auto');
    const [inserted] = await db
      .insert(automations)
      .values({
        id,
        ownerUid: uid,
        name: data.name.slice(0, 120),
        enabled: data.enabled,
        triggerType: data.triggerType,
        instanceId: data.instanceId || 'all',
        targetStage: data.targetStage,
        matchMode: data.matchMode,
        keywords: (data.keywords || '').slice(0, 500),
        waitMinutes: Math.max(1, data.waitMinutes),
        delayBeforeSendSec: Math.max(0, data.delayBeforeSendSec),
        maxExecutionsPerLead: Math.max(1, data.maxExecutionsPerLead),
        cooldownMinutes: Math.max(0, data.cooldownMinutes),
        onlyBusinessHours: data.onlyBusinessHours,
        startHour: data.startHour,
        endHour: data.endHour,
        messageTemplate: primary,
        drawStrategy: data.drawStrategy || 'shuffle_no_repeat',
        messagePool: cleanPool.length > 0 ? cleanPool : [primary],
        nextStage: data.nextStage,
        mode: data.mode,
        triggeredCount: 0,
      })
      .returning();

    return inserted;
  } catch (error) {
    if (error instanceof QuotaExceededError) throw error;
    console.error('Database query failed in createAutomationForUser:', error);
    throw new Error('Erro ao criar regra de automatização.', { cause: error });
  }
}

export async function updateAutomationForUser(
  uid: string,
  automationId: string,
  data: {
    name: string;
    enabled: boolean;
    triggerType: string;
    instanceId: string;
    targetStage: string;
    matchMode: string;
    keywords: string;
    waitMinutes: number;
    delayBeforeSendSec: number;
    maxExecutionsPerLead: number;
    cooldownMinutes: number;
    onlyBusinessHours: boolean;
    startHour: number;
    endHour: number;
    messageTemplate: string;
    drawStrategy?: string;
    messagePool?: string[];
    nextStage: string;
    mode: string;
  }
) {
  try {
    const cleanPool = (data.messagePool || [])
      .map((m) => m.trim().slice(0, 2000))
      .filter((m) => m.length >= 3)
      .slice(0, 10);
    const primary = (cleanPool[0] || data.messageTemplate).slice(0, 2000);

    const [updated] = await db
      .update(automations)
      .set({
        name: data.name.slice(0, 120),
        enabled: data.enabled,
        triggerType: data.triggerType,
        instanceId: data.instanceId || 'all',
        targetStage: data.targetStage,
        matchMode: data.matchMode,
        keywords: (data.keywords || '').slice(0, 500),
        waitMinutes: Math.max(1, data.waitMinutes),
        delayBeforeSendSec: Math.max(0, data.delayBeforeSendSec),
        maxExecutionsPerLead: Math.max(1, data.maxExecutionsPerLead),
        cooldownMinutes: Math.max(0, data.cooldownMinutes),
        onlyBusinessHours: data.onlyBusinessHours,
        startHour: data.startHour,
        endHour: data.endHour,
        messageTemplate: primary,
        drawStrategy: data.drawStrategy || 'shuffle_no_repeat',
        messagePool: cleanPool.length > 0 ? cleanPool : [primary],
        nextStage: data.nextStage,
        mode: data.mode,
        updatedAt: new Date(),
      })
      .where(and(eq(automations.id, automationId), eq(automations.ownerUid, uid)))
      .returning();

    return updated || null;
  } catch (error) {
    console.error('Database query failed in updateAutomationForUser:', error);
    throw new Error('Erro ao atualizar regra de automatização.', { cause: error });
  }
}

export async function toggleAutomationForUser(
  uid: string,
  automationId: string,
  enabled: boolean
) {
  try {
    const [updated] = await db
      .update(automations)
      .set({
        enabled,
        updatedAt: new Date(),
      })
      .where(and(eq(automations.id, automationId), eq(automations.ownerUid, uid)))
      .returning();
    return updated || null;
  } catch (error) {
    console.error('Database query failed in toggleAutomationForUser:', error);
    throw new Error('Erro ao alternar status da automação.', { cause: error });
  }
}

export async function deleteAutomationForUser(uid: string, automationId: string) {
  try {
    await db
      .delete(automations)
      .where(and(eq(automations.id, automationId), eq(automations.ownerUid, uid)));
  } catch (error) {
    console.error('Database query failed in deleteAutomationForUser:', error);
    throw new Error('Erro ao excluir regra de automatização.', { cause: error });
  }
}

export async function recordAutomationExecutionForUser(
  uid: string,
  params: {
    automationId: string;
    automationName: string;
    triggerType: string;
    leadId: string;
    leadName: string;
    phone: string;
    instanceId: string;
    matchedContext: string;
    sentBody: string;
    status: string;
    errorMessage?: string;
  }
) {
  try {
    const logId = makeId('alog');
    const [insertedLog] = await db
      .insert(automationLogs)
      .values({
        id: logId,
        ownerUid: uid,
        automationId: params.automationId,
        automationName: params.automationName.slice(0, 120),
        triggerType: params.triggerType,
        leadId: params.leadId || 'direct_auto',
        leadName: (params.leadName || params.phone).slice(0, 120),
        phone: params.phone.slice(0, 32),
        instanceId: params.instanceId,
        matchedContext: params.matchedContext.slice(0, 300),
        sentBody: params.sentBody.slice(0, 2500),
        status: params.status,
        errorMessage: (params.errorMessage || '').slice(0, 300),
      })
      .returning();

    const [ruleRow] = await db
      .select()
      .from(automations)
      .where(and(eq(automations.id, params.automationId), eq(automations.ownerUid, uid)));

    let updatedRule = ruleRow || null;
    if (ruleRow) {
      const [res] = await db
        .update(automations)
        .set({
          triggeredCount: (ruleRow.triggeredCount || 0) + 1,
          updatedAt: new Date(),
        })
        .where(and(eq(automations.id, params.automationId), eq(automations.ownerUid, uid)))
        .returning();
      updatedRule = res || ruleRow;
    }

    return { log: insertedLog, rule: updatedRule };
  } catch (error) {
    console.error('Database query failed in recordAutomationExecutionForUser:', error);
    throw new Error('Erro ao registrar log de execução da automação.', { cause: error });
  }
}

// =========================================================================
// AI Agents, Isolated Lead Sessions & Webhook Processing Queries
// =========================================================================

export const DEFAULT_PIXEL_GRAPHICS_PRICING = `Referência interna de escopo — Pixel Graphics (NÃO divulgar valores ao cliente no WhatsApp; ao detectar interesse real, acionar alerta para o responsável assumir):
- Site Institucional Profissional (até 5 seções, design exclusivo, versão celular, integração WhatsApp, formulário e SEO inicial).
- Landing Page de Alta Conversão (página focada em captação de clientes e anúncios, com botão WhatsApp e carregamento rápido).
- Site Completo / Catálogo ou E-commerce (múltiplas páginas, catálogo de produtos/serviços e painel administrativo).
- Regra comercial: o agente IA nunca informa preço, valor ou parcelamento; quando o cliente demonstra interesse ou pede orçamento/preço, transfere imediatamente para o responsável assumir a venda.`;

export async function ensureDefaultAgentsForUser(uid: string) {
  try {
    const existing = await db
      .select()
      .from(aiAgents)
      .where(eq(aiAgents.ownerUid, uid));
    if (existing.length > 0) return existing;

    const id = makeId('agent');
    const [inserted] = await db
      .insert(aiAgents)
      .values({
        id,
        ownerUid: uid,
        slug: 'closer_de_sites',
        name: 'Closer de Sites',
        companyName: 'Pixel Graphics',
        specialty: 'Venda consultiva de sites profissionais para empresas locais e B2B pela Pixel Graphics.',
        pricingCatalog: DEFAULT_PIXEL_GRAPHICS_PRICING,
        systemGuidelines:
          'Investigue primeiro como o estabelecimento capta clientes hoje, identifique oportunidades na presença digital e apresente benefícios concretos de um site profissional. Nunca fale preço, valores ou parcelamento; assim que perceber interesse real do cliente, avise que o responsável assumirá a conversa e abra o sinal de alerta.',
        enabled: true,
      })
      .returning();

    return [inserted];
  } catch (error) {
    console.error('Database query failed in ensureDefaultAgentsForUser:', error);
    return [];
  }
}

export async function listAgentsForUser(uid: string) {
  await ensureDefaultAgentsForUser(uid);
  return db
    .select()
    .from(aiAgents)
    .where(eq(aiAgents.ownerUid, uid))
    .orderBy(desc(aiAgents.createdAt));
}

export async function getAgentByIdForUser(uid: string, agentId: string) {
  const rows = await db
    .select()
    .from(aiAgents)
    .where(and(eq(aiAgents.id, agentId), eq(aiAgents.ownerUid, uid)));
  return rows[0] || null;
}

export async function createAgentForUser(
  uid: string,
  data: {
    name: string;
    companyName?: string;
    specialty: string;
    pricingCatalog: string;
    systemGuidelines?: string;
    enabled?: boolean;
  }
) {
  const id = makeId('agent');
  const slug = data.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 60) || 'custom_agent';
  const [inserted] = await db
    .insert(aiAgents)
    .values({
      id,
      ownerUid: uid,
      slug,
      name: data.name.trim().slice(0, 120),
      companyName: (data.companyName || 'Pixel Graphics').trim().slice(0, 120),
      specialty: data.specialty.trim().slice(0, 400),
      pricingCatalog: data.pricingCatalog.trim().slice(0, 3000),
      systemGuidelines: (data.systemGuidelines || '').trim().slice(0, 2000),
      enabled: data.enabled !== false,
    })
    .returning();
  return inserted;
}

export async function updateAgentForUser(
  uid: string,
  agentId: string,
  patch: Partial<{
    name: string;
    companyName: string;
    specialty: string;
    pricingCatalog: string;
    systemGuidelines: string;
    enabled: boolean;
  }>
) {
  const updateValues: Partial<typeof aiAgents.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (patch.name !== undefined) updateValues.name = patch.name.trim().slice(0, 120);
  if (patch.companyName !== undefined) updateValues.companyName = patch.companyName.trim().slice(0, 120);
  if (patch.specialty !== undefined) updateValues.specialty = patch.specialty.trim().slice(0, 400);
  if (patch.pricingCatalog !== undefined) updateValues.pricingCatalog = patch.pricingCatalog.trim().slice(0, 3000);
  if (patch.systemGuidelines !== undefined) updateValues.systemGuidelines = patch.systemGuidelines.trim().slice(0, 2000);
  if (patch.enabled !== undefined) updateValues.enabled = Boolean(patch.enabled);

  const [updated] = await db
    .update(aiAgents)
    .set(updateValues)
    .where(and(eq(aiAgents.id, agentId), eq(aiAgents.ownerUid, uid)))
    .returning();
  return updated || null;
}

export async function bulkUpdateLeadSessionsStatusForUser(
  uid: string,
  fromStatuses: string[],
  nextStatus: string,
  commercialStatus: string
) {
  const all = await listLeadSessionsForUser(uid);
  const targets = all.filter((s) => fromStatuses.includes(s.status));
  const updatedList = [];
  for (const s of targets) {
    const updated = await updateLeadSessionControlForUser(uid, s.id, {
      status: nextStatus,
      commercialStatus,
    });
    if (updated) updatedList.push(updated);
  }
  return updatedList;
}

export async function findInstanceByIdUnscoped(instanceId: string) {
  const rows = await db
    .select()
    .from(whatsappInstances)
    .where(eq(whatsappInstances.id, instanceId));
  return rows[0] || null;
}

export async function hasMessageWithExternalId(ownerUid: string, externalId: string): Promise<boolean> {
  if (!externalId) return false;
  const rows = await db
    .select({ id: messageLogs.id })
    .from(messageLogs)
    .where(and(eq(messageLogs.ownerUid, ownerUid), eq(messageLogs.externalId, externalId)));
  return rows.length > 0;
}

function normalizeDigitsForMatch(raw: string): string {
  const d = raw.replace(/\D/g, '');
  if ((d.length === 10 || d.length === 11) && !d.startsWith('55')) return `55${d}`;
  return d;
}

export async function findLeadByPhoneForUser(uid: string, rawPhone: string) {
  const target = normalizeDigitsForMatch(rawPhone);
  const tail = target.slice(-8);
  const all = await db.select().from(leads).where(eq(leads.ownerUid, uid));
  return (
    all.find((l) => {
      const lp = normalizeDigitsForMatch(l.phone);
      return lp === target || (tail.length >= 8 && lp.endsWith(tail));
    }) || null
  );
}

export async function findLeadByNameFallbackForUser(uid: string, senderName: string) {
  const cleanName = (senderName || '').trim().toLowerCase();
  if (cleanName.length < 4 || /^\d+$/.test(cleanName)) return null;
  const all = await db.select().from(leads).where(eq(leads.ownerUid, uid));
  const exact = all.find((l) => {
    const ln = l.name.trim().toLowerCase();
    const lc = l.company.trim().toLowerCase();
    return ln === cleanName || (lc.length >= 4 && lc === cleanName);
  });
  if (exact) return exact;
  return (
    all.find((l) => {
      const ln = l.name.trim().toLowerCase();
      return ln.length >= 5 && (ln.includes(cleanName) || cleanName.includes(ln));
    }) || null
  );
}

export async function findOriginCampaignForPhone(
  uid: string,
  rawPhone: string,
  fallbackLeadId?: string
) {
  const target = normalizeDigitsForMatch(rawPhone);
  const tail = target.slice(-8);

  const [userCampaigns, recentMessages] = await Promise.all([
    db.select().from(campaigns).where(eq(campaigns.ownerUid, uid)).orderBy(desc(campaigns.createdAt)),
    db.select().from(messageLogs).where(eq(messageLogs.ownerUid, uid)).orderBy(desc(messageLogs.createdAt)),
  ]);

  if (userCampaigns.length === 0) return null;
  const campaignMap = new Map(userCampaigns.map((c) => [c.id, c]));

  const matchingMessages = recentMessages.filter((m) => {
    if (!m.campaignId || !campaignMap.has(m.campaignId)) return false;
    if (fallbackLeadId && m.leadId === fallbackLeadId) return true;
    const mp = normalizeDigitsForMatch(m.phone);
    return (target.length >= 8 && mp === target) || (tail.length >= 8 && mp.endsWith(tail));
  });

  if (matchingMessages.length === 0) return null;

  // Prefer the most recent message whose campaign currently has AI enabled
  const aiMsg = matchingMessages.find((m) => campaignMap.get(m.campaignId)?.aiAgentEnabled);
  if (aiMsg) return campaignMap.get(aiMsg.campaignId) || null;

  return campaignMap.get(matchingMessages[0].campaignId) || null;
}

export async function getConversationHistoryForPhone(
  uid: string,
  rawPhone: string,
  limit = 24
) {
  const target = normalizeDigitsForMatch(rawPhone);
  const tail = target.slice(-8);
  const rows = await db
    .select()
    .from(messageLogs)
    .where(eq(messageLogs.ownerUid, uid))
    .orderBy(desc(messageLogs.createdAt));

  const filtered = rows.filter((m) => {
    const mp = normalizeDigitsForMatch(m.phone);
    return mp === target || (tail.length >= 8 && mp.endsWith(tail));
  });
  return filtered.slice(0, limit).reverse();
}

export async function findLeadSessionByPhone(uid: string, rawPhone: string) {
  const target = normalizeDigitsForMatch(rawPhone);
  const tail = target.slice(-8);
  const rows = await db
    .select()
    .from(aiLeadSessions)
    .where(eq(aiLeadSessions.ownerUid, uid))
    .orderBy(desc(aiLeadSessions.lastMessageAt));
  return (
    rows.find((s) => {
      const sp = normalizeDigitsForMatch(s.phone);
      return sp === target || (tail.length >= 8 && sp.endsWith(tail));
    }) || null
  );
}

export async function getLeadSessionByIdForUser(uid: string, sessionId: string) {
  const rows = await db
    .select()
    .from(aiLeadSessions)
    .where(and(eq(aiLeadSessions.id, sessionId), eq(aiLeadSessions.ownerUid, uid)));
  return rows[0] || null;
}

export async function listLeadSessionsForUser(uid: string) {
  return db
    .select()
    .from(aiLeadSessions)
    .where(eq(aiLeadSessions.ownerUid, uid))
    .orderBy(desc(aiLeadSessions.lastMessageAt));
}

export async function upsertLeadSessionForUser(
  uid: string,
  data: {
    leadId: string;
    phone: string;
    leadName: string;
    companyName: string;
    businessSegment: string;
    campaignId: string;
    campaignName: string;
    agentId: string;
    agentName: string;
    instanceId: string;
    originTemplateId?: string;
    originTemplateName?: string;
    originTemplateBody?: string;
    status?: string;
    salesStage?: string;
    commercialState?: string;
    identifiedNeeds?: string;
    objections?: string[];
    presentedOffer?: string;
    commercialStatus?: string;
    proposalSent?: boolean;
    saleCompleted?: boolean;
    handoffAlertActive?: boolean;
    handoffAlertReason?: string;
    handoffAlertAt?: Date | null;
    handoffAcknowledgedAt?: Date | null;
    activeAuthorization?: string;
    incrementAiReplies?: number;
    lastError?: string;
  }
) {
  const cleanPhone = normalizeDigitsForMatch(data.phone);
  const existing = await findLeadSessionByPhone(uid, cleanPhone);

  if (existing) {
    const [updated] = await db
      .update(aiLeadSessions)
      .set({
        leadId: data.leadId || existing.leadId,
        leadName: (data.leadName || existing.leadName).slice(0, 120),
        companyName: (data.companyName || existing.companyName).slice(0, 120),
        businessSegment: (data.businessSegment || existing.businessSegment).slice(0, 120),
        campaignId: data.campaignId || existing.campaignId,
        campaignName: (data.campaignName || existing.campaignName).slice(0, 120),
        agentId: data.agentId || existing.agentId,
        agentName: (data.agentName || existing.agentName).slice(0, 120),
        instanceId: data.instanceId || existing.instanceId,
        originTemplateId: (data.originTemplateId || existing.originTemplateId || '').slice(0, 128),
        originTemplateName: (data.originTemplateName || existing.originTemplateName || '').slice(0, 160),
        originTemplateBody: (data.originTemplateBody || existing.originTemplateBody || '').slice(0, 2000),
        status: data.status ?? existing.status,
        salesStage: data.salesStage ?? existing.salesStage,
        commercialState: data.commercialState ?? existing.commercialState ?? 'primeiro_contato',
        identifiedNeeds:
          data.identifiedNeeds !== undefined
            ? data.identifiedNeeds.slice(0, 1500)
            : existing.identifiedNeeds,
        objections: data.objections !== undefined ? data.objections.slice(0, 20) : existing.objections,
        presentedOffer:
          data.presentedOffer !== undefined
            ? data.presentedOffer.slice(0, 1200)
            : existing.presentedOffer,
        commercialStatus:
          data.commercialStatus !== undefined
            ? data.commercialStatus.slice(0, 200)
            : existing.commercialStatus,
        proposalSent:
          data.proposalSent !== undefined ? data.proposalSent : existing.proposalSent,
        saleCompleted:
          data.saleCompleted !== undefined ? data.saleCompleted : existing.saleCompleted,
        handoffAlertActive:
          data.handoffAlertActive !== undefined
            ? data.handoffAlertActive
            : existing.handoffAlertActive,
        handoffAlertReason:
          data.handoffAlertReason !== undefined
            ? data.handoffAlertReason.slice(0, 400)
            : existing.handoffAlertReason,
        handoffAlertAt:
          data.handoffAlertAt !== undefined ? data.handoffAlertAt : existing.handoffAlertAt,
        handoffAcknowledgedAt:
          data.handoffAcknowledgedAt !== undefined
            ? data.handoffAcknowledgedAt
            : existing.handoffAcknowledgedAt,
        activeAuthorization:
          data.activeAuthorization !== undefined
            ? data.activeAuthorization.slice(0, 800)
            : existing.activeAuthorization,
        aiRepliesCount:
          (existing.aiRepliesCount || 0) + (data.incrementAiReplies || 0),
        lastError: data.lastError !== undefined ? data.lastError.slice(0, 400) : existing.lastError,
        lastMessageAt: new Date(),
        updatedAt: new Date(),
      })
      .where(and(eq(aiLeadSessions.id, existing.id), eq(aiLeadSessions.ownerUid, uid)))
      .returning();
    return updated;
  }

  const id = makeId('aisess');
  const [inserted] = await db
    .insert(aiLeadSessions)
    .values({
      id,
      ownerUid: uid,
      leadId: data.leadId || '',
      phone: cleanPhone.slice(0, 32),
      leadName: (data.leadName || cleanPhone).slice(0, 120),
      companyName: (data.companyName || '').slice(0, 120),
      businessSegment: (data.businessSegment || '').slice(0, 120),
      campaignId: data.campaignId || '',
      campaignName: (data.campaignName || '').slice(0, 120),
      agentId: data.agentId || '',
      agentName: (data.agentName || '').slice(0, 120),
      instanceId: data.instanceId || '',
      originTemplateId: (data.originTemplateId || '').slice(0, 128),
      originTemplateName: (data.originTemplateName || '').slice(0, 160),
      originTemplateBody: (data.originTemplateBody || '').slice(0, 2000),
      status: data.status || 'active',
      salesStage: data.salesStage || 'abertura',
      commercialState: data.commercialState || 'primeiro_contato',
      identifiedNeeds: (data.identifiedNeeds || '').slice(0, 1500),
      objections: (data.objections || []).slice(0, 20),
      presentedOffer: (data.presentedOffer || '').slice(0, 1200),
      commercialStatus: (data.commercialStatus || 'Em atendimento inicial').slice(0, 200),
      proposalSent: Boolean(data.proposalSent),
      saleCompleted: Boolean(data.saleCompleted),
      handoffAlertActive: Boolean(data.handoffAlertActive),
      handoffAlertReason: (data.handoffAlertReason || '').slice(0, 400),
      handoffAlertAt: data.handoffAlertAt ?? null,
      handoffAcknowledgedAt: data.handoffAcknowledgedAt ?? null,
      activeAuthorization: (data.activeAuthorization || '').slice(0, 800),
      aiRepliesCount: data.incrementAiReplies || 0,
      lastError: (data.lastError || '').slice(0, 400),
    })
    .returning();
  return inserted;
}

export async function updateLeadSessionControlForUser(
  uid: string,
  sessionId: string,
  patch: Partial<{
    status: string;
    salesStage: string;
    commercialState: string;
    identifiedNeeds: string;
    presentedOffer: string;
    commercialStatus: string;
    saleCompleted: boolean;
    proposalSent: boolean;
    handoffAlertActive: boolean;
    handoffAlertReason: string;
    handoffAlertAt: Date | null;
    handoffAcknowledgedAt: Date | null;
    activeAuthorization: string;
  }>
) {
  const existing = await getLeadSessionByIdForUser(uid, sessionId);
  if (!existing) return null;

  const [updated] = await db
    .update(aiLeadSessions)
    .set({
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.salesStage !== undefined ? { salesStage: patch.salesStage } : {}),
      ...(patch.commercialState !== undefined ? { commercialState: patch.commercialState } : {}),
      ...(patch.identifiedNeeds !== undefined
        ? { identifiedNeeds: patch.identifiedNeeds.slice(0, 1500) }
        : {}),
      ...(patch.presentedOffer !== undefined
        ? { presentedOffer: patch.presentedOffer.slice(0, 1200) }
        : {}),
      ...(patch.commercialStatus !== undefined
        ? { commercialStatus: patch.commercialStatus.slice(0, 200) }
        : {}),
      ...(patch.saleCompleted !== undefined ? { saleCompleted: patch.saleCompleted } : {}),
      ...(patch.proposalSent !== undefined ? { proposalSent: patch.proposalSent } : {}),
      ...(patch.handoffAlertActive !== undefined
        ? { handoffAlertActive: patch.handoffAlertActive }
        : {}),
      ...(patch.handoffAlertReason !== undefined
        ? { handoffAlertReason: patch.handoffAlertReason.slice(0, 400) }
        : {}),
      ...(patch.handoffAlertAt !== undefined ? { handoffAlertAt: patch.handoffAlertAt } : {}),
      ...(patch.handoffAcknowledgedAt !== undefined
        ? { handoffAcknowledgedAt: patch.handoffAcknowledgedAt }
        : {}),
      ...(patch.activeAuthorization !== undefined
        ? { activeAuthorization: patch.activeAuthorization.slice(0, 800) }
        : {}),
      updatedAt: new Date(),
    })
    .where(and(eq(aiLeadSessions.id, sessionId), eq(aiLeadSessions.ownerUid, uid)))
    .returning();
  return updated || null;
}

export const DEFAULT_CLOSING_STRATEGY: {
  priceDisclosureMode: 'alert_before_price' | 'present_configured_price';
  situationAInterest: string;
  situationBPriceInquiry: string;
  situationCDiscountRequest: string;
  situationDPaymentNegotiation: string;
  situationEReadyToClose: string;
  situationFSpecialCondition: string;
  situationGComplexObjection: string;
} = {
  priceDisclosureMode: 'alert_before_price',
  situationAInterest:
    'Continuar qualificando e esclarecer dúvidas até confirmar interesse de contratação.',
  situationBPriceInquiry:
    'Apresentar somente valor e condições configuradas se autorizado; caso contrário gerar aviso.',
  situationCDiscountRequest:
    'Verificar desconto máximo autorizado; se ultrapassar ou exigir aprovação, gerar aviso.',
  situationDPaymentNegotiation:
    'Apresentar apenas opções autorizadas; condições extras geram aviso.',
  situationEReadyToClose:
    'Confirmar intenção e encaminhar apenas etapas autorizadas ou gerar aviso de fechamento.',
  situationFSpecialCondition:
    'Interromper negociação automática neste ponto e abrir aviso para decisão humana.',
  situationGComplexObjection:
    'Esclarecer dentro da capacidade comercial; se exigir decisão especial, abrir aviso.',
};

export async function createAgentNoticeForUser(
  uid: string,
  data: {
    leadId?: string;
    sessionId?: string;
    phone: string;
    leadName?: string;
    companyName?: string;
    campaignId?: string;
    campaignName?: string;
    agentId?: string;
    agentName?: string;
    instanceId?: string;
    noticeType: string;
    priority?: string;
    conversationSummary?: string;
    identifiedNeed?: string;
    reason: string;
    suggestedNextAction?: string;
    requestedActionType?: string;
    requestedActionDetails?: string;
  }
) {
  const cleanPhone = normalizeDigitsForMatch(data.phone);
  const tail = cleanPhone.slice(-8);
  const existingRows = await db
    .select()
    .from(agentNotices)
    .where(and(eq(agentNotices.ownerUid, uid), eq(agentNotices.status, 'pending')))
    .orderBy(desc(agentNotices.createdAt));

  const duplicate = existingRows.find((n) => {
    const np = normalizeDigitsForMatch(n.phone);
    const samePhone = np === cleanPhone || (tail.length >= 8 && np.endsWith(tail));
    return samePhone && n.noticeType === data.noticeType;
  });

  if (duplicate) {
    const [updated] = await db
      .update(agentNotices)
      .set({
        leadId: data.leadId || duplicate.leadId,
        sessionId: data.sessionId || duplicate.sessionId,
        leadName: (data.leadName || duplicate.leadName).slice(0, 140),
        companyName: (data.companyName || duplicate.companyName).slice(0, 140),
        campaignId: data.campaignId || duplicate.campaignId,
        campaignName: (data.campaignName || duplicate.campaignName).slice(0, 140),
        agentId: data.agentId || duplicate.agentId,
        agentName: (data.agentName || duplicate.agentName).slice(0, 140),
        instanceId: data.instanceId || duplicate.instanceId,
        priority: data.priority || duplicate.priority,
        conversationSummary: (data.conversationSummary || duplicate.conversationSummary).slice(0, 2000),
        identifiedNeed: (data.identifiedNeed || duplicate.identifiedNeed).slice(0, 1200),
        reason: (data.reason || duplicate.reason).slice(0, 800),
        suggestedNextAction: (data.suggestedNextAction || duplicate.suggestedNextAction).slice(0, 800),
        requestedActionType: (data.requestedActionType || duplicate.requestedActionType).slice(0, 160),
        requestedActionDetails: (data.requestedActionDetails || duplicate.requestedActionDetails).slice(
          0,
          1000
        ),
        updatedAt: new Date(),
      })
      .where(and(eq(agentNotices.id, duplicate.id), eq(agentNotices.ownerUid, uid)))
      .returning();
    return { notice: updated, created: false };
  }

  const id = makeId('notice');
  const [inserted] = await db
    .insert(agentNotices)
    .values({
      id,
      ownerUid: uid,
      leadId: data.leadId || '',
      sessionId: data.sessionId || '',
      phone: cleanPhone.slice(0, 32),
      leadName: (data.leadName || cleanPhone).slice(0, 140),
      companyName: (data.companyName || '').slice(0, 140),
      campaignId: data.campaignId || '',
      campaignName: (data.campaignName || '').slice(0, 140),
      agentId: data.agentId || '',
      agentName: (data.agentName || '').slice(0, 140),
      instanceId: data.instanceId || '',
      noticeType: (data.noticeType || 'real_interest').slice(0, 60),
      priority: (data.priority || 'alta').slice(0, 20),
      status: 'pending',
      conversationSummary: (data.conversationSummary || '').slice(0, 2000),
      identifiedNeed: (data.identifiedNeed || '').slice(0, 1200),
      reason: (data.reason || '').slice(0, 800),
      suggestedNextAction: (data.suggestedNextAction || '').slice(0, 800),
      requestedActionType: (data.requestedActionType || '').slice(0, 160),
      requestedActionDetails: (data.requestedActionDetails || '').slice(0, 1000),
    })
    .returning();
  return { notice: inserted, created: true };
}

export async function listAgentNoticesForUser(uid: string) {
  return db
    .select()
    .from(agentNotices)
    .where(eq(agentNotices.ownerUid, uid))
    .orderBy(desc(agentNotices.createdAt));
}

export async function getAgentNoticeByIdForUser(uid: string, noticeId: string) {
  const rows = await db
    .select()
    .from(agentNotices)
    .where(and(eq(agentNotices.id, noticeId), eq(agentNotices.ownerUid, uid)));
  return rows[0] || null;
}

export async function updateAgentNoticeForUser(
  uid: string,
  noticeId: string,
  patch: Partial<{
    status: string;
    authorizationNote: string;
    authorizationLimits: Record<string, string | number | boolean>;
    authorizedBy: string;
    authorizedAt: Date | null;
  }>
) {
  const existing = await getAgentNoticeByIdForUser(uid, noticeId);
  if (!existing) return null;

  const [updated] = await db
    .update(agentNotices)
    .set({
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.authorizationNote !== undefined
        ? { authorizationNote: patch.authorizationNote.slice(0, 1000) }
        : {}),
      ...(patch.authorizationLimits !== undefined
        ? { authorizationLimits: patch.authorizationLimits }
        : {}),
      ...(patch.authorizedBy !== undefined
        ? { authorizedBy: patch.authorizedBy.slice(0, 140) }
        : {}),
      ...(patch.authorizedAt !== undefined ? { authorizedAt: patch.authorizedAt } : {}),
      updatedAt: new Date(),
    })
    .where(and(eq(agentNotices.id, noticeId), eq(agentNotices.ownerUid, uid)))
    .returning();
  return updated || null;
}

export async function listLeadAiConfigsForUser(uid: string) {
  return db
    .select()
    .from(leadAiConfigs)
    .where(eq(leadAiConfigs.ownerUid, uid))
    .orderBy(desc(leadAiConfigs.updatedAt));
}

export async function getLeadAiConfigForUser(uid: string, leadId?: string, phone?: string) {
  const cleanLeadId = (leadId || '').trim();
  const cleanPhone = normalizeDigitsForMatch(phone || '');
  const tail = cleanPhone.slice(-8);

  const all = await listLeadAiConfigsForUser(uid);
  const found =
    all.find((c) => cleanLeadId && c.leadId === cleanLeadId) ||
    all.find((c) => {
      if (!cleanPhone) return false;
      const cp = normalizeDigitsForMatch(c.phone);
      return cp === cleanPhone || (tail.length >= 8 && cp.endsWith(tail));
    }) ||
    null;

  if (found) {
    return {
      ...found,
      standardPrice: Number(found.standardPrice || 0),
      minAuthorizedBudget: Number(found.minAuthorizedBudget || 0),
      maxAuthorizedBudget: Number(found.maxAuthorizedBudget || 0),
      maxDiscountPercent: Number(found.maxDiscountPercent || 0),
      closingStrategy: {
        ...DEFAULT_CLOSING_STRATEGY,
        ...(found.closingStrategy || {}),
      },
    };
  }

  return {
    id: '',
    ownerUid: uid,
    leadId: cleanLeadId,
    phone: cleanPhone,
    interestedService: 'Site Profissional',
    standardPrice: 0,
    minAuthorizedBudget: 0,
    maxAuthorizedBudget: 0,
    maxDiscountPercent: 0,
    authorizedPaymentTerms: 'PIX ou Cartão',
    installmentLimit: 'Até 3x sem juros',
    allowNegotiation: false,
    requireHumanApprovalForDiscount: true,
    commercialNotes: '',
    closingStrategy: { ...DEFAULT_CLOSING_STRATEGY },
    updatedBy: '',
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

export async function upsertLeadAiConfigForUser(
  uid: string,
  data: {
    leadId?: string;
    phone?: string;
    interestedService?: string;
    standardPrice?: number;
    minAuthorizedBudget?: number;
    maxAuthorizedBudget?: number;
    maxDiscountPercent?: number;
    authorizedPaymentTerms?: string;
    installmentLimit?: string;
    allowNegotiation?: boolean;
    requireHumanApprovalForDiscount?: boolean;
    commercialNotes?: string;
    closingStrategy?: Partial<typeof DEFAULT_CLOSING_STRATEGY>;
    updatedBy?: string;
  }
) {
  const cleanLeadId = (data.leadId || '').trim().slice(0, 128);
  const cleanPhone = normalizeDigitsForMatch(data.phone || '').slice(0, 32);
  if (!cleanLeadId && !cleanPhone) {
    throw new BadRequestError('Identificador do lead ou telefone é obrigatório.');
  }

  const tail = cleanPhone.slice(-8);
  const all = await listLeadAiConfigsForUser(uid);
  const existing =
    all.find((c) => cleanLeadId && c.leadId === cleanLeadId) ||
    all.find((c) => {
      if (!cleanPhone) return false;
      const cp = normalizeDigitsForMatch(c.phone);
      return cp === cleanPhone || (tail.length >= 8 && cp.endsWith(tail));
    }) ||
    null;

  const toNum = (v: unknown, fallback: number) => {
    if (v === undefined || v === null || v === '') return fallback;
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  };

  if (existing) {
    const mergedStrategy = {
      ...DEFAULT_CLOSING_STRATEGY,
      ...(existing.closingStrategy || {}),
      ...(data.closingStrategy || {}),
    };
    const [updated] = await db
      .update(leadAiConfigs)
      .set({
        leadId: cleanLeadId || existing.leadId,
        phone: cleanPhone || existing.phone,
        interestedService: (data.interestedService ?? existing.interestedService).slice(0, 200),
        standardPrice: toNum(data.standardPrice, Number(existing.standardPrice || 0)),
        minAuthorizedBudget: toNum(
          data.minAuthorizedBudget,
          Number(existing.minAuthorizedBudget || 0)
        ),
        maxAuthorizedBudget: toNum(
          data.maxAuthorizedBudget,
          Number(existing.maxAuthorizedBudget || 0)
        ),
        maxDiscountPercent: Math.min(
          100,
          toNum(data.maxDiscountPercent, Number(existing.maxDiscountPercent || 0))
        ),
        authorizedPaymentTerms: (
          data.authorizedPaymentTerms ?? existing.authorizedPaymentTerms
        ).slice(0, 400),
        installmentLimit: (data.installmentLimit ?? existing.installmentLimit).slice(0, 200),
        allowNegotiation:
          data.allowNegotiation !== undefined ? Boolean(data.allowNegotiation) : existing.allowNegotiation,
        requireHumanApprovalForDiscount:
          data.requireHumanApprovalForDiscount !== undefined
            ? Boolean(data.requireHumanApprovalForDiscount)
            : existing.requireHumanApprovalForDiscount,
        commercialNotes: (data.commercialNotes ?? existing.commercialNotes).slice(0, 1500),
        closingStrategy: mergedStrategy,
        updatedBy: (data.updatedBy || existing.updatedBy || '').slice(0, 140),
        updatedAt: new Date(),
      })
      .where(and(eq(leadAiConfigs.id, existing.id), eq(leadAiConfigs.ownerUid, uid)))
      .returning();
    return updated;
  }

  const id = makeId('lcfg');
  const mergedStrategy = {
    ...DEFAULT_CLOSING_STRATEGY,
    ...(data.closingStrategy || {}),
  };
  const [inserted] = await db
    .insert(leadAiConfigs)
    .values({
      id,
      ownerUid: uid,
      leadId: cleanLeadId,
      phone: cleanPhone,
      interestedService: (data.interestedService || 'Site Profissional').slice(0, 200),
      standardPrice: toNum(data.standardPrice, 0),
      minAuthorizedBudget: toNum(data.minAuthorizedBudget, 0),
      maxAuthorizedBudget: toNum(data.maxAuthorizedBudget, 0),
      maxDiscountPercent: Math.min(100, toNum(data.maxDiscountPercent, 0)),
      authorizedPaymentTerms: (data.authorizedPaymentTerms || 'PIX ou Cartão').slice(0, 400),
      installmentLimit: (data.installmentLimit || 'Até 3x sem juros').slice(0, 200),
      allowNegotiation: Boolean(data.allowNegotiation),
      requireHumanApprovalForDiscount:
        data.requireHumanApprovalForDiscount !== undefined
          ? Boolean(data.requireHumanApprovalForDiscount)
          : true,
      commercialNotes: (data.commercialNotes || '').slice(0, 1500),
      closingStrategy: mergedStrategy,
      updatedBy: (data.updatedBy || '').slice(0, 140),
    })
    .returning();
  return inserted;
}

export async function createLeadDecisionLogForUser(
  uid: string,
  data: {
    leadId?: string;
    sessionId?: string;
    phone?: string;
    noticeId?: string;
    eventType: string;
    title: string;
    description?: string;
    actorUid?: string;
    actorName?: string;
    metadata?: Record<string, unknown>;
  }
) {
  const id = makeId('ldec');
  const [inserted] = await db
    .insert(leadDecisionLogs)
    .values({
      id,
      ownerUid: uid,
      leadId: (data.leadId || '').slice(0, 128),
      sessionId: (data.sessionId || '').slice(0, 128),
      phone: normalizeDigitsForMatch(data.phone || '').slice(0, 32),
      noticeId: (data.noticeId || '').slice(0, 128),
      eventType: data.eventType.slice(0, 80),
      title: data.title.slice(0, 200),
      description: (data.description || '').slice(0, 1500),
      actorUid: (data.actorUid || '').slice(0, 128),
      actorName: (data.actorName || '').slice(0, 140),
      metadata: data.metadata || {},
    })
    .returning();
  return inserted;
}

export async function listLeadDecisionLogsForUser(
  uid: string,
  options?: { leadId?: string; phone?: string; limit?: number }
) {
  const rows = await db
    .select()
    .from(leadDecisionLogs)
    .where(eq(leadDecisionLogs.ownerUid, uid))
    .orderBy(desc(leadDecisionLogs.createdAt));

  const targetLeadId = (options?.leadId || '').trim();
  const targetPhone = normalizeDigitsForMatch(options?.phone || '');
  const tail = targetPhone.slice(-8);

  const filtered = rows.filter((row) => {
    if (!targetLeadId && !targetPhone) return true;
    if (targetLeadId && row.leadId === targetLeadId) return true;
    if (targetPhone) {
      const rp = normalizeDigitsForMatch(row.phone);
      return rp === targetPhone || (tail.length >= 8 && rp.endsWith(tail));
    }
    return false;
  });

  return filtered.slice(0, options?.limit || 100);
}

export async function recordAIAgentErrorForUser(
  uid: string,
  params: {
    sessionId?: string;
    campaignId?: string;
    agentId?: string;
    instanceId?: string;
    phone?: string;
    errorType: string;
    errorMessage: string;
  }
) {
  try {
    const id = makeId('aierr');
    const [inserted] = await db
      .insert(aiAgentErrorLogs)
      .values({
        id,
        ownerUid: uid,
        sessionId: params.sessionId || '',
        campaignId: params.campaignId || '',
        agentId: params.agentId || '',
        instanceId: params.instanceId || '',
        phone: (params.phone || '').slice(0, 32),
        errorType: params.errorType.slice(0, 60),
        errorMessage: params.errorMessage.slice(0, 600),
      })
      .returning();
    return inserted;
  } catch (err) {
    console.error('Failed to record AI error log:', err);
    return null;
  }
}

export async function listAIAgentErrorsForUser(uid: string) {
  return db
    .select()
    .from(aiAgentErrorLogs)
    .where(eq(aiAgentErrorLogs.ownerUid, uid))
    .orderBy(desc(aiAgentErrorLogs.createdAt));
}

export async function listRespondedContactsForUser(uid: string) {
  const [allLeads, allMsgs, allCampaigns, allSessions] = await Promise.all([
    db.select().from(leads).where(eq(leads.ownerUid, uid)),
    db.select().from(messageLogs).where(eq(messageLogs.ownerUid, uid)).orderBy(desc(messageLogs.createdAt)),
    db.select().from(campaigns).where(eq(campaigns.ownerUid, uid)).orderBy(desc(campaigns.createdAt)),
    db.select().from(aiLeadSessions).where(eq(aiLeadSessions.ownerUid, uid)),
  ]);

  const campaignMap = new Map(allCampaigns.map((c) => [c.id, c]));

  type Candidate = {
    phone: string;
    leadId: string;
    leadName: string;
    companyName: string;
    businessSegment: string;
    instanceId: string;
    campaignId: string;
    campaignName: string;
    needsReplyNow: boolean;
    existingSessionId: string;
    existingSessionStatus: string;
  };

  const byKey = new Map<string, Candidate>();

  const findSessionForPhone = (targetDigits: string) => {
    const tail = targetDigits.slice(-8);
    return (
      allSessions.find((s) => {
        const sp = normalizeDigitsForMatch(s.phone);
        return sp === targetDigits || (tail.length >= 8 && sp.endsWith(tail));
      }) || null
    );
  };

  const findLeadForPhone = (targetDigits: string, fallbackLeadId?: string) => {
    const tail = targetDigits.slice(-8);
    return (
      allLeads.find((l) => {
        if (fallbackLeadId && l.id === fallbackLeadId) return true;
        const lp = normalizeDigitsForMatch(l.phone);
        return lp === targetDigits || (tail.length >= 8 && lp.endsWith(tail));
      }) || null
    );
  };

  // Group all messages chronologically (allMsgs is desc, so first seen per phone is latest)
  const latestMsgByKey = new Map<string, typeof allMsgs[number]>();
  const inboundPhones = new Set<string>();
  const sampleMsgByKey = new Map<string, typeof allMsgs[number]>();

  for (const m of allMsgs) {
    const digits = normalizeDigitsForMatch(m.phone);
    if (!digits || digits.length < 8) continue;
    const key = digits.length >= 8 ? digits.slice(-8) : digits;
    if (!latestMsgByKey.has(key)) {
      latestMsgByKey.set(key, m);
    }
    if (m.direction === 'inbound') {
      inboundPhones.add(key);
      if (!sampleMsgByKey.has(key)) {
        sampleMsgByKey.set(key, m);
      }
    }
  }

  for (const key of inboundPhones) {
    const inboundSample = sampleMsgByKey.get(key)!;
    const latestMsg = latestMsgByKey.get(key)!;
    const matchedLead = findLeadForPhone(
      normalizeDigitsForMatch(inboundSample.phone),
      inboundSample.leadId
    );
    const preferredPhone = matchedLead
      ? normalizeDigitsForMatch(matchedLead.phone)
      : normalizeDigitsForMatch(inboundSample.phone);
    const sess = findSessionForPhone(preferredPhone);
    const camp =
      (inboundSample.campaignId && campaignMap.get(inboundSample.campaignId)) ||
      (sess?.campaignId && campaignMap.get(sess.campaignId)) ||
      null;

    byKey.set(key, {
      phone: preferredPhone,
      leadId: matchedLead?.id || inboundSample.leadId || 'direct_inbound',
      leadName: matchedLead?.name || inboundSample.leadName || preferredPhone,
      companyName: matchedLead?.company || matchedLead?.name || inboundSample.leadName || preferredPhone,
      businessSegment: matchedLead?.role || '',
      instanceId: inboundSample.instanceId || sess?.instanceId || '',
      campaignId: camp?.id || '',
      campaignName: camp?.name || 'Atendimento Pós-Resposta',
      needsReplyNow: latestMsg.direction === 'inbound',
      existingSessionId: sess?.id || '',
      existingSessionStatus: sess?.status || '',
    });
  }

  // Also include leads marked stage === 'respondeu' even if inbound message wasn't in logs yet
  for (const lead of allLeads) {
    if (lead.stage !== 'respondeu') continue;
    const digits = normalizeDigitsForMatch(lead.phone);
    if (!digits || digits.length < 8) continue;
    const key = digits.slice(-8);
    if (byKey.has(key)) continue;

    const sess = findSessionForPhone(digits);
    const latestMsg = latestMsgByKey.get(key);
    const camp =
      (latestMsg?.campaignId && campaignMap.get(latestMsg.campaignId)) ||
      (sess?.campaignId && campaignMap.get(sess.campaignId)) ||
      null;

    byKey.set(key, {
      phone: digits,
      leadId: lead.id,
      leadName: lead.name,
      companyName: lead.company || lead.name,
      businessSegment: lead.role || '',
      instanceId: latestMsg?.instanceId || sess?.instanceId || '',
      campaignId: camp?.id || '',
      campaignName: camp?.name || 'Leads que Responderam',
      needsReplyNow: !latestMsg || latestMsg.direction === 'inbound',
      existingSessionId: sess?.id || '',
      existingSessionStatus: sess?.status || '',
    });
  }

  return Array.from(byKey.values());
}

// =========================================================================
// NEXORA Controlled Dispatch Queue & Account Protection Helpers
// =========================================================================

export async function updateCampaignControlStateForUser(
  uid: string,
  campaignId: string,
  patch: Partial<{
    status: string;
    pauseReason: string;
    accountHealthStatus: string;
    consecutiveFailures: number;
    avgIntervalSec: number;
    sentCount: number;
    deliveredCount: number;
    pendingCount: number;
    skippedCount: number;
    failedCount: number;
    totalLeads: number;
    intervalMode: string;
    intervalPreset: string;
    minDelaySec: number;
    maxDelaySec: number;
    batchSize: number;
    batchPauseSec: number;
    startedAt: Date | null;
    pausedAt: Date | null;
    completedAt: Date | null;
  }>
) {
  try {
    const updateValues: Partial<typeof campaigns.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (patch.status !== undefined) updateValues.status = patch.status;
    if (patch.pauseReason !== undefined) updateValues.pauseReason = patch.pauseReason.slice(0, 400);
    if (patch.accountHealthStatus !== undefined) {
      updateValues.accountHealthStatus = patch.accountHealthStatus;
    }
    if (patch.consecutiveFailures !== undefined) {
      updateValues.consecutiveFailures = Math.max(0, patch.consecutiveFailures);
    }
    if (patch.avgIntervalSec !== undefined) {
      updateValues.avgIntervalSec = Math.max(0, Math.round(patch.avgIntervalSec));
    }
    if (patch.sentCount !== undefined) updateValues.sentCount = Math.max(0, patch.sentCount);
    if (patch.deliveredCount !== undefined) {
      updateValues.deliveredCount = Math.max(0, patch.deliveredCount);
    }
    if (patch.pendingCount !== undefined) updateValues.pendingCount = Math.max(0, patch.pendingCount);
    if (patch.skippedCount !== undefined) updateValues.skippedCount = Math.max(0, patch.skippedCount);
    if (patch.failedCount !== undefined) updateValues.failedCount = Math.max(0, patch.failedCount);
    if (patch.totalLeads !== undefined) updateValues.totalLeads = Math.max(0, patch.totalLeads);
    if (patch.intervalMode !== undefined) {
      updateValues.intervalMode = patch.intervalMode === 'fixed' ? 'fixed' : 'variable';
    }
    if (patch.intervalPreset !== undefined) {
      updateValues.intervalPreset = patch.intervalPreset.slice(0, 24);
    }
    if (patch.minDelaySec !== undefined) {
      updateValues.minDelaySec = Math.min(3600, Math.max(5, Math.round(patch.minDelaySec)));
    }
    if (patch.maxDelaySec !== undefined) {
      updateValues.maxDelaySec = Math.min(7200, Math.max(5, Math.round(patch.maxDelaySec)));
    }
    if (patch.batchSize !== undefined) {
      updateValues.batchSize = Math.min(500, Math.max(0, Math.round(patch.batchSize)));
    }
    if (patch.batchPauseSec !== undefined) {
      updateValues.batchPauseSec = Math.min(1800, Math.max(0, Math.round(patch.batchPauseSec)));
    }
    if (patch.startedAt !== undefined) updateValues.startedAt = patch.startedAt;
    if (patch.pausedAt !== undefined) updateValues.pausedAt = patch.pausedAt;
    if (patch.completedAt !== undefined) updateValues.completedAt = patch.completedAt;

    const [updated] = await db
      .update(campaigns)
      .set(updateValues)
      .where(and(eq(campaigns.id, campaignId), eq(campaigns.ownerUid, uid)))
      .returning();

    return updated || null;
  } catch (error) {
    console.error('Database query failed in updateCampaignControlStateForUser:', error);
    throw new Error('Erro ao atualizar estado da campanha.', { cause: error });
  }
}

export async function isPhoneOptedOutOrDiscarded(
  ownerUid: string,
  phoneDigits: string
): Promise<{ blocked: boolean; reason?: string }> {
  const clean = normalizeDigitsForMatch(phoneDigits);
  if (!clean) return { blocked: true, reason: 'Telefone inválido.' };
  const suffix = clean.slice(-8);

  try {
    const [sessions, allLeads] = await Promise.all([
      db.select().from(aiLeadSessions).where(eq(aiLeadSessions.ownerUid, ownerUid)),
      db.select().from(leads).where(eq(leads.ownerUid, ownerUid)),
    ]);

    const optedSession = sessions.find(
      (s) =>
        s.status === 'opted_out' &&
        (normalizeDigitsForMatch(s.phone) === clean ||
          (suffix.length === 8 && normalizeDigitsForMatch(s.phone).endsWith(suffix)))
    );
    if (optedSession) {
      return { blocked: true, reason: 'Contato solicitou descadastramento.' };
    }

    const discardedLead = allLeads.find(
      (l) =>
        l.stage === 'descartado' &&
        (normalizeDigitsForMatch(l.phone) === clean ||
          (suffix.length === 8 && normalizeDigitsForMatch(l.phone).endsWith(suffix)))
    );
    if (discardedLead) {
      return { blocked: true, reason: 'Lead descartado ou descadastrado.' };
    }

    return { blocked: false };
  } catch {
    return { blocked: false };
  }
}

export async function buildOrRefreshCampaignQueueForUser(uid: string, campaignId: string) {
  const campaign = await getCampaignByIdForUser(uid, campaignId);
  if (!campaign) return null;

  const [allLeads, existingQueue, allSessions] = await Promise.all([
    db.select().from(leads).where(eq(leads.ownerUid, uid)),
    db
      .select()
      .from(campaignQueueItems)
      .where(and(eq(campaignQueueItems.ownerUid, uid), eq(campaignQueueItems.campaignId, campaignId)))
      .orderBy(asc(campaignQueueItems.position)),
    db.select().from(aiLeadSessions).where(eq(aiLeadSessions.ownerUid, uid)),
  ]);

  // Reset any stale 'processing' items from an abrupt crash back to 'pending'
  const staleProcessingIds = existingQueue
    .filter((q) => q.status === 'processing')
    .map((q) => q.id);
  if (staleProcessingIds.length > 0) {
    await db
      .update(campaignQueueItems)
      .set({ status: 'pending', updatedAt: new Date() })
      .where(inArray(campaignQueueItems.id, staleProcessingIds));
  }

  const optedOutSuffixes = new Set(
    allSessions
      .filter((s) => s.status === 'opted_out')
      .map((s) => normalizeDigitsForMatch(s.phone).slice(-8))
      .filter((s) => s.length === 8)
  );

  // Deduplication set from already queued items (by last 8 digits / dedupKey)
  const seenPhones = new Set<string>();
  for (const item of existingQueue) {
    const clean = normalizeDigitsForMatch(item.phone);
    if (clean.length >= 8) seenPhones.add(clean.slice(-8));
    seenPhones.add(item.dedupKey);
  }

  // Filter target audience excluding discarded and opted-out leads (and honoring targetNiche if specified)
  const targetLeads = allLeads.filter((l) => {
    if (l.stage === 'descartado') return false;
    if (campaign.targetStage !== 'todos' && l.stage !== campaign.targetStage) return false;
    if (campaign.targetNiche && (l.niche || 'Geral') !== campaign.targetNiche) return false;
    const digits = normalizeDigitsForMatch(l.phone);
    if (digits.length < 8) return false;
    if (optedOutSuffixes.has(digits.slice(-8))) return false;
    return true;
  });

  // Order or deterministic shuffle
  const orderedLeads = [...targetLeads];
  if (campaign.shuffleLeads !== false) {
    for (let i = orderedLeads.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [orderedLeads[i], orderedLeads[j]] = [orderedLeads[j], orderedLeads[i]];
    }
  }

  let nextPos = existingQueue.reduce((max, item) => Math.max(max, item.position), -1) + 1;
  const toInsert: Array<typeof campaignQueueItems.$inferInsert> = [];

  for (const lead of orderedLeads) {
    const clean = normalizeDigitsForMatch(lead.phone);
    const suffix = clean.slice(-8);
    const dedupKey = `${campaignId}:${suffix}`;
    if (seenPhones.has(suffix) || seenPhones.has(dedupKey)) {
      continue; // Duplicate identification: skip already queued/processed contact
    }
    seenPhones.add(suffix);
    seenPhones.add(dedupKey);

    toInsert.push({
      id: makeId(`qi_${nextPos}`),
      ownerUid: uid,
      campaignId,
      leadId: lead.id,
      leadName: lead.name.slice(0, 120),
      phone: clean.slice(0, 32),
      dedupKey,
      instanceId: campaign.instanceId,
      position: nextPos++,
      renderedBody: '',
      status: 'pending',
      attempts: 0,
      lastError: '',
      externalMessageId: '',
      intervalAppliedSec: 0,
    });
  }

  for (let start = 0; start < toInsert.length; start += 200) {
    const chunk = toInsert.slice(start, start + 200);
    await db.insert(campaignQueueItems).values(chunk);
  }

  const updatedCampaign = await recalculateCampaignCountersFromQueue(campaignId);
  return updatedCampaign || campaign;
}

export async function getNextPendingQueueItem(campaignId: string) {
  try {
    const rows = await db
      .select()
      .from(campaignQueueItems)
      .where(
        and(
          eq(campaignQueueItems.campaignId, campaignId),
          eq(campaignQueueItems.status, 'pending')
        )
      )
      .orderBy(asc(campaignQueueItems.position))
      .limit(1);
    return rows[0] || null;
  } catch (error) {
    console.error('Database query failed in getNextPendingQueueItem:', error);
    return null;
  }
}

export async function updateCampaignQueueItem(
  itemId: string,
  patch: Partial<{
    status: string;
    attempts: number;
    lastError: string;
    externalMessageId: string;
    instanceId: string;
    templateId: string;
    templateName: string;
    templateCategory: string;
    renderedBody: string;
    intervalAppliedSec: number;
    scheduledAfter: Date | null;
    processedAt: Date | null;
    deliveredAt: Date | null;
  }>
) {
  try {
    const updateValues: Partial<typeof campaignQueueItems.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (patch.status !== undefined) updateValues.status = patch.status;
    if (patch.attempts !== undefined) updateValues.attempts = patch.attempts;
    if (patch.lastError !== undefined) updateValues.lastError = patch.lastError.slice(0, 400);
    if (patch.externalMessageId !== undefined) {
      updateValues.externalMessageId = patch.externalMessageId.slice(0, 160);
    }
    if (patch.instanceId !== undefined) updateValues.instanceId = patch.instanceId.slice(0, 128);
    if (patch.templateId !== undefined) updateValues.templateId = patch.templateId.slice(0, 128);
    if (patch.templateName !== undefined) {
      updateValues.templateName = patch.templateName.slice(0, 160);
    }
    if (patch.templateCategory !== undefined) {
      updateValues.templateCategory = patch.templateCategory.slice(0, 100);
    }
    if (patch.renderedBody !== undefined) {
      updateValues.renderedBody = patch.renderedBody.slice(0, 2500);
    }
    if (patch.intervalAppliedSec !== undefined) {
      updateValues.intervalAppliedSec = Math.max(0, Math.round(patch.intervalAppliedSec));
    }
    if (patch.scheduledAfter !== undefined) updateValues.scheduledAfter = patch.scheduledAfter;
    if (patch.processedAt !== undefined) updateValues.processedAt = patch.processedAt;
    if (patch.deliveredAt !== undefined) updateValues.deliveredAt = patch.deliveredAt;

    const [updated] = await db
      .update(campaignQueueItems)
      .set(updateValues)
      .where(eq(campaignQueueItems.id, itemId))
      .returning();
    return updated || null;
  } catch (error) {
    console.error('Database query failed in updateCampaignQueueItem:', error);
    return null;
  }
}

export async function recalculateCampaignCountersFromQueue(campaignId: string) {
  try {
    const items = await db
      .select()
      .from(campaignQueueItems)
      .where(eq(campaignQueueItems.campaignId, campaignId))
      .orderBy(asc(campaignQueueItems.position));

    let sentCount = 0;
    let deliveredCount = 0;
    let pendingCount = 0;
    let skippedCount = 0;
    let failedCount = 0;

    const sentTimestamps: number[] = [];

    for (const item of items) {
      if (item.status === 'sent' || item.status === 'delivered') {
        sentCount += 1;
        if (item.status === 'delivered') deliveredCount += 1;
        if (item.processedAt) {
          sentTimestamps.push(new Date(item.processedAt).getTime());
        }
      } else if (item.status === 'pending' || item.status === 'processing') {
        pendingCount += 1;
      } else if (
        item.status === 'skipped_replied' ||
        item.status === 'skipped_optout' ||
        item.status === 'skipped_duplicate'
      ) {
        skippedCount += 1;
      } else if (item.status === 'failed') {
        failedCount += 1;
      }
    }

    let avgIntervalSec = 0;
    if (sentTimestamps.length >= 2) {
      sentTimestamps.sort((a, b) => a - b);
      let gapSumMs = 0;
      for (let i = 1; i < sentTimestamps.length; i++) {
        gapSumMs += Math.max(0, sentTimestamps[i] - sentTimestamps[i - 1]);
      }
      avgIntervalSec = Math.round(gapSumMs / (sentTimestamps.length - 1) / 1000);
    } else if (items.some((i) => i.intervalAppliedSec > 0)) {
      const applied = items.filter((i) => i.intervalAppliedSec > 0).map((i) => i.intervalAppliedSec);
      avgIntervalSec = Math.round(applied.reduce((a, b) => a + b, 0) / applied.length);
    }

    const totalLeads = items.filter((i) => i.status !== 'cancelled').length;

    const [updated] = await db
      .update(campaigns)
      .set({
        totalLeads,
        sentCount,
        deliveredCount,
        pendingCount,
        skippedCount,
        failedCount,
        avgIntervalSec,
        updatedAt: new Date(),
      })
      .where(eq(campaigns.id, campaignId))
      .returning();

    return updated || null;
  } catch (error) {
    console.error('Database query failed in recalculateCampaignCountersFromQueue:', error);
    return null;
  }
}

export async function listCampaignQueueItemsForUser(
  uid: string,
  campaignId: string,
  limit = 150
) {
  try {
    return await db
      .select()
      .from(campaignQueueItems)
      .where(and(eq(campaignQueueItems.ownerUid, uid), eq(campaignQueueItems.campaignId, campaignId)))
      .orderBy(asc(campaignQueueItems.position))
      .limit(limit);
  } catch (error) {
    console.error('Database query failed in listCampaignQueueItemsForUser:', error);
    return [];
  }
}

export async function cancelPendingQueueItemsForCampaign(
  uid: string,
  campaignId: string,
  reason = 'Campanha cancelada pelo operador.'
) {
  try {
    await db
      .update(campaignQueueItems)
      .set({
        status: 'cancelled',
        lastError: reason.slice(0, 300),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(campaignQueueItems.ownerUid, uid),
          eq(campaignQueueItems.campaignId, campaignId),
          inArray(campaignQueueItems.status, ['pending', 'processing'])
        )
      );

    await updateCampaignControlStateForUser(uid, campaignId, {
      status: 'cancelada',
      pauseReason: reason,
      pendingCount: 0,
      pausedAt: new Date(),
    });

    return await recalculateCampaignCountersFromQueue(campaignId);
  } catch (error) {
    console.error('Database query failed in cancelPendingQueueItemsForCampaign:', error);
    throw new Error('Erro ao cancelar fila da campanha.', { cause: error });
  }
}

export async function skipPendingQueueItemsForPhone(
  ownerUid: string,
  phoneDigits: string,
  reasonStatus: 'skipped_replied' | 'skipped_optout',
  reasonText: string
): Promise<number> {
  const clean = normalizeDigitsForMatch(phoneDigits);
  const suffix = clean.slice(-8);
  if (suffix.length < 8) return 0;

  try {
    const pendingRows = await db
      .select()
      .from(campaignQueueItems)
      .where(
        and(
          eq(campaignQueueItems.ownerUid, ownerUid),
          inArray(campaignQueueItems.status, ['pending'])
        )
      );

    const matching = pendingRows.filter((row) => {
      const rowClean = normalizeDigitsForMatch(row.phone);
      return rowClean === clean || rowClean.endsWith(suffix);
    });

    if (matching.length === 0) return 0;

    const matchIds = matching.map((m) => m.id);
    await db
      .update(campaignQueueItems)
      .set({
        status: reasonStatus,
        lastError: reasonText.slice(0, 300),
        processedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(inArray(campaignQueueItems.id, matchIds));

    const affectedCampaignIds = Array.from(new Set(matching.map((m) => m.campaignId)));
    for (const cId of affectedCampaignIds) {
      await recalculateCampaignCountersFromQueue(cId);
    }

    return matching.length;
  } catch (error) {
    console.error('Database query failed in skipPendingQueueItemsForPhone:', error);
    return 0;
  }
}

export async function markMessageDeliveredByExternalId(externalId: string): Promise<void> {
  const cleanExt = (externalId || '').trim();
  if (!cleanExt) return;

  try {
    await db
      .update(messageLogs)
      .set({ status: 'delivered' })
      .where(and(eq(messageLogs.externalId, cleanExt), eq(messageLogs.status, 'sent')));

    const queueMatches = await db
      .select()
      .from(campaignQueueItems)
      .where(eq(campaignQueueItems.externalMessageId, cleanExt));

    const updatedCampaignIds = new Set<string>();
    for (const item of queueMatches) {
      if (item.status === 'sent') {
        await db
          .update(campaignQueueItems)
          .set({
            status: 'delivered',
            deliveredAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(campaignQueueItems.id, item.id));
        updatedCampaignIds.add(item.campaignId);
      }
    }

    for (const cId of updatedCampaignIds) {
      await recalculateCampaignCountersFromQueue(cId);
    }
  } catch (error) {
    console.error('Database query failed in markMessageDeliveredByExternalId:', error);
  }
}

export async function listRunningCampaignsForRecovery() {
  try {
    return await db
      .select()
      .from(campaigns)
      .where(eq(campaigns.status, 'em_execucao'));
  } catch (error) {
    console.error('Database query failed in listRunningCampaignsForRecovery:', error);
    return [];
  }
}

export async function getCampaignQueueItemById(itemId: string) {
  try {
    const rows = await db
      .select()
      .from(campaignQueueItems)
      .where(eq(campaignQueueItems.id, itemId));
    return rows[0] || null;
  } catch {
    return null;
  }
}

export async function getCampaignByIdUnscoped(campaignId: string) {
  try {
    const rows = await db
      .select()
      .from(campaigns)
      .where(eq(campaigns.id, campaignId));
    return rows[0] || null;
  } catch {
    return null;
  }
}

export async function getUserSummaryByUid(uid: string) {
  try {
    const rows = await db.select().from(users).where(eq(users.uid, uid));
    return rows[0] || null;
  } catch {
    return null;
  }
}

// =========================================================================
// NEXORA Message Templates Library & Real-Data Conversion Intelligence
// =========================================================================

export async function ensureDefaultTemplatesForUser(uid: string) {
  try {
    const [{ total }] = await db
      .select({ total: count() })
      .from(messageTemplates)
      .where(eq(messageTemplates.ownerUid, uid));

    if (Number(total) > 0) return;

    const now = new Date();
    const rows: Array<typeof messageTemplates.$inferInsert> = SEED_MESSAGE_TEMPLATES.map(
      (tpl, idx) => ({
        id: makeId(`tpl_seed_${idx}`),
        ownerUid: uid,
        name: tpl.name.slice(0, 140),
        category: tpl.category,
        body: tpl.body.slice(0, 2000),
        commercialGoal: tpl.commercialGoal.slice(0, 300),
        variables: tpl.variables,
        isFavorite: idx < 3,
        isDefault: true,
        status: 'active',
        aiGenerated: false,
        aiRationale: '',
        createdAt: now,
        updatedAt: now,
      })
    );

    for (let start = 0; start < rows.length; start += 50) {
      await db.insert(messageTemplates).values(rows.slice(start, start + 50));
    }
  } catch (error) {
    console.error('Database query failed in ensureDefaultTemplatesForUser:', error);
  }
}

export async function listMessageTemplatesForUser(uid: string) {
  await ensureDefaultTemplatesForUser(uid);
  return db
    .select()
    .from(messageTemplates)
    .where(eq(messageTemplates.ownerUid, uid))
    .orderBy(desc(messageTemplates.isFavorite), desc(messageTemplates.updatedAt));
}

export async function getMessageTemplateByIdForUser(uid: string, templateId: string) {
  const rows = await db
    .select()
    .from(messageTemplates)
    .where(and(eq(messageTemplates.id, templateId), eq(messageTemplates.ownerUid, uid)));
  return rows[0] || null;
}

export async function createMessageTemplateForUser(
  uid: string,
  data: {
    name: string;
    category: string;
    body: string;
    commercialGoal?: string;
    isFavorite?: boolean;
    status?: 'active' | 'pending_approval' | 'archived';
    aiGenerated?: boolean;
    aiRationale?: string;
  }
) {
  const cleanName = (data.name || '').trim().slice(0, 140);
  const cleanCategory = (data.category || '').trim().slice(0, 100);
  const cleanBody = (data.body || '').trim().slice(0, 2000);
  if (cleanName.length < 2 || cleanBody.length < 5) {
    throw new BadRequestError('Nome e texto da mensagem são obrigatórios.');
  }

  const variables = extractTemplateVariables(cleanBody);
  const validStatus =
    data.status === 'pending_approval' || data.status === 'archived'
      ? data.status
      : 'active';

  const [inserted] = await db
    .insert(messageTemplates)
    .values({
      id: makeId('tpl'),
      ownerUid: uid,
      name: cleanName,
      category: cleanCategory || 'Abordagem inicial',
      body: cleanBody,
      commercialGoal: (data.commercialGoal || '').trim().slice(0, 300),
      variables,
      isFavorite: Boolean(data.isFavorite),
      isDefault: false,
      status: validStatus,
      aiGenerated: Boolean(data.aiGenerated),
      aiRationale: (data.aiRationale || '').trim().slice(0, 500),
    })
    .returning();

  return inserted;
}

export async function updateMessageTemplateForUser(
  uid: string,
  templateId: string,
  patch: Partial<{
    name: string;
    category: string;
    body: string;
    commercialGoal: string;
    isFavorite: boolean;
    status: 'active' | 'pending_approval' | 'archived';
  }>
) {
  const existing = await getMessageTemplateByIdForUser(uid, templateId);
  if (!existing) return null;

  const updateValues: Partial<typeof messageTemplates.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (patch.name !== undefined && patch.name.trim()) {
    updateValues.name = patch.name.trim().slice(0, 140);
  }
  if (patch.category !== undefined && patch.category.trim()) {
    updateValues.category = patch.category.trim().slice(0, 100);
  }
  if (patch.body !== undefined && patch.body.trim()) {
    const cleanBody = patch.body.trim().slice(0, 2000);
    updateValues.body = cleanBody;
    updateValues.variables = extractTemplateVariables(cleanBody);
  }
  if (patch.commercialGoal !== undefined) {
    updateValues.commercialGoal = patch.commercialGoal.trim().slice(0, 300);
  }
  if (patch.isFavorite !== undefined) {
    updateValues.isFavorite = Boolean(patch.isFavorite);
  }
  if (patch.status !== undefined) {
    updateValues.status = patch.status;
  }

  const [updated] = await db
    .update(messageTemplates)
    .set(updateValues)
    .where(and(eq(messageTemplates.id, templateId), eq(messageTemplates.ownerUid, uid)))
    .returning();
  return updated || null;
}

export async function duplicateMessageTemplateForUser(uid: string, templateId: string) {
  const existing = await getMessageTemplateByIdForUser(uid, templateId);
  if (!existing) return null;

  return createMessageTemplateForUser(uid, {
    name: `${existing.name.slice(0, 125)} (Cópia)`,
    category: existing.category,
    body: existing.body,
    commercialGoal: existing.commercialGoal,
    isFavorite: false,
    status: 'active',
  });
}

export async function approvePendingTemplateForUser(uid: string, templateId: string) {
  return updateMessageTemplateForUser(uid, templateId, { status: 'active' });
}

export async function deleteMessageTemplateForUser(uid: string, templateId: string) {
  await db
    .delete(messageTemplates)
    .where(and(eq(messageTemplates.id, templateId), eq(messageTemplates.ownerUid, uid)));
}

export async function resolveTemplatesForCampaign(
  uid: string,
  campaign: typeof campaigns.$inferSelect
): Promise<Array<{ id: string; name: string; category: string; body: string }>> {
  const mode = campaign.templateSelectionMode || 'custom';
  if (mode === 'custom') return [];

  const all = await listMessageTemplatesForUser(uid);
  const active = all.filter((t) => t.status === 'active');

  if (mode === 'category' && campaign.selectedTemplateCategory) {
    const matches = active.filter((t) => t.category === campaign.selectedTemplateCategory);
    if (matches.length > 0) {
      return matches.map((t) => ({ id: t.id, name: t.name, category: t.category, body: t.body }));
    }
  }

  const selectedIds = Array.isArray(campaign.selectedTemplateIds) ? campaign.selectedTemplateIds : [];
  if ((mode === 'single' || mode === 'multiple') && selectedIds.length > 0) {
    const selectedSet = new Set(selectedIds);
    const matches = active.filter((t) => selectedSet.has(t.id));
    if (matches.length > 0) {
      return matches.map((t) => ({ id: t.id, name: t.name, category: t.category, body: t.body }));
    }
  }

  return [];
}

export async function listPreviousTemplateIdsForPhone(
  uid: string,
  rawPhone: string
): Promise<Set<string>> {
  const target = normalizeDigitsForMatch(rawPhone);
  const tail = target.slice(-8);
  if (!target) return new Set();

  const rows = await db
    .select({
      phone: messageLogs.phone,
      templateId: messageLogs.templateId,
      direction: messageLogs.direction,
    })
    .from(messageLogs)
    .where(eq(messageLogs.ownerUid, uid));

  const used = new Set<string>();
  for (const r of rows) {
    if (r.direction !== 'outbound' || !r.templateId) continue;
    const rp = normalizeDigitsForMatch(r.phone);
    if (rp === target || (tail.length === 8 && rp.endsWith(tail))) {
      used.add(r.templateId);
    }
  }
  return used;
}

export async function findOriginOutboundMessageForPhone(
  uid: string,
  rawPhone: string,
  fallbackLeadId?: string
) {
  const target = normalizeDigitsForMatch(rawPhone);
  const tail = target.slice(-8);

  const recentMessages = await db
    .select()
    .from(messageLogs)
    .where(eq(messageLogs.ownerUid, uid))
    .orderBy(desc(messageLogs.createdAt));

  const outboundMatches = recentMessages.filter((m) => {
    if (m.direction !== 'outbound') return false;
    if (fallbackLeadId && !fallbackLeadId.startsWith('direct') && m.leadId === fallbackLeadId) {
      return true;
    }
    const mp = normalizeDigitsForMatch(m.phone);
    return (target.length >= 8 && mp === target) || (tail.length >= 8 && mp.endsWith(tail));
  });

  if (outboundMatches.length === 0) return null;
  const withTemplate = outboundMatches.find((m) => Boolean(m.templateId));
  return withTemplate || outboundMatches[0];
}

export interface TemplateAnalyticsFilters {
  dateFrom?: string;
  dateTo?: string;
  campaignId?: string;
  category?: string;
  templateId?: string;
  agentId?: string;
  segment?: string;
}

export function computeTemplateAnalyticsFromData(params: {
  templates: Array<typeof messageTemplates.$inferSelect>;
  messages: Array<typeof messageLogs.$inferSelect>;
  sessions: Array<typeof aiLeadSessions.$inferSelect>;
  leadsList: Array<typeof leads.$inferSelect>;
  campaignsList: Array<typeof campaigns.$inferSelect>;
  filters?: TemplateAnalyticsFilters;
}) {
  const { templates, messages, sessions, leadsList, campaignsList, filters } = params;

  const dateFromMs = filters?.dateFrom ? Date.parse(`${filters.dateFrom}T00:00:00.000Z`) : 0;
  const dateToMs = filters?.dateTo ? Date.parse(`${filters.dateTo}T23:59:59.999Z`) : 0;
  const filterCampaignId = filters?.campaignId || '';
  const filterCategory = filters?.category || '';
  const filterTemplateId = filters?.templateId || '';
  const filterAgentId = filters?.agentId || '';
  const filterSegment = (filters?.segment || '').trim().toLowerCase();

  const campaignMap = new Map(campaignsList.map((c) => [c.id, c]));
  const templateMap = new Map(templates.map((t) => [t.id, t]));

  const leadByPhone = new Map<string, typeof leadsList[number]>();
  const leadById = new Map<string, typeof leadsList[number]>();
  const segmentSet = new Set<string>();
  for (const lead of leadsList) {
    leadById.set(lead.id, lead);
    const tail = normalizeDigitsForMatch(lead.phone).slice(-8);
    if (tail.length === 8 && !leadByPhone.has(tail)) {
      leadByPhone.set(tail, lead);
    }
    if (lead.role && lead.role.trim()) {
      segmentSet.add(lead.role.trim());
    }
  }

  const sessionByPhone = new Map<string, typeof sessions[number]>();
  for (const s of sessions) {
    const tail = normalizeDigitsForMatch(s.phone).slice(-8);
    if (tail.length === 8 && !sessionByPhone.has(tail)) {
      sessionByPhone.set(tail, s);
    }
    if (s.businessSegment && s.businessSegment.trim()) {
      segmentSet.add(s.businessSegment.trim());
    }
  }

  // Sort messages chronologically (oldest -> newest) for accurate causal attribution
  const chronoMessages = [...messages].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );

  // Track latest outbound template per phone tail to attribute subsequent inbound replies accurately
  const latestOutboundByPhone = new Map<
    string,
    { templateId: string; templateName: string; templateCategory: string; campaignId: string }
  >();
  const phoneRepliedTemplates = new Set<string>(); // `${tail}:${templateId}` deduplication
  const phoneSentTemplates = new Set<string>(); // unique contacts contacted per template

  type Acc = {
    templateId: string;
    templateName: string;
    category: string;
    isFavorite: boolean;
    status: 'active' | 'pending_approval' | 'archived';
    sent: number;
    delivered: number;
    failed: number;
    replies: number;
    interestedPhones: Set<string>;
    proposalPhones: Set<string>;
    salePhones: Set<string>;
  };

  const tplAcc = new Map<string, Acc>();
  for (const tpl of templates) {
    if (filterCategory && tpl.category !== filterCategory) continue;
    if (filterTemplateId && tpl.id !== filterTemplateId) continue;
    tplAcc.set(tpl.id, {
      templateId: tpl.id,
      templateName: tpl.name,
      category: tpl.category,
      isFavorite: tpl.isFavorite,
      status: (tpl.status as 'active' | 'pending_approval' | 'archived') || 'active',
      sent: 0,
      delivered: 0,
      failed: 0,
      replies: 0,
      interestedPhones: new Set(),
      proposalPhones: new Set(),
      salePhones: new Set(),
    });
  }

  const campAcc = new Map<
    string,
    {
      campaignId: string;
      campaignName: string;
      sent: number;
      delivered: number;
      replies: number;
      interestedPhones: Set<string>;
      salePhones: Set<string>;
    }
  >();

  const phoneSegmentMatches = (tail: string, leadId: string): boolean => {
    if (!filterSegment) return true;
    const lead = (leadId && leadById.get(leadId)) || leadByPhone.get(tail);
    const sess = sessionByPhone.get(tail);
    const seg = (lead?.role || sess?.businessSegment || '').trim().toLowerCase();
    return seg === filterSegment;
  };

  const campaignAgentMatches = (campaignId: string, tail: string): boolean => {
    if (!filterAgentId) return true;
    const camp = campaignMap.get(campaignId);
    const sess = sessionByPhone.get(tail);
    return camp?.aiAgentId === filterAgentId || sess?.agentId === filterAgentId;
  };

  const seenOutboundLogIds = new Set<string>();

  for (const msg of chronoMessages) {
    const tail = normalizeDigitsForMatch(msg.phone).slice(-8);
    if (tail.length < 8) continue;

    const msgMs = new Date(msg.createdAt).getTime();
    const withinDate =
      (!dateFromMs || msgMs >= dateFromMs) && (!dateToMs || msgMs <= dateToMs);

    if (msg.direction === 'outbound') {
      if (!msg.templateId) continue;
      if (seenOutboundLogIds.has(msg.id)) continue;
      seenOutboundLogIds.add(msg.id);

      const tplMeta = templateMap.get(msg.templateId);
      const resolvedCat = tplMeta?.category || msg.templateCategory || 'Outros';
      const resolvedName = tplMeta?.name || msg.templateName || 'Modelo removido';

      latestOutboundByPhone.set(tail, {
        templateId: msg.templateId,
        templateName: resolvedName,
        templateCategory: resolvedCat,
        campaignId: msg.campaignId || '',
      });

      if (!withinDate) continue;
      if (filterCampaignId && msg.campaignId !== filterCampaignId) continue;
      if (filterCategory && resolvedCat !== filterCategory) continue;
      if (filterTemplateId && msg.templateId !== filterTemplateId) continue;
      if (!phoneSegmentMatches(tail, msg.leadId)) continue;
      if (!campaignAgentMatches(msg.campaignId, tail)) continue;

      if (!tplAcc.has(msg.templateId)) {
        tplAcc.set(msg.templateId, {
          templateId: msg.templateId,
          templateName: resolvedName,
          category: resolvedCat,
          isFavorite: Boolean(tplMeta?.isFavorite),
          status: (tplMeta?.status as 'active' | 'pending_approval' | 'archived') || 'active',
          sent: 0,
          delivered: 0,
          failed: 0,
          replies: 0,
          interestedPhones: new Set(),
          proposalPhones: new Set(),
          salePhones: new Set(),
        });
      }

      const acc = tplAcc.get(msg.templateId)!;
      if (msg.status === 'failed') {
        acc.failed += 1;
      } else {
        acc.sent += 1;
        phoneSentTemplates.add(`${tail}:${msg.templateId}`);
        if (msg.status === 'delivered') {
          acc.delivered += 1;
        }
      }

      if (msg.campaignId) {
        const cInfo = campaignMap.get(msg.campaignId);
        if (!campAcc.has(msg.campaignId)) {
          campAcc.set(msg.campaignId, {
            campaignId: msg.campaignId,
            campaignName: cInfo?.name || 'Campanha',
            sent: 0,
            delivered: 0,
            replies: 0,
            interestedPhones: new Set(),
            salePhones: new Set(),
          });
        }
        const cAcc = campAcc.get(msg.campaignId)!;
        if (msg.status !== 'failed') {
          cAcc.sent += 1;
          if (msg.status === 'delivered') cAcc.delivered += 1;
        }
      }
    } else if (msg.direction === 'inbound') {
      if (!withinDate) continue;
      const origin = latestOutboundByPhone.get(tail);
      if (!origin || !origin.templateId) continue;

      if (filterCampaignId && origin.campaignId !== filterCampaignId) continue;
      if (filterCategory && origin.templateCategory !== filterCategory) continue;
      if (filterTemplateId && origin.templateId !== filterTemplateId) continue;
      if (!phoneSegmentMatches(tail, msg.leadId)) continue;
      if (!campaignAgentMatches(origin.campaignId, tail)) continue;

      const dedupReplyKey = `${tail}:${origin.templateId}`;
      if (phoneRepliedTemplates.has(dedupReplyKey)) continue;
      phoneRepliedTemplates.add(dedupReplyKey);

      const acc = tplAcc.get(origin.templateId);
      if (acc) {
        acc.replies += 1;
      }
      if (origin.campaignId && campAcc.has(origin.campaignId)) {
        campAcc.get(origin.campaignId)!.replies += 1;
      }
    }
  }

  // Attribute Interest, Proposals & STRICT Confirmed Sales (saleCompleted === true ONLY) to origin template
  for (const key of phoneSentTemplates) {
    const [tail, tplId] = key.split(':');
    const acc = tplAcc.get(tplId);
    if (!acc) continue;

    const lead = leadByPhone.get(tail);
    const sess = sessionByPhone.get(tail);
    const isInterested =
      lead?.stage === 'respondeu' ||
      lead?.stage === 'qualificado' ||
      (sess &&
        sess.status !== 'opted_out' &&
        (sess.salesStage === 'interesse' ||
          sess.salesStage === 'proposta' ||
          sess.salesStage === 'fechamento' ||
          sess.salesStage === 'venda_concluida' ||
          sess.proposalSent ||
          sess.saleCompleted));

    if (isInterested) {
      acc.interestedPhones.add(tail);
      if (sess?.campaignId && campAcc.has(sess.campaignId)) {
        campAcc.get(sess.campaignId)!.interestedPhones.add(tail);
      }
    }
    if (sess?.proposalSent) {
      acc.proposalPhones.add(tail);
    }
    // Strict data rule: NEVER count a reply as a sale. ONLY when saleCompleted is true!
    if (sess?.saleCompleted === true) {
      acc.salePhones.add(tail);
      if (sess.campaignId && campAcc.has(sess.campaignId)) {
        campAcc.get(sess.campaignId)!.salePhones.add(tail);
      }
    }
  }

  const pct = (num: number, den: number) =>
    den > 0 ? Math.round((num / den) * 1000) / 10 : 0;

  const byTemplate = Array.from(tplAcc.values()).map((acc) => {
    const totalAttempts = acc.sent + acc.failed;
    const interested = Math.max(acc.interestedPhones.size, acc.replies > 0 && acc.interestedPhones.size === 0 ? 0 : acc.interestedPhones.size);
    const proposals = acc.proposalPhones.size;
    const sales = acc.salePhones.size;
    return {
      templateId: acc.templateId,
      templateName: acc.templateName,
      category: acc.category,
      isFavorite: acc.isFavorite,
      status: acc.status,
      sent: acc.sent,
      delivered: acc.delivered,
      failed: acc.failed,
      replies: acc.replies,
      interested,
      proposals,
      sales,
      replyRate: pct(acc.replies, acc.sent),
      interestRate: pct(interested, acc.sent),
      conversionRate: pct(sales, acc.sent),
      errorRate: pct(acc.failed, totalAttempts),
    };
  });

  // Aggregate by Category
  const catMap = new Map<
    string,
    { sent: number; delivered: number; replies: number; interested: number; sales: number }
  >();
  for (const row of byTemplate) {
    if (!catMap.has(row.category)) {
      catMap.set(row.category, { sent: 0, delivered: 0, replies: 0, interested: 0, sales: 0 });
    }
    const c = catMap.get(row.category)!;
    c.sent += row.sent;
    c.delivered += row.delivered;
    c.replies += row.replies;
    c.interested += row.interested;
    c.sales += row.sales;
  }

  const byCategory = Array.from(catMap.entries()).map(([category, c]) => ({
    category,
    sent: c.sent,
    delivered: c.delivered,
    replies: c.replies,
    interested: c.interested,
    sales: c.sales,
    replyRate: pct(c.replies, c.sent),
    interestRate: pct(c.interested, c.sent),
    conversionRate: pct(c.sales, c.sent),
  }));

  const byCampaign = Array.from(campAcc.values()).map((c) => ({
    campaignId: c.campaignId,
    campaignName: c.campaignName,
    sent: c.sent,
    delivered: c.delivered,
    replies: c.replies,
    interested: c.interestedPhones.size,
    sales: c.salePhones.size,
    replyRate: pct(c.replies, c.sent),
    conversionRate: pct(c.salePhones.size, c.sent),
  }));

  const totalSent = byTemplate.reduce((s, r) => s + r.sent, 0);
  const totalDelivered = byTemplate.reduce((s, r) => s + r.delivered, 0);
  const totalFailed = byTemplate.reduce((s, r) => s + r.failed, 0);
  const totalReplies = byTemplate.reduce((s, r) => s + r.replies, 0);
  const totalInterested = byTemplate.reduce((s, r) => s + r.interested, 0);
  const totalProposals = byTemplate.reduce((s, r) => s + r.proposals, 0);
  const totalSales = byTemplate.reduce((s, r) => s + r.sales, 0);

  const tested = byTemplate.filter((r) => r.sent > 0);
  const bestByReplies = [...tested]
    .filter((r) => r.replies > 0)
    .sort((a, b) => b.replyRate - a.replyRate || b.replies - a.replies)
    .slice(0, 5);
  const bestByInterest = [...tested]
    .filter((r) => r.interested > 0)
    .sort((a, b) => b.interestRate - a.interestRate || b.interested - a.interested)
    .slice(0, 5);
  const bestBySales = [...tested]
    .filter((r) => r.sales > 0)
    .sort((a, b) => b.conversionRate - a.conversionRate || b.sales - a.sales)
    .slice(0, 5);
  const lowPerforming = [...tested]
    .filter((r) => r.sent >= 3 && r.replyRate < 10 && r.sales === 0)
    .sort((a, b) => a.replyRate - b.replyRate || b.sent - a.sent)
    .slice(0, 5);
  const noResults = [...tested]
    .filter((r) => r.sent > 0 && r.replies === 0 && r.sales === 0)
    .sort((a, b) => b.sent - a.sent)
    .slice(0, 5);

  // Highlight top converter (prioritizing confirmed sales first, then qualified interest, then replies)
  const topConverter =
    bestBySales[0] ||
    bestByInterest[0] ||
    bestByReplies[0] ||
    null;

  // Real data pattern insights
  const insights: string[] = [];
  if (totalSent === 0) {
    insights.push(
      'Ainda não há envios vinculados aos modelos da biblioteca. Selecione modelos nas suas próximas campanhas para gerar métricas reais de resposta, interesse e conversão.'
    );
  } else {
    insights.push(
      `Base real analisada: ${totalSent} envio(s) registrados, ${totalReplies} resposta(s) (${pct(
        totalReplies,
        totalSent
      )}%), ${totalInterested} interessado(s) e ${totalSales} venda(s) confirmada(s).`
    );
    const topCat = [...byCategory].filter((c) => c.sent > 0).sort((a, b) => b.conversionRate - a.conversionRate || b.replyRate - a.replyRate)[0];
    if (topCat) {
      insights.push(
        `Categoria líder atual: "${topCat.category}" com ${topCat.replyRate}% de resposta e ${topCat.conversionRate}% de conversão em vendas.`
      );
    }
    if (topConverter) {
      insights.push(
        `Modelo destaque: "${topConverter.templateName}" (${topConverter.category}) alcançou ${topConverter.replyRate}% de resposta, ${topConverter.interestRate}% de interesse e ${topConverter.conversionRate}% de vendas confirmadas.`
      );
    }
    if (lowPerforming.length > 0 || noResults.length > 0) {
      insights.push(
        `${lowPerforming.length + noResults.length} modelo(s) testado(s) tiveram retorno baixo ou nulo até o momento — recomendamos revisar a abertura ou gerar variações pela IA.`
      );
    }
  }

  return {
    summary: {
      totalSent,
      totalDelivered,
      totalFailed,
      totalReplies,
      totalInterested,
      totalProposals,
      totalSales,
      replyRate: pct(totalReplies, totalSent),
      interestRate: pct(totalInterested, totalSent),
      conversionRate: pct(totalSales, totalSent),
      errorRate: pct(totalFailed, totalSent + totalFailed),
    },
    byTemplate,
    byCategory,
    byCampaign,
    rankings: {
      bestByReplies,
      bestByInterest,
      bestBySales,
      lowPerforming,
      noResults,
      topConverter,
    },
    insights,
    availableSegments: Array.from(segmentSet).sort(),
  };
}

export async function getTemplateAnalyticsForUser(
  uid: string,
  filters?: TemplateAnalyticsFilters
) {
  await ensureDefaultTemplatesForUser(uid);
  const [templates, messages, sessions, leadsList, campaignsList] = await Promise.all([
    db
      .select()
      .from(messageTemplates)
      .where(eq(messageTemplates.ownerUid, uid))
      .orderBy(desc(messageTemplates.isFavorite), desc(messageTemplates.updatedAt)),
    db.select().from(messageLogs).where(eq(messageLogs.ownerUid, uid)),
    db.select().from(aiLeadSessions).where(eq(aiLeadSessions.ownerUid, uid)),
    db.select().from(leads).where(eq(leads.ownerUid, uid)),
    db.select().from(campaigns).where(eq(campaigns.ownerUid, uid)),
  ]);

  return computeTemplateAnalyticsFromData({
    templates,
    messages,
    sessions,
    leadsList,
    campaignsList,
    filters,
  });
}



