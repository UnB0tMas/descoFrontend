import { isPlatformBrowser } from '@angular/common';
import { computed, DestroyRef, effect, inject, Injectable, PLATFORM_ID, signal, untracked } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AccessStore } from '../access/access.store';
import { SessionStore } from '../session/session.store';
import { UotContextStore } from '../../features/uot/state/uot-context.store';

export type NotificationCategory = 'documentos' | 'reportes' | 'alertas';
export type NotificationTone = 'info' | 'success' | 'warning' | 'error';
export interface NotificationInput {
  id: string;
  version: string;
  category: NotificationCategory;
  tone: NotificationTone;
  title: string;
  message: string;
  route: string;
  destination: string;
  date: string;
  readInitially?: boolean;
}
export interface AppNotification extends NotificationInput { read: boolean; }
export interface NotificationHistory {
  items: AppNotification[];
  seen: { id: string; version: string }[];
}
const LIMIT = 10;
// Identificadores de deduplicación, sin contenido ni datos personales.
const SEEN_LIMIT = 200;
const empty = (): NotificationHistory => ({ items: [], seen: [] });
const pathOf = (url: string) => url.split(/[?#]/)[0].replace(/\/$/, '') || '/';
const internal = (route: string) => /^\/(?!\/)[^\\\s]*$/.test(route);

export function matchesNotification(item: NotificationInput, url: string): boolean {
  const path = pathOf(url);
  return path === pathOf(item.route) ||
    (item.category === 'documentos' && path === '/documentos/recibidos') ||
    (item.category === 'reportes' && (path === '/reportes' || path.startsWith('/reportes/')));
}

export function mergeNotifications(history: NotificationHistory, incoming: readonly NotificationInput[], url: string): NotificationHistory {
  let items = [...history.items];
  let seen = [...history.seen];
  for (const item of [...incoming].sort((a, b) => Date.parse(a.date) - Date.parse(b.date))) {
    if (!internal(item.route) || !item.id || !item.version || !Number.isFinite(Date.parse(item.date))) continue;
    const previous = seen.find(entry => entry.id === item.id);
    if (previous?.version === item.version) continue;
    if (item.category === 'reportes' && (previous?.version === 'LISTO' || previous?.version === 'ERROR') &&
        (item.version === 'PENDIENTE' || item.version === 'PROCESANDO')) continue;
    // Una transición de estado vuelve a notificar; un refresco del mismo estado no.
    const date = previous ? new Date().toISOString() : item.date;
    const read = !!item.readInitially || matchesNotification(item, url);
    items = [{ ...item, date, read }, ...items.filter(entry => entry.id !== item.id)];
    seen = [{ id: item.id, version: item.version }, ...seen.filter(entry => entry.id !== item.id)];
  }
  return {
    items: items.sort((a, b) => Date.parse(b.date) - Date.parse(a.date)).slice(0, LIMIT),
    seen: seen.slice(0, SEEN_LIMIT),
  };
}

@Injectable({ providedIn: 'root' })
export class NotificationCenterStore {
  private readonly access = inject(AccessStore);
  private readonly session = inject(SessionStore);
  private readonly uot = inject(UotContextStore);
  private readonly router = inject(Router);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly state = signal<{ key: string; history: NotificationHistory }>({ key: '', history: empty() });
  readonly scope = computed(() => {
    const user = this.access.user();
    const uot = this.uot.selectedId();
    if (!this.session.authenticated() || !user || !this.uot.loaded()) return '';
    if (!this.uot.isGeneral() && uot === null) return '';
    return `desco:notifications:v1:${user.usuarioId}:${this.uot.isGeneral() ? 'general' : uot}`;
  });
  readonly items = computed(() => this.state().key === this.scope() ? this.state().history.items : []);
  readonly documentUnread = computed(() => this.items().filter(item => item.category === 'documentos' && !item.read).length);

  constructor() {
    effect(() => {
      const key = this.scope();
      untracked(() => {
        this.ensure(key);
        if (key) this.markRoute(this.router.url);
      });
    });
    this.router.events.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe(event => {
      if (event instanceof NavigationEnd) this.markRoute(event.urlAfterRedirects);
    });
  }

  publish(input: NotificationInput): void { this.publishMany([input]); }

  publishMany(inputs: readonly NotificationInput[], expectedScope = this.scope()): void {
    if (!expectedScope || expectedScope !== this.scope()) return;
    const history = this.ensure(expectedScope);
    const next = mergeNotifications(history, inputs, this.router.url);
    if (next.seen.length !== history.seen.length || next.seen.some((item, index) =>
      item.id !== history.seen[index]?.id || item.version !== history.seen[index]?.version)) {
      this.save(expectedScope, next);
    }
  }

  markRead(id: string): void { this.markWhere(item => item.id === id); }
  markAllRead(): void { this.markWhere(() => true); }
  markRoute(url: string): void { this.markWhere(item => matchesNotification(item, url)); }

  private markWhere(predicate: (item: AppNotification) => boolean): void {
    const key = this.scope();
    if (!key) return;
    const history = this.ensure(key);
    if (!history.items.some(item => !item.read && predicate(item))) return;
    this.save(key, { ...history, items: history.items.map(item => !item.read && predicate(item) ? { ...item, read: true } : item) });
  }

  private ensure(key: string): NotificationHistory {
    const current = this.state();
    if (current.key === key) return current.history;
    let history = empty();
    if (this.browser && key) {
      try {
        const raw = JSON.parse(localStorage.getItem(key) ?? 'null') as Partial<NotificationHistory> | null;
        if (raw && Array.isArray(raw.items) && Array.isArray(raw.seen)) {
          history = {
            items: raw.items.filter(item => item && typeof item.id === 'string' && typeof item.version === 'string' &&
              typeof item.route === 'string' && internal(item.route) && typeof item.title === 'string' &&
              typeof item.message === 'string' && typeof item.destination === 'string' && typeof item.read === 'boolean' &&
              ['documentos', 'reportes', 'alertas'].includes(item.category) &&
              ['info', 'success', 'warning', 'error'].includes(item.tone) && Number.isFinite(Date.parse(item.date))).slice(0, LIMIT),
            seen: raw.seen.filter(item => item && typeof item.id === 'string' && typeof item.version === 'string').slice(0, SEEN_LIMIT),
          };
        }
      } catch { /* Almacenamiento no disponible: la sesión sigue funcionando en memoria. */ }
    }
    this.state.set({ key, history });
    return history;
  }

  private save(key: string, history: NotificationHistory): void {
    this.state.set({ key, history });
    if (this.browser && key) {
      try { localStorage.setItem(key, JSON.stringify(history)); }
      catch { /* El historial de esta sesión sigue disponible en memoria. */ }
    }
  }
}
