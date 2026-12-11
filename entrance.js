/* A whole-frame living portrait; only the fixed doorway is masked. */
(() => {
  const scene = document.querySelector('[data-entrance]');
  if (!scene) return;
  const root = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const find = name => scene.querySelector(`[data-entrance-${name}]`);
  const world = find('world'), room = find('room');
  const roomViewport = find('room-viewport'), roomImage = new Image();
  const enterButton = find('enter'), soundButton = find('sound'), motionButton = find('motion');
  const ui = [...scene.querySelectorAll('[data-entrance-ui]')];
  const artImage = new Image();
  const sessionKey = 'evgenia-entrance-live-v8';
  const aperture = { left: 900, top: 145, right: 1234, bottom: 819, cx: 1067, cy: 482 };
  let active = false, entering = false, soundOn = false;
  let timeline, safetyTimer, loadTimer, audio, ambience, audioTimer, replay;
  let previousFocus, pageElements = [], geometry = null;
  const motion = { progress: 0, settle: 0 };
  const savedPause = readSession('evgenia-welcome-paused');
  let characterPaused = savedPause === null ? reduced.matches : savedPause === 'true';
  const character = createCharacter();

  // Keep the entire figure opaque: person segmentation can erase moving hands.
  // A muted, inline H.264 video is lighter to decode than a full-frame WebP.
  function createCharacter() {
    const holder = find('character'), video = find('character-motion');
    let requested = false, generation = 0, loading;
    video.muted = true;
    // The preview server does not support byte ranges, which Safari can require
    // for MP4 URLs. Fetch the small clip once and play it from a local blob.
    function loadVideo() {
      if (!loading) loading = fetch(video.dataset.src)
        .then(response => {
          if (!response.ok) throw new Error('Welcome video unavailable');
          return response.blob();
        })
        .then(blob => { video.src = URL.createObjectURL(blob); })
        .catch(error => { loading = null; throw error; });
      return loading;
    }
    video.addEventListener('playing', () => {
      if (requested) holder.classList.add('is-playing');
    });
    video.addEventListener('error', () => {
      holder.classList.remove('is-playing');
      requested = false;
      characterPaused = true;
      syncMedia();
    });
    return {
      restart() {
        requested = false;
        generation++;
        video.pause();
        if (video.readyState) video.currentTime = 0;
        holder.classList.remove('is-playing');
      },
      sync(play) {
        if (play === requested) return;
        requested = play;
        const run = ++generation;
        if (!play) {
          video.pause();
          return;
        }
        loadVideo().then(() => {
          if (run === generation && requested) return video.play();
        }).catch(() => {
          if (run !== generation || !requested) return;
          requested = false;
          holder.classList.remove('is-playing');
          characterPaused = true;
          syncMedia();
        });
      }
    };
  }

  function readSession(key) { try { return sessionStorage.getItem(key); } catch (_) { return null; } }
  function announce() { document.dispatchEvent(new CustomEvent('entrance:change')); }
  function syncMedia() {
    // Respect the system preference initially, but allow an explicit Play click.
    character.sync(active && !document.hidden && !characterPaused);
    motionButton.textContent = characterPaused ? 'Включить движение' : 'Остановить движение';
    motionButton.setAttribute('aria-pressed', String(characterPaused));
    if (!audio) return;
    if (active && soundOn && !document.hidden) audio.resume().catch(() => {});
    else audio.suspend().catch(() => {});
  }
  const lerp = (a, b, t) => a + (b - a) * t;

  // Pure geometry: the room covers every pixel of the opening during approach.
  function cameraFrame(g, progress, settle = 0) {
    const a = aperture;
    const scale = g.startScale * Math.pow(g.endScale / g.startScale, progress);
    const anchorX = lerp(g.startX + a.cx * g.startScale, g.width / 2, progress);
    const anchorY = lerp(g.startY + a.cy * g.startScale, g.height / 2, progress);
    const x = anchorX - a.cx * scale, y = anchorY - a.cy * scale;
    const left = Math.max(0, x + a.left * scale);
    const top = Math.max(0, y + a.top * scale);
    const rightEdge = Math.min(g.width, x + a.right * scale);
    const bottomEdge = Math.min(g.height, y + a.bottom * scale);
    const endRoomScale = Math.max(g.width / g.hero.width, g.height / g.hero.height) * 1.07;
    let roomScale = g.roomScale * Math.pow(endRoomScale / g.roomScale, progress);
    // Overscan avoids exposing the scene's background or a subpixel seam.
    roomScale = Math.max(roomScale,
      (rightEdge - left + 4) / g.hero.width * 1.06,
      (bottomEdge - top + 4) / g.hero.height * 1.06);
    let roomX = anchorX - g.hero.width * roomScale / 2;
    let roomY = anchorY - g.hero.height * roomScale / 2;
    roomX = Math.min(left - 2, Math.max(rightEdge + 2 - g.hero.width * roomScale, roomX));
    roomY = Math.min(top - 2, Math.max(bottomEdge + 2 - g.hero.height * roomScale, roomY));
    // Only after the green foreground has left the screen do we settle into the hero.
    if (settle > 0) {
      roomScale = lerp(roomScale, 1, settle);
      roomX = lerp(roomX, g.hero.left, settle);
      roomY = lerp(roomY, g.hero.top, settle);
    }
    return { x, y, scale, left, top, right: g.width - rightEdge,
      bottom: g.height - bottomEdge, roomX, roomY, roomScale };
  }

  function renderCamera(progress, settle = 0) {
    if (!geometry) return;
    const f = cameraFrame(geometry, progress, settle);
    world.style.transform = `translate3d(${f.x}px,${f.y}px,0) scale(${f.scale})`;
    room.style.clipPath = progress === 1 ? 'none' : `inset(${f.top}px ${f.right}px ${f.bottom}px ${f.left}px)`;
    roomViewport.style.transform = `translate3d(${f.roomX}px,${f.roomY}px,0) scale(${f.roomScale})`;
    scene.classList.toggle('is-inside', progress === 1);
  }

  function roomGeometry(width, height, h) {
    const a = aperture, portrait = width / height <= 4 / 3;
    const startScale = portrait ? Math.min(height * .70 / 941, width / 960) : height / 941;
    const startX = portrait ? width / 2 - 780 * startScale : Math.max(0, (width - 1672 * startScale) / 2);
    const bottomInset = portrait && width <= 760 ? Math.min(68, height * .08) : 0;
    const startY = portrait ? height - 941 * startScale - bottomInset : 0;
    const roomScale = Math.max((a.right - a.left) * startScale / h.width, (a.bottom - a.top) * startScale / h.height) * 1.12;
    return {
      width, height, startScale, startX, startY, roomScale,
      endScale: Math.max(width / (a.right - a.left), height / (a.bottom - a.top)) * 1.12,
      hero: { left: h.left, top: h.top, width: h.width, height: h.height }
    };
  }

  function alignRoom() {
    const hero = document.querySelector('.hero-image');
    const firstImage = hero && hero.querySelector('.hero-slide--welcome .welcome-room image');
    if (!hero || !firstImage) return false;
    const width = scene.clientWidth, height = scene.clientHeight;
    const h = hero.getBoundingClientRect();
    if (!width || !height || !h.width || !h.height) return false;
    geometry = roomGeometry(width, height, h);
    const { startX, startY, startScale } = geometry;
    const a = aperture, portrait = width / height <= 4 / 3;
    Object.assign(roomViewport.style, { width: `${h.width}px`, height: `${h.height}px` });
    enterButton.style.left = `${startX + (a.left + a.right) / 2 * startScale}px`;
    enterButton.style.top = `${startY + 704 * startScale}px`;
    // Keep the entire button within the photographed aperture, including narrow phones.
    enterButton.style.width = `${Math.min(portrait ? 128 : 166, (a.right - a.left) * startScale - 18)}px`;
    renderCamera(0);
    scene.classList.add('is-ready');
    return true;
  }

  // Quiet synthesized room tone and glass/dish harmonics, never autoplayed.
  function clink() {
    if (!active || !soundOn || !audio) return;
    if (!document.hidden && audio.state === 'running') {
      const start = audio.currentTime;
      [1320, 2010, 3420].forEach((frequency, index) => {
        const oscillator = audio.createOscillator(), gain = audio.createGain();
        oscillator.frequency.value = frequency * (.94 + Math.random() * .1);
        gain.gain.setValueAtTime(.0001, start);
        gain.gain.exponentialRampToValueAtTime(.009 / (index + 1), start + .008);
        gain.gain.exponentialRampToValueAtTime(.0001, start + .65);
        oscillator.connect(gain); gain.connect(ambience);
        oscillator.start(start); oscillator.stop(start + .7);
        oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
      });
    }
    audioTimer = setTimeout(clink, 2400 + Math.random() * 2400);
  }
  async function toggleSound() {
    soundOn = !soundOn;
    if (soundOn && !audio) {
      try {
        const Audio = window.AudioContext || window.webkitAudioContext;
        audio = new Audio();
        ambience = audio.createGain(); ambience.gain.value = .45; ambience.connect(audio.destination);
        const buffer = audio.createBuffer(1, audio.sampleRate * 3, audio.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * .014;
        const source = audio.createBufferSource(), lowpass = audio.createBiquadFilter();
        source.buffer = buffer; source.loop = true; lowpass.type = 'lowpass'; lowpass.frequency.value = 360;
        source.connect(lowpass); lowpass.connect(ambience); source.start();
        await audio.resume();
      } catch (_) { soundOn = false; stopAudio(); }
    }
    clearTimeout(audioTimer);
    soundButton.setAttribute('aria-pressed', String(soundOn));
    soundButton.innerHTML = soundOn ? 'Выключить звук <span aria-hidden="true">◉</span>' : 'Звук выключен <span aria-hidden="true">◌</span>';
    syncMedia();
    if (soundOn) clink();
  }
  function stopAudio() {
    clearTimeout(audioTimer); soundOn = false;
    if (audio) audio.close().catch(() => {});
    audio = null; ambience = null;
    soundButton.setAttribute('aria-pressed', 'false');
    soundButton.innerHTML = 'Звук выключен <span aria-hidden="true">◌</span>';
  }


  function close() {
    if (!active) return;
    active = false; entering = false;
    if (timeline) { timeline.kill(); timeline = null; }
    clearTimeout(safetyTimer); clearTimeout(loadTimer);
    stopAudio();
    character.sync(false);
    scene.hidden = true;
    scene.classList.remove('is-entering', 'is-inside');
    scene.removeAttribute('aria-busy');
    root.classList.remove('entrance-active');
    pageElements.forEach(({ element, inert, hidden }) => {
      element.inert = inert;
      if (hidden === null) element.removeAttribute('aria-hidden');
      else element.setAttribute('aria-hidden', hidden);
    });
    pageElements = [];
    try { sessionStorage.setItem(sessionKey, 'seen'); } catch (_) {}
    const target = previousFocus && previousFocus !== document.body && previousFocus.isConnected ? previousFocus : document.querySelector('#main');
    if (target) {
      const temporaryTabindex = !target.hasAttribute('tabindex') && target.tagName === 'MAIN';
      if (temporaryTabindex) target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
      if (temporaryTabindex) target.addEventListener('blur', () => target.removeAttribute('tabindex'), { once: true });
    }
    announce();
  }

  function open() {
    if (active) return;
    previousFocus = document.activeElement;
    active = true; entering = false; geometry = null; motion.progress = 0; motion.settle = 0;
    scene.hidden = false; scene.style.opacity = '1';
    scene.classList.remove('is-entering', 'is-ready', 'is-inside');
    ui.forEach(element => { element.style.opacity = '1'; });
    scene.querySelectorAll('button').forEach(button => { button.disabled = false; });
    root.classList.add('entrance-active');
    const scrollBehavior = root.style.scrollBehavior;
    root.style.scrollBehavior = 'auto';
    window.scrollTo(0, 0);
    root.style.scrollBehavior = scrollBehavior;
    document.dispatchEvent(new CustomEvent('entrance:prepare'));
    enterButton.focus({ preventScroll: true });
    pageElements = [...document.body.children].filter(element => element !== scene && !['SCRIPT', 'STYLE'].includes(element.tagName)).map(element => {
      const state = { element, inert: element.inert, hidden: element.getAttribute('aria-hidden') };
      element.inert = true;
      element.setAttribute('aria-hidden', 'true');
      return state;
    });
    if (!alignRoom()) { close(); return; }
    if ((artImage.complete && !artImage.naturalWidth) || (roomImage.complete && !roomImage.naturalWidth)) { close(); return; }
    loadTimer = setTimeout(() => {
      if (active && (!artImage.complete || !artImage.naturalWidth || !roomImage.complete || !roomImage.naturalWidth)) close();
    }, 10000);
    announce();
    character.restart();
    syncMedia();
    requestAnimationFrame(() => { if (active && !entering) alignRoom(); });
  }

  function enter() {
    if (!active || entering) return;
    if (reduced.matches || characterPaused || !window.gsap || !artImage.naturalWidth || !roomImage.naturalWidth) { close(); return; }
    if (!alignRoom()) { close(); return; }
    entering = true;
    scene.classList.add('is-entering');
    scene.setAttribute('aria-busy', 'true');
    scene.querySelectorAll('button').forEach(button => { button.disabled = true; });
    clearTimeout(loadTimer);
    safetyTimer = setTimeout(close, 4500);
    try {
      timeline = gsap.timeline({ onComplete: close });
      timeline.to(ui, { opacity: 0, duration: .20, ease: 'power1.out' }, 0);
      timeline.to(motion, {
        progress: 1, duration: 1.75, ease: 'power2.inOut',
        onUpdate: () => renderCamera(motion.progress)
      }, .06);
      // The full room fills the viewport before settling into the underlying banner.
      timeline.to(motion, {
        settle: 1, duration: .8, ease: 'sine.inOut',
        onUpdate: () => renderCamera(1, motion.settle)
      }, 1.81);
      timeline.to(scene, { opacity: 0, duration: .42, ease: 'sine.inOut' }, 2.61);
    } catch (_) { close(); }
  }

  enterButton.addEventListener('click', enter);
  find('skip').addEventListener('click', close);
  soundButton.addEventListener('click', toggleSound);
  motionButton.addEventListener('click', () => {
    characterPaused = !characterPaused;
    try { sessionStorage.setItem('evgenia-welcome-paused', String(characterPaused)); } catch (_) {}
    syncMedia();
  });
  artImage.addEventListener('error', () => { if (active) close(); });
  roomImage.addEventListener('error', () => { if (active) close(); });
  roomImage.addEventListener('load', () => { if (active && !entering) alignRoom(); });
  artImage.src = scene.querySelector('.entrance-character-poster').src;
  roomImage.src = roomViewport.querySelector('.welcome-room image').getAttribute('href');
  document.addEventListener('visibilitychange', () => {
    if (entering && document.hidden) close();
    syncMedia();
  });
  reduced.addEventListener('change', () => {
    characterPaused = reduced.matches || readSession('evgenia-welcome-paused') === 'true';
    if (entering && reduced.matches) close();
    syncMedia();
  });
  window.addEventListener('resize', () => {
    if (!active) return;
    if (entering) close(); else alignRoom();
  });
  if (document.fonts) document.fonts.ready.then(() => { if (active && !entering) alignRoom(); });
  document.addEventListener('keydown', event => {
    if (!active) return;
    if (event.key === 'Escape') { event.preventDefault(); close(); }
    if (event.key === 'Tab') {
      const buttons = [...scene.querySelectorAll('button:not(:disabled):not([hidden])')];
      if (!buttons.length) { event.preventDefault(); return; }
      const first = buttons[0], last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  });
  const footer = document.querySelector('.footer-bottom');
  if (footer) {
    replay = document.createElement('button'); replay.type = 'button'; replay.className = 'entrance-replay'; replay.textContent = 'Войти еще раз';
    replay.addEventListener('click', open); footer.appendChild(replay);
  }
  const forced = new URLSearchParams(location.search).get('entrance') === '1';
  try { if (forced || (!location.hash && readSession(sessionKey) !== 'seen')) open(); } catch (_) { close(); }
})();
