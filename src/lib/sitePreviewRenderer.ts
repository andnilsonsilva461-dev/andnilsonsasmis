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
      headline: `Corte e cuidado com hora marcada em ${city}`,
      subheadline: 'Escolha o serviço e combine o melhor horário pelo WhatsApp.',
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
      testimonials: [],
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
      headline: `Cuidado com atenção e clareza em ${city}`,
      subheadline: 'Tire suas dúvidas e agende pelo WhatsApp.',
      badgeText: `${niche} · ${city}`,
      aboutTitle: 'Saúde, confiança e acompanhamento próximo',
      aboutText: `A ${name} oferece atendimento atencioso e comunicação transparente desde o primeiro contato em ${city}.`,
      ctaText: 'Agendar avaliação no WhatsApp',
      services: [
        { title: 'Avaliação Completa', description: 'Escuta atenta e plano de cuidado claro antes de qualquer procedimento.' },
        { title: 'Atendimento Ágil', description: 'Tire dúvidas e confirme horários diretamente pela nossa recepção no WhatsApp.' },
        { title: 'Estrutura Segura', description: 'Protocolos rigorosos de higiene, conforto e acompanhamento contínuo.' },
      ],
      differentials: [
        `Atendimento em ${city}`,
        'Atendimento humanizado sem pressa',
        'Retorno rápido via WhatsApp',
      ],
      testimonials: [],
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
      headline: `Orientação jurídica clara em ${city}`,
      subheadline: 'Explique o seu caso e saiba quais são os próximos passos.',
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
      testimonials: [],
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
      headline: `Peça direto pelo WhatsApp em ${city}`,
      subheadline: 'Veja as opções e faça o seu pedido sem complicação.',
      badgeText: `${niche} · ${city}`,
      aboutTitle: 'Sabor fresco preparado na hora para você',
      aboutText: `Na ${name}, selecionamos ingredientes frescos todos os dias para entregar rápido e com padrão de excelência em ${city}.`,
      ctaText: 'Fazer pedido no WhatsApp',
      services: [
        { title: 'Cardápio Selecionado', description: 'Opções preparadas na hora com porções generosas e ingredientes frescos.' },
        { title: 'Entrega Ágil', description: 'Logística organizada para o seu pedido chegar rápido e bem embalado.' },
        { title: 'Pedido Direto', description: 'Peça pelo WhatsApp, sem precisar instalar aplicativo.' },
      ],
      differentials: [
        `Entrega rápida em ${city}`,
        'Preparo fresco todos os dias',
        'Atendimento direto sem intermediários',
      ],
      testimonials: [],
      faq: [
        { question: 'Como faço meu pedido?', answer: 'Clique em Fazer pedido no WhatsApp para receber o cardápio atualizado.' },
        { question: 'Quais regiões atendem?', answer: `Entregamos em ${city} e bairros próximos.` },
      ],
      whatsappDisplay: formattedPhone,
      cityLabel: city,
    };
  }

  return {
    headline: `Atendimento direto em ${city}`,
    subheadline: 'Conte o que você precisa e receba orientação pelo WhatsApp.',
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
      `Atendimento em ${city}`,
      'Contato direto sem burocracia',
      'Transparência do início ao fim',
    ],
    testimonials: [],
    faq: [
      { question: 'Como funciona o atendimento?', answer: 'Clique no botão de WhatsApp abaixo para falar direto com nossa equipe.' },
      { question: 'Qual a região de atendimento?', answer: `Atendemos clientes em ${city} e região.` },
    ],
    whatsappDisplay: formattedPhone,
    cityLabel: city,
  };
}

// Identidade visual própria por ramo: fontes, fundo do topo, seções alternadas e cantos.
const THEMES: Record<SiteTemplateKey, { display: string; body: string; page: string; text: string; hero: string; ink: string; soft: string; radius: string; arch: string; caps: boolean }> = {
  barbearia_estetica: { display: 'Oswald', body: 'Figtree', page: '#141110', text: '#EDE6DD', hero: '#0C0A09', ink: '#F7F1E8', soft: '#1E1917', radius: '2px', arch: '999px 999px 0 0', caps: true },
  clinica_saude: { display: 'Fraunces', body: 'Figtree', page: '#FFFDFB', text: '#2B2523', hero: '#F4E9E3', ink: '#2B1B17', soft: '#F8F1ED', radius: '999px', arch: '999px 999px 24px 24px', caps: false },
  advocacia_servicos: { display: 'EB Garamond', body: 'Inter', page: '#FFFFFF', text: '#1C2230', hero: '#101B33', ink: '#F4F1E8', soft: '#F3F1EC', radius: '0px', arch: '0', caps: false },
  delivery_local: { display: 'Bricolage Grotesque', body: 'Nunito Sans', page: '#FFFDF8', text: '#2A1A10', hero: '#FFE09A', ink: '#2A1205', soft: '#FFF4DC', radius: '24px', arch: '50%', caps: false },
  negocio_local: { display: 'Sora', body: 'DM Sans', page: '#FFFFFF', text: '#1C2230', hero: '#0F172A', ink: '#F8FAFC', soft: '#F1F5F9', radius: '12px', arch: '24px', caps: false },
};

