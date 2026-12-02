import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import type { Toolkit } from '@shared/types';
import { BotAvatarFor } from '../../avatar/BotAvatar';
import { configApi, type ComputerDetails } from '../../lib/configApi';
import { useConfigUI, type AppSection, type Theme } from '../../configStore';
import { useStore } from '../../store';
import { computerStatusText } from '../DetailsPanel';
import { Icon } from '../Icon';
import { ToolkitLogo } from '../ToolkitLogo';
import { Glyph } from './glyphs';
import { ConfirmButton } from './ui';

const SECTIONS: { id: AppSection; label: string }[] = [
  { id: 'general', label: 'General' },
  { id: 'computer', label: 'Computer' },
  { id: 'permissions', label: 'Permissions' },
  { id: 'apps', label: 'Connected apps' },
  { id: 'account', label: 'Account' },
];

/** Full-window settings page, opened from the account menu. */
export function AppSettings() {
  const section = useConfigUI((s) => s.appSettings);
  const close = useConfigUI((s) => s.closeAppSettings);
  const open = useConfigUI((s) => s.openAppSettings);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.modal-root')) { e.preventDefault(); close(); } };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [close]);
  if (!section) return null;
  return createPortal(
    <div className="app-settings" role="dialog" aria-modal="true" aria-label="Settings">
      <aside className="app-settings__nav">
        <button type="button" className="app-settings__back" onClick={close}><Glyph name="arrow_left" size={14} /> Back to Bots</button>
        <div className="app-settings__heading">Settings</div>
        {SECTIONS.map((s) => (
          <button key={s.id} type="button" className={`cfg-nav__item${section === s.id ? ' is-active' : ''}`} onClick={() => open(s.id)} aria-current={section === s.id || undefined}>
            {s.label}
          </button>
        ))}
      </aside>
      <div className="app-settings__main">
        <button type="button" className="app-settings__close icon-btn" onClick={close} aria-label="Close settings" title="Close (Esc)"><Icon name="close" opacity={0.8} /></button>
        <div className="app-settings__page">
          {section === 'general' && <GeneralSection />}
          {section === 'computer' && <ComputerSection />}
          {section === 'permissions' && <PermissionsSection />}
          {section === 'apps' && <AppsSection />}
          {section === 'account' && <AccountSection />}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function PageHead({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="app-settings__head">
      <h1>{title}</h1>
      {sub && <p>{sub}</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------

function ThemeTile({ value, label, current, onPick }: { value: Theme; label: string; current: Theme; onPick: (t: Theme) => void }) {
  return (
    <button type="button" role="radio" aria-checked={current === value} className={`theme-tile${current === value ? ' is-active' : ''}`} onClick={() => onPick(value)}>
      <span className={`theme-tile__art is-${value}`} aria-hidden>
        <span className="theme-tile__side" />
        <span className="theme-tile__pane"><i /><i /><b /></span>
      </span>
      <span className="theme-tile__label">{label}</span>
    </button>
  );
}

function GeneralSection() {
  const theme = useConfigUI((s) => s.theme);
  const setTheme = useConfigUI((s) => s.setTheme);
  const [status, setStatus] = useState<{ xaiConfigured: boolean; composioConfigured: boolean; orgoConfigured: boolean } | null>(null);
  const [xaiKey, setXaiKey] = useState('');
  const [composioKey, setComposioKey] = useState('');
  const [orgoKey, setOrgoKey] = useState('');
  const [orgoWorkspaceId, setOrgoWorkspaceId] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => { configApi.providerStatus().then(setStatus).catch((e) => setMessage((e as Error).message)); }, []);
  const saveProviders = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const result = await configApi.configureProviders({
        ...(xaiKey.trim() ? { xaiKey: xaiKey.trim() } : {}),
        ...(composioKey.trim() ? { composioKey: composioKey.trim() } : {}),
        ...(orgoKey.trim() ? { orgoKey: orgoKey.trim() } : {}),
        ...(orgoWorkspaceId.trim() ? { orgoWorkspaceId: orgoWorkspaceId.trim() } : {}),
      });
      setStatus(result.status);
      setXaiKey('');
      setComposioKey('');
      setOrgoKey('');
      setOrgoWorkspaceId('');
      setMessage('Saved. Your Grok key is active immediately; connected-app and computer features are enabled when their provider keys are supplied.');
    } catch (err) {
      setMessage((err as Error).message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <>
      <PageHead title="General" />
      <section className="cfg-section">
        <div className="cfg-section__label">Theme</div>
        <div className="theme-tiles" role="radiogroup" aria-label="Theme">
          <ThemeTile value="system" label="System" current={theme} onPick={setTheme} />
          <ThemeTile value="light" label="Light" current={theme} onPick={setTheme} />
          <ThemeTile value="dark" label="Dark" current={theme} onPick={setTheme} />
        </div>
        <div className="cfg-field__hint">System follows your device’s light or dark setting.</div>
      </section>
      <section className="cfg-section">
        <div className="cfg-section__label">AI and computer providers</div>
        <form className="cfg-card" onSubmit={saveProviders} style={{ padding: 16, display: 'grid', gap: 12 }}>
          <div className="cfg-row">
            <div className="cfg-row__text">
              <div className="cfg-row__title">Grok (xAI) API key <span className="cfg-chip">{status?.xaiConfigured ? 'Configured' : 'Required'}</span></div>
              <div className="cfg-row__sub">Required for your Bots to think and respond. Paste your key here; it is never sent back to the browser.</div>
            </div>
          </div>
          <input className="cfg-input" type="password" autoComplete="new-password" spellCheck={false} placeholder={status?.xaiConfigured ? 'Already saved — enter only to replace' : 'Paste your xAI API key'} value={xaiKey} onChange={(e) => setXaiKey(e.target.value)} />
          <div className="cfg-row">
            <div className="cfg-row__text">
              <div className="cfg-row__title">Composio API key <span className="cfg-chip">{status?.composioConfigured ? 'Configured' : 'Optional'}</span></div>
              <div className="cfg-row__sub">Enables connected apps such as Gmail, Calendar and other integrations.</div>
            </div>
          </div>
          <input className="cfg-input" type="password" autoComplete="new-password" spellCheck={false} placeholder={status?.composioConfigured ? 'Already saved — enter only to replace' : 'Paste your Composio key (optional)'} value={composioKey} onChange={(e) => setComposioKey(e.target.value)} />
          <div className="cfg-row">
            <div className="cfg-row__text">
              <div className="cfg-row__title">Orgo API key and workspace <span className="cfg-chip">{status?.orgoConfigured ? 'Configured' : 'Optional'}</span></div>
              <div className="cfg-row__sub">Enables each Bot to have its own cloud computer. Provider usage may incur charges.</div>
            </div>
          </div>
          <input className="cfg-input" type="password" autoComplete="new-password" spellCheck={false} placeholder={status?.orgoConfigured ? 'Orgo key already saved — enter to replace' : 'Orgo API key (optional)'} value={orgoKey} onChange={(e) => setOrgoKey(e.target.value)} />
          <input className="cfg-input" type="text" autoComplete="off" spellCheck={false} placeholder={status?.orgoConfigured ? 'Workspace already saved — enter to replace' : 'Orgo workspace ID (optional)'} value={orgoWorkspaceId} onChange={(e) => setOrgoWorkspaceId(e.target.value)} />
          {message && <div className="cfg-field__hint" role="status">{message}</div>}
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="submit" className="cfg-btn cfg-btn--primary" disabled={saving || (!xaiKey.trim() && !composioKey.trim() && !orgoKey.trim() && !orgoWorkspaceId.trim())}>
              {saving ? 'Saving…' : 'Save provider settings'}
            </button>
          </div>
        </form>
        <div className="cfg-field__hint">Keys are saved locally in the app folder and are not displayed again. Leave a field blank to keep its existing value. Keep this folder private and never share it.</div>
      </section>
    </>
  );
}

// ---------------------------------------------------------------------------

function ComputerSection() {
  const computer = useStore((s) => s.computer);
  const bots = useStore((s) => s.bots);
  const [details, setDetails] = useState<ComputerDetails | null>(null);
  const [busy, setBusy] = useState<{ botId: string; kind: 'wake' | 'sleep' } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const load = useCallback(() => { configApi.computerDetails().then(setDetails).catch(() => {}); }, []);
  useEffect(() => { load(); }, [load, computer?.status, computer?.bots?.length]);

  const byId = new Map((details?.computers ?? []).map((item) => [item.botId, item]));
  const act = async (botId: string, kind: 'wake' | 'sleep') => {
    setBusy({ botId, kind });
    setNote(null);
    try {
      if (kind === 'wake') await configApi.wake(botId);
      else await configApi.sleep(botId);
      await load();
      await useStore.getState().loadComputer();
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <PageHead title="Bot computers" sub="Each Bot gets its own persistent computer, browser profile, files and desktop. Computers are created only when a Bot first needs one." />
      <section className="cfg-section">
        <div className="cfg-card">
          <div className="cfg-row">
            <div className="cfg-row__text">
              <div className="cfg-row__title">
                {details ? `${details.capacity.allocatedBotComputers} of ${details.capacity.maxBotComputers} Bot computers allocated` : 'Checking computer capacity…'}
              </div>
              <div className="cfg-row__sub">{details?.capacity.note ?? 'Checking your configured safety cap.'}</div>
            </div>
          </div>
          {details?.legacySharedComputer?.preserved && (
            <div className="cfg-error cfg-error--inset">
              A legacy shared computer is being preserved and has not been migrated or deleted. Its existing files remain on that old computer; it may still count toward your Orgo workspace capacity and billing.
            </div>
          )}
          {note && <div className="cfg-error cfg-error--inset">{note}</div>}
        </div>
      </section>

      <section className="cfg-section">
        <div className="cfg-section__label">Your Bots</div>
        <div className="cfg-card">
          {bots.map((bot) => {
            const pc = byId.get(bot.id);
            const status = pc?.status ?? 'absent';
            const running = status === 'running';
            const transitioning = status === 'creating' || status === 'starting' || status === 'resuming' || status === 'suspending';
            const active = busy?.botId === bot.id;
            return (
              <div key={bot.id} className="cfg-row">
                <BotAvatarFor bot={bot} size={28} />
                <div className="cfg-row__text">
                  <div className="cfg-row__title">{bot.name} · {pc ? computerStatusText(pc) : 'Not created yet'}</div>
                  <div className="cfg-row__sub">
                    {pc?.error ?? (pc?.orgoId ? 'Dedicated persistent computer' : 'Created automatically when this Bot first uses its desktop')}
                  </div>
                </div>
                {running || status === 'suspending' ? (
                  <button type="button" className="cfg-btn cfg-btn--secondary" disabled={!running || !!busy} onClick={() => act(bot.id, 'sleep')}>
                    {active && busy?.kind === 'sleep' || status === 'suspending' ? 'Going to sleep…' : 'Sleep'}
                  </button>
                ) : (
                  <button type="button" className="cfg-btn cfg-btn--primary" disabled={transitioning || !!busy} onClick={() => act(bot.id, 'wake')}>
                    {active && busy?.kind === 'wake' || transitioning ? 'Waking…' : 'Wake'}
                  </button>
                )}
                <ConfirmButton
                  className="cfg-btn cfg-btn--secondary"
                  confirmLabel="Reset desktop"
                  disabled={!running || !!busy}
                  title={running ? 'Closes the windows on this Bot’s own desktop' : 'Wake this Bot computer first'}
                  onConfirm={async () => { try { await configApi.resetScreen(bot.id); setNote(null); load(); } catch (e) { setNote((e as Error).message); } }}
                >
                  Reset
                </ConfirmButton>
              </div>
            );
          })}
          {!bots.length && <div className="cfg-empty cfg-empty--flat">Create a Bot to give it its own computer.</div>}
        </div>
        <div className="cfg-field__hint">
          The configured cap limits how many dedicated computers this app will create for your account. It does not guarantee that your Orgo plan has that capacity or that computer usage is free. Check provider billing before increasing the cap.
        </div>
      </section>
    </>
  );
}

// ---------------------------------------------------------------------------

function humanizeTool(slug: string): { app: string; action: string } {
  const parts = slug.split(/[_:]/).filter(Boolean);
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
  if (parts.length < 2) return { app: cap(slug), action: '' };
  return { app: cap(parts[0]), action: cap(parts.slice(1).join(' ')) };
}

function PermissionsSection() {
  const [policies, setPolicies] = useState<{ tool: string; mode: string }[] | null>(null);
  const load = useCallback(() => { configApi.policies().then((r) => setPolicies(r.policies)).catch(() => setPolicies([])); }, []);
  useEffect(() => { load(); }, [load]);
  return (
    <>
      <PageHead title="Permissions" sub="Actions your Bots can take without asking first. Remove one and they’ll ask again next time." />
      <section className="cfg-section">
        <div className="cfg-card">
          {policies === null ? <div className="cfg-empty cfg-empty--flat">Loading…</div> : policies.length === 0 ? (
            <div className="cfg-empty cfg-empty--flat">Nothing here yet. When you choose “Always allow” on an approval, it shows up here.</div>
          ) : policies.map((p) => {
            const h = humanizeTool(p.tool);
            return (
              <div key={p.tool} className="cfg-row">
                <div className="cfg-row__text">
                  <div className="cfg-row__title">{h.app}{h.action ? ` · ${h.action}` : ''}</div>
                  <div className="cfg-row__sub">{p.mode === 'always_allow' ? 'Always allowed' : p.mode === 'blocked' ? 'Never allowed' : 'Asks first'} · <code className="cfg-code">{p.tool}</code></div>
                </div>
                <button type="button" className="cfg-btn cfg-btn--secondary" onClick={() => configApi.deletePolicy(p.tool).then(load).catch(() => {})}>Ask again</button>
              </div>
            );
          })}
        </div>
      </section>
    </>
  );
}

// ---------------------------------------------------------------------------

function AppsSection() {
  const version = useStore((s) => s.connectionsVersion);
  const [apps, setApps] = useState<Toolkit[] | null>(null);
  useEffect(() => { configApi.connectedApps().then((r) => setApps(r.connectedApps ?? [])).catch(() => setApps([])); }, [version]);
  const openApps = () => { useConfigUI.getState().closeAppSettings(); useStore.getState().setModal('apps'); };
  return (
    <>
      <PageHead title="Connected apps" sub="Apps your Bots can use for you, like email, calendar and docs." />
      <section className="cfg-section">
        <div className="cfg-card">
          <div className="cfg-row">
            <div className="cfg-row__text">
              <div className="cfg-row__title">{apps === null ? 'Checking…' : apps.length ? `${apps.length} app${apps.length === 1 ? '' : 's'} connected` : 'No apps connected yet'}</div>
              <div className="cfg-row__sub">Bots ask before doing anything that changes data in an app.</div>
            </div>
            <button type="button" className="cfg-btn cfg-btn--primary" onClick={openApps}>{apps?.length ? 'Manage apps' : 'Connect apps'}</button>
          </div>
          {apps?.map((a) => (
            <div key={a.slug} className="cfg-row">
              <ToolkitLogo name={a.name} logo={a.logo} size={28} radius={7} />
              <div className="cfg-row__text">
                <div className="cfg-row__title">{a.name}</div>
                {a.description && <div className="cfg-row__sub">{a.description}</div>}
              </div>
              <span className="cfg-chip">Connected</span>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

// ---------------------------------------------------------------------------

function AccountSection() {
  const user = useStore((s) => s.user);
  const [busy, setBusy] = useState(false);
  const initials = (user?.name ?? user?.email ?? '?').trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  return (
    <>
      <PageHead title="Account" />
      <section className="cfg-section">
        <div className="cfg-card">
          <div className="cfg-row">
            <span className="account__initials">{initials}</span>
            <div className="cfg-row__text">
              <div className="cfg-row__title">{user?.name}</div>
              <div className="cfg-row__sub">{user?.email}</div>
            </div>
            <button type="button" className="cfg-btn cfg-btn--secondary" disabled={busy} onClick={async () => { setBusy(true); await configApi.logout().catch(() => {}); location.reload(); }}>
              {busy ? 'Signing out…' : 'Sign out'}
            </button>
          </div>
        </div>
      </section>
    </>
  );
}
