import {
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { IconType } from 'react-icons';
import { cx } from './cx';
import { useFloatingPosition, type Placement } from './floating';
import { useFocusTrap } from './focus';
import { popVariants } from './motion';
import { Portal } from './Portal';
import styles from './Menu.module.css';

const ITEM_SELECTOR = '[role="menuitem"]:not([aria-disabled="true"])';

/** Arrow, Home, and End navigation between menu items. */
const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
  const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(ITEM_SELECTOR));
  if (items.length === 0) return;
  const index = items.indexOf(document.activeElement as HTMLElement);
  let next: number | null = null;
  if (event.key === 'ArrowDown') next = (index + 1) % items.length;
  if (event.key === 'ArrowUp') next = (index - 1 + items.length) % items.length;
  if (event.key === 'Home') next = 0;
  if (event.key === 'End') next = items.length - 1;
  if (next === null) return;
  event.preventDefault();
  items[next].focus();
};

const VIEWPORT_MARGIN = 8;

export interface ContextMenuProps {
  x: number;
  y: number;
  onClose: () => void;
  children: ReactNode;
  'aria-label'?: string;
}

/**
 * Menu at a pointer position. Measures itself and shifts back inside the
 * viewport when opened near a window edge, and closes on an outside press,
 * Escape, window blur, or resize. Render it conditionally.
 */
export function ContextMenu({
  x,
  y,
  onClose,
  children,
  'aria-label': ariaLabel,
}: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ x, y });
  useFocusTrap(menuRef, true, onClose);

  useLayoutEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) onClose();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('blur', onClose);
    window.addEventListener('resize', onClose);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('blur', onClose);
      window.removeEventListener('resize', onClose);
    };
  }, [onClose]);

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    const { offsetWidth: width, offsetHeight: height } = menu;
    setPosition({
      x: Math.round(
        x + width > window.innerWidth - VIEWPORT_MARGIN
          ? Math.max(VIEWPORT_MARGIN, window.innerWidth - width - VIEWPORT_MARGIN)
          : x,
      ),
      y: Math.round(
        y + height > window.innerHeight - VIEWPORT_MARGIN
          ? Math.max(VIEWPORT_MARGIN, window.innerHeight - height - VIEWPORT_MARGIN)
          : y,
      ),
    });
  }, [x, y]);

  return (
    <Portal>
      <motion.div
        ref={menuRef}
        role="menu"
        aria-label={ariaLabel}
        tabIndex={-1}
        className={styles.menu}
        style={{ top: position.y, left: position.x }}
        variants={popVariants}
        initial="hidden"
        animate="visible"
        onKeyDown={onMenuKeyDown}
        onClick={(event) => event.stopPropagation()}
        onContextMenu={(event) => event.preventDefault()}
      >
        {children}
      </motion.div>
    </Portal>
  );
}

export interface PopoverProps {
  open: boolean;
  onClose: () => void;
  anchorRef: RefObject<HTMLElement | null>;
  placement?: Placement;
  children: ReactNode;
  className?: string;
  /** `menu` adds menu semantics and arrow-key navigation. */
  role?: 'menu' | 'dialog';
  'aria-label'?: string;
}

/** Floating panel anchored to an element; closes on outside click or Escape. */
export function Popover({
  open,
  onClose,
  anchorRef,
  placement = 'bottom-start',
  children,
  className,
  role = 'menu',
  'aria-label': ariaLabel,
}: PopoverProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const position = useFloatingPosition(open, anchorRef, panelRef, placement, 6);
  useFocusTrap(panelRef, open, onClose);

  useLayoutEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (panelRef.current?.contains(target) || anchorRef.current?.contains(target)) return;
      onClose();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [open, onClose, anchorRef]);

  return (
    <Portal>
      <AnimatePresence>
        {open && (
          <motion.div
            ref={panelRef}
            role={role}
            aria-label={ariaLabel}
            tabIndex={-1}
            className={cx(styles.menu, className)}
            style={{ top: position?.top ?? -9999, left: position?.left ?? -9999 }}
            variants={popVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onKeyDown={role === 'menu' ? onMenuKeyDown : undefined}
          >
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </Portal>
  );
}

export type MenuItemTone = 'default' | 'danger' | 'warning' | 'success' | 'muted';

export interface MenuItemProps {
  label: ReactNode;
  onSelect: () => void;
  icon?: IconType;
  tone?: MenuItemTone;
  /** Keyboard shortcut hint shown at the trailing edge. */
  shortcut?: string;
  disabled?: boolean;
  /** Marks the item as the current choice. */
  checked?: boolean;
}

export function MenuItem({
  label,
  onSelect,
  icon: Icon,
  tone = 'default',
  shortcut,
  disabled,
  checked,
}: MenuItemProps) {
  const select = () => {
    if (!disabled) onSelect();
  };
  return (
    <div
      role={checked === undefined ? 'menuitem' : 'menuitemradio'}
      aria-checked={checked}
      aria-disabled={disabled || undefined}
      tabIndex={-1}
      className={cx(styles.item, styles[tone], disabled && styles.disabled)}
      onClick={(event) => {
        event.stopPropagation();
        select();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          select();
        }
      }}
      onMouseMove={(event) => {
        if (document.activeElement !== event.currentTarget) event.currentTarget.focus();
      }}
    >
      {Icon && <Icon className={styles.icon} aria-hidden />}
      <span className={styles.label}>{label}</span>
      {shortcut && <kbd className={styles.shortcut}>{shortcut}</kbd>}
      {checked && <span className={styles.dot} aria-hidden />}
    </div>
  );
}

export function MenuSeparator() {
  return <div role="separator" className={styles.separator} />;
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <div className={styles.groupLabel}>{children}</div>;
}
