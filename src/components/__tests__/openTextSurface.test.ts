import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Header } from '../Header';
import { DocumentSidebar } from '../DocumentSidebar';
import { DEFAULT_READER_SETTINGS } from '../../store/readerReducer';
import { SAMPLE_TEXTS } from '../../data/sampleTexts';

describe('Visible Open text entry point and surface', () => {
  it('renders an always-visible labeled Open text button in Header (never icon-only on mobile)', () => {
    const html = renderToStaticMarkup(
      React.createElement(Header, {
        settings: DEFAULT_READER_SETTINGS,
        onUpdateSettings: () => {},
        viewMode: 'rsvp',
        onToggleViewMode: () => {},
        onOpenTextInput: () => {},
        onOpenSettings: () => {},
        onOpenShortcuts: () => {},
        isFullscreen: false,
        onToggleFullscreen: () => {},
        currentTitle: SAMPLE_TEXTS[0].title,
      })
    );

    const openTextBtnMatch = html.match(/<button[^>]*id="open-text-btn"[^>]*>([\s\S]*?)<\/button>/);
    assert.ok(openTextBtnMatch, 'Expected #open-text-btn in Header');
    assert.match(openTextBtnMatch[1], /<span>Open text<\/span>/);
    assert.doesNotMatch(openTextBtnMatch[1], /hidden[^>]*>Open text/);
  });

  it('opens a clearly labeled Open text surface with Paste text, Open file, Import link, and quick sample access', () => {
    const html = renderToStaticMarkup(
      React.createElement(DocumentSidebar, {
        isOpen: true,
        onClose: () => {},
        onOpen: () => {},
        activeTab: 'input',
        onTabChange: () => {},
        documentId: SAMPLE_TEXTS[0].id,
        totalWords: SAMPLE_TEXTS[0].wordCount,
        currentWordIndex: 0,
        onNavigateToPosition: () => {},
        onStartFromBeginning: () => {},
        currentText: '',
        currentTitle: SAMPLE_TEXTS[0].title,
        onApplyText: () => {},
        savedDocuments: [],
        settings: DEFAULT_READER_SETTINGS,
      })
    );

    // Clearly labeled dialog heading
    assert.match(html, /<h2[^>]*id="document-sidebar-title"[^>]*>[\s\S]*Open text[\s\S]*<\/h2>/);

    // Paste text, Open file, Import link controls are all clearly labeled
    assert.match(html, /<label[^>]*for="universal-text-input"[^>]*>[\s\S]*Paste text[\s\S]*<\/label>/);
    assert.match(html, /<h3[^>]*id="input-hub-file-heading"[^>]*>[\s\S]*Open file[\s\S]*<\/h3>/);
    assert.match(html, /<button[^>]*id="dropzone-choose-file-btn"[^>]*>[\s\S]*Choose file[\s\S]*<\/button>/);
    assert.match(html, /<label[^>]*for="url-import-input"[^>]*>[\s\S]*Import link[\s\S]*<\/label>/);
    assert.match(html, /<button[^>]*id="url-import-submit-button"[^>]*aria-label="Import link"/);

    // The sample remains easy to open right from the Open text surface
    assert.match(html, /<button[^>]*id="open-default-sample-btn"[^>]*>[\s\S]*The Science of RSVP/);
    assert.match(html, /<button[^>]*id="browse-all-samples-btn"[^>]*>[\s\S]*All samples/);
  });

  it('shows a visible Open text edge trigger only in fullscreen when Header is hidden', () => {
    const normalHtml = renderToStaticMarkup(
      React.createElement(DocumentSidebar, {
        isOpen: false,
        isFullscreen: false,
        onClose: () => {},
        onOpen: () => {},
        activeTab: 'input',
        onTabChange: () => {},
        documentId: SAMPLE_TEXTS[0].id,
        totalWords: SAMPLE_TEXTS[0].wordCount,
        currentWordIndex: 0,
        onNavigateToPosition: () => {},
        onStartFromBeginning: () => {},
        currentText: '',
        currentTitle: SAMPLE_TEXTS[0].title,
        onApplyText: () => {},
        savedDocuments: [],
        settings: DEFAULT_READER_SETTINGS,
      })
    );
    assert.doesNotMatch(normalHtml, /id="sidebar-toggle-btn"/);

    const fullscreenHtml = renderToStaticMarkup(
      React.createElement(DocumentSidebar, {
        isOpen: false,
        isFullscreen: true,
        onClose: () => {},
        onOpen: () => {},
        activeTab: 'input',
        onTabChange: () => {},
        documentId: SAMPLE_TEXTS[0].id,
        totalWords: SAMPLE_TEXTS[0].wordCount,
        currentWordIndex: 0,
        onNavigateToPosition: () => {},
        onStartFromBeginning: () => {},
        currentText: '',
        currentTitle: SAMPLE_TEXTS[0].title,
        onApplyText: () => {},
        savedDocuments: [],
        settings: DEFAULT_READER_SETTINGS,
      })
    );

    const edgeBtnMatch = fullscreenHtml.match(/<button[^>]*id="sidebar-toggle-btn"[^>]*>([\s\S]*?)<\/button>/);
    assert.ok(edgeBtnMatch, 'Expected #sidebar-toggle-btn in fullscreen mode');
    assert.match(edgeBtnMatch[1], /Open text/);
    assert.doesNotMatch(edgeBtnMatch[1], /hidden xl:inline/);
  });
});
