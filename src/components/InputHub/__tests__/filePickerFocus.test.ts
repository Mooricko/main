import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createFilePickerFocusController } from '../filePickerFocus';
import { DropZone } from '../DropZone';

interface FakeTimerScheduler {
  schedule: (cb: () => void, delayMs: number) => ReturnType<typeof setTimeout>;
  cancel: (id: ReturnType<typeof setTimeout>) => void;
  flushAll: () => void;
  pendingCount: () => number;
}

function createFakeScheduler(): FakeTimerScheduler {
  let nextId = 1;
  const timers = new Map<number, () => void>();

  return {
    schedule(cb) {
      const id = nextId++;
      timers.set(id, cb);
      return id as unknown as ReturnType<typeof setTimeout>;
    },
    cancel(id) {
      timers.delete(id as unknown as number);
    },
    flushAll() {
      const callbacks = Array.from(timers.values());
      timers.clear();
      for (const cb of callbacks) {
        cb();
      }
    },
    pendingCount() {
      return timers.size;
    },
  };
}

describe('createFilePickerFocusController', () => {
  it('restores focus immediately on native cancel event and avoids duplicate focus on subsequent window focus', () => {
    const scheduler = createFakeScheduler();
    let restoreCalls = 0;

    const controller = createFilePickerFocusController({
      restoreFocus: () => {
        restoreCalls += 1;
      },
      scheduleTimeout: scheduler.schedule,
      cancelTimeout: scheduler.cancel,
    });

    controller.markPickerOpened();
    assert.equal(controller.isAwaitingResult(), true);

    controller.handlePickerCancel();
    assert.equal(restoreCalls, 1);
    assert.equal(controller.isAwaitingResult(), false);

    // Window focus arriving after native cancel should not trigger a duplicate focus call
    controller.handleWindowFocus();
    scheduler.flushAll();
    assert.equal(restoreCalls, 1);
  });

  it('cancels pending window-focus fallback when native cancel arrives first', () => {
    const scheduler = createFakeScheduler();
    let restoreCalls = 0;

    const controller = createFilePickerFocusController({
      restoreFocus: () => {
        restoreCalls += 1;
      },
      scheduleTimeout: scheduler.schedule,
      cancelTimeout: scheduler.cancel,
    });

    controller.markPickerOpened();
    controller.handleWindowFocus();
    assert.equal(scheduler.pendingCount(), 1);

    controller.handlePickerCancel();
    assert.equal(restoreCalls, 1);
    assert.equal(scheduler.pendingCount(), 0);

    scheduler.flushAll();
    assert.equal(restoreCalls, 1);
  });

  it('restores focus via window-focus fallback when browser closes picker without emitting cancel', () => {
    const scheduler = createFakeScheduler();
    let restoreCalls = 0;

    const controller = createFilePickerFocusController({
      restoreFocus: () => {
        restoreCalls += 1;
      },
      scheduleTimeout: scheduler.schedule,
      cancelTimeout: scheduler.cancel,
    });

    controller.markPickerOpened();
    controller.handleWindowFocus();
    assert.equal(restoreCalls, 0);
    assert.equal(scheduler.pendingCount(), 1);

    scheduler.flushAll();
    assert.equal(restoreCalls, 1);
    assert.equal(controller.isAwaitingResult(), false);
  });

  it('does not steal focus when a file is actually selected', () => {
    const scheduler = createFakeScheduler();
    let restoreCalls = 0;

    const controller = createFilePickerFocusController({
      restoreFocus: () => {
        restoreCalls += 1;
      },
      scheduleTimeout: scheduler.schedule,
      cancelTimeout: scheduler.cancel,
    });

    controller.markPickerOpened();
    controller.handleWindowFocus();
    assert.equal(scheduler.pendingCount(), 1);

    controller.handleFileChange(true);
    assert.equal(scheduler.pendingCount(), 0);
    assert.equal(controller.isAwaitingResult(), false);

    scheduler.flushAll();
    assert.equal(restoreCalls, 0);
  });

  it('restores focus if change fires with an empty file list while awaiting picker result', () => {
    const scheduler = createFakeScheduler();
    let restoreCalls = 0;

    const controller = createFilePickerFocusController({
      restoreFocus: () => {
        restoreCalls += 1;
      },
      scheduleTimeout: scheduler.schedule,
      cancelTimeout: scheduler.cancel,
    });

    controller.markPickerOpened();
    controller.handleFileChange(false);
    assert.equal(restoreCalls, 1);
    assert.equal(controller.isAwaitingResult(), false);
  });

  it('clears pending fallback timer on dispose', () => {
    const scheduler = createFakeScheduler();
    let restoreCalls = 0;

    const controller = createFilePickerFocusController({
      restoreFocus: () => {
        restoreCalls += 1;
      },
      scheduleTimeout: scheduler.schedule,
      cancelTimeout: scheduler.cancel,
    });

    controller.markPickerOpened();
    controller.handleWindowFocus();
    assert.equal(scheduler.pendingCount(), 1);

    controller.dispose();
    assert.equal(scheduler.pendingCount(), 0);
    assert.equal(controller.isAwaitingResult(), false);

    scheduler.flushAll();
    assert.equal(restoreCalls, 0);
  });
});

describe('DropZone accessible markup', () => {
  it('renders a labeled native Choose file button and removes the hidden file input from tab order', () => {
    const html = renderToStaticMarkup(
      React.createElement(DropZone, {
        onFileSelect: () => {},
        highlightColor: 'red',
      })
    );

    assert.match(
      html,
      /<button[^>]*id="dropzone-choose-file-btn"[^>]*type="button"[^>]*aria-describedby="dropzone-accepted-formats"[^>]*>[\s\S]*Choose file[\s\S]*<\/button>/
    );
    assert.match(html, /<input[^>]*type="file"[^>]*tabindex="-1"[^>]*aria-hidden="true"/);
    assert.doesNotMatch(html, /id="universal-dropzone"[^>]*tabindex=/);
  });

  it('disables the Choose file button when DropZone is disabled', () => {
    const html = renderToStaticMarkup(
      React.createElement(DropZone, {
        onFileSelect: () => {},
        highlightColor: 'red',
        disabled: true,
      })
    );

    assert.match(html, /<button[^>]*id="dropzone-choose-file-btn"[^>]*disabled=""/);
  });
});
