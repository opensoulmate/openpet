/* 桌宠 3D 引擎（pet3d）——RobotExpressive 骨架 + 动作组合语法 + 自学习动作库
 *
 * 架构（2026-12-27 用户令：「桌宠基于大模型驱动，动作随对话积累自我学习，不是固定几个动作」）：
 *   ① 动作原语 PRIMS   —— 机器人 14 个现成动画 clip = 积木块
 *   ② 组合语法 act()   —— 'jump+spin360+nod*2' 拼积木（LLM 可自由生成，不受死表限制）
 *   ③ 动作日记 journal —— 每次「聊了什么→做了什么」记账落 localStorage（环形 500 条），
 *                          另广播 pet-action-journal 事件供后端沉淀（学习闭环的原料）
 *   ④ 自学习动作库 LIB —— pet3d/actionlib.json（后端可热写，无需发版）：
 *                          { "greet_morning": { "seq": "wave+jump", "speed": 1.1, "note": "…" } }
 *                          act('greet_morning') 直接命中 = 招式越用越多
 *
 * 渲染：three.js r128（静态 vendored，零外部服务）+ robot.glb（CC0，Quaternius）。
 * 与 2D 层的分工：气泡/语音/台词仍走 pet-life.speak（唯一真源），本引擎只管
 * 动作/入场/待机——pet-life.js 的 act/enter/sleep/wake 在 3D 模式下委托到这里。
 */
