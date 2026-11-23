import crypto from 'node:crypto';
import { decryptSecret, encryptSecret, maskSecret } from './cryptoVault.ts';
import { evaluateAIMessageSafetyGate, detectsOptOutIntent } from './aiSafetyGateway.ts';
import {
  acquireSendLock,
  computeExponentialBackoffMs,
  executeSafeWhatsAppSend,
  releaseSendLock,
  validateAndAuthorizeOutboundSend,
  type SafeSendInstanceSnapshot,
  type SafeSendLeadSnapshot,
} from './safeSendEngine.ts';
import {
  classifyWhatsAppTransportError,
  validateExternalGatewayUrl,
} from './whatsappGateway.ts';
import {
  getWhatsAppProvider,
  listRegisteredWhatsAppProviders,
} from './whatsappProvider.ts';
import type { SecurityTestResult, SecurityTestSuiteReport } from '../types.ts';

function makeBaileysInstance(overrides: Partial<SafeSendInstanceSnapshot> = {}): SafeSendInstanceSnapshot {
  return {
    id: 'inst_sandbox_baileys_1',
    ownerUid: 'tenant_a',
    name: 'Comercial Baileys Sandbox',
    engine: 'baileys_native',
    status: 'connected',
    hasAccessToken: false,
    dailyLimit: 250,
    sentToday: 5,
    pausedManually: false,
    restrictionReason: '',
    ...overrides,
  };
}

function makeGatewayInstance(overrides: Partial<SafeSendInstanceSnapshot> = {}): SafeSendInstanceSnapshot {
  return {
    id: 'inst_sandbox_evo_1',
    ownerUid: 'tenant_a',
    name: 'Evolution API Sandbox',
    engine: 'evolution_api',
    status: 'connected',
    gatewayUrl: 'https://api.exemplo-gateway.com.br',
    gatewayInstanceName: 'comercial-01',
    hasAccessToken: true,
    accessTokenPlain: 'evo_secret_token_sandbox_999',
    dailyLimit: 300,
    sentToday: 12,
    pausedManually: false,
    restrictionReason: '',
    ...overrides,
  };
}

function makeLead(overrides: Partial<SafeSendLeadSnapshot> = {}): SafeSendLeadSnapshot {
  return {
    id: 'lead_sandbox_1',
    name: 'Clínica Exemplo Ltda',
    phone: '5511999998888',
    contactOrigin: 'importacao_csv',
    communicationPurpose: 'prospeccao_comercial',
    consentStatus: 'no_authorization',
    optOutStatus: false,
    phoneVerified: true,
    ...overrides,
  };
}

