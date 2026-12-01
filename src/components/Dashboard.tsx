import React, { useEffect, useId, useState } from 'react';
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useReducedMotionConfig,
  useTransform,
} from 'motion/react';
import {
  LuArrowLeft,
  LuArrowRight,
  LuClock,
  LuCode,
  LuFolder,
  LuFolderOpen,
  LuHistory,
  LuPlus,
  LuServer,
  LuStar,
  LuTerminal,
} from 'react-icons/lu';
import type { IconType } from 'react-icons';
import type { TranslationKey } from '../i18n/en';
import { Session, sessionConfigId, useSessionStore } from '../store/useSessionStore';
import OSIcon from './OSIcon';
import { useTranslation } from '../store/useLocaleStore';
import {
  Badge,
  BentoCard,
  BentoGrid,
  Button,
  Card,
  EmptyState,
  Heading,
  IconButton,
  Input,
  ScrollArea,
  StatusDot,
  Text,
  cx,
  easeOut,
  riseVariants,
  springSnappy,
  staggerOnMount,
  staggerVariants,
  tweenFast,
  type BadgeTone,
} from '../ui';
import styles from './Dashboard.module.css';

type EnvironmentTag = 'prod' | 'staging' | 'dev';

const TAG_BADGES: Record<EnvironmentTag, { tone: BadgeTone; label: TranslationKey }> = {
  prod: { tone: 'danger', label: 'session.tag.prod' },
  staging: { tone: 'warning', label: 'session.tag.staging' },
  dev: { tone: 'success', label: 'session.tag.dev' },
};

const isEnvironmentTag = (tag: Session['tag']): tag is EnvironmentTag =>
  tag === 'prod' || tag === 'staging' || tag === 'dev';

/** Counts up from zero to `value`, then eases to each new value. */
function CountUp({ value }: { value: number }) {
  const reduceMotion = useReducedMotionConfig();
  const count = useMotionValue(0);
  const rounded = useTransform(count, (latest) => Math.round(latest));

  useEffect(() => {
    if (reduceMotion) {
      count.set(value);
      return undefined;
    }
    const controls = animate(count, value, { duration: 1.1, ease: easeOut });
    return () => controls.stop();
  }, [count, reduceMotion, value]);

  return <motion.span>{rounded}</motion.span>;
}

interface StatTileProps {
  label: string;
  value: number;
  icon?: IconType;
  /** Status dot shown in place of an icon (environment tiles). */
  dot?: EnvironmentTag;
}

function StatTile({ label, value, icon, dot }: StatTileProps) {
  return (
    <BentoCard
      colSpan={2}
      padding={4}
      icon={icon}
      title={
        dot ? (
          <span className={styles.envTitle}>
            <span className={styles.dotSlot} aria-hidden>
              <span className={cx(styles.dot, styles[`dot-${dot}`])} />
            </span>
            {label}
          </span>
        ) : (
          label
        )
      }
    >
      <Text as="div" size="3xl" weight="semibold" tabular className={styles.statValue}>
        <CountUp value={value} />
      </Text>
    </BentoCard>
  );
}

interface SessionCardProps {
  session: Session;
  isConnected: boolean;
  onConnect: (session: Session) => void;
}

function SessionCard({ session, isConnected, onConnect }: SessionCardProps) {
  const { t } = useTranslation();
  const updateSession = useSessionStore((state) => state.updateSession);
  const tag = isEnvironmentTag(session.tag) ? TAG_BADGES[session.tag] : null;

  return (
    <Card interactive stagger layout="position" padding={4} className={styles.sessionCard}>
      <div className={styles.cardTop}>
        <span className={cx(styles.osIcon, isConnected && styles.osIconConnected)}>
          <OSIcon os={session.os} boxSize={5} />
        </span>
        {isConnected && <StatusDot status="connected" label={t('dashboard.connected')} />}
        <span className={styles.cardSpacer} />
        {tag && <Badge tone={tag.tone}>{t(tag.label)}</Badge>}
        <IconButton
          icon={LuStar}
          label={t('dashboard.favorite')}
          size="sm"
          aria-pressed={Boolean(session.isFavorite)}
          className={cx(styles.star, session.isFavorite && styles.starOn)}
          onClick={() => updateSession(session.id, { isFavorite: !session.isFavorite })}
        />
      </div>
      <button type="button" className={styles.cardAction} onClick={() => onConnect(session)}>
        <span className={styles.cardName}>{session.name}</span>
        <span className={styles.cardAddress}>
          {session.user}@{session.host}
        </span>
      </button>
      <Text size="xs" tone="subtle" tabular>
        {t('dashboard.port')} {session.port}
      </Text>
    </Card>
  );
}

