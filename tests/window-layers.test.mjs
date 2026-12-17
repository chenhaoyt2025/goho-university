import test from 'node:test';
import assert from 'node:assert/strict';

class FakeElement {
  constructor(id = '') { this.id = id; this.style = {}; this.hidden = false; this.attrs = {}; this.listeners = {}; this.children = []; }
  setAttribute(name, value) { this.attrs[name] = String(value); }
  getAttribute(name) { return this.attrs[name] ?? null; }
  addEventListener(name, callback) { (this.listeners[name] ||= []).push(callback); }
  append(element) { this.children.push(element); }
  fire(name, event = {}) { for (const callback of this.listeners[name] || []) callback(event); }
}

test('floating windows follow activation order and pinned windows stay above regular windows', async () => {
  const elements = new Map();
  globalThis.document = {
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, new FakeElement(id));
      return elements.get(id);
    },
    createElement: () => new FakeElement(),
  };
  globalThis.window = {};
  await import('../window-layers.js?test=' + Date.now());
  const chat = elements.get('liveChat');
  const scope = elements.get('audioScopeWindow');
  const gift = elements.get('giftPatcher');
  const chatHeader = elements.get('chatDragHandle');
  const scopeHeader = elements.get('audioScopeWindowDragHandle');
  const chatPin = chatHeader.children[0];
  const scopePin = scopeHeader.children[0];

  chat.fire('pointerdown');
  scope.fire('pointerdown');
  assert.ok(Number(scope.style.zIndex) > Number(chat.style.zIndex));
  chat.fire('pointerdown');
  assert.ok(Number(chat.style.zIndex) > Number(scope.style.zIndex));

  chatPin.fire('click', { stopPropagation() {} });
  gift.fire('pointerdown');
  // Active windows sit above all inactive windows; pinned takes priority
  // only among those inactive windows.
  assert.ok(Number(gift.style.zIndex) > Number(chat.style.zIndex));
  assert.ok(Number(chat.style.zIndex) > Number(scope.style.zIndex));
  scopePin.fire('click', { stopPropagation() {} });
  assert.ok(Number(scope.style.zIndex) > Number(chat.style.zIndex));
  chatPin.fire('click', { stopPropagation() {} });
  assert.ok(Number(chat.style.zIndex) > Number(scope.style.zIndex));
  gift.fire('pointerdown');
  assert.ok(Number(gift.style.zIndex) > Number(scope.style.zIndex));
  assert.ok(Number(scope.style.zIndex) > Number(chat.style.zIndex));
});