(function () {
  'use strict';
  const DBG = (...a) => { try { console.debug('[pet3d]', ...a); } catch { /* noop */ } };

  // ── ① 动作原语 → 机器人 clip（词表一处定义，扩表=改这里/动作库，不动代码）──
  const PRIMS = {
    idle: 'Idle', stand: 'Standing', wave: 'Wave', nod: 'Yes', shake: 'No',
    jump: 'Jump', hop: 'WalkJump', dance: 'Dance', walk: 'Walking', run: 'Running',
    sit: 'Sitting', thumbsup: 'ThumbsUp', punch: 'Punch', droop: 'Death',
    // 叠加型原语（无 clip，走根变换/速度参数）：
    spin: null, pause: null,
  };
  // 2D 时代动作名 → 3D 原语（旧信封无缝兼容；猜不中的进「待学习缺口」日记）
  const ALIAS = {
    happy: 'jump', giggle: 'hop', stretch: 'thumbsup', think: 'idle',
    greet: 'wave', bye: 'wave', agree: 'nod', refuse: 'shake', angry: 'punch',
    sleep: 'sit', wake: 'jump', land: 'hop', enter: 'hop',
  };
  // 活动态（pet-sync activity）→ 3D 行为
  const STATE_ACTS = { thinking: 'idle', working: 'stand', done: 'thumbsup', error: 'shake', idle: 'idle' };

  const state = {
    active: false, ready: false, busy: false,
    scene: null, camera: null, renderer: null, mixer: null,
    model: null, actions: {}, current: null, currentName: '',
    host: null, raf: 0, clock: null,
    queue: Promise.resolve(), entered: false,
    idleTimer: 0, spinTween: null,
  };

  // ── ③ 动作日记（学习闭环原料）──
  const JOURNAL_KEY = 'openmate-pet-action-journal-v1';
  function journal(entry) {
    try {
      const list = JSON.parse(localStorage.getItem(JOURNAL_KEY) || '[]');
      list.push(Object.assign({ ts: Date.now() }, entry));
      while (list.length > 500) list.shift();
      localStorage.setItem(JOURNAL_KEY, JSON.stringify(list));
    } catch { /* 私隐模式/配额=静默 */ }
    try {
      const ch = new BroadcastChannel('openmate-pet-sync-v1');
      ch.postMessage({ ev: { t: 'pet-action-journal', entry: Object.assign({ ts: Date.now() }, entry) }, origin: 'pet3d' });
      ch.close();
    } catch { /* noop */ }
  }

  // ── ④ 自学习动作库（后端热写 actionlib.json）──
  let LIB = {};
  async function loadLib(url) {
    try {
      const r = await fetch(url || 'pet3d/actionlib.json', { cache: 'no-store' });
      if (r.ok) { LIB = await r.json() || {}; DBG('actionlib', Object.keys(LIB).length, '招式'); }
    } catch { LIB = {}; }
    return LIB;
  }

  // ── ② 组合语法：'jump+spin360+nod*2' → [{prim, times, deg, speed}] ──
  // 未命中的词进 missed（=学习缺口，④拿去长本事），命中的照拼
  function parseSeq(name) {
    const libHit = LIB[name];
    const raw = libHit ? (libHit.seq || name) : String(name || '');
    const speed = libHit && libHit.speed ? libHit.speed : 1;
    const steps = [];
    const missed = [];
    for (const part of raw.split('+')) {
      const m = part.trim().match(/^([a-z_]+)(\d*)(?:\*(\d+))?$/i);
      if (!m) { if (part.trim()) missed.push(part.trim()); continue; }
      let prim = (m[1] || '').toLowerCase();
      const num = m[2] ? parseInt(m[2], 10) : 0;      // spin360 → 360°
      const times = m[3] ? parseInt(m[3], 10) : 1;     // nod*2 → 两次
      if (!PRIMS[prim]) prim = ALIAS[prim] || prim;
      if (PRIMS[prim] === undefined) { missed.push(part.trim()); continue; } // 未知词=缺口
      steps.push({ prim, times: Math.max(1, Math.min(8, times)), deg: prim === 'spin' ? (num || 360) : 0, speed });
    }
    return { steps: steps.length ? steps : [{ prim: 'idle', times: 1, deg: 0, speed }], missed };
  }

  // ── three.js 生命周期 ──
  function boot(host) {
    if (state.ready || !window.THREE) return false;
    state.host = host;
    const THREE = window.THREE;
    const w = host.clientWidth || 210, h = host.clientHeight || 345;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.shadowMap.enabled = true;
    host.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, w / h, 0.1, 100);
    // 竖窗构图：全身居中、稍俯视
    camera.position.set(0, 1.35, 3.35);
    camera.lookAt(0, 1.02, 0);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8d93a6, 1.15));
    const key = new THREE.DirectionalLight(0xffffff, 1.5);
    key.position.set(3, 6, 4); key.castShadow = true; scene.add(key);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(2.2, 48), new THREE.ShadowMaterial({ opacity: 0.2 }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

    state.scene = scene; state.camera = camera; state.renderer = renderer; state.clock = new THREE.Clock();

    new THREE.GLTFLoader().load('pet3d/robot.glb', (g) => {
      const model = g.scene;
      model.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      scene.add(model);
      state.model = model;
      state.mixer = new THREE.AnimationMixer(model);
      for (const clip of g.animations) {
        const a = state.mixer.clipAction(clip);
        a.clampWhenFinished = true;
        state.actions[clip.name] = a;
      }
      state.ready = true;
      DBG('model ready, clips:', g.animations.map((c) => c.name).join(','));
      if (!state.entered) {
        state.entered = true;
        enter(); // 首次登场=跟斗云入场（用户要的仪式感，与 2D 同拍）
      } else {
        playPrim('idle', { speed: 0.92, loop: true });
      }
      scheduleIdleFidget();
    }, undefined, (e) => {
      DBG('model load fail', e);
      journal({ source: 'system', act: '__model_load_fail' });
    });

    const tick = () => {
      state.raf = requestAnimationFrame(tick);
      const dt = state.clock.getDelta();
      if (state.mixer) state.mixer.update(dt * (state.timeScale || 1));
      if (state.spinTween) {
        const t = Math.min(1, (performance.now() - state.spinTween.t0) / state.spinTween.dur);
        state.model.rotation.y = state.spinTween.from + (state.spinTween.to - state.spinTween.from) * (t * t * (3 - 2 * t));
        if (t >= 1) state.spinTween = null;
      }
      renderer.render(scene, camera);
    };
    tick();
    state.ready = state.ready || false;
    return true;
  }

  function resize() {
    if (!state.renderer || !state.host) return;
    const w = state.host.clientWidth || 210, h = state.host.clientHeight || 345;
    state.renderer.setSize(w, h);
    state.camera.aspect = w / h;
    state.camera.updateProjectionMatrix();
  }

  // ── 播放内核：clip + 叠加转体 + 循环/单发 ──
  function playPrim(prim, opts) {
    if (!state.ready || !state.mixer) return Promise.resolve(false);
    const THREE = window.THREE;
    opts = opts || {};
    const clipName = PRIMS[prim];
    // 叠加型：spin=根转体（可与任意 clip 同拍）
    if (prim === 'spin') {
      const from = state.model ? state.model.rotation.y : 0;
      state.spinTween = { t0: performance.now(), dur: Math.round(900 / (opts.speed || 1)), from, to: from + (opts.deg || 360) * Math.PI / 180 };
      return delay(state.spinTween.dur);
    }
    if (prim === 'pause') return delay(Math.round(420 / (opts.speed || 1)));
    const action = state.actions[clipName];
    if (!action) return Promise.resolve(false);
    const speed = (opts.speed || 1) * (opts.primSpeed || 1);
    const loop = !!opts.loop;
    if (state.current && state.current !== action) state.current.fadeOut(0.18);
    action.reset();
    action.timeScale = speed;
    action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    action.clampWhenFinished = !loop;
    action.fadeIn(0.18).play();
    state.current = action; state.currentName = prim;
    if (loop) return Promise.resolve(true);
    return new Promise((resolve) => {
      const done = () => { state.mixer.removeEventListener('finished', done); resolve(true); };
      state.mixer.addEventListener('finished', done);
    });
  }

  const delay = (ms) => new Promise((r) => setTimeout(r, ms));

  // 组合序列整段执行（串行排队，防动作打架）
  function runSeq(steps) {
    let chain = Promise.resolve();
    for (const s of steps) {
      for (let i = 0; i < s.times; i++) {
        chain = chain.then(() => playPrim(s.prim, { speed: s.speed, deg: s.deg, loop: s.prim === 'idle' || s.prim === 'stand' }));
      }
    }
    return chain;
  }

  // ── 对外：act（②的入口，接 [[act:名|台词]] 信封）──
  function act(name, opts) {
    opts = opts || {};
    const raw = String(name || '').trim();
    const { steps, missed } = parseSeq(raw);
    const libHit = !!LIB[raw];
    journal({
      source: opts.source || 'agent',
      act: raw,
      seq: steps.map((s) => s.prim + (s.times > 1 ? '*' + s.times : '')).join('+'),
      fromLib: libHit,
      say: opts.say === undefined ? null : String(opts.say).slice(0, 60),
    });
    if (missed.length) {
      // 缺口：词表没接住的招式——记账（学习闭环拿它去长本事）
      journal({ source: opts.source || 'agent', act: '__unknown_gap', seq: raw.slice(0, 80) });
    }
    if (!steps.length) {
      steps.push({ prim: 'nod', times: 1, deg: 0, speed: 1 }, { prim: 'jump', times: 1, deg: 0, speed: 1.1 });
    }
    state.busy = true;
    const p = runSeq(steps).then(() => { state.busy = false; scheduleIdleFidget(); return true; });
    return p;
  }

  // ── 待机生命（随机微动，与 2D idleLife 同拍：动效自然不抢戏）──
  function scheduleIdleFidget() {
    clearTimeout(state.idleTimer);
    state.idleTimer = setTimeout(() => {
      if (state.busy || !state.ready) { scheduleIdleFidget(); return; }
      const r = Math.random();
      const p = r < 0.55
        ? runSeq([{ prim: 'nod', times: 1, deg: 0, speed: 0.8 }, { prim: 'idle', times: 1, deg: 0, speed: 1 }])
        : r < 0.8
          ? runSeq([{ prim: 'spin', times: 1, deg: (Math.random() < 0.5 ? -1 : 1) * (120 + Math.random() * 120), speed: 0.8 }, { prim: 'idle', times: 1, deg: 0, speed: 1 }])
          : runSeq([{ prim: 'wave', times: 1, deg: 0, speed: 1 }, { prim: 'idle', times: 1, deg: 0, speed: 1 }]);
      p.then(scheduleIdleFidget);
    }, 6000 + Math.random() * 12000);
  }

  // ── 入场（跟斗云：翻转体 + 跳进 + 落地再来一下）──
  function enter() {
    if (!state.ready) return Promise.resolve(false);
    state.entered = true;
    return runSeq([
      { prim: 'spin', times: 1, deg: 720, speed: 1.25 },
      { prim: 'jump', times: 1, deg: 0, speed: 1.15 },
      { prim: 'spin', times: 1, deg: -360, speed: 1.2 },
      { prim: 'hop', times: 1, deg: 0, speed: 1.1 },
    ]);
  }

  function sleep() { return runSeq([{ prim: 'sit', times: 1, deg: 0, speed: 0.85 }]); }
  function wake() {
    return runSeq([
      { prim: 'jump', times: 1, deg: 0, speed: 1.2 },
      { prim: 'wave', times: 1, deg: 0, speed: 1 },
      { prim: 'idle', times: 1, deg: 0, speed: 1, loop: true },
    ]);
  }
  function setState(s) {
    const a = STATE_ACTS[s] || 'idle';
    if (!state.busy) playPrim(a, { speed: 1, loop: a === 'idle' || a === 'stand' });
  }

  const api = {
    boot, resize, act, enter, sleep, wake, setState,
    setBusy: (v) => { state.busy = !!v; },
    isBusy: () => state.busy,
    driveMouth: () => {}, // 嘴型后续接表情 morph（弄熟练了再研究样貌）
    journal, loadLib,
    get active() { return state.active; },
    set active(v) { state.active = !!v; },
    get ready() { return state.ready; },
    PRIMS, ALIAS,
  };
  window.Pet3D = api;
})();
