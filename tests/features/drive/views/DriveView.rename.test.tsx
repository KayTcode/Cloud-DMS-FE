import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { DriveView } from '@/features/drive/views/DriveView';
vi.mock('@/features/document-submission', () => ({useDocumentModals: () => ({}),DocumentModalsContainer: () => null,
 DocumentContextMenu: ({onRename}: any) => <button onClick={onRename}>Đổi tên tệp kiểm thử</button>}));
beforeEach(() => sessionStorage.clear());
function setup(move: any) {
 const file: any={id:'file',name:'Report.txt',type:'file',archiveKind:'file',parentId:null,size:10,sizeFormatted:'10 B',createdAt:'2026-12-19',updatedAt:'2026-12-19',owner:{name:'User',email:'user@test'},sharedWith:[],tags:[],starred:false,trashed:false};
 const folder: any={id:'folder',name:'Work',parentFolderId:null,driveKind:'Personal',driveOwnerId:'user',createdAt:'2026-12-19'};
 return render(<DriveView items={[file]} folders={[folder]} currentUser={{id:'user',fullName:'User',email:'user@test'}}
  currentFolderId={null} setCurrentFolderId={vi.fn()} onNavigateFolder={vi.fn()} searchQuery="" activeFilter="all" setActiveFilter={vi.fn()}
  onOpenNewFolderModal={vi.fn()} onOpenItem={vi.fn()} onToggleStar={vi.fn()} onDeleteFile={vi.fn()} onShareItem={vi.fn()} onUploadFile={vi.fn()} onDownloadItem={vi.fn()}
  driveKind="Personal" driveOwnerId="user" onRenameFile={move} onRenameFolder={move}
  renderFolderActions={(_,rename) => <button onClick={rename}>Đổi tên thư mục kiểm thử</button>} />);
}
it.each(['grid','list'])('keeps file input and entered name after failure in %s view', async mode => {
 const move=vi.fn().mockRejectedValue(new Error('Permission denied')); setup(move);
 if(mode==='list')fireEvent.click(screen.getByTitle('Xem dạng danh sách'));
 fireEvent.click(screen.getByRole('button',{name:'Đổi tên tệp kiểm thử'}));
 const input=screen.getByDisplayValue('Report');fireEvent.change(input,{target:{value:'New'}});fireEvent.keyDown(input,{key:'Enter'});
 await screen.findByText('Permission denied');expect(input).toHaveValue('New');expect(input).toBeEnabled();
 expect(move).toHaveBeenCalledExactlyOnceWith('file','New.txt',expect.any(String));
});
it('waits for cloud acknowledgement before closing the folder editor and prevents duplicate submissions', async () => {
 let finish!:()=>void;const move=vi.fn(()=>new Promise<void>(resolve=>{finish=resolve;}));setup(move);
 fireEvent.click(screen.getByRole('button',{name:'Đổi tên thư mục kiểm thử'}));const input=screen.getByDisplayValue('Work');
 fireEvent.change(input,{target:{value:'New folder'}});fireEvent.keyDown(input,{key:'Enter'});fireEvent.blur(input);
 expect(input).toBeDisabled();expect(move).toHaveBeenCalledExactlyOnceWith('folder','New folder',expect.any(String));
 finish();await waitFor(()=>expect(screen.queryByDisplayValue('New folder')).not.toBeInTheDocument());
});
