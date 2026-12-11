/* Native scrolling and static HTML remain usable without JavaScript. */
const menuButton = document.querySelector('.menu-toggle');
const navigation = document.querySelector('#navigation');
function closeMenu(returnFocus = false) {
  navigation?.classList.remove('is-open');
  menuButton?.setAttribute('aria-expanded', 'false');
  document.body.classList.remove('menu-open');
  if (returnFocus) menuButton?.focus();
}
menuButton?.addEventListener('click', () => {
  const open = menuButton.getAttribute('aria-expanded') !== 'true';
  menuButton.setAttribute('aria-expanded', String(open));
  navigation.classList.toggle('is-open', open);
  document.body.classList.toggle('menu-open', open);
});
navigation?.addEventListener('click', event => {
  if (event.target.closest('a')) closeMenu();
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menuButton?.getAttribute('aria-expanded') === 'true') closeMenu(true);
  if (event.key === 'Tab' && menuButton?.getAttribute('aria-expanded') === 'true') {
    const links = [...navigation.querySelectorAll('a')];
    const last = links.at(-1);
    if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); menuButton.focus(); }
    if (event.shiftKey && document.activeElement === menuButton) { event.preventDefault(); last.focus(); }
  }
});
window.matchMedia('(min-width:761px)').addEventListener('change', event => {
  if (event.matches) closeMenu();
});

document.querySelectorAll('[data-calculator]').forEach(calculator => {
  const area = calculator.querySelector('[data-area]');
  const range = calculator.querySelector('[data-area-range]');
  const total = calculator.querySelector('[data-total]');
  const format = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
  function update(fromRange = false) {
    if (fromRange) area.value = range.value;
    const value = Number(area.value);
    if (!area.value || !Number.isFinite(value) || value < 1 || value > 1000000) {
      total.textContent = 'Укажите площадь от 1 до 1 000 000 м²';
      area.setAttribute('aria-invalid', 'true');
      return;
    }
    area.removeAttribute('aria-invalid');
    range.value = Math.max(Number(range.min), Math.min(Number(range.max), value));
    total.textContent = format.format(value * 3000) + ' ₽';
  }
  area.addEventListener('input', () => update());
  range.addEventListener('input', () => update(true));
  update();
});

document.querySelectorAll('[data-lighting]').forEach(experience => {
  const buttons = experience.querySelectorAll('[data-light]');
  buttons.forEach(button => button.addEventListener('click', () => {
    experience.classList.toggle('is-night', button.dataset.light === 'night');
    buttons.forEach(item => {
      const selected = item === button;
      item.classList.toggle('active', selected);
      item.setAttribute('aria-pressed', String(selected));
    });
    experience.querySelector('.light-day').setAttribute('aria-hidden', String(button.dataset.light === 'night'));
    experience.querySelector('.light-night').setAttribute('aria-hidden', String(button.dataset.light !== 'night'));
  }));
  experience.querySelector('.light-night').setAttribute('aria-hidden', 'true');
});

const filterButtons = document.querySelectorAll('[data-filter]');
const cards = document.querySelectorAll('.catalog [data-kind]');
filterButtons.forEach(button => button.addEventListener('click', () => {
  filterButtons.forEach(item => {
    item.classList.toggle('active', item === button);
    item.setAttribute('aria-pressed', String(item === button));
  });
  let count = 0;
  cards.forEach(card => {
    const show = button.dataset.filter === 'all' || card.dataset.kind === button.dataset.filter;
    card.hidden = !show;
    if (show) count++;
  });
  const status = document.querySelector('.filter-count');
  if (status) status.textContent = `Показано проектов: ${count}`;
}));

/* A native-scroll story: no scroll capture, wheel handlers or forced jumps. */
document.querySelectorAll('[data-walk]').forEach(section => {
  const steps = [...section.querySelectorAll('.walk-step')];
  const frames = [...section.querySelectorAll('[data-walk-frame]')];
  const counter = section.querySelector('.walk-counter');
  const motion = window.matchMedia('(min-width:901px) and (prefers-reduced-motion:no-preference)');
  let active = -1;
  let pending = false;
  function update() {
    pending = false;
    section.classList.toggle('is-enhanced', motion.matches);
    if (!motion.matches) return;
    const bounds = section.getBoundingClientRect();
    if (bounds.bottom < 0 || bounds.top > window.innerHeight) return;
    let next = 0;
    steps.forEach((step, index) => {
      if (step.getBoundingClientRect().top <= window.innerHeight * .52) next = index;
    });
    if (next === active) return;
    active = next;
    frames.forEach((frame, index) => frame.classList.toggle('is-active', index === next));
    steps.forEach((step, index) => step.classList.toggle('is-active', index === next));
    counter.textContent = `0${next + 1} / 03`;
  }
  function schedule() {
    if (!pending) { pending = true; requestAnimationFrame(update); }
  }
  window.addEventListener('scroll', schedule, {passive: true});
  window.addEventListener('resize', schedule);
  motion.addEventListener('change', schedule);
  update();
});

