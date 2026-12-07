import { describe, expect, test } from 'bun:test';
import { JSDOM } from 'jsdom';
import { profileThemeBridge } from '../src/lib/profileThemeBridge';

describe('custom profile theme bridge', () => {
  test('authenticated updates apply CSS without replacing unchanged HTML or reloading the document', () => {
    const dom = new JSDOM('<!doctype html><html><head><style id="tatakai-profile-theme-css">body{color:red}</style></head><body><details open><summary>Collection</summary><p>Saved content</p></details></body></html>', { runScripts: 'outside-only' });
    const { window } = dom;
    const sent: any[] = [];
    window.parent.postMessage = value => { sent.push(value); };
    window.eval(profileThemeBridge('fixture-token'));
    const details = window.document.querySelector('details');
    const send = (patch: any, token = 'fixture-token', source: any = window.parent) => window.dispatchEvent(new window.MessageEvent('message', {
      source, data: { channel: 'tatakai-profile-theme', token, action: 'render', revision: 1, ...patch },
    }));
    expect(sent.some(message => message.action === 'ready')).toBe(true);
    const html = window.document.body.innerHTML;
    send({ html, css: 'body{color:blue}' });
    expect(window.document.querySelector('style')?.textContent).toBe('body{color:blue}');
    expect(window.document.querySelector('details')).toBe(details);
    expect(details?.open).toBe(true);
    expect(sent.at(-1)).toMatchObject({ action: 'rendered', revision: 1, token: 'fixture-token' });
    send({ html: '<h1>Updated content</h1>', css: 'body{color:green}' });
    expect(window.document.querySelector('h1')?.textContent).toBe('Updated content');
    expect(window.document.querySelector('style')?.textContent).toBe('body{color:green}');
    send({ html: '<h1>Forged</h1>', css: 'body{display:none}' }, 'wrong-token');
    send({ html: '<h1>Wrong window</h1>', css: 'body{display:none}' }, 'fixture-token', null);
    expect(window.document.querySelector('h1')?.textContent).toBe('Updated content');
    expect(window.document.querySelector('style')?.textContent).toBe('body{color:green}');
    dom.window.close();
  });
});
