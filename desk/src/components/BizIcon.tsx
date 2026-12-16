import { Building2, Car, Dog, Droplets, Fish, KeyRound, Smile, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';

export const BIZ_ICONS: Record<string, LucideIcon> = { tooth: Smile, utensils: Fish, wrench: Droplets, key: KeyRound, car: Car, dog: Dog, building: Building2 };
const GRADIENTS: Record<string, string> = {
  dental: 'from-teal-400 to-sky-500',
  sushi: 'from-rose-400 to-orange-400',
  plumber: 'from-sky-400 to-indigo-500',
  locksmith: 'from-amber-400 to-orange-500',
  autorepair: 'from-slate-500 to-zinc-700',
};

export function BizIcon({ id, icon, size = 36, className, image }: { id?: string; icon?: string | null; size?: number; className?: string; image?: string | null }) {
  const Icon = (icon && BIZ_ICONS[icon]) || Building2;
  if (image) return <img src={image} alt="" width={size} height={size} className={cn('inline-block shrink-0 rounded-xl object-cover shadow-sm ring-1 ring-black/5', className)} style={{ width: size, height: size }} />;
  return (
    <span
      className={cn('inline-grid shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white shadow-sm ring-1 ring-black/5', GRADIENTS[id || ''] || 'from-teal-400 to-violet-500', className)}
      style={{ width: size, height: size }}
    >
      <Icon style={{ width: size * 0.52, height: size * 0.52 }} strokeWidth={2.1} />
    </span>
  );
}