/* Slow movement throughout the site, with an explicit pause control. */
(() => {
  const root = document.documentElement;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const toggle = document.querySelector('[data-motion-toggle]');
  let paused = false;
  try { paused = sessionStorage.getItem('interior-motion-paused') === 'true'; } catch (_) {}
  const photos = document.querySelectorAll('main img:not(.hero-slide img):not(.award-badge)');
  const observer = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
    entries.forEach(entry => entry.target.classList.toggle('is-visible', entry.isIntersecting));
  }, {rootMargin:'100px'}) : null;
  photos.forEach((photo, index) => {
    photo.classList.add('ambient-photo');
    // Keep captions outside the crop; the frame follows each photo's real size.
    if (photo.parentElement.tagName === 'FIGURE') {
      const frame = document.createElement('div');
      frame.className = 'photo-window';
      photo.before(frame);
      frame.appendChild(photo);
    } else {
      photo.parentElement.classList.add('motion-frame');
    }
    // Day and night views share a direction so their crossfade stays coherent.
    photo.dataset.drift = photo.closest('.light-photo') ? '0' : String(index % 4);
    if (observer) observer.observe(photo); else photo.classList.add('is-visible');
  });

  const slider = document.querySelector('[data-room-slider]');
  const slides = slider ? [...slider.querySelectorAll('.hero-slide')] : [];
  const videos = slides.map(slide => slide.querySelector('video'));
  let current = 0;
  let timer;
  let heroVisible = true;
  const canMove = () => !paused && !reduced.matches && !document.hidden && heroVisible && !root.classList.contains('entrance-active');
  function prepareVideo(video) {
    if (!video || video.hasAttribute('src') || !canMove()) return;
    video.muted = true;
    video.preload = 'auto';
    video.src = video.dataset.src;
    video.load();
  }
  function syncVideos() {
    videos.forEach((video, i) => {
      if (!video) return;
      if (i !== current || !canMove()) {
        video.pause();
        return;
      }
      prepareVideo(video);
      // Play once and hold the final frame until the next room fades in.
      if (!video.ended && !video.error) {
        video.play().catch(() => slides[i].classList.remove('is-video-ready'));
      }
    });
    // Load the small clip during the preceding room, never on reduced motion.
    if (slides.length) prepareVideo(videos[(current + 1) % slides.length]);
  }
  videos.forEach((video, i) => {
    if (!video) return;
    video.addEventListener('playing', () => {
      if (i === current && canMove()) slides[i].classList.add('is-video-ready');
      else video.pause();
    });
    video.addEventListener('error', () => slides[i].classList.remove('is-video-ready'));
  });
  function show(index) {
    const previous = current;
    current = index;
    const caption = slider.querySelector('.hero-caption');
    if (caption && slides[index].dataset.caption) {
      caption.querySelector('span').textContent = slides[index].dataset.caption;
      caption.href = slides[index].dataset.captionHref;
    }
    const video = videos[index];
    if (video) {
      slides[index].classList.remove('is-video-ready');
      if (video.readyState > 0) video.currentTime = 0;
    }
    slides.forEach((slide, i) => {
      slide.classList.toggle('is-previous', previous !== index && i === previous);
      slide.classList.toggle('is-active', i === index);
      slide.setAttribute('aria-hidden', String(i !== index));
    });
    syncVideos();
  }
  function schedule() {
    clearInterval(timer);
    syncVideos();
    if (slides.length && canMove()) timer = setInterval(() => show((current + 1) % slides.length), 11000);
  }
  function apply() {
    root.classList.toggle('motion-paused', paused);
    if (toggle) {
      toggle.textContent = paused ? 'Включить движение' : 'Остановить движение';
      toggle.setAttribute('aria-pressed', String(paused));
    }
    schedule();
  }
  if (toggle) toggle.addEventListener('click', () => {
    paused = !paused;
    try { sessionStorage.setItem('interior-motion-paused', String(paused)); } catch (_) {}
    apply();
  });
  document.addEventListener('visibilitychange', schedule);
  document.addEventListener('entrance:change', schedule);
  document.addEventListener('entrance:prepare', () => {
    if (slides.length) show(0);
    schedule();
  });
  reduced.addEventListener('change', schedule);
  if (slider && 'IntersectionObserver' in window) {
    const heroObserver = new IntersectionObserver(([entry]) => {
      if (heroVisible === entry.isIntersecting) return;
      heroVisible = entry.isIntersecting;
      schedule();
    });
    heroObserver.observe(slider);
  }
  if (slides.length) show(0);
  apply();
})();

// The return link stays out of the way until the visitor has scrolled down.
const backToTop = document.querySelector('[data-back-to-top]');
if (backToTop) {
  const syncBackToTop = () => { backToTop.hidden = window.scrollY < 320; };
  window.addEventListener('scroll', syncBackToTop, { passive: true });
  syncBackToTop();
}
