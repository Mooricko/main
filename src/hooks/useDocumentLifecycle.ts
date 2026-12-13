import { useEffect, useMemo, useCallback, useRef } from 'react';
import { SavedDocument, ReaderDocument, ReaderDocumentHandle } from '../types';
import { SAMPLE_TEXTS } from '../data/sampleTexts';
import { classifyDocumentSize } from '../services/structure/documentSizeClassifier';
import { safeStorage } from '../utils/safeStorage';
import { extractSuggestedTitle } from '../utils/normalizeText';
import {
  documentStorageService,
  formatDocumentSaveErrorMessage,
} from '../services/document/documentStorageService';
import { createDocumentHandle } from '../services/document/documentHandle';
import {
  migrateLocalStorageToIndexedDB,
  ensureSampleDocumentInStorage,
} from '../services/document/migration';
import {
  buildHistoryExcerpt,
  createDeferredDeleteController,
  createUniqueDocumentId,
  formatHistoryToastTitle,
  HISTORY_DELETE_UNDO_MS,
  restoreHistoryDocument,
  upsertHistoryDocument,
} from '../services/document/readingHistory';
import { useReaderStore } from '../store/ReaderStoreContext';
import { READER_STORAGE_KEYS } from '../store/readerReducer';

export interface DocumentLifecycleController {
  activeDocumentHandle: ReaderDocumentHandle;
  handleApplyText: (
    text: string,
    title?: string,
    existingId?: string,
    options?: Partial<SavedDocument> & {
      structure?: any;
      pages?: any[];
    }
  ) => Promise<boolean>;
  handleImportDocument: (doc: ReaderDocument) => void;
  handleDeleteDocument: (id: string) => void;
  handleIndexChange: (newIdx: number) => void;
}

/**
 * Manages IndexedDB document persistence, legacy localStorage migration,
 * active document handle hydration, debounced reading-progress writes,
 * and Reading History deferred deletion with Undo.
 */
