import { useState } from 'react';
import { LuPlug, LuSearch } from 'react-icons/lu';
import { useTranslation } from '../../store/useLocaleStore';
import { Badge, Button, Input, Row, Switch } from '../../ui';
import { SettingsCard } from './SettingsLayout';
import styles from './AppearancePreview.module.css';

/** Sample controls that redraw with every appearance change. */
export function AppearancePreview() {
  const { t } = useTranslation();
  const [broadcast, setBroadcast] = useState(true);
  return (
    <SettingsCard title={t('appearance.preview.title')}>
      <div className={styles.preview}>
        <div className={styles.column}>
          <Row gap={2} wrap>
            <Button variant="primary" icon={LuPlug}>
              {t('session.connect')}
            </Button>
            <Button variant="secondary">{t('common.cancel')}</Button>
          </Row>
          <Input
            icon={LuSearch}
            aria-label={t('appearance.preview.input')}
            placeholder={t('appearance.preview.input')}
          />
        </div>
        <div className={styles.column}>
          <Row gap={1.5} wrap>
            <Badge tone="brand">{t('appearance.preview.active')}</Badge>
            <Badge tone="neutral">{t('appearance.preview.idle')}</Badge>
            <Badge tone="danger">{t('session.tag.prod')}</Badge>
            <Badge tone="warning">{t('session.tag.staging')}</Badge>
            <Badge tone="success">{t('session.tag.dev')}</Badge>
          </Row>
          <Switch
            checked={broadcast}
            onCheckedChange={setBroadcast}
            label={t('appearance.preview.switch')}
          />
        </div>
      </div>
    </SettingsCard>
  );
}
