import { useEffect, useRef, useState } from 'react';
import { FilePdfOutlined, UploadOutlined } from '@ant-design/icons';
import { useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { useImageCrop } from '@xmarching/image-editor';
import { Button, Popconfirm, Progress, Select, Tag } from 'antd';
import { call, client } from '../api';
import { completeUpload, uploadFile } from '../content/content';
import { imageAccept } from '../content/ImageUpload';
import { useDailyLeave } from '../content/useDailyLeave';
import { useI18n, type Bilingual } from '../i18n';
import { assetEntry, attemptEntries, byteLabel, queueStats, type AssetEntry, type AssetPurpose, type UploadIssue, type UploadPhase } from './asset-queue';
import './assets.css';

const purposes:Record<AssetPurpose,Bilingual> = {
  CONTENT_IMAGE:['内容图片','Content image'],
  BANNER_IMAGE:['轮播图片','Banner image'],
  QR_CODE:['客服二维码','QR code'],
  DOCUMENT:['文档','Document'],
};
const labels:Record<UploadPhase,Bilingual> = {
  ready:['待上传','Queued'],
  invalid:['需修正','Invalid'],
  signing:['检查权限与大小','Checking limits'],
  sending:['传输中','Uploading'],
  verifying:['核验中','Verifying'],
  failed:['未完成','Incomplete'],
  done:['已入库','Saved'],
};
const issues:Record<UploadIssue,Bilingual> = {
  empty:['文件为空，请更换文件。','The file is empty. Replace it.'],
  name:['请使用 1 至 255 个字符的文件名。','Use a name with 1 to 255 characters.'],
  type:['文件格式或内容不符合当前用途，请更换文件。','Replace this file with a supported type for this purpose.'],
  size:['文件超过当前用途的大小限制，请缩小后再试。','This file exceeds the size limit. Reduce it before retrying.'],
  access:['上传权限已变化，请核对登录状态和权限。','Check your sign-in and upload permissions.'],
  network:['上传未完成，请检查连接后重试。','Check the connection and retry.'],
  uncertain:['尚未收到入库确认。重试会先核对这份文件。','No confirmation received. Retrying will check this file first.'],
};

function FilePreview({entry}:{entry:AssetEntry}) {
  const ref=useRef<HTMLImageElement>(null);
  const {file}=entry;
  useEffect(()=>{
    const image=ref.current;
    if(!image) return;
    const url=URL.createObjectURL(file);
    image.src=url;
    return ()=>URL.revokeObjectURL(url);
  },[file]);
  if(file.type==='application/pdf') return <FilePdfOutlined/>;
  return entry.phase!=='invalid' || entry.issue==='size' ? <img ref={ref} alt="" loading="lazy"/> : null;
}

async function verifyAgain(fileId:string, file:File, purpose:AssetPurpose) {
  const isSaved = async ()=>{
    const page=await call(()=>client.GET('/api/admin/v1/files',{params:{query:{q:file.name,purpose,page:1,pageSize:100}}}));
    return page.items.some((saved)=>saved.id===fileId && saved.status==='READY');
  };
  if(await isSaved()) return;
  try {
    await completeUpload(fileId);
  } catch(error) {
    if(error instanceof ApiError && error.code==='FILE_NOT_READY' && await isSaved()) return;
    throw error;
  }
}

function uploadFailure(error:unknown,verificationId?:string): Pick<AssetEntry,'phase'|'issue'|'verificationId'> {
  if(error instanceof ApiError) {
    if(error.code==='FILE_TYPE_NOT_ALLOWED') return {phase:'invalid',issue:'type',verificationId:undefined};
    if(error.code==='FILE_TOO_LARGE') return {phase:'invalid',issue:'size',verificationId:undefined};
    if(error.status===401 || error.status===403) return {phase:'failed',issue:'access',verificationId};
  }
  return {phase:'failed',issue:verificationId?'uncertain':'network',verificationId};
}

export function AssetUploads() {
  const {pick,locale}=useI18n();
  const cache=useQueryClient();
  const [purpose,setPurpose]=useState<AssetPurpose>('CONTENT_IMAGE');
  const [entries,setEntries]=useState<AssetEntry[]>([]);
  const [busy,setBusy]=useState(false);
  const [editing,setEditing]=useState(false);
  const [stopping,setStopping]=useState(false);
  const locked=useRef(false);
  const stop=useRef(false);
  const live=useRef(true);
  const nextKey=useRef(0);
  const input=useRef<HTMLInputElement>(null);
  const replace=useRef<HTMLInputElement>(null);
  const replacement=useRef<number | null>(null);
  const crop=useImageCrop(locale,'admin');
  const {done,failed,invalid,total,processed,ready}=queueStats(entries);
  const pending=total>done;
  const accept=purpose==='DOCUMENT'?'.pdf':imageAccept(purpose);
  useDailyLeave(pending,busy || editing);
  useEffect(()=>{
    live.current=true;
    return ()=>{live.current=false;stop.current=true;};
  },[]);
  const update=(key:number,patch:Partial<AssetEntry>)=>{
    if(live.current) setEntries(current=>current.map(entry=>entry.key===key ? {...entry,...patch}:entry));
  };
  const upload=async (queue:AssetEntry[])=>{
    if(locked.current || !queue.length) return;
    locked.current=true;
    stop.current=false;
    setStopping(false);
    setBusy(true);
    let changed=false;
    try {
      for(const entry of queue) {
        if(stop.current || !live.current) break;
        const {key,file}=entry;
        let {verificationId}=entry;
        update(key,{phase:verificationId?'verifying':'signing',issue:undefined});
        try {
          if(verificationId) await verifyAgain(verificationId,file,purpose);
          else await uploadFile(file,purpose,(phase,id)=>{
            if(phase==='verifying') verificationId=id;
            update(key,{phase});
          });
          changed=true;
          update(key,{phase:'done',verificationId:undefined});
        } catch (error) {
          update(key,uploadFailure(error,verificationId));
          if(error instanceof ApiError && [401,403,429].includes(error.status)) break;
        }
      }
      if(changed) await Promise.all([
        cache.invalidateQueries({queryKey:['desk','files']}),
        cache.invalidateQueries({queryKey:['desk-asset-options',purpose]}),
      ]);
    } finally {
      locked.current=false;
      if(live.current){setBusy(false);setStopping(false);}
    }
  };
  const edit=async (entry:AssetEntry)=>{
    if(locked.current || editing) return;
    setEditing(true);
    try {
      const changed=await crop.editFile(entry.file,{qr:purpose==='QR_CODE'});
      if(changed && live.current) return assetEntry(entry.key,changed,purpose);
    } finally {
      if(live.current) setEditing(false);
    }
  };
  const choose=async (files:File[])=>{
    if(!files.length || busy || editing) return;
    const additions=files.map(file=>assetEntry(++nextKey.current,file,purpose));
    if(!pending && additions.length===1 && additions[0].phase==='ready'){
      const entry=purpose==='DOCUMENT'?additions[0]:await edit(additions[0]);
      if(!entry || !live.current) return;
      setEntries([entry]);
      await upload(attemptEntries([entry],false));
      return;
    }
    setEntries(pending ? [...entries,...additions] : additions);
  };
  const lockedUI=busy || editing;
  return (
    <section className="asset-upload">
      {crop.dialog}
      <div className="asset-upload-actions">
        <Select disabled={lockedUI || pending} aria-label={pick(['文件用途','File purpose'])} value={purpose}
          onChange={value=>{setEntries([]);setPurpose(value);}}
          options={Object.entries(purposes).map(([value,name])=>({value,label:pick(name)}))}/>
        <Button type="primary" icon={<UploadOutlined/>} disabled={lockedUI} onClick={()=>input.current?.click()}>
          {pending?pick(['继续添加','Add files']):pick(['上传素材','Upload files'])}
        </Button>
        <input hidden aria-label={pick(['选择上传素材','Choose files'])} ref={input} multiple accept={accept} type="file" disabled={lockedUI} onChange={e=>{
          const files=Array.from(e.target.files ?? []);
          e.target.value='';
          void choose(files);
        }}/>
         {entries.some(entry=>entry.issue && !entry.verificationId) && <input hidden aria-label={pick(['选择替换文件','Choose replacement'])} ref={replace} accept={accept} type="file" disabled={lockedUI} onChange={e=>{
          const file=e.target.files?.[0];
          e.target.value='';
          if(file && replacement.current!==null && !lockedUI) {
            const selected=assetEntry(replacement.current,file,purpose);
            update(selected.key,{...selected,verificationId:undefined});
          }
        }}/> }
        <span className="admin-meta">{purpose==='DOCUMENT'?pick(['可多选公开 PDF，请勿上传私密资料。','Choose one or more public PDFs. Exclude private material.']):pick(['可多选公开图片，上传前可逐张裁切。','Select public images together. Crop each before upload if needed.'])}</span>
      </div>
      {total>0 && <div className="asset-queue">
        <div className="asset-queue-head">
          <strong role="status">{pick([`已入库 ${done} / ${total} · 待上传 ${ready} · 需修正 ${invalid} · 未完成 ${failed}`,`${done} of ${total} saved · ${ready} queued · ${invalid} invalid · ${failed} incomplete`])}</strong>
          {busy ? <Button disabled={stopping} onClick={()=>{stop.current=true;setStopping(true);}}>{stopping?pick(['本项完成后暂停','Pausing after this file']):pick(['暂停后续上传','Pause after this file'])}</Button>
            : <>
              {ready>0 && <Button type="primary" disabled={editing} onClick={()=>void upload(attemptEntries(entries,false))}>{pick([`确认上传 ${ready} 项`,`Upload ${ready} queued`])}</Button>}
              {failed>0 && <Button disabled={editing} onClick={()=>void upload(attemptEntries(entries,true))}>{pick([`只重试失败的 ${failed} 项`,`Retry ${failed} incomplete`])}</Button>}
              {pending ? <Popconfirm title={pick(['清空本次队列？已入库素材会保留。','Clear this queue? Saved files will remain.'])} onConfirm={()=>setEntries([])}><Button disabled={editing}>{pick(['清空队列','Clear queue'])}</Button></Popconfirm> :
                <Button onClick={()=>setEntries([])}>{pick(['完成','Done'])}</Button>}
            </>}
        </div>
        <Progress percent={Math.floor(processed/total*100)} success={{percent:Math.floor(done/total*100)}} strokeColor={failed || invalid ? '#ad7b24':undefined} showInfo={false} size="small"/>
        <ol>
          {entries.map(entry=><li key={entry.key}>
            <FilePreview entry={entry}/>
            <div>
              <strong>{entry.file.name}</strong>
              <div className="admin-meta">{byteLabel(entry.file.size)} · {pick(purposes[purpose])}</div>
              {entry.issue && <div className="asset-issue">{pick(issues[entry.issue])}</div>}
            </div>
            <Tag color={entry.phase==='done'?'success':entry.issue?'warning':'default'}>{pick(labels[entry.phase])}</Tag>
            {!lockedUI && entry.phase!=='done' && <div className="asset-row-actions">
              {purpose!=='DOCUMENT' && !entry.verificationId && (entry.phase!=='invalid'||entry.issue==='size') && <Button type="link" onClick={()=>void edit(entry).then(next=>{if(next)update(next.key,next);})}>{pick(['裁切','Crop'])}</Button>}
              {entry.issue && !entry.verificationId && <Button type="link" onClick={()=>{replacement.current=entry.key;replace.current?.click();}}>{pick(['替换','Replace'])}</Button>}
              <Button type="text" onClick={()=>setEntries(entries.filter(e=>e.key!==entry.key))}>{pick(['移出队列','Remove'])}</Button>
            </div>}
          </li>)}
        </ol>
      </div>}
    </section>
  );
}
