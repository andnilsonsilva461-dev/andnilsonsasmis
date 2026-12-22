import type { SiteProjectPayload } from '../db/schema.ts';

export type SiteTemplateKey =
  | 'barbearia_estetica'
  | 'clinica_saude'
  | 'advocacia_servicos'
  | 'delivery_local'
  | 'negocio_local';

export function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeHexColor(raw: string | undefined, fallback = '#16A36A'): string {
  const val = (raw || '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(val) ? val : fallback;
}

export function inferSiteTemplateKey(niche: string): SiteTemplateKey {
  const lower = (niche || '').toLowerCase();
  if (/barbear|cabel|sal[aã]o|est[eé]tica|manicure|beleza|sobrancelha|spa/.test(lower)) {
    return 'barbearia_estetica';
  }
  if (/cl[ií]nica|odonto|dentista|m[eé]dic|sa[uú]de|fisio|psic[oó]log|farm[aá]cia|vet/.test(lower)) {
    return 'clinica_saude';
  }
  if (/advoc|direito|jur[ií]dic|contab|consultor|escrit[oó]rio|imobili/.test(lower)) {
    return 'advocacia_servicos';
  }
  if (/deliver|restaurante|pizz|hamburgu|lanch|a[cç]a[ií]|padaria|comida|caf[eé]/.test(lower)) {
    return 'delivery_local';
  }
  return 'negocio_local';
}

export function defaultBrandColorForTemplate(key: SiteTemplateKey): string {
  switch (key) {
    case 'barbearia_estetica':
      return '#B45309';
    case 'clinica_saude':
      return '#0F766E';
    case 'advocacia_servicos':
      return '#1E3A8A';
    case 'delivery_local':
      return '#DC2626';
    default:
      return '#16A36A';
  }
}

export function buildFallbackSitePayload(params: {
  businessName: string;
  niche: string;
  city: string;
  phone: string;
}): SiteProjectPayload {
  const name = (params.businessName || 'Seu Negócio').trim();
  const niche = (params.niche || 'Atendimento Local').trim();
  const city = (params.city || 'sua região').trim();
  const templateKey = inferSiteTemplateKey(niche);
  const digits = (params.phone || '').replace(/\D/g, '');
  const formattedPhone =
    digits.length >= 12
      ? `+${digits.slice(0, 2)} (${digits.slice(2, 4)}) ${digits.slice(4, 9)}-${digits.slice(9)}`
      : digits.length >= 10
        ? `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`
        : 'Atendimento via WhatsApp';

  if (templateKey === 'barbearia_estetica') {
    return {
      headline: `${name}: visual impecável e horário marcado sem espera em ${city}`,
      subheadline: `Atendimento personalizado em ${niche.toLowerCase()} com agendamento rápido direto no WhatsApp e padrão elevado em cada detalhe.`,
      badgeText: `${niche} · ${city}`,
      aboutTitle: 'Experiência pensada para valorizar o seu estilo',
      aboutText: `Na ${name}, cada atendimento une técnica atualizada, ambiente acolhedor e pontualidade para quem busca resultado de confiança em ${city}.`,
      ctaText: 'Agendar horário no WhatsApp',
      services: [
        { title: 'Atendimento Personalizado', description: 'Diagnóstico rápido do seu estilo para indicar o melhor corte ou cuidado.' },
        { title: 'Agendamento Direto', description: 'Reserve seu horário em segundos pelo WhatsApp sem filas ou atrasos.' },
        { title: 'Acabamento Premium', description: 'Produtos selecionados e atenção minuciosa para você sair confiante.' },
      ],
      differentials: [
        `Localização prática em ${city}`,
        'Pontualidade e ambiente organizado',
        'Confirmação rápida pelo WhatsApp',
      ],
      testimonials: [
        { author: 'Cliente frequente', role: city, quote: `Atendimento pontual e resultado excelente sempre que vou à ${name}.` },
      ],
      faq: [
        { question: 'Como faço para agendar?', answer: 'Basta clicar no botão de WhatsApp e escolher o melhor horário disponível.' },
        { question: 'Atendem por ordem de chegada?', answer: 'Trabalhamos com horário marcado para garantir zero fila e atendimento exclusivo.' },
      ],
      whatsappDisplay: formattedPhone,
      cityLabel: city,
    };
  }

  if (templateKey === 'clinica_saude') {
    return {
      headline: `${name}: cuidado humano e atendimento ágil em ${city}`,
      subheadline: `Especialistas em ${niche.toLowerCase()} prontos para orientar você com clareza, acolhimento e agendamento facilitado.`,
      badgeText: `${niche} · ${city}`,
      aboutTitle: 'Saúde, confiança e acompanhamento próximo',
      aboutText: `A ${name} oferece estrutura moderna, equipe dedicada e comunicação transparente desde o primeiro contato em ${city}.`,
      ctaText: 'Agendar avaliação no WhatsApp',
      services: [
        { title: 'Avaliação Completa', description: 'Escuta atenta e plano de cuidado claro antes de qualquer procedimento.' },
        { title: 'Atendimento Ágil', description: 'Tire dúvidas e confirme horários diretamente pela nossa recepção no WhatsApp.' },
        { title: 'Estrutura Segura', description: 'Protocolos rigorosos de higiene, conforto e acompanhamento contínuo.' },
      ],
      differentials: [
        `Equipe qualificada em ${city}`,
        'Atendimento humanizado sem pressa',
        'Retorno rápido via WhatsApp',
      ],
      testimonials: [
        { author: 'Paciente atendido', role: city, quote: `Fui muito bem recebido na ${name}, tudo explicado com clareza desde a recepção.` },
      ],
      faq: [
        { question: 'Como agendar minha consulta?', answer: 'Clique em Agendar avaliação no WhatsApp para ver os horários desta semana.' },
        { question: 'Como tirar dúvidas antes de ir?', answer: 'Nossa equipe responde rapidamente pelo WhatsApp oficial.' },
      ],
      whatsappDisplay: formattedPhone,
      cityLabel: city,
    };
  }

  if (templateKey === 'advocacia_servicos') {
    return {
      headline: `${name}: orientação clara e atuação estratégica em ${city}`,
      subheadline: `Suporte especializado em ${niche.toLowerCase()} com atendimento direto, sigilo e foco na solução do seu caso.`,
      badgeText: `${niche} · ${city}`,
      aboutTitle: 'Clareza jurídica e acompanhamento transparente',
      aboutText: `Na ${name}, analisamos cada situação com rigor técnico e linguagem acessível para que você tome decisões seguras em ${city}.`,
      ctaText: 'Falar com especialista no WhatsApp',
      services: [
        { title: 'Análise Inicial do Caso', description: 'Entendimento objetivo dos fatos e documentos para orientar o melhor caminho.' },
        { title: 'Atendimento Direto', description: 'Comunicação rápida e transparente sem termos complicados.' },
        { title: 'Acompanhamento Contínuo', description: 'Atualizações claras sobre cada etapa do atendimento.' },
      ],
      differentials: [
        'Sigilo e postura ética rigorosa',
        'Atendimento ágil pelo WhatsApp',
        `Atuação dedicada em ${city}`,
      ],
      testimonials: [
        { author: 'Cliente atendido', role: city, quote: `Atendimento muito claro e responsável na ${name}, me senti seguro em todo o processo.` },
      ],
      faq: [
        { question: 'Como iniciar o atendimento?', answer: 'Envie uma mensagem pelo botão de WhatsApp relatando brevemente sua dúvida.' },
        { question: 'Atendem presencialmente e online?', answer: 'Sim, alinhamos o formato mais prático para o seu caso.' },
      ],
      whatsappDisplay: formattedPhone,
      cityLabel: city,
    };
  }

  if (templateKey === 'delivery_local') {
    return {
      headline: `${name}: pedido rápido e entrega quentinha em ${city}`,
      subheadline: `Qualidade artesanal em ${niche.toLowerCase()} com cardápio prático e pedido direto no WhatsApp sem complicação.`,
      badgeText: `${niche} · ${city}`,
      aboutTitle: 'Sabor fresco preparado na hora para você',
      aboutText: `Na ${name}, selecionamos ingredientes frescos todos os dias para entregar rápido e com padrão de excelência em ${city}.`,
      ctaText: 'Fazer pedido no WhatsApp',
      services: [
        { title: 'Cardápio Selecionado', description: 'Opções preparadas na hora com porções generosas e ingredientes frescos.' },
        { title: 'Entrega Ágil', description: 'Logística organizada para o seu pedido chegar rápido e bem embalado.' },
        { title: 'Pedido Sem Taxas Extras', description: 'Peça direto pelo WhatsApp com atendimento imediato.' },
      ],
      differentials: [
        `Entrega rápida em ${city}`,
        'Preparo fresco todos os dias',
        'Atendimento direto sem intermediários',
      ],
      testimonials: [
        { author: 'Cliente recorrente', role: city, quote: `Sempre peço na ${name}, chega rápido e muito bem embalado.` },
      ],
      faq: [
        { question: 'Como faço meu pedido?', answer: 'Clique em Fazer pedido no WhatsApp para receber o cardápio atualizado.' },
        { question: 'Quais regiões atendem?', answer: `Entregamos em ${city} e bairros próximos.` },
      ],
      whatsappDisplay: formattedPhone,
      cityLabel: city,
    };
  }

  return {
    headline: `${name}: atendimento de confiança e resposta rápida em ${city}`,
    subheadline: `Soluções em ${niche.toLowerCase()} com atendimento próximo, clareza e contato direto pelo WhatsApp.`,
    badgeText: `${niche} · ${city}`,
    aboutTitle: `Por que escolher a ${name}`,
    aboutText: `Atuamos em ${city} com foco em qualidade, agilidade e relacionamento próximo para entregar exatamente o que você precisa.`,
    ctaText: 'Solicitar atendimento no WhatsApp',
    services: [
      { title: 'Atendimento Consultivo', description: 'Entendemos sua necessidade antes de indicar a melhor solução.' },
      { title: 'Agilidade no WhatsApp', description: 'Resposta rápida para tirar dúvidas, confirmar disponibilidade e agendar.' },
      { title: 'Qualidade Garantida', description: 'Compromisso com prazos, clareza e satisfação em cada entrega.' },
    ],
    differentials: [
      `Referência local em ${city}`,
      'Contato direto sem burocracia',
      'Transparência do início ao fim',
    ],
    testimonials: [
      { author: 'Cliente local', role: city, quote: `Excelente experiência com a ${name}, atendimento rápido e muito atencioso.` },
    ],
    faq: [
      { question: 'Como funciona o atendimento?', answer: 'Clique no botão de WhatsApp abaixo para falar direto com nossa equipe.' },
      { question: 'Qual a região de atendimento?', answer: `Atendemos clientes em ${city} e região.` },
    ],
    whatsappDisplay: formattedPhone,
    cityLabel: city,
  };
}

export function renderSitePreviewHtml(params: {
  businessName: string;
  niche: string;
  city: string;
  address: string;
  phone: string;
  slug: string;
  brandColor: string;
  templateKey: string;
  priceBrl: number;
  payload: SiteProjectPayload;
  mode: 'preview' | 'published';
  checkoutUrl?: string;
}): string {
  const accent = sanitizeHexColor(params.brandColor, '#16A36A');
  const p = params.payload;
  const cleanPhone = (params.phone || '').replace(/\D/g, '');
  const waPhone =
    cleanPhone.length === 10 || cleanPhone.length === 11 ? `55${cleanPhone}` : cleanPhone;
  const waMessage = encodeURIComponent(
    `Olá! Vi o site da ${params.businessName} e gostaria de mais informações.`
  );
  const waHref = waPhone ? `https://wa.me/${waPhone}?text=${waMessage}` : '#contato';
  const safeCheckoutUrl =
    params.checkoutUrl && /^(\/|https?:\/\/)/i.test(params.checkoutUrl)
      ? params.checkoutUrl
      : `/checkout-pix/${encodeURIComponent(params.slug)}`;

  const isDarkTheme =
    params.templateKey === 'barbearia_estetica' || params.templateKey === 'advocacia_servicos';
  const heroBg = isDarkTheme ? '#0F172A' : '#F8FAFC';
  const heroText = isDarkTheme ? '#F8FAFC' : '#0F172A';
  const heroSub = isDarkTheme ? '#CBD5E1' : '#475569';
  const heroCardBg = isDarkTheme ? '#1E293B' : '#FFFFFF';
  const heroCardBorder = isDarkTheme ? 'rgba(255,255,255,0.12)' : '#E2E8F0';

  const servicesHtml = (p.services || [])
    .slice(0, 4)
    .map(
      (srv, idx) => `
      <article class="card">
        <span class="card-num">0${idx + 1}</span>
        <h3>${escapeHtml(srv.title)}</h3>
        <p>${escapeHtml(srv.description)}</p>
      </article>`
    )
    .join('\n');

  const diffsHtml = (p.differentials || [])
    .slice(0, 5)
    .map(
      (item) => `
      <li>
        <span class="check-dot" aria-hidden="true">&#10003;</span>
        <span>${escapeHtml(item)}</span>
      </li>`
    )
    .join('\n');

  const faqHtml = (p.faq || [])
    .slice(0, 4)
    .map(
      (f) => `
      <div class="faq-item">
        <h4>${escapeHtml(f.question)}</h4>
        <p>${escapeHtml(f.answer)}</p>
      </div>`
    )
    .join('\n');

  const previewRibbon =
    params.mode === 'preview'
      ? `
    <div class="preview-ribbon" role="region" aria-label="Barra de prévia">
      <div class="preview-ribbon-inner">
        <div class="preview-meta">
          <strong>Prévia exclusiva para ${escapeHtml(params.businessName)}</strong>
          <span>Layout demonstrativo · Pronto para ativar no seu domínio</span>
        </div>
        <a class="preview-cta" href="${escapeHtml(safeCheckoutUrl)}">
          Ativar este site via Pix (R$ ${Number(params.priceBrl || 497).toFixed(2).replace('.', ',')})
        </a>
      </div>
    </div>`
      : '';

  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(params.businessName)} — ${escapeHtml(p.badgeText || params.niche)}</title>
  <meta name="description" content="${escapeHtml(p.subheadline)}" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;700&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap" rel="stylesheet" />
  <style>
    :root {
      --accent: ${accent};
      --bg: #ffffff;
      --surface: #f8fafc;
      --ink: #0f172a;
      --muted: #475569;
      --border: #e2e8f0;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'DM Sans', system-ui, -apple-system, sans-serif;
      color: var(--ink);
      background: var(--bg);
      line-height: 1.6;
      -webkit-font-smoothing: antialiased;
    }
    h1, h2, h3, h4 {
      font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
      line-height: 1.18;
      letter-spacing: -0.02em;
    }
    a { color: inherit; text-decoration: none; }
    .container { max-width: 1120px; margin: 0 auto; padding: 0 24px; }
    .preview-ribbon {
      background: #101828;
      color: #f8fafc;
      border-bottom: 1px solid rgba(255,255,255,0.12);
      position: sticky;
      top: 0;
      z-index: 40;
    }
    .preview-ribbon-inner {
      max-width: 1120px;
      margin: 0 auto;
      padding: 10px 24px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      font-size: 13px;
    }
    .preview-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
    .preview-meta span { color: #cbd5e1; font-size: 12px; }
    .preview-cta {
      background: var(--accent);
      color: #ffffff;
      font-weight: 700;
      font-size: 12px;
      padding: 8px 16px;
      border-radius: 8px;
      white-space: nowrap;
    }
    .topbar {
      border-bottom: 1px solid var(--border);
      background: #ffffff;
    }
    .topbar-inner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      height: 68px;
    }
    .brand {
      font-family: 'Plus Jakarta Sans', sans-serif;
      font-weight: 800;
      font-size: 18px;
      color: var(--ink);
    }
    .nav-links {
      display: flex;
      align-items: center;
      gap: 24px;
      font-size: 14px;
      color: var(--muted);
    }
    .nav-links a:hover { color: var(--ink); }
    .btn-primary {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      background: var(--accent);
      color: #ffffff;
      font-weight: 700;
      font-size: 14px;
      padding: 12px 22px;
      border-radius: 10px;
      transition: opacity 0.15s ease;
    }
    .btn-primary:hover { opacity: 0.92; }
    .btn-secondary {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border: 1px solid var(--border);
      background: #ffffff;
      color: var(--ink);
      font-weight: 600;
      font-size: 14px;
      padding: 12px 20px;
      border-radius: 10px;
    }
    .hero {
      background: ${heroBg};
      color: ${heroText};
      padding: 72px 0;
      border-bottom: 1px solid var(--border);
    }
    .hero-grid {
      display: grid;
      grid-template-columns: 1.25fr 0.75fr;
      gap: 40px;
      align-items: center;
    }
    .kicker {
      font-size: 13px;
      font-weight: 600;
      color: ${isDarkTheme ? '#94A3B8' : 'var(--accent)'};
      margin-bottom: 14px;
    }
    .hero h1 {
      font-size: clamp(2rem, 4vw, 3.1rem);
      margin-bottom: 18px;
      text-wrap: balance;
    }
    .hero p.lead {
      font-size: 17px;
      color: ${heroSub};
      max-width: 58ch;
      margin-bottom: 28px;
    }
    .hero-actions { display: flex; flex-wrap: wrap; gap: 12px; }
    .hero-panel {
      background: ${heroCardBg};
      border: 1px solid ${heroCardBorder};
      border-radius: 16px;
      padding: 28px;
    }
    .hero-panel h3 { font-size: 16px; margin-bottom: 16px; }
    .diff-list { list-style: none; display: flex; flex-direction: column; gap: 12px; font-size: 14px; color: ${heroSub}; }
    .diff-list li { display: flex; align-items: flex-start; gap: 10px; }
    .check-dot {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 20px;
      height: 20px;
      border-radius: 6px;
      background: var(--accent);
      color: #ffffff;
      font-size: 12px;
      font-weight: 700;
      flex-shrink: 0;
      margin-top: 2px;
    }
    section.block { padding: 64px 0; border-bottom: 1px solid var(--border); }
    section.block.alt { background: var(--surface); }
    .section-head { max-width: 640px; margin-bottom: 36px; }
    .section-head h2 { font-size: 28px; margin-bottom: 10px; }
    .section-head p { color: var(--muted); font-size: 15px; }
    .grid-3 {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 20px;
    }
    .card {
      background: #ffffff;
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 24px;
    }
    .card-num {
      display: inline-block;
      font-size: 12px;
      font-weight: 700;
      color: var(--accent);
      margin-bottom: 10px;
    }
    .card h3 { font-size: 18px; margin-bottom: 8px; }
    .card p { font-size: 14px; color: var(--muted); }
    .about-split {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 32px;
      align-items: start;
    }
    .quote-box {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 24px;
    }
    .quote-box p { font-size: 15px; color: var(--ink); margin-bottom: 12px; }
    .quote-author { font-size: 13px; color: var(--muted); }
    .faq-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }
    .faq-item { background: #ffffff; border: 1px solid var(--border); border-radius: 12px; padding: 20px; }
    .faq-item h4 { font-size: 15px; margin-bottom: 8px; }
    .faq-item p { font-size: 14px; color: var(--muted); }
    .cta-band {
      padding: 64px 0;
      background: #0F172A;
      color: #F8FAFC;
      text-align: center;
    }
    .cta-band h2 { font-size: 30px; margin-bottom: 12px; }
    .cta-band p { color: #CBD5E1; max-width: 540px; margin: 0 auto 24px; }
    footer {
      padding: 28px 0;
      background: #0B0F17;
      color: #94A3B8;
      font-size: 13px;
    }
    .footer-inner {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 12px;
    }
    @media (max-width: 860px) {
      .hero-grid, .grid-3, .about-split, .faq-grid { grid-template-columns: 1fr; }
      .nav-links { display: none; }
      .hero { padding: 48px 0; }
    }
  </style>
</head>
<body>
  ${previewRibbon}
  <header class="topbar">
    <div class="container topbar-inner">
      <a href="#topo" class="brand">${escapeHtml(params.businessName)}</a>
      <nav class="nav-links" aria-label="Menu">
        <a href="#servicos">Serviços</a>
        <a href="#sobre">Sobre</a>
        <a href="#duvidas">Dúvidas</a>
        <a href="#contato">Contato</a>
      </nav>
      <a href="${escapeHtml(waHref)}" target="_blank" rel="noopener noreferrer" class="btn-primary">
        WhatsApp
      </a>
    </div>
  </header>

  <main id="topo">
    <section class="hero">
      <div class="container hero-grid">
        <div>
          <p class="kicker">${escapeHtml(p.badgeText || `${params.niche} · ${params.city}`)}</p>
          <h1>${escapeHtml(p.headline)}</h1>
          <p class="lead">${escapeHtml(p.subheadline)}</p>
          <div class="hero-actions">
            <a href="${escapeHtml(waHref)}" target="_blank" rel="noopener noreferrer" class="btn-primary">
              ${escapeHtml(p.ctaText || 'Falar no WhatsApp')}
            </a>
            <a href="#servicos" class="btn-secondary" style="background:transparent;color:${heroText};border-color:${heroCardBorder};">
              Ver detalhes
            </a>
          </div>
        </div>
        <div class="hero-panel">
          <h3>Por que clientes escolhem a ${escapeHtml(params.businessName)}</h3>
          <ul class="diff-list">
            ${diffsHtml}
          </ul>
        </div>
      </div>
    </section>

    <section id="servicos" class="block alt">
      <div class="container">
        <div class="section-head">
          <h2>Como podemos ajudar você hoje</h2>
          <p>Atendimento focado em praticidade, confiança e contato rápido em ${escapeHtml(p.cityLabel || params.city || 'sua região')}.</p>
        </div>
        <div class="grid-3">
          ${servicesHtml}
        </div>
      </div>
    </section>

    <section id="sobre" class="block">
      <div class="container about-split">
        <div>
          <h2 style="font-size:28px;margin-bottom:14px;">${escapeHtml(p.aboutTitle || params.businessName)}</h2>
          <p style="color:var(--muted);font-size:15px;margin-bottom:18px;">${escapeHtml(p.aboutText)}</p>
          <p style="font-size:14px;color:var(--ink);"><strong>Região:</strong> ${escapeHtml(params.address || params.city || 'Atendimento local')}</p>
          <p style="font-size:14px;color:var(--ink);margin-top:6px;"><strong>Contato:</strong> ${escapeHtml(p.whatsappDisplay || params.phone || 'Via WhatsApp')}</p>
        </div>
        <div class="quote-box">
          ${(p.testimonials || [])
            .slice(0, 1)
            .map(
              (t) => `
              <p>"${escapeHtml(t.quote)}"</p>
              <div class="quote-author">${escapeHtml(t.author)} · ${escapeHtml(t.role)}</div>`
            )
            .join('')}
        </div>
      </div>
    </section>

    <section id="duvidas" class="block alt">
      <div class="container">
        <div class="section-head">
          <h2>Perguntas frequentes</h2>
        </div>
        <div class="faq-grid">
          ${faqHtml}
        </div>
      </div>
    </section>

    <section id="contato" class="cta-band">
      <div class="container">
        <h2>Pronto para falar com a ${escapeHtml(params.businessName)}?</h2>
        <p>Clique abaixo para abrir o WhatsApp agora e receber atendimento direto com nossa equipe.</p>
        <a href="${escapeHtml(waHref)}" target="_blank" rel="noopener noreferrer" class="btn-primary">
          ${escapeHtml(p.ctaText || 'Chamar no WhatsApp')}
        </a>
      </div>
    </section>
  </main>

  <footer>
    <div class="container footer-inner">
      <span>${escapeHtml(params.businessName)} · ${escapeHtml(params.city || params.niche)}</span>
      <span>Atendimento direto via WhatsApp</span>
    </div>
  </footer>
</body>
</html>`;
}

export function renderPixCheckoutHtml(params: {
  businessName: string;
  slug: string;
  amountBrl: number;
  txid: string;
  pixPayload: string;
  qrDataUrl: string;
  status: string;
  beneficiaryName: string;
  siteUrl: string;
  previewUrl: string;
}): string {
  const isPaid = params.status === 'paid';
  const formattedAmount = `R$ ${Number(params.amountBrl || 0).toFixed(2).replace('.', ',')}`;

  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Ativação via Pix — ${escapeHtml(params.businessName)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;700&family=JetBrains+Mono:wght@500&family=Plus+Jakarta+Sans:wght@600;700&display=swap" rel="stylesheet" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'DM Sans', system-ui, sans-serif;
      background: #F8FAFC;
      color: #101828;
      padding: 32px 16px;
      line-height: 1.5;
    }
    .wrap {
      max-width: 560px;
      margin: 0 auto;
      background: #FFFFFF;
      border: 1px solid #EAECF0;
      border-radius: 16px;
      padding: 28px;
    }
    h1 { font-family: 'Plus Jakarta Sans', sans-serif; font-size: 22px; margin-bottom: 6px; }
    .sub { color: #667085; font-size: 14px; margin-bottom: 20px; }
    .amount-box {
      background: #F9FAFB;
      border: 1px solid #EAECF0;
      border-radius: 12px;
      padding: 16px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 20px;
    }
    .amount { font-family: 'JetBrains Mono', monospace; font-size: 24px; font-weight: 600; color: #16A36A; }
    .qr-wrap {
      text-align: center;
      padding: 20px;
      border: 1px solid #EAECF0;
      border-radius: 12px;
      margin-bottom: 18px;
    }
    .qr-wrap img { width: 220px; height: 220px; display: block; margin: 0 auto 10px; }
    .code-box {
      width: 100%;
      font-family: 'JetBrains Mono', monospace;
      font-size: 12px;
      padding: 12px;
      border: 1px solid #D0D5DD;
      border-radius: 10px;
      background: #F9FAFB;
      color: #101828;
      resize: none;
      margin-bottom: 12px;
    }
    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      height: 44px;
      background: #16A36A;
      color: #FFFFFF;
      border: none;
      border-radius: 10px;
      font-weight: 700;
      font-size: 14px;
      cursor: pointer;
      text-decoration: none;
    }
    .btn-ghost {
      margin-top: 10px;
      background: #FFFFFF;
      color: #101828;
      border: 1px solid #D0D5DD;
    }
    .paid-banner {
      background: #ECFDF5;
      border: 1px solid #A7F3D0;
      color: #065F46;
      border-radius: 12px;
      padding: 18px;
      margin-bottom: 18px;
    }
    .meta { font-size: 12px; color: #667085; margin-top: 16px; text-align: center; }
  </style>
</head>
<body>
  <div class="wrap">
    <h1>Ativação do Site — ${escapeHtml(params.businessName)}</h1>
    <p class="sub">Favorecido: ${escapeHtml(params.beneficiaryName || 'Outvance Pixel')} · Referência: ${escapeHtml(params.txid)}</p>

    <div class="amount-box">
      <span style="font-size:13px;color:#475467;">Valor para publicação</span>
      <span class="amount">${escapeHtml(formattedAmount)}</span>
    </div>

    ${
      isPaid
        ? `<div class="paid-banner">
            <strong>Pagamento Pix confirmado!</strong>
            <p style="margin-top:6px;font-size:14px;">O site oficial da ${escapeHtml(params.businessName)} já foi publicado e está pronto para uso.</p>
          </div>
          <a class="btn" href="${escapeHtml(params.siteUrl)}">Abrir Site Publicado</a>`
        : `<div class="qr-wrap">
            ${params.qrDataUrl ? `<img src="${escapeHtml(params.qrDataUrl)}" alt="QR Code Pix" />` : ''}
            <p style="font-size:13px;color:#475467;">Escaneie o QR Code no aplicativo do seu banco ou copie o código abaixo.</p>
          </div>
          <textarea id="pix-code" class="code-box" rows="3" readonly>${escapeHtml(params.pixPayload)}</textarea>
          <button type="button" class="btn" onclick="navigator.clipboard.writeText(document.getElementById('pix-code').value).then(() => { this.textContent = 'Código Pix copiado!'; })">Copiar código Pix (Copia e Cola)</button>
          <a class="btn btn-ghost" href="${escapeHtml(params.previewUrl)}">Voltar para a prévia do site</a>`
    }

    <p class="meta">Liberação automática após confirmação do pagamento.</p>
  </div>
</body>
</html>`;
}
