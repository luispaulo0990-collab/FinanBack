// Tela de obrigado: cadastro concluído (padrão) ou conta excluída (?motivo=conta-excluida).
(() => {
  const motivo = new URLSearchParams(location.search).get('motivo');
  if (motivo === 'conta-excluida') {
    document.title = 'Conta excluída · Controle Pessoal';
    document.getElementById('titulo').textContent = 'Sua conta foi excluída.';
    document.getElementById('texto').textContent = 'Todos os seus dados foram apagados do nosso banco. Obrigado por ter usado o Controle Pessoal.';
    document.getElementById('passos').hidden = true;
    const cta = document.getElementById('ctaObrigado');
    cta.querySelector('span').textContent = 'Voltar ao início'; cta.href = '/';
    return;
  }
  window.addEventListener('load', () => window.evento && window.evento('cadastro_concluido'));
})();
