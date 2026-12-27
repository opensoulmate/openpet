# 自学习动作库格式（actionlib.json）

后端/agent 归纳动作套路后**热写**此文件（页面每次加载自动拉取，无需发版）：

```jsonc
{
  "招式名": {
    "seq": "jump+spin360+thumbsup",   // 动作组合语法展开式（必填）
    "speed": 1.15,                     // 整体速度倍率（可选，默认 1）
    "note": "庆祝：跳+转一圈+比赞"      // 给人看的说明（可选）
  }
}
```

## 动作日记（学习原料）

引擎每次表演向 localStorage `openmate-pet-action-journal-v1`（环形 500 条）写：

```jsonc
{ "ts": 1798337429934, "source": "agent", "act": "wave+jump",
  "seq": "wave+jump", "fromLib": false, "say": null }
```

并广播 `pet-action-journal` 事件。归纳建议：

1. 高频出现的组合（如 `wave+jump` 常伴"恭喜"语境）→ 收编成库招式（省每次展开）
2. `act:"__unknown_gap"` 条目 = LLM 想演但词表没有的动作 → 扩 PRIMS/新 clip/新组合
3. 用户反应（后续消息的情绪）回填 → 记「哪招讨喜」，加权选招
