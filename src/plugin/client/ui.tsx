// 共用元件：圖示、按鈕、徽章與彈出層的行為（定位、Esc 關閉、焦點管理）。
import { createElement, useEffect, useLayoutEffect, useRef, useState } from 'hono/jsx/dom';
import type { Child } from 'hono/jsx';
import { Check, Copy, type IconNode } from 'lucide';
import { t } from './i18n.js';

export function Icon({ node, size = 'md', spin = false, class: cls = '' }: {
  node: IconNode;
  size?: 'sm' | 'md' | 'lg';
  spin?: boolean;
  class?: string;
}) {
  const sizeClass = size === 'md' ? '' : ` icon-${size}`;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      class={`icon${sizeClass}${spin ? ' spin' : ''}${cls ? ` ${cls}` : ''}`}
      aria-hidden="true"
      focusable="false"
    >
      {node.map(([tag, attrs]) => createElement(tag, attrs as Record<string, string>))}
    </svg>
  );
}

type Variant = 'default' | 'outline' | 'ghost' | 'link';

export function Button(props: {
  variant?: Variant;
  size?: 'md' | 'sm' | 'xs';
  icon?: IconNode;
  iconOnly?: boolean;
  label: string;
  onClick?: (e: MouseEvent) => void;
  disabled?: boolean;
  ref?: { current: HTMLButtonElement | null };
  title?: string;
  expanded?: boolean;
  hasPopup?: 'menu' | 'dialog';
  describedBy?: string;
  autofocus?: boolean;
  children?: Child;
}) {
  const { variant = 'outline', size = 'md', icon, iconOnly, label } = props;
  const cls = ['btn', `btn-${variant}`, size !== 'md' ? `btn-${size}` : '', iconOnly ? 'btn-icon' : '']
    .filter(Boolean)
    .join(' ');
  return (
    <button
      type="button"
      class={cls}
      onClick={props.onClick}
      disabled={props.disabled}
      ref={props.ref}
      title={props.title ?? (iconOnly ? label : undefined)}
      aria-label={iconOnly ? label : undefined}
      aria-expanded={props.expanded === undefined ? undefined : String(props.expanded)}
      aria-haspopup={props.hasPopup}
      aria-describedby={props.describedBy}
      data-autofocus={props.autofocus ? 'true' : undefined}
    >
      {icon ? <Icon node={icon} size={size === 'xs' ? 'sm' : 'md'} /> : null}
      {iconOnly ? null : label}
      {props.children}
    </button>
  );
}

const DOT: Record<string, string> = {
  active: 'success',
  success: 'success',
  enabled: 'success',
  unhealthy: 'warning',
  partial: 'warning',
  failed: 'destructive',
  running: 'info',
};

/** 狀態徽章：色點只是輔助，文字本身就能辨識 */
export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const tone = DOT[status];
  return (
    <span class="badge">
      <span class={`dot${tone ? ` dot-${tone}` : ''}`} aria-hidden="true" />
      {label ?? status}
    </span>
  );
}

/** 開關（shadcn Switch）：按鈕本身就是 role="switch"，aria-checked 表示狀態 */
export function Switch(p: { checked: boolean; label: string; disabled?: boolean; onChange: (next: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      class="switch"
      aria-checked={p.checked ? 'true' : 'false'}
      aria-label={p.label}
      disabled={p.disabled}
      onClick={(e: MouseEvent) => {
        e.stopPropagation();
        p.onChange(!p.checked);
      }}
    >
      <span class="switch-thumb" aria-hidden="true" />
    </button>
  );
}

export function Tag({ children }: { children: Child }) {
  return <span class="badge badge-muted">{children}</span>;
}

export function CopyButton({ text, size = 'xs' }: { text: string; size?: 'xs' | 'sm' }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      variant="ghost"
      size={size}
      iconOnly
      icon={done ? Check : Copy}
      label={done ? t.copied : t.copy}
      onClick={(e) => {
        e.stopPropagation();
        void copyText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        });
      }}
    />
  );
}

export async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // iframe 可能沒有 clipboard 權限；退回 execCommand
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.className = 'sr-only';
    document.body.appendChild(area);
    area.select();
    document.execCommand('copy');
    area.remove();
  }
}

// ── 焦點與彈出層 ──

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

/**
 * 模態元件用：開啟時把焦點移進去（有 data-autofocus 的優先），Tab 在內部循環，
 * Esc 呼叫 onClose，關閉後焦點回到開啟前的元素。
 */
export function useModal(ref: { current: HTMLElement | null }, onClose: () => void) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const root = ref.current;
    if (!root) return;
    const first = root.querySelector<HTMLElement>('[data-autofocus="true"]') ?? root.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? root).focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const items = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (!items.length) return;
      const firstItem = items[0];
      const lastItem = items[items.length - 1];
      if (e.shiftKey && document.activeElement === firstItem) {
        e.preventDefault();
        lastItem.focus();
      } else if (!e.shiftKey && document.activeElement === lastItem) {
        e.preventDefault();
        firstItem.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (previous && document.contains(previous)) previous.focus();
    };
  }, []);
}

/** 非模態彈出層（選單、popover）：點外面或 Esc 關閉，關閉後焦點回到觸發元素 */
/** 觸發元素；用函式在 effect 裡才取，切換分頁後第一次渲染時元素可能還不存在 */
export type AnchorRef = () => HTMLElement | null;

export function useDismiss(ref: { current: HTMLElement | null }, getAnchor: AnchorRef, onClose: () => void) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const anchor = getAnchor();
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (ref.current?.contains(target) || anchor?.contains(target)) return;
      closeRef.current();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeRef.current();
        anchor?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, []);
}

/** 把彈出層放在 anchor 下方，靠右對齊；碰到視窗邊界時翻到上方或往內推 */
export function usePosition(ref: { current: HTMLElement | null }, getAnchor: AnchorRef, align: 'start' | 'end' = 'end') {
  useLayoutEffect(() => {
    const el = ref.current;
    const anchor = getAnchor();
    if (!el || !anchor) return;
    const place = () => {
      const a = anchor.getBoundingClientRect();
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const vw = document.documentElement.clientWidth;
      const vh = document.documentElement.clientHeight;
      let left = align === 'end' ? a.right - w : a.left;
      left = Math.max(8, Math.min(left, vw - w - 8));
      let top = a.bottom + 6;
      if (top + h > vh - 8 && a.top - h - 6 > 8) top = a.top - h - 6;
      el.style.left = `${left}px`;
      el.style.top = `${Math.max(8, top)}px`;
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, []);
}

/** 選單內的方向鍵移動 */
export function menuKeyNav(e: KeyboardEvent) {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
  const root = e.currentTarget as HTMLElement;
  const items = [...root.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([disabled])')];
  if (!items.length) return;
  e.preventDefault();
  const i = items.indexOf(document.activeElement as HTMLElement);
  let next = 0;
  if (e.key === 'ArrowDown') next = (i + 1) % items.length;
  else if (e.key === 'ArrowUp') next = (i - 1 + items.length) % items.length;
  else if (e.key === 'End') next = items.length - 1;
  items[next].focus();
}
