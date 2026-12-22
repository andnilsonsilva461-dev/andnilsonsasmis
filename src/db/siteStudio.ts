import crypto from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  leads,
  sitePixCharges,
  siteProjects,
  siteStudioConfigs,
  type SiteProjectPayload,
} from './schema.ts';
import { decryptSecret, encryptSecret, maskSecret } from '../lib/cryptoVault.ts';
import { buildPixBrCodePayload, sanitizePixTxid } from '../lib/pixBrCode.ts';
import {
  buildFallbackSitePayload,
  defaultBrandColorForTemplate,
  inferSiteTemplateKey,
  sanitizeHexColor,
} from '../lib/sitePreviewRenderer.ts';

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
}

export function makeUniqueSiteSlug(businessName: string, city?: string): string {
  const base = `${businessName} ${city || ''}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 42);
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${base || 'site'}-${suffix}`;
}

export interface SafeSiteStudioConfig {
  ownerUid: string;
  pixKeyType: string;
  pixKey: string;
  pixBeneficiaryName: string;
  pixCity: string;
  defaultPriceBrl: number;
  gatewayProvider: string;
  hasWebhookToken: boolean;
  webhookTokenMasked: string;
  hasGatewayAccessToken: boolean;
  gatewayAccessTokenMasked: string;
  defaultInstanceId: string;
  defaultAgentId: string;
  dailyProspectLimit: number;
  autoDeliverOnPix: boolean;
  deliveryMessageTemplate: string;
  updatedAt: Date;
}

function toSafeConfig(row: typeof siteStudioConfigs.$inferSelect): SafeSiteStudioConfig {
  const webhookPlain = row.gatewayWebhookTokenEncrypted
    ? decryptSecret(row.gatewayWebhookTokenEncrypted)
    : '';
  const accessPlain = row.gatewayAccessTokenEncrypted
    ? decryptSecret(row.gatewayAccessTokenEncrypted)
    : '';

  return {
    ownerUid: row.ownerUid,
    pixKeyType: row.pixKeyType,
    pixKey: row.pixKey,
    pixBeneficiaryName: row.pixBeneficiaryName,
    pixCity: row.pixCity,
    defaultPriceBrl: row.defaultPriceBrl,
    gatewayProvider: row.gatewayProvider,
    hasWebhookToken: Boolean(webhookPlain),
    webhookTokenMasked: webhookPlain ? maskSecret(webhookPlain) : '',
    hasGatewayAccessToken: Boolean(accessPlain),
    gatewayAccessTokenMasked: accessPlain ? maskSecret(accessPlain) : '',
    defaultInstanceId: row.defaultInstanceId,
    defaultAgentId: row.defaultAgentId,
    dailyProspectLimit: row.dailyProspectLimit,
    autoDeliverOnPix: row.autoDeliverOnPix,
    deliveryMessageTemplate: row.deliveryMessageTemplate,
    updatedAt: row.updatedAt,
  };
}

export async function getRawSiteStudioConfigForUser(uid: string) {
  const rows = await db
    .select()
    .from(siteStudioConfigs)
    .where(eq(siteStudioConfigs.ownerUid, uid));
  if (rows[0]) return rows[0];

  const defaultToken = crypto.randomBytes(16).toString('hex');
  const [inserted] = await db
    .insert(siteStudioConfigs)
    .values({
      ownerUid: uid,
      pixKeyType: 'cpf',
      pixKey: '',
      pixBeneficiaryName: '',
      pixCity: 'SAO PAULO',
      defaultPriceBrl: 497,
      gatewayProvider: 'pix_estatico_manual',
      gatewayWebhookTokenEncrypted: encryptSecret(defaultToken),
      gatewayAccessTokenEncrypted: '',
      defaultInstanceId: '',
      defaultAgentId: '',
      dailyProspectLimit: 30,
      autoDeliverOnPix: true,
    })
    .onConflictDoNothing()
    .returning();
  if (inserted) return inserted;

  const [refetched] = await db
    .select()
    .from(siteStudioConfigs)
    .where(eq(siteStudioConfigs.ownerUid, uid));
  return refetched;
}

