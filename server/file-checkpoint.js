// Only existing, regular workspace files are reversible. Never expose prior
// bytes to the renderer or replay edits against files changed since the write.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { confine, nowIso } from './util.js';
import { saveCheckpoint, workOf, taskById, addTimeline } from './workforce.js';

const MAX_FILE = 256 * 1024;
const MAX_BACKUPS = 4 * 1024 * 1024;
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

function regularFile(root, relative) {
  const file = confine(root, relative);
  let cursor = file;
  while (cursor !== path.resolve(root)) {
    const stat = fs.lstatSync(cursor, { throwIfNoEntry: false });
    if (stat?.isSymbolicLink()) throw new Error('Workspace links cannot be edited safely.');
    if (cursor === file && stat && (!stat.isFile() || stat.nlink !== 1)) throw new Error('Expected a regular unlinked file.');
    cursor = path.dirname(cursor);
  }
  return file;
}

export function beforeWorkspaceWrite(state, taskId, root, file, next, save) {
  const task = taskById(state, taskId);
  if (!task) return;
  const relative = path.relative(root, file);
  regularFile(root, relative);
  const w = workOf(state);
  const stat = fs.statSync(file, { throwIfNoEntry: false });
  let cp;
  if (w.settings.autoCheckpoint && stat && stat.size <= MAX_FILE && Buffer.byteLength(next) <= MAX_FILE) {
    const previous = fs.readFileSync(file);
    if (previous.equals(Buffer.from(next))) return;
    cp = saveCheckpoint(state, taskId, 'Before editing ' + relative);
    cp.fileBackup = { relative, bytes: previous.toString('base64'), expected: digest(next) };
    let used = 0;
    for (const c of w.checkpoints.slice().reverse()) {
      if (!c.fileBackup) continue;
      used += c.fileBackup.bytes.length;
      if (used > MAX_BACKUPS) delete c.fileBackup;
    }
    task.ephemeral = false;
    save();
  }
  return () => {
    if (!task.files.includes(relative)) task.files.push(relative);
    if (!cp) addTimeline(state, { type: 'file_changed', taskId, botId: task.botId,
      title: (stat ? 'Edited ' : 'Created ') + relative, detail: 'No file undo available for this change.' });
    save();
  };
}

export function undoWorkspaceWrite(state, cp, root) {
  const backup = cp.fileBackup;
  if (!backup) throw new Error('This file checkpoint is no longer available.');
  const file = regularFile(root, backup.relative);
  if (fs.statSync(file).size > MAX_FILE || digest(fs.readFileSync(file)) !== backup.expected) {
    throw new Error('File has changed since this edit. Your newer work was preserved.');
  }
  fs.writeFileSync(file, Buffer.from(backup.bytes, 'base64'));
  delete cp.fileBackup;
  cp.undoneAt = nowIso();
  addTimeline(state, { type: 'file_restored', taskId: cp.taskId, botId: cp.botId, title: 'Undid edit to ' + backup.relative });
}
