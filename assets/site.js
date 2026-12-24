/* Small behaviours for the inner pages. Every page is readable without this file. */
(() => {
  // Research: play silent simulations only while on screen
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!still) {
    const io = new IntersectionObserver(es => es.forEach(e =>
      e.isIntersecting ? e.target.play().catch(() => {}) : e.target.pause()), { threshold: 0.4 });
    document.querySelectorAll('video[data-autoplay]').forEach(v => io.observe(v));
  }

  // Research: load the YouTube player in place when asked
  document.querySelectorAll('a[data-youtube]').forEach(a => a.addEventListener('click', ev => {
    if (ev.metaKey || ev.ctrlKey) return;
    ev.preventDefault();
    const f = document.createElement('iframe');
    f.src = 'https://www.youtube-nocookie.com/embed/' + a.dataset.youtube + '?autoplay=1';
    f.title = a.dataset.title; f.allow = 'autoplay; encrypted-media; fullscreen'; f.allowFullscreen = true;
    a.replaceWith(f); f.focus();
  }));

  // Research: mark the section being read in the side index
  const links = [...document.querySelectorAll('.index a')];
  if (links.length) {
    const areas = links.map(l => document.querySelector(l.hash));
    const mark = () => {
      let k = 0;
      areas.forEach((s, i) => { if (s.getBoundingClientRect().top < innerHeight * 0.4) k = i; });
      if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) k = areas.length - 1;
      links.forEach((l, i) => i === k ? l.setAttribute('aria-current', 'true') : l.removeAttribute('aria-current'));
    };
    addEventListener('scroll', mark, { passive: true }); mark();
  }
})();
