# OpenPet — 开源桌宠引擎（2D + 3D，大模型驱动）

一只会看对话脸色的桌面宠物：**2D 精灵 + 3D 机器人双形态**，动作由 agent（大模型）
随对话驱动，**动作库随使用自我生长**——不是固定的几个动作，是越用越懂你的数字伙伴。

- **3D 形态**：three.js + CC0 机器人骨架（Quaternius），14 个现成动画 clip +
  **动作组合语法**（`jump+spin360+nod*2` 拼积木，LLM 可自由生成）
- **2D 形态**：参数化 SVG 精灵（形象词表 = blob/cat/robot/sprout/ghost/bunny ×
  耳/眼/嘴/配饰/三色，AI 可在词表内生成新形象）
- **自学习动作库**：每次动作记账（动作日记）→ 后端归纳 → 写 `pet3d/actionlib.json`
  热加载 = **无需发版**就能长出新招式（`greet_morning`、`celebrate`…）

## 三分钟接入

### ① 静态页直接跑（零依赖）

```bash
python3 -m http.server 8080     # 仓库根目录起服务
open http://localhost:8080/pet-lite.html
```

### ② JS SDK（任何 agent 可驱动）

```js
import { Pet } from 'openpet';

await Pet.attach(document.getElementById('pet'));   // 3D 自动装载
Pet.act('jump+spin360', { say: '好耶！' });          // 组合动作 + 台词
Pet.speak('你好呀', audioDataUrl);                   // 气泡 + 语音（可选）
Pet.command('转一圈');                               // 自然语言意图 → 动作
```

### ③ Web Component

```html
<script type="module" src="…/open-pet-element.js"></script>
<open-pet name="xiaoling" src="../pet-lite.html"></open-pet>
```

## 消息协议（agent ↔ 桌宠）

广播信封（BroadcastChannel `openpet-sync-v1`，或任意自定义传输）：

| 事件 | 载荷 | 说明 |
|---|---|---|
| `act` | `{act:'wave+jump', say:'台词'}` | **动作组合语法**，台词进气泡+语音 |
| `say` | `{say:'台词'}` | 只说话不动手 |
| `activity` | `{state:'thinking'/'working'/'done'/'error'}` | 活动态（自动配行为） |
| `command` | `{text:'转一圈'}` | 自然语言意图 → 动作 |
| `pet-action-journal` | `{entry:{ts,act,seq,…}}` | **动作日记**（学习闭环原料，引擎自动发） |

## 动作组合语法（LLM 随便拼，不受死表限制）

```
jump                  单个原语
jump+spin360          原语 + 叠加转体
nod*3                 重复三次
jump+spin360+nod*2    组合串（顺序执行）
greet_morning         命中自学习动作库（actionlib.json）
```

原语词表：`idle stand wave nod shake jump hop dance walk run sit thumbsup punch droop spin pause`
（2D 旧名 `happy/giggle/stretch/think/…` 自动映射，未知词记入动作日记=学习缺口）

## 自学习动作库（越用越多）

```jsonc
// pet3d/actionlib.json —— 后端/agent 可热写，页面每次加载自动拉取
{
  "celebrate": { "seq": "jump+spin360+thumbsup", "speed": 1.15, "note": "庆祝" }
}
```

引擎每次表演都写**动作日记**（localStorage 环形 500 条 + 广播事件）：
`{ts, source, act, seq, fromLib, say}`。后端定期归纳「哪招讨喜、哪招没接住」
（`__unknown_gap` 缺口条目=想做但词表没有的），把套路沉淀成新招式写回
actionlib.json——这就是"随着对话逐渐积累、逐渐自我学习"。

## 目录

```
pet-lite.html      展示层（静态页，可直接开）
pet-life.js        2D 精灵引擎（动作/语音/待机生命）
pet3d/pet3d.js     3D 引擎（原语/组合语法/日记/动作库）
pet3d/robot.glb    CC0 机器人模型（Quaternius）
pet3d/actionlib.json  自学习动作库（示例）
sdk/               JS SDK + Web Component
docs/              协议与动作库格式
```

## 许可

代码 MIT（见 LICENSE）；3D 模型 CC0 1.0（Tomás Laulhé / Quaternius）；
three.js MIT（Don McCurdy 等）。第三方明细见 THIRD_PARTY.md。
