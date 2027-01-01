import {
  ArrowRight,
  ArrowUpDown,
  Binoculars,
  CableCar,
  ChevronRight,
  Clock,
  Flame,
  Layers,
  MapPin,
  Maximize2,
  Minimize2,
  Minus,
  MountainSnow,
  Pause,
  Play,
  Plus,
  Route,
  Scan,
  TriangleRight,
  X,
  type LucideProps,
} from 'lucide-react';

const ICON_MAP = {
  arrow: ArrowRight,
  chevron: ChevronRight,
  clock: Clock,
  close: X,
  contours: MountainSnow,
  expand: Maximize2,
  flame: Flame,
  frame: Scan,
  layers: Layers,
  lift: CableCar,
  minus: Minus,
  pause: Pause,
  pin: MapPin,
  play: Play,
  plus: Plus,
  route: Route,
  shrink: Minimize2,
  slope: TriangleRight,
  sun: Binoculars,
  swap: ArrowUpDown,
} as const;

export type IconName = keyof typeof ICON_MAP;

export interface IconProps extends Omit<LucideProps, 'name'> {
  name: IconName;
  width?: number | string;
  height?: number | string;
}

export function Icon({
  name,
  width,
  height,
  size,
  strokeWidth = 1.8,
  ...rest
}: IconProps) {
  const Component = ICON_MAP[name];
  if (!Component) return null;
  const resolvedSize = size ?? width ?? height ?? 20;
  return (
    <Component
      size={resolvedSize}
      strokeWidth={strokeWidth}
      aria-hidden="true"
      focusable="false"
      {...rest}
    />
  );
}
