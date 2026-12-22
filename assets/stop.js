"use strict";
// The visible button follows the latest binding, never a cached row from a
// different session. A queued Send must not turn a double tap into an Esc.
const interrupting = new Map();
const sendHolds = new Map();

function workingAgent(p) {
  return p?.agent && ["working", "running"].includes(p.status) &&
    !/^grok$/i.test(p.kind) && (demo || ["tmux", "herdr", "core"].includes(p.backend));
}

function currentAgentRecord(p) {
  if (demo) return p;
  if (!p?.host.online) return null;
  const live = p.host.items?.find(item => item.key === p.key);
  return live && targetID(p) === targetID(live) ? live : null;
}

function holdComposerStop(p) {
  const id = targetID(p);
  clearTimeout(sendHolds.get(id));
  sendHolds.set(id, setTimeout(() => {
    sendHolds.delete(id);
    if (current && targetID(current) === id) updateComposerAction(current);
  }, 1000));
}

function updateComposerAction(p) {
  const field = $("#draft"), button = $("#inputCard .composer .send");
  if (!p || current !== p || !field || !button) return;
  const id = targetID(p);
  const hasText = !!field.value.trim() || (typeof readyPaths === "function" && readyPaths(p).length > 0);
  const stop = !hasText && !field.composing && !sendHolds.has(id) && workingAgent(currentAgentRecord(p));
  const waiting = interrupting.has(id);
  const label = stop ? (waiting ? "正在停止" : "停止") : "发送";
  if (button.getAttribute("aria-label") !== label) {
    button.setAttribute("aria-label", label);
    button.classList.toggle("stopAgent", stop);
    button.innerHTML = !stop ? icon("arrow-up") : waiting
      ? '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="8" stroke="currentColor" stroke-width="3" stroke-dasharray="37 14"/></svg>'
      : '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor"/></svg>';
  }
  button.disabled = !!field.composing || dispatchingDraft.has(id) || (!hasText && (!stop || waiting))
    || (!stop && typeof pendingAttachments === "function" && pendingAttachments(p));
}

async function composerAction(p) {
  const field = $("#draft"), button = $("#inputCard .composer .send");
  if (!field || current !== p || field.composing || !button || button.disabled || overlay.childElementCount) return;
  if (!button.classList.contains("stopAgent")) return send(p);
  const id = targetID(p);
  const before = currentAgentRecord(p);
  if (field.value.trim() || readyPaths(p).length || !workingAgent(before) || interrupting.has(id) || sendHolds.has(id)) {
    updateComposerAction(p);
    return;
  }
  const request = {};
  interrupting.set(id, request);
  updateComposerAction(p);
  const valid = live => current === p && field.isConnected && !field.composing && !field.value.trim() &&
    !overlay.childElementCount && !dispatchingDraft.has(id) && !sendHolds.has(id) &&
    workingAgent(live) && targetID(live) === id && before.turn === live.turn;
  function release() {
    if (interrupting.get(id) !== request) return;
    interrupting.delete(id);
    if (current && targetID(current) === id) updateComposerAction(current);
  }
  try {
    const live = await verifyPane(p);
    if (!valid(live)) throw Error("状态已变化，未发送停止请求");
    if (demo) {
      p.status = "idle";
      toast("演示已停止");
    } else if (p.backend === "core") {
      const checked = await coreCheck(live);
      if (!valid(checked)) throw Error(staleAgent);
      await coreRPC(p.host, p.core, "terminal.interrupt", { terminal: p.id, timeout: 2 });
    } else if (p.backend === "tmux") {
      await tmuxAction(live, "send-keys", ["Escape"]);
    } else {
      await rpc(p.host, "agent.send_keys", { target: p.id, keys: ["esc"] });
    }
  } catch (error) {
    release();
    throw error;
  }
  if (demo) {
    release();
    if (mode === "chat" && $(".status")) mount($(".status"), chatStatus(p));
    if (mode === "terminal" && $(".agentState")) $(".agentState").innerHTML = dot(p) + agentStatusTitle(p.status);
    return;
  }
  setTimeout(async () => {
    try {
      if (current !== p) return;
      const after = await verifyPane(p);
      if (current !== p) return;
      const row = currentAgentRecord(p);
      if (row && row.turn === after.turn) row.status = after.status;
      if (workingAgent(after) && after.turn === before.turn) toast("已请求停止，Agent 仍显示运行中");
    } catch {
      if (current === p) toast("停止结果未确认，请检查终端");
    } finally {
      release();
    }
  }, p.backend === "core" ? 1000 : 3000);
}