export async function getSiteStudioConfigForUser(uid: string): Promise<SafeSiteStudioConfig> {
  const row = await getRawSiteStudioConfigForUser(uid);
  return toSafeConfig(row);
}

export async function updateSiteStudioConfigForUser(
  uid: string,
  patch: Partial<{
    pixKeyType: string;
    pixKey: string;
    pixBeneficiaryName: string;
    pixCity: string;
    defaultPriceBrl: number;
    gatewayProvider: string;
    gatewayWebhookToken: string;
    gatewayAccessToken: string;
    defaultInstanceId: string;
    defaultAgentId: string;
    dailyProspectLimit: number;
    autoDeliverOnPix: boolean;
    deliveryMessageTemplate: string;
  }>
): Promise<SafeSiteStudioConfig> {
  const existing = await getRawSiteStudioConfigForUser(uid);
  const validKeyTypes = ['cpf', 'cnpj', 'email', 'telefone', 'aleatoria'];
  const validProviders = ['pix_estatico_manual', 'mercadopago', 'asaas', 'pagarme'];

  const updateValues: Partial<typeof siteStudioConfigs.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (patch.pixKeyType !== undefined && validKeyTypes.includes(patch.pixKeyType)) {
    updateValues.pixKeyType = patch.pixKeyType;
  }
  if (patch.pixKey !== undefined) {
    updateValues.pixKey = patch.pixKey.trim().slice(0, 120);
  }
  if (patch.pixBeneficiaryName !== undefined) {
    updateValues.pixBeneficiaryName = patch.pixBeneficiaryName.trim().slice(0, 120);
  }
  if (patch.pixCity !== undefined) {
    updateValues.pixCity = (patch.pixCity.trim() || 'SAO PAULO').slice(0, 60);
  }
  if (patch.defaultPriceBrl !== undefined) {
    const num = Number(patch.defaultPriceBrl);
    if (Number.isFinite(num) && num >= 1 && num <= 100000) {
      updateValues.defaultPriceBrl = Math.round(num * 100) / 100;
    }
  }
  if (patch.gatewayProvider !== undefined && validProviders.includes(patch.gatewayProvider)) {
    updateValues.gatewayProvider = patch.gatewayProvider;
  }
  if (patch.gatewayWebhookToken !== undefined && patch.gatewayWebhookToken.trim()) {
    updateValues.gatewayWebhookTokenEncrypted = encryptSecret(patch.gatewayWebhookToken.trim());
  }
  if (patch.gatewayAccessToken !== undefined && patch.gatewayAccessToken.trim()) {
    updateValues.gatewayAccessTokenEncrypted = encryptSecret(patch.gatewayAccessToken.trim());
  }
  if (patch.defaultInstanceId !== undefined) {
    updateValues.defaultInstanceId = patch.defaultInstanceId.trim().slice(0, 128);
  }
  if (patch.defaultAgentId !== undefined) {
    updateValues.defaultAgentId = patch.defaultAgentId.trim().slice(0, 128);
  }
  if (patch.dailyProspectLimit !== undefined) {
    const lim = Math.round(Number(patch.dailyProspectLimit) || 30);
    updateValues.dailyProspectLimit = Math.min(200, Math.max(5, lim));
  }
  if (patch.autoDeliverOnPix !== undefined) {
    updateValues.autoDeliverOnPix = Boolean(patch.autoDeliverOnPix);
  }
  if (patch.deliveryMessageTemplate !== undefined && patch.deliveryMessageTemplate.trim()) {
    updateValues.deliveryMessageTemplate = patch.deliveryMessageTemplate.trim().slice(0, 1500);
  }

  const [updated] = await db
    .update(siteStudioConfigs)
    .set(updateValues)
    .where(eq(siteStudioConfigs.ownerUid, existing.ownerUid))
    .returning();

  return toSafeConfig(updated || existing);
}

