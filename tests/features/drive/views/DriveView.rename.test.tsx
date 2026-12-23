import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { DriveView } from '@/features/drive/views/DriveView';
import { MoveOutcomeError } from '@/api/moveOutcome';
import apiClient from '@/api/axiosClient';
vi.mock('@/features/document-submission', () => ({useDocumentModals: () => ({}),DocumentModalsContainer: () => null,
 DocumentContextMenu: ({onRename}: any) => <button onClick={onRename}>Đổi tên tệp kiểm thử</button>}));
beforeEach(() => { sessionStorage.clear(); vi.restoreAllMocks(); });
function setup(move: any, options: { title?: string; shared?: boolean; name?: string; archiveKind?: 'file' | 'folder' | 'batch'; customActions?: boolean } = {}) {
 const file: any={id:'file',name:options.name ?? 'Report.txt',type:'file',archiveKind:options.archiveKind ?? 'file',parentId:null,size:10,sizeFormatted:'10 B',createdAt:'2026-12-19',updatedAt:'2026-12-19',owner:{name:'User',email:'user@test'},sharedWith:[],tags:[],starred:false,trashed:false,metadata:options.title ? {title:options.title} : undefined};
 const folder: any={id:'folder',name:'Work',parentFolderId:null,driveKind:'Personal',driveOwnerId:'user',createdAt:'2026-12-19'};
 function Screen() {
  const [items,setItems]=React.useState([file]);
  const [folders,setFolders]=React.useState([folder]);
  const rename=async(id:string,name:string,key?:string)=>{
   await move(id,name,key);
   setItems(previous=>previous.map(item=>item.id===id?{...item,name}:item));
   setFolders(previous=>previous.map(item=>item.id===id?{...item,name}:item));
  };
  return <DriveView items={items} folders={folders} currentUser={{id:'user',fullName:'User',email:'user@test'}}
   currentFolderId={null} setCurrentFolderId={vi.fn()} onNavigateFolder={vi.fn()} searchQuery="" activeFilter="all" setActiveFilter={vi.fn()}
   onOpenNewFolderModal={vi.fn()} onOpenItem={vi.fn()} onToggleStar={vi.fn()} onDeleteFile={vi.fn()} onShareItem={vi.fn()} onUploadFile={vi.fn()} onDownloadItem={vi.fn()}
   driveKind={options.shared?'DepartmentShared':'Personal'} driveOwnerId={options.shared?'department':'user'} onRenameFile={rename} onRenameFolder={rename}
   renderFileActions={options.customActions ? (_,renameFile) => <button onClick={renameFile}>Đổi tên gói kiểm thử</button> : undefined}
   renderFolderActions={(_,renameFolder) => <button onClick={renameFolder}>Đổi tên thư mục kiểm thử</button>} />;
 }
 return render(<Screen />);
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

it.each([['grid',false],['list',false],['grid',true],['list',true]] as const)(
 'shows confirmed filename first and preserves document title in %s view (shared=%s)', async (mode,shared) => {
 const move=vi.fn().mockResolvedValue(undefined); setup(move,{title:'Original document title',shared});
 if(mode==='list')fireEvent.click(screen.getByTitle('Xem dạng danh sách'));
 expect(screen.getByTitle('Report.txt')).toHaveTextContent('Report.txt');
 expect(screen.getByTitle('Original document title')).toHaveTextContent('Original document title');
 fireEvent.click(screen.getByRole('button',{name:'Đổi tên tệp kiểm thử'}));
 const input=screen.getByRole('textbox',{name:'Tên tệp'});
 expect(input).toHaveValue('Report'); expect(screen.getByText('.txt')).toBeInTheDocument();
 expect(screen.queryByRole('region',{name:'Đổi tên'})).not.toBeInTheDocument();
 fireEvent.change(input,{target:{value:'rename'}});
 fireEvent.click(screen.getByRole('button',{name:'Lưu',exact:true}));
 await waitFor(()=>expect(screen.queryByRole('textbox',{name:'Tên tệp'})).not.toBeInTheDocument());
 expect(move).toHaveBeenCalledExactlyOnceWith('file','rename.txt',expect.any(String));
 expect(screen.getByTitle('rename.txt')).toHaveTextContent('rename.txt');
 expect(screen.getByTitle('Original document title')).toHaveTextContent('Original document title');
 expect(screen.queryByTitle('Report.txt')).not.toBeInTheDocument();
});

it.each(['button','Escape'])('cancels an unsaved file rename using %s without a request', async method=>{
 const move=vi.fn(); setup(move);
 fireEvent.click(screen.getByRole('button',{name:'Đổi tên tệp kiểm thử'}));
 const input=screen.getByRole('textbox',{name:'Tên tệp'}); fireEvent.change(input,{target:{value:'Discard'}});
 if(method==='button')fireEvent.click(screen.getByRole('button',{name:'Hủy'}));
 else fireEvent.keyDown(input,{key:'Escape'});
 expect(screen.queryByRole('textbox',{name:'Tên tệp'})).not.toBeInTheDocument();
 expect(screen.getByTitle('Report.txt')).toHaveTextContent('Report.txt');expect(move).not.toHaveBeenCalled();
});

it('cancels a folder rename and rejects an empty file basename',()=>{
 const move=vi.fn(); setup(move);
 fireEvent.click(screen.getByRole('button',{name:'Đổi tên thư mục kiểm thử'}));
 fireEvent.change(screen.getByRole('textbox',{name:'Tên thư mục'}),{target:{value:'Discard folder'}});
 fireEvent.click(screen.getByRole('button',{name:'Hủy'}));
 expect(screen.queryByRole('textbox',{name:'Tên thư mục'})).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:'Đổi tên tệp kiểm thử'}));
 const input=screen.getByRole('textbox',{name:'Tên tệp'});fireEvent.change(input,{target:{value:'  '}});
 expect(screen.getByRole('button',{name:'Lưu',exact:true})).toBeDisabled();
 fireEvent.keyDown(input,{key:'Enter'});expect(move).not.toHaveBeenCalled();
});

