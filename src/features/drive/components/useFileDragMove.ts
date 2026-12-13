import React, { useEffect, useRef, useState } from 'react';
import { MoveOutcomeError } from '@/api/moveOutcome';
import { fileMoveApi, type FileMoveResult } from '../api/fileMoveApi';
import type { DriveItem } from '../types';
import type { FolderDto } from '../types/folder.types';
import { FILE_MOVE_MIME, isInternalFileDrag, movableFile, moveErrorMessage, moveFolderTarget } from './fileDragMove';

interface Options {
  enabled: boolean;
  userId: string;
  driveKind?: string;
  driveOwnerId?: string;
  folderId: string | null;
  items: DriveItem[];
  move?: (fileId: string, destination: string | null, key: string) => Promise<FileMoveResult>;
  refresh?: () => Promise<void>;
}
interface Intent { fileId: string; destination: string | null; source: string | null; key: string; scope: string }

export function useFileDragMove(options: Options) {
  const scope = `${options.userId}:${options.driveKind}:${options.driveOwnerId}:${options.folderId ?? 'root'}`;
  const enabled = options.enabled && !!options.userId && !!options.driveKind && !!options.driveOwnerId && !!options.move && !!options.refresh;
  const live = useRef({ ...options, enabled, scope }); live.current = { ...options, enabled, scope };
  const mounted = useRef(true), busyRef = useRef(false);
  const drag = useRef<{ fileId: string; scope: string; nonce: string } | null>(null);
  const intent = useRef<Intent | null>(null);
  const uncertain = useRef<{ fileId: string; operationId?: string } | null>(null);
  const suppressClickUntil = useRef(0);
  const [activeFile, setActiveFile] = useState<string | null>(null);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [movingFile, setMovingFile] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [needsCheck, setNeedsCheck] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean } | null>(null);
  const resetDrag = () => { drag.current = null; setActiveFile(null); setHighlight(null); };
  useEffect(() => {
    mounted.current = true;
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') resetDrag(); };
    window.addEventListener('keydown', escape);
    return () => { mounted.current = false; window.removeEventListener('keydown', escape); };
  }, []);
  useEffect(() => { resetDrag(); }, [scope, enabled]);

  const canDrag = (file: DriveItem) => enabled && !busyRef.current && !uncertain.current
    && movableFile(file, options.folderId, options.driveKind);
  const sourceProps = (file: DriveItem): React.HTMLAttributes<HTMLElement> & { 'data-move-file': string; 'data-move-in-progress': boolean } => ({
    'data-move-file': file.id,
    'data-move-in-progress': movingFile === file.id && busy,
    'aria-busy': movingFile === file.id && busy,
    draggable: canDrag(file),
    onDragStart: event => {
      if (!canDrag(file) || (event.target as HTMLElement).closest('button,input,textarea,select,a,[contenteditable=true]')) {
        event.preventDefault(); return;
      }
      const nonce = crypto.randomUUID(); drag.current = { fileId: file.id, scope, nonce };
      event.dataTransfer.setData(FILE_MOVE_MIME, nonce); event.dataTransfer.effectAllowed = 'move';
      setActiveFile(file.id); setFeedback(null);
    },
    onDragEnd: () => { suppressClickUntil.current = Date.now() + 350; resetDrag(); },
    onClickCapture: event => {
      if (busyRef.current || Date.now() < suppressClickUntil.current) { event.preventDefault(); event.stopPropagation(); }
    },
  });

  const hasLiveDrag = () => {
    const current = live.current, selected = drag.current;
    return current.enabled && !busyRef.current && !uncertain.current && selected?.scope === current.scope
      && current.items.some(file => file.id === selected.fileId && movableFile(file, current.folderId, current.driveKind));
  };

  const execute = async (destination: string | null) => {
    if (!hasLiveDrag() || destination === live.current.folderId) return;
    const current = live.current, selected = drag.current!;
    const file = current.items.find(row => row.id === selected.fileId)!;
    const previous = intent.current;
    const operation = previous?.scope === current.scope && previous.fileId === file.id && previous.destination === destination
      ? previous : { fileId: file.id, destination, source: current.folderId, key: crypto.randomUUID(), scope: current.scope };
    intent.current = operation;
    busyRef.current = true; setBusy(true); setMovingFile(file.id); resetDrag();
    setFeedback({ text: `Đang di chuyển “${file.name}”…`, error: false });
    let acknowledged = false;
    try {
      const result = await current.move!(file.id, destination, operation.key); acknowledged = true; intent.current = null;
      if (!mounted.current || live.current.scope !== current.scope) return;
      await live.current.refresh!();
      if (mounted.current && live.current.scope === current.scope) setFeedback({ text: `Đã di chuyển “${result.name}”.`, error: false });
    } catch (error) {
      const mustCheck = acknowledged || error instanceof MoveOutcomeError && error.needsCheck;
      if (!mustCheck) intent.current = null;
      if (mustCheck) uncertain.current = { fileId: file.id, operationId: error instanceof MoveOutcomeError ? error.operationId : undefined };
      if (mounted.current) {
        setNeedsCheck(mustCheck);
        setFeedback({ text: acknowledged ? 'Tệp đã di chuyển nhưng chưa tải lại được danh sách. Hãy tải lại và kiểm tra.' : moveErrorMessage(error), error: true });
      }
    } finally {
      busyRef.current = false;
      if (mounted.current) { setBusy(false); setMovingFile(null); if (live.current.scope !== current.scope && !uncertain.current) setFeedback(null); }
    }
  };

  const dropProps = (destination: string | null, valid: boolean): React.HTMLAttributes<HTMLElement> => ({
    onDragOver: event => {
      if (!isInternalFileDrag(event.dataTransfer)) return;
      event.preventDefault(); event.stopPropagation();
      const accepted = valid && hasLiveDrag() && destination !== live.current.folderId;
      event.dataTransfer.dropEffect = accepted ? 'move' : 'none';
      setHighlight(accepted ? destination ?? '__drive-root__' : null);
    },
    onDragLeave: event => {
      if (!isInternalFileDrag(event.dataTransfer)) return;
      event.stopPropagation();
      if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setHighlight(null);
    },
    onDrop: event => {
      if (!isInternalFileDrag(event.dataTransfer)) return;
      event.preventDefault(); event.stopPropagation(); setHighlight(null);
      if (!valid || !hasLiveDrag() || event.dataTransfer.getData(FILE_MOVE_MIME) !== drag.current?.nonce) { resetDrag(); return; }
      void execute(destination);
    },
  });

  const folderProps = (folder: FolderDto): React.HTMLAttributes<HTMLElement> & { 'data-move-folder': string; 'data-drop-active': boolean } => ({
    ...dropProps(folder.id, moveFolderTarget(folder, options.folderId, options.driveKind, options.driveOwnerId)),
    'data-move-folder': folder.id, 'data-drop-active': highlight === folder.id,
  });

  const refresh = async () => {
    const pending = uncertain.current;
    if (!pending || busyRef.current || !live.current.refresh) return;
    busyRef.current = true; setBusy(true);
    try {
      await fileMoveApi.check(pending.fileId, pending.operationId);
      await live.current.refresh();
      uncertain.current = null;
      if (mounted.current) { setNeedsCheck(false); setFeedback({ text: 'Đã tải lại danh sách. Hãy kiểm tra vị trí tệp trước khi thao tác tiếp.', error: false }); }
    } catch (error) { if (mounted.current) setFeedback({ text: moveErrorMessage(error), error: true }); }
    finally { busyRef.current = false; if (mounted.current) setBusy(false); }
  };

  return { sourceProps, folderProps, dropProps, highlight, busy, needsCheck, feedback, refresh,
    activeFile, canMove: enabled, rejectDrop: () => {
      resetDrag();
      if (enabled && !busyRef.current && !uncertain.current) setFeedback({ text: 'Chỉ thả tệp vào thư mục thật hoặc Thư mục cha. Thư mục ZIP chưa hỗ trợ di chuyển.', error: true });
    } };
}
