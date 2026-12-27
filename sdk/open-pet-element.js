// <open-pet> Web Component —— 一行嵌入任意页面（iframe 承载静态引擎层）
//
//   <script type="module" src="…/sdk/open-pet-element.js"></script>
//   <open-pet src="../pet-lite.html" width="210" height="345"></open-pet>
//
// 桌宠本体=pet-lite.html（零依赖静态页），元素只做壳：定位/尺寸/透传属性。

class OpenPet extends HTMLElement {
  static get observedAttributes() { return ['src', 'width', 'height']; }
  connectedCallback() { this.render(); }
  attributeChangedCallback() { this.render(); }

  render() {
    const src = this.getAttribute('src') || new URL('../pet-lite.html', import.meta.url).href;
    const w = this.getAttribute('width') || '210';
    const h = this.getAttribute('height') || '345';
    if (this._iframe && this._src === src) return;
    this._src = src;
    this.style.display = 'inline-block';
    this.style.width = w + 'px';
    this.style.height = h + 'px';
    this.innerHTML = '';
    const f = document.createElement('iframe');
    f.src = src;
    f.style.cssText = 'border:0;width:100%;height:100%;background:transparent';
    f.setAttribute('allow', 'autoplay');
    f.title = 'open-pet';
    this._iframe = f;
    this.appendChild(f);
  }

  /** 向桌宠发协议信封（docs/protocol.md） */
  send(ev) {
    if (this._iframe && this._iframe.contentWindow) {
      this._iframe.contentWindow.postMessage({ ev, origin: 'open-pet-element' }, '*');
    }
  }
}

customElements.define('open-pet', OpenPet);
export { OpenPet };