it('keeps failure editable and lets Cancel dismiss it without a second request', async()=>{
 const move=vi.fn().mockRejectedValue(new Error('Permission denied'));setup(move);
 fireEvent.click(screen.getByRole('button',{name:'Đổi tên tệp kiểm thử'}));
 fireEvent.change(screen.getByRole('textbox',{name:'Tên tệp'}),{target:{value:'Retry'}});
 fireEvent.click(screen.getByRole('button',{name:'Lưu',exact:true}));
 expect(await screen.findByRole('alert')).toHaveTextContent('Permission denied');
 expect(screen.getByRole('textbox',{name:'Tên tệp'})).toHaveValue('Retry');
 fireEvent.click(screen.getByRole('button',{name:'Hủy'}));
 expect(screen.queryByRole('alert')).not.toBeInTheDocument();expect(move).toHaveBeenCalledTimes(1);
});

it('disables Save/Cancel while awaiting acknowledgement and submits only once',async()=>{
 let finish!:()=>void;const move=vi.fn(()=>new Promise<void>(resolve=>{finish=resolve;}));setup(move);
 fireEvent.click(screen.getByRole('button',{name:'Đổi tên tệp kiểm thử'}));
 fireEvent.change(screen.getByRole('textbox',{name:'Tên tệp'}),{target:{value:'New'}});
 const save=screen.getByRole('button',{name:'Lưu',exact:true});fireEvent.click(save);fireEvent.click(save);
 expect(screen.getByRole('textbox',{name:'Tên tệp'})).toBeDisabled();expect(screen.getByRole('button',{name:'Hủy'})).toBeDisabled();
 expect(move).toHaveBeenCalledTimes(1);finish();
 await waitFor(()=>expect(screen.getByTitle('New.txt')).toBeInTheDocument());
});

