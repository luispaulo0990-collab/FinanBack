// Comum a todas as páginas: banner de cookies (LGPD), analytics só com
// consentimento e envio de erros de JavaScript para o servidor.
(() => {
  const CHAVE = 'cp_consentimento';
  const ler = () => { try { return JSON.parse(localStorage.getItem(CHAVE)); } catch { return null; } };
  const gravar = v => { try { localStorage.setItem(CHAVE, JSON.stringify(v)); } catch { /* modo privado */ } };
  const banner = document.getElementById('cookieBanner');

  function carregarAnalytics() {
    if (window.__analytics || location.hostname === 'localhost' || location.hostname === '127.0.0.1') return;
    window.__analytics = true;
    window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
    const s = document.createElement('script');
    s.src = '/_vercel/insights/script.js'; s.defer = true;
    document.head.appendChild(s);
  }
  /** Evento personalizado (ex.: cadastro concluído). Só envia com consentimento. */
  window.evento = (nome, dados) => { if (ler()?.analytics && window.va) window.va('event', { name: nome, data: dados }); };

  function aplicar(c) { if (c?.analytics) carregarAnalytics(); }
  const atual = ler();
  if (atual) aplicar(atual); else if (banner) banner.hidden = false;

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-cookie],[data-cookie-prefs]');
    if (!b) return;
    if (b.hasAttribute('data-cookie-prefs')) { if (banner) banner.hidden = false; return; }
    const c = { essenciais: true, analytics: b.dataset.cookie === 'todos', em: new Date().toISOString() };
    gravar(c); aplicar(c);
    if (banner) banner.hidden = true;
  });

  // Entrada dos blocos ao rolar a página (sem escutar o evento de scroll).
  const revelar = document.querySelectorAll('.revela');
  if (revelar.length) {
    if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) revelar.forEach(el => el.classList.add('visto'));
    else {
      const io = new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) { en.target.classList.add('visto'); io.unobserve(en.target); } }), { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
      revelar.forEach(el => io.observe(el));
    }
  }

  // Erros do navegador → /api/log (no máximo 5 por página)
  let enviados = 0;
  function reportar(mensagem, stack) {
    if (enviados++ >= 5 || location.hostname === 'localhost') return;
    const corpo = JSON.stringify({ mensagem: String(mensagem).slice(0, 500), stack: String(stack || '').slice(0, 2000), pagina: location.pathname });
    try { fetch('/api/log', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: corpo, keepalive: true }); } catch { /* sem rede */ }
  }
  window.addEventListener('error', e => reportar(e.message, e.error?.stack));
  window.addEventListener('unhandledrejection', e => reportar(e.reason?.message || e.reason, e.reason?.stack));
})();
