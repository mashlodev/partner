import styles from './Icon.module.css';

const files = import.meta.glob<string>('./icons/*.svg', {
  eager: true,
  query: '?url',
  import: 'default',
});
const urls = new Map(
  Object.entries(files).map(([path, url]) => [path.replace(/^.*\/|\.svg$/g, ''), url]),
);

export const ICON_NAMES = [
  'activity',
  'alert',
  'arrow-down-left',
  'arrow-up-right',
  'banknote',
  'bell',
  'calendar',
  'check',
  'chevron-down',
  'chevron-left',
  'chevron-right',
  'chevron-up',
  'copy',
  'download',
  'eye',
  'filter',
  'grip',
  'home',
  'image',
  'key',
  'link',
  'lock',
  'message',
  'minus',
  'more',
  'pencil',
  'phone',
  'plus',
  'printer',
  'search',
  'share',
  'shuffle',
  'smartphone',
  'upload',
  'user',
  'user-plus',
  'users',
  'wallet',
  'x',
] as const;
export type IconName = (typeof ICON_NAMES)[number];

interface IconProps {
  readonly name: IconName;
  /** In pixels at the default text size. Grows with the text. */
  readonly size?: 12 | 14 | 16 | 18 | 20;
}

/** Atom. A picture from the design in the colour of the text around it. Always beside words or a label. */
export function Icon({ name, size = 18 }: IconProps) {
  const mask = `url("${urls.get(name) ?? ''}")`;
  const side = `${String(size / 16)}rem`;
  return (
    <span
      aria-hidden="true"
      data-icon={name}
      className={styles.icon}
      style={{ width: side, height: side, maskImage: mask, WebkitMaskImage: mask }}
    />
  );
}
