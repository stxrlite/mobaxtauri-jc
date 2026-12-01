'use client';

import type { IconButtonProps } from '@chakra-ui/react';
import { ClientOnly, IconButton, Skeleton } from '@chakra-ui/react';
import * as React from 'react';
import { LuMoon, LuSun } from 'react-icons/lu';
import { useAppearanceStore } from '../../store/useAppearanceStore';

export interface ColorModeProviderProps {
  children: React.ReactNode;
  defaultTheme?: string;
}

/** Light/dark now lives in the appearance store; this keeps old callers working. */
export function ColorModeProvider({ children }: ColorModeProviderProps) {
  return <>{children}</>;
}

export function useColorMode() {
  const colorMode = useAppearanceStore((state) => state.resolvedMode);
  const update = useAppearanceStore((state) => state.update);
  const setColorMode = React.useCallback(
    (mode: string) => update({ mode: mode === 'light' ? 'light' : 'dark' }),
    [update],
  );
  const toggleColorMode = () => setColorMode(colorMode === 'light' ? 'dark' : 'light');
  return { colorMode, setColorMode, toggleColorMode };
}

export function useColorModeValue<T>(light: T, dark: T) {
  const { colorMode } = useColorMode();
  return colorMode === 'light' ? light : dark;
}

export function ColorModeIcon() {
  const { colorMode } = useColorMode();
  return colorMode === 'light' ? <LuSun /> : <LuMoon />;
}

type ColorModeButtonProps = Omit<IconButtonProps, 'aria-label'>;

export const ColorModeButton = React.forwardRef<HTMLButtonElement, ColorModeButtonProps>(
  function ColorModeButton(props, ref) {
    const { toggleColorMode } = useColorMode();
    return (
      <ClientOnly fallback={<Skeleton boxSize="8" />}>
        <IconButton
          variant="ghost"
          aria-label="Toggle color mode"
          size="sm"
          ref={ref}
          {...props}
          onClick={(e) => {
            toggleColorMode();
            props.onClick?.(e);
          }}
        >
          <ColorModeIcon />
        </IconButton>
      </ClientOnly>
    );
  },
);
