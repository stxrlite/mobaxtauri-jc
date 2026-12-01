import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { motion } from 'motion/react';
import { LuSave, LuTriangleAlert } from 'react-icons/lu';
import { invoke } from '@tauri-apps/api/core';
import { SFTP_FILE_CHANGED_MARKER, type SftpReadFileContentPayload } from '../types/sftp';
import { useTranslation } from '../store/useLocaleStore';
import { Badge, Button, Dialog, Row, Spinner, Text, springSoft } from '../ui';
import styles from './SftpEditorModal.module.css';

interface SftpEditorModalProps {
  isOpen: boolean;
  onClose: () => void;
  sessionId: string;
  filePath: string;
  fileName: string;
}

const LANGUAGE_BY_EXTENSION: Record<string, string> = {
  js: 'JavaScript',
  jsx: 'JavaScript',
  ts: 'TypeScript',
  tsx: 'TypeScript',
  rs: 'Rust',
  py: 'Python',
  sh: 'Shell',
  bash: 'Shell',
  zsh: 'Shell',
  json: 'JSON',
  yaml: 'YAML',
  yml: 'YAML',
  toml: 'TOML',
  css: 'CSS',
  html: 'HTML',
  xml: 'XML',
  md: 'Markdown',
  sql: 'SQL',
};

const KEYWORDS = new Set(
  `as async await break case catch class const continue crate def do else enum export extends false
  fn for from function if impl import in interface let loop match mod move mut new none null pub raise
  ref return self static struct super switch this throw trait true try type typeof undefined use var where
  while yield`.split(/\s+/),
);

