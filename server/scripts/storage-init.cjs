const {S3Client,CreateBucketCommand,HeadBucketCommand,PutBucketPolicyCommand,GetBucketLifecycleConfigurationCommand,PutBucketLifecycleConfigurationCommand}=require('@aws-sdk/client-s3');
const client=new S3Client({endpoint:process.env.STORAGE_ENDPOINT,region:process.env.STORAGE_REGION,forcePathStyle:true,credentials:{accessKeyId:process.env.STORAGE_ACCESS_KEY_ID,secretAccessKey:process.env.STORAGE_ACCESS_KEY_SECRET}});
async function run(){
  for(const name of [process.env.STORAGE_PUBLIC_BUCKET,process.env.STORAGE_PRIVATE_BUCKET]){
    if(!name)throw new Error('Bucket configuration missing');
    let ready=false;
    for(let attempt=0;attempt<30&&!ready;attempt++){
      try{try{await client.send(new HeadBucketCommand({Bucket:name}));}catch(e){if(e.$metadata?.httpStatusCode===404)await client.send(new CreateBucketCommand({Bucket:name}));else throw e;}ready=true;}
      catch(e){if(attempt===29)throw e;await new Promise(r=>setTimeout(r,1000));}
    }
    let rules=[];
    try{rules=(await client.send(new GetBucketLifecycleConfigurationCommand({Bucket:name}))).Rules??[];}
    catch(e){if(e.name!=='NoSuchLifecycleConfiguration'&&e.$metadata?.httpStatusCode!==404)throw e;}
    await client.send(new PutBucketLifecycleConfigurationCommand({Bucket:name,LifecycleConfiguration:{Rules:[...rules.filter(r=>r.ID!=='xmarching-pending'),{ID:'xmarching-pending',Filter:{Prefix:'pending/'},Status:'Enabled',Expiration:{Days:1}}]}}));
  }
  const bucket=process.env.STORAGE_PUBLIC_BUCKET;
  const prefixes=['avatar','content_image','banner_image','qr_code','document','showcase-videos'];
  // Pending uploads are never anonymously readable, even in the public bucket.
  await client.send(new PutBucketPolicyCommand({Bucket:bucket,Policy:JSON.stringify({Version:'2012-10-17',Statement:[{Effect:'Allow',Principal:'*',Action:['s3:GetObject'],Resource:prefixes.map(prefix=>`arn:aws:s3:::${bucket}/${prefix}/*`)}]})}));
  console.log('Local storage ready: published public prefixes; private pending area with one-day expiry');
}
run().catch(e=>{console.error(e.name);process.exitCode=1;});
