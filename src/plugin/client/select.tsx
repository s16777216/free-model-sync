// 自訂下拉選單：外觀與行為對齊 LiteLLM（shadcn/Radix Select），取代打開後由作業系統繪製的原生 <select>。
// 鍵盤：在按鈕上 ↓ ↑ Enter 空白鍵打開；清單內 ↓ ↑ Home End 移動、Enter 空白鍵選擇、Esc 關閉、
// 輸入字母跳到下一個以該字開頭的選項；Esc、Tab 關閉並把焦點還給按鈕。
import { useRef, useState } from 'hono/jsx/dom';
import { Check, ChevronDown } from 'lucide';
import { Icon, useDismiss, usePosition, type AnchorRef } from './ui.js';

export interface SelectOption<T extends string> {
  value: T;
  label: string;
  /** 色點，對應 StatusBadge 的 dot-* 樣式 */
  dot?: 'success' | 'warning' | 'destructive' | 'info' | 'muted';
}

let seq = 0;

export function Select<T extends string>(p: {
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  ariaLabel: string;
  class?: string;
  /** 沒有選項符合 value 時顯示的提示；不給就顯示第一個選項 */
  placeholder?: string;
}) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [id] = useState(() => `select-${++seq}`);
  const current = p.options.find((o) => o.value === p.value) ?? (p.placeholder === undefined ? p.options[0] : undefined);

  const onTriggerKey = (e: KeyboardEvent) => {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
      e.preventDefault();
      setOpen(true);
    }
  };

  return (
    <>
      <button
        type="button"
        ref={triggerRef}
        class={`select-trigger${p.class ? ` ${p.class}` : ''}`}
        role="combobox"
        aria-label={p.ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open ? 'true' : 'false'}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
        onKeyDown={onTriggerKey}
      >
        <span class="select-value">
          {current?.dot ? <span class={`dot dot-${current.dot}`} aria-hidden="true" /> : null}
          <span class={current ? 'truncate' : 'truncate muted'}>{current?.label ?? p.placeholder}</span>
        </span>
        <Icon node={ChevronDown} class="select-chevron" />
      </button>
      {open ? (
        <SelectList
          id={id}
          label={p.ariaLabel}
          options={p.options}
          value={p.value}
          anchor={() => triggerRef.current}
          onClose={() => setOpen(false)}
          onPick={(v) => {
            setOpen(false);
            triggerRef.current?.focus();
            if (v !== p.value) p.onChange(v);
          }}
        />
      ) : null}
    </>
  );
}

function SelectList<T extends string>(p: {
  id: string;
  label: string;
  options: SelectOption<T>[];
  value: T;
  anchor: AnchorRef;
  onClose: () => void;
  onPick: (value: T) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(ref, p.anchor, p.onClose);
  usePosition(ref, p.anchor, 'start');

  const items = () => [...(ref.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])];

  const onKey = (e: KeyboardEvent) => {
    const list = items();
    const i = list.indexOf(document.activeElement as HTMLElement);
    const focus = (n: number) => list[(n + list.length) % list.length]?.focus();
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        focus(i + 1);
        return;
      case 'ArrowUp':
        e.preventDefault();
        focus(i - 1);
        return;
      case 'Home':
        e.preventDefault();
        focus(0);
        return;
      case 'End':
        e.preventDefault();
        focus(list.length - 1);
        return;
      case 'Enter':
      case ' ':
        e.preventDefault();
        if (i >= 0) p.onPick(p.options[i].value);
        return;
      case 'Escape':
      case 'Tab':
        // 自己處理並停止冒泡：外層的對話框也在監聽 Esc，不能被一起關掉
        e.preventDefault();
        e.stopPropagation();
        p.onClose();
        p.anchor()?.focus();
        return;
    }
    // 輸入字母：從目前位置往後找第一個以該字開頭的選項
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const ch = e.key.toLowerCase();
      for (let step = 1; step <= list.length; step++) {
        const n = (i + step) % list.length;
        if (p.options[n].label.toLowerCase().startsWith(ch)) {
          focus(n);
          break;
        }
      }
    }
  };

  return (
    <div
      id={p.id}
      class="listbox"
      role="listbox"
      aria-label={p.label}
      ref={(el: HTMLDivElement | null) => {
        ref.current = el;
        if (!el) return;
        // 至少和按鈕一樣寬；開啟後焦點移到目前選取的項目
        const anchor = p.anchor();
        if (anchor) el.style.minWidth = `${anchor.offsetWidth}px`;
        if (!el.contains(document.activeElement)) {
          queueMicrotask(() => {
            const selected = el.querySelector<HTMLElement>('[aria-selected="true"]') ?? el.querySelector<HTMLElement>('[role="option"]');
            selected?.focus();
            selected?.scrollIntoView({ block: 'nearest' });
          });
        }
      }}
      onKeyDown={onKey}
    >
      {p.options.map((o) => (
        <div
          role="option"
          tabIndex={-1}
          class="option"
          aria-selected={o.value === p.value ? 'true' : 'false'}
          onClick={() => p.onPick(o.value)}
          onMouseMove={(e: MouseEvent) => {
            // 滑鼠移過就讓該項取得焦點，鍵盤和滑鼠的高亮一致
            const el = e.currentTarget as HTMLElement;
            if (document.activeElement !== el) el.focus();
          }}
        >
          {o.dot ? <span class={`dot dot-${o.dot}`} aria-hidden="true" /> : null}
          <span class="option-label">{o.label}</span>
          <span class="option-check">{o.value === p.value ? <Icon node={Check} /> : null}</span>
        </div>
      ))}
    </div>
  );
}
