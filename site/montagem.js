// Hero: as peças da prévia do app começam soltas, flutuando, e se encaixam
// conforme a página desce. O progresso vem da posição da seção (lida a cada
// quadro enquanto ela está visível), sem escutar o evento de scroll.
// Só no desktop e para quem não pediu menos movimento; nos demais casos a
// imagem já aparece montada.
(() => {
  const sec = document.querySelector('.montagem');
  const palco = sec && sec.querySelector('[data-montar]');
  if (!palco) return;

  const lista = [...palco.querySelectorAll('.peca')];
  const pecas = lista.map((el, i) => ({
    el,
    dx: +el.dataset.dx || 0, dy: +el.dataset.dy || 0, r: +el.dataset.r || 0,
    s: +(el.dataset.s || 1), base: +(el.dataset.baseR || 0),
    ini: (i / lista.length) * 0.42,          // cada peça começa um pouco depois
    fase: i * 1.7,                            // flutuação fora de sincronia
  }));
  const dica = sec.querySelector('.dica-rolar');
  const mq = matchMedia('(min-width: 1041px) and (prefers-reduced-motion: no-preference)');
  const limita = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const suave = t => 1 - Math.pow(1 - t, 3);   // desacelera no encaixe

  let ativo = false, visivel = true, raf = 0;

  function quadro(tempo) {
    raf = 0;
    if (!ativo) return;
    const r = sec.getBoundingClientRect();
    const trecho = Math.max(1, sec.offsetHeight - innerHeight);
    const p = limita(-r.top / (trecho * 0.82));   // termina de montar antes do fim do trecho
    for (const k of pecas) {
      const t = suave(limita((p - k.ini) / 0.58));
      const solto = 1 - t;
      const boia = Math.sin(tempo / 1150 + k.fase) * 12 * solto;
      k.el.style.transform = `translate3d(${(k.dx * solto).toFixed(1)}px, ${(k.dy * solto + boia).toFixed(1)}px, 0) rotate(${(k.base + k.r * solto).toFixed(2)}deg) scale(${(1 + (k.s - 1) * solto).toFixed(3)})`;
    }
    palco.style.setProperty('--p', p.toFixed(3));
    if (dica) dica.style.opacity = String(limita(1 - p * 4));
    if (visivel) raf = requestAnimationFrame(quadro);
  }

  function ligar() {
    ativo = mq.matches;
    sec.classList.toggle('montando', ativo);
    if (!ativo) {
      pecas.forEach(k => { k.el.style.transform = ''; });
      palco.style.removeProperty('--p');
      return;
    }
    if (!raf) raf = requestAnimationFrame(quadro);
  }

  new IntersectionObserver(([e]) => {
    visivel = e.isIntersecting;
    if (visivel && ativo && !raf) raf = requestAnimationFrame(quadro);
  }).observe(sec);
  mq.addEventListener('change', ligar);
  ligar();
})();
