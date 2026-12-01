import { createElement, type CSSProperties } from 'react';
import type { IconType } from 'react-icons';
import { LuMonitor, LuTerminal } from 'react-icons/lu';
import {
  SiAlpinelinux,
  SiApple,
  SiArchlinux,
  SiCentos,
  SiDebian,
  SiFedora,
  SiLinux,
  SiRaspberrypi,
  SiRedhat,
  SiUbuntu,
} from 'react-icons/si';
import { FaWindows } from 'react-icons/fa';
import styles from './OSIcon.module.css';

interface OSIconProps {
  os?: string;
  /** Size in steps of the 4px spacing scale (5 is 20px). */
  boxSize?: number;
  color?: string;
}

/** First match wins, so specific distributions come before plain Linux. */
const OS_ICONS: { markers: string[]; icon: IconType }[] = [
  { markers: ['local'], icon: LuMonitor },
  { markers: ['ubuntu'], icon: SiUbuntu },
  { markers: ['debian'], icon: SiDebian },
  { markers: ['centos'], icon: SiCentos },
  { markers: ['fedora'], icon: SiFedora },
  { markers: ['redhat', 'rhel'], icon: SiRedhat },
  { markers: ['arch'], icon: SiArchlinux },
  { markers: ['alpine'], icon: SiAlpinelinux },
  { markers: ['raspbian', 'raspberry'], icon: SiRaspberrypi },
  { markers: ['darwin', 'mac', 'apple'], icon: SiApple },
  { markers: ['windows'], icon: FaWindows },
  { markers: ['linux'], icon: SiLinux },
];

const iconFor = (os: string | undefined): IconType => {
  const name = os?.toLowerCase();
  if (!name) return LuTerminal;
  return (
    OS_ICONS.find(({ markers }) => markers.some((marker) => name.includes(marker)))?.icon ??
    LuTerminal
  );
};

/** Operating system glyph drawn straight on the surface, never in a frame or tile. */
export default function OSIcon({ os, boxSize = 5, color }: OSIconProps) {
  const style = { '--os-icon-size': `calc(var(--space-1) * ${boxSize})`, color } as CSSProperties;
  return createElement(iconFor(os), { className: styles.icon, style, 'aria-hidden': true });
}
