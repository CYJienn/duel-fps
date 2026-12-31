/** A round bomb with a burning fuse, about 20 wide, with its middle near 0. */
export const BOMB_SHAPE = 'M-2.200-4.300A7 7 0 1 0 4.600 2.300L6.100.8 1.300-4-.2-2.500A7 7 0 0 0-2.200-4.300ZM3.300-4.300C4-6.700 5.600-7.400 7.200-6.500L8-7.900C5.300-9.500 2.600-8 1.900-5.200ZM9.900-11.600 9.300-9.300 7.100-9.900 8.300-8 6.700-6.400 8.900-6.500 9.300-4.300 10.300-6.300 12.400-5.700 11.200-7.600 12.700-9.200 10.500-9.200Z';

/** Our own drawings. All weapons point to the right, at the victim. */
const DRAWINGS = {
  rifle: [64, 22, '<path d="M1 8.2 12.6 6.8V11.6L9.6 12.2 2 15.4Z"/><path d="M13 5.8H33V11.6H13Z"/><path d="M21 1.6H28V5H26.4V5.8H22.6V5H21Z"/><path d="M15.8 11.6H20.2L18.6 18.4H14.4Z"/><path d="M24.2 11.6H30C30.3 14.8 31.6 17.4 33.4 19.8L28.6 21.6C26.2 18.8 24.6 15.4 24.2 11.6Z"/><path d="M33.6 6.9H46.6V10.8H33.6Z"/><path d="M33.6 5H48.4V6.2H33.6Z"/><path d="M46.6 7.8H63V9.5H46.6Z"/><path d="M54.2 7.8 54.8 4.4H56.6L57.2 7.8Z"/>'],
  pistol: [36, 22, '<path d="M4 3.2H33.4V9H4Z"/><path d="M5 1.7H7.4V3.2H5ZM30.4 1.7H32.2V3.2H30.4Z"/><path d="M4.6 9.6H27V11.6H14L11.8 21H2.6Z"/><path fill-rule="evenodd" d="M13.8 11.6H22.4V14A3.2 3.2 0 0 1 19.2 17.2H12.4ZM15 13.2 14.4 15.6H19.2A1.6 1.6 0 0 0 20.8 14V13.2Z"/>'],
  knife: [54, 14, '<rect x="1" y="4.4" width="17.4" height="6.4" rx="2.2"/><rect x="18.8" y="1.8" width="2.4" height="11" rx="1.1"/><path fill-rule="evenodd" d="M21.8 4.2H41L53 7.8C48.6 10.4 44.4 11 40 11H21.8ZM24.6 5.7V6.7H39.4V5.7Z"/>'],
  sniper: [70, 20, '<path d="M1 9.4 13.4 7.8V12.6L10 13 2.4 16.8Z"/><path d="M13.8 7.2H36V12H13.8Z"/><path d="M15.6 12H20L18.4 18.6H14.2Z"/><path d="M27 12H31.6V15.8H27Z"/><path d="M36.4 8.2H48V11.4H36.4Z"/><path d="M48 8.900H67.4V10.4H48Z"/><path d="M66 8.1H69.4V11.2H66Z"/><path d="M18 1.6H22.6L24.4 2.6H32.4L34.6 1.2H38.4V6H34.6L32.4 4.900H24.4L22.6 5.900H18Z"/><path d="M25.4 4.900H27V7.2H25.4ZM30.4 4.900H32V7.2H30.4Z"/>'],
  heavy: [70, 24, '<path d="M1 7.8 12.8 6.4V12.6L10 13 2 16.2Z"/><path d="M13.2 5.2H39V12.2H13.2Z"/><path d="M15.6 12.2H20.2L18.4 19H14.2Z"/><path d="M23.6 12.8H36.4V22H23.6Z"/><path d="M39.4 6.2H51V10.6H39.4Z"/><path d="M51 7.4H68V9H51Z"/><path d="M65.400 6.600H69.4V9.800H65.400Z"/><path d="M24 2H34V3.4H24Z"/><path d="M24 2H25.6V5.2H24ZM32.4 2H34V5.2H32.4Z"/><path d="M50 10.6 45.6 19.4M52 10.6 56.4 19.4" stroke="currentColor" stroke-width="1.6"/>'],
  grenade: [18, 22, '<path d="M6.200 1H12.400L16.2 8.200 14.6 9 12 4.400H10.600V6.6H6.200Z"/><path d="M8.400 7.400a7 7 0 1 0 .01 0Z"/><path d="M1.400 14.4H15.400" stroke="#0009" stroke-width="1.2"/>'],
  flash: [16, 24, '<path d="M6 1H11.200L14.8 9 13.2 9.700 10.4 4.200H9.600V6H6Z"/><path d="M3.600 6.6H11.600V9H3.600ZM3.600 20.6H11.600V23H3.600ZM4.400 9.600H10.800V20H4.400Z"/><path d="M6 12.4H7M8.200 12.4H9.200M6 16.800H7M8.200 16.800H9.200" stroke="#0009" stroke-width="1.6"/>'],
  bomb: [30, 20, '<path d="M2 7H28V19H2Z"/><path d="M8.5 7V19M15 7V19M21.5 7V19" stroke="#000a" stroke-width="1.2"/><path d="M9 2H21V6H9Z"/><circle cx="18.4" cy="4" r="1.1" fill="#ff5a47"/>'],
  fuse: [24, 24, `<path transform="translate(10.5 13.5)" d="${BOMB_SHAPE}"/>`],
  vest: [22, 22, '<path d="M5 1H8.4C8.8 3.4 13.2 3.4 13.6 1H17V7.4C17 8.8 18 9.6 19.4 9.900V21H2.6V9.900C4 9.6 5 8.8 5 7.4Z"/><path d="M6 13H16M6 17H16" stroke="#0009" stroke-width="1.4"/>'],
  helmet: [24, 20, '<path d="M2 14.5C1.6 6 6 1.4 12.2 1.4S22.6 6 22.2 13.4L20.4 14.600H16.4L15 17.4H11.6L10.8 14.600Z"/><path d="M4.4 15.600 6.600 18.8H10" fill="none" stroke="currentColor" stroke-width="1.6"/>'],
  cart: [20, 20, '<path d="M1 3H4.2L6.600 13H16.4L18.8 5.4H5.2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="8" cy="16.800" r="1.8"/><circle cx="15" cy="16.800" r="1.8"/>'],
  above: [22, 20, '<path d="M1 8.500C4 3.600 7.400 1.400 11 1.400S18 3.600 21 8.500C18 13.400 14.600 15.600 11 15.600S4 13.400 1 8.500Z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="11" cy="8.500" r="3.2"/>'],
  before: [20, 20, '<path d="M13 3 6 10 13 17" fill="none" stroke="currentColor" stroke-width="3"/>'],
  hand: [20, 20, '<path d="M5 11V5.4a1.4 1.4 0 0 1 2.800 0V9.6 3.6a1.4 1.4 0 0 1 2.800 0V9.4 4.2a1.4 1.4 0 0 1 2.800 0V10 6.2a1.3 1.3 0 0 1 2.600 0V13c0 3.6-2.2 5.800-5.600 5.800-3 0-4.400-1.400-5.800-4L2.800 11.8c-.6-1.4 1-2.400 2.2-.8Z"/>'],
  next: [20, 20, '<path d="M7 3 14 10 7 17" fill="none" stroke="currentColor" stroke-width="3"/>'],
  toss: [26, 20, '<path d="M1 4.6 6 4V7.600L2 9.4ZM6.4 3.600H15V7.600H6.4ZM15 4.800H24V6.4H15ZM10.4 7.600H12.800L13.6 10.800H11Z"/><path d="M12 12.4V17M8.800 14.4 12 17.6 15.2 14.4" fill="none" stroke="currentColor" stroke-width="2"/>'],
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
/** By weapon. */
export const WEAPON_ICONS = ['rifle', 'pistol', 'knife', 'sniper', 'heavy', 'grenade', 'flash'] as const;

export function icon(name: Icon): SVGElement {
  const [w, h, inside] = DRAWINGS[name];
  const box = document.createElement('template');
  box.innerHTML = `<svg class="icon ${name}" viewBox="0 0 ${w} ${h}" fill="currentColor" aria-hidden="true">${inside}</svg>`;
  return box.content.firstElementChild as SVGElement;
}
