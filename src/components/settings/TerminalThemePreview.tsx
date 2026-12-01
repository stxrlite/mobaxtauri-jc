import type { TerminalTheme } from '../../types/terminalTheme';
import styles from './TerminalThemePreview.module.css';

type AnsiColor = keyof Pick<
  TerminalTheme,
  | 'black'
  | 'red'
  | 'green'
  | 'yellow'
  | 'blue'
  | 'magenta'
  | 'cyan'
  | 'white'
  | 'brightBlack'
  | 'brightRed'
  | 'brightGreen'
  | 'brightYellow'
  | 'brightBlue'
  | 'brightMagenta'
  | 'brightCyan'
  | 'brightWhite'
>;

const NORMAL: AnsiColor[] = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'];
const BRIGHT: AnsiColor[] = [
  'brightBlack',
  'brightRed',
  'brightGreen',
  'brightYellow',
  'brightBlue',
  'brightMagenta',
  'brightCyan',
  'brightWhite',
];

/** Miniature terminal: background, prompt in the foreground, and both ANSI rows. */
export function TerminalThemePreview({ theme }: { theme: TerminalTheme | null }) {
  if (!theme) return null;
  return (
    <span
      className={styles.screen}
      style={{ background: theme.background, color: theme.foreground }}
    >
      <span className={styles.line}>
        <span style={{ color: theme.green }}>~</span>
        <span>$ ls -la</span>
        <span className={styles.cursor} style={{ background: theme.cursor }} />
      </span>
      {[NORMAL, BRIGHT].map((row, index) => (
        <span key={index} className={styles.palette}>
          {row.map((color) => (
            <span key={color} className={styles.chip} style={{ background: theme[color] }} />
          ))}
        </span>
      ))}
    </span>
  );
}