interface DashboardProps {
  onQuickConnect: (str: string) => void;
  onConnectSession: (session: Session) => void;
  onNewSession: () => void;
}

export default function Dashboard({
  onQuickConnect,
  onConnectSession,
  onNewSession,
}: DashboardProps) {
  const { t } = useTranslation();
  const sessions = useSessionStore((state) => state.sessions);
  const snippets = useSessionStore((state) => state.snippets);
  const folders = useSessionStore((state) => state.folders);
  const datalistId = useId();
  const folderHighlightId = useId();

  const [quickConnectStr, setQuickConnectStr] = useState('');
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [quickHistory, setQuickHistory] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('quick-connect-history') || '[]');
    } catch {
      return [];
    }
  });
  const submitQuickConnect = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    const next = [trimmed, ...quickHistory.filter((item) => item !== trimmed)].slice(0, 8);
    setQuickHistory(next);
    localStorage.setItem('quick-connect-history', JSON.stringify(next));
    onQuickConnect(trimmed);
    setQuickConnectStr('');
  };

  const handleQuickConnect = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    submitQuickConnect(quickConnectStr);
  };

  const connectedConfigIds = new Set(
    sessions
      .filter((session) => session.status === 'connected')
      .map((session) => sessionConfigId(session)),
  );
  const activeSessionsCount = connectedConfigIds.size;
  const sshSessions = sessions.filter((s) => s.type === 'ssh' && !s.ephemeral);

  const prodCount = sshSessions.filter((s) => s.tag === 'prod').length;
  const stagingCount = sshSessions.filter((s) => s.tag === 'staging').length;
  const devCount = sshSessions.filter((s) => s.tag === 'dev').length;

  // Sort by favorite first, then by lastActivity
  const recentSessions = [...sshSessions]
    .sort((a, b) => {
      if (a.isFavorite && !b.isFavorite) return -1;
      if (!a.isFavorite && b.isFavorite) return 1;
      return (b.lastActivity || 0) - (a.lastActivity || 0);
    })
    .slice(0, 8); // Top 8

  const selectedFolder = folders.find((f) => f.id === selectedFolderId) ?? null;
  const folderSessions = selectedFolder
    ? sessions.filter((s) => s.type === 'ssh' && !s.ephemeral && s.folderId === selectedFolder.id)
    : [];
  const shownSessions = selectedFolder ? folderSessions : recentSessions;

  return (
    <motion.div className={styles.dashboard} variants={staggerVariants(0.06)} {...staggerOnMount}>
      <div className={styles.container}>
        <section className={styles.hero}>
          <motion.div variants={riseVariants} className={styles.heroText}>
            <Heading level={1} size="4xl">
              {t('dashboard.welcome')}
            </Heading>
            <Text as="p" size="lg" tone="muted" className={styles.subtitle}>
              {t('dashboard.subtitle')}
            </Text>
          </motion.div>

          <div className={styles.quickBlock}>
            <motion.form
              variants={riseVariants}
              className={styles.quickConnect}
              onSubmit={handleQuickConnect}
            >
              <Input
                size="lg"
                mono
                icon={LuTerminal}
                className={styles.quickInput}
                aria-label={t('dashboard.quickConnect')}
                placeholder={t('dashboard.quickPlaceholder')}
                list={datalistId}
                value={quickConnectStr}
                onChange={(e) => setQuickConnectStr(e.target.value)}
              />
              <datalist id={datalistId}>
                {recentSessions.map((session) => (
                  <option
                    key={session.id}
                    value={`${session.user}@${session.host}:${session.port || 22}`}
                  />
                ))}
              </datalist>
              <Button type="submit" variant="primary" size="lg" trailingIcon={LuArrowRight}>
                {t('dashboard.connect')}
              </Button>
            </motion.form>

            {quickHistory.length > 0 && (
              <motion.div
                variants={riseVariants}
                role="group"
                aria-label={t('dashboard.quickHistory')}
                className={styles.history}
              >
                {quickHistory.slice(0, 5).map((entry) => (
                  <Button
                    key={entry}
                    size="xs"
                    variant="ghost"
                    icon={LuHistory}
                    className={styles.historyEntry}
                    onClick={() => setQuickConnectStr(entry)}
                  >
                    {entry}
                  </Button>
                ))}
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() => {
                    setQuickHistory([]);
                    localStorage.removeItem('quick-connect-history');
                  }}
                >
                  {t('dashboard.clear')}
                </Button>
              </motion.div>
            )}
          </div>
        </section>

        <BentoGrid>
          <StatTile icon={LuServer} label={t('dashboard.totalHosts')} value={sshSessions.length} />
          <StatTile
            icon={LuTerminal}
            label={t('dashboard.activeSessions')}
            value={activeSessionsCount}
          />
          <StatTile icon={LuCode} label={t('dashboard.savedSnippets')} value={snippets.length} />
          <StatTile dot="prod" label={t('dashboard.production')} value={prodCount} />
          <StatTile dot="staging" label={t('dashboard.staging')} value={stagingCount} />
          <StatTile dot="dev" label={t('dashboard.development')} value={devCount} />

          <BentoCard
            colSpan={8}
            icon={selectedFolder ? LuFolderOpen : LuClock}
            title={selectedFolder ? selectedFolder.name : t('dashboard.recentFavorites')}
            action={
              selectedFolder ? (
                <IconButton
                  icon={LuArrowLeft}
                  label={t('dashboard.backToFolders')}
                  size="sm"
                  onClick={() => setSelectedFolderId(null)}
                />
              ) : undefined
            }
          >
            <AnimatePresence mode="wait">
              <motion.div
                key={selectedFolder?.id ?? 'recent'}
                className={shownSessions.length ? styles.sessionGrid : undefined}
                variants={staggerVariants(0.04, 0.12)}
                initial="hidden"
                animate="visible"
                exit={{ opacity: 0, transition: tweenFast }}
              >
                {shownSessions.length === 0 ? (
                  <EmptyState
                    compact
                    icon={selectedFolder ? LuFolderOpen : LuClock}
                    title={
                      selectedFolder ? t('dashboard.noSessionsInFolder') : t('dashboard.noRecent')
                    }
                    description={
                      selectedFolder
                        ? t('dashboard.noSessionsInFolderHint')
                        : t('dashboard.noRecentHint')
                    }
                    action={
                      selectedFolder ? undefined : (
                        <Button variant="primary" size="sm" icon={LuPlus} onClick={onNewSession}>
                          {t('dashboard.newSession')}
                        </Button>
                      )
                    }
                  />
                ) : (
                  shownSessions.map((session) => (
                    <SessionCard
                      key={session.id}
                      session={session}
                      isConnected={connectedConfigIds.has(session.id)}
                      onConnect={onConnectSession}
                    />
                  ))
                )}
              </motion.div>
            </AnimatePresence>
          </BentoCard>

          <BentoCard
            colSpan={4}
            icon={LuFolder}
            title={t('dashboard.folders', { count: folders.length })}
          >
            {folders.length === 0 ? (
              <EmptyState
                compact
                icon={LuFolder}
                title={t('dashboard.noFolders')}
                description={t('dashboard.noFoldersHint')}
              />
            ) : (
              <ScrollArea className={styles.folderList}>
                {folders.map((folder) => {
                  const selected = folder.id === selectedFolderId;
                  const count = sessions.filter((s) => s.folderId === folder.id).length;
                  const FolderIcon = selected ? LuFolderOpen : LuFolder;
                  return (
                    <button
                      key={folder.id}
                      type="button"
                      className={cx(styles.folder, selected && styles.folderSelected)}
                      aria-pressed={selected}
                      aria-label={t('dashboard.showFolder', { name: folder.name })}
                      onClick={() => setSelectedFolderId(folder.id)}
                    >
                      {selected && (
                        <motion.span
                          layoutId={folderHighlightId}
                          className={styles.folderFill}
                          transition={springSnappy}
                        />
                      )}
                      <FolderIcon className={styles.folderIcon} aria-hidden />
                      <span className={styles.folderName}>{folder.name}</span>
                      <span className={styles.folderCount}>
                        {count === 1
                          ? t('dashboard.host', { count })
                          : t('dashboard.hosts', { count })}
                      </span>
                    </button>
                  );
                })}
              </ScrollArea>
            )}
          </BentoCard>
        </BentoGrid>
      </div>
    </motion.div>
  );
}
