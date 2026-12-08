// Material Web elements in JSX. React 19 sets known properties (value, checked, selected, open…) as properties and the
// rest as attributes; custom events are attached with the `on()` ref helper in ui.tsx.
import type { DetailedHTMLProps, HTMLAttributes } from 'react';

type Md = DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & { [attribute: string]: unknown };

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'md-filled-button': Md; 'md-filled-tonal-button': Md; 'md-outlined-button': Md; 'md-text-button': Md;
      'md-icon-button': Md; 'md-filled-tonal-icon-button': Md; 'md-fab': Md;
      'md-chip-set': Md; 'md-assist-chip': Md; 'md-filter-chip': Md;
      'md-outlined-text-field': Md; 'md-outlined-select': Md; 'md-select-option': Md;
      'md-checkbox': Md; 'md-switch': Md; 'md-radio': Md;
      'md-linear-progress': Md; 'md-circular-progress': Md; 'md-dialog': Md;
      'md-list': Md; 'md-list-item': Md; 'md-tabs': Md; 'md-primary-tab': Md; 'md-secondary-tab': Md;
      'md-menu': Md; 'md-menu-item': Md; 'md-divider': Md; 'md-ripple': Md; 'md-focus-ring': Md; 'md-elevation': Md;
    }
  }
}
