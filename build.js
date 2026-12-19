'use strict';
// Bundle as a single offline document. Use a callback to preserve $ sequences.
const fs=require('node:fs'),read=file=>fs.readFileSync(__dirname+'/src/'+file,'utf8');
const html=read('lab.html').replace('/*CSS*/',()=>read('style.css'))
  .replace('/*ENGINE*/',()=>read('engine.js')).replace('/*APP*/',()=>read('app.js'));
fs.writeFileSync(__dirname+'/Morph Lab.html',html);

