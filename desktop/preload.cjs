const {contextBridge, ipcRenderer}=require('electron');

contextBridge.exposeInMainWorld('traffinoProfile',{
  read: backup=>ipcRenderer.sendSync('career-file','read',backup),
  write: (backup,record)=>ipcRenderer.sendSync('career-file','write',backup,record),
  remove: backup=>ipcRenderer.sendSync('career-file','remove',backup)
});
