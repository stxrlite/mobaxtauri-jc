import { useState, type FormEvent } from 'react';
import { LuCode, LuPlus, LuTrash2 } from 'react-icons/lu';
import { useSessionStore } from '../../store/useSessionStore';
import { useTranslation } from '../../store/useLocaleStore';
import { Button, EmptyState, IconButton, Input, Row, Text } from '../../ui';
import { SettingsCard, SettingsSection } from './SettingsLayout';
import styles from './settings.module.css';

export default function SnippetSettings() {
  const { t } = useTranslation();
  const snippets = useSessionStore((state) => state.snippets);
  const addSnippet = useSessionStore((state) => state.addSnippet);
  const deleteSnippet = useSessionStore((state) => state.deleteSnippet);
  const [name, setName] = useState('');
  const [command, setCommand] = useState('');
  const canAdd = Boolean(name.trim() && command.trim());

  const handleAdd = (event: FormEvent) => {
    event.preventDefault();
    if (!canAdd) return;
    addSnippet(name.trim(), command);
    setName('');
    setCommand('');
  };

  return (
    <SettingsSection
      title={t('settings.snippets.heading')}
      description={t('settings.snippets.description')}
    >
      <SettingsCard>
        <form onSubmit={handleAdd}>
          <Row gap={2} align="stretch">
            <Input
              className={styles.controlMd}
              aria-label={t('settings.snippets.namePlaceholder')}
              placeholder={t('settings.snippets.namePlaceholder')}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            <Input
              mono
              aria-label={t('settings.snippets.commandPlaceholder')}
              placeholder={t('settings.snippets.commandPlaceholder')}
              value={command}
              onChange={(event) => setCommand(event.target.value)}
            />
            <Button type="submit" variant="primary" icon={LuPlus} disabled={!canAdd}>
              {t('settings.snippets.add')}
            </Button>
          </Row>
        </form>
        {snippets.length === 0 ? (
          <EmptyState compact icon={LuCode} title={t('settings.snippets.empty')} />
        ) : (
          <ul className={styles.list}>
            {snippets.map((snippet) => (
              <li key={snippet.id} className={styles.listItem}>
                <div className={styles.listText}>
                  <Text weight="medium" truncate>
                    {snippet.name}
                  </Text>
                  <Text size="xs" tone="muted" mono truncate>
                    {snippet.command}
                  </Text>
                </div>
                <IconButton
                  icon={LuTrash2}
                  size="sm"
                  variant="danger"
                  label={t('settings.snippets.delete', { name: snippet.name })}
                  onClick={() => deleteSnippet(snippet.id)}
                />
              </li>
            ))}
          </ul>
        )}
      </SettingsCard>
    </SettingsSection>
  );
}
