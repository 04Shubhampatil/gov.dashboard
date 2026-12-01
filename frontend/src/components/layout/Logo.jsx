import logoSrc from '../../assets/logo.png';
import logoDarkSrc from '../../assets/logo-dark.png';
import cn from '../ui/cn';

const SIZES = { sm: 'h-9', md: 'h-12', lg: 'h-[68px]', xl: 'h-24' };

/**
 * आपले सरकार logo.
 * - size: sm | md | lg | xl
 * - compact: small version for the collapsed sidebar rail
 * - inverted: logo on a white chip, for busy backgrounds
 * - dark: the dark-background artwork (bright lettering), for the navy sidebar
 */
export default function Logo({ compact = false, className, inverted = false, dark = false, size = 'md' }) {
  const img = (
    <img
      src={dark ? logoDarkSrc : logoSrc}
      alt="आपले सरकार"
      width={dark ? 74 : 167}
      height={dark ? 38 : 100}
      className={cn('block w-auto object-contain', compact ? (dark ? 'h-7' : 'h-9') : SIZES[size])}
      draggable="false"
    />
  );

  if (inverted) {
    return <span className={cn('inline-flex w-fit self-start rounded-2xl bg-white px-3 py-2 shadow-sm', className)}>{img}</span>;
  }
  return <span className={cn('flex items-center', compact && 'justify-center', className)}>{img}</span>;
}
