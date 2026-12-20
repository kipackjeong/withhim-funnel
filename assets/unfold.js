(() => {
  'use strict';

  const root = document.documentElement;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const hasObserver = 'IntersectionObserver' in window;
  const videos = [...document.querySelectorAll('video.live-screen')];
  const videoVisibility = new Map();
  const pendingPlayback = new Set();
  const unavailableVideos = new Set();
  const demoToggle = document.getElementById('demo-toggle');
  let demosPaused = false;
  let finishPainting;

  function motionBlocked() {
    return motion.matches || demosPaused || document.hidden;
  }

  function showPoster(video) {
    video.pause();
    if (video.hasAttribute('src')) {
      video.removeAttribute('src');
      video.load();
    }
  }

  function canPlay(video) {
    return !motion.matches && !demosPaused && !document.hidden
      && !unavailableVideos.has(video) && videoVisibility.get(video)
      && video.getClientRects().length > 0
      && (!video.dataset.for || video.classList.contains('on'));
  }

  function syncVideos() {
    videos.forEach(video => {
      // data-src is deliberately absent from the media loader until this
      // particular visible scene is allowed to play. Posters work without JS.
      if (motion.matches) {
        showPoster(video);
      } else if (!canPlay(video)) {
        video.pause();
      } else {
        if (!video.hasAttribute('src')) video.src = video.dataset.src;
        if (!video.paused || video.ended || pendingPlayback.has(video)) return;
        pendingPlayback.add(video);
        video.play().then(() => {
          pendingPlayback.delete(video);
          if (!canPlay(video)) video.pause();
        }).catch(error => {
          pendingPlayback.delete(video);
          // A preference/visibility change may cancel an in-flight play().
          if (error.name === 'AbortError') return;
          // Autoplay policy or unavailable footage must leave a usable still.
          unavailableVideos.add(video);
          showPoster(video);
        });
      }
    });
  }

  videos.forEach(video => {
    video.muted = true;
    video.addEventListener('error', () => {
      unavailableVideos.add(video);
      showPoster(video);
    });
  });

  if (hasObserver) {
    // Wait for the verse and its reference, not just the top of the phone.
    const visibleFraction = 0.55;
    const videoObserver = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        videoVisibility.set(entry.target, entry.intersectionRatio >= visibleFraction);
      });
      syncVideos();
    }, { threshold: visibleFraction });
    videos.forEach(video => videoObserver.observe(video));
  }

  // Play the recorded reading once. Keep the voice trace still when playback stops.
  const reading = document.getElementById('alarm-screen');
  const phone = reading.closest('.hero-phone');
  reading.addEventListener('playing', () => phone.classList.add('reading'));
  for (const event of ['pause', 'ended', 'emptied', 'waiting']) {
    reading.addEventListener(event, () => phone.classList.remove('reading'));
  }

  // The sticky stage needs room for both the phone and the reading column.
  // Compact layouts and reduced motion keep the media inline with each moment.
  const wideDay = window.matchMedia('(min-width: 901px) and (min-height: 651px)');
  const day = document.getElementById('mechanism');
  const momentMarkers = [...day.querySelectorAll('.moment time')];
  const stageMedia = [...day.querySelectorAll('.day-stage [data-for]')];
  let dayReady = false;

  function setMoment(name) {
    if (day.dataset.moment === name) return;
    day.dataset.moment = name;
    stageMedia.forEach(media => media.classList.toggle('on', media.dataset.for === name));
    syncVideos();
  }

  function syncDay() {
    if (!dayReady) return;
    const readingLine = window.innerHeight * 0.6;
    let active = 'dawn';
    momentMarkers.forEach(marker => {
      if (marker.getBoundingClientRect().top <= readingLine) {
        active = marker.closest('.moment').dataset.moment;
      }
    });
    setMoment(active);
  }

  function configureDay() {
    dayReady = hasObserver && !motion.matches && wideDay.matches;
    root.classList.toggle('day-ready', dayReady);
    if (dayReady) syncDay();
    else setMoment('dawn');
  }

  function syncDemoControl() {
    demoToggle.disabled = motion.matches;
    demoToggle.dataset.paused = String(demosPaused);
    demoToggle.textContent = motion.matches ? 'Motion reduced' : demosPaused ? 'Play demos' : 'Pause demos';
  }

  demoToggle.hidden = false;
  demoToggle.addEventListener('click', () => {
    demosPaused = !demosPaused;
    if (demosPaused) finishPainting?.();
    syncDemoControl();
    syncVideos();
  });

  function motionContextChanged() {
    if (motion.matches) finishPainting?.();
    configureDay();
    syncDemoControl();
    syncVideos();
    scheduleViewport();
  }
  for (const query of [motion, wideDay]) {
    if (query.addEventListener) query.addEventListener('change', motionContextChanged);
    else query.addListener(motionContextChanged);
  }
  configureDay();
  syncDemoControl();

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) finishPainting?.();
    syncVideos();
  });
  window.addEventListener('pagehide', () => {
    finishPainting?.();
    videos.forEach(video => video.pause());
  });
  window.addEventListener('pageshow', () => {
    syncDay();
    syncVideos();
    scheduleViewport();
  });

  // All 66 figures are in the HTML. Buttons and key handling only add a
  // convenient way to move the native horizontal scroller.
  const rail = document.getElementById('rail');
  const railButtons = [...document.querySelectorAll('.rail-buttons button')];
  document.querySelector('.rail-buttons').hidden = false;
  function moveRail(direction) {
    rail.scrollBy({ left: direction * rail.clientWidth * 0.8, behavior: motion.matches ? 'instant' : 'smooth' });
  }
  function syncRailButtons() {
    const end = rail.scrollWidth - rail.clientWidth;
    railButtons[0].disabled = rail.scrollLeft <= 1;
    railButtons[1].disabled = rail.scrollLeft >= end - 1;
  }
  railButtons.forEach(button => button.addEventListener('click', () => moveRail(Number(button.dataset.dir))));
  rail.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      moveRail(event.key === 'ArrowRight' ? 1 : -1);
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      rail.scrollTo({ left: event.key === 'Home' ? 0 : rail.scrollWidth, behavior: motion.matches ? 'instant' : 'smooth' });
    }
  });
  rail.addEventListener('scroll', syncRailButtons, { passive: true });
  syncRailButtons();

  if (hasObserver && window.gsap && window.ScrollTrigger) {
    const { gsap, ScrollTrigger } = window;
    gsap.registerPlugin(ScrollTrigger);
    const media = gsap.matchMedia();
    media.add('(prefers-reduced-motion: no-preference)', () => {
      gsap.to('.scroll-progress', {
        scaleX: 1, ease: 'none',
        scrollTrigger: { trigger: document.body, start: 'top top', end: 'bottom bottom', scrub: true }
      });
    });

    const painting = rail.querySelector('.poster')?.querySelector('.painting');
    const chapters = painting?.querySelector('.chapters');
    if (chapters && !motionBlocked()) {
      const rows = 15;
      const columns = 10;
      const cells = document.createDocumentFragment();
      for (let index = 0; index < rows * columns; index++) {
        const cell = document.createElement('i');
        cell.style.opacity = '0.4';
        cells.append(cell);
      }
      chapters.append(cells);

      function clearChapters() {
        reveal.scrollTrigger?.kill(false);
        reveal.kill();
        chapters.replaceChildren();
        finishPainting = undefined;
      }

      // A one-shot ripple, independent of scroll speed or direction.
      // https://gsap.com/docs/v3/Plugins/ScrollTrigger/#once
      const reveal = gsap.to(chapters.children, {
        opacity: 0,
        duration: 0.55,
        ease: 'sine.out',
        stagger: { grid: [rows, columns], from: 0, amount: 0.95 },
        scrollTrigger: { trigger: painting, start: 'top 90%', once: true },
        onComplete: clearChapters
      });
      finishPainting = clearChapters;
    }
    if (document.fonts) document.fonts.ready.then(() => ScrollTrigger.refresh());
  }

  // The mobile download bar is never a hidden keyboard stop, and stays away
  // from the closing CTA/footer. Keep it visible while its link has focus.
  const hero = document.querySelector('.hero');
  const closing = document.getElementById('close');
  const sticky = document.getElementById('sticky-cta');
  if (hasObserver) sticky.hidden = false;

  function syncSticky() {
    if (!hasObserver) return;
    const show = (hero.getBoundingClientRect().bottom <= 0
      && closing.getBoundingClientRect().top > window.innerHeight * 0.8)
      || sticky.contains(document.activeElement);
    sticky.classList.toggle('show', show);
    sticky.inert = !show;
    sticky.setAttribute('aria-hidden', String(!show));
  }

  let viewportFrame = 0;
  function scheduleViewport() {
    if (viewportFrame) return;
    viewportFrame = window.requestAnimationFrame(() => {
      viewportFrame = 0;
      syncDay();
      syncSticky();
    });
  }
  window.addEventListener('scroll', scheduleViewport, { passive: true });
  window.addEventListener('resize', () => {
    syncRailButtons();
    scheduleViewport();
  }, { passive: true });
  sticky.addEventListener('focusout', scheduleViewport);
  scheduleViewport();
})();
