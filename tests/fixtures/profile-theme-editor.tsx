import { mock } from 'bun:test';
import assert from 'node:assert/strict';
import React, { act, forwardRef } from 'react';
import { JSDOM } from 'jsdom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DEFAULT_CUSTOM_THEME } from '../../src/lib/profileTemplate';

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'https://tatakai.test/' });
for (const name of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'Event', 'MouseEvent', 'MutationObserver']) {
  Object.defineProperty(globalThis, name, { configurable: true, value: (dom.window as any)[name] });
}
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true, requestAnimationFrame: (callback: any) => setTimeout(callback, 0), cancelAnimationFrame: clearTimeout });
const { createRoot } = await import('react-dom/client');
const cache = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
let user: any = { id: 'owner-a' };
const saved = { ...DEFAULT_CUSTOM_THEME, theme_name: 'Saved theme', enabled: true, html: '<h1>Saved {name}</h1>', css: 'body{color:#eee;background:#123456}' };
let query: any = { data: undefined, isPending: true, isLoading: true, isError: false, isFetching: true, refetch: async () => { retries++; } };
let retries = 0;
let originalMounts = 0;
const openings: any[] = [];
const writes: any[] = [];
const previewData: any = {
  owner: { user_id: 'owner-a', display_name: 'Fixture owner' }, isOwner: true, canViewLibrary: true, canViewHistory: true, canViewCalendar: true,
  badges: [], library: [], activity: [], favorites: [], links: [], stats: { anime: 1, manga: 2, episodes: 3, hours: 4, completed: 1, streak: 0, longestStreak: 0 },
  following: false, followers: 0, followPending: false, onFollow() {}, loading: false, error: false,
};
mock.module('../../src/contexts/AuthContext', () => ({ useAuth: () => ({ user }) }));
mock.module('../../src/contexts/SettingsModalContext', () => ({ useSettingsModal: () => ({ openSettings: (...args: any[]) => openings.push(args) }) }));
mock.module('../../src/contexts/ProfilePresentationContext', () => ({ FullPageProfileSurface: ({ children }: any) => <div data-full-page>{children}</div> }));
mock.module('../../src/hooks/user/useCustomProfileTheme', () => ({
  customProfileThemeQueryKey: (viewer: string, owner: string) => ['profile-custom-code', viewer, owner],
  useCustomProfileTheme: (owner: string) => ({ ...query, data: cache.getQueryData(['profile-custom-code', user?.id, owner]) ?? query.data }),
  useCustomThemePreviewData: () => ({ data: previewData, followingCount: 0, isLoading: false, isError: false }),
}));
mock.module('../../src/components/profile/CustomProfileThemeFrame', () => ({
  CustomProfileThemeFrame: ({ code }: any) => <div data-custom-frame data-html={code.html} data-css={code.css} />,
}));
mock.module('../../src/integrations/supabase/client', () => ({ supabase: { rpc: async (name: string, args: any) => { writes.push({ name, args }); return { error: null }; } } }));
mock.module('sonner', () => ({ toast: { success() {}, error(message: string) { throw new Error(message); } } }));
mock.module('../../src/components/ui/sliding-tab-list', () => ({ SlidingTabList: ({ children, ...props }: any) => <div {...props}>{children}</div> }));
mock.module('../../src/components/ui/button', () => ({ Button: ({ children, variant, size, ...props }: any) => <button {...props}>{children}</button> }));
mock.module('../../src/components/ui/input', () => ({ Input: forwardRef<any, any>((props, ref) => <input {...props} ref={ref} />) }));
mock.module('../../src/components/ui/textarea', () => ({ Textarea: forwardRef<any, any>((props, ref) => <textarea {...props} ref={ref} />) }));
mock.module('../../src/components/ui/label', () => ({ Label: (props: any) => <label {...props} /> }));
mock.module('../../src/components/ui/switch', () => ({ Switch: ({ checked, onCheckedChange, ...props }: any) => <input type="checkbox" {...props} checked={checked} onChange={event => onCheckedChange(event.target.checked)} /> }));

