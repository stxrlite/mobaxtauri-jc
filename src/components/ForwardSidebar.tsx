import React, { useEffect, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { LuArrowRight, LuNetwork, LuPlus, LuTrash2 } from 'react-icons/lu';
import type { TranslationKey } from '../i18n/en';
import { useSessionStore } from '../store/useSessionStore';
import { useForwardStore } from '../store/useForwardStore';
import { useTranslation } from '../store/useLocaleStore';
import type { PortForward, PortForwardKind } from '../types/portForward';
import {
  Badge,
  Button,
  EmptyState,
  Field,
  IconButton,
  Input,
  Select,
  Text,
  springSoft,
  toaster,
  tweenBase,
  tweenFast,
} from '../ui';
import styles from './ForwardSidebar.module.css';

const KIND_LABELS: Record<PortForwardKind, TranslationKey> = {
  local: 'forwards.localLabel',
  remote: 'forwards.remoteLabel',
  dynamic: 'forwards.socks5',
};

const ADD_LABELS: Record<PortForwardKind, TranslationKey> = {
  local: 'forwards.addLocal',
  dynamic: 'forwards.addDynamic',
  remote: 'forwards.addRemote',
};

/** Form fields that appear for some tunnel kinds slide open and closed. */
function Reveal({ children }: { children: ReactNode }) {
  return (
    <motion.div
      className={styles.reveal}
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: 'auto', opacity: 1 }}
      exit={{ height: 0, opacity: 0 }}
      transition={tweenBase}
    >
      <div className={styles.revealInner}>{children}</div>
    </motion.div>
  );
}

interface TunnelCardProps {
  forward: PortForward;
  onRemove: (id: string) => void;
}

function TunnelCard({ forward, onRemove }: TunnelCardProps) {
  const { t } = useTranslation();
  const bind = `${forward.bindHost}:${forward.bindPort}`;
  return (
    <motion.li
      layout="position"
      className={styles.tunnel}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0, transition: springSoft }}
      exit={{ opacity: 0, transition: tweenFast }}
    >
      <div className={styles.tunnelHeader}>
        <Badge>{t(KIND_LABELS[forward.kind])}</Badge>
        <IconButton
          icon={LuTrash2}
          label={t('forwards.remove')}
          variant="danger"
          size="xs"
          onClick={() => onRemove(forward.id)}
        />
      </div>
      <div className={styles.route}>
        <span className={styles.endpoint}>
          {forward.kind === 'dynamic' ? `socks5://${bind}` : bind}
        </span>
        {forward.kind !== 'dynamic' && (
          <>
            <LuArrowRight className={styles.arrow} aria-hidden />
            <span className={styles.endpoint}>
              {forward.targetHost}:{forward.targetPort}
            </span>
          </>
        )}
      </div>
    </motion.li>
  );
}

