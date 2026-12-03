// A small component library for code-mode tests: a function, a forwardRef-style and a polymorphic component.
// Self-contained (no React types), so the reader is tested on the shapes, not on React's typings.
type Node = string | number | { type: unknown } | null | undefined;
type ElementType = string | ((props: never) => unknown);
declare function forwardRef<R, P>(render: (props: P, ref: R) => unknown): { (props: P & { ref?: R }): unknown; displayName?: string };

export interface ButtonProps {
  /** The kind of button. */
  kind?: 'primary' | 'secondary' | 'danger--primary' | 'ghost';
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  hasIconOnly?: boolean;
  isExpressive?: boolean;
  disabled?: boolean;
  /**
   * Icon component.
   * @default undefined
   */
  renderIcon?: ElementType;
  children?: Node;
}
export const Button = forwardRef<{ focus(): void }, ButtonProps>(() => null);
export function ButtonSkeleton(_: { size?: 'sm' | 'md' }): unknown {
  return null;
}

export interface ToggleProps {
  labelText: string;
  labelA?: string;
  hideLabel?: boolean;
  toggled?: boolean;
  readOnly?: boolean;
  disabled?: boolean;
}
export function Toggle(_: ToggleProps): unknown {
  return null;
}

type Polymorphic<T, P> = P & { as?: T };
export const InlineNotification = <T = 'div'>(_: Polymorphic<T, { kind?: 'info' | 'error'; title?: string; children?: Node }>): unknown => null;

export const ButtonKinds = ['primary'] as const;

// Names that differ from Figma's but mean the same, or the opposite.
export function Notice(_: { lowContrast?: boolean; hideCloseButton?: boolean; title?: string }): unknown {
  return null;
}
export function Field(_: { defaultValue?: string; value?: string; labelText: string; enableCounter?: boolean; placeholder?: string }): unknown {
  return null;
}
export function Search(_: { labelText: string; size?: 'sm' | 'md' | 'lg' }): unknown {
  return null;
}
export function ExpandableSearch(_: { labelText: string; size?: 'sm' | 'md' | 'lg' }): unknown {
  return null;
}
export function Choice(_: { checked?: boolean; defaultChecked?: boolean; indeterminate?: boolean; labelText: string }): unknown {
  return null;
}
export function Group(_: { orientation?: 'horizontal' | 'vertical'; legendText: string }): unknown {
  return null;
}
export function Tip(_: { defaultOpen?: boolean; label: string }): unknown {
  return null;
}
export function Password(_: { type?: 'text' | 'password'; labelText: string }): unknown {
  return null;
}
export function Progress(_: { value?: number; label: string }): unknown {
  return null;
}
type ReactNode = Node | boolean;
export function Hint(_: { children: ReactNode; label?: string; description?: string; align?: 'top' | 'bottom' }): unknown {
  return null;
}
export function Picker(_: { labelText?: string; invalid?: boolean; invalidText?: string; disabled?: boolean; id?: string }): unknown {
  return null;
}
export function Popup(_: { align?: 'top' | 'top-start' | 'bottom' | 'bottom-start'; label: string }): unknown {
  return null;
}
export function Group2(_: { size?: 'sm' | 'lg'; children?: ReactNode }): unknown {
  return null;
}
export function Group2Item(_: { title?: string }): unknown {
  return null;
}
export function Group2Skeleton(_: { rows?: number }): unknown {
  return null;
}
