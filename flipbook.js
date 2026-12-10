/**
 * MOBILE-FIRST PURE 3D FLIPBOOK ENGINE - CẨM NANG CÔNG DÂN SỐ
 * 45 portrait pages (2:3), pure book UI with interactive drag/swipe & tap-to-flip,
 * realistic 3D rotation, cast shadows, and Web Audio paper turn sound.
 */

(() => {
  'use strict';

  const TOTAL_PAGES = 45;
  const IMAGES_DIR = 'images/';
  const FLIP_DURATION = 520; // ms for full animated turn

  let currentPage = 1;
  let isAnimating = false;

  // Interactive drag state
  let dragState = null;

  // DOM
  const stage = document.getElementById('stage');
  const book = document.getElementById('book');
  const baseImg = document.getElementById('baseImg');
  const underShadow = document.getElementById('underShadow');
  const sheetsContainer = document.getElementById('sheetsContainer');

  // Web Audio realistic paper sound
  let audioCtx = null;

  function initAudio() {
    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) {
        audioCtx = new AudioContextClass();
      }
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
  }

  function playPaperSound() {
    try {
      initAudio();
      if (!audioCtx) return;

      const duration = 0.28;
      const bufferSize = Math.floor(audioCtx.sampleRate * duration);
      const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
      const data = buffer.getChannelData(0);

      let lastOut = 0.0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.025 * white) / 1.025;
        lastOut = data[i];
      }

      const noiseNode = audioCtx.createBufferSource();
      noiseNode.buffer = buffer;

      const filter = audioCtx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(820, audioCtx.currentTime);
      filter.frequency.exponentialRampToValueAtTime(360, audioCtx.currentTime + duration);
      filter.Q.setValueAtTime(1.4, audioCtx.currentTime);

      const gainNode = audioCtx.createGain();
      gainNode.gain.setValueAtTime(0.01, audioCtx.currentTime);
      gainNode.gain.linearRampToValueAtTime(0.32, audioCtx.currentTime + 0.05);
      gainNode.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);

      noiseNode.connect(filter);
      filter.connect(gainNode);
      gainNode.connect(audioCtx.destination);

      noiseNode.start();
      noiseNode.stop(audioCtx.currentTime + duration);
    } catch (e) {
      // Silent fallback
    }
  }

  // Image preloading & safe loader
  const preloaded = new Map();

  function preloadPage(pageNum) {
    if (pageNum < 1 || pageNum > TOTAL_PAGES || preloaded.has(pageNum)) return;
    const img = new Image();
    img.src = `${IMAGES_DIR}${pageNum}.png`;
    preloaded.set(pageNum, img);
  }

  function preloadNearby(center) {
    [center, center + 1, center - 1, center + 2, center - 2, center + 3].forEach(preloadPage);
  }

  const idleQueue = Array.from({ length: TOTAL_PAGES }, (_, i) => i + 1);
  function scheduleProgressivePreload() {
    if (idleQueue.length === 0) return;
    preloadPage(idleQueue.shift());
    setTimeout(scheduleProgressivePreload, 220);
  }

  function setPageImage(imgEl, pageNum) {
    if (!imgEl || !pageNum) return;
    const src = `${IMAGES_DIR}${pageNum}.png`;
    if (imgEl.dataset.page === String(pageNum) && imgEl.complete && imgEl.naturalWidth > 0) {
      return;
    }
    imgEl.dataset.page = String(pageNum);
    imgEl.alt = `Trang ${pageNum}`;
    imgEl.onerror = () => {
      setTimeout(() => {
        if (imgEl.dataset.page === String(pageNum)) {
          imgEl.src = `${src}?r=${Date.now()}`;
        }
      }, 500);
    };
    imgEl.src = src;
  }

  // Fit book neatly to mobile & desktop viewports with exact 2:3 ratio
  function resizeBook() {
    const cs = getComputedStyle(stage);
    const padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
    const padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    const availW = Math.max(220, stage.clientWidth - padX - 10);
    const availH = Math.max(300, stage.clientHeight - padY);

    const ratio = 2 / 3;
    let h = availH;
    let w = h * ratio;
    if (w > availW) {
      w = availW;
      h = w / ratio;
    }

    book.style.width = `${Math.floor(w)}px`;
    book.style.height = `${Math.floor(h)}px`;
  }

  function updatePaperEdge() {
    const remaining = TOTAL_PAGES - currentPage;
    const thickness = Math.max(0, Math.round((remaining / (TOTAL_PAGES - 1)) * 9));
    book.style.setProperty('--edge-thickness', `${thickness}px`);
  }

  function renderStatic() {
    sheetsContainer.innerHTML = '';
    underShadow.style.opacity = '0';
    setPageImage(baseImg, currentPage);
    updatePaperEdge();
    preloadNearby(currentPage);
  }

  // Create a 3D turning sheet displaying frontPage on its front face
  function createTurningSheet(frontPage) {
    const sheet = document.createElement('div');
    sheet.className = 'flip-sheet';
    sheet.innerHTML = `
      <div class="sheet-face front">
        <img src="${IMAGES_DIR}${frontPage}.png" alt="Trang ${frontPage}" draggable="false">
        <div class="sheet-lighting"></div>
      </div>
      <div class="sheet-face back">
        <img src="${IMAGES_DIR}${frontPage}.png" alt="" draggable="false">
        <div class="sheet-lighting"></div>
      </div>
    `;
    sheetsContainer.innerHTML = '';
    sheetsContainer.appendChild(sheet);

    return {
      sheet,
      frontLighting: sheet.querySelector('.sheet-face.front .sheet-lighting'),
      backLighting: sheet.querySelector('.sheet-face.back .sheet-lighting')
    };
  }

  // Apply 3D angle & realistic lighting for a given turn progress (0 = flat on right, 1 = flipped -180deg)
  function applyTurnPose(sheetRefs, progress) {
    const p = Math.max(0, Math.min(1, progress));
    const deg = -180 * p;
    sheetRefs.sheet.style.transform = `rotateY(${deg}deg)`;

    if (p < 0.5) {
      const k = p * 2;
      sheetRefs.frontLighting.style.opacity = (k * 0.65).toFixed(3);
      sheetRefs.backLighting.style.opacity = '0';
      underShadow.style.opacity = (0.72 * (1 - k * 0.45)).toFixed(3);
    } else {
      const k = (1 - p) * 2;
      sheetRefs.frontLighting.style.opacity = '0';
      sheetRefs.backLighting.style.opacity = (k * 0.55).toFixed(3);
      underShadow.style.opacity = (0.4 * k).toFixed(3);
    }
  }

  // Watchdog to ensure animation never gets stuck
  let watchdogTimer = null;
  function setAnimating(val) {
    isAnimating = val;
    clearTimeout(watchdogTimer);
    if (val) {
      watchdogTimer = setTimeout(() => {
        isAnimating = false;
        dragState = null;
        renderStatic();
      }, 900);
    }
  }

  // Animate sheet from startProgress -> endProgress (0 or 1), then commit finalPage
  function animateSheetTo(sheetRefs, startProgress, endProgress, finalPage, durationMs) {
    setAnimating(true);
    const startTime = performance.now();
    const duration = Math.max(140, durationMs);

    function step(now) {
      const t = Math.min(1, (now - startTime) / duration);
      // Cubic ease-out for interactive release, ease-in-out for full tap flip
      const ease = startProgress === 0 || startProgress === 1
        ? (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
        : 1 - Math.pow(1 - t, 3);

      const cur = startProgress + (endProgress - startProgress) * ease;
      applyTurnPose(sheetRefs, cur);

      if (t < 1) {
        requestAnimationFrame(step);
      } else {
        currentPage = finalPage;
        renderStatic();
        setAnimating(false);
      }
    }

    requestAnimationFrame(step);
  }

  function flipForward() {
    if (isAnimating || currentPage >= TOTAL_PAGES) return;
    const targetPage = currentPage + 1;
    playPaperSound();
    const sheetRefs = createTurningSheet(currentPage);
    setPageImage(baseImg, targetPage);
    applyTurnPose(sheetRefs, 0);
    animateSheetTo(sheetRefs, 0, 1, targetPage, FLIP_DURATION);
  }

  function flipBackward() {
    if (isAnimating || currentPage <= 1) return;
    const targetPage = currentPage - 1;
    playPaperSound();
    const sheetRefs = createTurningSheet(targetPage);
    setPageImage(baseImg, currentPage);
    applyTurnPose(sheetRefs, 1);
    animateSheetTo(sheetRefs, 1, 0, targetPage, FLIP_DURATION);
  }

  function jumpToPage(pageNum) {
    if (isAnimating) return;
    const target = Math.max(1, Math.min(TOTAL_PAGES, pageNum));
    if (target === currentPage) return;
    playPaperSound();
    currentPage = target;
    renderStatic();
  }

  // Pointer / Touch Gesture Handling (Interactive Drag-to-Flip + Tap-to-Flip)
  function setupGestures() {
    stage.addEventListener('pointerdown', (e) => {
      if (isAnimating || e.button > 0) return;
      initAudio();

      dragState = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        startTime: performance.now(),
        mode: null, // 'forward' | 'backward' once drag starts
        sheetRefs: null,
        progress: 0,
        targetPage: currentPage
      };

      try {
        stage.setPointerCapture(e.pointerId);
      } catch (err) {}
    });

    stage.addEventListener('pointermove', (e) => {
      if (!dragState || e.pointerId !== dragState.pointerId || isAnimating) return;

      const dx = e.clientX - dragState.startX;
      const dy = e.clientY - dragState.startY;
      dragState.lastX = e.clientX;

      // Wait until horizontal drag is clear
      if (!dragState.mode) {
        if (Math.abs(dx) < 12) return;
        if (Math.abs(dy) > Math.abs(dx) * 1.4) {
          dragState = null;
          return;
        }

        if (dx < 0 && currentPage < TOTAL_PAGES) {
          dragState.mode = 'forward';
          dragState.targetPage = currentPage + 1;
          dragState.sheetRefs = createTurningSheet(currentPage);
          setPageImage(baseImg, dragState.targetPage);
          dragState.progress = 0;
        } else if (dx > 0 && currentPage > 1) {
          dragState.mode = 'backward';
          dragState.targetPage = currentPage - 1;
          dragState.sheetRefs = createTurningSheet(dragState.targetPage);
          setPageImage(baseImg, currentPage);
          dragState.progress = 1;
        } else {
          return;
        }
      }

      const bookWidth = Math.max(200, book.clientWidth);
      if (dragState.mode === 'forward') {
        dragState.progress = Math.max(0, Math.min(1, -dx / (bookWidth * 0.85)));
      } else {
        dragState.progress = Math.max(0, Math.min(1, 1 - dx / (bookWidth * 0.85)));
      }
      applyTurnPose(dragState.sheetRefs, dragState.progress);
    });

    function finishPointer(e, cancelled) {
      if (!dragState || e.pointerId !== dragState.pointerId) return;
      const state = dragState;
      dragState = null;

      try {
        if (stage.hasPointerCapture(e.pointerId)) {
          stage.releasePointerCapture(e.pointerId);
        }
      } catch (err) {}

      const dx = e.clientX - state.startX;
      const elapsed = Math.max(1, performance.now() - state.startTime);
      const velocity = Math.abs(dx) / elapsed; // px per ms

      if (!state.mode) {
        if (cancelled) return;
        // Quick tap on the book
        const rect = book.getBoundingClientRect();
        const clickRatio = (e.clientX - rect.left) / Math.max(1, rect.width);
        if (clickRatio < 0.35) {
          flipBackward();
        } else {
          flipForward();
        }
        return;
      }

      if (state.mode === 'forward') {
        const shouldCommit = !cancelled && (state.progress > 0.22 || (velocity > 0.45 && dx < -20));
        if (shouldCommit) {
          playPaperSound();
          const remaining = 1 - state.progress;
          animateSheetTo(state.sheetRefs, state.progress, 1, state.targetPage, FLIP_DURATION * remaining);
        } else {
          animateSheetTo(state.sheetRefs, state.progress, 0, currentPage, FLIP_DURATION * Math.max(0.25, state.progress));
        }
      } else if (state.mode === 'backward') {
        const pulled = 1 - state.progress;
        const shouldCommit = !cancelled && (pulled > 0.22 || (velocity > 0.45 && dx > 20));
        if (shouldCommit) {
          playPaperSound();
          animateSheetTo(state.sheetRefs, state.progress, 0, state.targetPage, FLIP_DURATION * state.progress);
        } else {
          animateSheetTo(state.sheetRefs, state.progress, 1, currentPage, FLIP_DURATION * Math.max(0.25, pulled));
        }
      }
    }

    stage.addEventListener('pointerup', (e) => finishPointer(e, false));
    stage.addEventListener('pointercancel', (e) => finishPointer(e, true));

    // Keyboard fallback (helpful when testing on desktop)
    window.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
        e.preventDefault();
        flipForward();
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        flipBackward();
      } else if (e.key === 'Home') {
        e.preventDefault();
        jumpToPage(1);
      } else if (e.key === 'End') {
        e.preventDefault();
        jumpToPage(TOTAL_PAGES);
      }
    });
  }

  function init() {
    window.addEventListener('resize', resizeBook);
    window.addEventListener('orientationchange', () => setTimeout(resizeBook, 150));

    resizeBook();
    renderStatic();
    setupGestures();
    scheduleProgressivePreload();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