const ForwardSidebar: React.FC = () => {
  const { t } = useTranslation();
  const activeSessionId = useSessionStore((state) => state.activeSessionId);
  const activeSession = useSessionStore((state) =>
    state.sessions.find((s) => s.id === activeSessionId),
  );
  const forwards = useForwardStore((state) => state.forwards);
  const isLoading = useForwardStore((state) => state.isLoading);
  const error = useForwardStore((state) => state.error);
  const fetchForwards = useForwardStore((state) => state.fetchForwards);
  const addLocal = useForwardStore((state) => state.addLocal);
  const addDynamic = useForwardStore((state) => state.addDynamic);
  const addRemote = useForwardStore((state) => state.addRemote);
  const removeForward = useForwardStore((state) => state.removeForward);

  const [kind, setKind] = useState<PortForwardKind>('local');
  const [remoteHost, setRemoteHost] = useState('127.0.0.1');
  const [targetHost, setTargetHost] = useState('127.0.0.1');
  const [targetPort, setTargetPort] = useState('');
  const [bindPort, setBindPort] = useState('');

  const connected = Boolean(
    activeSessionId &&
    activeSessionId !== 'local' &&
    activeSession?.type === 'ssh' &&
    activeSession?.status === 'connected',
  );

  useEffect(() => {
    if (connected) {
      void fetchForwards();
    }
  }, [connected, fetchForwards]);

  const handleAdd = async () => {
    if (!activeSessionId) return;
    const portValue = bindPort.trim() ? Number(bindPort) : 0;
    if (!Number.isInteger(portValue) || portValue < 0 || portValue > 65535) {
      toaster.create({ title: t('forwards.invalidPort'), type: 'error' });
      return;
    }
    if (kind === 'remote') {
      const localPort = Number(targetPort);
      if (
        !remoteHost.trim() ||
        !targetHost.trim() ||
        !Number.isInteger(localPort) ||
        localPort <= 0
      ) {
        toaster.create({ title: t('forwards.enterLocalTarget'), type: 'error' });
        return;
      }
      await addRemote(activeSessionId, remoteHost.trim(), portValue, targetHost.trim(), localPort);
    } else if (kind === 'local') {
      const remotePort = Number(targetPort);
      if (!targetHost.trim() || !Number.isInteger(remotePort) || remotePort <= 0) {
        toaster.create({ title: t('forwards.enterTarget'), type: 'error' });
        return;
      }
      await addLocal(activeSessionId, targetHost.trim(), remotePort, portValue);
    } else {
      await addDynamic(activeSessionId, portValue);
    }
    setTargetPort('');
    setBindPort('');
  };

  if (!connected) {
    return (
      <div className={styles.panel}>
        <EmptyState
          compact
          icon={LuNetwork}
          title={t('sidebar.noSshSession')}
          description={t('forwards.connectHint')}
        />
      </div>
    );
  }

  const sessionForwards = forwards.filter((forward) => forward.sessionId === activeSessionId);

  return (
    <div className={styles.panel}>
      <div className={styles.header}>
        <Text size="sm" tone="muted" weight="medium">
          {t('forwards.title')}
        </Text>
        {sessionForwards.length > 0 && (
          <Text size="xs" tone="subtle" tabular>
            {sessionForwards.length}
          </Text>
        )}
      </div>

      <div className={styles.form}>
        <Field label={t('forwards.kind')}>
          <Select
            size="sm"
            value={kind}
            onChange={setKind}
            options={[
              { value: 'local', label: t('forwards.local') },
              { value: 'dynamic', label: t('forwards.dynamic') },
              { value: 'remote', label: t('forwards.remote') },
            ]}
          />
        </Field>
        <Field label={t('forwards.port')}>
          <Input
            size="sm"
            mono
            inputMode="numeric"
            value={bindPort}
            onChange={(event) => setBindPort(event.target.value)}
            placeholder={
              kind === 'remote'
                ? t('forwards.serverPortPlaceholder')
                : t('forwards.bindPortPlaceholder')
            }
          />
        </Field>
        <AnimatePresence initial={false}>
          {kind === 'remote' && (
            <Reveal key="listen">
              <Field label={t('forwards.serverListenHost')}>
                <Input
                  size="sm"
                  mono
                  value={remoteHost}
                  onChange={(event) => setRemoteHost(event.target.value)}
                  placeholder={t('forwards.serverListenHost')}
                />
              </Field>
            </Reveal>
          )}
          {kind !== 'dynamic' && (
            <Reveal key="target">
              <div className={styles.target}>
                <Field label={t('forwards.targetHost')} className={styles.targetHost}>
                  <Input
                    size="sm"
                    mono
                    value={targetHost}
                    onChange={(event) => setTargetHost(event.target.value)}
                    placeholder={
                      kind === 'remote'
                        ? t('forwards.localTargetHost')
                        : t('forwards.remoteTargetHost')
                    }
                  />
                </Field>
                <Field label={t('forwards.targetPort')} className={styles.targetPort}>
                  <Input
                    size="sm"
                    mono
                    inputMode="numeric"
                    value={targetPort}
                    onChange={(event) => setTargetPort(event.target.value)}
                    placeholder={
                      kind === 'remote' ? t('forwards.localPort') : t('forwards.targetPort')
                    }
                  />
                </Field>
              </div>
            </Reveal>
          )}
        </AnimatePresence>
        <Button
          variant="primary"
          size="sm"
          icon={LuPlus}
          fullWidth
          loading={isLoading}
          onClick={() => void handleAdd()}
        >
          {t(ADD_LABELS[kind])}
        </Button>
        {error && (
          <Text as="p" size="xs" tone="danger" className={styles.error}>
            {error}
          </Text>
        )}
      </div>

      {sessionForwards.length === 0 ? (
        <EmptyState
          compact
          icon={LuNetwork}
          title={t('forwards.emptyTitle')}
          description={t('forwards.empty')}
        />
      ) : (
        <ul className={styles.list} aria-label={t('forwards.title')}>
          <AnimatePresence initial={false}>
            {sessionForwards.map((forward) => (
              <TunnelCard
                key={forward.id}
                forward={forward}
                onRemove={(id) => void removeForward(id)}
              />
            ))}
          </AnimatePresence>
        </ul>
      )}
    </div>
  );
};

export default ForwardSidebar;
