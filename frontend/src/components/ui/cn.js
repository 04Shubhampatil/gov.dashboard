/** Joins truthy class names. */
export default function cn(...parts) {
  return parts.flat().filter(Boolean).join(' ');
}
