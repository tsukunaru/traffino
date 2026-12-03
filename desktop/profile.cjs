const fs=require('node:fs');
const path=require('node:path');

function careerFile(folder,action,backup,raw){
  if(typeof backup!=='boolean')throw Error('Invalid slot');
  const target=path.join(folder,backup?'career.backup.json':'career.json');
  if(action==='read'){
    try{return fs.readFileSync(target,'utf8');}catch(error){if(error.code==='ENOENT')return null;throw error;}
  }
  if(action==='remove'){fs.rmSync(target,{force:true});return true;}
  if(action!=='write'||typeof raw!=='string'||Buffer.byteLength(raw)>2*1024*1024)throw Error('Invalid profile');
  const data=JSON.parse(raw);
  if(!data||!Number.isInteger(data.version)||!Array.isArray(data.story))throw Error('Invalid profile');
  fs.mkdirSync(folder,{recursive:true});
  const temp=target+'.tmp';
  fs.writeFileSync(temp,raw,{encoding:'utf8',flush:true});
  fs.renameSync(temp,target);
  return true;
}
module.exports={careerFile};
