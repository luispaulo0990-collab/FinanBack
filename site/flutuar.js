// Hero: os cartões da prévia flutuam (CSS) e reagem ao clique ou toque:
// um "salto" com mola, uma onda a partir do ponto clicado e uma reação
// própria de cada cartão (valores contam de novo, barra e anel se enchem).
(() => {
  const palco = document.querySelector('[data-palco]');
  if (!palco) return;
  const calmo = matchMedia('(prefers-reduced-motion: reduce)');
  const MOLA = 'cubic-bezier(.32,.72,0,1)';
  const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

  function contar(el) {
    const alvo = Number(el.dataset.valor), dec = el.dataset.dec === '0' ? 0 : 2, pre = el.dataset.prefixo || '';
    const fmt = v => pre + (dec ? brl.format(v) : 'R$ ' + Math.round(v).toLocaleString('pt-BR'));
    const t0 = performance.now(), dur = 900;
    const passo = agora => {
      const t = Math.min(1, (agora - t0) / dur), e = 1 - Math.pow(1 - t, 3);
      el.textContent = fmt(alvo * e);
      if (t < 1) requestAnimationFrame(passo); else el.textContent = fmt(alvo);
    };
    requestAnimationFrame(passo);
  }

  function onda(host, e) {
    const r = host.getBoundingClientRect();
    const d = Math.max(r.width, r.height) * 2.2;
    const o = document.createElement('span');
    o.className = 'onda';
    o.style.left = e.clientX - r.left + 'px';
    o.style.top = e.clientY - r.top + 'px';
    o.style.setProperty('--d', d + 'px');
    host.appendChild(o);
    o.addEventListener('animationend', () => o.remove());
  }

  palco.addEventListener('pointerdown', e => {
    const peca = e.target.closest('.peca');
    if (!peca || !palco.contains(peca)) return;
    // salto com mola (a propriedade "scale" soma com a rotação e a flutuação)
    if (!calmo.matches) {
      peca.animate([{ scale: '1' }, { scale: '.95' }, { scale: '1.04' }, { scale: '1' }], { duration: 650, easing: MOLA });
      onda(peca.matches('.moldura') ? peca.querySelector('.nucleo') : peca, e);
    }
    // reações próprias
    peca.querySelectorAll('[data-valor]').forEach(contar);
    if (peca.matches('.disp, .mini, .la')) return;
    const barra = peca.querySelector('.f-barra i');
    if (barra && !calmo.matches) barra.animate([{ width: '0%' }, { width: barra.style.width }], { duration: 1000, easing: MOLA });
    const anel = peca.querySelector('svg.anel circle:last-child');
    if (anel && !calmo.matches) anel.animate([{ strokeDasharray: '0 120' }, { strokeDasharray: '36 120' }], { duration: 1000, easing: MOLA });
  });
})();