export function useDocumentLifecycle(): DocumentLifecycleController {
  const { state, dispatch, showToast } = useReaderStore();
  const { activeDocId, documentRevision, savedDocs, isPlaying } = state;

  const activeDocIdRef = useRef(activeDocId);
  activeDocIdRef.current = activeDocId;

  const savedDocsRef = useRef(savedDocs);
  savedDocsRef.current = savedDocs;

  // Phase 2 ReaderDocumentHandle abstraction
  const activeDocumentHandle = useMemo(() => {
    return createDocumentHandle(activeDocId);
  }, [activeDocId, documentRevision]);

  // 1. Run backward-compatible IndexedDB migration and load active document metadata on mount
  useEffect(() => {
    let isMounted = true;

    async function initStorageLayer() {
      try {
        const migrationResult = await migrateLocalStorageToIndexedDB();

        const storedActiveId = safeStorage.getItem(READER_STORAGE_KEYS.ACTIVE_DOC_ID);
        const targetId = storedActiveId || migrationResult.activeDocId || activeDocIdRef.current;
        if (targetId) {
          await ensureSampleDocumentInStorage(targetId);
        }

        const dbDocs = await documentStorageService.listDocuments();
        if (isMounted && dbDocs.length > 0) {
          dispatch({
            type: 'SET_SAVED_DOCS',
            docs: (prev) => {
              const excerptById = new Map(prev.map((doc) => [doc.id, doc.excerpt]));
              return dbDocs.map((meta) => ({
                id: meta.id,
                title: meta.title,
                wordCount: meta.totalWords,
                lastReadIndex: meta.lastReadWordIndex,
                lastReadDate: new Date(meta.updatedAt).toISOString(),
                category: meta.category,
                sourceType: meta.sourceType,
                sourceUrl: meta.sourceUrl,
                fileName: meta.fileName,
                direction: meta.direction,
                totalCharacters: meta.totalCharacters,
                pageCount: meta.pageCount,
                hasStructure: meta.hasStructure,
                excerpt: excerptById.get(meta.id),
              }));
            },
          });
        }

        if (targetId) {
          const [meta, struct] = await Promise.all([
            documentStorageService.getMetadata(targetId),
            documentStorageService.getStructure(targetId).catch(() => null),
          ]);
          if (isMounted) {
            if (targetId !== activeDocIdRef.current && migrationResult.activeDocId === targetId) {
              dispatch({ type: 'SET_ACTIVE_DOC_ID', docId: targetId });
            }
            if (
              meta &&
              (targetId === activeDocIdRef.current || migrationResult.activeDocId === targetId)
            ) {
              dispatch({
                type: 'SET_ACTIVE_META_AND_STRUCTURE',
                metadata: meta,
                structure: struct,
              });
              if (meta.title) {
                dispatch({ type: 'SET_CURRENT_TITLE', title: meta.title });
              }
              if (meta.lastReadWordIndex !== undefined && meta.lastReadWordIndex > 0) {
                dispatch({ type: 'SET_CURRENT_INDEX', index: meta.lastReadWordIndex });
              }
            }
          }
        }

        if (isMounted) {
          dispatch({ type: 'BUMP_DOCUMENT_REVISION' });
        }
      } catch (err) {
        console.warn('Phase 2 storage layer initialization error:', err);
      }
    }

    initStorageLayer();

    return () => {
      isMounted = false;
    };
  }, [dispatch]);

  // 2. Sync active document metadata & structure whenever handle changes
  useEffect(() => {
    let isMounted = true;
    async function syncMetaAndStructure() {
      try {
        const [meta, struct] = await Promise.all([
          activeDocumentHandle.getMetadata().catch(() => null),
          activeDocumentHandle.getStructure().catch(() => null),
        ]);
        if (!isMounted) return;
        dispatch({
          type: 'SET_ACTIVE_META_AND_STRUCTURE',
          metadata: meta,
          structure: struct,
          preserveIfMatchingDocId: activeDocumentHandle.id,
        });
      } catch (err) {
        console.warn('Error loading active doc meta/structure:', err);
      }
    }
    syncMetaAndStructure();
    return () => {
      isMounted = false;
    };
  }, [activeDocumentHandle, dispatch]);

  // 3. Apply & persist document text via IndexedDB
  const handleApplyText = useCallback(
    async (
      text: string,
      title?: string,
      existingId?: string,
      options?: Partial<SavedDocument> & {
        structure?: any;
        pages?: any[];
      }
    ): Promise<boolean> => {
      const validText = text && text.trim() ? text : SAMPLE_TEXTS[0].text;
      const validTitle =
        title?.trim() || extractSuggestedTitle(validText, 'Custom Reading');
      const docId = existingId || createUniqueDocumentId('doc');
      const excerpt = options?.excerpt || buildHistoryExcerpt(validText);

      activeDocIdRef.current = docId;
      dispatch({ type: 'BEGIN_APPLY_DOCUMENT', docId, title: validTitle });

      try {
        const { metadata, structure } = await documentStorageService.createAndSaveDocument({
          id: docId,
          title: validTitle,
          text: validText,
          sourceType: options?.sourceType || 'text',
          sourceUrl: options?.sourceUrl,
          fileName: options?.fileName,
          direction: options?.direction,
          category: options?.category,
          lastReadWordIndex: 0,
          structure: options?.structure,
          pages: options?.pages,
        });

        if (activeDocIdRef.current === docId) {
          dispatch({
            type: 'SET_ACTIVE_META_AND_STRUCTURE',
            metadata,
            structure,
          });
          dispatch({ type: 'BUMP_DOCUMENT_REVISION' });
        }

        safeStorage.setItem(READER_STORAGE_KEYS.ACTIVE_DOC_ID, docId);
        safeStorage.setItem(READER_STORAGE_KEYS.CURRENT_TITLE, validTitle);
        safeStorage.setItem(READER_STORAGE_KEYS.CURRENT_INDEX, '0');
        safeStorage.removeItem(READER_STORAGE_KEYS.CURRENT_TEXT);

        const sizeClassification = classifyDocumentSize({
          totalWords: metadata.totalWords,
          pageCount: structure?.pages?.length,
          totalCharacters: metadata.totalCharacters,
          sourceType: options?.sourceType || 'text',
        });

        if (sizeClassification.isLargeOrAbove) {
          dispatch({ type: 'SET_SIDEBAR_OPEN', open: true, tab: 'overview' });
        }

        dispatch({
          type: 'SET_SAVED_DOCS',
          docs: (prev) => {
            const newDoc: SavedDocument = {
              id: docId,
              title: validTitle,
              wordCount: metadata.totalWords,
              lastReadIndex: 0,
              lastReadDate: new Date().toISOString(),
              category: options?.category,
              sourceType: options?.sourceType || 'text',
              sourceUrl: options?.sourceUrl,
              fileName: options?.fileName,
              direction: metadata.direction,
              totalCharacters: metadata.totalCharacters,
              pageCount: structure.pages?.length,
              hasStructure: Boolean(structure),
              excerpt,
            };

            const updated = upsertHistoryDocument(prev, newDoc);
            safeStorage.setItem(READER_STORAGE_KEYS.SAVED_DOCS, JSON.stringify(updated));
            return updated;
          },
        });
        return true;
      } catch (err) {
        console.error('Error saving document to IndexedDB storage:', err);
        showToast(formatDocumentSaveErrorMessage(err), {
          variant: 'error',
          bypassDnd: true,
          durationMs: 6000,
        });
        return false;
      }
    },
    [dispatch, showToast]
  );

  const handleImportDocument = useCallback(
    (doc: ReaderDocument) => {
      const cleanFileName = doc.fileName ? doc.fileName.replace(/\.[^/.]+$/, '').trim() : '';
      const title =
        doc.title?.trim() ||
        cleanFileName ||
        extractSuggestedTitle(doc.content, 'Imported Reading');
      handleApplyText(doc.content, title, doc.id, {
        sourceType: doc.sourceType,
        sourceUrl: doc.sourceUrl,
        fileName: doc.fileName,
        direction: doc.direction,
        structure: doc.structure,
        pages: doc.pages,
      });
    },
    [handleApplyText]
  );

  // 4. Deferred history delete with Undo
  const deferredDeleteControllerRef = useRef<ReturnType<
    typeof createDeferredDeleteController
  > | null>(null);
  if (!deferredDeleteControllerRef.current) {
    deferredDeleteControllerRef.current = createDeferredDeleteController({
      delayMs: HISTORY_DELETE_UNDO_MS + 150,
      onCommit: (docId) => {
        documentStorageService.deleteDocument(docId).catch((err) => {
          console.warn('Error deleting document from IndexedDB:', err);
        });
      },
    });
  }

  useEffect(() => {
    const flushPendingDelete = () => {
      deferredDeleteControllerRef.current?.flush();
    };
    window.addEventListener('beforeunload', flushPendingDelete);
    window.addEventListener('pagehide', flushPendingDelete);
    return () => {
      window.removeEventListener('beforeunload', flushPendingDelete);
      window.removeEventListener('pagehide', flushPendingDelete);
      flushPendingDelete();
    };
  }, []);

  const handleDeleteDocument = useCallback(
    (id: string) => {
      const currentDocs = savedDocsRef.current;
      const originalIndex = currentDocs.findIndex((d) => d.id === id);
      const targetDoc = originalIndex >= 0 ? currentDocs[originalIndex] : null;

      if (!targetDoc) {
        documentStorageService.deleteDocument(id).catch((err) => {
          console.warn('Error deleting document from IndexedDB:', err);
        });
        return;
      }

      dispatch({
        type: 'SET_SAVED_DOCS',
        docs: (prev) => {
          const filtered = prev.filter((d) => d.id !== id);
          try {
            safeStorage.setItem(READER_STORAGE_KEYS.SAVED_DOCS, JSON.stringify(filtered));
          } catch {
            // Ignore
          }
          return filtered;
        },
      });

      const controller = deferredDeleteControllerRef.current;
      controller?.schedule({ doc: targetDoc, originalIndex });

      const displayTitle = formatHistoryToastTitle(targetDoc.title);
      showToast(`Removed "${displayTitle}" from history`, {
        actionLabel: 'Undo',
        actionTitle: 'Undo delete',
        durationMs: HISTORY_DELETE_UNDO_MS,
        bypassDnd: true,
        onAction: () => {
          const restored = controller?.undo(id);
          if (!restored) return;

          dispatch({
            type: 'SET_SAVED_DOCS',
            docs: (prev) => {
              const next = restoreHistoryDocument(prev, restored.doc, restored.originalIndex);
              try {
                safeStorage.setItem(READER_STORAGE_KEYS.SAVED_DOCS, JSON.stringify(next));
              } catch {
                // Ignore
              }
              return next;
            },
          });

          showToast(`Restored "${displayTitle}" to history`, {
            durationMs: 2500,
            bypassDnd: true,
          });
        },
      });
    },
    [dispatch, showToast]
  );

  // 5. Debounced reading-progress persistence
  const indexSaveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingIndexSaveRef = useRef<number | null>(null);

  const flushIndexSave = useCallback(() => {
    if (pendingIndexSaveRef.current !== null) {
      const idx = pendingIndexSaveRef.current;
      try {
        safeStorage.setItem(READER_STORAGE_KEYS.CURRENT_INDEX, idx.toString());
      } catch {
        // Ignore
      }
      if (activeDocId) {
        documentStorageService.updateReadingProgress(activeDocId, idx).catch(() => {});
      }
      pendingIndexSaveRef.current = null;
    }
  }, [activeDocId]);

  const handleIndexChange = useCallback(
    (newIdx: number) => {
      dispatch({ type: 'SET_AUTO_PAUSE', isAutoPaused: false, reason: null });
      const validIdx = Math.max(0, isNaN(newIdx) || !isFinite(newIdx) ? 0 : Math.floor(newIdx));
      dispatch({ type: 'SET_CURRENT_INDEX', index: validIdx });
      pendingIndexSaveRef.current = validIdx;

      if (!indexSaveTimeoutRef.current) {
        indexSaveTimeoutRef.current = setTimeout(() => {
          indexSaveTimeoutRef.current = null;
          flushIndexSave();
        }, 750);
      }
    },
    [dispatch, flushIndexSave]
  );

  useEffect(() => {
    if (!isPlaying) {
      flushIndexSave();
    }
  }, [isPlaying, flushIndexSave]);

  useEffect(() => {
    return () => {
      flushIndexSave();
    };
  }, [flushIndexSave]);

  return {
    activeDocumentHandle,
    handleApplyText,
    handleImportDocument,
    handleDeleteDocument,
    handleIndexChange,
  };
}