export async function runIsolatedSecurityTestSuite(): Promise<SecurityTestSuiteReport> {
  const results: SecurityTestResult[] = [];

  async function runCase(
    id: number,
    code: string,
    name: string,
    fn: () => Promise<string> | string
  ) {
    const start = Date.now();
    try {
      const details = await fn();
      results.push({
        id,
        code,
        name,
        passed: true,
        durationMs: Math.max(1, Date.now() - start),
        details,
      });
    } catch (err) {
      results.push({
        id,
        code,
        name,
        passed: false,
        durationMs: Math.max(1, Date.now() - start),
        details: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // 1. Criptografia AES-256-GCM e mascaramento de credenciais
  await runCase(
    1,
    'CREDENTIALS_ENCRYPTED_AT_REST',
    '1. Criptografia AES-256-GCM de credenciais sem exposição de chave em texto puro',
    () => {
      const secret = 'evo_key_super_secreta_12345';
      const encrypted = encryptSecret(secret);
      if (!encrypted.startsWith('enc_v1:') || encrypted.includes(secret)) {
        throw new Error('Credencial não foi criptografada corretamente.');
      }
      const decrypted = decryptSecret(encrypted);
      if (decrypted !== secret) {
        throw new Error('Decriptação não recuperou a chave original.');
      }
      const masked = maskSecret(encrypted);
      if (masked.includes(secret) || !masked.startsWith('••••')) {
        throw new Error('Mascaramento expôs dados sensíveis.');
      }
      return 'Credencial criptografada com AES-256-GCM e mascarada com segurança.';
    }
  );

  // 2. Isolamento estrito entre clientes (tenant isolation)
  await runCase(
    2,
    'TENANT_SESSION_ISOLATION',
    '2. Isolamento de sessões e dados entre clientes (bloqueio de acesso cruzado)',
    () => {
      const res = validateAndAuthorizeOutboundSend({
        purpose: 'campaign',
        mode: 'real',
        toPhone: '5511999998888',
        instance: makeBaileysInstance({ ownerUid: 'tenant_a' }),
        expectedOwnerUid: 'tenant_b',
        lead: makeLead(),
        optOutMatch: false,
        emergencyPauseAll: false,
        protectionLevel: 'normal',
        idempotencyKey: 't2_cross_tenant',
        alreadySentIdempotency: false,
        planDailyLimit: 1000,
        ownerSentToday: 0,
      });
      if (res.allowed || res.blockCode !== 'TENANT_ISOLATION_VIOLATION') {
        throw new Error(`Violação entre clientes não bloqueada: ${res.blockCode}`);
      }
      return 'Tentativa de envio usando instância de outro cliente bloqueada na Etapa 4.';
    }
  );

  // 3. Bloqueio de envio quando sessão está desconectada
  await runCase(
    3,
    'BLOCK_DISCONNECTED_SESSION',
    '3. Monitoramento de conexão: bloqueio automático de sessões desconectadas',
    () => {
      for (const st of ['disconnected', 'qr_ready', 'error', 'connecting']) {
        const res = validateAndAuthorizeOutboundSend({
          purpose: 'campaign',
          mode: 'real',
          toPhone: '5511999998888',
          instance: makeBaileysInstance({ status: st }),
          lead: makeLead(),
          optOutMatch: false,
          emergencyPauseAll: false,
          protectionLevel: 'normal',
          idempotencyKey: `t3_disc_${st}`,
          alreadySentIdempotency: false,
          planDailyLimit: 1000,
          ownerSentToday: 0,
        });
        if (res.allowed || res.blockCode !== 'INSTANCE_DISCONNECTED') {
          throw new Error(`Status desconectado ${st} permitiu envio indevido.`);
        }
      }
      return 'Sessões em disconnected, qr_ready, error e connecting bloqueadas antes de qualquer envio.';
    }
  );

  // 4. Envio controlado e contrato único de provedores (Baileys, Evolution, WPPConnect, Z-API)
  await runCase(
    4,
    'PRESERVE_EXISTING_PROVIDERS_SEND',
    '4. Interface única WhatsAppProviderAdapter (Baileys nativo + Evolution, WPPConnect e Z-API)',
    async () => {
      const providers = listRegisteredWhatsAppProviders();
      const engines = providers.map((p) => p.engine).sort().join(',');
      if (engines !== 'baileys_native,evolution_api,wppconnect,z_api') {
        throw new Error(`Provedores registrados incorretos: ${engines}`);
      }
      for (const eng of ['baileys_native', 'evolution_api', 'wppconnect', 'z_api'] as const) {
        const p = getWhatsAppProvider(eng);
        if (!p || typeof p.connect !== 'function' || typeof p.disconnect !== 'function' || typeof p.getStatus !== 'function' || typeof p.sendMessage !== 'function' || typeof p.parseWebhook !== 'function') {
          throw new Error(`Provedor ${eng} não implementa completamente WhatsAppProviderAdapter.`);
        }
      }

      const evoProvider = getWhatsAppProvider('evolution_api')!;
      const parsedInbound = evoProvider.parseWebhook(
        {
          event: 'messages.upsert',
          data: {
            key: { remoteJid: '5511999998888@s.whatsapp.net', fromMe: false, id: 'in_1' },
            pushName: 'Cliente Teste',
            message: { conversation: 'Quero saber mais sobre o serviço' },
          },
        },
        { instanceId: 'inst_1', ownerUid: 'tenant_a', engine: 'evolution_api' }
      );
      const parsedDisconnect = evoProvider.parseWebhook(
        { event: 'connection.update', data: { state: 'close' } },
        { instanceId: 'inst_1', ownerUid: 'tenant_a', engine: 'evolution_api' }
      );
      if (
        parsedInbound.kind !== 'inbound_message' ||
        parsedInbound.phoneDigits !== '5511999998888' ||
        parsedDisconnect.kind !== 'connection_update' ||
        parsedDisconnect.state !== 'disconnected'
      ) {
        throw new Error('parseWebhook da interface única falhou ao normalizar eventos.');
      }

      const baileysRes = await executeSafeWhatsAppSend({
        validationInput: {
          purpose: 'campaign',
          mode: 'real',
          toPhone: '5511999998888',
          instance: makeBaileysInstance(),
          lead: makeLead(),
          optOutMatch: false,
          emergencyPauseAll: false,
          protectionLevel: 'normal',
          idempotencyKey: 't4_baileys_ok',
          alreadySentIdempotency: false,
          planDailyLimit: 1000,
          ownerSentToday: 5,
        },
        text: 'Olá, tudo bem?',
        dispatchFn: async () => ({ ok: true, externalMessageId: 'baileys_msg_001' }),
      });

      const mockFetch = (async () =>
        new Response(JSON.stringify({ key: { id: 'evo_msg_002' } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })) as unknown as typeof fetch;

      const evoRes = await executeSafeWhatsAppSend({
        validationInput: {
          purpose: 'campaign',
          mode: 'real',
          toPhone: '5511999998888',
          instance: makeGatewayInstance(),
          lead: makeLead(),
          optOutMatch: false,
          emergencyPauseAll: false,
          protectionLevel: 'normal',
          idempotencyKey: 't4_evo_ok',
          alreadySentIdempotency: false,
          planDailyLimit: 1000,
          ownerSentToday: 5,
        },
        text: 'Olá pela Evolution!',
        fetchImpl: mockFetch,
      });

      if (!baileysRes.ok || !evoRes.ok) {
        throw new Error(`Falha ao enviar via provedores preservados: ${baileysRes.error || evoRes.error}`);
      }
      return 'WhatsAppProviderAdapter (connect, disconnect, getStatus, sendMessage, parseWebhook) validado para todos os 4 provedores não oficiais.';
    }
  );

  // 5. Proteção contra SSRF em URLs de gateway externo
  await runCase(
    5,
    'GATEWAY_SSRF_GUARD',
    '5. Proteção contra SSRF em URLs de gateway (bloqueio de loopback e metadados)',
    () => {
      for (const badUrl of ['http://127.0.0.1:8080', 'http://localhost:3000', 'http://169.254.169.254/latest']) {
        const chk = validateExternalGatewayUrl(badUrl);
        if (chk.ok) {
          throw new Error(`URL insegura ${badUrl} foi aceita.`);
        }
      }
      const okChk = validateExternalGatewayUrl('https://api.minha-evolution.com.br');
      if (!okChk.ok) {
        throw new Error('URL HTTPS pública legítima foi recusada.');
      }
      return 'URLs internas/loopback/metadados bloqueadas; HTTPS externo aprovado.';
    }
  );

  // 6. Prevenção de mensagens duplicadas por idempotência e lock atômico simultâneo
  await runCase(
    6,
    'DUPLICATE_AND_CONCURRENCY_LOCK',
    '6. Prevenção de mensagens duplicadas e execução simultânea (idempotência + lock atômico)',
    () => {
      const dupDb = validateAndAuthorizeOutboundSend({
        purpose: 'campaign',
        mode: 'real',
        toPhone: '5511999998888',
        instance: makeBaileysInstance(),
        lead: makeLead(),
        optOutMatch: false,
        emergencyPauseAll: false,
        protectionLevel: 'normal',
        idempotencyKey: 't6_dup_db',
        alreadySentIdempotency: true,
        planDailyLimit: 1000,
        ownerSentToday: 0,
      });
      if (dupDb.allowed || dupDb.blockCode !== 'DUPLICATE_SEND_BLOCKED') {
        throw new Error('Idempotência não bloqueou mensagem já enviada.');
      }
      const lockKey = `t6_atomic_${crypto.randomBytes(4).toString('hex')}`;
      if (!acquireSendLock(lockKey)) {
        throw new Error('Primeiro lock deveria ser adquirido.');
      }
      if (acquireSendLock(lockKey)) {
        releaseSendLock(lockKey);
        throw new Error('Segundo lock concorrente foi adquirido indevidamente!');
      }
      releaseSendLock(lockKey);
      return 'Idempotência em banco e lock atômico impedem disparos duplicados e simultâneos.';
    }
  );

  // 7. Tratamento de falhas, timeouts e classificação para retry com backoff
  await runCase(
    7,
    'TIMEOUT_AND_BACKOFF_RETRY',
    '7. Tratamento de timeouts, falhas transitórias e backoff exponencial seguro',
    async () => {
      const timeoutFetch = (async () => {
        const err = new Error('The operation was aborted due to timeout');
        err.name = 'AbortError';
        throw err;
      }) as unknown as typeof fetch;

      const res = await executeSafeWhatsAppSend({
        validationInput: {
          purpose: 'campaign',
          mode: 'real',
          toPhone: '5511999998888',
          instance: makeGatewayInstance(),
          lead: makeLead(),
          optOutMatch: false,
          emergencyPauseAll: false,
          protectionLevel: 'normal',
          idempotencyKey: 't7_timeout',
          alreadySentIdempotency: false,
          planDailyLimit: 1000,
          ownerSentToday: 0,
        },
        text: 'Teste timeout',
        fetchImpl: timeoutFetch,
      });
      const b1 = computeExponentialBackoffMs(1, 2000, 60000);
      const b2 = computeExponentialBackoffMs(2, 2000, 60000);
      if (res.ok || !res.retryable || res.classifiedError?.category !== 'connection_timeout' || b2 <= b1) {
        throw new Error('Classificação de timeout ou backoff exponencial incorreto.');
      }
      return `Timeout classificado como retryable=${res.retryable} com backoff progressivo (${b1}ms -> ${b2}ms).`;
    }
  );

  // 8. Pausa automática diante de erros críticos (sessão deslogada / auth / rate limit)
  await runCase(
    8,
    'AUTO_PAUSE_ON_CRITICAL_ERRORS',
    '8. Pausa automática acionada diante de erros críticos de sessão ou autenticação',
    () => {
      const loggedOut = classifyWhatsAppTransportError('Connection closed: logged out by phone', 401);
      const rateLimit = classifyWhatsAppTransportError('Too many requests / rate limit', 429);
      if (!loggedOut.triggersAutoPause || !loggedOut.requiresReconnect || !rateLimit.triggersAutoPause) {
        throw new Error('Erros críticos não sinalizaram pausa automática.');
      }
      return 'Erros de sessão deslogada (401/loggedOut) e rate-limit acionam triggersAutoPause=true.';
    }
  );

  // 9. Controle individual para pausar conexão WhatsApp manualmente
  await runCase(
    9,
    'INDIVIDUAL_INSTANCE_PAUSE',
    '9. Controle individual para pausar uma conexão WhatsApp sem afetar o restante',
    () => {
      const res = validateAndAuthorizeOutboundSend({
        purpose: 'campaign',
        mode: 'real',
        toPhone: '5511999998888',
        instance: makeBaileysInstance({ pausedManually: true }),
        lead: makeLead(),
        optOutMatch: false,
        emergencyPauseAll: false,
        protectionLevel: 'normal',
        idempotencyKey: 't9_inst_pause',
        alreadySentIdempotency: false,
        planDailyLimit: 1000,
        ownerSentToday: 0,
      });
      if (res.allowed || res.blockCode !== 'INSTANCE_PAUSED_MANUALLY') {
        throw new Error('Instância pausada manualmente não bloqueou envio.');
      }
      return 'Conexão marcada como pausedManually foi bloqueada imediatamente na Etapa 4.';
    }
  );

  // 10. Controle individual para pausar Agente IA + bloqueio no atendimento humano
  await runCase(
    10,
    'INDIVIDUAL_AGENT_PAUSE_AND_TAKEOVER',
    '10. Pausa individual do Agente IA e bloqueio imediato no atendimento humano',
    () => {
      const pausedAgent = evaluateAIMessageSafetyGate({
        inboundVerified: true,
        emergencyPauseAll: false,
        protectionLevel: 'normal',
        agentEnabled: true,
        agentPausedManually: true,
        sessionStatus: 'active',
        humanTakeoverActive: false,
        optOutRequestedOrActive: false,
        lead: makeLead(),
        instance: makeBaileysInstance(),
        proposedReplyText: 'Olá!',
        recentOutboundBodies: [],
        allowPriceDisclosure: false,
      });
      const takeover = evaluateAIMessageSafetyGate({
        inboundVerified: true,
        emergencyPauseAll: false,
        protectionLevel: 'normal',
        agentEnabled: true,
        agentPausedManually: false,
        sessionStatus: 'human_takeover',
        humanTakeoverActive: true,
        optOutRequestedOrActive: false,
        lead: makeLead(),
        instance: makeBaileysInstance(),
        proposedReplyText: 'Olá!',
        recentOutboundBodies: [],
        allowPriceDisclosure: false,
      });
      if (
        pausedAgent.allowed ||
        pausedAgent.reasonCode !== 'AGENT_PAUSED_OR_DISABLED' ||
        takeover.allowed ||
        takeover.reasonCode !== 'HUMAN_TAKEOVER_ACTIVE'
      ) {
        throw new Error('Pausa do agente ou human_takeover não bloqueou resposta da IA.');
      }
      return 'Pausa individual do agente e human_takeover bloquearam respostas automáticas.';
    }
  );

  // 11. Guardrail de preço não autorizado e promessas proibidas no Agente IA
  await runCase(
    11,
    'AI_PRICE_AND_PROMISE_GUARD',
    '11. Bloqueio de preço não autorizado e promessas proibidas pela IA (com aviso humano)',
    () => {
      const priceLeak = evaluateAIMessageSafetyGate({
        inboundVerified: true,
        emergencyPauseAll: false,
        protectionLevel: 'normal',
        agentEnabled: true,
        agentPausedManually: false,
        sessionStatus: 'active',
        humanTakeoverActive: false,
        optOutRequestedOrActive: false,
        lead: makeLead(),
        instance: makeBaileysInstance(),
        proposedReplyText: 'O site custa R$ 1.500 em 3x.',
        recentOutboundBodies: [],
        allowPriceDisclosure: false,
      });
      const promiseLeak = evaluateAIMessageSafetyGate({
        inboundVerified: true,
        emergencyPauseAll: false,
        protectionLevel: 'normal',
        agentEnabled: true,
        agentPausedManually: false,
        sessionStatus: 'active',
        humanTakeoverActive: false,
        optOutRequestedOrActive: false,
        lead: makeLead(),
        instance: makeBaileysInstance(),
        proposedReplyText: 'Garantimos lucro 100% garantido no primeiro mês!',
        recentOutboundBodies: [],
        allowPriceDisclosure: true,
      });
      if (
        priceLeak.allowed ||
        !priceLeak.mustTriggerHumanNotice ||
        promiseLeak.allowed ||
        promiseLeak.reasonCode !== 'UNAUTHORIZED_PROMISE_OR_DISCOUNT'
      ) {
        throw new Error('Guardrails de preço/promessa da IA falharam.');
      }
      return 'Divulgação de preço não autorizada e promessas proibidas bloqueadas com disparo de aviso.';
    }
  );

  // 12. Parada global de emergência (PAUSAR TODOS OS ENVIOS)
  await runCase(
    12,
    'EMERGENCY_PAUSE_ALL_STOPS_ALL',
    '12. Interrupção imediata de envios e IA pelo botão PAUSAR TODOS OS ENVIOS',
    () => {
      const sendRes = validateAndAuthorizeOutboundSend({
        purpose: 'campaign',
        mode: 'real',
        toPhone: '5511999998888',
        instance: makeBaileysInstance(),
        lead: makeLead(),
        optOutMatch: false,
        emergencyPauseAll: true,
        protectionLevel: 'normal',
        idempotencyKey: 't12_emerg',
        alreadySentIdempotency: false,
        planDailyLimit: 1000,
        ownerSentToday: 0,
      });
      const aiRes = evaluateAIMessageSafetyGate({
        inboundVerified: true,
        emergencyPauseAll: true,
        protectionLevel: 'normal',
        agentEnabled: true,
        agentPausedManually: false,
        sessionStatus: 'active',
        humanTakeoverActive: false,
        optOutRequestedOrActive: false,
        lead: makeLead(),
        instance: makeBaileysInstance(),
        proposedReplyText: 'Olá!',
        recentOutboundBodies: [],
        allowPriceDisclosure: false,
      });
      if (sendRes.allowed || sendRes.blockCode !== 'EMERGENCY_PAUSE_ACTIVE' || aiRes.allowed) {
        throw new Error('Parada de emergência não interrompeu envios e IA.');
      }
      return 'Envios e respostas da IA bloqueados instantaneamente sob emergencyPauseAll=true.';
    }
  );

  // 13. Opt-out persistente bloqueia reenvios mesmo após reimportação
  await runCase(
    13,
    'PERSISTENT_OPT_OUT_PROTECTION',
    '13. Bloqueio permanente após opt-out (mesmo se o lead for reimportado)',
    () => {
      if (!detectsOptOutIntent('PARAR de mandar mensagens')) {
        throw new Error('Detector textual de opt-out falhou.');
      }
      const res = validateAndAuthorizeOutboundSend({
        purpose: 'campaign',
        mode: 'real',
        toPhone: '5511999998888',
        instance: makeBaileysInstance(),
        lead: makeLead({ optOutStatus: false }),
        optOutMatch: true,
        emergencyPauseAll: false,
        protectionLevel: 'normal',
        idempotencyKey: 't13_optout',
        alreadySentIdempotency: false,
        planDailyLimit: 1000,
        ownerSentToday: 0,
      });
      if (res.allowed || res.blockCode !== 'OPT_OUT_ACTIVE') {
        throw new Error('Opt-out persistente não bloqueou o reenvio.');
      }
      return 'Registro permanente opt_out_registry bloqueou novo envio com segurança.';
    }
  );

  // 14. Comportamento fail-closed em falha de validação
  await runCase(
    14,
    'FAIL_CLOSED_VALIDATION_GUARD',
    '14. Comportamento fail-closed quando serviço de validação está indisponível',
    () => {
      const res = validateAndAuthorizeOutboundSend({
        purpose: 'campaign',
        mode: 'real',
        toPhone: '5511999998888',
        instance: makeBaileysInstance(),
        lead: makeLead(),
        optOutMatch: false,
        emergencyPauseAll: false,
        protectionLevel: 'normal',
        idempotencyKey: 't14_fail_closed',
        alreadySentIdempotency: false,
        planDailyLimit: 1000,
        ownerSentToday: 0,
        validationServiceHealthy: false,
      });
      if (res.allowed || res.blockCode !== 'VALIDATION_SERVICE_UNAVAILABLE') {
        throw new Error('Sistema não bloqueou envio em modo fail-closed.');
      }
      return 'Falha na validação resultou em bloqueio seguro (fail-closed) sem vazar envio.';
    }
  );

  const passedCount = results.filter((r) => r.passed).length;
  return {
    ok: passedCount === results.length,
    passedCount,
    totalCount: results.length,
    executedAt: new Date().toISOString(),
    sandboxIsolated: true,
    results,
  };
}
