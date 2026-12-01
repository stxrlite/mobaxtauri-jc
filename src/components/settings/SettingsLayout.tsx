import { useId, type ReactNode } from 'react';
import { Card, Heading, Text, cx } from '../../ui';
import styles from './settings.module.css';

interface SettingsSectionProps {
  title: ReactNode;
  /** One muted line under the heading. */
  description?: ReactNode;
  children: ReactNode;
}

/** One settings page: heading, short description, then its cards. */
export function SettingsSection({ title, description, children }: SettingsSectionProps) {
  const headingId = useId();
  return (
    <section className={styles.section} aria-labelledby={headingId}>
      <header className={styles.sectionHeader}>
        <Heading level={2} id={headingId}>
          {title}
        </Heading>
        {description && (
          <Text as="p" size="sm" tone="muted" className={styles.sectionDescription}>
            {description}
          </Text>
        )}
      </header>
      {children}
    </section>
  );
}

interface SettingsCardProps {
  title?: ReactNode;
  description?: ReactNode;
  /** Trailing header content, usually small buttons. */
  actions?: ReactNode;
  /** Separate direct children with dividers, for lists of setting rows. */
  rows?: boolean;
  className?: string;
  children?: ReactNode;
}

/** Bordered group of related settings with an optional header. */
export function SettingsCard({
  title,
  description,
  actions,
  rows,
  className,
  children,
}: SettingsCardProps) {
  const headingId = useId();
  const hasHeader = Boolean(title || description || actions);
  return (
    <Card
      padding={5}
      className={cx(styles.card, className)}
      aria-labelledby={title ? headingId : undefined}
      role={title ? 'group' : undefined}
    >
      {hasHeader && (
        <div className={styles.cardHeader}>
          <div className={styles.cardTitles}>
            {title && (
              <Heading level={3} size="md" id={headingId}>
                {title}
              </Heading>
            )}
            {description && (
              <Text as="p" size="sm" tone="subtle" className={styles.cardDescription}>
                {description}
              </Text>
            )}
          </div>
          {actions && <div className={styles.cardActions}>{actions}</div>}
        </div>
      )}
      {children !== undefined && (
        <div className={cx(styles.cardBody, rows && styles.rows)}>{children}</div>
      )}
    </Card>
  );
}

/** Muted inline message for loading, empty, and status lines. */
export function SettingsNote({
  tone = 'subtle',
  role,
  id,
  children,
}: {
  tone?: 'subtle' | 'danger' | 'success' | 'warning';
  role?: 'status' | 'alert';
  id?: string;
  children: ReactNode;
}) {
  return (
    <Text as="p" size="sm" tone={tone} role={role} id={id} className={styles.note}>
      {children}
    </Text>
  );
}