const TOKEN_PATTERN =
  /(\/\/.*|#.*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_$][\w$]*\b)/g;

const tokenClass = (token: string): string | undefined => {
  if (token.startsWith('//') || token.startsWith('#')) return styles.comment;
  if (`"'\``.includes(token[0])) return styles.string;
  if (/^\d/.test(token)) return styles.number;
  if (KEYWORDS.has(token.toLocaleLowerCase())) return styles.keyword;
  return undefined;
};

const highlightLine = (line: string, lineIndex: number) => {
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  for (const match of line.matchAll(TOKEN_PATTERN)) {
    const index = match.index ?? 0;
    if (index > lastIndex) nodes.push(line.slice(lastIndex, index));
    const token = match[0];
    const className = tokenClass(token);
    nodes.push(
      className ? (
        <span key={`${lineIndex}-${index}`} className={className}>
          {token}
        </span>
      ) : (
        token
      ),
    );
    lastIndex = index + token.length;
  }
  if (lastIndex < line.length) nodes.push(line.slice(lastIndex));
  return nodes;
};

const SftpEditorModal: React.FC<SftpEditorModalProps> = ({
  isOpen,
  onClose,
  sessionId,
  filePath,
  fileName,
}) => {
  const { t } = useTranslation();
  const [content, setContent] = useState('');
  const [savedContent, setSavedContent] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cursor, setCursor] = useState({ line: 1, column: 1 });
  const [saveConflict, setSaveConflict] = useState(false);
  const mtimeRef = useRef<number | null>(null);
  const highlightRef = useRef<HTMLPreElement>(null);
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const language =
    LANGUAGE_BY_EXTENSION[fileName.split('.').pop()?.toLocaleLowerCase() ?? ''] ??
    t('editor.plainText');
  const isDirty = content !== savedContent;
  const highlightedContent = useMemo(
    () =>
      content.split('\n').map((line, index) => (
        <React.Fragment key={index}>
          {highlightLine(line, index)}
          {index < content.split('\n').length - 1 ? '\n' : null}
        </React.Fragment>
      )),
    [content],
  );

  const loadContent = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await invoke<SftpReadFileContentPayload>('sftp_read_file_content', {
        sessionId,
        remotePath: filePath,
      });
      setContent(data.content);
      setSavedContent(data.content);
      mtimeRef.current = data.mtime;
      setSaveConflict(false);
    } catch (err) {
      console.error('Failed to read file', err);
      setError(String(err));
    } finally {
      setIsLoading(false);
    }
  }, [sessionId, filePath]);

  useEffect(() => {
    if (isOpen && sessionId && filePath) {
      // Fetch-on-mount is the approved loading pattern; the rule does not
      // special-case the synchronous loading flag set ahead of the await.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      loadContent();
    }
  }, [isOpen, sessionId, filePath, loadContent]);

  const handleSave = async (force = false) => {
    setIsSaving(true);
    setError(null);
    try {
      await invoke('sftp_write_file_content', {
        sessionId,
        remotePath: filePath,
        content,
        expectedMtime: force ? null : (mtimeRef.current ?? null),
      });
      setSavedContent(content);
      mtimeRef.current = null;
      setSaveConflict(false);
    } catch (err) {
      console.error('Failed to write file', err);
      const message = String(err);
      if (message.includes(SFTP_FILE_CHANGED_MARKER)) {
        setSaveConflict(true);
      } else {
        setError(message);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleOverwrite = () => {
    if (!isSaving) void handleSave(true);
  };

  const handleReload = () => {
    if (!isLoading && !isSaving) void loadContent();
  };

  const updateCursor = () => {
    const editor = editorRef.current;
    if (!editor) return;
    const beforeCursor = editor.value.slice(0, editor.selectionStart);
    const lines = beforeCursor.split('\n');
    setCursor({ line: lines.length, column: lines[lines.length - 1].length + 1 });
  };

  const handleEditorKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLocaleLowerCase() === 's') {
      event.preventDefault();
      if (!isSaving && !isLoading && !error) void handleSave();
      return;
    }
    if (event.key === 'Tab') {
      event.preventDefault();
      const editor = event.currentTarget;
      const start = editor.selectionStart;
      const end = editor.selectionEnd;
      const updated = `${content.slice(0, start)}  ${content.slice(end)}`;
      setContent(updated);
      requestAnimationFrame(() => {
        editor.selectionStart = editor.selectionEnd = start + 2;
        updateCursor();
      });
    }
  };

  const title = t('editor.title', { name: fileName });

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      size="xl"
      height="80vh"
      title={
        <span className={styles.title}>
          {title}
          {isDirty && <span className={styles.dirty} aria-hidden />}
        </span>
      }
      description={
        <span className={styles.meta}>
          <span className={styles.path}>{filePath}</span>
          <Badge>{language}</Badge>
        </span>
      }
      footer={
        <>
          <Row gap={3} className={styles.status}>
            <Text size="xs" tone="muted" tabular>
              {t('editor.lineColumn', { line: cursor.line, column: cursor.column })}
            </Text>
            <Text size="xs" tone={isDirty ? 'warning' : 'muted'}>
              {isDirty ? t('editor.modified') : t('editor.saved')}
            </Text>
          </Row>
          <Button variant="ghost" onClick={onClose} disabled={isLoading || isSaving}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="primary"
            icon={LuSave}
            onClick={() => void handleSave()}
            loading={isSaving}
            disabled={isLoading || !!error || !isDirty}
          >
            {t('editor.save')}
          </Button>
        </>
      }
    >
      {saveConflict && (
        <motion.div
          role="alert"
          className={styles.conflict}
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={springSoft}
        >
          <LuTriangleAlert className={styles.conflictIcon} aria-hidden />
          <Text size="sm" tone="inherit" className={styles.conflictText}>
            {t('editor.changed')}
          </Text>
          <Row gap={2} wrap>
            <Button size="sm" variant="danger" onClick={handleOverwrite} loading={isSaving}>
              {t('editor.overwriteAnyway')}
            </Button>
            <Button size="sm" variant="secondary" onClick={handleReload}>
              {t('editor.reload')}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSaveConflict(false)}>
              {t('editor.dismiss')}
            </Button>
          </Row>
        </motion.div>
      )}
      {isLoading ? (
        <Row justify="center" className={styles.loading}>
          <Spinner size="md" />
        </Row>
      ) : error ? (
        <div role="alert" className={styles.error}>
          {t('editor.error', { message: error })}
        </div>
      ) : (
        <div className={styles.editor}>
          <pre ref={highlightRef} aria-hidden="true" className={styles.highlight}>
            {highlightedContent}
            {'\n'}
          </pre>
          <textarea
            ref={editorRef}
            className={styles.input}
            aria-label={title}
            value={content}
            onChange={(e) => {
              setContent(e.target.value);
              updateCursor();
            }}
            onSelect={updateCursor}
            onKeyDown={handleEditorKeyDown}
            onScroll={(event) => {
              if (!highlightRef.current) return;
              highlightRef.current.scrollTop = event.currentTarget.scrollTop;
              highlightRef.current.scrollLeft = event.currentTarget.scrollLeft;
            }}
            wrap="off"
            spellCheck={false}
          />
        </div>
      )}
    </Dialog>
  );
};

export default SftpEditorModal;
