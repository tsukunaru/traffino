import {SAVE_KEY} from './progress.js';

// Graphics and input preferences belong to this device. Old browser profiles are imported on first write.
export function desktopStorage(files,local){
  const settingsKey='traffino.device.settings';
  return {
    getItem(key){
      const raw=files.read(key!==SAVE_KEY);
      if(raw===false)throw Error('Profile read failed');
      if(raw===null)return local?.getItem(key)??null;
      try{
        const data=JSON.parse(raw);
        const settings=local?.getItem(settingsKey);
        if(settings)data.settings=JSON.parse(settings);
        return JSON.stringify(data);
      }catch{return raw;}
    },
    setItem(key,raw){
      const data=JSON.parse(raw), settings=data.settings;
      delete data.settings;
      if(!files.write(key!==SAVE_KEY,JSON.stringify(data)))throw Error('Profile write failed');
      if(key===SAVE_KEY&&settings){try{local?.setItem(settingsKey,JSON.stringify(settings));}catch{}}
    },
    removeItem(key){
      if(!files.remove(key!==SAVE_KEY))throw Error('Profile reset failed');
      local?.removeItem(key);
    }
  };
}
