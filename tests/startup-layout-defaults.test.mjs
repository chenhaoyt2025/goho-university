import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { startupPanelLayout, scopeWorkspace } from '../startup-panel-layout.mjs';

const layoutCases = [
  { width:1440, height:900, status:90, obstacles:[{left:1094,top:367,right:1344,bottom:677},{left:1250,top:12,right:1420,bottom:94}] },
  { width:852, height:393, status:84, obstacles:[{left:526,top:133,right:776,bottom:323},{left:669,top:10,right:840,bottom:80}] },
  { width:390, height:844, status:92, obstacles:[{left:144,top:482,right:380,bottom:742},{left:265,top:12,right:377,bottom:95}] },
  { width:320, height:640, status:125, obstacles:[{left:74,top:278,right:310,bottom:538}] },
];

for (const { width,height,status,obstacles } of layoutCases) {
  test('centered square scope avoids status and default panels at '+width+'×'+height, () => {
    const {scope} = startupPanelLayout(width,height,status,obstacles);
    assert.ok(scope.width >= 100, 'default scope stays usable');
    assert.equal(scope.width,scope.height);
    assert.ok(Math.abs(scope.left + scope.width/2 - width/2) <= 1);
    assert.ok(scope.top >= status + 10);
    assert.ok(scope.top + scope.height <= scopeWorkspace(width,height,status).bottom);
    for (const o of obstacles) {
      assert.ok(scope.left + scope.width <= o.left - 10 || scope.left >= o.right + 10
        || scope.top + scope.height <= o.top - 10 || scope.top >= o.bottom + 10, 'default panel overlap');
    }
  });
}

const fromRoot = (path) => readFile(new URL(path, import.meta.url),'utf8');
const [html, floating, app, styles] = await Promise.all(['../index.html','../floating-panels.js','../app.js','../styles.css'].map(fromRoot));

test('Vibe Coding is closed until the user reopens it using the real handler', () => {
  assert.match(html, /id="liveCodingPatcher"[^>]*\bhidden>/);
  assert.match(html, /id="liveCodingPanelToggle"[^>]*aria-expanded="false"/);
  const elements = new Map();
  const event = [];
  const focused = [];
  function element(id) {
    if (!elements.has(id)) elements.set(id,{hidden:true,dataset:{},style:{},attrs:{},listeners:{},
      addEventListener(name,fn){this.listeners[name]=fn;},
      setAttribute(n,v){this.attrs[n]=v;},
      getBoundingClientRect(){return {width:0,height:0};},
    });
    return elements.get(id);
  }
  runInNewContext(floating,{
    document:{querySelector:element},localStorage:{getItem:()=>null},
    window:{innerWidth:1440,innerHeight:900,addEventListener(){},dispatchEvent:e=>event.push(e),
      gohoFocusFloatingPanel:e=>focused.push(e)},
    CustomEvent:class { constructor(type,opts){this.type=type;this.detail=opts.detail;} },
  });
  const panel=element('#liveCodingPatcher');
  const toggle=element('#liveCodingPanelToggle');
  assert.equal(panel.hidden,true);
  assert.equal(event.length,0);
  toggle.listeners.click();
  assert.equal(panel.hidden,false);
  assert.equal(toggle.attrs['aria-expanded'],'true');
  assert.equal(focused[0],panel);
  assert.equal(event[0].detail.source,'generative');
  element('#liveCodingCloseButton').listeners.click();
  assert.equal(panel.hidden,true);
});

test('Connect status stays over activated/pinned floating panels without taking clicks', async () => {
  const z=styles.match(/#deviceNotice\s*{\s*z-index:\s*(\d+);\s*pointer-events:\s*none;/);
  assert.ok(z);
  const layers=await fromRoot('../window-layers.js');
  const ids=layers.slice(0,layers.indexOf('].map(')).match(/^  \["/gm).length;
  assert.ok(Number(z[1]) >= 100 + ids);
  assert.match(app,/if \(!startup\) window\.gohoFocusFloatingPanel/);
  assert.match(app,/ResizeObserver\(clampAudioScopeWindow\)\.observe\(deviceNotice\)/);
});
