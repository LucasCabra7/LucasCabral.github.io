/*
 * main.js — comportamento da página (menu, visualizador de imagens, copiar e-mail).
 * Tudo aqui é "melhoria progressiva": sem JavaScript, os links continuam
 * abrindo as imagens e o menu aparece como lista simples.
 */
(function () {
  'use strict';

  /* Menu do celular */
  var toggle = document.querySelector('[data-menu-toggle]');
  var menu = document.querySelector('[data-menu]');
  var header = document.querySelector('[data-header]');

  function setMenu(open) {
    toggle.setAttribute('aria-expanded', String(open));
    header.classList.toggle('menu-open', open);
    toggle.querySelector('.menu-label').textContent = open ? 'Fechar' : 'Menu';
  }
  if (toggle && menu) {
    toggle.addEventListener('click', function () {
      setMenu(toggle.getAttribute('aria-expanded') !== 'true');
    });
    menu.addEventListener('click', function (e) { if (e.target.closest('a')) setMenu(false); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') { setMenu(false); toggle.focus(); }
    });
  }

  /* Cabeçalho ganha fundo depois que a página rola */
  function onScroll() { header.classList.toggle('is-scrolled', window.scrollY > 24); }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* Link ativo no menu conforme a seção visível */
  if ('IntersectionObserver' in window) {
    var links = {};
    menu.querySelectorAll('a[href^="#"]').forEach(function (a) { links[a.getAttribute('href').slice(1)] = a; });
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        var link = links[entry.target.id];
        if (!link) return;
        if (entry.isIntersecting) {
          Object.keys(links).forEach(function (k) { links[k].removeAttribute('aria-current'); });
          link.setAttribute('aria-current', 'true');
        }
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    Object.keys(links).forEach(function (id) { var el = document.getElementById(id); if (el) io.observe(el); });
  }

  /* Visualizador de imagens com <dialog> (Esc fecha nativamente) */
  var dialog = document.querySelector('[data-lightbox-dialog]');
  if (dialog && typeof dialog.showModal === 'function') {
    var img = dialog.querySelector('[data-lightbox-img]');
    var cap = dialog.querySelector('[data-lightbox-caption]');
    var opener = null;

    document.addEventListener('click', function (e) {
      var a = e.target.closest('[data-lightbox]');
      if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      opener = a;
      img.src = a.getAttribute('data-lightbox');
      img.alt = a.getAttribute('data-caption') || '';
      cap.textContent = a.getAttribute('data-caption') || '';
      dialog.showModal();
      document.documentElement.classList.add('no-scroll');
    });
    // Clicar fora da imagem (no fundo escuro) fecha
    dialog.addEventListener('click', function (e) { if (e.target === dialog) dialog.close(); });
    dialog.addEventListener('close', function () {
      document.documentElement.classList.remove('no-scroll');
      img.removeAttribute('src');
      if (opener) opener.focus();
    });
  }

  /* Copiar e-mail */
  var copyBtn = document.querySelector('[data-copy]');
  var status = document.querySelector('[data-copy-status]');
  if (copyBtn && navigator.clipboard) {
    copyBtn.addEventListener('click', function () {
      navigator.clipboard.writeText(copyBtn.getAttribute('data-copy')).then(function () {
        status.textContent = 'E-mail copiado';
        setTimeout(function () { status.textContent = ''; }, 2500);
      }, function () { status.textContent = 'Não foi possível copiar. Selecione o e-mail acima.'; });
    });
  } else if (copyBtn) {
    copyBtn.hidden = true;
  }

  /* Dica da cena 3D muda conforme o tipo de tela */
  var hint = document.querySelector('[data-hint]');
  if (hint && window.matchMedia('(pointer: coarse)').matches) {
    hint.textContent = 'Deslize para os lados para girar o planeta. Toque no céu para lançar meteoros.';
  }

  var year = document.querySelector('[data-year]');
  if (year) year.textContent = new Date().getFullYear();
})();