it('keeps status checking and the original key after an uncertain rename',async()=>{
 const move=vi.fn().mockRejectedValueOnce(new MoveOutcomeError('timeout',true)).mockResolvedValue(undefined);setup(move);
 fireEvent.click(screen.getByRole('button',{name:'Đổi tên tệp kiểm thử'}));
 fireEvent.change(screen.getByRole('textbox',{name:'Tên tệp'}),{target:{value:'New'}});
 fireEvent.click(screen.getByRole('button',{name:'Lưu',exact:true}));
 await screen.findByRole('button',{name:'Kiểm tra trạng thái'});
 expect(screen.getByRole('button',{name:'Hủy'})).toBeDisabled();
 vi.spyOn(apiClient,'get').mockResolvedValue([{resourceId:'file',isFolder:false,kind:'Rename',requestedName:'New.txt',state:'Completed'}]);
 fireEvent.click(screen.getByRole('button',{name:'Kiểm tra trạng thái'}));
 await waitFor(()=>expect(screen.getByTitle('New.txt')).toBeInTheDocument());
 expect(move).toHaveBeenCalledTimes(2);expect(move.mock.calls[1]).toEqual(move.mock.calls[0]);
 expect(sessionStorage.length).toBe(0);
});

it.each([
 ['grid',false,'folder'],['list',false,'folder'],['grid',true,'folder'],['list',true,'folder'],
 ['grid',false,'batch'],['list',false,'batch'],['grid',true,'batch'],['list',true,'batch'],
] as const)('renames a whole uploaded package in %s view (shared=%s, kind=%s)',async(mode,shared,archiveKind)=>{
 const move=vi.fn().mockResolvedValue(undefined);setup(move,{name:'Uploaded folder',archiveKind,shared,title:'Original metadata title'});
 if(mode==='list')fireEvent.click(screen.getByTitle('Xem dạng danh sách'));
 fireEvent.click(screen.getByRole('button',{name:'Đổi tên tệp kiểm thử'}));
 const input=screen.getByRole('textbox',{name:'Tên tệp'});expect(input).toHaveValue('Uploaded folder');
 fireEvent.change(input,{target:{value:'Renamed folder'}});fireEvent.click(screen.getByRole('button',{name:'Lưu',exact:true}));
 await waitFor(()=>expect(screen.getByTitle('Renamed folder')).toBeInTheDocument());
 expect(move).toHaveBeenCalledExactlyOnceWith('file','Renamed folder',expect.any(String));
 expect(screen.getByTitle('Original metadata title')).toBeInTheDocument();
});

it.each([
 ['Employee private',false,false],
 ['Department Admin private',false,false],
 ['Department Admin Kho chung',true,true],
] as const)('edits complete dotted package names in %s',async(_context,shared,customActions)=>{
 for(const archiveKind of ['folder','batch'] as const){
  for(const mode of ['grid','list'] as const){
   const move=vi.fn().mockResolvedValue(undefined);
   const view=setup(move,{name:'Reports.2026',archiveKind,shared,customActions,title:'Original metadata title'});
   if(mode==='list')fireEvent.click(screen.getByTitle('Xem dạng danh sách'));
   fireEvent.click(screen.getByRole('button',{name:customActions?'Đổi tên gói kiểm thử':'Đổi tên tệp kiểm thử'}));
   const input=screen.getByRole('textbox',{name:'Tên tệp'});
   expect(input).toHaveValue('Reports.2026');
   expect(screen.queryByText('.2026')).not.toBeInTheDocument();
   const newName=mode==='grid'?'Renamed':'Marketing.2027';
   fireEvent.change(input,{target:{value:newName}});
   if(mode==='grid')fireEvent.click(screen.getByRole('button',{name:'Lưu',exact:true}));
   else fireEvent.keyDown(input,{key:'Enter'});
   await waitFor(()=>expect(screen.getByTitle(newName)).toBeInTheDocument());
   expect(move).toHaveBeenCalledExactlyOnceWith('file',newName,expect.any(String));
   expect(screen.getByTitle('Original metadata title')).toBeInTheDocument();
   view.unmount();
  }
 }
});