const { ProfileCodeEditor, ProfileCustomSurface } = await import('../../src/components/profile/ProfileCustomCode');
const root = createRoot(document.getElementById('root')!);
const render = async (node: React.ReactNode) => { await act(async () => { root.render(<QueryClientProvider client={cache}>{node}</QueryClientProvider>); }); };
const click = async (text: string) => {
  const node = [...document.querySelectorAll('button')].find(button => button.textContent === text || button.getAttribute('aria-label') === text);
  assert(node && !node.disabled, `Missing or disabled button: ${text}`);
  await act(async () => { node.dispatchEvent(new MouseEvent('click', { bubbles: true })); await new Promise(resolve => setTimeout(resolve, 0)); });
};
const fill = async (id: string, value: string) => {
  const node = document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement;
  assert(node && !node.disabled, `Missing or disabled field: ${id}`);
  const prototype = node.tagName === 'TEXTAREA' ? dom.window.HTMLTextAreaElement.prototype : dom.window.HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(node, value); node.dispatchEvent(new Event('input', { bubbles: true })); });
};
function Original() { originalMounts++; return <p>Original profile fixture</p>; }

await render(<ProfileCustomSurface userId="owner-a" data={previewData}><Original /></ProfileCustomSurface>);
assert.equal(originalMounts, 1, 'The original profile should be visible during the custom-theme request');
assert(!document.querySelector('[data-full-page], [role="status"]'));
query = { ...query, isPending: false, isLoading: false, isFetching: false, isError: true };
await render(<ProfileCustomSurface userId="owner-a" data={previewData}><Original /></ProfileCustomSurface>);
assert(document.querySelector('[role="alert"]'), 'A load failure should still offer recovery');
await click('Retry');
assert.equal(retries, 1);
await click('Original profile');
assert.equal(originalMounts, 2);

query = { ...query, data: saved, isError: false };
await render(<ProfileCustomSurface userId="owner-b" data={{ ...previewData, owner: { ...previewData.owner, user_id: 'owner-b' } }}><Original /></ProfileCustomSurface>);
assert(document.querySelector('[data-custom-frame]'), 'Original-view recovery must reset immediately for a different profile');
await render(<ProfileCustomSurface userId="owner-a" data={previewData}><Original /></ProfileCustomSurface>);
await click('Edit custom theme');
assert.deepEqual(openings.at(-1), ['profile-store', 'html-css']);

query = { ...query, data: undefined, isPending: true, isLoading: true, isFetching: true };
await render(<ProfileCodeEditor />);
assert(!document.querySelector('textarea'), 'The editor must wait for saved code before exposing a starter draft');
assert(document.querySelector('[role="status"]'));
query = { ...query, data: saved, isPending: false, isLoading: false, isFetching: false };
await render(<ProfileCodeEditor />);
assert.equal((document.getElementById('profile-html') as HTMLTextAreaElement).value, saved.html);
await fill('profile-css', 'body{color:');
assert([...document.querySelectorAll('button')].find(button => button.textContent === 'Save & use theme')?.disabled, 'An invalid CSS draft must not be saved while showing retained preview styles');
await fill('profile-css', saved.css);
await fill('profile-html', '<h1>Edited {name}</h1>');
assert.equal(document.querySelector('[data-custom-frame]')?.getAttribute('data-html'), '<h1>Edited {name}</h1>');
query = { ...query, data: { ...saved, html: '<h1>Older background response</h1>' } };
await render(<ProfileCodeEditor />);
assert.equal((document.getElementById('profile-html') as HTMLTextAreaElement).value, '<h1>Edited {name}</h1>', 'Background responses must preserve edits');
await click('Save & use theme');
assert.equal(writes.at(-1).args.p_html, '<h1>Edited {name}</h1>');
assert.equal((cache.getQueryData(['profile-custom-code', 'owner-a', 'owner-a']) as any)?.html, '<h1>Edited {name}</h1>', 'Saving should publish the saved snapshot immediately');
await render(<ProfileCodeEditor />);
assert.equal((document.getElementById('profile-html') as HTMLTextAreaElement).value, '<h1>Edited {name}</h1>');

user = { id: 'owner-b' };
query = { ...query, data: undefined, isPending: true, isLoading: true };
await render(<ProfileCodeEditor />);
assert(!document.querySelector('textarea'), 'Switching accounts must not expose the previous account draft');
query = { ...query, isPending: false, isLoading: false, isError: true };
await render(<ProfileCodeEditor />);
assert(document.querySelector('[role="alert"]'));
assert(!document.querySelector('textarea'), 'A failed load must not allow overwriting an unknown saved theme');
await act(async () => { root.unmount(); });
cache.clear();
dom.window.close();
console.log('PROFILE_THEME_EDITOR_OK');
