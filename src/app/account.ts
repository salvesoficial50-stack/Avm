/** Estado da conta e das tarefas de fundo (sincronização, identificação). */
import { useSyncExternalStore } from "react";
import { backend, onBackendEvent, type AuthStatus, type SyncRun } from "../platform/backend";
import { library } from "./library";
import { playback } from "./playback";

interface AccountState {
  status: AuthStatus | null;
  lastSync: SyncRun | null;
  syncing: string | null;
  enriching: { done: number; matched: number; remaining: number } | null;
  error: string | null;
}
let state: AccountState = { status: null, lastSync: null, syncing: null, enriching: null, error: null };
const subs = new Set<() => void>();
const set = (p: Partial<AccountState>) => { state = { ...state, ...p }; subs.forEach((f) => f()); };
const msg = (e: unknown) => String((e as Error)?.message ?? e);

const SYNC_EVERY_MS = 30 * 60 * 1000;
let timer = 0;

export const account = {
  get: () => state,
  subscribe(f: () => void) { subs.add(f); return () => subs.delete(f); },

  async init() {
    await onBackendEvent<{ phase: string; count: number }>("sync-progress", (p) =>
      set({ syncing: p.phase === "playlist" ? `Lendo curtidas… ${p.count}` : p.phase === "videos" ? "Lendo metadados…" : "Salvando…" }));
    await onBackendEvent<{ done: number; matched: number; remaining: number }>("enrich-progress", (p) => set({ enriching: p }));
    await account.refresh();
    if (state.status?.connected) {
      const last = state.lastSync?.finishedAt ? Date.parse(state.lastSync.finishedAt) : 0;
      if (Date.now() - last > SYNC_EVERY_MS) void account.sync();
      else void account.enrich();
    }
    clearInterval(timer);
    timer = window.setInterval(() => { if (state.status?.connected) void account.sync(); }, SYNC_EVERY_MS);
  },

  async refresh() {
    try { set({ status: await backend.authStatus(), lastSync: await backend.syncLast() }); } catch (e) { set({ error: msg(e) }); }
  },

  async configure(clientId: string, secret: string) {
    set({ error: null });
    try { await backend.authConfigure(clientId, secret); await account.refresh(); } catch (e) { set({ error: msg(e) }); }
  },

  async connect() {
    set({ error: null, syncing: "Aguardando autorização no navegador…" });
    try { await backend.authConnect(); await account.refresh(); set({ syncing: null }); await account.sync(); }
    catch (e) { set({ error: msg(e), syncing: null }); await account.refresh(); }
  },

  async disconnect() {
    try { await backend.authDisconnect(); } catch (e) { set({ error: msg(e) }); }
    await account.refresh();
  },

  async sync() {
    if (state.syncing) return;
    set({ syncing: "Sincronizando…", error: null });
    try {
      await backend.syncLikes();
      set({ syncing: "Identificando músicas…" });
      await library.reload(true);
      playback.refresh();
    } catch (e) { set({ error: msg(e) }); }
    set({ syncing: null });
    await account.refresh();
    void account.enrich();
  },

  /** Identificação no MusicBrainz em lotes, em segundo plano; recalcula a biblioteca a cada lote. */
  async enrich() {
    if (state.enriching && state.enriching.remaining > 0) return;
    try {
      for (let i = 0; i < 50; i++) {
        set({ enriching: { done: 0, matched: 0, remaining: 1 } });
        await backend.enrichRun(40);
        const s = state.enriching;
        await library.reload(true);
        playback.refresh();
        if (!s || s.done === 0) break;
      }
    } catch (e) { set({ error: msg(e) }); }
    set({ enriching: null });
  },
};

export function useAccount(): AccountState {
  return useSyncExternalStore(account.subscribe, account.get);
}
