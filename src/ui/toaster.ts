import type { ReactNode } from 'react';

export type ToastType = 'info' | 'success' | 'warning' | 'error' | 'loading';

export interface ToastOptions {
  title: ReactNode;
  description?: ReactNode;
  type?: ToastType;
  /** Milliseconds before auto-dismiss; `Infinity` keeps it until closed. */
  duration?: number;
}

export interface ToastRecord extends Required<Omit<ToastOptions, 'description'>> {
  id: string;
  description?: ReactNode;
}

const MAX_VISIBLE = 3;
const DEFAULT_DURATION: Record<ToastType, number> = {
  info: 4000,
  success: 3500,
  warning: 6000,
  error: 8000,
  loading: Infinity,
};

let toasts: ToastRecord[] = [];

export const getToasts = () => toasts;
let serial = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

export const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Imperative toast API, usable from stores and hooks as well as components. */
export const toaster = {
  create({ title, description, type = 'info', duration }: ToastOptions): string {
    const id = `toast-${++serial}`;
    toasts = [
      ...toasts,
      { id, title, description, type, duration: duration ?? DEFAULT_DURATION[type] },
    ];
    if (toasts.length > MAX_VISIBLE) toasts = toasts.slice(toasts.length - MAX_VISIBLE);
    emit();
    return id;
  },
  update(id: string, options: Partial<ToastOptions>) {
    toasts = toasts.map((toast) =>
      toast.id === id
        ? {
            ...toast,
            ...options,
            duration:
              options.duration ?? (options.type ? DEFAULT_DURATION[options.type] : toast.duration),
          }
        : toast,
    );
    emit();
  },
  dismiss(id?: string) {
    toasts = id ? toasts.filter((toast) => toast.id !== id) : [];
    emit();
  },
  success: (title: ReactNode, description?: ReactNode) =>
    toaster.create({ title, description, type: 'success' }),
  error: (title: ReactNode, description?: ReactNode) =>
    toaster.create({ title, description, type: 'error' }),
};
