import { beforeEach,expect,it,vi } from 'vitest';
import { driveApi } from '@/features/drive/api/driveApi';
import { MoveOutcomeError } from '@/api/moveOutcome';
const api=vi.hoisted(()=>({patch:vi.fn()}));
vi.mock('@/api/axiosClient',()=>({default:api,BASE_URL:'/api'}));
beforeEach(()=>vi.resetAllMocks());
it('uses a stable request key and waits for an exact rename acknowledgement',async()=>{
 api.patch.mockResolvedValue({value:{id:'file',name:'New.txt'}});
 await expect(driveApi.renameFile('file','New.txt','key')).resolves.toMatchObject({id:'file',name:'New.txt'});
 expect(api.patch).toHaveBeenCalledWith('/files/file',{name:'New.txt'},{timeout:180000,headers:{'Idempotency-Key':'key'},moveOutcomeSensitive:true});
});
it('treats a mismatched acknowledgement as uncertain',async()=>{
 api.patch.mockResolvedValue({id:'other',name:'New.txt'});
 await expect(driveApi.renameFile('file','New.txt','key')).rejects.toMatchObject({needsCheck:true});
});
it.each([true,false])('preserves recovery outcome needsCheck=%s with rename wording',async needsCheck=>{
 api.patch.mockRejectedValue(new MoveOutcomeError('old move message',needsCheck,'op'));
 await expect(driveApi.renameFile('file','New.txt','key')).rejects.toMatchObject({needsCheck,operationId:'op'});
});