// Texto claro ou escuro sobre a cor do cliente, para nunca ficar ilegível.
function textOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#000000' : '#FFFFFF';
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

  const t = THEMES[params.templateKey as SiteTemplateKey] || THEMES.negocio_local;
  const onAccent = textOn(accent);
  const place = params.address || params.city;
  const waAttrs = `href="${escapeHtml(waHref)}" target="_blank" rel="noopener noreferrer"`;
  const cta = escapeHtml(p.ctaText || 'Falar no WhatsApp');
  const font = (name: string) => name.replace(/ /g, '+');
  // Nomes vindos do Google Maps trazem slogan: "Loja X - Barbearia por..." vira "Loja X".
  const nameParts = params.businessName.split(/\s+[-–|•]\s+/);
  const isGeneric = /^(cl[ií]nica( de est[eé]tica)?|barbearia|sal[aã]o( de beleza)?|studio|est[uú]dio)$/i.test(nameParts[0].trim());
  const shortName = (isGeneric && nameParts[1] ? nameParts[1] : nameParts[0]).trim() || params.businessName;

  const servicesHtml = (p.services || [])
    .slice(0, 4)
    .map((s) => `<article><h3>${escapeHtml(s.title)}</h3><p>${escapeHtml(s.description)}</p></article>`)
    .join('');
  const diffsHtml = (p.differentials || [])
    .slice(0, 5)
    .map((d) => `<li>${escapeHtml(d)}</li>`)
    .join('');
  // Só aceita imagens em https (o conteúdo vem do formulário).
  const isImg = (u: unknown): u is string => typeof u === 'string' && /^https:\/\/\S+$/i.test(u);
  const logo = isImg(p.client?.logoUrl) ? p.client.logoUrl : '';
  const photos = (Array.isArray(p.client?.photos) ? p.client.photos : []).filter(isImg).slice(0, 6);
  const brandHtml = logo
    ? `<img class="logo" src="${escapeHtml(logo)}" alt="${escapeHtml(params.businessName)}">`
    : `<span>${escapeHtml(shortName)}</span>`;
  // A primeira foto vira destaque no topo; sem foto, um monograma do negócio.
  const heroArt = photos[0]
    ? `<img class="art" src="${escapeHtml(photos[0])}" alt="${escapeHtml(shortName)}">`
    : `<div class="art mono" aria-hidden="true">${escapeHtml(shortName.charAt(0).toUpperCase())}</div>`;
  const galleryHtml = photos
    .slice(1)
    .map((u, i) => `<img src="${escapeHtml(u)}" alt="Foto ${i + 1} de ${escapeHtml(params.businessName)}" loading="lazy">`)
    .join('');
  const faqHtml = (p.faq || [])
    .slice(0, 4)
    .map((f) => `<details><summary>${escapeHtml(f.question)}</summary><p>${escapeHtml(f.answer)}</p></details>`)
    .join('');

  // Dados estruturados para o Google; "<" escapado para não fechar a tag script.
  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    name: params.businessName,
    description: p.subheadline,
    telephone: waPhone ? `+${waPhone}` : undefined,
    address: place || undefined,
  }).replace(/</g, '\\u003c');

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
<title>${escapeHtml(params.businessName)} | ${escapeHtml(params.niche)}${params.city ? ` em ${escapeHtml(params.city)}` : ''}</title>
<meta name="description" content="${escapeHtml(p.subheadline)}" />
<script type="application/ld+json">${jsonLd}</script>
<link href="https://fonts.googleapis.com/css2?family=${font(t.display)}:wght@600&family=${font(t.body)}:wght@400;700&display=swap" rel="stylesheet" />
<style>
*{box-sizing:border-box;margin:0;padding:0}
html{scroll-behavior:smooth}
body{font:400 17px/1.65 '${t.body}',system-ui,sans-serif;color:${t.text};background:${t.page}}
h1,h2,h3{font-family:'${t.display}',system-ui,serif;font-weight:600;line-height:1.08;text-wrap:balance;${t.caps ? 'text-transform:uppercase;' : ''}}
h2{font-size:clamp(1.6rem,3.5vw,2.3rem);margin-bottom:24px}
a{color:inherit;text-decoration:none}
:focus-visible{outline:3px solid ${accent};outline-offset:3px}
.wrap{max-width:1040px;margin:0 auto;padding:0 24px}
.preview-ribbon{background:#101828;color:#fff;font-size:13px}
.preview-ribbon-inner{max-width:1040px;margin:0 auto;padding:10px 24px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px}
.preview-meta{display:flex;flex-wrap:wrap;gap:10px}
.preview-cta,.btn{background:${accent};color:${onAccent};font-weight:700;border-radius:${t.radius};padding:14px 26px;display:inline-block}
.preview-cta{padding:8px 14px}
.top{background:${t.hero};color:${t.ink}}
header{display:flex;justify-content:space-between;align-items:center;gap:16px;padding-top:22px;padding-bottom:22px;font:600 21px '${t.display}',serif;border-bottom:1px solid rgba(128,128,128,.25)}
header a:last-child{flex:none;font:700 14px '${t.body}',sans-serif;border:2px solid ${accent};border-radius:${t.radius};padding:9px 18px}
.hero{display:grid;grid-template-columns:1.2fr .8fr;gap:56px;align-items:center;padding-top:clamp(40px,7vw,88px);padding-bottom:clamp(48px,8vw,96px)}
h1{font-size:clamp(2.3rem,5.6vw,4.2rem);margin-bottom:22px}
.hero p{max-width:46ch;margin-bottom:34px;font-size:1.15rem;opacity:.85}
.art{width:100%;aspect-ratio:4/5;max-height:520px;object-fit:cover;border-radius:${t.arch}}
.mono{display:grid;place-items:center;background:${accent};color:${onAccent};font:600 clamp(7rem,18vw,15rem)/1 '${t.display}',serif;box-shadow:inset 0 0 0 14px ${accent},inset 0 0 0 16px ${onAccent}}
@media(max-width:759px){.hero{grid-template-columns:1fr;gap:36px}.art{aspect-ratio:4/3;max-height:300px}.hero .btn{display:none}.mono{display:none}}
section{padding:72px 0}
.soft{background:${t.soft}}
.services article{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.3fr);gap:8px 40px;padding:28px 0;border-top:1px solid rgba(128,128,128,.35)}
.services h3{font-size:clamp(1.4rem,3vw,2rem)}
.services p{opacity:.8}
@media(max-width:600px){.services article{grid-template-columns:1fr}}
.logo{max-height:56px;max-width:200px}
.gallery{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px}
.gallery img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:${t.radius}}
.about{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:48px}
.about ul{padding-left:20px}
.about li{margin-bottom:12px}
.about li::marker{color:${accent}}
details{border-bottom:1px solid rgba(128,128,128,.35);padding:18px 0;max-width:720px}
summary{font-weight:700;cursor:pointer}
details p{margin-top:10px}
.end{text-align:center}
.end p{margin-bottom:24px}
footer{padding:32px 0 96px;font-size:14px;background:${t.hero};color:${t.ink}}
.float{position:fixed;left:16px;right:16px;bottom:calc(12px + env(safe-area-inset-bottom,0px));text-align:center;box-shadow:0 8px 24px rgba(0,0,0,.25)}
@media(min-width:760px){.float{display:none}footer{padding-bottom:32px}}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
</style>
</head>
<body>
${previewRibbon}
<div class="top">
  <header class="wrap">${brandHtml}<a ${waAttrs}>WhatsApp</a></header>
  <div class="wrap hero">
    <div>
      <h1>${escapeHtml(p.headline)}</h1>
      <p>${escapeHtml(p.subheadline)}</p>
      <a class="btn" ${waAttrs}>${cta}</a>
    </div>
    ${heroArt}
  </div>
