/** Our own drawings. All weapons point to the right, at the victim. */
const DRAWINGS = {
  rifle: [64, 22, '<path d="M1 8.2 12.6 6.8V11.6L9.6 12.2 2 15.4Z"/><path d="M13 5.8H33V11.6H13Z"/><path d="M21 1.6H28V5H26.4V5.8H22.6V5H21Z"/><path d="M15.8 11.6H20.2L18.6 18.4H14.4Z"/><path d="M24.2 11.6H30C30.3 14.8 31.6 17.4 33.4 19.8L28.6 21.6C26.2 18.8 24.6 15.4 24.2 11.6Z"/><path d="M33.6 6.9H46.6V10.8H33.6Z"/><path d="M33.6 5H48.4V6.2H33.6Z"/><path d="M46.6 7.8H63V9.5H46.6Z"/><path d="M54.2 7.8 54.8 4.4H56.6L57.2 7.8Z"/>'],
  pistol: [36, 22, '<path d="M4 3.2H33.4V9H4Z"/><path d="M5 1.7H7.4V3.2H5ZM30.4 1.7H32.2V3.2H30.4Z"/><path d="M4.6 9.6H27V11.6H14L11.8 21H2.6Z"/><path fill-rule="evenodd" d="M13.8 11.6H22.4V14A3.2 3.2 0 0 1 19.2 17.2H12.4ZM15 13.2 14.4 15.6H19.2A1.6 1.6 0 0 0 20.8 14V13.2Z"/>'],
  knife: [54, 14, '<rect x="1" y="4.4" width="17.4" height="6.4" rx="2.2"/><rect x="18.8" y="1.8" width="2.4" height="11" rx="1.1"/><path fill-rule="evenodd" d="M21.8 4.2H41L53 7.8C48.6 10.4 44.4 11 40 11H21.8ZM24.6 5.7V6.7H39.4V5.7Z"/>'],
  bomb: [30, 20, '<path d="M2 7H28V19H2Z"/><path d="M8.5 7V19M15 7V19M21.5 7V19" stroke="#000a" stroke-width="1.2"/><path d="M9 2H21V6H9Z"/><circle cx="18.4" cy="4" r="1.1" fill="#ff5a47"/>'],
  person: [14, 18, '<circle cx="7" cy="4.2" r="3.4"/><path d="M1 18V13.5A4.7 4.7 0 0 1 5.7 8.8H8.3A4.7 4.7 0 0 1 13 13.5V18Z"/>'],
  drop: [20, 20, '<path d="M4 3H16V9H4Z"/><path d="M10 11V17M6.5 14 10 17.5 13.5 14" fill="none" stroke="currentColor" stroke-width="2"/>'],
  jump: [20, 20, '<path d="M4 13 10 6.5 16 13M4 8.5 10 2 16 8.5" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M4 17H16" stroke="currentColor" stroke-width="2"/>'],
  crouch: [20, 20, '<path d="M4 7 10 13.5 16 7" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M4 17H16" stroke="currentColor" stroke-width="2"/>'],
  reload: [20, 20, '<path d="M16 10A6 6 0 1 1 13.5 5.1" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M12 1.5 17.5 4.5 12.8 8.600Z"/>'],
  scope: [20, 20, '<circle cx="10" cy="10" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10 1V7M10 13V19M1 10H7M13 10H19" stroke="currentColor" stroke-width="1.6"/>'],
  menu: [20, 20, '<path d="M3 5H17M3 10H17M3 15H17" stroke="currentColor" stroke-width="2.2"/>'],
  bullseye: [20, 20, '<circle cx="10" cy="10" r="8.4" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="10" cy="10" r="4.6" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="10" cy="10" r="1.7"/>'],
} as const;
export type Icon = keyof typeof DRAWINGS;
/** By slot. */
export const WEAPON_ICONS = ['rifle', 'pistol', 'knife'] as const;

export function icon(name: Icon): SVGElement {
  const [w, h, inside] = DRAWINGS[name];
  const box = document.createElement('template');
  box.innerHTML = `<svg class="icon ${name}" viewBox="0 0 ${w} ${h}" fill="currentColor" aria-hidden="true">${inside}</svg>`;
  return box.content.firstElementChild as SVGElement;
}
