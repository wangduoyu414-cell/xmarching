export type AssetPurpose = 'CONTENT_IMAGE' | 'BANNER_IMAGE' | 'QR_CODE' | 'DOCUMENT';
export type UploadPhase = 'ready' | 'invalid' | 'signing' | 'sending' | 'verifying' | 'failed' | 'done';
export type UploadIssue = 'empty' | 'name' | 'type' | 'size' | 'access' | 'network' | 'uncertain';
export type AssetEntry = {
  key:number;
  file:File;
  phase:UploadPhase;
  issue?:UploadIssue;
  verificationId?:string;
};

export function assetEntry(key:number, file:File, purpose:AssetPurpose): AssetEntry {
  const accepted = purpose==='DOCUMENT' ? ['application/pdf'] : ['image/jpeg','image/png','image/webp',...(purpose==='CONTENT_IMAGE'?['image/gif']:[])];
  let issue:UploadIssue|undefined;
  if(!file.size) issue='empty';
  else if(!file.name.trim() || [...file.name].length > 255) issue='name';
  else if(!accepted.includes(file.type)) issue='type';
  return {key,file,phase:issue ? 'invalid':'ready',issue};
}

export function queueStats(entries:AssetEntry[]) {
  const count = (phase:UploadPhase) => entries.filter((entry)=>entry.phase===phase).length;
  const done = count('done'), failed=count('failed'), invalid=count('invalid');
  return {done,failed,invalid,ready:count('ready'),total:entries.length,processed:done+failed+invalid};
}

export function attemptEntries(entries:AssetEntry[], retry:boolean) {
  return entries.filter((entry)=>entry.phase === (retry?'failed':'ready'));
}

export function byteLabel(bytes:number) {
  if(bytes<1024) return bytes+' B';
  if(bytes<1024**2) return Number((bytes/1024).toFixed(1))+' KB';
  return Number((bytes/1024**2).toFixed(2))+' MB';
}
