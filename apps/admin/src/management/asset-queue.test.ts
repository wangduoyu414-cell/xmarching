import { describe, expect, it } from 'vitest';
import {assetEntry, attemptEntries, byteLabel, queueStats, type AssetEntry} from './asset-queue';

describe('素材上传队列',()=>{
  it('逐项检查空文件、用途和文件名，同名文件分别处理',()=>{
    const image = new File(['jpeg'],'cover.jpg',{type:'image/jpeg'});
    const gif = new File(['GIF89a'],'cover.gif',{type:'image/gif'});
    const pdf = new File(['%PDF'],'guide.pdf',{type:'application/pdf'});
    expect(assetEntry(1,new File([],'cover.jpg',{type:'image/jpeg'}),'CONTENT_IMAGE').issue).toBe('empty');
    expect(assetEntry(2,new File([image],'a'.repeat(256),{type:'image/jpeg'}),'BANNER_IMAGE').issue).toBe('name');
    expect(assetEntry(3,gif,'CONTENT_IMAGE').phase).toBe('ready');
    expect(assetEntry(4,gif,'QR_CODE').issue).toBe('type');
    expect(assetEntry(5,gif,'BANNER_IMAGE').issue).toBe('type');
    expect(assetEntry(6,pdf,'DOCUMENT').phase).toBe('ready');
    expect(assetEntry(7,pdf,'CONTENT_IMAGE').issue).toBe('type');
    expect(assetEntry(8,image,'DOCUMENT').phase).toBe('invalid');
    expect(byteLabel(2048)).toBe('2 KB');
  });
  it('只重试失败项，成功、需更换和暂停的待传项不会重发',()=>{
    const file = new File(['jpg'],'sample.jpg',{type:'image/jpeg'});
    const queue:AssetEntry[] = [
      {key:1,file,phase:'done'},
      {key:2,file,phase:'failed',verificationId:'pending',issue:'uncertain'},
      {key:3,file,phase:'invalid',issue:'type'},
      assetEntry(4,file,'BANNER_IMAGE'),
    ];
    expect(queueStats(queue)).toEqual({done:1,failed:1,invalid:1,ready:1,total:4,processed:3});
    expect(attemptEntries(queue,true)).toEqual([queue[1]]);
    expect(attemptEntries(queue,false)).toEqual([queue[3]]);
    expect(attemptEntries(queue.map(item=>({...item,phase:'done'})),true)).toHaveLength(0);
  });
});