</div>
<main>
  ${servicesHtml ? `<section><div class="wrap"><h2>Serviços</h2><div class="services">${servicesHtml}</div></div></section>` : ''}
  ${galleryHtml ? `<section><div class="wrap"><h2>Fotos</h2><div class="gallery">${galleryHtml}</div></div></section>` : ''}
  <section class="soft"><div class="wrap about">
    <div><h2>${escapeHtml(p.aboutTitle || params.businessName)}</h2><p>${escapeHtml(p.aboutText)}</p></div>
    ${diffsHtml ? `<ul>${diffsHtml}</ul>` : ''}
  </div></section>
  ${faqHtml ? `<section><div class="wrap"><h2>Perguntas frequentes</h2>${faqHtml}</div></section>` : ''}
  <section class="soft end" id="contato"><div class="wrap">
    <h2>Fale com ${escapeHtml(shortName)}</h2>
    <p>${escapeHtml(p.whatsappDisplay || params.phone)}${place ? `<br><a href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(`${params.businessName} ${place}`)}" target="_blank" rel="noopener noreferrer"><u>${escapeHtml(place)} (ver no mapa)</u></a>` : ''}</p>
    <a class="btn" ${waAttrs}>${cta}</a>
  </div></section>
</main>
<footer><div class="wrap">${escapeHtml(params.businessName)}${params.city ? `, ${escapeHtml(params.city)}` : ''}</div></footer>
<a class="btn float" ${waAttrs}>${cta}</a>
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
