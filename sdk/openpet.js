// OpenPet JS SDK —— 框架无关的桌宠驱动口（任何 agent 可接）
//
// 用法：
//   import { Pet } from 'openpet';
//   await Pet.attach(document.getElementById('pet'));
//   Pet.act('jump+spin360', { say: '好耶！' });
//
// 引擎是 window 全局 IIFE（pet3d.js / pet-life.js，静态页零依赖设计），
// 本 SDK 负责装载脚本 + 统一 Promise API + 协议信封入口。

const ASSET_BASE = new URL('../', import.meta.url).href;

function loadScript(src) {
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = src; s.onload = res; s.onerror = () => rej(new Error('load fail: ' + src));
    document.head.appendChild(s);
  });
}

let booted = null;

export const Pet = {
  /** 装载引擎并挂到 el（mode:'robot3d'=3D 机器人（默认）；'2d'=2D 精灵） */
  attach(el, { mode = 'robot3d', assetBase = ASSET_BASE } = {}) {
    if (booted) return booted;
    booted = (async () => {
      if (mode === 'robot3d') {
        await loadScript(assetBase + 'pet3d/three.min.js');
        await loadScript(assetBase + 'pet3d/GLTFLoader.js');
        await loadScript(assetBase + 'pet3d/pet3d.js');
        const P3 = window.Pet3D;
        if (!P3) throw new Error('pet3d engine missing');
        P3.active = true;
        await P3.loadLib(assetBase + 'pet3d/actionlib.json');
        P3.boot(el);
      }
      await loadScript(assetBase + 'pet-life.js');
      window.PetLife.attach(el, el);
      return Pet;
    })();
    return booted;
  },

  /** 动作组合语法：'jump+spin360+nod*2' / 自学习库招式名 */
  act(name, opts) {
    return window.PetLife ? window.PetLife.act(name, opts) : Promise.resolve(false);
  },

  /** 台词进气泡 + 语音（audioUrl 可选=直接放真声） */
  speak(text, opts) {
    return window.PetLife ? window.PetLife.speak(text, opts) : Promise.resolve(false);
  },

  /** 自然语言意图 → 动作+回应（数字人：说干什么就干什么） */
  command(text) {
    return window.PetLife ? window.PetLife.command(text) : undefined;
  },

  /** 2D 形象注入（<style>+<svg> 一体；3D 标记='<div data-pet3d="robot"></div>'） */
  setSprite(markup) {
    const ch = new BroadcastChannel('openmate-pet-sync-v1');
    ch.postMessage({ ev: { t: 'sprite-markup', markup }, origin: 'openpet-sdk' });
    setTimeout(() => ch.close(), 200);
  },

  /** 协议信封入口（docs/protocol.md）：postMessage/WebSocket 收到 ev 直接塞这里 */
  handleEvent(ev) {
    if (!ev || !ev.t) return;
    const P = window.PetLife;
    if (!P) return;
    if (ev.t === 'act' && ev.act) P.act(String(ev.act), ev.opts || { say: !ev.say });
    else if (ev.t === 'say' && ev.say) P.speak(String(ev.say));
    else if (ev.t === 'command' && ev.text) P.command(String(ev.text));
    else if (ev.t === 'activity' && ev.state && window.Pet3D) window.Pet3D.setState(String(ev.state));
  },

  /** 读动作日记（学习闭环原料） */
  journal() {
    try { return JSON.parse(localStorage.getItem('openmate-pet-action-journal-v1') || '[]'); }
    catch { return []; }
  },

  /** 订阅新日记条目（后端学习闭环接这里） */
  onJournal(fn) {
    const ch = new BroadcastChannel('openmate-pet-sync-v1');
    ch.onmessage = (e) => {
      const ev = (e.data && e.data.ev) || e.data || {};
      if (ev.t === 'pet-action-journal') fn(ev.entry);
    };
    return () => ch.close();
  },
};

export default Pet;
