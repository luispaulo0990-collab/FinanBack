// Páginas de entrar e criar conta.
(() => {
  const $ = s => document.querySelector(s);
  const erro = $('#erro');
  const mostrarErro = m => { erro.textContent = m; erro.hidden = !m; if (m) erro.scrollIntoView({ block: 'nearest' }); };

  // ?volta=/empresa?convite=... leva de volta após entrar ou criar a conta. Só aceita endereço deste site.
  const volta = (() => { const v = new URLSearchParams(location.search).get('volta'); try { const u = new URL(v, location.origin); return v && u.origin === location.origin ? u.href : null; } catch { return null; } })();
  if (volta) document.querySelectorAll('a[href="/criar-conta"],a[href="/entrar"]').forEach(a => { a.href += '?volta=' + encodeURIComponent(volta); });

  // Já logado? vai direto para o app.
  fetch('/api/auth').then(r => r.json()).then(j => { if (j.usuario) location.replace(volta || '/app'); }).catch(() => {});

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-ver-senha]'); if (!b) return;
    const i = document.getElementById(b.dataset.verSenha), ver = i.type === 'password';
    i.type = ver ? 'text' : 'password'; b.textContent = ver ? 'Ocultar' : 'Mostrar'; b.setAttribute('aria-label', ver ? 'Ocultar senha' : 'Mostrar senha');
  });

  async function enviar(form, dados, destino) {
    const btn = form.querySelector('button[type=submit]');
    mostrarErro(''); btn.setAttribute('aria-busy', 'true');
    try {
      const r = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(dados) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.erro || 'Não foi possível concluir. Tente de novo.');
      location.href = destino;
    } catch (e) { mostrarErro(e.message); }
    finally { btn.removeAttribute('aria-busy'); }
  }

  const fe = $('#formEntrar');
  if (fe) fe.onsubmit = e => {
    e.preventDefault();
    if (!fe.email.value || !fe.senha.value) return mostrarErro('Preencha e-mail e senha.');
    enviar(fe, { acao: 'entrar', email: fe.email.value, senha: fe.senha.value }, volta || '/app');
  };

  const fc = $('#formCriar');
  if (fc) {
    const barra = $('#forca');
    fc.senha.addEventListener('input', () => {
      const s = fc.senha.value;
      const pontos = [s.length >= 8, s.length >= 12, /[a-z]/.test(s) && /[A-Z]/.test(s), /\d/.test(s), /[^a-zA-Z0-9]/.test(s)].filter(Boolean).length;
      barra.style.width = (s ? Math.max(15, pontos * 20) : 0) + '%';
      barra.style.background = pontos <= 2 ? 'var(--error)' : pontos === 3 ? 'var(--warning)' : 'var(--green)';
    });
    fc.onsubmit = e => {
      e.preventDefault();
      if (fc.nome.value.trim().length < 2) return mostrarErro('Informe seu nome.');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(fc.email.value.trim())) return mostrarErro('Informe um e-mail válido.');
      const s = fc.senha.value;
      if (s.length < 8 || !/[a-zA-Z]/.test(s) || !/\d/.test(s)) return mostrarErro('A senha precisa ter pelo menos 8 caracteres, com letras e números.');
      if (!$('#aceite').checked) return mostrarErro('Para continuar, aceite os Termos de Uso e a Política de Privacidade.');
      enviar(fc, { acao: 'criar', nome: fc.nome.value, email: fc.email.value, senha: s, aceite: true }, volta || '/obrigado');
    };
  }
})();
