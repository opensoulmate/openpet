# OpenPet 消息协议 v1

agent（大模型）↔ 桌宠的唯一对话通道。线格式 = JSON 信封：

```jsonc
{ "ev": { "t": "act", "act": "wave+jump", "say": "好耶" }, "origin": "my-agent" }
```

- 传输：BroadcastChannel `openpet-sync-v1`（默认）、postMessage、WebSocket 均可，
  只要最终把 `ev` 递给 `Pet.handleEvent(ev)` / 轻量层信封解析。
- `origin` 防自回环：自己发的事件自己不收。

## 事件

| `t` | 字段 | 行为 |
|---|---|---|
| `act` | `act`(组合语法) `say?` `opts?` | 执行动作序列；`say` 进气泡+语音 |
| `say` | `say` | 只说话 |
| `activity` | `state` ∈ thinking/working/done/error/idle | 活动态（引擎自动配行为/动画） |
| `command` | `text` | 自然语言意图 → 动作+回应（数字人「说干什么就干什么」） |
| `sprite-markup` | `markup` | 2D 形象注入（`<style>+<svg>` 一体）或 3D 标记 `<div data-pet3d="robot">` |
| `pet-action-journal` | `entry` | 动作日记条目（引擎自动广播，供后端学习闭环） |

## 动作组合语法

`A+B* n`：按顺序执行原语；`spin<deg>` 叠加转体；`* n` 重复；`speed` 走 opts。
原语 → 3D clip 映射见 `pet3d/pet3d.js` 的 `PRIMS`，2D 旧名映射见 `ALIAS`。
自学习库命中（`actionlib.json` 的键）→ 用库里的 `seq/speed` 展开。