export async function verifySiteStudioWebhookToken(uid: string, candidateToken: string): Promise<boolean> {
  const row = await getRawSiteStudioConfigForUser(uid);
  const stored = row.gatewayWebhookTokenEncrypted
    ? decryptSecret(row.gatewayWebhookTokenEncrypted)
    : '';
  if (!stored || !candidateToken) return false;
  const a = Buffer.from(stored);
  const b = Buffer.from(candidateToken);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function listSiteProjectsForUser(uid: string) {
  return db
    .select()
    .from(siteProjects)
    .where(eq(siteProjects.ownerUid, uid))
    .orderBy(desc(siteProjects.createdAt));
}

export async function getSiteProjectByIdForUser(uid: string, projectId: string) {
  const rows = await db
    .select()
    .from(siteProjects)
    .where(and(eq(siteProjects.id, projectId), eq(siteProjects.ownerUid, uid)));
  return rows[0] || null;
}

export async function getSiteProjectBySlugPublic(slug: string) {
  const rows = await db
    .select()
    .from(siteProjects)
    .where(eq(siteProjects.slug, slug.trim()));
  return rows[0] || null;
}

export async function incrementSiteProjectPreviewViews(projectId: string, currentViews: number) {
  await db
    .update(siteProjects)
    .set({ previewViews: currentViews + 1, updatedAt: new Date() })
    .where(eq(siteProjects.id, projectId));
}

export async function createSiteProjectForUser(
  uid: string,
  data: {
    leadId?: string;
    businessName: string;
    contactName?: string;
    phone?: string;
    niche?: string;
    city?: string;
    address?: string;
    currentWebsite?: string;
    sourceUrl?: string;
    priceBrl?: number;
    status?: string;
    sitePayload?: SiteProjectPayload;
    templateKey?: string;
    brandColor?: string;
  }
) {
  const niche = (data.niche || 'Negócios Locais').trim().slice(0, 100);
  const templateKey = data.templateKey || inferSiteTemplateKey(niche);
  const brandColor = sanitizeHexColor(
    data.brandColor,
    defaultBrandColorForTemplate(inferSiteTemplateKey(niche))
  );
  const fallbackPayload = buildFallbackSitePayload({
    businessName: data.businessName,
    niche,
    city: data.city || '',
    phone: data.phone || '',
  });

  const [inserted] = await db
    .insert(siteProjects)
    .values({
      id: makeId('site'),
      ownerUid: uid,
      leadId: (data.leadId || '').slice(0, 128),
      slug: makeUniqueSiteSlug(data.businessName, data.city),
      businessName: data.businessName.trim().slice(0, 160),
      contactName: (data.contactName || data.businessName).trim().slice(0, 140),
      phone: (data.phone || '').replace(/\D/g, '').slice(0, 32),
      niche,
      city: (data.city || '').trim().slice(0, 100),
      address: (data.address || '').trim().slice(0, 220),
      currentWebsite: (data.currentWebsite || '').trim().slice(0, 300),
      sourceUrl: (data.sourceUrl || '').trim().slice(0, 500),
      templateKey,
      brandColor,
      priceBrl: Math.max(1, Number(data.priceBrl) || 497),
      sitePayload: data.sitePayload || fallbackPayload,
      status: data.status || 'rascunho',
    })
    .returning();
  return inserted;
}

export async function updateSiteProjectForUser(
  uid: string,
  projectId: string,
  patch: Partial<{
    businessName: string;
    contactName: string;
    phone: string;
    niche: string;
    city: string;
    address: string;
    templateKey: string;
    brandColor: string;
    priceBrl: number;
    sitePayload: SiteProjectPayload;
    status: string;
    campaignId: string;
    instanceId: string;
    aiAgentId: string;
    deliveredAt: Date | null;
  }>
) {
  const existing = await getSiteProjectByIdForUser(uid, projectId);
  if (!existing) return null;

  const [updated] = await db
    .update(siteProjects)
    .set({
      ...(patch.businessName !== undefined
        ? { businessName: patch.businessName.trim().slice(0, 160) }
        : {}),
      ...(patch.contactName !== undefined
        ? { contactName: patch.contactName.trim().slice(0, 140) }
        : {}),
      ...(patch.phone !== undefined ? { phone: patch.phone.replace(/\D/g, '').slice(0, 32) } : {}),
      ...(patch.niche !== undefined ? { niche: patch.niche.trim().slice(0, 100) } : {}),
      ...(patch.city !== undefined ? { city: patch.city.trim().slice(0, 100) } : {}),
      ...(patch.address !== undefined ? { address: patch.address.trim().slice(0, 220) } : {}),
      ...(patch.templateKey !== undefined ? { templateKey: patch.templateKey.slice(0, 60) } : {}),
      ...(patch.brandColor !== undefined
        ? { brandColor: sanitizeHexColor(patch.brandColor, existing.brandColor) }
        : {}),
      ...(patch.priceBrl !== undefined
        ? { priceBrl: Math.max(1, Number(patch.priceBrl) || existing.priceBrl) }
        : {}),
      ...(patch.sitePayload !== undefined ? { sitePayload: patch.sitePayload } : {}),
      ...(patch.status !== undefined ? { status: patch.status.slice(0, 40) } : {}),
      ...(patch.campaignId !== undefined ? { campaignId: patch.campaignId.slice(0, 128) } : {}),
      ...(patch.instanceId !== undefined ? { instanceId: patch.instanceId.slice(0, 128) } : {}),
      ...(patch.aiAgentId !== undefined ? { aiAgentId: patch.aiAgentId.slice(0, 128) } : {}),
      ...(patch.deliveredAt !== undefined ? { deliveredAt: patch.deliveredAt } : {}),
      updatedAt: new Date(),
    })
    .where(and(eq(siteProjects.id, projectId), eq(siteProjects.ownerUid, uid)))
    .returning();
  return updated || null;
}

export async function deleteSiteProjectForUser(uid: string, projectId: string) {
  await db
    .delete(siteProjects)
    .where(and(eq(siteProjects.id, projectId), eq(siteProjects.ownerUid, uid)));
}

export async function listSitePixChargesForUser(uid: string) {
  return db
    .select()
    .from(sitePixCharges)
    .where(eq(sitePixCharges.ownerUid, uid))
    .orderBy(desc(sitePixCharges.createdAt));
}

export async function getLatestPixChargeForProjectPublic(projectId: string) {
  const rows = await db
    .select()
    .from(sitePixCharges)
    .where(eq(sitePixCharges.projectId, projectId))
    .orderBy(desc(sitePixCharges.createdAt));
  return rows[0] || null;
}

export async function getSitePixChargeByIdForUser(uid: string, chargeId: string) {
  const rows = await db
    .select()
    .from(sitePixCharges)
    .where(and(eq(sitePixCharges.id, chargeId), eq(sitePixCharges.ownerUid, uid)));
  return rows[0] || null;
}

export async function createPixChargeForProject(params: {
  uid: string;
  projectId: string;
  amountBrl?: number;
  payerName?: string;
}) {
  const [config, project] = await Promise.all([
    getRawSiteStudioConfigForUser(params.uid),
    getSiteProjectByIdForUser(params.uid, params.projectId),
  ]);
  if (!project) throw new Error('Projeto de site não encontrado.');
  if (!config.pixKey.trim()) {
    throw new Error(
      'Configure sua chave Pix e nome do favorecido na aba Recebimento Pix antes de gerar uma cobrança.'
    );
  }

  const amountBrl = Math.max(
    1,
    Math.round((Number(params.amountBrl || project.priceBrl || config.defaultPriceBrl) || 497) * 100) /
      100
  );
  const txid = sanitizePixTxid(`PX${Date.now().toString(36).toUpperCase()}${crypto.randomBytes(3).toString('hex').toUpperCase()}`);
  const pixPayload = buildPixBrCodePayload({
    pixKeyType: config.pixKeyType,
    pixKey: config.pixKey,
    beneficiaryName: config.pixBeneficiaryName || 'OUTVANCE PIXEL',
    city: config.pixCity || 'SAO PAULO',
    amountBrl,
    txid,
    description: `Site ${project.businessName}`,
  });

  const [inserted] = await db
    .insert(sitePixCharges)
    .values({
      id: makeId('pixc'),
      ownerUid: params.uid,
      projectId: project.id,
      leadId: project.leadId,
      txid,
      provider: config.gatewayProvider,
      externalChargeId: '',
      amountBrl,
      pixPayload,
      status: 'pending',
      payerName: (params.payerName || project.contactName || project.businessName).slice(0, 140),
    })
    .returning();

  await db
    .update(siteProjects)
    .set({
      priceBrl: amountBrl,
      status: project.status === 'pago' || project.status === 'entregue' ? project.status : 'aguardando_pix',
      updatedAt: new Date(),
    })
    .where(and(eq(siteProjects.id, project.id), eq(siteProjects.ownerUid, params.uid)));

  return inserted;
}

export async function markPixChargePaidForUser(params: {
  uid: string;
  chargeId?: string;
  txid?: string;
  externalChargeId?: string;
  webhookPayload?: Record<string, unknown>;
  deliveredViaWhatsapp?: boolean;
}) {
  const rows = params.chargeId
    ? await db
        .select()
        .from(sitePixCharges)
        .where(and(eq(sitePixCharges.id, params.chargeId), eq(sitePixCharges.ownerUid, params.uid)))
    : params.txid
      ? await db
          .select()
          .from(sitePixCharges)
          .where(and(eq(sitePixCharges.txid, params.txid), eq(sitePixCharges.ownerUid, params.uid)))
      : params.externalChargeId
        ? await db
            .select()
            .from(sitePixCharges)
            .where(
              and(
                eq(sitePixCharges.externalChargeId, params.externalChargeId),
                eq(sitePixCharges.ownerUid, params.uid)
              )
            )
        : [];

  const charge = rows[0];
  if (!charge) return null;

  const now = new Date();
  const [updatedCharge] = await db
    .update(sitePixCharges)
    .set({
      status: 'paid',
      paidAt: charge.paidAt || now,
      ...(params.webhookPayload ? { webhookPayload: params.webhookPayload } : {}),
      ...(params.deliveredViaWhatsapp !== undefined
        ? { deliveredViaWhatsapp: params.deliveredViaWhatsapp }
        : {}),
      updatedAt: now,
    })
    .where(eq(sitePixCharges.id, charge.id))
    .returning();

  const [updatedProject] = await db
    .update(siteProjects)
    .set({
      status: 'entregue',
      deliveredAt: now,
      updatedAt: now,
    })
    .where(and(eq(siteProjects.id, charge.projectId), eq(siteProjects.ownerUid, params.uid)))
    .returning();

  return { charge: updatedCharge || charge, project: updatedProject || null };
}

export async function computeSiteStudioMetrics(uid: string) {
  const [projects, charges] = await Promise.all([
    listSiteProjectsForUser(uid),
    listSitePixChargesForUser(uid),
  ]);

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
  const startOf7Days = now.getTime() - 7 * 24 * 60 * 60 * 1000;
  const startOf30Days = now.getTime() - 30 * 24 * 60 * 60 * 1000;

  let todayBrl = 0;
  let yesterdayBrl = 0;
  let last7DaysBrl = 0;
  let last30DaysBrl = 0;
  let totalBrl = 0;
  let paidCount = 0;
  let pendingCount = 0;

  for (const ch of charges) {
    if (ch.status === 'paid') {
      paidCount += 1;
      const amt = Number(ch.amountBrl) || 0;
      totalBrl += amt;
      const ts = (ch.paidAt || ch.createdAt).getTime();
      if (ts >= startOfToday) todayBrl += amt;
      else if (ts >= startOfYesterday && ts < startOfToday) yesterdayBrl += amt;
      if (ts >= startOf7Days) last7DaysBrl += amt;
      if (ts >= startOf30Days) last30DaysBrl += amt;
    } else if (ch.status === 'pending') {
      pendingCount += 1;
    }
  }

  return {
    todayBrl: Math.round(todayBrl * 100) / 100,
    yesterdayBrl: Math.round(yesterdayBrl * 100) / 100,
    last7DaysBrl: Math.round(last7DaysBrl * 100) / 100,
    last30DaysBrl: Math.round(last30DaysBrl * 100) / 100,
    totalBrl: Math.round(totalBrl * 100) / 100,
    paidCount,
    pendingCount,
    totalProjects: projects.length,
    previewsReadyCount: projects.filter((p) => p.status !== 'rascunho').length,
    deliveredCount: projects.filter((p) => p.status === 'entregue' || p.status === 'pago').length,
  };
}

export async function listLeadsForSiteStudioImport(uid: string) {
  return db.select().from(leads).where(eq(leads.ownerUid, uid)).orderBy(desc(leads.createdAt));
}

